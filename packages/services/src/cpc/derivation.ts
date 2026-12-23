import { sql } from "drizzle-orm";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  parseSafeDecimal,
} from "@coridawn/contracts/money";
import { createSql, withTenantTx } from "@coridawn/db";

ensureMoneyDecimalConfig();
import type { IsoDate, ReportScope } from "@coridawn/contracts";

type Sql = ReturnType<typeof createSql>;
import { splitAmountPaise, splitByPercentPaise } from "./split-rounding";
import {
  DEFAULT_DERIVATION_ORDER,
  type AnalysisMode,
  type DerivationSource,
  type DerivationStep,
  type ShareBasis,
} from "./types";

const pgClient = createSql();

export interface SelectableCentreRef {
  id: string;
  name: string;
  code?: string | null;
  sortOrder?: number;
  status: string;
  validFrom?: string | null;
  validTo?: string | null;
  isSystem?: boolean;
  defaultProfitCentreId?: string | null;
}

export function isCentreSelectableOnDate(
  centre: Pick<
    SelectableCentreRef,
    "status" | "validFrom" | "validTo" | "isSystem"
  >,
  postingDate: string,
  options?: { allowBlockedOrClosedOverride?: boolean },
): { selectable: boolean; reason?: string } {
  if (centre.isSystem) return { selectable: true };
  if (options?.allowBlockedOrClosedOverride) return { selectable: true };

  if (centre.status === "blocked") {
    return {
      selectable: false,
      reason: "Centre is blocked for new postings.",
    };
  }
  if (centre.status === "closed") {
    return {
      selectable: false,
      reason: "Centre is closed.",
    };
  }
  if (centre.validFrom && postingDate < centre.validFrom) {
    return {
      selectable: false,
      reason: `Centre is not valid until ${centre.validFrom}.`,
    };
  }
  if (centre.validTo && postingDate > centre.validTo) {
    return {
      selectable: false,
      reason: `Centre expired after ${centre.validTo}.`,
    };
  }
  return { selectable: true };
}

export interface AccountGroupAnalysisNode {
  id: string;
  name: string;
  parentId: string | null;
  nature: string;
  reservedKey?: string | null;
  costCentreMode: AnalysisMode;
  profitCentreMode: AnalysisMode;
  ccApplicability?: string | null;
  pcApplicability?: string | null;
  defaultCostCentreId: string | null;
  defaultProfitCentreId: string | null;
}

const NON_OPERATING_SYSTEM_LEDGER_NAMES = new Set([
  "round off",
  "opening balance difference",
  "profit & loss a/c",
]);

const TAX_OR_CONTROL_LEDGER_REGEX =
  /\b(cgst|sgst|igst|utgst|cess|gst\s*(input|output|payable|receivable)|tds|tcs|round\s*-?\s*off|grn\s*(clearing|accrual)|opening balance difference)\b/i;

const PURCHASE_GROUP_OR_LEDGER_REGEX =
  /^(purchase|purchases|purchase\s+account|stock[-\s]?in[-\s]?trade|raw\s+material)/i;

/**
 * Returns true for party control ledgers and non-operating system/tax/clearing ledgers
 * (Balance Sheet, Duties & Taxes, CGST/SGST/IGST, TDS/TCS, Round Off, GRN Clearing).
 * Operating P&L ledgers like Sales Account, Purchase Account, Sales Return, and Purchase Return
 * are NOT non-operating control ledgers.
 */
export function isNonOperatingControlLedger(
  ledger: Pick<
    LedgerAnalysisConfig,
    "accountName" | "nature" | "isParty" | "isSystem"
  >,
  groupChain: Array<Pick<AccountGroupAnalysisNode, "name" | "reservedKey">>,
): boolean {
  if (ledger.isParty) return true;
  if (ledger.nature !== "income" && ledger.nature !== "expense") return true;
  const isTaxGroup = groupChain.some(
    (g) =>
      g.reservedKey === "duties_taxes" ||
      g.name.trim().toLowerCase() === "duties & taxes" ||
      /\b(duties|taxes|clearing|accrual)\b/i.test(g.name),
  );
  if (isTaxGroup) return true;
  const normalizedName = ledger.accountName.trim().toLowerCase();
  if (NON_OPERATING_SYSTEM_LEDGER_NAMES.has(normalizedName)) return true;
  if (TAX_OR_CONTROL_LEDGER_REGEX.test(normalizedName)) return true;
  return false;
}

export function isPurchaseStockLedger(
  ledger: Pick<LedgerAnalysisConfig, "accountName" | "nature">,
  groupChain: Array<Pick<AccountGroupAnalysisNode, "name" | "reservedKey">>,
): boolean {
  if (ledger.nature !== "expense") return false;
  if (
    groupChain.some(
      (g) =>
        g.reservedKey === "purchase_accounts" ||
        PURCHASE_GROUP_OR_LEDGER_REGEX.test(g.name.trim()),
    )
  ) {
    return true;
  }
  return PURCHASE_GROUP_OR_LEDGER_REGEX.test(ledger.accountName.trim());
}

export interface LedgerAnalysisConfig {
  accountId: string;
  accountName: string;
  accountGroupId: string;
  nature: string;
  isParty: boolean;
  isSystem: boolean;
  costCentreModeOverride: AnalysisMode | null;
  profitCentreModeOverride: AnalysisMode | null;
  ccApplicabilityOverride?: string | null;
  pcApplicabilityOverride?: string | null;
  defaultCostCentreId: string | null;
  defaultProfitCentreId: string | null;
}

export interface EffectiveAnalysisMode {
  costCentreMode: AnalysisMode;
  profitCentreMode: AnalysisMode;
  ccApplicability?: string;
  pcApplicability?: string;
  isControlLedger?: boolean;
  isPurchaseStock?: boolean;
  costCentreInheritedFromGroup: string | null;
  profitCentreInheritedFromGroup: string | null;
  inheritedDefaultCostCentreId: string | null;
  inheritedDefaultProfitCentreId: string | null;
}

export function resolveEffectiveAnalysisMode(
  ledger: LedgerAnalysisConfig,
  groupMap: Map<string, AccountGroupAnalysisNode>,
  overrides?: { allowBalanceSheetLedgers?: boolean },
): EffectiveAnalysisMode {
  // Tax/system/party control ledgers default to none unless explicitly overridden
  const groupChain: AccountGroupAnalysisNode[] = [];
  let cursor: string | null = ledger.accountGroupId;
  const visited = new Set<string>();
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const node = groupMap.get(cursor);
    if (!node) break;
    groupChain.push(node);
    cursor = node.parentId;
  }

  let costCentreMode: AnalysisMode = "none";
  let costCentreInheritedFromGroup: string | null = null;
  if (ledger.costCentreModeOverride) {
    costCentreMode = ledger.costCentreModeOverride;
  } else {
    for (const g of groupChain) {
      if (g.costCentreMode !== "none") {
        costCentreMode = g.costCentreMode;
        costCentreInheritedFromGroup = g.name;
        break;
      }
    }
    if (!costCentreInheritedFromGroup && groupChain[0]) {
      costCentreInheritedFromGroup = groupChain[0].name;
    }
  }

  let profitCentreMode: AnalysisMode = "none";
  let profitCentreInheritedFromGroup: string | null = null;
  if (ledger.profitCentreModeOverride) {
    profitCentreMode = ledger.profitCentreModeOverride;
  } else {
    for (const g of groupChain) {
      if (g.profitCentreMode !== "none") {
        profitCentreMode = g.profitCentreMode;
        profitCentreInheritedFromGroup = g.name;
        break;
      }
    }
    if (!profitCentreInheritedFromGroup && groupChain[0]) {
      profitCentreInheritedFromGroup = groupChain[0].name;
    }
  }

  // Tax/balance-sheet/party control ledgers default to none unless explicitly overridden
  const isNonOperatingControl =
    isNonOperatingControlLedger(ledger, groupChain) &&
    !ledger.costCentreModeOverride &&
    !ledger.profitCentreModeOverride;
  const isPurchaseStock = isPurchaseStockLedger(ledger, groupChain);
  if (isNonOperatingControl && !overrides?.allowBalanceSheetLedgers) {
    costCentreMode = "none";
    profitCentreMode = "none";
  }

  const ccApplicability =
    ledger.ccApplicabilityOverride ??
    (isNonOperatingControl
      ? "excluded"
      : (groupChain.find((g) => g.ccApplicability)?.ccApplicability ??
        (isPurchaseStock
          ? "not_applicable"
          : costCentreMode === "mandatory"
            ? "required"
            : costCentreMode === "none"
              ? "not_applicable"
              : "optional")));

  const pcApplicability =
    ledger.pcApplicabilityOverride ??
    (isNonOperatingControl
      ? "excluded"
      : (groupChain.find((g) => g.pcApplicability)?.pcApplicability ??
        (profitCentreMode === "mandatory"
          ? "required"
          : profitCentreMode === "none"
            ? "not_applicable"
            : "optional")));

  let inheritedDefaultCostCentreId: string | null = ledger.defaultCostCentreId;
  if (!inheritedDefaultCostCentreId) {
    for (const g of groupChain) {
      if (g.defaultCostCentreId) {
        inheritedDefaultCostCentreId = g.defaultCostCentreId;
        break;
      }
    }
  }

  let inheritedDefaultProfitCentreId: string | null =
    ledger.defaultProfitCentreId;
  if (!inheritedDefaultProfitCentreId) {
    for (const g of groupChain) {
      if (g.defaultProfitCentreId) {
        inheritedDefaultProfitCentreId = g.defaultProfitCentreId;
        break;
      }
    }
  }

  return {
    costCentreMode,
    profitCentreMode,
    ccApplicability,
    pcApplicability,
    isControlLedger: isNonOperatingControl,
    isPurchaseStock,
    costCentreInheritedFromGroup,
    profitCentreInheritedFromGroup,
    inheritedDefaultCostCentreId,
    inheritedDefaultProfitCentreId,
  };
}

export interface ExplicitCostAllocationInput {
  costCategoryId?: string | null;
  costCentreId: string;
  amountPaise?: number | null;
  amount?: string | null;
  percent?: string | number | null;
  shareBasis?: ShareBasis;
  source?: DerivationSource;
}

export interface DeriveLineInput {
  lineNo: number;
  ledgerName: string;
  amountPaise: number;
  explicitProfitCentreId?: string | null;
  explicitCostAllocations?: ExplicitCostAllocationInput[];
  templateRows?: Array<{
    costCentreId: string;
    percent: string | number;
    costCategoryId?: string | null;
  }>;
}

export interface DeriveAnalysisContext {
  postingDate: IsoDate;
  applyFromDate?: IsoDate | null;
  trackCostCentres: boolean;
  trackProfitCentres: boolean;
  derivationOrder?: readonly DerivationStep[];
  primaryCategoryId: string;
  effectiveMode: EffectiveAnalysisMode;
  costCentresById: Map<string, SelectableCentreRef>;
  profitCentresById: Map<string, SelectableCentreRef>;
  itemDefaultCostCentreId?: string | null;
  itemDefaultProfitCentreId?: string | null;
  itemGroupDefaultCostCentreId?: string | null;
  itemGroupDefaultProfitCentreId?: string | null;
  partyDefaultCostCentreId?: string | null;
  partyDefaultProfitCentreId?: string | null;
  documentDefaultCostCentreId?: string | null;
  documentDefaultProfitCentreId?: string | null;
  companyDefaultProfitCentreId?: string | null;
  unassignedProfitCentreId?: string | null;
}

export interface DerivedAllocationItem {
  costCategoryId: string;
  costCentreId: string;
  costCentreName: string;
  amountPaise: number;
  sharePercent: string;
  shareBasis: ShareBasis;
  source: DerivationSource;
}

export interface DeriveAnalysisResult {
  costAllocations: DerivedAllocationItem[];
  profitCentreId: string | null;
  profitCentreSource: DerivationSource | null;
  isExemptByDate: boolean;
  errors: string[];
}

/**
 * Pure deterministic derivation function for one posting line.
 * Derivation precedence defaults to:
 * explicit user selection -> template/rule -> cost centre's default profit centre ->
 * item/item group -> party -> document header -> ledger/group -> company -> Unassigned.
 * Explicit user choices are NEVER silently overridden.
 */
export function deriveAnalysis(
  line: DeriveLineInput,
  ctx: DeriveAnalysisContext,
): DeriveAnalysisResult {
  const order =
    ctx.derivationOrder && ctx.derivationOrder.length > 0
      ? ctx.derivationOrder
      : DEFAULT_DERIVATION_ORDER;
  const errors: string[] = [];
  const isExemptByDate = Boolean(
    ctx.applyFromDate && ctx.postingDate < ctx.applyFromDate,
  );
  const absPaise = Math.abs(parseInt(formatFixed(line.amountPaise, 0), 10));
  const isCcBlockedByApplicability =
    ctx.effectiveMode.ccApplicability === "not_applicable" ||
    ctx.effectiveMode.ccApplicability === "excluded";
  const hasExplicitCc = (line.explicitCostAllocations?.length ?? 0) > 0;
  const ccEligible =
    ctx.trackCostCentres &&
    !isCcBlockedByApplicability &&
    (ctx.effectiveMode.costCentreMode !== "none" ||
      (!ctx.effectiveMode.isControlLedger && hasExplicitCc)) &&
    absPaise > 0;
  const pcEligible =
    ctx.trackProfitCentres &&
    (ctx.effectiveMode.profitCentreMode !== "none" ||
      (!ctx.effectiveMode.isControlLedger &&
        Boolean(line.explicitProfitCentreId))) &&
    absPaise > 0;

  let costAllocations: DerivedAllocationItem[] = [];

  if (ccEligible) {
    for (const step of order) {
      if (costAllocations.length > 0) break;

      if (
        step === "user" &&
        line.explicitCostAllocations &&
        line.explicitCostAllocations.length > 0
      ) {
        const grouped = new Map<string, ExplicitCostAllocationInput[]>();
        const seenExplicit = new Set<string>();
        for (const a of line.explicitCostAllocations) {
          const catId = a.costCategoryId || ctx.primaryCategoryId;
          const dedupKey = `${catId}::${a.costCentreId}`;
          if (seenExplicit.has(dedupKey)) continue;
          seenExplicit.add(dedupKey);
          const arr = grouped.get(catId) ?? [];
          arr.push(a);
          grouped.set(catId, arr);
        }

        const built: DerivedAllocationItem[] = [];
        for (const [catId, items] of grouped.entries()) {
          const itemsWithPaise = items.map((i) => ({
            ...i,
            resolvedPaise:
              typeof i.amountPaise === "number" && i.amountPaise > 0
                ? parseInt(formatFixed(i.amountPaise, 0), 10)
                : i.amount && parseSafeDecimal(i.amount).gt(0)
                  ? parseInt(
                      formatFixed(parseSafeDecimal(i.amount).times(100), 0),
                      10,
                    )
                  : null,
          }));
          const hasExplicitPaise = itemsWithPaise.every(
            (i) => typeof i.resolvedPaise === "number" && i.resolvedPaise > 0,
          );
          if (hasExplicitPaise) {
            const catBuilt: DerivedAllocationItem[] = [];
            for (const i of itemsWithPaise) {
              const cc = ctx.costCentresById.get(i.costCentreId);
              if (!cc) {
                errors.push(
                  `Cost centre on line ${line.lineNo} was not found.`,
                );
                continue;
              }
              const sel = isCentreSelectableOnDate(cc, ctx.postingDate);
              if (!sel.selectable) {
                errors.push(
                  `"${cc.name}" on line ${line.lineNo}: ${sel.reason}`,
                );
              }
              const paise = i.resolvedPaise!;
              catBuilt.push({
                costCategoryId: catId,
                costCentreId: cc.id,
                costCentreName: cc.name,
                amountPaise: paise,
                sharePercent:
                  absPaise > 0
                    ? formatFixed(D(paise).div(absPaise).times(100), 4)
                    : "100.0000",
                shareBasis: i.shareBasis ?? "amount",
                source: i.source ?? "user",
              });
            }
            const catSum = catBuilt.reduce((sum, x) => sum + x.amountPaise, 0);
            if (
              catBuilt.length === itemsWithPaise.length &&
              catSum !== absPaise
            ) {
              errors.push(
                `Cost centre allocation on line ${line.lineNo} sums to ₹${formatMoney(D(catSum).div(100))}, expected ₹${formatMoney(D(absPaise).div(100))}.`,
              );
            }
            built.push(...catBuilt);
          } else {
            const pctRows: Array<{
              costCentreId: string;
              costCentreName: string;
              sortOrder?: number;
              code?: string | null;
              percent: string | number;
              shareBasis?: ShareBasis;
              source?: DerivationSource;
            }> = [];
            for (const i of itemsWithPaise) {
              const cc = ctx.costCentresById.get(i.costCentreId);
              if (!cc) {
                errors.push(
                  `Cost centre on line ${line.lineNo} was not found.`,
                );
                continue;
              }
              const sel = isCentreSelectableOnDate(cc, ctx.postingDate);
              if (!sel.selectable) {
                errors.push(
                  `"${cc.name}" on line ${line.lineNo}: ${sel.reason}`,
                );
              }
              pctRows.push({
                costCentreId: cc.id,
                costCentreName: cc.name,
                sortOrder: cc.sortOrder,
                code: cc.code,
                percent: i.percent ?? 100 / itemsWithPaise.length,
                shareBasis: i.shareBasis,
                source: i.source,
              });
            }
            if (pctRows.length === 0) continue;
            const split = itemsWithPaise.every(
              (i) => i.percent === null || i.percent === undefined,
            )
              ? splitAmountPaise(
                  absPaise,
                  pctRows.map((r) => ({ ...r, weight: 1 })),
                )
              : splitByPercentPaise(absPaise, pctRows);
            for (let idx = 0; idx < split.length; idx++) {
              const s = split[idx]!;
              const orig = pctRows[idx]!;
              built.push({
                costCategoryId: catId,
                costCentreId: s.costCentreId,
                costCentreName: s.costCentreName,
                amountPaise: s.amountPaise,
                sharePercent: s.sharePercent,
                shareBasis: orig.shareBasis ?? "percent",
                source: orig.source ?? "user",
              });
            }
          }
        }
        costAllocations = built;
      } else if (
        step === "template" &&
        line.templateRows &&
        line.templateRows.length > 0
      ) {
        const grouped = new Map<
          string,
          Array<{ costCentreId: string; percent: string | number }>
        >();
        for (const t of line.templateRows) {
          const catId = t.costCategoryId || ctx.primaryCategoryId;
          const arr = grouped.get(catId) ?? [];
          arr.push(t);
          grouped.set(catId, arr);
        }
        const built: DerivedAllocationItem[] = [];
        for (const [catId, tRows] of grouped.entries()) {
          const validRows = tRows
            .map((r) => {
              const cc = ctx.costCentresById.get(r.costCentreId);
              return cc &&
                isCentreSelectableOnDate(cc, ctx.postingDate).selectable
                ? {
                    costCentreId: cc.id,
                    costCentreName: cc.name,
                    sortOrder: cc.sortOrder,
                    code: cc.code,
                    percent: r.percent,
                  }
                : null;
            })
            .filter((x): x is NonNullable<typeof x> => x !== null);
          if (validRows.length === 0) continue;
          const split = splitByPercentPaise(absPaise, validRows);
          for (const s of split) {
            built.push({
              costCategoryId: catId,
              costCentreId: s.costCentreId,
              costCentreName: s.costCentreName,
              amountPaise: s.amountPaise,
              sharePercent: s.sharePercent,
              shareBasis: "percent",
              source: "rule",
            });
          }
        }
        costAllocations = built;
      } else {
        const candidateId =
          step === "item"
            ? (ctx.itemDefaultCostCentreId ?? ctx.itemGroupDefaultCostCentreId)
            : step === "party"
              ? ctx.partyDefaultCostCentreId
              : step === "document"
                ? ctx.documentDefaultCostCentreId
                : step === "ledger"
                  ? ctx.effectiveMode.inheritedDefaultCostCentreId
                  : null;
        if (candidateId) {
          const cc = ctx.costCentresById.get(candidateId);
          if (cc && isCentreSelectableOnDate(cc, ctx.postingDate).selectable) {
            costAllocations = [
              {
                costCategoryId: ctx.primaryCategoryId,
                costCentreId: cc.id,
                costCentreName: cc.name,
                amountPaise: absPaise,
                sharePercent: "100.0000",
                shareBasis: "derived",
                source: "default",
              },
            ];
          }
        }
      }
    }
  }

  let profitCentreId: string | null = null;
  let profitCentreSource: DerivationSource | null = null;

  if (pcEligible) {
    // Identify primary derived/selected cost centre (highest share or first) to read its defaultProfitCentreId
    const primaryCcId =
      costAllocations.length > 0
        ? [...costAllocations].sort((a, b) => b.amountPaise - a.amountPaise)[0]!
            .costCentreId
        : null;
    const ccLinkedPcId = primaryCcId
      ? (ctx.costCentresById.get(primaryCcId)?.defaultProfitCentreId ?? null)
      : null;

    for (const step of order) {
      if (profitCentreId) break;

      if (step === "user" && line.explicitProfitCentreId) {
        const pc = ctx.profitCentresById.get(line.explicitProfitCentreId);
        if (!pc) {
          errors.push(`Profit centre on line ${line.lineNo} was not found.`);
        } else {
          const sel = isCentreSelectableOnDate(pc, ctx.postingDate);
          if (!sel.selectable) {
            errors.push(`"${pc.name}" on line ${line.lineNo}: ${sel.reason}`);
          } else {
            profitCentreId = pc.id;
            profitCentreSource = "user";
          }
        }
      } else if (step === "cost_centre_default_pc" && ccLinkedPcId) {
        const pc = ctx.profitCentresById.get(ccLinkedPcId);
        if (pc && isCentreSelectableOnDate(pc, ctx.postingDate).selectable) {
          profitCentreId = pc.id;
          profitCentreSource = "default";
        }
      } else if (step === "item") {
        const id =
          ctx.itemDefaultProfitCentreId ?? ctx.itemGroupDefaultProfitCentreId;
        const pc = id ? ctx.profitCentresById.get(id) : undefined;
        if (pc && isCentreSelectableOnDate(pc, ctx.postingDate).selectable) {
          profitCentreId = pc.id;
          profitCentreSource = "default";
        }
      } else if (step === "party" && ctx.partyDefaultProfitCentreId) {
        const pc = ctx.profitCentresById.get(ctx.partyDefaultProfitCentreId);
        if (pc && isCentreSelectableOnDate(pc, ctx.postingDate).selectable) {
          profitCentreId = pc.id;
          profitCentreSource = "default";
        }
      } else if (step === "document" && ctx.documentDefaultProfitCentreId) {
        const pc = ctx.profitCentresById.get(ctx.documentDefaultProfitCentreId);
        if (pc && isCentreSelectableOnDate(pc, ctx.postingDate).selectable) {
          profitCentreId = pc.id;
          profitCentreSource = "default";
        }
      } else if (
        step === "ledger" &&
        ctx.effectiveMode.inheritedDefaultProfitCentreId
      ) {
        const pc = ctx.profitCentresById.get(
          ctx.effectiveMode.inheritedDefaultProfitCentreId,
        );
        if (pc && isCentreSelectableOnDate(pc, ctx.postingDate).selectable) {
          profitCentreId = pc.id;
          profitCentreSource = "default";
        }
      } else if (step === "company" && ctx.companyDefaultProfitCentreId) {
        const pc = ctx.profitCentresById.get(ctx.companyDefaultProfitCentreId);
        if (
          pc &&
          !pc.isSystem &&
          isCentreSelectableOnDate(pc, ctx.postingDate).selectable
        ) {
          profitCentreId = pc.id;
          profitCentreSource = "default";
        }
      } else if (
        step === "unassigned" &&
        ctx.unassignedProfitCentreId &&
        ctx.effectiveMode.profitCentreMode !== "mandatory"
      ) {
        profitCentreId = ctx.unassignedProfitCentreId;
        profitCentreSource = "default";
      }
    }
  }

  // Enforce mandatory rules unless exempt by Apply-From date
  if (!isExemptByDate) {
    if (
      ccEligible &&
      ctx.effectiveMode.costCentreMode === "mandatory" &&
      costAllocations.length === 0
    ) {
      errors.push(
        `${line.ledgerName} needs a cost centre. Choose one for line ${line.lineNo}.`,
      );
    }
    if (
      pcEligible &&
      ctx.effectiveMode.profitCentreMode === "mandatory" &&
      (!profitCentreId || profitCentreId === ctx.unassignedProfitCentreId)
    ) {
      errors.push(
        `${line.ledgerName} needs a profit centre. Choose one for line ${line.lineNo}.`,
      );
    }
  }

  return {
    costAllocations,
    profitCentreId,
    profitCentreSource,
    isExemptByDate,
    errors,
  };
}

export interface DeterministicSuggestion {
  costCentreId: string | null;
  costCentreName: string | null;
  profitCentreId: string | null;
  profitCentreName: string | null;
  count: number;
  total: number;
  confidenceLabel: string;
}

/**
 * Queries last 12 months of posted vouchers for the given (accountId, partyAccountId / item)
 * to propose the most frequently used cost centre & profit centre deterministically.
 */
export async function suggestCentreForLine(
  scope: ReportScope,
  params: {
    accountId: string;
    partyName?: string | null;
    asOfDate?: IsoDate;
  },
  customClient?: Sql,
): Promise<DeterministicSuggestion | null> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const refDate = params.asOfDate ?? scope.period.to;
    const rows = await tx.execute<{
      cost_centre_id: string | null;
      cost_centre_name: string | null;
      profit_centre_id: string | null;
      profit_centre_name: string | null;
      freq: number;
      total_cnt: number;
    }>(sql`
      WITH matching_lines AS (
        SELECT
          vl.id,
          vl.profit_centre_id,
          pc.name AS profit_centre_name,
          (
            SELECT cca.cost_centre_id
            FROM cost_centre_allocation cca
            WHERE cca.company_id = vl.company_id
              AND cca.voucher_line_id = vl.id
              AND cca.superseded_by IS NULL
            ORDER BY cca.amount_paise DESC
            LIMIT 1
          ) AS top_cc_id
        FROM voucher_line vl
        JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
        LEFT JOIN profit_centre pc ON pc.id = vl.profit_centre_id AND pc.is_system = false
        WHERE vl.company_id = ${scope.companyId}::uuid
          AND vl.account_id = ${params.accountId}::uuid
          AND v.status = 'posted'
          AND v.is_cancelled = false
          AND v.date >= (${refDate}::date - INTERVAL '12 months')
          AND v.date <= ${refDate}::date
          ${
            params.partyName
              ? sql`AND lower(COALESCE(v.party_name, '')) = lower(${params.partyName})`
              : sql``
          }
      ),
      annotated AS (
        SELECT
          ml.top_cc_id AS cost_centre_id,
          cc.name AS cost_centre_name,
          ml.profit_centre_id,
          ml.profit_centre_name,
          COUNT(*) OVER () AS total_cnt
        FROM matching_lines ml
        LEFT JOIN cost_centre cc ON cc.id = ml.top_cc_id AND cc.status = 'active'
        WHERE ml.top_cc_id IS NOT NULL OR ml.profit_centre_id IS NOT NULL
      )
      SELECT
        cost_centre_id::text,
        cost_centre_name,
        profit_centre_id::text,
        profit_centre_name,
        COUNT(*)::int AS freq,
        MAX(total_cnt)::int AS total_cnt
      FROM annotated
      GROUP BY cost_centre_id, cost_centre_name, profit_centre_id, profit_centre_name
      ORDER BY freq DESC
      LIMIT 1
    `);

    const top = rows[0];
    if (!top || top.freq <= 0) return null;
    return {
      costCentreId: top.cost_centre_id,
      costCentreName: top.cost_centre_name,
      profitCentreId: top.profit_centre_id,
      profitCentreName: top.profit_centre_name,
      count: top.freq,
      total: top.total_cnt,
      confidenceLabel: `Used ${top.freq} of last ${top.total_cnt} times`,
    };
  });
}

export interface ResolveDimensionsInput {
  voucherType: string;
  ledger: LedgerAnalysisConfig;
  groupMap: Map<string, AccountGroupAnalysisNode>;
  postingDate: string;
  explicitCostCentreId?: string | null;
  explicitProfitCentreId?: string | null;
  itemDefaultProfitCentreId?: string | null;
  stockGroupProfitCentreChain?: Array<string | null | undefined>;
  warehouseDefaultProfitCentreId?: string | null;
  salespersonCostCentreId?: string | null;
  customerCostCentreId?: string | null;
  learnedRule?: {
    costCentreId?: string | null;
    profitCentreId?: string | null;
    ruleName?: string;
  } | null;
  aiSuggestion?: {
    costCentreId?: string | null;
    profitCentreId?: string | null;
    confidence?: number;
    rationale?: string;
    autoAcceptEnabled?: boolean;
  } | null;
  costCentresById: Map<
    string,
    SelectableCentreRef & {
      ccCategoryClass?: string | null;
      type?: string | null;
    }
  >;
  profitCentresById: Map<string, SelectableCentreRef>;
  inheritedFromSales?: {
    costCentreId?: string | null;
    profitCentreId?: string | null;
  } | null;
}

export interface ResolveDimensionsResult {
  costCenterId: string | null;
  profitCenterId: string | null;
  costCenterSource: string;
  profitCenterSource: string;
  confidence: number;
  rationale: string;
  ccApplicability: string;
  pcApplicability: string;
  warnings: string[];
}

function isDemandGenCostCentre(
  cc:
    | { name: string; ccCategoryClass?: string | null; type?: string | null }
    | undefined,
): boolean {
  if (!cc) return false;
  if (
    cc.ccCategoryClass === "support_shared" ||
    cc.ccCategoryClass === "admin_overhead"
  ) {
    return true;
  }
  const lower = cc.name.trim().toLowerCase();
  return /\b(marketing|brand|advertising|pr|demand\s*gen)\b/i.test(lower);
}

/**
 * Pure, deterministic Dimension Resolution Engine (Phase 1.5).
 * Never falls back to arbitrary first DB records or stale UI state.
 */
export function resolveDimensionsForLine(
  input: ResolveDimensionsInput,
): ResolveDimensionsResult {
  const mode = resolveEffectiveAnalysisMode(input.ledger, input.groupMap);
  const ccApp = mode.ccApplicability ?? "optional";
  const pcApp = mode.pcApplicability ?? "optional";
  const warnings: string[] = [];

  // 1. Profit Centre Resolution Order
  let profitCenterId: string | null = null;
  let profitCenterSource = "UNALLOCATED_QUEUE";
  let pcRationale = "Unallocated — queued for review";

  const tryPc = (
    candidateId: string | null | undefined,
    src: string,
    why: string,
  ): boolean => {
    if (!candidateId || profitCenterId) return false;
    const pc = input.profitCentresById.get(candidateId);
    if (!pc || pc.isSystem) return false;
    if (!isCentreSelectableOnDate(pc, input.postingDate).selectable)
      return false;
    profitCenterId = pc.id;
    profitCenterSource = src;
    pcRationale = why;
    return true;
  };

  if (pcApp === "excluded" || pcApp === "not_applicable") {
    profitCenterId = null;
    profitCenterSource = "EXCLUDED";
    pcRationale = "Profit Centre excluded/not applicable for this ledger";
  } else if (pcApp === "inherited_strict" && input.inheritedFromSales) {
    tryPc(
      input.inheritedFromSales.profitCentreId,
      "INHERITED_FROM_SALES",
      "Inherited 1:1 from originating Sales line",
    );
  } else {
    tryPc(
      input.explicitProfitCentreId,
      "MANUAL_OVERRIDE",
      "Explicit user selection",
    );
    tryPc(
      input.itemDefaultProfitCentreId,
      "STOCK_ITEM_MASTER",
      "Derived from Stock Item master",
    );
    if (!profitCenterId && input.stockGroupProfitCentreChain) {
      for (const grpPc of input.stockGroupProfitCentreChain) {
        if (
          tryPc(
            grpPc,
            "STOCK_GROUP_HIERARCHY",
            "Derived from Stock Group hierarchy",
          )
        ) {
          break;
        }
      }
    }
    if (input.learnedRule?.profitCentreId) {
      tryPc(
        input.learnedRule.profitCentreId,
        "LEARNED_RULE",
        `Matched learned rule: ${input.learnedRule.ruleName ?? "Rule"}`,
      );
    }
    tryPc(
      mode.inheritedDefaultProfitCentreId,
      "LEDGER_DEFAULT",
      "Derived from Ledger / Account Group default",
    );
    tryPc(
      input.warehouseDefaultProfitCentreId,
      "WAREHOUSE_DEFAULT",
      "Derived from Warehouse / Branch mapping",
    );
    if (
      !profitCenterId &&
      input.aiSuggestion?.profitCentreId &&
      input.aiSuggestion.autoAcceptEnabled
    ) {
      tryPc(
        input.aiSuggestion.profitCentreId,
        "AI_SUGGESTION",
        input.aiSuggestion.rationale ?? "AI suggested Profit Centre",
      );
    }
  }

  // 2. Cost Centre Resolution Order
  let costCenterId: string | null = null;
  let costCenterSource = "UNALLOCATED_QUEUE";
  let ccRationale = "Unallocated — queued for review";

  const tryCc = (
    candidateId: string | null | undefined,
    src: string,
    why: string,
    options?: { allowDemandGenOnRevenueOrPurchase?: boolean },
  ): boolean => {
    if (!candidateId || costCenterId) return false;
    const cc = input.costCentresById.get(candidateId);
    if (!cc) return false;
    if (!isCentreSelectableOnDate(cc, input.postingDate).selectable)
      return false;
    if (
      !options?.allowDemandGenOnRevenueOrPurchase &&
      (input.ledger.nature === "income" || mode.isPurchaseStock) &&
      isDemandGenCostCentre(cc)
    ) {
      warnings.push(
        `Blocked demand-gen Cost Centre "${cc.name}" from auto-assignment on ${input.ledger.accountName}.`,
      );
      return false;
    }
    costCenterId = cc.id;
    costCenterSource = src;
    ccRationale = why;
    return true;
  };

  if (ccApp === "excluded" || ccApp === "not_applicable") {
    costCenterId = null;
    costCenterSource = ccApp === "excluded" ? "EXCLUDED" : "NOT_APPLICABLE";
    ccRationale =
      ccApp === "excluded"
        ? "Control/Tax ledger excluded from Cost Centre allocation"
        : "Inventory/Resale purchase — Cost Centre not applicable";
  } else if (ccApp === "inherited_strict" && input.inheritedFromSales) {
    tryCc(
      input.inheritedFromSales.costCentreId,
      "INHERITED_FROM_SALES",
      "Inherited 1:1 from originating Sales line",
      { allowDemandGenOnRevenueOrPurchase: true },
    );
  } else if (input.explicitCostCentreId) {
    const explicitCc = input.costCentresById.get(input.explicitCostCentreId);
    if (
      explicitCc &&
      (input.ledger.nature === "income" || mode.isPurchaseStock) &&
      isDemandGenCostCentre(explicitCc)
    ) {
      warnings.push(
        `Manual override assigned demand-gen Cost Centre "${explicitCc.name}" to ${input.ledger.accountName}.`,
      );
    }
    tryCc(
      input.explicitCostCentreId,
      "MANUAL_OVERRIDE",
      "Explicit user selection",
      { allowDemandGenOnRevenueOrPurchase: true },
    );
  } else if (input.ledger.nature === "income") {
    tryCc(
      input.salespersonCostCentreId,
      "SALESPERSON_TEAM",
      "Derived from Salesperson / Sales Team",
    );
    tryCc(
      input.customerCostCentreId,
      "CUSTOMER_TERRITORY",
      "Derived from Customer / Territory mapping",
    );
    if (input.learnedRule?.costCentreId) {
      tryCc(
        input.learnedRule.costCentreId,
        "LEARNED_RULE",
        `Matched learned rule: ${input.learnedRule.ruleName ?? "Rule"}`,
      );
    }
    tryCc(
      mode.inheritedDefaultCostCentreId,
      "LEDGER_DEFAULT",
      "Derived from Ledger default",
    );
  } else {
    if (input.learnedRule?.costCentreId) {
      tryCc(
        input.learnedRule.costCentreId,
        "LEARNED_RULE",
        `Matched learned rule: ${input.learnedRule.ruleName ?? "Rule"}`,
      );
    }
    tryCc(
      mode.inheritedDefaultCostCentreId,
      "LEDGER_DEFAULT",
      "Derived from Ledger / Account Group default",
    );
    if (
      !costCenterId &&
      input.aiSuggestion?.costCentreId &&
      input.aiSuggestion.autoAcceptEnabled
    ) {
      tryCc(
        input.aiSuggestion.costCentreId,
        "AI_SUGGESTION",
        input.aiSuggestion.rationale ?? "AI suggested Cost Centre",
      );
    }
  }

  return {
    costCenterId,
    profitCenterId,
    costCenterSource,
    profitCenterSource,
    confidence:
      profitCenterId || costCenterId
        ? profitCenterSource === "AI_SUGGESTION" ||
          costCenterSource === "AI_SUGGESTION"
          ? (input.aiSuggestion?.confidence ?? 0.85)
          : 1
        : 0,
    rationale: [pcRationale, ccRationale].filter(Boolean).join(" | "),
    ccApplicability: ccApp,
    pcApplicability: pcApp,
    warnings,
  };
}
