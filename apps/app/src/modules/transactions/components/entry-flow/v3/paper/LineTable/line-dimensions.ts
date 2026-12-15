import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
  largestRemainderAllocate,
  roundTo,
} from "@coridawn/contracts/money";
import type { FlowAccount } from "@coridawn/services/transactions";
import type {
  FlowCostCentreAllocationInput,
  FlowId,
  FlowLine,
  ItcEligibilityKind,
} from "@coridawn/services/transactions/flows";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import type { CpcEntryContext } from "@/components/patterns/allocation-editor-popover";
import type { GodownOption } from "@/components/patterns/godown-picker";
import type {
  SmartDimensionSuggestion,
  SmartLineBundleResult,
} from "@coridawn/services/cpc";

ensureMoneyDecimalConfig();

export type ExtendedSmartLineBundleResult = SmartLineBundleResult & {
  costCentreCandidates?: SmartDimensionSuggestion[];
  profitCentreCandidates?: SmartDimensionSuggestion[];
};

export interface CentrePickerSuggestionItem {
  id: string;
  confidenceLabel: string;
  reason?: string;
}

export function safeDecimal(
  val: string | number | null | undefined,
): Decimal {
  try {
    if (val === null || val === undefined || val === "") return D(0);
    const d = D(val);
    return d.isFinite() ? d : D(0);
  } catch {
    return D(0);
  }
}

export const ITC_ELIGIBILITY_OPTIONS: ReadonlyArray<{
  value: ItcEligibilityKind;
  label: string;
  shortLabel: string;
}> = [
  { value: "eligible", label: "Eligible (Standard Input)", shortLabel: "Eligible" },
  {
    value: "ineligible_17_5",
    label: "Ineligible u/s 17(5) (Blocked Credit)",
    shortLabel: "Blocked 17(5)",
  },
  {
    value: "capital_goods",
    label: "Capital Goods",
    shortLabel: "Capital Goods",
  },
  {
    value: "input_services",
    label: "Input Services",
    shortLabel: "Input Services",
  },
];

export function formatItcEligibilityLabel(
  itc: ItcEligibilityKind | string | null | undefined,
  short = false,
): string | null {
  if (!itc) return null;
  const hit = ITC_ELIGIBILITY_OPTIONS.find((o) => o.value === itc);
  if (!hit) return null;
  return short ? hit.shortLabel : hit.label;
}

/** Converts a decimal rupee string to non-negative integer paise via Decimal.js (ROUND_HALF_UP). */
export function decimalToPaise(val: string | number | null | undefined): number {
  try {
    const d = new Decimal(val || "0");
    if (!d.isFinite() || d.lte(0)) return 0;
    return Number.parseInt(
      d.times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString(),
      10,
    );
  } catch {
    return 0;
  }
}

export function paiseToRupees(paise: number): string {
  return D(paise).div(100).toFixed(2);
}

export function computeLineNetDecimal(
  line: Pick<FlowLine, "quantity" | "rate" | "discount">,
): Decimal {
  try {
    const qty = D(line.quantity || "0");
    const rate = D(line.rate || "0");
    const disc = D(line.discount || "0");
    const net = qty.times(rate).minus(disc);
    return net.lt(0) ? D(0) : net;
  } catch {
    return D(0);
  }
}

export function computeDiscountFromPercent(
  qty: string,
  rate: string,
  percent: string,
): { discount: string; discountPercent: string } {
  try {
    const gross = D(qty || "0").times(D(rate || "0"));
    const pct = D(percent || "0");
    const clampedPct = pct.lt(0) ? D(0) : pct.gt(100) ? D(100) : pct;
    const amt = gross.gt(0)
      ? roundTo(gross.times(clampedPct).div(100), 2)
      : D(0);
    return {
      discount: formatMoney(amt),
      discountPercent: clampedPct.toString(),
    };
  } catch {
    return { discount: "0.00", discountPercent: "0" };
  }
}

export function computeDiscountPercentFromAmount(
  qty: string,
  rate: string,
  amount: string,
): { discount: string; discountPercent: string } {
  try {
    const gross = D(qty || "0").times(D(rate || "0"));
    const amt = D(amount || "0");
    const safeAmt = amt.lt(0) ? D(0) : amt;
    const pct = gross.gt(0)
      ? roundTo(safeAmt.div(gross).times(100), 4)
      : D(0);
    return {
      discount: formatMoney(safeAmt),
      discountPercent: pct.toString(),
    };
  } catch {
    return { discount: "0.00", discountPercent: "0" };
  }
}

/**
 * Pure Decimal.js Hamilton largest-remainder split in integer paise.
 */
export function computeDecimalSplitPaise(
  totalPaise: number,
  items: ReadonlyArray<{ costCentreId: string; weight: string }>,
): number[] {
  if (items.length === 0) return [];
  const safeTotal = Math.max(0, totalPaise);
  const totalDec = D(safeTotal).div(100);
  const weights = items.map((item) => {
    try {
      const w = D(item.weight || "0");
      return w.gt(0) ? w : D(0);
    } catch {
      return D(0);
    }
  });
  const totalWeight = weights.reduce((sum, w) => sum.plus(w), D(0));
  if (totalWeight.lte(0)) return items.map(() => 0);

  const allocated = largestRemainderAllocate(totalDec, weights, 2);
  return allocated.map((share) =>
    Number.parseInt(roundTo(share.times(100), 0).toString(), 10),
  );
}

/**
 * Single guard determining whether Cost Centre allocation is not applicable
 * (resale inventory purchase/return or ledger marked not_applicable / excluded).
 */
export function isLineCostCentreNotApplicable(params: {
  flowId: FlowId;
  account?: Pick<FlowAccount, "ccApplicability" | "reservedKey"> | null;
  stockItem?: Pick<StockItemOption, "itemType"> | null;
}): boolean {
  const { account, stockItem, flowId } = params;
  if (
    account?.ccApplicability === "not_applicable" ||
    account?.ccApplicability === "excluded"
  ) {
    return true;
  }
  if (
    (flowId === "purchase" || flowId === "purchase-return") &&
    account?.reservedKey === "purchase_accounts" &&
    stockItem?.itemType !== "service"
  ) {
    return true;
  }
  return false;
}

export function resolveProfitCentreSourceLabel(
  source: FlowLine["profitCentreSource"],
): string {
  switch (source) {
    case "user":
      return "Manual";
    case "rule":
      return "Tier 0 Rule";
    case "default":
      return "Default";
    case "suggestion":
      return "AI Suggested";
    default:
      return "Inherited";
  }
}

export function resolveAllocationSummaryText(
  allocations: readonly FlowCostCentreAllocationInput[] | undefined,
  costCentresById: ReadonlyMap<string, { name: string }>,
): string | null {
  if (!allocations || allocations.length === 0) return null;
  if (allocations.length === 1) {
    const one = allocations[0]!;
    return (
      costCentresById.get(one.costCentreId)?.name ??
      one.costCentreName ??
      "Cost Centre"
    );
  }
  const names = allocations.map(
    (a) =>
      costCentresById.get(a.costCentreId)?.name ??
      a.costCentreName ??
      "Cost Centre",
  );
  const pcts = allocations
    .map((a) => {
      if (a.percent === null || a.percent === undefined || a.percent === "") {
        return null;
      }
      try {
        return roundTo(D(a.percent), 0).toString();
      } catch {
        return null;
      }
    })
    .filter((p): p is string => p !== null);

  if (names.length === 2 && pcts.length === 2) {
    return `${names[0]} / ${names[1]} (${pcts.join("/")})`;
  }
  if (pcts.length === allocations.length) {
    return `${names[0]} +${names.length - 1} (${pcts.join("/")})`;
  }
  return `${names[0]} +${names.length - 1}`;
}

export interface LineDimensionPillSummary {
  summary: string;
  tooltipLines: string[];
  isResaleNa: boolean;
  hasAnyExplicit: boolean;
  isStatistical: boolean;
}

export function formatLineDimensionPill(params: {
  line: FlowLine;
  flowId: FlowId;
  cpcContext?: CpcEntryContext | null;
  godowns?: readonly GodownOption[];
  accountsById?: ReadonlyMap<string, FlowAccount>;
  stockItemsById?: ReadonlyMap<string, StockItemOption>;
  defaultProfitCentreId?: string | null;
  defaultCostCentreId?: string | null;
  selectedGodownId?: string | null;
}): LineDimensionPillSummary {
  const {
    line,
    flowId,
    cpcContext,
    godowns = [],
    accountsById,
    stockItemsById,
    defaultProfitCentreId,
    defaultCostCentreId,
    selectedGodownId,
  } = params;

  const pcById = new Map(
    (cpcContext?.profitCentres ?? []).map((p) => [p.id, p]),
  );
  const ccById = new Map(
    (cpcContext?.costCentres ?? []).map((c) => [c.id, c]),
  );
  const godownById = new Map(godowns.map((g) => [g.id, g]));

  const lineAccount = line.accountId
    ? accountsById?.get(line.accountId)
    : undefined;
  const lineItem = line.stockItemId
    ? stockItemsById?.get(line.stockItemId)
    : undefined;
  const isResaleNa = isLineCostCentreNotApplicable({
    flowId,
    account: lineAccount,
    stockItem: lineItem,
  });

  const parts: string[] = [];
  const tooltipLines: string[] = [];

  if (cpcContext?.enabled) {
    if (cpcContext.settings?.trackProfitCentres !== false) {
      const effectivePcId = line.profitCentreId ?? defaultProfitCentreId ?? null;
      if (effectivePcId) {
        const pcName = pcById.get(effectivePcId)?.name ?? "Profit Centre";
        const isLineSpecific = Boolean(line.profitCentreId);
        parts.push(`PC: ${pcName}`);
        tooltipLines.push(
          `Profit Centre: ${pcName} (${isLineSpecific ? resolveProfitCentreSourceLabel(line.profitCentreSource) : "Header default"})`,
        );
      }
    }

    if (cpcContext.settings?.trackCostCentres !== false) {
      if (isResaleNa) {
        parts.push("CC: N/A (Inventory)");
        tooltipLines.push(
          "Cost Centre: N/A (Resale inventory posts to Balance Sheet stock; Cost Centres apply to P&L lines)",
        );
      } else if (
        line.costCentreAllocations &&
        line.costCentreAllocations.length > 0
      ) {
        const ccText =
          resolveAllocationSummaryText(line.costCentreAllocations, ccById) ??
          "Assigned";
        parts.push(`CC: ${ccText}`);
        tooltipLines.push(`Cost Centre: ${ccText}`);
      } else if (defaultCostCentreId) {
        const ccName =
          ccById.get(defaultCostCentreId)?.name ?? "Cost Centre";
        parts.push(`CC: ${ccName}`);
        tooltipLines.push(`Cost Centre: ${ccName} (Header default)`);
      }
    }
  }

  const effectiveGodownId = line.godownId ?? selectedGodownId ?? null;
  if (effectiveGodownId && godowns.length > 0 && lineItem?.itemType !== "service") {
    const whName = godownById.get(effectiveGodownId)?.name;
    if (whName) {
      parts.push(`WH: ${whName}`);
      tooltipLines.push(
        `Warehouse: ${whName}${line.godownOverridden ? " (Line override)" : ""}`,
      );
    }
  }

  if (line.itcEligibility && line.itcEligibility !== "eligible") {
    const shortItc = formatItcEligibilityLabel(line.itcEligibility, true);
    if (shortItc) {
      parts.push(`ITC: ${shortItc}`);
      tooltipLines.push(
        `GST ITC: ${formatItcEligibilityLabel(line.itcEligibility, false)}`,
      );
    }
  }

  if (line.tdsSection) {
    const tdsStr = line.tdsRate
      ? `TDS ${line.tdsSection} (${line.tdsRate}%)`
      : `TDS ${line.tdsSection}`;
    parts.push(tdsStr);
    tooltipLines.push(tdsStr);
  }

  if (line.discountPercent) {
    try {
      const dp = D(line.discountPercent);
      if (dp.gt(0)) {
        parts.push(`Disc ${roundTo(dp, 2).toString()}%`);
      }
    } catch {
      // ignore invalid discountPercent
    }
  }

  const isStatistical = line.postingType === "STATISTICAL";
  if (isStatistical) {
    tooltipLines.push("Posting Type: Statistical Only (Analytics only)");
  }

  const hasAnyExplicit = Boolean(
    line.profitCentreId ||
      (line.costCentreAllocations && line.costCentreAllocations.length > 0) ||
      line.godownOverridden ||
      line.internalOrderId ||
      line.itcEligibility ||
      line.tdsSection ||
      isStatistical,
  );

  return {
    summary: parts.length > 0 ? parts.join(" · ") : "Dimensions",
    tooltipLines,
    isResaleNa,
    hasAnyExplicit,
    isStatistical,
  };
}

/**
 * Extracts up to 2 deduplicated candidate suggestions for inline CostCentrePicker / ProfitCentrePicker.
 */
export function buildCentrePickerSuggestions(
  bundle: ExtendedSmartLineBundleResult | null | undefined,
  dimension: "cost_centre" | "profit_centre",
  fallback?: { id?: string | null; reason?: string | null } | null,
): CentrePickerSuggestionItem[] {
  const out: CentrePickerSuggestionItem[] = [];
  const seen = new Set<string>();

  const pushCandidate = (
    id: string | null | undefined,
    confidenceLabel: string,
    reason?: string | null,
  ) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push({
      id,
      confidenceLabel,
      ...(reason ? { reason } : {}),
    });
  };

  if (dimension === "cost_centre") {
    for (const c of bundle?.costCentreCandidates ?? []) {
      pushCandidate(c.id, c.confidenceLabel, c.reason);
      if (out.length >= 2) return out;
    }
    if (bundle?.costCentre) {
      pushCandidate(
        bundle.costCentre.id,
        bundle.costCentre.confidenceLabel,
        bundle.costCentre.reason,
      );
    }
  } else {
    for (const p of bundle?.profitCentreCandidates ?? []) {
      pushCandidate(p.id, p.confidenceLabel, p.reason);
      if (out.length >= 2) return out;
    }
    if (bundle?.profitCentre) {
      pushCandidate(
        bundle.profitCentre.id,
        bundle.profitCentre.confidenceLabel,
        bundle.profitCentre.reason,
      );
    }
  }

  if (out.length < 2 && fallback?.id) {
    pushCandidate(fallback.id, "Rule", fallback.reason ?? "Suggested default");
  }

  return out.slice(0, 2);
}

/**
 * Human-readable breakdown lines for multi-CC split hover tooltips (never emits raw UUIDs).
 */
export function formatAllocationBreakdownLines(
  allocations: readonly FlowCostCentreAllocationInput[] | undefined,
  costCentresById: ReadonlyMap<string, { name: string }>,
): string[] {
  if (!allocations || allocations.length === 0) return [];
  return allocations.map((a) => {
    const name =
      costCentresById.get(a.costCentreId)?.name ??
      a.costCentreName ??
      "Cost Centre";
    let pctStr: string | null = null;
    if (a.percent !== null && a.percent !== undefined && a.percent !== "") {
      const p = safeDecimal(a.percent);
      pctStr = `${roundTo(p, 2).toString()}%`;
    }
    let amtStr: string | null = null;
    if (a.amount !== null && a.amount !== undefined && a.amount !== "") {
      amtStr = `₹${formatMoney(safeDecimal(a.amount))}`;
    } else if (typeof a.amountPaise === "number" && a.amountPaise > 0) {
      amtStr = `₹${paiseToRupees(a.amountPaise)}`;
    }
    const details = [pctStr, amtStr].filter(Boolean).join(" · ");
    return details ? `${name}: ${details}` : name;
  });
}

export function buildInlineBundleSummary(params: {
  bundle: ExtendedSmartLineBundleResult;
  needsPc: boolean;
  needsCc: boolean;
  needsLedger: boolean;
  needsGodown: boolean;
  profitCentresById: ReadonlyMap<string, { name: string }>;
  costCentresById: ReadonlyMap<string, { name: string }>;
  accountsById: ReadonlyMap<string, { name: string }>;
  godownsById: ReadonlyMap<string, { name: string }>;
}): {
  parts: string[];
  hasActionable: boolean;
  canRemember: boolean;
} {
  const {
    bundle,
    needsPc,
    needsCc,
    needsLedger,
    needsGodown,
    profitCentresById,
    costCentresById,
    accountsById,
    godownsById,
  } = params;
  const parts: string[] = [];

  if (needsPc && bundle.profitCentre) {
    const pcName =
      profitCentresById.get(bundle.profitCentre.id)?.name ??
      bundle.profitCentre.name;
    if (pcName) parts.push(`PC: ${pcName}`);
  }
  if (needsCc && !bundle.recommendedCostCentreNa) {
    if (bundle.suggestedSplitTemplate) {
      parts.push(`Split: ${bundle.suggestedSplitTemplate.name}`);
    } else if (bundle.costCentre) {
      const ccName =
        costCentresById.get(bundle.costCentre.id)?.name ??
        bundle.costCentre.name;
      if (ccName) parts.push(`CC: ${ccName}`);
    }
  }
  if (needsLedger && bundle.suggestedLedger) {
    const acctName =
      accountsById.get(bundle.suggestedLedger.id)?.name ??
      bundle.suggestedLedger.name;
    if (acctName) parts.push(`Ledger: ${acctName}`);
  }
  if (needsGodown && bundle.suggestedGodown) {
    const gdName =
      godownsById.get(bundle.suggestedGodown.id)?.name ??
      bundle.suggestedGodown.name;
    if (gdName) parts.push(`WH: ${gdName}`);
  }

  const canRemember = Boolean(
    (needsCc && !bundle.recommendedCostCentreNa && bundle.costCentre) ||
      (needsPc && bundle.profitCentre) ||
      (needsLedger && bundle.suggestedLedger),
  );

  return {
    parts,
    hasActionable: parts.length > 0,
    canRemember,
  };
}
