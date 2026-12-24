import Decimal from "decimal.js";
import {
  ensureMoneyDecimalConfig,
  formatMoney,
} from "@coridawn/contracts/money";
import { z } from "zod";

ensureMoneyDecimalConfig();

export * from "./document-type-compiler";

// Re-export migration types for client components
export const ENTITY_ORDER = [
  "account_group",
  "unit",
  "currency",
  "stock_group",
  "stock_category",
  "godown",
  "cost_centre",
  "voucher_type",
  "account",
  "price_list",
  "stock_item",
  "voucher",
] as const;

export type EntityKind = (typeof ENTITY_ORDER)[number];

export const ENTITY_LABELS: Record<EntityKind, string> = {
  account_group: "Account groups",
  unit: "Units",
  currency: "Currencies",
  stock_group: "Stock groups",
  stock_category: "Stock categories",
  godown: "Godowns",
  cost_centre: "Cost centres",
  voucher_type: "Voucher types",
  account: "Accounts",
  price_list: "Price lists",
  stock_item: "Stock items",
  voucher: "Vouchers",
};

export type ReasonCode =
  | "DUPLICATE"
  | "MISSING_REF"
  | "SCHEMA_MISMATCH"
  | "BALANCE_ERROR"
  | "PERIOD_LOCKED"
  | "VALIDATION_FAIL";

export const REASON_MESSAGES: Record<ReasonCode, string> = {
  DUPLICATE: "Duplicate entry",
  MISSING_REF: "Referenced entity not found",
  SCHEMA_MISMATCH: "Schema validation failed",
  BALANCE_ERROR: "Voucher not balanced",
  PERIOD_LOCKED: "Period is locked",
  VALIDATION_FAIL: "Validation failed",
};

export interface ImportSummary {
  total: number;
  byEntity: Record<EntityKind, number>;
  byStatus: Record<string, number>;
  byReason: Record<ReasonCode, number>;
}

export interface StagingRow {
  entityKind: string;
  status: string;
  reasonCode: string | null;
}

export function getImportSummary(staging: StagingRow[]): ImportSummary {
  const summary: ImportSummary = {
    total: staging.length,
    byEntity: {} as Record<EntityKind, number>,
    byStatus: {} as Record<string, number>,
    byReason: {} as Record<ReasonCode, number>,
  };

  for (const row of staging) {
    const entity = row.entityKind as EntityKind;
    const status = row.status;
    const reason = row.reasonCode as ReasonCode;

    summary.byEntity[entity] = (summary.byEntity[entity] || 0) + 1;
    summary.byStatus[status] = (summary.byStatus[status] || 0) + 1;
    if (reason) {
      summary.byReason[reason] = (summary.byReason[reason] || 0) + 1;
    }
  }

  return summary;
}

export const VOUCHER_TYPES = [
  "sales",
  "purchase",
  "receipt",
  "payment",
  "journal",
  "contra",
  "credit_note",
  "debit_note",
  "delivery_note",
  "receipt_note",
  "purchase_order",
  "stock_journal",
  "memorandum",
] as const;

export type VoucherType = (typeof VOUCHER_TYPES)[number];

/** CGST Rule 46(b): max 16 chars, alphanumeric, hyphen or slash only. */
export const GST_VOUCHER_NUMBER_REGEX = /^[A-Z0-9/-]{1,16}$/;

export function validateGstVoucherNumber(voucherNumber: string): boolean {
  const normalized = voucherNumber.trim().toUpperCase();
  return (
    normalized.length >= 1 &&
    normalized.length <= 16 &&
    normalized !== "DRAFT" &&
    GST_VOUCHER_NUMBER_REGEX.test(normalized)
  );
}

const DECIMAL_STRING_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

function isPositiveDecimalString(val: string): boolean {
  const trimmed = val.trim();
  if (!DECIMAL_STRING_RE.test(trimmed)) return false;
  try {
    const d = new Decimal(trimmed);
    return d.isFinite() && d.gt(0);
  } catch {
    return false;
  }
}

function isNonNegativeDecimalString(val: string): boolean {
  const trimmed = val.trim();
  if (!DECIMAL_STRING_RE.test(trimmed)) return false;
  try {
    const d = new Decimal(trimmed);
    return d.isFinite() && d.gte(0);
  } catch {
    return false;
  }
}

export const billAllocationSchema = z.object({
  id: z.string().uuid().optional(),
  billType: z.enum(["new_ref", "against_ref", "advance", "on_account"]),
  billName: z.string().min(1, "Bill name is required"),
  amount: z.string().refine(isPositiveDecimalString, {
    message: "Allocation amount must be a positive number string",
  }),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Date must be YYYY-MM-DD" })
    .optional()
    .nullable(),
  creditPeriodDays: z.number().int().nonnegative().optional().nullable(),
});

export type BillAllocationInput = z.input<typeof billAllocationSchema>;

export const costCentreAllocationSchema = z.object({
  id: z.string().uuid().optional(),
  costCategoryId: z.string().uuid().optional().nullable(),
  costCentreId: z.string().uuid().optional().nullable(),
  costCentreName: z.string().min(1, "Cost centre name is required"),
  amount: z.string().refine(isPositiveDecimalString, {
    message: "Cost centre amount must be a positive number string",
  }),
  amountPaise: z.number().int().nonnegative().optional(),
  sharePercent: z.string().optional().nullable(),
  shareBasis: z
    .enum(["amount", "percent", "equal", "derived"])
    .optional()
    .default("amount"),
  source: z
    .enum(["user", "rule", "default", "suggestion"])
    .optional()
    .default("user"),
  postingType: z.enum(["REAL", "STATISTICAL"]).optional().default("REAL"),
  profitCentreId: z.string().uuid().optional().nullable(),
  createdBy: z.string().optional().nullable(),
});

export type CostCentreAllocationInput = z.input<
  typeof costCentreAllocationSchema
>;

export const voucherStockLineSchema = z.object({
  id: z.string().uuid().optional(),
  stockItemId: z.string().uuid().optional().nullable(),
  stockItemName: z.string().min(1, "Item name is required"),
  godownId: z.string().uuid().optional().nullable(),
  godownName: z.string().optional().nullable(),
  batchName: z.string().optional().nullable(),
  serialNumber: z.string().optional().nullable(),
  quantity: z.string().refine(isPositiveDecimalString, {
    message: "Quantity must be a positive number string",
  }),
  billedQuantity: z.string().optional().nullable(),
  unitSymbol: z.string().optional().nullable(),
  rate: z.string().refine(isNonNegativeDecimalString, {
    message: "Rate must be a non-negative number string",
  }),
  amount: z.string().refine(isNonNegativeDecimalString, {
    message: "Amount must be a non-negative number string",
  }),
  discount: z.string().optional().default("0.00"),
  hsnSac: z.string().optional().nullable(),
  gstRate: z.string().optional().nullable(),
  isDeemedPositive: z.boolean().optional(),
  narration: z.string().optional().nullable(),
  accountId: z.string().uuid().optional().nullable(),
  profitCentreId: z.string().uuid().optional().nullable(),
  costCentreId: z.string().uuid().optional().nullable(),
  internalOrderId: z.string().uuid().optional().nullable(),
  itcEligibility: z
    .enum(["eligible", "ineligible_17_5", "capital_goods", "input_services"])
    .optional()
    .nullable(),
  tdsSection: z.string().max(32).optional().nullable(),
  tdsRate: z.string().optional().nullable(),
  discountPercent: z.string().optional().nullable(),
  sourceOrderLineId: z.string().uuid().optional().nullable(),
  sourceGrnLineId: z.string().uuid().optional().nullable(),
  sourceChallanLineId: z.string().uuid().optional().nullable(),
});

export type VoucherStockLineInput = z.input<typeof voucherStockLineSchema>;

export const voucherLineSchema = z.object({
  id: z.string().uuid().optional(),
  accountId: z.string().uuid(),
  debit: z.string().refine(isNonNegativeDecimalString, {
    message: "Debit must be a valid non-negative number string",
  }),
  credit: z.string().refine(isNonNegativeDecimalString, {
    message: "Credit must be a valid non-negative number string",
  }),
  narration: z.string().optional().nullable(),
  ledgerName: z.string().optional().nullable(),
  isParty: z.boolean().optional(),
  costCentreName: z.string().optional().nullable(),
  profitCentreId: z.string().uuid().optional().nullable(),
  profitCentreSource: z
    .enum(["user", "rule", "default", "suggestion"])
    .optional()
    .nullable(),
  billAllocations: z.array(billAllocationSchema).optional().default([]),
  costCentreAllocations: z
    .array(costCentreAllocationSchema)
    .optional()
    .default([]),
  isInterPcTransfer: z.boolean().optional().default(false),
  transferPricingMode: z.string().optional().nullable(),
  internalOrderId: z.string().uuid().optional().nullable(),
  costCategoryValues: z.record(z.string(), z.string()).optional().nullable(),
  godownId: z.string().uuid().optional().nullable(),
  itcEligibility: z
    .enum(["eligible", "ineligible_17_5", "capital_goods", "input_services"])
    .optional()
    .nullable(),
  tdsSection: z.string().max(32).optional().nullable(),
  tdsRate: z.string().optional().nullable(),
  discountAmount: z.string().optional().nullable(),
  discountPercent: z.string().optional().nullable(),
  postingType: z.enum(["REAL", "STATISTICAL"]).optional().nullable(),
});

export type VoucherLineInput = z.input<typeof voucherLineSchema>;

export const createVoucherSchema = z.object({
  companyId: z.string().uuid(),
  userId: z.string(),
  voucherType: z.enum(VOUCHER_TYPES),
  voucherNumber: z.string().optional(),
  customVoucherNumber: z.boolean().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Date must be YYYY-MM-DD" }),
  narration: z.string().optional().nullable(),
  partyName: z.string().optional().nullable(),
  partyGstin: z.string().optional().nullable(),
  placeOfSupply: z.string().optional().nullable(),
  effectiveDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Date must be YYYY-MM-DD" })
    .optional()
    .nullable(),
  referenceNo: z.string().optional().nullable(),
  referenceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Date must be YYYY-MM-DD" })
    .optional()
    .nullable(),
  isInvoice: z.boolean().optional().default(false),
  isOptional: z.boolean().optional().default(false),
  isPostDated: z.boolean().optional().default(false),
  purchaseOrderId: z.string().uuid().optional().nullable(),
  grnId: z.string().uuid().optional().nullable(),
  isServiceVoucher: z.boolean().optional(),
  isReverseCharge: z.boolean().optional(),
  serviceBillingMode: z
    .enum(["one_time", "recurring", "milestone"])
    .optional()
    .nullable(),
  serviceMilestoneLabel: z.string().max(120).optional().nullable(),
  defaultCostCentreId: z.string().uuid().optional().nullable(),
  defaultProfitCentreId: z.string().uuid().optional().nullable(),
  lines: z
    .array(voucherLineSchema)
    .min(1, { message: "Voucher must have at least 1 line" }),
  stockLines: z.array(voucherStockLineSchema).optional().default([]),
});

export type CreateVoucherInput = z.input<typeof createVoucherSchema>;

export interface LedgerEffect {
  accountId: string;
  ledgerName: string;
  currentBalance: string;
  currentBalanceType: "Dr" | "Cr";
  debitDelta: string;
  creditDelta: string;
  projectedBalance: string;
  projectedBalanceType: "Dr" | "Cr";
  billAllocationsCount: number;
}

export interface VoucherPreviewResult {
  isBalanced: boolean;
  totalDebit: string;
  totalCredit: string;
  difference: string;
  linesCount: number;
  ledgerEffects?: LedgerEffect[];
  warnings?: string[];
}

/**
 * Previews a voucher calculation without writing to database.
 * Enforces decimal.js precision and exact balance check.
 */
export function previewVoucher(
  input: CreateVoucherInput,
): VoucherPreviewResult {
  const parsed = createVoucherSchema.parse(input);
  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);

  for (const line of parsed.lines) {
    totalDebit = totalDebit.plus(new Decimal(line.debit));
    totalCredit = totalCredit.plus(new Decimal(line.credit));
  }

  const difference = totalDebit.minus(totalCredit).abs();
  const isBalanced =
    parsed.voucherType === "memorandum" ||
    parsed.voucherType === "stock_journal"
      ? true
      : totalDebit.equals(totalCredit);

  return {
    isBalanced,
    totalDebit: formatMoney(totalDebit),
    totalCredit: formatMoney(totalCredit),
    difference: formatMoney(difference),
    linesCount: parsed.lines.length,
  };
}

/**
 * Transforms Single-Entry Mode input into balanced Double-Entry lines.
 * Single-entry mode:
 * - Payment: Header account (Bank/Cash) is credited; particular lines are debited.
 * - Receipt: Header account (Bank/Cash) is debited; particular lines are credited.
 * - Contra (Deposit): Header bank is debited; cash line is credited.
 * - Contra (Withdrawal): Header cash is debited; bank line is credited.
 */
export function fromSingleEntry(
  headerAccountId: string,
  voucherType: VoucherType,
  particulars: Array<{
    accountId: string;
    amount: string;
    narration?: string | null;
    billAllocations?: BillAllocationInput[];
    costCentreAllocations?: CostCentreAllocationInput[];
  }>,
): VoucherLineInput[] {
  if (
    voucherType !== "payment" &&
    voucherType !== "receipt" &&
    voucherType !== "contra"
  ) {
    throw new Error(
      `Single-entry mode is only supported for payment, receipt, and contra vouchers (got '${voucherType}')`,
    );
  }

  let totalAmount = new Decimal(0);
  const lines: VoucherLineInput[] = [];

  for (const p of particulars) {
    const amt = new Decimal(p.amount);
    totalAmount = totalAmount.plus(amt);

    if (voucherType === "payment") {
      lines.push({
        accountId: p.accountId,
        debit: formatMoney(amt),
        credit: "0.00",
        narration: p.narration,
        billAllocations: p.billAllocations ?? [],
        costCentreAllocations: p.costCentreAllocations ?? [],
      });
    } else if (voucherType === "receipt") {
      lines.push({
        accountId: p.accountId,
        debit: "0.00",
        credit: formatMoney(amt),
        narration: p.narration,
        billAllocations: p.billAllocations ?? [],
        costCentreAllocations: p.costCentreAllocations ?? [],
      });
    } else if (voucherType === "contra") {
      lines.push({
        accountId: p.accountId,
        debit: "0.00",
        credit: formatMoney(amt),
        narration: p.narration,
        billAllocations: p.billAllocations ?? [],
        costCentreAllocations: p.costCentreAllocations ?? [],
      });
    } else {
      lines.push({
        accountId: p.accountId,
        debit: formatMoney(amt),
        credit: "0.00",
        narration: p.narration,
        billAllocations: p.billAllocations ?? [],
        costCentreAllocations: p.costCentreAllocations ?? [],
      });
    }
  }

  // Header line
  if (voucherType === "payment") {
    lines.unshift({
      accountId: headerAccountId,
      debit: "0.00",
      credit: formatMoney(totalAmount),
      narration: "Header payment account",
      billAllocations: [],
      costCentreAllocations: [],
    });
  } else if (voucherType === "receipt") {
    lines.unshift({
      accountId: headerAccountId,
      debit: formatMoney(totalAmount),
      credit: "0.00",
      narration: "Header receipt account",
      billAllocations: [],
      costCentreAllocations: [],
    });
  } else if (voucherType === "contra") {
    lines.unshift({
      accountId: headerAccountId,
      debit: formatMoney(totalAmount),
      credit: "0.00",
      narration: "Header contra account",
      billAllocations: [],
      costCentreAllocations: [],
    });
  }

  return lines;
}
