import type { CpcTransactionClass, PnlImpactStatus } from "./types";

export interface ClassifiableVoucherLine {
  voucherId: string;
  voucherType: string;
  voucherSubtype: string | null;
  referenceId: string | null;
  lineId: string;
  accountGroupId: string;
  reservedKey: string | null;
  nature: string; // 'income' | 'expense' | 'asset' | 'liability' | 'equity'
  debitPaise: number;
  creditPaise: number;
  ledgerName?: string | null;
  isCogsLedger?: boolean;
  costCentreType?: string | null;
  postingType?: "REAL" | "STATISTICAL";
  persistedTransactionClass?: string | null;
  persistedPnlImpactStatus?: string | null;
}

export interface ClassifiedLineResult {
  transactionClass: CpcTransactionClass;
  pnlImpactStatus: PnlImpactStatus;
  bucket:
    | "revenue"
    | "cogs"
    | "direct_opex"
    | "shared_overhead"
    | "allocated_overhead_in"
    | "allocated_overhead_out"
    | "excluded";
  /**
   * Management P&L contribution in paise with strict account-nature polarity:
   * - revenue: +credit - debit (debits reduce revenue, never add to expense)
   * - cogs / direct_opex / shared_overhead: +debit - credit (credits reduce cost, never add to revenue)
   * - excluded: 0
   */
  revenuePaise: number;
  cogsPaise: number;
  directOpexPaise: number;
  sharedOverheadPaise: number;
  netExpensePaise: number;
  netPnlPaise: number;
  badgeLabel: string;
  impactLabel: string;
  isExcludedFromPnl: boolean;
}

const COGS_LEDGER_NAME_RE =
  /\b(cost\s+of\s+goods\s+sold|cost\s+of\s+sales|cogs)\b/i;

export function isCogsVoucherLine(line: {
  reservedKey: string | null;
  nature: string;
  ledgerName?: string | null;
  isCogsLedger?: boolean;
  voucherSubtype?: string | null;
}): boolean {
  if (line.nature !== "expense") return false;
  if (line.reservedKey === "cost_of_goods_sold") return true;
  if (line.isCogsLedger) return true;
  if (line.ledgerName && COGS_LEDGER_NAME_RE.test(line.ledgerName)) return true;
  if (
    line.reservedKey === "direct_expenses" &&
    (line.voucherSubtype === "stock_perpetual_journal" ||
      line.voucherSubtype === "stock_perpetual_journal_reversal")
  ) {
    return true;
  }
  return false;
}

const DIRECT_COST_RESERVED_KEYS = new Set([
  "direct_expenses",
  "cost_of_goods_sold",
  "purchase_accounts",
]);

const SHARED_OVERHEAD_CC_TYPES = new Set([
  "administration",
  "other",
  "service",
]);

/**
 * Identifies all voucher_line IDs representing perpetual-inventory purchase-to-stock
 * reclassifications (`PUR/26-27/0001` Debit `Purchase Account` matched by
 * `JRN/26-27/0031` Credit `Purchase Account` in `stock_perpetual_journal`, and their reversals).
 *
 * Keeps both legs tagged `INVENTORY_RECLASSIFICATION` so Register & Reconciliation show
 * full audit lineage while P&L reports never count inventory capitalization as P&L activity.
 */
export function detectPerpetualInventoryReclassLineIds(
  lines: ReadonlyArray<{
    voucherId: string;
    voucherType: string;
    voucherSubtype: string | null;
    referenceId: string | null;
    lineId: string;
    reservedKey: string | null;
    nature: string;
  }>,
): {
  reclassLineIds: Set<string>;
  perpetualPurchaseVoucherIds: Set<string>;
} {
  const reclassLineIds = new Set<string>();
  const perpetualPurchaseVoucherIds = new Set<string>();

  for (const l of lines) {
    const isPerpSub =
      l.voucherSubtype === "stock_perpetual_journal" ||
      l.voucherSubtype === "stock_perpetual_journal_reversal";
    if (!isPerpSub) continue;
    if (l.reservedKey === "purchase_accounts") {
      reclassLineIds.add(l.lineId);
      if (l.referenceId) {
        perpetualPurchaseVoucherIds.add(l.referenceId);
      }
    }
  }

  for (const l of lines) {
    if (
      l.reservedKey === "purchase_accounts" &&
      perpetualPurchaseVoucherIds.has(l.voucherId)
    ) {
      reclassLineIds.add(l.lineId);
    }
  }

  return { reclassLineIds, perpetualPurchaseVoucherIds };
}

export function transactionClassLabel(cls: CpcTransactionClass): string {
  switch (cls) {
    case "SALES_REVENUE":
      return "Sales Revenue";
    case "SALES_RETURN_CREDIT_NOTE":
      return "Sales Return / Credit Note";
    case "COGS":
      return "COGS";
    case "COGS_REVERSAL":
      return "COGS Reversal";
    case "DIRECT_DEPT_EXPENSE":
      return "Direct Dept Expense";
    case "SHARED_OVERHEAD_EXPENSE":
      return "Shared Overhead";
    case "OVERHEAD_ALLOCATION_IN":
      return "Overhead Allocation In";
    case "OVERHEAD_ALLOCATION_OUT":
      return "Overhead Allocation Out";
    case "INVENTORY_RECLASSIFICATION":
      return "Inventory Reclassification";
    case "BALANCE_SHEET_MOVEMENT":
      return "Balance Sheet Movement";
    case "STATISTICAL_ONLY":
      return "Statistical Only";
  }
}

export function pnlImpactLabel(status: PnlImpactStatus): string {
  switch (status) {
    case "INCLUDED_PNL":
      return "Included in P&L";
    case "INCLUDED_ALLOCATION":
      return "Included (Allocation)";
    case "EXCLUDED_INVENTORY_RECLASS":
      return "Excluded — Inventory Reclass";
    case "EXCLUDED_BALANCE_SHEET":
      return "Excluded — Balance Sheet";
    case "EXCLUDED_STATISTICAL":
      return "Statistical";
  }
}

/**
 * Canonical classifier for every voucher line evaluated by Cost & Profit Centre
 * reports, Reconciliation, Voucher Register, and Excel/PDF Exports.
 *
 * Strictly enforces account-nature polarity:
 * - Credits to expense/purchase ledgers reduce expense, NEVER create Revenue.
 * - Debits to income/sales ledgers reduce revenue, NEVER create Expense.
 */
export function classifyCpcTransactionLine(
  line: ClassifiableVoucherLine,
  opts?: {
    isInventoryReclassification?: boolean;
    overrideAmountPaise?: number;
  },
): ClassifiedLineResult {
  if (line.postingType === "STATISTICAL") {
    return {
      transactionClass: "STATISTICAL_ONLY",
      pnlImpactStatus: "EXCLUDED_STATISTICAL",
      bucket: "excluded",
      revenuePaise: 0,
      cogsPaise: 0,
      directOpexPaise: 0,
      sharedOverheadPaise: 0,
      netExpensePaise: 0,
      netPnlPaise: 0,
      badgeLabel: transactionClassLabel("STATISTICAL_ONLY"),
      impactLabel: pnlImpactLabel("EXCLUDED_STATISTICAL"),
      isExcludedFromPnl: true,
    };
  }

  const lineTotalPaise = Math.max(line.debitPaise, line.creditPaise);
  const scalePaise =
    opts?.overrideAmountPaise !== undefined && lineTotalPaise > 0
      ? opts.overrideAmountPaise
      : null;

  const effCredit =
    scalePaise !== null && line.creditPaise >= line.debitPaise
      ? scalePaise
      : scalePaise !== null
        ? 0
        : line.creditPaise;
  const effDebit =
    scalePaise !== null && line.debitPaise > line.creditPaise
      ? scalePaise
      : scalePaise !== null
        ? 0
        : line.debitPaise;

  const isExplicitReclass =
    opts?.isInventoryReclassification === true ||
    line.persistedTransactionClass === "INVENTORY_RECLASSIFICATION" ||
    line.persistedPnlImpactStatus === "EXCLUDED_INVENTORY_RECLASS";

  if (isExplicitReclass) {
    return {
      transactionClass: "INVENTORY_RECLASSIFICATION",
      pnlImpactStatus: "EXCLUDED_INVENTORY_RECLASS",
      bucket: "excluded",
      revenuePaise: 0,
      cogsPaise: 0,
      directOpexPaise: 0,
      sharedOverheadPaise: 0,
      netExpensePaise: 0,
      netPnlPaise: 0,
      badgeLabel: transactionClassLabel("INVENTORY_RECLASSIFICATION"),
      impactLabel: pnlImpactLabel("EXCLUDED_INVENTORY_RECLASS"),
      isExcludedFromPnl: true,
    };
  }

  if (line.nature !== "income" && line.nature !== "expense") {
    return {
      transactionClass: "BALANCE_SHEET_MOVEMENT",
      pnlImpactStatus: "EXCLUDED_BALANCE_SHEET",
      bucket: "excluded",
      revenuePaise: 0,
      cogsPaise: 0,
      directOpexPaise: 0,
      sharedOverheadPaise: 0,
      netExpensePaise: 0,
      netPnlPaise: 0,
      badgeLabel: transactionClassLabel("BALANCE_SHEET_MOVEMENT"),
      impactLabel: pnlImpactLabel("EXCLUDED_BALANCE_SHEET"),
      isExcludedFromPnl: true,
    };
  }

  if (line.nature === "income") {
    const netRevenuePaise = effCredit - effDebit;
    const txClass: CpcTransactionClass =
      effDebit > effCredit || line.voucherType === "credit_note"
        ? "SALES_RETURN_CREDIT_NOTE"
        : "SALES_REVENUE";
    return {
      transactionClass: txClass,
      pnlImpactStatus: "INCLUDED_PNL",
      bucket: "revenue",
      revenuePaise: netRevenuePaise,
      cogsPaise: 0,
      directOpexPaise: 0,
      sharedOverheadPaise: 0,
      netExpensePaise: 0,
      netPnlPaise: netRevenuePaise,
      badgeLabel: transactionClassLabel(txClass),
      impactLabel: pnlImpactLabel("INCLUDED_PNL"),
      isExcludedFromPnl: false,
    };
  }

  // Expense nature: positive = net debit (increases cost), negative = net credit (reduces cost)
  const netCostPaise = effDebit - effCredit;

  if (isCogsVoucherLine(line)) {
    const txClass: CpcTransactionClass =
      effCredit > effDebit ? "COGS_REVERSAL" : "COGS";
    return {
      transactionClass: txClass,
      pnlImpactStatus: "INCLUDED_PNL",
      bucket: "cogs",
      revenuePaise: 0,
      cogsPaise: netCostPaise,
      directOpexPaise: 0,
      sharedOverheadPaise: 0,
      netExpensePaise: netCostPaise,
      netPnlPaise: -netCostPaise,
      badgeLabel: transactionClassLabel(txClass),
      impactLabel: pnlImpactLabel("INCLUDED_PNL"),
      isExcludedFromPnl: false,
    };
  }

  const isSharedOverhead =
    line.reservedKey === "indirect_expenses" ||
    (line.costCentreType != null &&
      SHARED_OVERHEAD_CC_TYPES.has(line.costCentreType) &&
      !DIRECT_COST_RESERVED_KEYS.has(line.reservedKey ?? ""));

  if (isSharedOverhead) {
    return {
      transactionClass: "SHARED_OVERHEAD_EXPENSE",
      pnlImpactStatus: "INCLUDED_PNL",
      bucket: "shared_overhead",
      revenuePaise: 0,
      cogsPaise: 0,
      directOpexPaise: 0,
      sharedOverheadPaise: netCostPaise,
      netExpensePaise: netCostPaise,
      netPnlPaise: -netCostPaise,
      badgeLabel: transactionClassLabel("SHARED_OVERHEAD_EXPENSE"),
      impactLabel: pnlImpactLabel("INCLUDED_PNL"),
      isExcludedFromPnl: false,
    };
  }

  return {
    transactionClass: "DIRECT_DEPT_EXPENSE",
    pnlImpactStatus: "INCLUDED_PNL",
    bucket: "direct_opex",
    revenuePaise: 0,
    cogsPaise: 0,
    directOpexPaise: netCostPaise,
    sharedOverheadPaise: 0,
    netExpensePaise: netCostPaise,
    netPnlPaise: -netCostPaise,
    badgeLabel: transactionClassLabel("DIRECT_DEPT_EXPENSE"),
    impactLabel: pnlImpactLabel("INCLUDED_PNL"),
    isExcludedFromPnl: false,
  };
}
