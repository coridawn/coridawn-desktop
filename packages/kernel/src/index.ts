import { randomBytes } from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
  roundTo,
} from "@coridawn/contracts/money";
import { z } from "zod";
import { getActiveClockNow, recordAuditLogInTx, schema } from "@coridawn/db";

ensureMoneyDecimalConfig();

type KernelCpcCaps = {
  voucherLineTransferCols: boolean;
  allocWave1Cols: boolean;
  lineGranularityCols: boolean;
  multiUnitSnapshotCols: boolean;
};

let cachedKernelCpcCaps: KernelCpcCaps | null = null;
let cachedKernelCpcCapsAt = 0;
const KERNEL_CAPS_FALSE_TTL_MS = 30_000;

async function getKernelCpcCapsInTx(tx: unknown): Promise<KernelCpcCaps> {
  const now = Date.now();
  if (
    cachedKernelCpcCaps &&
    ((cachedKernelCpcCaps.voucherLineTransferCols &&
      cachedKernelCpcCaps.allocWave1Cols &&
      cachedKernelCpcCaps.lineGranularityCols &&
      cachedKernelCpcCaps.multiUnitSnapshotCols) ||
      now - cachedKernelCpcCapsAt < KERNEL_CAPS_FALSE_TTL_MS)
  ) {
    return cachedKernelCpcCaps;
  }
  const exec = (
    tx as {
      execute?: (query: ReturnType<typeof sql>) => Promise<unknown>;
    } | null
  )?.execute;
  if (typeof exec !== "function") {
    return {
      voucherLineTransferCols: false,
      allocWave1Cols: false,
      lineGranularityCols: false,
      multiUnitSnapshotCols: false,
    };
  }
  const rows = await (
    tx as { execute: (query: ReturnType<typeof sql>) => Promise<unknown> }
  ).execute(sql`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND (
        (
          table_name = 'voucher_line'
          AND column_name IN ('is_inter_pc_transfer', 'internal_order_id', 'itc_eligibility')
        )
        OR (
          table_name = 'voucher_stock_line'
          AND column_name IN ('account_id', 'conversion_factor')
        )
        OR (
          table_name = 'cost_centre_allocation'
          AND column_name IN ('posting_type', 'profit_centre_id', 'is_reversal')
        )
      )
  `);
  const list = Array.isArray(rows)
    ? rows
    : Array.isArray((rows as { rows?: unknown[] }).rows)
      ? (rows as { rows: unknown[] }).rows
      : [];
  let hasVlTransfer = false;
  let hasVlInternalOrder = false;
  let hasVlItc = false;
  let hasVslAccount = false;
  let hasVslMultiUnit = false;
  let allocColCount = 0;
  for (const r of list as Array<{
    table_name?: string;
    column_name?: string;
  }>) {
    if (
      r.table_name === "voucher_line" &&
      r.column_name === "is_inter_pc_transfer"
    ) {
      hasVlTransfer = true;
    }
    if (
      r.table_name === "voucher_line" &&
      r.column_name === "internal_order_id"
    ) {
      hasVlInternalOrder = true;
    }
    if (
      r.table_name === "voucher_line" &&
      r.column_name === "itc_eligibility"
    ) {
      hasVlItc = true;
    }
    if (
      r.table_name === "voucher_stock_line" &&
      r.column_name === "account_id"
    ) {
      hasVslAccount = true;
    }
    if (
      r.table_name === "voucher_stock_line" &&
      r.column_name === "conversion_factor"
    ) {
      hasVslMultiUnit = true;
    }
    if (
      r.table_name === "cost_centre_allocation" &&
      (r.column_name === "posting_type" ||
        r.column_name === "profit_centre_id" ||
        r.column_name === "is_reversal")
    ) {
      allocColCount += 1;
    }
  }
  const caps: KernelCpcCaps = {
    voucherLineTransferCols: hasVlTransfer,
    allocWave1Cols: allocColCount >= 3,
    lineGranularityCols: hasVlInternalOrder && hasVlItc && hasVslAccount,
    multiUnitSnapshotCols: hasVslMultiUnit,
  };
  cachedKernelCpcCaps = caps;
  cachedKernelCpcCapsAt = now;
  return caps;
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

export const VOUCHER_LIFECYCLE_STATES = [
  "draft",
  "posted",
  "reversed",
  "cancelled",
  "amended",
] as const;

export type VoucherLifecycleState = (typeof VOUCHER_LIFECYCLE_STATES)[number];

export const ALLOWED_VOUCHER_TRANSITIONS: Record<
  VoucherLifecycleState,
  readonly VoucherLifecycleState[]
> = {
  draft: ["posted", "cancelled"],
  posted: ["reversed", "cancelled", "amended"],
  reversed: [],
  cancelled: [],
  amended: [],
};

export function isValidVoucherTransition(
  fromStatus: string,
  toStatus: VoucherLifecycleState,
): boolean {
  const allowed =
    ALLOWED_VOUCHER_TRANSITIONS[fromStatus as VoucherLifecycleState];
  if (!allowed) return false;
  return allowed.includes(toStatus);
}

export function assertValidVoucherTransition(
  fromStatus: string,
  toStatus: VoucherLifecycleState,
): void {
  if (!isValidVoucherTransition(fromStatus, toStatus)) {
    throw new Error(
      `Illegal voucher status transition: '${fromStatus}' -> '${toStatus}'`,
    );
  }
}

export function deriveVoucherStatusBadge(
  status: string,
  isCancelled?: boolean | null,
): "Draft" | "Posted" | "Reversed" | "Cancelled" | "Amended" {
  if (status === "reversed") return "Reversed";
  if (status === "amended") return "Amended";
  if (status === "cancelled" || Boolean(isCancelled)) return "Cancelled";
  if (status === "posted") return "Posted";
  return "Draft";
}

export function generateShortDraftRef(prefix = "DRF"): string {
  return `${prefix}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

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

function deduplicateCostCentreAllocations<
  T extends {
    voucherLineId?: string | null;
    costCategoryId?: string | null;
    costCentreId?: string | null;
    costCentreName?: string | null;
    postingType?: string | null;
  },
>(allocs: ReadonlyArray<T>): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const cc of allocs) {
    const key = `${cc.voucherLineId ?? ""}::${cc.costCategoryId ?? ""}::${cc.costCentreId ?? cc.costCentreName ?? ""}::${cc.postingType ?? "REAL"}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cc);
  }
  return out;
}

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
  enteredQty: z.string().optional().nullable(),
  enteredUnitId: z.string().uuid().optional().nullable(),
  enteredUnitSymbol: z.string().optional().nullable(),
  conversionFactor: z.string().optional().nullable(),
  baseQty: z.string().optional().nullable(),
  ratePerEnteredUnit: z.string().optional().nullable(),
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

export const createVoucherSchema = z
  .object({
    companyId: z.string().uuid(),
    userId: z.string(),
    voucherType: z.enum(VOUCHER_TYPES),
    voucherNumber: z.string().optional(),
    draftRef: z.string().max(24).optional().nullable(),
    customVoucherNumber: z.boolean().optional(),
    noteReasonCode: z.string().max(64).optional().nullable(),
    originalInvoiceLinks: z
      .array(
        z.object({
          voucherId: z.string().optional().nullable(),
          invoiceNumber: z.string(),
          invoiceDate: z.string(),
          invoiceValue: z.string(),
        }),
      )
      .optional(),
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
    referenceId: z.string().uuid().optional().nullable(),
    voucherSubtype: z.string().max(120).optional().nullable(),
    lines: z.array(voucherLineSchema).default([]),
    stockLines: z.array(voucherStockLineSchema).optional().default([]),
  })
  .superRefine((data, ctx) => {
    if (data.voucherType !== "stock_journal" && data.lines.length < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lines"],
        message: "Voucher must have at least 1 line",
      });
    }
    if (
      data.voucherType === "stock_journal" &&
      data.lines.length === 0 &&
      data.stockLines.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["stockLines"],
        message:
          "Stock journal must have at least 1 stock line or balanced GL lines",
      });
    }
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

function voucherDocumentTotal(
  lines: Array<{ debit: string; credit: string; isParty?: boolean | null }>,
  fallbackTotal: string,
  stockLines?: Array<{ amount: string }>,
): string {
  const partyLines = lines.filter((l) => l.isParty === true);
  if (partyLines.length === 0) {
    if (lines.length === 0 && stockLines && stockLines.length > 0) {
      let stockTotal = new Decimal(0);
      for (const s of stockLines) {
        stockTotal = stockTotal.plus(new Decimal(s.amount || "0"));
      }
      if (stockTotal.gt(0)) return formatMoney(stockTotal);
    }
    return fallbackTotal;
  }
  let dr = new Decimal(0);
  let cr = new Decimal(0);
  for (const l of partyLines) {
    dr = dr.plus(new Decimal(l.debit || "0"));
    cr = cr.plus(new Decimal(l.credit || "0"));
  }
  const partyAmt = Decimal.max(dr, cr);
  return partyAmt.gt(0) ? formatMoney(partyAmt) : fallbackTotal;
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
    parsed.voucherType === "memorandum"
      ? true
      : parsed.voucherType === "stock_journal"
        ? parsed.lines.length === 0 || totalDebit.equals(totalCredit)
        : totalDebit.equals(totalCredit);

  return {
    isBalanced,
    totalDebit: formatMoney(totalDebit),
    totalCredit: formatMoney(totalCredit),
    difference: formatMoney(difference),
    linesCount: parsed.lines.length,
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Previews the detailed ledger effects of a voucher by querying current balances.
 */
export async function previewVoucherLedgerEffects(
  tx: any,
  input: CreateVoucherInput,
): Promise<VoucherPreviewResult> {
  const parsed = createVoucherSchema.parse(input);
  const basePreview = previewVoucher(parsed);
  const warnings: string[] = [];

  // Check period lock
  const locks = await tx
    .select()
    .from(schema.periodLock)
    .where(eq(schema.periodLock.companyId, parsed.companyId));

  for (const lock of locks) {
    if (parsed.date <= lock.lockedUptoDate) {
      warnings.push(
        `Transaction date ${parsed.date} falls within locked period up to ${lock.lockedUptoDate}`,
      );
    }
  }

  const fiscalYears = await tx
    .select({
      name: schema.fiscalYear.name,
      isClosed: schema.fiscalYear.isClosed,
    })
    .from(schema.fiscalYear)
    .where(
      and(
        eq(schema.fiscalYear.companyId, parsed.companyId),
        lte(schema.fiscalYear.startDate, parsed.date),
        gte(schema.fiscalYear.endDate, parsed.date),
      ),
    )
    .limit(2);
  if (fiscalYears.length === 1 && fiscalYears[0]!.isClosed) {
    warnings.push(`Financial year ${fiscalYears[0]!.name} is closed`);
  }

  const ledgerEffects: LedgerEffect[] = [];

  for (const line of parsed.lines) {
    const [acc] = await tx
      .select()
      .from(schema.account)
      .where(
        and(
          eq(schema.account.id, line.accountId),
          eq(schema.account.companyId, parsed.companyId),
        ),
      );

    const [bal] = await tx
      .select()
      .from(schema.accountBalance)
      .where(
        and(
          eq(schema.accountBalance.companyId, parsed.companyId),
          eq(schema.accountBalance.accountId, line.accountId),
        ),
      );

    const currentBal = bal ? new Decimal(bal.netBalance) : new Decimal(0);
    const currentBalType = bal ? (bal.netBalanceType as "Dr" | "Cr") : "Dr";

    // Signed current balance (Dr is positive, Cr is negative)
    const signedCurrent =
      currentBalType === "Dr" ? currentBal : currentBal.negated();
    const debitDelta = new Decimal(line.debit);
    const creditDelta = new Decimal(line.credit);
    const netDelta = debitDelta.minus(creditDelta);
    const projectedSigned = signedCurrent.plus(netDelta);

    const projectedBalance = formatMoney(projectedSigned.abs());
    let projectedBalanceType: "Dr" | "Cr" = "Dr";
    if (projectedSigned.isNegative()) {
      projectedBalanceType = "Cr";
    }

    ledgerEffects.push({
      accountId: line.accountId,
      ledgerName: acc ? acc.name : line.ledgerName || line.accountId,
      currentBalance: formatMoney(currentBal),
      currentBalanceType: currentBalType,
      debitDelta: formatMoney(debitDelta),
      creditDelta: formatMoney(creditDelta),
      projectedBalance,
      projectedBalanceType,
      billAllocationsCount: line.billAllocations?.length ?? 0,
    });
  }

  return {
    ...basePreview,
    ledgerEffects,
    warnings,
  };
}

/**
 * Gapless sequence allocation per voucher series using row-level locking (FOR UPDATE).
 * Guarantees zero duplicate voucher numbers and zero gaps under concurrent posting.
 */
export async function getNextVoucherNumber(
  tx: any,
  companyId: string,
  voucherType: string,
  date: string,
): Promise<string> {
  const fiscalYears = await tx
    .select({
      id: schema.fiscalYear.id,
      startDate: schema.fiscalYear.startDate,
      endDate: schema.fiscalYear.endDate,
    })
    .from(schema.fiscalYear)
    .where(
      and(
        eq(schema.fiscalYear.companyId, companyId),
        lte(schema.fiscalYear.startDate, date),
        gte(schema.fiscalYear.endDate, date),
      ),
    )
    .limit(2);

  if (fiscalYears.length !== 1) {
    throw new Error(
      fiscalYears.length === 0
        ? `Transaction date ${date} is not within a financial year`
        : `Transaction date ${date} falls within overlapping financial years`,
    );
  }
  const fiscalYear = fiscalYears[0]!;

  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${companyId} || ':' || ${voucherType} || ':' || ${fiscalYear.id}))`,
  );

  const seqs = await tx
    .select()
    .from(schema.numberingSequence)
    .where(
      and(
        eq(schema.numberingSequence.companyId, companyId),
        eq(schema.numberingSequence.voucherType, voucherType),
        eq(schema.numberingSequence.fiscalYearId, fiscalYear.id),
      ),
    )
    .for("update");

  const seq = seqs[0];
  let nextVal: number;
  let prefix = voucherType.toUpperCase().slice(0, 3) + "-";
  let padding = 5;
  let suffix: string | null = null;

  if (seq) {
    nextVal = seq.currentValue + 1;
    prefix = seq.prefix;
    padding = seq.padding;
    suffix = seq.suffix;

    const existingPosted = await tx
      .select({ voucherNumber: schema.voucher.voucherNumber })
      .from(schema.voucher)
      .where(
        and(
          eq(schema.voucher.companyId, companyId),
          eq(schema.voucher.voucherType, voucherType),
          inArray(schema.voucher.status, [
            "posted",
            "reversed",
            "cancelled",
            "amended",
          ]),
        ),
      );
    const taken = new Set(
      existingPosted.map((r: { voucherNumber: string }) =>
        String(r.voucherNumber).toUpperCase(),
      ),
    );
    while (
      taken.has(
        `${prefix}${String(nextVal).padStart(padding, "0")}${suffix || ""}`.toUpperCase(),
      )
    ) {
      nextVal += 1;
    }

    await tx
      .update(schema.numberingSequence)
      .set({ currentValue: nextVal, updatedAt: new Date() })
      .where(eq(schema.numberingSequence.id, seq.id));
  } else {
    const [legacySeq] = await tx
      .select()
      .from(schema.numberingSequence)
      .where(
        and(
          eq(schema.numberingSequence.companyId, companyId),
          eq(schema.numberingSequence.voucherType, voucherType),
          isNull(schema.numberingSequence.fiscalYearId),
        ),
      )
      .for("update");
    const [seriesTemplate] = legacySeq
      ? [legacySeq]
      : await tx
          .select()
          .from(schema.numberingSequence)
          .where(
            and(
              eq(schema.numberingSequence.companyId, companyId),
              eq(schema.numberingSequence.voucherType, voucherType),
            ),
          )
          .orderBy(desc(schema.numberingSequence.updatedAt))
          .limit(1);
    if (seriesTemplate) {
      prefix = seriesTemplate.prefix;
      padding = seriesTemplate.padding;
      suffix = seriesTemplate.suffix;
    }

    const typeName = voucherType.toLowerCase().replace(/_/g, " ");
    const [typeConfig] = await tx
      .select({
        numberingPrefix: schema.voucherType.numberingPrefix,
        numberingSuffix: schema.voucherType.numberingSuffix,
        numberingStart: schema.voucherType.numberingStart,
        numberingPadding: schema.voucherType.numberingPadding,
      })
      .from(schema.voucherType)
      .where(
        and(
          eq(schema.voucherType.companyId, companyId),
          sql`lower(${schema.voucherType.name}) = ${typeName}`,
        ),
      )
      .limit(1);
    if (!seriesTemplate && typeConfig) {
      prefix = typeConfig.numberingPrefix ?? prefix;
      padding = typeConfig.numberingPadding ?? padding;
      suffix = typeConfig.numberingSuffix;
    }

    const historicalVouchers = await tx
      .select({ voucherNumber: schema.voucher.voucherNumber })
      .from(schema.voucher)
      .where(
        and(
          eq(schema.voucher.companyId, companyId),
          eq(schema.voucher.voucherType, voucherType),
          eq(schema.voucher.status, "posted"),
          eq(schema.voucher.isCancelled, false),
          gte(schema.voucher.date, fiscalYear.startDate),
          lte(schema.voucher.date, fiscalYear.endDate),
        ),
      );
    const initialValue = typeConfig?.numberingStart ?? 1;
    if (!Number.isInteger(initialValue) || initialValue < 1) {
      throw new Error(
        `Invalid numbering start for voucher type ${voucherType}`,
      );
    }
    const currentValue = Math.max(
      initialValue - 1,
      maxNumberInSeries(
        historicalVouchers.map((voucher: { voucherNumber: string }) =>
          String(voucher.voucherNumber),
        ),
        prefix,
        suffix,
      ),
    );
    nextVal = currentValue + 1;

    const postedAllInSeries = await tx
      .select({ voucherNumber: schema.voucher.voucherNumber })
      .from(schema.voucher)
      .where(
        and(
          eq(schema.voucher.companyId, companyId),
          eq(schema.voucher.voucherType, voucherType),
          eq(schema.voucher.status, "posted"),
          eq(schema.voucher.isCancelled, false),
        ),
      );
    const taken = new Set(
      postedAllInSeries.map((r: { voucherNumber: string }) =>
        String(r.voucherNumber).toUpperCase(),
      ),
    );
    while (
      taken.has(
        `${prefix}${String(nextVal).padStart(padding, "0")}${suffix || ""}`.toUpperCase(),
      )
    ) {
      nextVal += 1;
    }

    await tx.insert(schema.numberingSequence).values({
      companyId,
      fiscalYearId: fiscalYear.id,
      voucherType,
      prefix,
      currentValue: nextVal,
      padding,
      suffix,
    });
  }

  const numStr = String(nextVal).padStart(padding, "0");
  return `${prefix}${numStr}${suffix || ""}`;
}

/**
 * Read-only preview of what `getNextVoucherNumber` will allocate next at post time,
 * without mutating `numbering_sequence` or reserving a number.
 */
export async function peekNextVoucherNumber(
  tx: any,
  companyId: string,
  voucherType: string,
  date: string,
): Promise<string> {
  const fiscalYears = await tx
    .select({
      id: schema.fiscalYear.id,
      startDate: schema.fiscalYear.startDate,
      endDate: schema.fiscalYear.endDate,
    })
    .from(schema.fiscalYear)
    .where(
      and(
        eq(schema.fiscalYear.companyId, companyId),
        lte(schema.fiscalYear.startDate, date),
        gte(schema.fiscalYear.endDate, date),
      ),
    )
    .limit(1);

  const fiscalYear = fiscalYears[0] ?? null;

  let prefix = voucherType.toUpperCase().slice(0, 3) + "-";
  let padding = 5;
  let suffix: string | null = null;
  let nextVal: number;

  const seqs = fiscalYear
    ? await tx
        .select()
        .from(schema.numberingSequence)
        .where(
          and(
            eq(schema.numberingSequence.companyId, companyId),
            eq(schema.numberingSequence.voucherType, voucherType),
            eq(schema.numberingSequence.fiscalYearId, fiscalYear.id),
          ),
        )
        .limit(1)
    : [];

  const seq = seqs[0];
  if (seq) {
    nextVal = seq.currentValue + 1;
    prefix = seq.prefix;
    padding = seq.padding;
    suffix = seq.suffix;
  } else {
    const [seriesTemplate] = await tx
      .select()
      .from(schema.numberingSequence)
      .where(
        and(
          eq(schema.numberingSequence.companyId, companyId),
          eq(schema.numberingSequence.voucherType, voucherType),
        ),
      )
      .orderBy(desc(schema.numberingSequence.updatedAt))
      .limit(1);
    const typeName = voucherType.toLowerCase().replace(/_/g, " ");
    const [typeConfig] = await tx
      .select({
        numberingPrefix: schema.voucherType.numberingPrefix,
        numberingSuffix: schema.voucherType.numberingSuffix,
        numberingStart: schema.voucherType.numberingStart,
        numberingPadding: schema.voucherType.numberingPadding,
      })
      .from(schema.voucherType)
      .where(
        and(
          eq(schema.voucherType.companyId, companyId),
          sql`lower(${schema.voucherType.name}) = ${typeName}`,
        ),
      )
      .limit(1);

    if (seriesTemplate) {
      prefix = seriesTemplate.prefix;
      padding = seriesTemplate.padding;
      suffix = seriesTemplate.suffix;
    } else if (typeConfig) {
      prefix = typeConfig.numberingPrefix ?? prefix;
      padding = typeConfig.numberingPadding ?? padding;
      suffix = typeConfig.numberingSuffix;
    }

    const postedInFy = await tx
      .select({ voucherNumber: schema.voucher.voucherNumber })
      .from(schema.voucher)
      .where(
        and(
          eq(schema.voucher.companyId, companyId),
          eq(schema.voucher.voucherType, voucherType),
          eq(schema.voucher.status, "posted"),
          eq(schema.voucher.isCancelled, false),
        ),
      );
    const initialValue = typeConfig?.numberingStart ?? 1;
    const currentValue = Math.max(
      initialValue - 1,
      maxNumberInSeries(
        postedInFy.map((v: { voucherNumber: string }) =>
          String(v.voucherNumber),
        ),
        prefix,
        suffix,
      ),
    );
    nextVal = currentValue + 1;
  }

  const postedAll = await tx
    .select({ voucherNumber: schema.voucher.voucherNumber })
    .from(schema.voucher)
    .where(
      and(
        eq(schema.voucher.companyId, companyId),
        eq(schema.voucher.voucherType, voucherType),
        eq(schema.voucher.status, "posted"),
        eq(schema.voucher.isCancelled, false),
      ),
    );
  const taken = new Set(
    postedAll.map((r: { voucherNumber: string }) =>
      String(r.voucherNumber).toUpperCase(),
    ),
  );
  while (
    taken.has(
      `${prefix}${String(nextVal).padStart(padding, "0")}${suffix || ""}`.toUpperCase(),
    )
  ) {
    nextVal += 1;
  }

  return `${prefix}${String(nextVal).padStart(padding, "0")}${suffix || ""}`;
}

function maxNumberInSeries(
  voucherNumbers: string[],
  prefix: string,
  suffix: string | null,
): number {
  let max = 0;
  for (const voucherNumber of voucherNumbers) {
    if (!voucherNumber.startsWith(prefix)) continue;
    if (suffix && !voucherNumber.endsWith(suffix)) continue;
    const end = suffix
      ? voucherNumber.length - suffix.length
      : voucherNumber.length;
    const digits = voucherNumber.slice(prefix.length, end);
    if (!/^\d+$/.test(digits)) continue;
    if (digits.length > 15) {
      throw new Error(
        `Voucher number ${voucherNumber} exceeds the supported sequence range`,
      );
    }
    const value = parseInt(digits, 10);
    max = Math.max(max, value);
  }
  return max;
}

/**
 * Validates that the transaction date is not within a locked period.
 */
async function assertNotPeriodLocked(tx: any, companyId: string, date: string) {
  const locks = await tx
    .select()
    .from(schema.periodLock)
    .where(eq(schema.periodLock.companyId, companyId));

  for (const lock of locks) {
    if (date <= lock.lockedUptoDate) {
      throw new Error(
        `Transaction date ${date} falls within locked period up to ${lock.lockedUptoDate}`,
      );
    }
  }

  const fiscalYears = await tx
    .select({
      name: schema.fiscalYear.name,
      isClosed: schema.fiscalYear.isClosed,
    })
    .from(schema.fiscalYear)
    .where(
      and(
        eq(schema.fiscalYear.companyId, companyId),
        lte(schema.fiscalYear.startDate, date),
        gte(schema.fiscalYear.endDate, date),
      ),
    )
    .limit(2);
  if (fiscalYears.length > 1) {
    throw new Error(
      `Transaction date ${date} falls within overlapping financial years`,
    );
  }
  if (fiscalYears[0]?.isClosed) {
    throw new Error(`Financial year ${fiscalYears[0].name} is closed`);
  }
}

const CORE_VOUCHER_LINE_COLS = {
  id: schema.voucherLine.id,
  companyId: schema.voucherLine.companyId,
  voucherId: schema.voucherLine.voucherId,
  accountId: schema.voucherLine.accountId,
  debit: schema.voucherLine.debit,
  credit: schema.voucherLine.credit,
  narration: schema.voucherLine.narration,
  ledgerName: schema.voucherLine.ledgerName,
  isParty: schema.voucherLine.isParty,
  isDeemedPositive: schema.voucherLine.isDeemedPositive,
  gstRate: schema.voucherLine.gstRate,
  taxAmount: schema.voucherLine.taxAmount,
  costCentreName: schema.voucherLine.costCentreName,
  profitCentreId: schema.voucherLine.profitCentreId,
  profitCentreSource: schema.voucherLine.profitCentreSource,
  createdAt: schema.voucherLine.createdAt,
};

const CORE_VOUCHER_STOCK_LINE_COLS = {
  id: schema.voucherStockLine.id,
  companyId: schema.voucherStockLine.companyId,
  voucherId: schema.voucherStockLine.voucherId,
  stockItemId: schema.voucherStockLine.stockItemId,
  stockItemName: schema.voucherStockLine.stockItemName,
  godownId: schema.voucherStockLine.godownId,
  godownName: schema.voucherStockLine.godownName,
  batchName: schema.voucherStockLine.batchName,
  serialNumber: schema.voucherStockLine.serialNumber,
  manufacturingDate: schema.voucherStockLine.manufacturingDate,
  expiryDate: schema.voucherStockLine.expiryDate,
  quantity: schema.voucherStockLine.quantity,
  billedQuantity: schema.voucherStockLine.billedQuantity,
  unitSymbol: schema.voucherStockLine.unitSymbol,
  rate: schema.voucherStockLine.rate,
  amount: schema.voucherStockLine.amount,
  discount: schema.voucherStockLine.discount,
  hsnSac: schema.voucherStockLine.hsnSac,
  gstRate: schema.voucherStockLine.gstRate,
  isDeemedPositive: schema.voucherStockLine.isDeemedPositive,
  isFreeOfCost: schema.voucherStockLine.isFreeOfCost,
  narration: schema.voucherStockLine.narration,
  importJobId: schema.voucherStockLine.importJobId,
  createdAt: schema.voucherStockLine.createdAt,
};

async function persistVoucherLineCpcAndGranularityInTx(
  tx: any,
  caps: KernelCpcCaps,
  companyId: string,
  lineId: string,
  line: z.output<typeof voucherLineSchema>,
): Promise<void> {
  if (
    caps.voucherLineTransferCols &&
    (line.isInterPcTransfer || line.transferPricingMode)
  ) {
    await tx.execute(sql`
      UPDATE voucher_line
      SET
        is_inter_pc_transfer = ${Boolean(line.isInterPcTransfer)},
        transfer_pricing_mode = ${line.transferPricingMode ?? null}
      WHERE id = ${lineId}::uuid
        AND company_id = ${companyId}::uuid
    `);
  }
  if (
    caps.lineGranularityCols &&
    (line.internalOrderId ||
      line.costCategoryValues ||
      line.godownId ||
      line.itcEligibility ||
      line.tdsSection ||
      line.tdsRate != null ||
      line.discountAmount != null ||
      line.discountPercent != null)
  ) {
    await tx.execute(sql`
      UPDATE voucher_line
      SET
        internal_order_id = ${line.internalOrderId ?? null}::uuid,
        cost_category_values_json = ${line.costCategoryValues ? JSON.stringify(line.costCategoryValues) : null}::jsonb,
        godown_id = ${line.godownId ?? null}::uuid,
        itc_eligibility = ${line.itcEligibility ?? null},
        tds_section = ${line.tdsSection ?? null},
        tds_rate = ${line.tdsRate ?? null}::numeric,
        discount_amount = ${line.discountAmount ?? null}::numeric,
        discount_percent = ${line.discountPercent ?? null}::numeric
      WHERE id = ${lineId}::uuid
        AND company_id = ${companyId}::uuid
    `);
  }
}

async function persistVoucherStockLineGranularityInTx(
  tx: any,
  caps: KernelCpcCaps,
  companyId: string,
  stockLineId: string,
  stock: z.output<typeof voucherStockLineSchema>,
): Promise<void> {
  if (
    caps.lineGranularityCols &&
    (stock.accountId ||
      stock.profitCentreId ||
      stock.costCentreId ||
      stock.internalOrderId ||
      stock.itcEligibility ||
      stock.tdsSection ||
      stock.tdsRate != null ||
      stock.discountPercent != null ||
      stock.sourceOrderLineId ||
      stock.sourceGrnLineId ||
      stock.sourceChallanLineId)
  ) {
    await tx.execute(sql`
      UPDATE voucher_stock_line
      SET
        account_id = ${stock.accountId ?? null}::uuid,
        profit_centre_id = ${stock.profitCentreId ?? null}::uuid,
        cost_centre_id = ${stock.costCentreId ?? null}::uuid,
        internal_order_id = ${stock.internalOrderId ?? null}::uuid,
        itc_eligibility = ${stock.itcEligibility ?? null},
        tds_section = ${stock.tdsSection ?? null},
        tds_rate = ${stock.tdsRate ?? null}::numeric,
        discount_percent = ${stock.discountPercent ?? null}::numeric,
        source_order_line_id = ${stock.sourceOrderLineId ?? null}::uuid,
        source_grn_line_id = ${stock.sourceGrnLineId ?? null}::uuid,
        source_challan_line_id = ${stock.sourceChallanLineId ?? null}::uuid
      WHERE id = ${stockLineId}::uuid
        AND company_id = ${companyId}::uuid
    `);
  }

  if (caps.multiUnitSnapshotCols) {
    const rawFactor = stock.conversionFactor?.trim();
    const convFactor = rawFactor && D(rawFactor).gt(0) ? rawFactor : "1.000000";
    const enteredQtyStr = stock.enteredQty?.trim() || stock.quantity;
    const baseQtyStr =
      stock.baseQty?.trim() ||
      D(enteredQtyStr)
        .times(D(convFactor))
        .toDecimalPlaces(6, Decimal.ROUND_HALF_UP)
        .toFixed(6);
    const ratePerEnteredStr = stock.ratePerEnteredUnit?.trim() || stock.rate;
    const enteredUnitSym =
      stock.enteredUnitSymbol?.trim() || stock.unitSymbol?.trim() || null;

    await tx.execute(sql`
      UPDATE voucher_stock_line
      SET
        entered_qty = ${enteredQtyStr}::numeric,
        entered_unit_id = ${stock.enteredUnitId ?? null}::uuid,
        entered_unit_symbol = ${enteredUnitSym},
        conversion_factor = ${convFactor}::numeric,
        base_qty = ${baseQtyStr}::numeric,
        rate_per_entered_unit = ${ratePerEnteredStr}::numeric
      WHERE id = ${stockLineId}::uuid
        AND company_id = ${companyId}::uuid
    `);
  }
}

async function cloneVoucherLineGranularityInTx(
  tx: any,
  caps: KernelCpcCaps,
  companyId: string,
  origLines: Array<{ id: string }>,
  clonedLines: Array<{ id: string }>,
): Promise<void> {
  if (
    !caps.lineGranularityCols ||
    origLines.length === 0 ||
    clonedLines.length === 0
  ) {
    return;
  }
  const origIds = origLines.map((l) => l.id).filter(Boolean);
  if (origIds.length === 0) return;

  const rows = await tx.execute(sql`
    SELECT
      id::text AS id,
      internal_order_id::text AS internal_order_id,
      cost_category_values_json,
      godown_id::text AS godown_id,
      itc_eligibility,
      tds_section,
      tds_rate::text AS tds_rate,
      discount_amount::text AS discount_amount,
      discount_percent::text AS discount_percent
    FROM voucher_line
    WHERE company_id = ${companyId}::uuid
      AND id IN (${sql.join(
        origIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
  `);
  const list = Array.isArray(rows)
    ? rows
    : Array.isArray((rows as { rows?: unknown[] }).rows)
      ? (rows as { rows: unknown[] }).rows
      : [];
  const byOrigId = new Map<
    string,
    {
      internal_order_id: string | null;
      cost_category_values_json: unknown;
      godown_id: string | null;
      itc_eligibility: string | null;
      tds_section: string | null;
      tds_rate: string | null;
      discount_amount: string | null;
      discount_percent: string | null;
    }
  >();
  for (const r of list as Array<{
    id: string;
    internal_order_id: string | null;
    cost_category_values_json: unknown;
    godown_id: string | null;
    itc_eligibility: string | null;
    tds_section: string | null;
    tds_rate: string | null;
    discount_amount: string | null;
    discount_percent: string | null;
  }>) {
    byOrigId.set(r.id, r);
  }

  for (let i = 0; i < origLines.length; i++) {
    const orig = origLines[i];
    const cloned = clonedLines[i];
    if (!orig?.id || !cloned?.id) continue;
    const meta = byOrigId.get(orig.id);
    if (!meta) continue;
    if (
      !meta.internal_order_id &&
      !meta.cost_category_values_json &&
      !meta.godown_id &&
      !meta.itc_eligibility &&
      !meta.tds_section &&
      meta.tds_rate == null &&
      meta.discount_amount == null &&
      meta.discount_percent == null
    ) {
      continue;
    }
    await tx.execute(sql`
      UPDATE voucher_line
      SET
        internal_order_id = ${meta.internal_order_id ?? null}::uuid,
        cost_category_values_json = ${meta.cost_category_values_json ? JSON.stringify(meta.cost_category_values_json) : null}::jsonb,
        godown_id = ${meta.godown_id ?? null}::uuid,
        itc_eligibility = ${meta.itc_eligibility ?? null},
        tds_section = ${meta.tds_section ?? null},
        tds_rate = ${meta.tds_rate ?? null}::numeric,
        discount_amount = ${meta.discount_amount ?? null}::numeric,
        discount_percent = ${meta.discount_percent ?? null}::numeric
      WHERE id = ${cloned.id}::uuid
        AND company_id = ${companyId}::uuid
    `);
  }
}

async function lockVoucherAccounts(
  tx: any,
  companyId: string,
  voucherId: string,
) {
  for (;;) {
    const lines = await tx
      .select(CORE_VOUCHER_LINE_COLS)
      .from(schema.voucherLine)
      .where(eq(schema.voucherLine.voucherId, voucherId));
    const accountIds: string[] = [
      ...new Set<string>(
        lines.map((line: { accountId: string }) => line.accountId),
      ),
    ].sort();
    if (accountIds.length === 0) return lines;

    for (const accountId of accountIds) {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${companyId} || ':' || ${accountId}))`,
      );
    }

    const currentLines = await tx
      .select(CORE_VOUCHER_LINE_COLS)
      .from(schema.voucherLine)
      .where(eq(schema.voucherLine.voucherId, voucherId));
    const currentAccountIds: string[] = [
      ...new Set<string>(
        currentLines.map((line: { accountId: string }) => line.accountId),
      ),
    ].sort();
    const accountsUnchanged =
      currentAccountIds.length === accountIds.length &&
      currentAccountIds.every(
        (id: string, index: number) => id === accountIds[index],
      );
    if (accountsUnchanged) {
      return currentLines;
    }
  }
}

/**
 * Creates a draft voucher.
 */
export async function createDraftVoucher(tx: any, input: CreateVoucherInput) {
  const parsed = createVoucherSchema.parse(input);
  const preview = previewVoucher(parsed);

  if (!preview.isBalanced) {
    throw new Error(
      `Voucher is not balanced. Total Debit: ${preview.totalDebit}, Total Credit: ${preview.totalCredit}`,
    );
  }

  await assertNotPeriodLocked(tx, parsed.companyId, parsed.date);

  const now = getActiveClockNow();
  const requestedCustomInput =
    parsed.customVoucherNumber &&
    parsed.voucherNumber &&
    parsed.voucherNumber.trim() !== "" &&
    parsed.voucherNumber.trim().toUpperCase() !== "DRAFT"
      ? parsed.voucherNumber.trim()
      : null;
  const requestedDraftRef = parsed.draftRef?.trim();
  const draftRef =
    requestedDraftRef && requestedDraftRef.toUpperCase().startsWith("DRF-")
      ? requestedDraftRef.slice(0, 24)
      : generateShortDraftRef();
  // Drafts NEVER hold a final statutory serial number ("DRAFT" + short draftRef only).
  // If a custom voucher number was requested for posting, stash it in sourceRef until postVoucher allocates/validates it.
  const [newVoucher] = await tx
    .insert(schema.voucher)
    .values({
      companyId: parsed.companyId,
      voucherType: parsed.voucherType,
      voucherNumber: "DRAFT",
      draftRef,
      customVoucherNumber: false,
      sourceRef: requestedCustomInput
        ? `__custom_num__:${requestedCustomInput}`
        : undefined,
      date: parsed.date,
      narration: parsed.narration,
      partyName: parsed.partyName,
      partyGstin: parsed.partyGstin,
      placeOfSupply: parsed.placeOfSupply,
      effectiveDate: parsed.effectiveDate,
      referenceNo: parsed.referenceNo,
      referenceDate: parsed.referenceDate,
      noteReasonCode: parsed.noteReasonCode ?? null,
      originalInvoiceLinks: parsed.originalInvoiceLinks ?? [],
      isInvoice: parsed.isInvoice ?? false,
      isOptional: parsed.isOptional ?? false,
      isPostDated: parsed.isPostDated ?? false,
      referenceId: parsed.referenceId ?? null,
      voucherSubtype: parsed.voucherSubtype ?? null,
      purchaseOrderId: parsed.purchaseOrderId ?? null,
      grnId: parsed.grnId ?? null,
      isServiceVoucher: parsed.isServiceVoucher ?? false,
      isReverseCharge: parsed.isReverseCharge ?? false,
      serviceBillingMode: parsed.serviceBillingMode ?? null,
      serviceMilestoneLabel: parsed.serviceMilestoneLabel ?? null,
      defaultCostCentreId: parsed.defaultCostCentreId ?? null,
      defaultProfitCentreId: parsed.defaultProfitCentreId ?? null,
      totalAmount: voucherDocumentTotal(
        parsed.lines,
        preview.totalDebit,
        parsed.stockLines,
      ),
      status: "draft",
      createdBy: parsed.userId,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const kernelCpcCaps = await getKernelCpcCapsInTx(tx);
  const insertedLines: any[] = [];
  for (const line of parsed.lines) {
    const [insertedLine] = await tx
      .insert(schema.voucherLine)
      .values({
        companyId: parsed.companyId,
        voucherId: newVoucher.id,
        accountId: line.accountId,
        debit: line.debit,
        credit: line.credit,
        narration: line.narration,
        ledgerName: line.ledgerName,
        isParty: line.isParty ?? false,
        costCentreName: line.costCentreName,
        profitCentreId: line.profitCentreId ?? null,
        profitCentreSource: line.profitCentreSource ?? null,
      })
      .returning(CORE_VOUCHER_LINE_COLS);

    await persistVoucherLineCpcAndGranularityInTx(
      tx,
      kernelCpcCaps,
      parsed.companyId,
      insertedLine.id,
      line,
    );

    // Bill allocations
    if (line.billAllocations && line.billAllocations.length > 0) {
      for (const bill of line.billAllocations) {
        await tx.insert(schema.billAllocation).values({
          companyId: parsed.companyId,
          voucherId: newVoucher.id,
          voucherLineId: insertedLine.id,
          accountId: line.accountId,
          billType: bill.billType,
          billName: bill.billName,
          amount: bill.amount,
          dueDate: bill.dueDate,
          creditPeriodDays: bill.creditPeriodDays,
        });
      }
    }

    // Cost centre allocations (deduplicated by category + centre + postingType)
    if (line.costCentreAllocations && line.costCentreAllocations.length > 0) {
      const uniqueAllocs = deduplicateCostCentreAllocations(
        line.costCentreAllocations,
      );
      for (const cc of uniqueAllocs) {
        const computedPaise =
          cc.amountPaise ??
          parseInt(roundTo(D(cc.amount || "0").times(100), 0).toString(), 10);
        const [insertedAlloc] = await tx
          .insert(schema.costCentreAllocation)
          .values({
            companyId: parsed.companyId,
            voucherId: newVoucher.id,
            voucherLineId: insertedLine.id,
            costCategoryId: cc.costCategoryId ?? null,
            costCentreId: cc.costCentreId,
            costCentreName: cc.costCentreName,
            amount: cc.amount,
            amountPaise: computedPaise,
            sharePercent: cc.sharePercent ?? null,
            shareBasis: cc.shareBasis ?? "amount",
            source: cc.source ?? "user",
            createdBy: cc.createdBy ?? parsed.userId,
          })
          .returning({ id: schema.costCentreAllocation.id });

        if (
          kernelCpcCaps.allocWave1Cols &&
          insertedAlloc?.id &&
          ((cc.postingType && cc.postingType !== "REAL") || cc.profitCentreId)
        ) {
          await tx.execute(sql`
            UPDATE cost_centre_allocation
            SET
              posting_type = ${cc.postingType ?? "REAL"},
              profit_centre_id = ${cc.profitCentreId ?? null}::uuid
            WHERE id = ${insertedAlloc.id}::uuid
              AND company_id = ${parsed.companyId}::uuid
          `);
        }
      }
    }

    insertedLines.push(insertedLine);
  }

  // Stock lines
  const insertedStockLines: any[] = [];
  if (parsed.stockLines && parsed.stockLines.length > 0) {
    for (const stock of parsed.stockLines) {
      const [insertedStock] = await tx
        .insert(schema.voucherStockLine)
        .values({
          companyId: parsed.companyId,
          voucherId: newVoucher.id,
          stockItemId: stock.stockItemId,
          stockItemName: stock.stockItemName,
          godownId: stock.godownId,
          godownName: stock.godownName,
          batchName: stock.batchName,
          serialNumber: stock.serialNumber,
          quantity: stock.quantity,
          billedQuantity: stock.billedQuantity || stock.quantity,
          unitSymbol: stock.unitSymbol,
          rate: stock.rate,
          amount: stock.amount,
          discount: stock.discount || "0.00",
          hsnSac: stock.hsnSac,
          gstRate: stock.gstRate,
          isDeemedPositive: stock.isDeemedPositive,
          narration: stock.narration,
        })
        .returning(CORE_VOUCHER_STOCK_LINE_COLS);
      await persistVoucherStockLineGranularityInTx(
        tx,
        kernelCpcCaps,
        parsed.companyId,
        insertedStock.id,
        stock,
      );
      insertedStockLines.push(insertedStock);
    }
  }

  // Audit log
  await recordAuditLogInTx(tx, {
    companyId: parsed.companyId,
    userId: parsed.userId,
    action: "CREATE_VOUCHER_DRAFT",
    entityType: "voucher",
    entityId: newVoucher.id,
    changes: {
      voucher: newVoucher,
      linesCount: insertedLines.length,
      stockLinesCount: insertedStockLines.length,
    },
  });

  return {
    voucher: newVoucher,
    lines: insertedLines,
    stockLines: insertedStockLines,
  };
}

/**
 * Updates an existing draft voucher.
 */
export async function updateDraftVoucher(
  tx: any,
  voucherId: string,
  input: CreateVoucherInput,
) {
  const parsed = createVoucherSchema.parse(input);
  const preview = previewVoucher(parsed);

  if (!preview.isBalanced) {
    throw new Error(
      `Voucher is not balanced. Total Debit: ${preview.totalDebit}, Total Credit: ${preview.totalCredit}`,
    );
  }

  const [existing] = await tx
    .select()
    .from(schema.voucher)
    .where(
      and(
        eq(schema.voucher.id, voucherId),
        eq(schema.voucher.companyId, parsed.companyId),
      ),
    );

  if (!existing) throw new Error("Voucher not found");
  if (existing.status !== "draft")
    throw new Error(`Cannot update voucher in status '${existing.status}'`);

  await assertNotPeriodLocked(tx, parsed.companyId, parsed.date);

  // Update voucher header (drafts stay un-numbered until post)
  const [updatedVoucher] = await tx
    .update(schema.voucher)
    .set({
      voucherType: parsed.voucherType,
      voucherNumber: "DRAFT",
      draftRef: existing.draftRef ?? generateShortDraftRef(),
      customVoucherNumber: false,
      noteReasonCode: parsed.noteReasonCode ?? existing.noteReasonCode ?? null,
      originalInvoiceLinks:
        parsed.originalInvoiceLinks ?? existing.originalInvoiceLinks ?? [],
      date: parsed.date,
      narration: parsed.narration,
      partyName: parsed.partyName,
      partyGstin: parsed.partyGstin,
      placeOfSupply: parsed.placeOfSupply,
      effectiveDate: parsed.effectiveDate,
      referenceNo: parsed.referenceNo,
      referenceDate: parsed.referenceDate,
      isInvoice: parsed.isInvoice ?? false,
      isOptional: parsed.isOptional ?? false,
      isPostDated: parsed.isPostDated ?? false,
      referenceId: parsed.referenceId ?? null,
      voucherSubtype: parsed.voucherSubtype ?? null,
      purchaseOrderId: parsed.purchaseOrderId ?? null,
      grnId: parsed.grnId ?? null,
      isServiceVoucher: parsed.isServiceVoucher ?? false,
      isReverseCharge: parsed.isReverseCharge ?? false,
      serviceBillingMode: parsed.serviceBillingMode ?? null,
      serviceMilestoneLabel: parsed.serviceMilestoneLabel ?? null,
      defaultCostCentreId: parsed.defaultCostCentreId ?? null,
      defaultProfitCentreId: parsed.defaultProfitCentreId ?? null,
      totalAmount: voucherDocumentTotal(
        parsed.lines,
        preview.totalDebit,
        parsed.stockLines,
      ),
      updatedAt: getActiveClockNow(),
    })
    .where(eq(schema.voucher.id, voucherId))
    .returning();

  // Delete old lines & allocations cascade
  await tx
    .delete(schema.voucherLine)
    .where(eq(schema.voucherLine.voucherId, voucherId));
  await tx
    .delete(schema.voucherStockLine)
    .where(eq(schema.voucherStockLine.voucherId, voucherId));

  const kernelCpcCaps = await getKernelCpcCapsInTx(tx);
  // Insert new lines
  const insertedLines: any[] = [];
  for (const line of parsed.lines) {
    const [insertedLine] = await tx
      .insert(schema.voucherLine)
      .values({
        companyId: parsed.companyId,
        voucherId: voucherId,
        accountId: line.accountId,
        debit: line.debit,
        credit: line.credit,
        narration: line.narration,
        ledgerName: line.ledgerName,
        isParty: line.isParty ?? false,
        costCentreName: line.costCentreName,
        profitCentreId: line.profitCentreId ?? null,
        profitCentreSource: line.profitCentreSource ?? null,
      })
      .returning(CORE_VOUCHER_LINE_COLS);

    await persistVoucherLineCpcAndGranularityInTx(
      tx,
      kernelCpcCaps,
      parsed.companyId,
      insertedLine.id,
      line,
    );

    if (line.billAllocations && line.billAllocations.length > 0) {
      for (const bill of line.billAllocations) {
        await tx.insert(schema.billAllocation).values({
          companyId: parsed.companyId,
          voucherId: voucherId,
          voucherLineId: insertedLine.id,
          accountId: line.accountId,
          billType: bill.billType,
          billName: bill.billName,
          amount: bill.amount,
          dueDate: bill.dueDate,
          creditPeriodDays: bill.creditPeriodDays,
        });
      }
    }

    if (line.costCentreAllocations && line.costCentreAllocations.length > 0) {
      const uniqueAllocs = deduplicateCostCentreAllocations(
        line.costCentreAllocations,
      );
      for (const cc of uniqueAllocs) {
        const computedPaise =
          cc.amountPaise ??
          parseInt(roundTo(D(cc.amount || "0").times(100), 0).toString(), 10);
        const [insertedAlloc] = await tx
          .insert(schema.costCentreAllocation)
          .values({
            companyId: parsed.companyId,
            voucherId: voucherId,
            voucherLineId: insertedLine.id,
            costCategoryId: cc.costCategoryId ?? null,
            costCentreId: cc.costCentreId,
            costCentreName: cc.costCentreName,
            amount: cc.amount,
            amountPaise: computedPaise,
            sharePercent: cc.sharePercent ?? null,
            shareBasis: cc.shareBasis ?? "amount",
            source: cc.source ?? "user",
            createdBy: cc.createdBy ?? parsed.userId,
          })
          .returning({ id: schema.costCentreAllocation.id });

        if (
          kernelCpcCaps.allocWave1Cols &&
          insertedAlloc?.id &&
          ((cc.postingType && cc.postingType !== "REAL") || cc.profitCentreId)
        ) {
          await tx.execute(sql`
            UPDATE cost_centre_allocation
            SET
              posting_type = ${cc.postingType ?? "REAL"},
              profit_centre_id = ${cc.profitCentreId ?? null}::uuid
            WHERE id = ${insertedAlloc.id}::uuid
              AND company_id = ${parsed.companyId}::uuid
          `);
        }
      }
    }

    insertedLines.push(insertedLine);
  }

  // Stock lines
  const insertedStockLines: any[] = [];
  if (parsed.stockLines && parsed.stockLines.length > 0) {
    for (const stock of parsed.stockLines) {
      const [insertedStock] = await tx
        .insert(schema.voucherStockLine)
        .values({
          companyId: parsed.companyId,
          voucherId: voucherId,
          stockItemId: stock.stockItemId,
          stockItemName: stock.stockItemName,
          godownId: stock.godownId,
          godownName: stock.godownName,
          batchName: stock.batchName,
          serialNumber: stock.serialNumber,
          quantity: stock.quantity,
          billedQuantity: stock.billedQuantity || stock.quantity,
          unitSymbol: stock.unitSymbol,
          rate: stock.rate,
          amount: stock.amount,
          discount: stock.discount || "0.00",
          hsnSac: stock.hsnSac,
          gstRate: stock.gstRate,
          isDeemedPositive: stock.isDeemedPositive,
          narration: stock.narration,
        })
        .returning(CORE_VOUCHER_STOCK_LINE_COLS);
      await persistVoucherStockLineGranularityInTx(
        tx,
        kernelCpcCaps,
        parsed.companyId,
        insertedStock.id,
        stock,
      );
      insertedStockLines.push(insertedStock);
    }
  }

  // Audit log
  await recordAuditLogInTx(tx, {
    companyId: parsed.companyId,
    userId: parsed.userId,
    action: "UPDATE_VOUCHER_DRAFT",
    entityType: "voucher",
    entityId: voucherId,
    changes: {
      voucher: updatedVoucher,
      linesCount: insertedLines.length,
    },
  });

  return {
    voucher: updatedVoucher,
    lines: insertedLines,
    stockLines: insertedStockLines,
  };
}

/** Returns current calendar date (YYYY-MM-DD) in India Standard Time (UTC+5:30). */
export function currentIstIsoDate(now = getActiveClockNow()): string {
  const istMs = now.getTime() + 330 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

/**
 * Posts a draft voucher or creates and posts atomically.
 * Updates account balances using exact Decimal calculations.
 */
export interface PostVoucherOptions {
  customVoucherNumber?: string | null;
  requireSupplierInvoiceNo?: boolean;
  auditReason?: string | null;
}

export async function postVoucher(
  tx: any,
  companyId: string,
  userId: string,
  voucherId: string,
  options?: PostVoucherOptions,
) {
  const [v] = await tx
    .select()
    .from(schema.voucher)
    .where(
      and(
        eq(schema.voucher.id, voucherId),
        eq(schema.voucher.companyId, companyId),
      ),
    )
    .for("update");

  if (!v) {
    throw new Error("Voucher not found");
  }

  if (v.status === "posted") return v;
  assertValidVoucherTransition(v.status, "posted");

  if (
    options?.requireSupplierInvoiceNo &&
    v.voucherType === "purchase" &&
    (!v.referenceNo || !v.referenceNo.trim())
  ) {
    throw new Error(
      "Purchase voucher requires the supplier's invoice number (referenceNo) separate from the internal voucher number.",
    );
  }

  const todayIst = currentIstIsoDate();
  if (!v.isPostDated && !v.isOptional && v.date > todayIst) {
    throw new Error(
      `Future-dated entry (${v.date}) cannot be posted past today (${todayIst} IST) unless marked post-dated.`,
    );
  }

  await assertNotPeriodLocked(tx, companyId, v.date);

  const lines = await lockVoucherAccounts(tx, companyId, voucherId);

  // Verify balance
  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);
  for (const line of lines) {
    totalDebit = totalDebit.plus(new Decimal(line.debit));
    totalCredit = totalCredit.plus(new Decimal(line.credit));
  }

  if (v.voucherType === "stock_journal") {
    if (lines.length > 0 && !totalDebit.equals(totalCredit)) {
      throw new Error(
        `Stock journal GL lines are unbalanced at post time: Dr ${formatMoney(totalDebit)} != Cr ${formatMoney(totalCredit)}`,
      );
    }
  } else if (v.voucherType !== "memorandum") {
    if (
      lines.length === 0 ||
      totalDebit.lte(0) ||
      !totalDebit.equals(totalCredit)
    ) {
      throw new Error(
        `Voucher lines are unbalanced at post time: Dr ${formatMoney(totalDebit)} != Cr ${formatMoney(totalCredit)}`,
      );
    }
  }

  // Allocate gapless voucher number at POST or honor explicit non-colliding custom series number
  let voucherNumber: string;
  const stashedCustom =
    typeof v.sourceRef === "string" && v.sourceRef.startsWith("__custom_num__:")
      ? v.sourceRef.slice("__custom_num__:".length).trim()
      : null;
  const requestedCustom =
    options?.customVoucherNumber?.trim() ||
    stashedCustom ||
    (v.customVoucherNumber &&
    v.voucherNumber?.trim() &&
    v.voucherNumber.trim().toUpperCase() !== "DRAFT"
      ? v.voucherNumber.trim()
      : null);
  if (
    requestedCustom &&
    requestedCustom !== "" &&
    requestedCustom.toUpperCase() !== "DRAFT"
  ) {
    voucherNumber = requestedCustom;
    const [collision] = await tx
      .select({ id: schema.voucher.id })
      .from(schema.voucher)
      .where(
        and(
          eq(schema.voucher.companyId, companyId),
          eq(schema.voucher.voucherType, v.voucherType),
          eq(schema.voucher.voucherNumber, voucherNumber),
          inArray(schema.voucher.status, [
            "posted",
            "reversed",
            "cancelled",
            "amended",
          ]),
          ne(schema.voucher.id, voucherId),
        ),
      )
      .limit(1);
    if (collision) {
      throw new Error(`Voucher number ${voucherNumber} is already in use.`);
    }
  } else {
    voucherNumber = await getNextVoucherNumber(
      tx,
      companyId,
      v.voucherType,
      v.date,
    );
  }

  // Update voucher status to posted
  const postedTotal =
    lines.length === 0
      ? v.totalAmount
      : voucherDocumentTotal(lines, formatMoney(totalDebit));
  const [updatedVoucher] = await tx
    .update(schema.voucher)
    .set({
      status: "posted",
      voucherNumber,
      customVoucherNumber: Boolean(
        requestedCustom && requestedCustom.toUpperCase() !== "DRAFT",
      ),
      ...(stashedCustom !== null ? { sourceRef: null } : {}),
      totalAmount: postedTotal,
      updatedAt: getActiveClockNow(),
    })
    .where(eq(schema.voucher.id, voucherId))
    .returning();

  // If not optional and not post-dated, update account balance projections.
  // memorandum and stock_journal never touch GL account_balance.
  if (
    !v.isOptional &&
    !v.isPostDated &&
    v.voucherType !== "memorandum" &&
    v.voucherType !== "stock_journal"
  ) {
    // Aggregate delta per account to handle compound entries cleanly
    const accountDeltas = new Map<
      string,
      { debit: Decimal; credit: Decimal }
    >();
    for (const line of lines) {
      const cur = accountDeltas.get(line.accountId) || {
        debit: new Decimal(0),
        credit: new Decimal(0),
      };
      cur.debit = cur.debit.plus(line.debit);
      cur.credit = cur.credit.plus(line.credit);
      accountDeltas.set(line.accountId, cur);
    }

    // Sort accounts deterministically by accountId to prevent deadlocks across concurrent transactions
    const sortedAccountIds = Array.from(accountDeltas.keys()).sort();

    for (const accId of sortedAccountIds) {
      const deltas = accountDeltas.get(accId)!;
      const dStr = formatMoney(deltas.debit);
      const cStr = formatMoney(deltas.credit);

      await tx.execute(sql`
        INSERT INTO account_balance (
          company_id, account_id, debit_total, credit_total, net_balance, net_balance_type, updated_at
        )
        VALUES (
          ${companyId}, ${accId}, ${dStr}::numeric, ${cStr}::numeric,
          ABS(${dStr}::numeric - ${cStr}::numeric),
          CASE WHEN ${dStr}::numeric >= ${cStr}::numeric THEN 'Dr' ELSE 'Cr' END,
          NOW()
        )
        ON CONFLICT (company_id, account_id)
        DO UPDATE SET
          debit_total = account_balance.debit_total + EXCLUDED.debit_total,
          credit_total = account_balance.credit_total + EXCLUDED.credit_total,
          net_balance = ABS((account_balance.debit_total + EXCLUDED.debit_total) - (account_balance.credit_total + EXCLUDED.credit_total)),
          net_balance_type = CASE
            WHEN (account_balance.debit_total + EXCLUDED.debit_total) >= (account_balance.credit_total + EXCLUDED.credit_total) THEN 'Dr'
            ELSE 'Cr'
          END,
          updated_at = NOW();
      `);
    }
  }

  // Audit log
  await recordAuditLogInTx(tx, {
    companyId,
    userId,
    action: "POST_VOUCHER",
    entityType: "voucher",
    entityId: voucherId,
    changes: {
      status: "posted",
      voucherNumber,
      totalAmount: formatMoney(totalDebit),
    },
  });

  return updatedVoucher;
}

/**
 * Table-backed atomic idempotency inside an existing tenant transaction.
 * Executes INSERT ... ON CONFLICT (company_id, operation, idempotency_key) DO NOTHING
 * FIRST inside the posting tx so concurrent callers serialize cleanly:
 * returns stored response if already completed and unexpired; otherwise executes `fn()`
 * and records the serialized result before commit.
 */
export async function withAtomicIdempotencyInTx<T>(
  tx: any,
  params: {
    companyId: string;
    operation: string;
    idempotencyKey?: string | null;
    ttlHours?: number;
  },
  fn: () => Promise<T>,
): Promise<T> {
  const rawKey = params.idempotencyKey?.trim();
  if (!rawKey) return fn();

  const ttlHours = params.ttlHours ?? 24;
  const legacyKey = `${params.companyId}:${params.operation}:${rawKey}`;

  const claimed = (await tx.execute(sql`
    INSERT INTO idempotency_key (
      company_id, operation, idempotency_key, key, status, response, expires_at
    )
    VALUES (
      ${params.companyId}::uuid,
      ${params.operation},
      ${rawKey},
      ${legacyKey},
      'pending',
      '{}',
      NOW() + (${String(ttlHours)} || ' hours')::interval
    )
    ON CONFLICT DO NOTHING
    RETURNING id::text AS id
  `)) as Array<{ id: string }>;

  if (claimed.length === 0) {
    const existing = (await tx.execute(sql`
      SELECT
        id::text AS id,
        status,
        response,
        (expires_at <= NOW()) AS expired
      FROM idempotency_key
      WHERE company_id = ${params.companyId}::uuid
        AND operation = ${params.operation}
        AND idempotency_key = ${rawKey}
      FOR UPDATE
      LIMIT 1
    `)) as Array<{
      id: string;
      status: string;
      response: string;
      expired: boolean;
    }>;
    const row = existing[0];
    if (row && row.status === "completed" && !row.expired && row.response) {
      return JSON.parse(row.response) as T;
    }
  }

  const result = await fn();
  await tx.execute(sql`
    UPDATE idempotency_key
    SET status = 'completed',
        response = ${JSON.stringify(result)},
        expires_at = NOW() + (${String(ttlHours)} || ' hours')::interval
    WHERE company_id = ${params.companyId}::uuid
      AND operation = ${params.operation}
      AND idempotency_key = ${rawKey}
  `);
  return result;
}

/**
 * Direct post helper: creates and posts a voucher atomically in one call.
 */
export async function createAndPostVoucher(
  tx: any,
  input: CreateVoucherInput,
  options?: Pick<PostVoucherOptions, "requireSupplierInvoiceNo"> & {
    idempotencyKey?: string | null;
    operation?: string;
  },
) {
  return withAtomicIdempotencyInTx(
    tx,
    {
      companyId: input.companyId,
      operation:
        options?.operation ?? `kernel:createAndPost:${input.voucherType}`,
      idempotencyKey: options?.idempotencyKey,
    },
    async () => {
      const { voucher } = await createDraftVoucher(tx, input);
      const customNum =
        input.customVoucherNumber &&
        input.voucherNumber &&
        input.voucherNumber.trim().toUpperCase() !== "DRAFT"
          ? input.voucherNumber.trim()
          : undefined;
      return postVoucher(tx, input.companyId, input.userId, voucher.id, {
        ...(customNum ? { customVoucherNumber: customNum } : {}),
        ...(options?.requireSupplierInvoiceNo
          ? { requireSupplierInvoiceNo: true }
          : {}),
      });
    },
  );
}

/**
 * Reverses a posted voucher by creating a reversing entry and marking original as reversed.
 */
export async function reverseVoucher(
  tx: any,
  companyId: string,
  userId: string,
  voucherId: string,
  narration?: string,
  options?: { date?: string; targetStatus?: "reversed" | "amended" },
) {
  const [v] = await tx
    .select()
    .from(schema.voucher)
    .where(
      and(
        eq(schema.voucher.id, voucherId),
        eq(schema.voucher.companyId, companyId),
      ),
    )
    .for("update");

  const finalOriginalStatus = options?.targetStatus ?? "reversed";
  if (!v) throw new Error("Voucher not found");
  if (v.status !== "posted") {
    throw new Error(
      `Only posted vouchers can be reversed (Illegal voucher status transition: '${v.status}' -> '${finalOriginalStatus}')`,
    );
  }
  assertValidVoucherTransition(v.status, finalOriginalStatus);

  // Default reversal date to original voucher date so original + reversal cancel
  // cleanly within the same period and financial-year numbering series.
  const revDate = options?.date ?? v.date;
  await assertNotPeriodLocked(tx, companyId, v.date);
  if (revDate !== v.date) {
    await assertNotPeriodLocked(tx, companyId, revDate);
  }

  const lines = await lockVoucherAccounts(tx, companyId, voucherId);

  // Create reversal voucher (stock_journal preserves its own type so 0-GL reversals satisfy DB triggers)
  const revVoucherType =
    v.voucherType === "stock_journal" ? "stock_journal" : "journal";
  const voucherNumber = await getNextVoucherNumber(
    tx,
    companyId,
    revVoucherType,
    revDate,
  );

  const revNow = getActiveClockNow();
  const [revDraft] = await tx
    .insert(schema.voucher)
    .values({
      companyId,
      voucherType: revVoucherType,
      voucherNumber,
      date: revDate,
      narration: narration || `Reversal of voucher ${v.voucherNumber}`,
      status: "draft",
      referenceId: v.id,
      createdBy: userId,
      totalAmount: v.totalAmount,
      defaultCostCentreId: v.defaultCostCentreId ?? null,
      defaultProfitCentreId: v.defaultProfitCentreId ?? null,
      createdAt: revNow,
      updatedAt: revNow,
    })
    .returning();

  // Swap debits and credits for reversal lines while voucher is still draft
  const revLinesData = lines.map((line: any) => ({
    companyId,
    voucherId: revDraft.id,
    accountId: line.accountId,
    debit: line.credit,
    credit: line.debit,
    narration: `Reversal line for voucher ${v.voucherNumber}`,
    ledgerName: line.ledgerName,
    costCentreName: line.costCentreName ?? null,
    profitCentreId: line.profitCentreId ?? null,
    profitCentreSource: line.profitCentreSource ?? null,
  }));

  const revLines =
    revLinesData.length > 0
      ? await tx
          .insert(schema.voucherLine)
          .values(revLinesData)
          .returning(CORE_VOUCHER_LINE_COLS)
      : [];

  const revCpcCaps = await getKernelCpcCapsInTx(tx);
  await cloneVoucherLineGranularityInTx(
    tx,
    revCpcCaps,
    companyId,
    lines,
    revLines,
  );
  // Carry cost centre allocations onto reversal lines so centre totals stay balanced
  const origAllocs = await tx
    .select()
    .from(schema.costCentreAllocation)
    .where(
      and(
        eq(schema.costCentreAllocation.companyId, companyId),
        eq(schema.costCentreAllocation.voucherId, voucherId),
        isNull(schema.costCentreAllocation.supersededBy),
      ),
    );
  if (origAllocs.length > 0) {
    const allocMetaById = new Map<
      string,
      { postingType: string; profitCentreId: string | null }
    >();
    if (revCpcCaps.allocWave1Cols) {
      const metaRows = await tx.execute(sql`
        SELECT
          id::text AS id,
          COALESCE(posting_type, 'REAL') AS posting_type,
          profit_centre_id::text AS profit_centre_id
        FROM cost_centre_allocation
        WHERE company_id = ${companyId}::uuid
          AND voucher_id = ${voucherId}::uuid
          AND superseded_by IS NULL
      `);
      const metaList = Array.isArray(metaRows)
        ? metaRows
        : Array.isArray((metaRows as { rows?: unknown[] }).rows)
          ? (metaRows as { rows: unknown[] }).rows
          : [];
      for (const m of metaList as Array<{
        id?: string;
        posting_type?: string;
        profit_centre_id?: string | null;
      }>) {
        if (m.id) {
          allocMetaById.set(m.id, {
            postingType: m.posting_type ?? "REAL",
            profitCentreId: m.profit_centre_id ?? null,
          });
        }
      }
    }

    const revLineIdByOrigId = new Map<string, string>();
    for (let idx = 0; idx < lines.length; idx++) {
      const origLine = lines[idx];
      const revLine = revLines[idx];
      if (origLine?.id && revLine?.id) {
        revLineIdByOrigId.set(origLine.id, revLine.id);
      }
    }
    type OrigAllocWithMeta = typeof schema.costCentreAllocation.$inferSelect & {
      postingType: string;
      profitCentreId: string | null;
    };
    const enrichedOrigAllocs: OrigAllocWithMeta[] = origAllocs.map(
      (alloc: typeof schema.costCentreAllocation.$inferSelect) => ({
        ...alloc,
        postingType: allocMetaById.get(alloc.id)?.postingType ?? "REAL",
        profitCentreId: allocMetaById.get(alloc.id)?.profitCentreId ?? null,
      }),
    );
    const uniqueOrigAllocs =
      deduplicateCostCentreAllocations<OrigAllocWithMeta>(enrichedOrigAllocs);
    for (const alloc of uniqueOrigAllocs) {
      const revLineId = alloc.voucherLineId
        ? (revLineIdByOrigId.get(alloc.voucherLineId) ?? null)
        : null;
      const [insertedRevAlloc] = await tx
        .insert(schema.costCentreAllocation)
        .values({
          companyId,
          voucherId: revDraft.id,
          voucherLineId: revLineId,
          costCategoryId: alloc.costCategoryId ?? null,
          costCentreId: alloc.costCentreId ?? null,
          costCentreName: alloc.costCentreName ?? null,
          amount: alloc.amount,
          amountPaise: alloc.amountPaise ?? 0,
          sharePercent: alloc.sharePercent ?? null,
          shareBasis: alloc.shareBasis ?? "amount",
          source: alloc.source ?? "default",
          createdBy: userId,
        })
        .returning({ id: schema.costCentreAllocation.id });

      if (revCpcCaps.allocWave1Cols && insertedRevAlloc?.id) {
        await tx.execute(sql`
          UPDATE cost_centre_allocation
          SET
            posting_type = ${alloc.postingType ?? "REAL"},
            reversed_from_allocation_id = ${alloc.id}::uuid,
            reversed_from_voucher_id = ${voucherId}::uuid,
            is_reversal = true,
            profit_centre_id = ${alloc.profitCentreId ?? null}::uuid
          WHERE id = ${insertedRevAlloc.id}::uuid
            AND company_id = ${companyId}::uuid
        `);
      }
    }
  }

  // Finalize reversal voucher to posted now that all balanced lines are attached
  const revDoneAt = getActiveClockNow();
  const [revVoucher] = await tx
    .update(schema.voucher)
    .set({ status: "posted", updatedAt: revDoneAt })
    .where(eq(schema.voucher.id, revDraft.id))
    .returning();

  // Update original voucher status (reversed or amended; retains allocated voucherNumber permanently)
  await tx
    .update(schema.voucher)
    .set({
      status: finalOriginalStatus,
      reversalReason: narration?.trim() || null,
      updatedAt: revDoneAt,
    })
    .where(eq(schema.voucher.id, voucherId));

  // Update account balance projections for reversal if original affected balances
  if (
    !v.isOptional &&
    !v.isPostDated &&
    v.voucherType !== "memorandum" &&
    v.voucherType !== "stock_journal"
  ) {
    // Aggregate delta per account to handle compound entries cleanly
    const accountDeltas = new Map<
      string,
      { debit: Decimal; credit: Decimal }
    >();
    for (const line of revLines) {
      const cur = accountDeltas.get(line.accountId) || {
        debit: new Decimal(0),
        credit: new Decimal(0),
      };
      cur.debit = cur.debit.plus(line.debit);
      cur.credit = cur.credit.plus(line.credit);
      accountDeltas.set(line.accountId, cur);
    }

    // Sort accounts deterministically by accountId to prevent deadlocks
    const sortedAccountIds = Array.from(accountDeltas.keys()).sort();

    for (const accId of sortedAccountIds) {
      const deltas = accountDeltas.get(accId)!;
      const dStr = formatMoney(deltas.debit);
      const cStr = formatMoney(deltas.credit);

      await tx.execute(sql`
        INSERT INTO account_balance (
          company_id, account_id, debit_total, credit_total, net_balance, net_balance_type, updated_at
        )
        VALUES (
          ${companyId}, ${accId}, ${dStr}::numeric, ${cStr}::numeric,
          ABS(${dStr}::numeric - ${cStr}::numeric),
          CASE WHEN ${dStr}::numeric >= ${cStr}::numeric THEN 'Dr' ELSE 'Cr' END,
          NOW()
        )
        ON CONFLICT (company_id, account_id)
        DO UPDATE SET
          debit_total = account_balance.debit_total + EXCLUDED.debit_total,
          credit_total = account_balance.credit_total + EXCLUDED.credit_total,
          net_balance = ABS((account_balance.debit_total + EXCLUDED.debit_total) - (account_balance.credit_total + EXCLUDED.credit_total)),
          net_balance_type = CASE
            WHEN (account_balance.debit_total + EXCLUDED.debit_total) >= (account_balance.credit_total + EXCLUDED.credit_total) THEN 'Dr'
            ELSE 'Cr'
          END,
          updated_at = NOW();
      `);
    }
  }

  // S0-05 / I10: Neutralize all sub-ledgers & statutory documents inside the SAME transaction
  await neutralizeVoucherDimensionsInTx(tx, {
    companyId,
    userId,
    originalVoucher: v,
    reversalVoucher: revVoucher,
    reversalDate: revDate,
  });

  // Audit log
  await recordAuditLogInTx(tx, {
    companyId,
    userId,
    action: "REVERSE_VOUCHER",
    entityType: "voucher",
    entityId: voucherId,
    changes: { originalVoucherId: voucherId, reversalVoucherId: revVoucher.id },
  });

  return {
    originalVoucherId: voucherId,
    reversalVoucher: revVoucher,
    lines: revLines,
  };
}

/**
 * Cancels a draft or posted voucher while preserving its allocated number permanently.
 * Draft cancellations move status `draft -> cancelled`. Posted cancellations reverse GL & sub-ledger impact and mark `cancelled`.
 */
export async function cancelVoucher(
  tx: any,
  companyId: string,
  userId: string,
  voucherId: string,
  reason: string,
  options?: { date?: string },
) {
  const cleanReason = reason?.trim();
  if (!cleanReason) {
    throw new Error("Cancellation reason is required.");
  }

  const [v] = await tx
    .select()
    .from(schema.voucher)
    .where(
      and(
        eq(schema.voucher.id, voucherId),
        eq(schema.voucher.companyId, companyId),
      ),
    )
    .for("update");

  if (!v) throw new Error("Voucher not found");
  assertValidVoucherTransition(v.status, "cancelled");

  const now = getActiveClockNow();
  if (v.status === "draft") {
    const [cancelledDraft] = await tx
      .update(schema.voucher)
      .set({
        status: "cancelled",
        isCancelled: true,
        cancelReason: cleanReason,
        cancelledAt: now,
        cancelledBy: userId,
        updatedAt: now,
      })
      .where(eq(schema.voucher.id, voucherId))
      .returning();

    await recordAuditLogInTx(tx, {
      companyId,
      userId,
      action: "CANCEL_VOUCHER",
      entityType: "voucher",
      entityId: voucherId,
      changes: {
        status: "cancelled",
        reason: cleanReason,
        voucherNumber: v.voucherNumber,
        draftRef: v.draftRef ?? null,
      },
    });
    return {
      cancelledVoucher: cancelledDraft,
      counterVoucher: null,
    };
  }

  // Posted -> Cancelled: retain allocated voucherNumber permanently & reverse GL + sub-ledger impact
  const revDate = options?.date ?? v.date;
  await assertNotPeriodLocked(tx, companyId, v.date);
  if (revDate !== v.date) {
    await assertNotPeriodLocked(tx, companyId, revDate);
  }
  const lines = await lockVoucherAccounts(tx, companyId, voucherId);
  const counterNum = await getNextVoucherNumber(
    tx,
    companyId,
    "journal",
    revDate,
  );

  const [counterDraft] = await tx
    .insert(schema.voucher)
    .values({
      companyId,
      voucherType: "journal",
      voucherNumber: "DRAFT",
      draftRef: generateShortDraftRef("CNL"),
      date: revDate,
      narration: `Cancellation of ${v.voucherNumber}: ${cleanReason}`,
      status: "draft",
      referenceId: v.id,
      createdBy: userId,
      totalAmount: v.totalAmount,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const counterLinesData = lines.map((line: any) => ({
    companyId,
    voucherId: counterDraft.id,
    accountId: line.accountId,
    debit: line.credit,
    credit: line.debit,
    narration: `Cancellation reversal for ${v.voucherNumber}`,
    ledgerName: line.ledgerName,
    isParty: line.isParty,
    profitCentreId: line.profitCentreId ?? null,
    profitCentreSource: line.profitCentreSource ?? null,
  }));
  const insertedCounterLines = counterLinesData.length
    ? await tx
        .insert(schema.voucherLine)
        .values(counterLinesData)
        .returning(CORE_VOUCHER_LINE_COLS)
    : [];
  const cancelCpcCaps = await getKernelCpcCapsInTx(tx);
  await cloneVoucherLineGranularityInTx(
    tx,
    cancelCpcCaps,
    companyId,
    lines,
    insertedCounterLines,
  );

  const [counterVoucher] = await tx
    .update(schema.voucher)
    .set({
      status: "posted",
      voucherNumber: counterNum,
      updatedAt: now,
    })
    .where(eq(schema.voucher.id, counterDraft.id))
    .returning();

  const [cancelledVoucher] = await tx
    .update(schema.voucher)
    .set({
      status: "cancelled",
      isCancelled: true,
      cancelReason: cleanReason,
      cancelledAt: now,
      cancelledBy: userId,
      updatedAt: now,
    })
    .where(eq(schema.voucher.id, voucherId))
    .returning();

  if (
    !v.isOptional &&
    !v.isPostDated &&
    v.voucherType !== "memorandum" &&
    v.voucherType !== "stock_journal"
  ) {
    const accountDeltas = new Map<
      string,
      { debit: Decimal; credit: Decimal }
    >();
    for (const line of insertedCounterLines) {
      const cur = accountDeltas.get(line.accountId) || {
        debit: new Decimal(0),
        credit: new Decimal(0),
      };
      cur.debit = cur.debit.plus(line.debit);
      cur.credit = cur.credit.plus(line.credit);
      accountDeltas.set(line.accountId, cur);
    }
    for (const accId of Array.from(accountDeltas.keys()).sort()) {
      const deltas = accountDeltas.get(accId)!;
      const dStr = formatMoney(deltas.debit);
      const cStr = formatMoney(deltas.credit);
      await tx.execute(sql`
        INSERT INTO account_balance (
          company_id, account_id, debit_total, credit_total, net_balance, net_balance_type, updated_at
        )
        VALUES (
          ${companyId}, ${accId}, ${dStr}::numeric, ${cStr}::numeric,
          ABS(${dStr}::numeric - ${cStr}::numeric),
          CASE WHEN ${dStr}::numeric >= ${cStr}::numeric THEN 'Dr' ELSE 'Cr' END,
          NOW()
        )
        ON CONFLICT (company_id, account_id)
        DO UPDATE SET
          debit_total = account_balance.debit_total + EXCLUDED.debit_total,
          credit_total = account_balance.credit_total + EXCLUDED.credit_total,
          net_balance = ABS((account_balance.debit_total + EXCLUDED.debit_total) - (account_balance.credit_total + EXCLUDED.credit_total)),
          net_balance_type = CASE
            WHEN (account_balance.debit_total + EXCLUDED.debit_total) >= (account_balance.credit_total + EXCLUDED.credit_total) THEN 'Dr'
            ELSE 'Cr'
          END,
          updated_at = NOW();
      `);
    }
  }

  await neutralizeVoucherDimensionsInTx(tx, {
    companyId,
    userId,
    originalVoucher: v,
    reversalVoucher: counterVoucher,
    reversalDate: revDate,
  });

  await recordAuditLogInTx(tx, {
    companyId,
    userId,
    action: "CANCEL_VOUCHER",
    entityType: "voucher",
    entityId: voucherId,
    changes: {
      status: "cancelled",
      reason: cleanReason,
      retainedVoucherNumber: v.voucherNumber,
      counterVoucherId: counterVoucher.id,
    },
  });

  return {
    cancelledVoucher,
    counterVoucher,
  };
}

/**
 * Neutralizes every non-GL dimension owned by a reversed or amended voucher in one tx:
 * linked perpetual/procurement stock journals, stock_movement counter-movements,
 * bill_references/bill_allocation, purchase_bill_match, bank_match, and soft-cancels
 * gst_document (never DELETE per DEC-05).
 */
async function neutralizeVoucherDimensionsInTx(
  tx: any,
  params: {
    companyId: string;
    userId: string;
    originalVoucher: any;
    reversalVoucher: any;
    reversalDate: string;
  },
): Promise<void> {
  const { companyId, userId, originalVoucher, reversalVoucher, reversalDate } =
    params;
  const voucherId = String(originalVoucher.id);

  // 1. Reverse any linked perpetual stock or procurement clearing journals posted for this voucher
  const linkedJournals = (await tx.execute(sql`
    SELECT j.id::text AS id, j.voucher_number
    FROM voucher j
    WHERE j.company_id = ${companyId}::uuid
      AND j.id <> ${voucherId}::uuid
      AND j.reference_id = ${voucherId}::uuid
      AND j.voucher_type = 'journal'
      AND j.voucher_subtype IN ('stock_perpetual_journal', 'procurement_stock_journal')
      AND j.status = 'posted'
      AND NOT EXISTS (
        SELECT 1 FROM voucher r
        WHERE r.company_id = j.company_id
          AND r.reference_id = j.id
          AND r.status = 'posted'
      )
    ORDER BY j.created_at ASC
  `)) as Array<{ id: string; voucher_number: string }>;

  for (const j of linkedJournals) {
    await reverseVoucher(
      tx,
      companyId,
      userId,
      j.id,
      `Reversal of linked journal ${j.voucher_number} for ${originalVoucher.voucherNumber}`,
      { date: reversalDate },
    );
  }

  // 2. Stock movements: insert counter-movements dated reversalDate using original layer rate & value
  await tx.execute(sql`
    INSERT INTO stock_movement (
      company_id, stock_item_id, godown_id, direction, kind,
      quantity, rate, value, occurred_on, voucher_id,
      delivery_note_id, batch_name, serial_number, manufacturing_date, expiry_date,
      purchase_order_id, grn_id, reference_note, idempotency_key
    )
    SELECT
      m.company_id,
      m.stock_item_id,
      m.godown_id,
      CASE WHEN m.direction = 'in' THEN 'out' ELSE 'in' END,
      m.kind,
      m.quantity,
      m.rate,
      m.value,
      ${reversalDate}::date,
      ${reversalVoucher.id}::uuid,
      m.delivery_note_id,
      m.batch_name,
      m.serial_number,
      m.manufacturing_date,
      m.expiry_date,
      m.purchase_order_id,
      m.grn_id,
      ${`Reversal of ${originalVoucher.voucherNumber}`},
      'rev:' || m.id::text
    FROM stock_movement m
    WHERE m.company_id = ${companyId}::uuid
      AND m.voucher_id = ${voucherId}::uuid
      AND NOT EXISTS (
        SELECT 1 FROM stock_movement ex
        WHERE ex.company_id = m.company_id
          AND (
            ex.idempotency_key = 'rev:' || m.id::text
            OR ex.idempotency_key = 'amend-rev:' || m.id::text
          )
      )
    ORDER BY m.created_at ASC
    ON CONFLICT (company_id, idempotency_key) DO NOTHING
  `);

  // 3. Bill-wise: cancel originated bill_references and recompute target open/closed bills
  const cancelledRefs = (await tx.execute(sql`
    UPDATE bill_references
    SET status = 'cancelled', updated_at = NOW()
    WHERE company_id = ${companyId}::uuid
      AND source_voucher_id = ${voucherId}::uuid
      AND status <> 'cancelled'
    RETURNING id::text AS id
  `)) as Array<{ id: string }>;

  for (const cr of cancelledRefs) {
    await tx.execute(sql`
      INSERT INTO bill_audit_log (company_id, bill_ref_id, voucher_id, action, actor_user_id, details_json)
      VALUES (
        ${companyId}::uuid,
        ${cr.id}::uuid,
        ${voucherId}::uuid,
        'reversed',
        ${userId},
        ${JSON.stringify({ reason: "Source voucher reversed" })}
      )
    `);
  }

  const affectedRefs = (await tx.execute(sql`
    SELECT DISTINCT ba.bill_ref_id::text AS bill_ref_id
    FROM bill_allocation ba
    WHERE ba.company_id = ${companyId}::uuid
      AND ba.voucher_id = ${voucherId}::uuid
      AND ba.bill_type = 'against_ref'
      AND ba.bill_ref_id IS NOT NULL
  `)) as Array<{ bill_ref_id: string }>;

  for (const row of affectedRefs) {
    await tx.execute(sql`
      WITH target_settled AS (
        SELECT
          br.id,
          br.original_amount_paise - COALESCE(SUM(
            CASE
              WHEN ba.bill_type = 'against_ref'
                AND av.status = 'posted'
                AND NOT av.is_cancelled
              THEN
                CASE
                  WHEN COALESCE(ba.side, 'Cr') = br.natural_side
                  THEN -COALESCE(ba.amount_paise, 0)
                  ELSE COALESCE(ba.amount_paise, 0)
                END
              ELSE 0
            END
          ), 0)::bigint AS remaining_paise
        FROM bill_references br
        LEFT JOIN bill_allocation ba ON ba.bill_ref_id = br.id AND ba.company_id = br.company_id
        LEFT JOIN voucher av ON av.id = ba.voucher_id
        WHERE br.company_id = ${companyId}::uuid
          AND br.id = ${row.bill_ref_id}::uuid
          AND br.status <> 'cancelled'
        GROUP BY br.id, br.original_amount_paise, br.natural_side
      )
      UPDATE bill_references br
      SET status = CASE WHEN ts.remaining_paise <= 0 THEN 'closed' ELSE 'open' END,
          updated_at = NOW()
      FROM target_settled ts
      WHERE br.id = ts.id
        AND br.status IS DISTINCT FROM CASE WHEN ts.remaining_paise <= 0 THEN 'closed' ELSE 'open' END
    `);
  }

  // 4. Procurement 3-way match: rollback GRN & PO billed_qty and mark match reversed (never delete)
  const reversedMatches = (await tx.execute(sql`
    UPDATE purchase_bill_match
    SET is_reversed = true,
        reversed_at = COALESCE(reversed_at, NOW()),
        reversed_by = COALESCE(reversed_by, ${userId}),
        reversal_voucher_id = COALESCE(reversal_voucher_id, ${reversalVoucher.id}::uuid)
    WHERE company_id = ${companyId}::uuid
      AND purchase_voucher_id = ${voucherId}::uuid
      AND COALESCE(is_reversed, false) = false
    RETURNING
      grn_id::text AS grn_id,
      grn_line_id::text AS grn_line_id,
      purchase_order_id::text AS purchase_order_id,
      purchase_order_line_id::text AS purchase_order_line_id,
      billed_qty::text AS billed_qty
  `)) as Array<{
    grn_id: string | null;
    grn_line_id: string | null;
    purchase_order_id: string | null;
    purchase_order_line_id: string | null;
    billed_qty: string;
  }>;

  if (reversedMatches.length > 0) {
    const touchedGrnIds = new Set<string>();
    const touchedPoIds = new Set<string>();
    for (const m of reversedMatches) {
      if (m.grn_line_id) {
        await tx.execute(sql`
          UPDATE grn_line
          SET billed_qty = GREATEST(0, billed_qty - ${m.billed_qty}::numeric(18, 4))
          WHERE company_id = ${companyId}::uuid
            AND id = ${m.grn_line_id}::uuid
        `);
      }
      if (m.grn_id) touchedGrnIds.add(m.grn_id);
      if (m.purchase_order_line_id) {
        await tx.execute(sql`
          UPDATE purchase_order_line
          SET billed_qty = GREATEST(0, billed_qty - ${m.billed_qty}::numeric(18, 4))
          WHERE company_id = ${companyId}::uuid
            AND id = ${m.purchase_order_line_id}::uuid
        `);
      }
      if (m.purchase_order_id) touchedPoIds.add(m.purchase_order_id);
    }

    for (const grnId of touchedGrnIds) {
      await tx.execute(sql`
        UPDATE goods_receipt_note g
        SET status = CASE
              WHEN NOT EXISTS (SELECT 1 FROM grn_line gl WHERE gl.grn_id = g.id AND gl.billed_qty > 0)
                THEN 'posted'
              WHEN NOT EXISTS (SELECT 1 FROM grn_line gl WHERE gl.grn_id = g.id AND gl.billed_qty < gl.accepted_qty)
                THEN 'fully_billed'
              ELSE 'partially_billed'
            END,
            updated_at = NOW()
        WHERE g.company_id = ${companyId}::uuid
          AND g.id = ${grnId}::uuid
          AND g.status <> 'cancelled'
      `);
    }

    for (const poId of touchedPoIds) {
      await tx.execute(sql`
        UPDATE purchase_order po
        SET status = CASE
              WHEN NOT EXISTS (SELECT 1 FROM purchase_order_line pol WHERE pol.purchase_order_id = po.id AND pol.received_qty > 0)
                THEN 'approved'
              WHEN NOT EXISTS (SELECT 1 FROM purchase_order_line pol WHERE pol.purchase_order_id = po.id AND pol.received_qty < pol.ordered_qty)
                THEN 'fully_received'
              ELSE 'partially_received'
            END,
            updated_at = NOW()
        WHERE po.company_id = ${companyId}::uuid
          AND po.id = ${poId}::uuid
          AND po.status NOT IN ('cancelled', 'closed')
      `);
    }
  }

  // 5. Bank reconciliation: release matched statement lines & mark bank_match reversed
  await tx.execute(sql`
    WITH released_rows AS (
      UPDATE bank_statement_row
      SET status = 'unmatched', voucher_id = NULL
      WHERE company_id = ${companyId}::uuid
        AND voucher_id = ${voucherId}::uuid
        AND status = 'matched'
      RETURNING id
    )
    UPDATE bank_match
    SET state = 'reversed'
    WHERE company_id = ${companyId}::uuid
      AND (
        (voucher_id = ${voucherId}::uuid AND state IN ('confirmed', 'suggested'))
        OR (state = 'confirmed' AND row_id IN (SELECT id FROM released_rows))
      )
  `);

  // 6. GST documents: non-destructive cancellation per DEC-05 (NEVER DELETE)
  await tx.execute(sql`
    UPDATE gst_document
    SET status = 'cancelled',
        cancelled_at = COALESCE(cancelled_at, NOW()),
        cancelled_by = COALESCE(cancelled_by, ${userId})
    WHERE company_id = ${companyId}::uuid
      AND voucher_id = ${voucherId}::uuid
      AND status <> 'cancelled'
  `);
}

/**
 * Amends a posted voucher by atomically reversing the old one and posting the amended one.
 */
export async function amendVoucher(
  tx: any,
  companyId: string,
  userId: string,
  voucherId: string,
  input: CreateVoucherInput,
) {
  const [original] = await tx
    .select()
    .from(schema.voucher)
    .where(
      and(
        eq(schema.voucher.id, voucherId),
        eq(schema.voucher.companyId, companyId),
      ),
    )
    .for("update");

  if (!original) throw new Error("Voucher not found");

  if (original.status === "draft") {
    // If it's a draft, just update in place
    return updateDraftVoucher(tx, voucherId, input);
  }

  if (original.status !== "posted") {
    throw new Error(`Cannot amend a voucher in status '${original.status}'`);
  }

  await lockVoucherAccounts(tx, companyId, voucherId);

  // 1. Reverse the original directly into status 'amended'
  await reverseVoucher(
    tx,
    companyId,
    userId,
    voucherId,
    `Reversal for amendment of ${original.voucherNumber}`,
    { targetStatus: "amended" },
  );

  // 2. Create and post the new amended voucher with referenceId linking to original
  const draftInput: CreateVoucherInput = {
    ...input,
    companyId,
    userId,
  };
  const { voucher: newDraft } = await createDraftVoucher(tx, draftInput);

  await tx
    .update(schema.voucher)
    .set({ referenceId: original.id })
    .where(eq(schema.voucher.id, newDraft.id));

  const postedAmended = await postVoucher(tx, companyId, userId, newDraft.id);

  // Audit log
  await recordAuditLogInTx(tx, {
    companyId,
    userId,
    action: "AMEND_VOUCHER",
    entityType: "voucher",
    entityId: original.id,
    changes: {
      originalVoucherId: original.id,
      amendedVoucherId: postedAmended.id,
    },
  });

  return postedAmended;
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
        billAllocations: [],
        costCentreAllocations: [],
      });
    } else {
      lines.push({
        accountId: p.accountId,
        debit: formatMoney(amt),
        credit: "0.00",
        narration: p.narration,
        billAllocations: [],
        costCentreAllocations: [],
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

export interface BooksProjectionDrift {
  accountId: string;
  accountName: string;
  projectedDebit: string;
  actualDebit: string;
  projectedCredit: string;
  actualCredit: string;
}

export interface ProvisionalStockLineInfo {
  movementId: string;
  voucherId: string | null;
  stockItemId: string;
  itemName: string;
  occurredOn: string;
  quantity: string;
  rate: string;
  value: string;
  source: string | null;
}

export interface BooksHealthReport {
  companyId: string;
  healthy: boolean;
  checkedAt: string;
  postedVoucherCount: number;
  totalDebit: string;
  totalCredit: string;
  openingImbalance: string;
  unbalancedVoucherIds: string[];
  projectionDrifts: BooksProjectionDrift[];
  duplicateNumbers: Array<{
    voucherType: string;
    voucherNumber: string;
    count: number;
  }>;
  provisionalStockLines: ProvisionalStockLineInfo[];
}

/**
 * WS-A: Verifies full double-entry books integrity inside a tenant transaction:
 * 1) Every posted non-cancelled voucher balances (SUM(debit) == SUM(credit)).
 * 2) Materialized `account_balance` equals exact sum of posted non-optional/non-PDC lines.
 * 3) Opening balances across accounts net to zero (or flags exact suspense drift).
 * 4) No duplicate active posted voucher numbers exist.
 */
export async function verifyBooksHealth(
  tx: any,
  companyId: string,
): Promise<BooksHealthReport> {
  const [summaryRow] = await tx.execute(sql`
    SELECT
      COUNT(DISTINCT v.id)::int AS posted_count,
      COALESCE(SUM(vl.debit), 0)::text AS total_debit,
      COALESCE(SUM(vl.credit), 0)::text AS total_credit
    FROM voucher v
    LEFT JOIN voucher_line vl ON vl.voucher_id = v.id
    WHERE v.company_id = ${companyId}::uuid
      AND v.status IN ('posted', 'reversed', 'amended')
      AND v.is_cancelled = false
  `);

  const unbalancedRows = (await tx.execute(sql`
    SELECT v.id::text AS id
    FROM voucher v
    LEFT JOIN voucher_line vl ON vl.voucher_id = v.id
    WHERE v.company_id = ${companyId}::uuid
      AND v.status IN ('posted', 'reversed', 'amended')
      AND v.is_cancelled = false
    GROUP BY v.id
    HAVING ABS(COALESCE(SUM(vl.debit), 0) - COALESCE(SUM(vl.credit), 0)) > 0
  `)) as Array<{ id: string }>;

  const driftRows = (await tx.execute(sql`
    WITH actual AS (
      SELECT
        vl.account_id,
        COALESCE(SUM(vl.debit), 0) AS debit_total,
        COALESCE(SUM(vl.credit), 0) AS credit_total
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id
      WHERE v.company_id = ${companyId}::uuid
        AND v.status IN ('posted', 'reversed', 'amended')
        AND v.is_cancelled = false
        AND v.is_optional = false
        AND v.is_post_dated = false
        AND v.voucher_type <> 'memorandum'
      GROUP BY vl.account_id
    )
    SELECT
      COALESCE(ab.account_id, actual.account_id)::text AS account_id,
      COALESCE(a.name, 'Unknown') AS account_name,
      COALESCE(ab.debit_total, 0)::text AS projected_debit,
      COALESCE(actual.debit_total, 0)::text AS actual_debit,
      COALESCE(ab.credit_total, 0)::text AS projected_credit,
      COALESCE(actual.credit_total, 0)::text AS actual_credit
    FROM account_balance ab
    FULL OUTER JOIN actual
      ON actual.account_id = ab.account_id
    LEFT JOIN account a
      ON a.id = COALESCE(ab.account_id, actual.account_id)
    WHERE COALESCE(ab.company_id, ${companyId}::uuid) = ${companyId}::uuid
      AND (
        ABS(COALESCE(ab.debit_total, 0) - COALESCE(actual.debit_total, 0)) > 0
        OR ABS(COALESCE(ab.credit_total, 0) - COALESCE(actual.credit_total, 0)) > 0
      )
  `)) as Array<{
    account_id: string;
    account_name: string;
    projected_debit: string;
    actual_debit: string;
    projected_credit: string;
    actual_credit: string;
  }>;

  const [openingRow] = (await tx.execute(sql`
    SELECT COALESCE(
      SUM(CASE WHEN opening_balance_type = 'Cr' THEN -opening_balance ELSE opening_balance END),
      0
    )::text AS net_opening
    FROM account
    WHERE company_id = ${companyId}::uuid
  `)) as Array<{ net_opening: string }>;

  const dupRows = (await tx.execute(sql`
    SELECT voucher_type, voucher_number, COUNT(*)::int AS cnt
    FROM voucher
    WHERE company_id = ${companyId}::uuid
      AND status = 'posted'
      AND is_cancelled = false
    GROUP BY voucher_type, voucher_number
    HAVING COUNT(*) > 1
  `)) as Array<{ voucher_type: string; voucher_number: string; cnt: number }>;

  const totalDebit = formatMoney(D(summaryRow?.total_debit ?? "0"));
  const totalCredit = formatMoney(D(summaryRow?.total_credit ?? "0"));
  const openingImbalance = formatMoney(D(openingRow?.net_opening ?? "0"));
  const unbalancedVoucherIds = unbalancedRows.map((r) => r.id);
  const projectionDrifts: BooksProjectionDrift[] = driftRows.map((r) => ({
    accountId: r.account_id,
    accountName: r.account_name,
    projectedDebit: formatMoney(D(r.projected_debit)),
    actualDebit: formatMoney(D(r.actual_debit)),
    projectedCredit: formatMoney(D(r.projected_credit)),
    actualCredit: formatMoney(D(r.actual_credit)),
  }));
  const duplicateNumbers = dupRows.map((r) => ({
    voucherType: r.voucher_type,
    voucherNumber: r.voucher_number,
    count: parseInt(String(r.cnt), 10) || 0,
  }));

  const provisionalStockLines: ProvisionalStockLineInfo[] = [];
  try {
    const provRows = (await tx.execute(sql`
      SELECT
        sm.id::text AS movement_id,
        sm.voucher_id::text AS voucher_id,
        sm.stock_item_id::text AS stock_item_id,
        COALESCE(si.name, 'Unknown item') AS item_name,
        sm.occurred_on::text AS occurred_on,
        sm.quantity::text AS quantity,
        sm.rate::text AS rate,
        sm.value::text AS value,
        sm.provisional_cost_source AS source
      FROM stock_movement sm
      LEFT JOIN stock_item si
        ON si.id = sm.stock_item_id AND si.company_id = sm.company_id
      WHERE sm.company_id = ${companyId}::uuid
        AND sm.is_provisional_cost = true
      ORDER BY sm.occurred_on DESC, sm.created_at DESC
      LIMIT 100
    `)) as Array<{
      movement_id: string;
      voucher_id: string | null;
      stock_item_id: string;
      item_name: string;
      occurred_on: string;
      quantity: string;
      rate: string;
      value: string;
      source: string | null;
    }>;
    for (const r of provRows) {
      provisionalStockLines.push({
        movementId: r.movement_id,
        voucherId: r.voucher_id,
        stockItemId: r.stock_item_id,
        itemName: r.item_name,
        occurredOn: r.occurred_on,
        quantity: r.quantity,
        rate: r.rate,
        value: r.value,
        source: r.source,
      });
    }
  } catch {
    // provisional_cost_source migration may not exist on legacy test snapshots
  }

  const healthy =
    unbalancedVoucherIds.length === 0 &&
    projectionDrifts.length === 0 &&
    D(totalDebit).equals(totalCredit) &&
    D(openingImbalance).isZero() &&
    duplicateNumbers.length === 0;

  return {
    companyId,
    healthy,
    checkedAt: new Date().toISOString(),
    postedVoucherCount:
      parseInt(String(summaryRow?.posted_count ?? 0), 10) || 0,
    totalDebit,
    totalCredit,
    openingImbalance,
    unbalancedVoucherIds,
    projectionDrifts,
    duplicateNumbers,
    provisionalStockLines,
  };
}

/**
 * WS-A: Recomputes `account_balance` from finalized posted voucher lines and logs the repair.
 */
export async function reconcileAccountBalances(
  tx: any,
  companyId: string,
  userId: string,
): Promise<{ updatedAccounts: number }> {
  await tx.execute(sql`
    DELETE FROM account_balance WHERE company_id = ${companyId}::uuid
  `);
  const inserted = (await tx.execute(sql`
    INSERT INTO account_balance (
      company_id, account_id, debit_total, credit_total, net_balance, net_balance_type, updated_at
    )
    SELECT
      ${companyId}::uuid,
      vl.account_id,
      COALESCE(SUM(vl.debit), 0)::numeric(18,2),
      COALESCE(SUM(vl.credit), 0)::numeric(18,2),
      ABS(COALESCE(SUM(vl.debit), 0) - COALESCE(SUM(vl.credit), 0))::numeric(18,2),
      CASE WHEN COALESCE(SUM(vl.debit), 0) >= COALESCE(SUM(vl.credit), 0) THEN 'Dr' ELSE 'Cr' END,
      NOW()
    FROM voucher_line vl
    JOIN voucher v ON v.id = vl.voucher_id
    WHERE v.company_id = ${companyId}::uuid
      AND v.status IN ('posted', 'reversed', 'amended')
      AND v.is_cancelled = false
      AND v.is_optional = false
      AND v.is_post_dated = false
      AND v.voucher_type <> 'memorandum'
    GROUP BY vl.account_id
    RETURNING account_id::text AS account_id
  `)) as Array<{ account_id: string }>;

  await recordAuditLogInTx(tx, {
    companyId,
    userId,
    action: "RECONCILE_BALANCES",
    entityType: "account_balance",
    entityId: companyId,
    changes: { updatedAccounts: inserted.length },
  });

  return { updatedAccounts: inserted.length };
}

/**
 * WS-A: Year-end closing wizard backend.
 * Computes net Income vs Expense over [fiscalYear.startDate, fiscalYear.endDate],
 * posts a balanced closing journal voucher into Retained Earnings / Reserves & Surplus,
 * closes the fiscal year, and ensures the next FY exists.
 */
export async function closeFiscalYearWithClosingEntry(
  tx: any,
  params: {
    companyId: string;
    userId: string;
    fiscalYearId: string;
  },
): Promise<{
  closedYear: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    isClosed: boolean;
  };
  closingVoucherId: string | null;
  closingVoucherNumber: string | null;
  netProfitOrLoss: string;
  nextYearId: string | null;
}> {
  const { companyId, userId, fiscalYearId } = params;
  const [fy] = await tx
    .select()
    .from(schema.fiscalYear)
    .where(
      and(
        eq(schema.fiscalYear.id, fiscalYearId),
        eq(schema.fiscalYear.companyId, companyId),
      ),
    )
    .for("update");

  if (!fy) throw new Error("Financial year not found.");
  if (fy.isClosed) throw new Error(`${fy.name} is already closed.`);

  // Compute P&L account movements inside this FY window
  const plRows = (await tx.execute(sql`
    SELECT
      a.id::text AS account_id,
      a.name AS account_name,
      ag.nature,
      (COALESCE(SUM(vl.credit), 0) - COALESCE(SUM(vl.debit), 0))::text AS credit_net
    FROM voucher_line vl
    JOIN voucher v ON v.id = vl.voucher_id
    JOIN account a ON a.id = vl.account_id
    JOIN account_group ag ON ag.id = a.account_group_id
    WHERE v.company_id = ${companyId}::uuid
      AND v.status IN ('posted', 'reversed', 'amended')
      AND v.is_cancelled = false
      AND v.is_optional = false
      AND v.is_post_dated = false
      AND v.voucher_type <> 'memorandum'
      AND v.date >= ${fy.startDate}::date
      AND v.date <= ${fy.endDate}::date
      AND ag.nature IN ('income', 'expense')
    GROUP BY a.id, a.name, ag.nature
    HAVING ABS(COALESCE(SUM(vl.credit), 0) - COALESCE(SUM(vl.debit), 0)) > 0
    ORDER BY a.name
  `)) as Array<{
    account_id: string;
    account_name: string;
    nature: string;
    credit_net: string;
  }>;

  let closingVoucherId: string | null = null;
  let closingVoucherNumber: string | null = null;
  let netProfit = new Decimal(0);

  if (plRows.length > 0) {
    // Locate Retained Earnings / Reserves & Surplus / Capital Account
    const eqAccounts = (await tx.execute(sql`
      SELECT a.id::text AS id, a.name
      FROM account a
      JOIN account_group ag ON ag.id = a.account_group_id
      WHERE a.company_id = ${companyId}::uuid
        AND (
          ag.reserved_key IN ('reserves_surplus', 'capital_account')
          OR ag.nature = 'equity'
        )
      ORDER BY
        CASE
          WHEN a.name ILIKE '%retained%' OR a.name ILIKE '%reserves%' THEN 0
          WHEN ag.reserved_key = 'reserves_surplus' THEN 1
          ELSE 2
        END,
        a.name
      LIMIT 1
    `)) as Array<{ id: string; name: string }>;

    let equityAccountId = eqAccounts[0]?.id;
    if (!equityAccountId) {
      // Fallback: find any equity/capital group and create Reserves & Surplus
      const eqGroups = (await tx.execute(sql`
        SELECT id::text AS id FROM account_group
        WHERE company_id = ${companyId}::uuid AND nature = 'equity'
        LIMIT 1
      `)) as Array<{ id: string }>;
      if (!eqGroups[0]?.id) {
        throw new Error(
          "No Equity / Capital group found to transfer year-end Profit & Loss.",
        );
      }
      const created = await tx
        .insert(schema.account)
        .values({
          companyId,
          accountGroupId: eqGroups[0].id,
          name: "Reserves & Surplus",
          isSystem: true,
        })
        .returning({ id: schema.account.id });
      equityAccountId = created[0]!.id;
    }

    if (!equityAccountId) {
      throw new Error("Unable to resolve an Equity / Capital ledger.");
    }

    const closingLines: VoucherLineInput[] = [];
    for (const row of plRows) {
      const creditNet = new Decimal(row.credit_net);
      netProfit = netProfit.plus(creditNet);
      if (creditNet.gt(0)) {
        // Account has net Cr (Income) -> Debit to close it
        closingLines.push({
          accountId: row.account_id,
          debit: formatMoney(creditNet),
          credit: "0.00",
          narration: `Year-end closing transfer (${fy.name})`,
          ledgerName: row.account_name,
        });
      } else {
        // Account has net Dr (Expense) -> Credit to close it
        closingLines.push({
          accountId: row.account_id,
          debit: "0.00",
          credit: formatMoney(creditNet.abs()),
          narration: `Year-end closing transfer (${fy.name})`,
          ledgerName: row.account_name,
        });
      }
    }

    if (!netProfit.isZero()) {
      closingLines.push({
        accountId: equityAccountId,
        debit: netProfit.lt(0) ? formatMoney(netProfit.abs()) : "0.00",
        credit: netProfit.gt(0) ? formatMoney(netProfit) : "0.00",
        narration: `Net ${netProfit.gt(0) ? "Profit" : "Loss"} transferred for ${fy.name}`,
      });
    }

    if (closingLines.length >= 2) {
      const todayIst = currentIstIsoDate();
      const closingDate = fy.endDate <= todayIst ? fy.endDate : todayIst;
      const postedClosing = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "journal",
        date: closingDate,
        narration: `Year-end closing entry for ${fy.name}`,
        lines: closingLines,
      });
      closingVoucherId = postedClosing.id;
      closingVoucherNumber = postedClosing.voucherNumber;
    }
  }

  const [closedYear] = await tx
    .update(schema.fiscalYear)
    .set({ isClosed: true, updatedAt: getActiveClockNow() })
    .where(
      and(
        eq(schema.fiscalYear.id, fiscalYearId),
        eq(schema.fiscalYear.companyId, companyId),
      ),
    )
    .returning({
      id: schema.fiscalYear.id,
      name: schema.fiscalYear.name,
      startDate: schema.fiscalYear.startDate,
      endDate: schema.fiscalYear.endDate,
      isClosed: schema.fiscalYear.isClosed,
    });

  // Compute next FY range cleanly
  const nextStartDt = new Date(`${fy.endDate}T00:00:00Z`);
  nextStartDt.setUTCDate(nextStartDt.getUTCDate() + 1);
  const nextEndDt = new Date(nextStartDt);
  nextEndDt.setUTCFullYear(nextEndDt.getUTCFullYear() + 1);
  nextEndDt.setUTCDate(nextEndDt.getUTCDate() - 1);
  const nextStart = nextStartDt.toISOString().slice(0, 10);
  const nextEnd = nextEndDt.toISOString().slice(0, 10);
  const nextName = `FY ${nextStart.slice(0, 4)}-${nextEnd.slice(2, 4)}`;

  const existingNext = await tx
    .select({ id: schema.fiscalYear.id })
    .from(schema.fiscalYear)
    .where(
      and(
        eq(schema.fiscalYear.companyId, companyId),
        lte(schema.fiscalYear.startDate, nextEnd),
        gte(schema.fiscalYear.endDate, nextStart),
      ),
    )
    .limit(1);

  let nextYearId: string | null = existingNext[0]?.id ?? null;
  if (!nextYearId) {
    const [createdNext] = await tx
      .insert(schema.fiscalYear)
      .values({
        companyId,
        name: nextName,
        startDate: nextStart,
        endDate: nextEnd,
        isClosed: false,
      })
      .returning({ id: schema.fiscalYear.id });
    nextYearId = createdNext?.id ?? null;
  }

  await recordAuditLogInTx(tx, {
    companyId,
    userId,
    action: "CLOSE_FISCAL_YEAR",
    entityType: "fiscal_year",
    entityId: fiscalYearId,
    changes: {
      fiscalYear: fy.name,
      closingVoucherId,
      closingVoucherNumber,
      netProfitOrLoss: formatMoney(netProfit),
      nextYearId,
    },
  });

  return {
    closedYear: closedYear!,
    closingVoucherId,
    closingVoucherNumber,
    netProfitOrLoss: formatMoney(netProfit),
    nextYearId,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// Tally migration engine (staging, commit, reconciliation).
export * from "./migration/types";
export * from "./migration/xml";
export * from "./migration/tally";
export * from "./migration/tally-json";
export * from "./migration/busy";
export * from "./migration/commit";
export * from "./document-type-compiler";
