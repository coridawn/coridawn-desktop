import Decimal from "decimal.js";
import { z } from "zod";
import {
  isoDateSchema,
  moneySchema,
  quantitySchema,
  type IsoDate,
  type Money,
  type Quantity,
  type ReportScope,
  ZERO,
} from "./common";

// ---------------------------------------------------------------------------
// TaxEngine — Lane E owns the real implementation. Everyone else calls this.
// Rates are NEVER hard-coded: every rate arrives as a tax_rate row id and the
// engine reads percent / cess / verified from that row.
// ---------------------------------------------------------------------------

export const taxDocumentLineSchema = z.object({
  lineId: z.string().min(1),
  hsnSac: z.string().nullable().optional(),
  /** Value the rate applies to, exclusive of tax unless the document is inclusive. */
  taxableValue: moneySchema,
  /** Foreign key into tax_rate. Null means "no tax row chosen" -> the engine must not guess. */
  taxRateId: z.string().uuid().nullable(),
  /** Negative-value line (discount) applied before tax. */
  isDiscountLine: z.boolean().optional(),
});

export const gstSupplyTypeSchema = z.enum([
  "regular",
  "export_wp",
  "export_wop",
  "sez_wp",
  "sez_wop",
  "deemed_export",
]);

export type GstSupplyType = z.infer<typeof gstSupplyTypeSchema>;

export const gstRegistrationTypeSchema = z.enum([
  "regular",
  "composition",
  "unregistered",
]);

export type GstRegistrationType = z.infer<typeof gstRegistrationTypeSchema>;

export const taxDocumentSchema = z.object({
  companyId: z.string().uuid(),
  documentType: z.enum(["sales", "purchase", "credit_note", "debit_note"]),
  date: isoDateSchema,
  supplierStateCode: z.string().length(2).nullable(),
  recipientStateCode: z.string().length(2).nullable(),
  placeOfSupplyStateCode: z.string().length(2).nullable().optional(),
  supplyType: gstSupplyTypeSchema.optional().default("regular"),
  supplierRegistrationType: gstRegistrationTypeSchema.nullable().optional(),
  recipientRegistrationType: gstRegistrationTypeSchema.nullable().optional(),
  isReverseCharge: z.boolean().optional(),
  isTaxInclusive: z.boolean().default(false),
  lines: z.array(taxDocumentLineSchema).min(1),
  roundOffTo: z.enum(["0.05", "0.10", "1"]).nullable().optional(),
});

export type TaxDocument = z.input<typeof taxDocumentSchema>;
export type TaxDocumentLine = z.input<typeof taxDocumentLineSchema>;

export interface TaxResultLine {
  lineId: string;
  taxableValue: Money;
  cgst: Money;
  sgst: Money;
  igst: Money;
  cess: Money;
  total: Money;
  taxRateId: string | null;
  /** Percent as a decimal string, e.g. "18.00". "0.00" when untaxed. */
  ratePercent: Money;
  /** False when the tax_rate row is a dev-placeholder or unverified (D4). */
  rateVerified: boolean;
}

export interface TaxResult {
  lines: TaxResultLine[];
  taxableValue: Money;
  cgst: Money;
  sgst: Money;
  igst: Money;
  cess: Money;
  roundOff: Money;
  grandTotal: Money;
  /** True when any line used an unverified rate: the UI must show "Rates not verified". */
  hasUnverifiedRates: boolean;
  /**
   * Statutory questions this engine could not answer. Each entry names a row in
   * docs/ca-signoff.md marked UNRESOLVED. Never invent a rate to fill a gap.
   */
  unresolved: string[];
  isInterState?: boolean;
  isUtgst?: boolean;
  supplyType?: GstSupplyType;
  isReverseCharge?: boolean;
  taxDisabledReason?: string | null;
}

export interface TaxEngine {
  computeDocumentTax(doc: TaxDocument): Promise<TaxResult>;
}

function zeroLine(line: TaxDocumentLine): TaxResultLine {
  return {
    lineId: line.lineId,
    taxableValue: line.taxableValue,
    cgst: ZERO,
    sgst: ZERO,
    igst: ZERO,
    cess: ZERO,
    total: line.taxableValue,
    taxRateId: line.taxRateId ?? null,
    ratePercent: ZERO,
    rateVerified: true,
  };
}

/**
 * No-op engine: zero tax. Lets Lanes A, B, C and the dashboard run before Lane E lands.
 * It deliberately reports no unresolved items — it makes no statutory claim at all.
 */
export const noopTaxEngine: TaxEngine = {
  async computeDocumentTax(doc) {
    const parsed = taxDocumentSchema.parse(doc);
    const lines = parsed.lines.map(zeroLine);
    const taxableValue = lines.reduce(
      (sum, l) => sum.plus(new Decimal(l.taxableValue)),
      new Decimal(0),
    );
    return {
      lines,
      taxableValue: taxableValue.toFixed(2),
      cgst: ZERO,
      sgst: ZERO,
      igst: ZERO,
      cess: ZERO,
      roundOff: ZERO,
      grandTotal: taxableValue.toFixed(2),
      hasUnverifiedRates: false,
      unresolved: [],
    };
  },
};

// ---------------------------------------------------------------------------
// StockEngine — Lane B owns the real implementation (weighted average, D2).
// ---------------------------------------------------------------------------

export const stockMovementSchema = z.object({
  companyId: z.string().uuid(),
  stockItemId: z.string().uuid(),
  godownId: z.string().uuid().nullable(),
  voucherId: z.string().uuid().nullable(),
  voucherLineId: z.string().uuid().nullable(),
  deliveryNoteId: z.string().uuid().optional().nullable(),
  batchName: z.string().optional().nullable(),
  serialNumber: z.string().optional().nullable(),
  manufacturingDate: isoDateSchema.optional().nullable(),
  expiryDate: isoDateSchema.optional().nullable(),
  direction: z.enum(["in", "out"]),
  quantity: quantitySchema,
  enteredQty: z.string().optional().nullable(),
  enteredUnitId: z.string().uuid().optional().nullable(),
  enteredUnitSymbol: z.string().optional().nullable(),
  conversionFactor: z.string().optional().nullable(),
  baseQty: z.string().optional().nullable(),
  ratePerEnteredUnit: z.string().optional().nullable(),
  rate: moneySchema,
  amount: moneySchema,
  date: isoDateSchema,
  /** Idempotency guard: re-recording the same voucher line must not double-count. */
  idempotencyKey: z.string().min(1),
});

export type StockMovement = z.input<typeof stockMovementSchema>;

export interface StockLevel {
  stockItemId: string;
  stockItemName: string;
  godownId: string | null;
  godownName: string | null;
  unitSymbol: string | null;
  quantity: Quantity;
  /** Weighted-average rate as at the query date (D2). */
  valuationRate: Money;
  value: Money;
  reorderLevel: Quantity | null;
  openingQuantity?: Quantity;
  openingValue?: Money;
  inwardQuantity?: Quantity;
  inwardValue?: Money;
  outwardQuantity?: Quantity;
  outwardValue?: Money;
}

export interface StockLevelQuery {
  companyId: string;
  stockItemIds?: string[];
  godownId?: string | null;
  /** Defaults to today. Levels are a point-in-time snapshot. */
  asOf?: IsoDate;
}

export interface StockEngine {
  recordMovement(movement: StockMovement): Promise<void>;
  getLevels(query: StockLevelQuery): Promise<StockLevel[]>;
}

/** No-op engine: accepts movements, reports no stock. */
export const noopStockEngine: StockEngine = {
  async recordMovement() {
    // Lane B replaces this.
  },
  async getLevels() {
    return [];
  },
};

// ---------------------------------------------------------------------------
// ReportQueries — Lane C owns the real implementation; the dashboard, Lane D
// and the AI tools all read through this one interface.
// ---------------------------------------------------------------------------

export interface TrialBalanceRow {
  accountId: string;
  accountName: string;
  groupName: string;
  nature: "asset" | "liability" | "equity" | "income" | "expense" | "other";
  openingDr: Money;
  openingCr: Money;
  periodDr: Money;
  periodCr: Money;
  closingDr: Money;
  closingCr: Money;
}

export interface TrialBalance {
  asOf: IsoDate;
  rows: TrialBalanceRow[];
  totalDebit: Money;
  totalCredit: Money;
  isBalanced: boolean;
}

export interface LedgerRow {
  date: IsoDate;
  voucherId: string;
  voucherNumber: string;
  voucherType: string;
  narration: string | null;
  debit: Money;
  credit: Money;
  balance: Money;
  balanceType: "Dr" | "Cr";
  isReversal: boolean;
}

export interface LedgerReport {
  accountId: string;
  accountName: string;
  from: IsoDate;
  to: IsoDate;
  openingBalance: Money;
  openingBalanceType: "Dr" | "Cr";
  rows: LedgerRow[];
  totalDebit: Money;
  totalCredit: Money;
  closingBalance: Money;
  closingBalanceType: "Dr" | "Cr";
}

export interface DayBookLine {
  accountId: string;
  accountName: string;
  debit: Money;
  credit: Money;
}

export interface DayBookRow {
  voucherId: string;
  voucherNumber: string;
  voucherType: string;
  date: IsoDate;
  partyName: string | null;
  narration: string | null;
  status: "draft" | "posted" | "reversed" | "amended";
  totalDebit: Money;
  totalCredit: Money;
  lines: DayBookLine[];
}

export type AgeingBucket =
  "current" | "days_1_30" | "days_31_60" | "days_61_90" | "over_90";

export interface AgeingRow {
  bucket: AgeingBucket;
  amount: Money;
  partyCount: number;
}

export interface OutstandingRow {
  accountId: string;
  partyName: string;
  totalDue: Money;
  overdue: Money;
  buckets: Record<AgeingBucket, Money>;
  openBillCount: number;
  lastEntryDate: IsoDate | null;
  msmeNumber?: string | null;
  msmeCategory?: "micro" | "small" | "medium" | null;
  msme43BhStatus?: "overdue_43bh" | "within_limit" | "exempt_medium" | null;
}

export interface OutstandingReport {
  asOf: IsoDate;
  rows: OutstandingRow[];
  ageing: AgeingRow[];
  total: Money;
}

export interface StatementRow {
  accountName: string;
  amount: Money;
}

export interface ProfitAndLoss {
  from: IsoDate;
  to: IsoDate;
  income: StatementRow[];
  expenses: StatementRow[];
  totalIncome: Money;
  totalExpenses: Money;
  netProfit: Money;
  /** "Dr" = loss, "Cr" = profit. */
  netProfitType: "Dr" | "Cr";
}

export interface BalanceSheet {
  asOf: IsoDate;
  assets: StatementRow[];
  liabilities: StatementRow[];
  totalAssets: Money;
  totalLiabilities: Money;
  isBalanced: boolean;
}

export type ObservationSeverity = "info" | "warning" | "critical";

export interface Observation {
  id: string;
  severity: ObservationSeverity;
  /** Plain-language label (v13 section 3.7), never the accounting term alone. */
  title: string;
  detail: string;
  href: string | null;
  /** Preset question the Explain action hands to the AI panel. */
  explainQuestion: string | null;
}

export interface Kpi {
  key: string;
  label: string;
  value: Money;
  previousValue: Money | null;
  /** Null when there is no previous period to compare against. */
  changePercent: string | null;
  href: string;
  explainQuestion: string;
}

export interface DashboardSummary {
  period: ReportScope["period"];
  kpis: Kpi[];
  observations: Observation[];
}

export interface TrendPoint {
  date: IsoDate;
  label: string;
  sales: Money;
  purchases: Money;
}

export interface TopCustomerRow {
  accountId: string;
  name: string;
  revenue: Money;
  outstanding: Money;
  lastEntryDate: IsoDate | null;
}

export interface ExpenseBreakdownRow {
  accountName: string;
  groupName: string;
  amount: Money;
  /** Share of total expenses, decimal string percent e.g. "23.50". */
  sharePercent: Money;
}

export interface CashFlowPoint {
  label: string;
  inflow: Money;
  outflow: Money;
  net: Money;
}

export interface OverdueInvoiceRow {
  voucherId: string;
  voucherNumber: string;
  date: IsoDate;
  partyName: string;
  amount: Money;
  received: Money;
  outstanding: Money;
  dueDate: IsoDate | null;
  daysLate: number;
}

export interface RecentEntryRow {
  voucherId: string;
  voucherNumber: string;
  voucherType: string;
  date: IsoDate;
  partyName: string | null;
  amount: Money;
  status: "draft" | "posted" | "reversed" | "amended";
}

export interface ReportQueries {
  getTrialBalance(scope: ReportScope, asOf?: IsoDate): Promise<TrialBalance>;
  getLedger(scope: ReportScope, accountId: string): Promise<LedgerReport>;
  getDayBook(scope: ReportScope): Promise<DayBookRow[]>;
  getReceivables(
    scope: ReportScope,
    asOf?: IsoDate,
  ): Promise<OutstandingReport>;
  getPayables(scope: ReportScope, asOf?: IsoDate): Promise<OutstandingReport>;
  getProfitAndLoss(scope: ReportScope): Promise<ProfitAndLoss>;
  getBalanceSheet(scope: ReportScope, asOf?: IsoDate): Promise<BalanceSheet>;
  getDashboardSummary(scope: ReportScope): Promise<DashboardSummary>;
  getSalesTrend(scope: ReportScope): Promise<TrendPoint[]>;
  getTopCustomers(
    scope: ReportScope,
    limit?: number,
  ): Promise<TopCustomerRow[]>;
  getExpenseBreakdown(
    scope: ReportScope,
    limit?: number,
  ): Promise<ExpenseBreakdownRow[]>;
  getCashFlow(scope: ReportScope): Promise<CashFlowPoint[]>;
  listOverdueInvoices(
    scope: ReportScope,
    limit?: number,
  ): Promise<OverdueInvoiceRow[]>;
  listRecentEntries(
    scope: ReportScope,
    limit?: number,
  ): Promise<RecentEntryRow[]>;
}

const EMPTY_AGEING: Record<AgeingBucket, Money> = {
  current: ZERO,
  days_1_30: ZERO,
  days_31_60: ZERO,
  days_61_90: ZERO,
  over_90: ZERO,
};

/**
 * No-op ReportQueries: every shape returns real zeros and empty lists so the
 * dashboard renders an honest empty state instead of fixtures. Lane C replaces it.
 */
export const noopReportQueries: ReportQueries = {
  async getTrialBalance(scope, asOf) {
    return {
      asOf: asOf ?? scope.period.to,
      rows: [],
      totalDebit: ZERO,
      totalCredit: ZERO,
      isBalanced: true,
    };
  },
  async getLedger(scope, accountId) {
    return {
      accountId,
      accountName: "",
      from: scope.period.from,
      to: scope.period.to,
      openingBalance: ZERO,
      openingBalanceType: "Dr",
      rows: [],
      totalDebit: ZERO,
      totalCredit: ZERO,
      closingBalance: ZERO,
      closingBalanceType: "Dr",
    };
  },
  async getDayBook() {
    return [];
  },
  async getReceivables(scope, asOf) {
    return { asOf: asOf ?? scope.period.to, rows: [], ageing: [], total: ZERO };
  },
  async getPayables(scope, asOf) {
    return { asOf: asOf ?? scope.period.to, rows: [], ageing: [], total: ZERO };
  },
  async getProfitAndLoss(scope) {
    return {
      from: scope.period.from,
      to: scope.period.to,
      income: [],
      expenses: [],
      totalIncome: ZERO,
      totalExpenses: ZERO,
      netProfit: ZERO,
      netProfitType: "Cr",
    };
  },
  async getBalanceSheet(scope, asOf) {
    return {
      asOf: asOf ?? scope.period.to,
      assets: [],
      liabilities: [],
      totalAssets: ZERO,
      totalLiabilities: ZERO,
      isBalanced: true,
    };
  },
  async getDashboardSummary(scope) {
    return { period: scope.period, kpis: [], observations: [] };
  },
  async getSalesTrend() {
    return [];
  },
  async getTopCustomers() {
    return [];
  },
  async getExpenseBreakdown() {
    return [];
  },
  async getCashFlow() {
    return [];
  },
  async listOverdueInvoices() {
    return [];
  },
  async listRecentEntries() {
    return [];
  },
};

export { EMPTY_AGEING };
