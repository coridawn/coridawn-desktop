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
  defaultCostCentreId: string | null;
  defaultProfitCentreId: string | null;
}

const NON_OPERATING_SYSTEM_LEDGER_NAMES = new Set([
  "round off",
  "opening balance difference",
  "profit & loss a/c",
]);

/**
 * Returns true for party control ledgers and non-operating system ledgers
 * (Balance Sheet, Duties & Taxes, Round Off, Opening Balance Difference).
 * Operating system P&L ledgers like Sales Account, Purchase Account,
 * Sales Return, and Purchase Return are NOT non-operating control ledgers
 * and MUST remain eligible for Cost/Profit Centre allocation.
 */
export function isNonOperatingControlLedger(
  ledger: Pick<
    LedgerAnalysisConfig,
    "accountName" | "nature" | "isParty" | "isSystem"
  >,
  groupChain: Array<Pick<AccountGroupAnalysisNode, "name" | "reservedKey">>,
): boolean {
  if (ledger.isParty) return true;
  if (!ledger.isSystem) return false;
  if (ledger.nature !== "income" && ledger.nature !== "expense") return true;
  const isTaxGroup = groupChain.some(
    (g) =>
      g.reservedKey === "duties_taxes" ||
      g.name.trim().toLowerCase() === "duties & taxes",
  );
  if (isTaxGroup) return true;
  const normalizedName = ledger.accountName.trim().toLowerCase();
  if (NON_OPERATING_SYSTEM_LEDGER_NAMES.has(normalizedName)) return true;
  return false;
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
  defaultCostCentreId: string | null;
  defaultProfitCentreId: string | null;
}

export interface EffectiveAnalysisMode {
  costCentreMode: AnalysisMode;
  profitCentreMode: AnalysisMode;
  isControlLedger?: boolean;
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
  if (isNonOperatingControl && !overrides?.allowBalanceSheetLedgers) {
    costCentreMode = "none";
    profitCentreMode = "none";
  }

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
    isControlLedger: isNonOperatingControl,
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
  const ccEligible =
    ctx.trackCostCentres &&
    (ctx.effectiveMode.costCentreMode !== "none" ||
      (!ctx.effectiveMode.isControlLedger &&
        (line.explicitCostAllocations?.length ?? 0) > 0)) &&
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
        for (const a of line.explicitCostAllocations) {
          const catId = a.costCategoryId || ctx.primaryCategoryId;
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
