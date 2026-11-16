import { and, desc, eq, gte, isNull, lte, ne, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { z } from "zod";
import { schema } from "@indisoftpro/db";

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

export const billAllocationSchema = z.object({
  id: z.string().uuid().optional(),
  billType: z.enum(["new_ref", "against_ref", "advance", "on_account"]),
  billName: z.string().min(1, "Bill name is required"),
  amount: z.string().refine((val) => !isNaN(Number(val)) && Number(val) > 0, {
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
  costCentreId: z.string().uuid().optional().nullable(),
  costCentreName: z.string().min(1, "Cost centre name is required"),
  amount: z.string().refine((val) => !isNaN(Number(val)) && Number(val) > 0, {
    message: "Cost centre amount must be a positive number string",
  }),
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
  quantity: z.string().refine((val) => !isNaN(Number(val)) && Number(val) > 0, {
    message: "Quantity must be a positive number string",
  }),
  billedQuantity: z.string().optional().nullable(),
  unitSymbol: z.string().optional().nullable(),
  rate: z.string().refine((val) => !isNaN(Number(val)) && Number(val) >= 0, {
    message: "Rate must be a non-negative number string",
  }),
  amount: z.string().refine((val) => !isNaN(Number(val)) && Number(val) >= 0, {
    message: "Amount must be a non-negative number string",
  }),
  discount: z.string().optional().default("0.00"),
  hsnSac: z.string().optional().nullable(),
  gstRate: z.string().optional().nullable(),
  isDeemedPositive: z.boolean().optional(),
  narration: z.string().optional().nullable(),
});

export type VoucherStockLineInput = z.input<typeof voucherStockLineSchema>;

export const voucherLineSchema = z.object({
  id: z.string().uuid().optional(),
  accountId: z.string().uuid(),
  debit: z.string().refine((val) => !isNaN(Number(val)) && Number(val) >= 0, {
    message: "Debit must be a valid non-negative number string",
  }),
  credit: z.string().refine((val) => !isNaN(Number(val)) && Number(val) >= 0, {
    message: "Credit must be a valid non-negative number string",
  }),
  narration: z.string().optional().nullable(),
  ledgerName: z.string().optional().nullable(),
  isParty: z.boolean().optional(),
  costCentreName: z.string().optional().nullable(),
  billAllocations: z.array(billAllocationSchema).optional().default([]),
  costCentreAllocations: z
    .array(costCentreAllocationSchema)
    .optional()
    .default([]),
});

export type VoucherLineInput = z.input<typeof voucherLineSchema>;

export const createVoucherSchema = z.object({
  companyId: z.string().uuid(),
  userId: z.string(),
  voucherType: z.enum(VOUCHER_TYPES),
  voucherNumber: z.string().optional(),
  customVoucherNumber: z.boolean().optional().default(false),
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

function voucherDocumentTotal(
  lines: Array<{ debit: string; credit: string; isParty?: boolean | null }>,
  fallbackTotal: string,
): string {
  const partyLines = lines.filter((l) => l.isParty === true);
  if (partyLines.length === 0) return fallbackTotal;
  let dr = new Decimal(0);
  let cr = new Decimal(0);
  for (const l of partyLines) {
    dr = dr.plus(new Decimal(l.debit || "0"));
    cr = cr.plus(new Decimal(l.credit || "0"));
  }
  const partyAmt = Decimal.max(dr, cr);
  return partyAmt.gt(0) ? partyAmt.toFixed(2) : fallbackTotal;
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
    totalDebit: totalDebit.toFixed(2),
    totalCredit: totalCredit.toFixed(2),
    difference: difference.toFixed(2),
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

    const projectedBalance = projectedSigned.abs().toFixed(2);
    let projectedBalanceType: "Dr" | "Cr" = "Dr";
    if (projectedSigned.isNegative()) {
      projectedBalanceType = "Cr";
    }

    ledgerEffects.push({
      accountId: line.accountId,
      ledgerName: acc ? acc.name : line.ledgerName || line.accountId,
      currentBalance: currentBal.toFixed(2),
      currentBalanceType: currentBalType,
      debitDelta: debitDelta.toFixed(2),
      creditDelta: creditDelta.toFixed(2),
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
          eq(schema.voucher.status, "posted"),
          eq(schema.voucher.isCancelled, false),
        ),
      );
    const taken = new Set(
      existingPosted.map((r: { voucherNumber: string }) =>
        String(r.voucherNumber).toUpperCase(),
      ),
    );
    while (taken.has(`${prefix}${String(nextVal).padStart(padding, "0")}${suffix || ""}`.toUpperCase())) {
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
        postedInFy.map((v: { voucherNumber: string }) => String(v.voucherNumber)),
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
    postedAll.map((r: { voucherNumber: string }) => String(r.voucherNumber).toUpperCase()),
  );
  while (taken.has(`${prefix}${String(nextVal).padStart(padding, "0")}${suffix || ""}`.toUpperCase())) {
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
    const value = Number(digits);
    if (!Number.isSafeInteger(value)) {
      throw new Error(
        `Voucher number ${voucherNumber} exceeds the supported sequence range`,
      );
    }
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

async function lockVoucherAccounts(
  tx: any,
  companyId: string,
  voucherId: string,
) {
  for (;;) {
    const lines = await tx
      .select()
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
      .select()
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

  const [newVoucher] = await tx
    .insert(schema.voucher)
    .values({
      companyId: parsed.companyId,
      voucherType: parsed.voucherType,
      voucherNumber: parsed.voucherNumber || "DRAFT",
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
      totalAmount: voucherDocumentTotal(parsed.lines, preview.totalDebit),
      status: "draft",
      createdBy: parsed.userId,
    })
    .returning();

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
      })
      .returning();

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

    // Cost centre allocations
    if (line.costCentreAllocations && line.costCentreAllocations.length > 0) {
      for (const cc of line.costCentreAllocations) {
        await tx.insert(schema.costCentreAllocation).values({
          companyId: parsed.companyId,
          voucherId: newVoucher.id,
          voucherLineId: insertedLine.id,
          costCentreId: cc.costCentreId,
          costCentreName: cc.costCentreName,
          amount: cc.amount,
        });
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
        .returning();
      insertedStockLines.push(insertedStock);
    }
  }

  // Audit log
  await tx.insert(schema.auditLog).values({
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

  // Update voucher header
  const [updatedVoucher] = await tx
    .update(schema.voucher)
    .set({
      voucherType: parsed.voucherType,
      voucherNumber:
        parsed.customVoucherNumber && parsed.voucherNumber?.trim()
          ? parsed.voucherNumber.trim().toUpperCase()
          : "DRAFT",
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
      totalAmount: voucherDocumentTotal(parsed.lines, preview.totalDebit),
      updatedAt: new Date(),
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
      })
      .returning();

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
      for (const cc of line.costCentreAllocations) {
        await tx.insert(schema.costCentreAllocation).values({
          companyId: parsed.companyId,
          voucherId: voucherId,
          voucherLineId: insertedLine.id,
          costCentreId: cc.costCentreId,
          costCentreName: cc.costCentreName,
          amount: cc.amount,
        });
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
        .returning();
      insertedStockLines.push(insertedStock);
    }
  }

  // Audit log
  await tx.insert(schema.auditLog).values({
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
export function currentIstIsoDate(now = new Date()): string {
  const istMs = now.getTime() + 330 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

/**
 * Posts a draft voucher or creates and posts atomically.
 * Updates account balances using exact Decimal calculations.
 */
export async function postVoucher(
  tx: any,
  companyId: string,
  userId: string,
  voucherId: string,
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
  if (v.status !== "draft")
    throw new Error(`Voucher is already ${v.status} and cannot be posted`);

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

  if (
    v.voucherType !== "memorandum" &&
    v.voucherType !== "stock_journal" &&
    !totalDebit.equals(totalCredit)
  ) {
    throw new Error(
      `Voucher lines are unbalanced at post time: Dr ${totalDebit.toFixed(2)} != Cr ${totalCredit.toFixed(2)}`,
    );
  }

  // Allocate gapless voucher number or honor explicit non-colliding custom series number
  let voucherNumber: string;
  if (
    v.voucherNumber &&
    v.voucherNumber !== "DRAFT" &&
    !v.voucherNumber.startsWith("SLS/")
  ) {
    voucherNumber = v.voucherNumber.trim();
    const [collision] = await tx
      .select({ id: schema.voucher.id })
      .from(schema.voucher)
      .where(
        and(
          eq(schema.voucher.companyId, companyId),
          eq(schema.voucher.voucherType, v.voucherType),
          eq(schema.voucher.voucherNumber, voucherNumber),
          eq(schema.voucher.status, "posted"),
          eq(schema.voucher.isCancelled, false),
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
  const postedTotal = voucherDocumentTotal(lines, totalDebit.toFixed(2));
  const [updatedVoucher] = await tx
    .update(schema.voucher)
    .set({
      status: "posted",
      voucherNumber,
      totalAmount: postedTotal,
      updatedAt: new Date(),
    })
    .where(eq(schema.voucher.id, voucherId))
    .returning();

  // If not optional and not post-dated, update account balance projections
  if (!v.isOptional && !v.isPostDated && v.voucherType !== "memorandum") {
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
      const dStr = deltas.debit.toFixed(2);
      const cStr = deltas.credit.toFixed(2);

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
  await tx.insert(schema.auditLog).values({
    companyId,
    userId,
    action: "POST_VOUCHER",
    entityType: "voucher",
    entityId: voucherId,
    changes: {
      status: "posted",
      voucherNumber,
      totalAmount: totalDebit.toFixed(2),
    },
  });

  return updatedVoucher;
}

/**
 * Direct post helper: creates and posts a voucher atomically in one call.
 */
export async function createAndPostVoucher(tx: any, input: CreateVoucherInput) {
  const { voucher } = await createDraftVoucher(tx, input);
  return postVoucher(tx, input.companyId, input.userId, voucher.id);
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
  options?: { date?: string },
) {
  const [v] = await tx
    .select()
    .from(schema.voucher)
    .where(
      and(
        eq(schema.voucher.id, voucherId),
        eq(schema.voucher.companyId, companyId),
      ),
    );

  if (!v) throw new Error("Voucher not found");
  if (v.status !== "posted")
    throw new Error("Only posted vouchers can be reversed");

  // Default reversal date to original voucher date so original + reversal cancel
  // cleanly within the same period and financial-year numbering series.
  const revDate = options?.date ?? v.date;
  await assertNotPeriodLocked(tx, companyId, v.date);
  if (revDate !== v.date) {
    await assertNotPeriodLocked(tx, companyId, revDate);
  }

  const lines = await tx
    .select()
    .from(schema.voucherLine)
    .where(eq(schema.voucherLine.voucherId, voucherId));

  // Create reversal voucher with gapless journal sequence
  const voucherNumber = await getNextVoucherNumber(
    tx,
    companyId,
    "journal",
    revDate,
  );

  const [revVoucher] = await tx
    .insert(schema.voucher)
    .values({
      companyId,
      voucherType: "journal",
      voucherNumber,
      date: revDate,
      narration: narration || `Reversal of voucher ${v.voucherNumber}`,
      status: "posted",
      referenceId: v.id,
      createdBy: userId,
      totalAmount: v.totalAmount,
    })
    .returning();

  // Swap debits and credits for reversal lines
  const revLinesData = lines.map((line: any) => ({
    companyId,
    voucherId: revVoucher.id,
    accountId: line.accountId,
    debit: line.credit,
    credit: line.debit,
    narration: `Reversal line for voucher ${v.voucherNumber}`,
    ledgerName: line.ledgerName,
  }));

  const revLines = await tx
    .insert(schema.voucherLine)
    .values(revLinesData)
    .returning();

  // Update original voucher status to reversed
  await tx
    .update(schema.voucher)
    .set({ status: "reversed", updatedAt: new Date() })
    .where(eq(schema.voucher.id, voucherId));

  // Update account balance projections for reversal if original affected balances
  if (!v.isOptional && !v.isPostDated && v.voucherType !== "memorandum") {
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
      const dStr = deltas.debit.toFixed(2);
      const cStr = deltas.credit.toFixed(2);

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
  await tx.insert(schema.auditLog).values({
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
    );

  if (!original) throw new Error("Voucher not found");

  if (original.status === "draft") {
    // If it's a draft, just update in place
    return updateDraftVoucher(tx, voucherId, input);
  }

  if (original.status !== "posted") {
    throw new Error(`Cannot amend a voucher in status '${original.status}'`);
  }

  // 1. Reverse the original
  await reverseVoucher(
    tx,
    companyId,
    userId,
    voucherId,
    `Reversal for amendment of ${original.voucherNumber}`,
  );

  // 2. Mark original status as amended
  await tx
    .update(schema.voucher)
    .set({ status: "amended", updatedAt: new Date() })
    .where(eq(schema.voucher.id, voucherId));

  // 3. Create and post the new amended voucher with referenceId linking to original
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
  await tx.insert(schema.auditLog).values({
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
  let totalAmount = new Decimal(0);
  const lines: VoucherLineInput[] = [];

  for (const p of particulars) {
    const amt = new Decimal(p.amount);
    totalAmount = totalAmount.plus(amt);

    if (voucherType === "payment") {
      lines.push({
        accountId: p.accountId,
        debit: amt.toFixed(2),
        credit: "0.00",
        narration: p.narration,
        billAllocations: p.billAllocations ?? [],
        costCentreAllocations: p.costCentreAllocations ?? [],
      });
    } else if (voucherType === "receipt") {
      lines.push({
        accountId: p.accountId,
        debit: "0.00",
        credit: amt.toFixed(2),
        narration: p.narration,
        billAllocations: p.billAllocations ?? [],
        costCentreAllocations: p.costCentreAllocations ?? [],
      });
    } else if (voucherType === "contra") {
      lines.push({
        accountId: p.accountId,
        debit: "0.00",
        credit: amt.toFixed(2),
        narration: p.narration,
        billAllocations: [],
        costCentreAllocations: [],
      });
    } else {
      lines.push({
        accountId: p.accountId,
        debit: amt.toFixed(2),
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
      credit: totalAmount.toFixed(2),
      narration: "Header payment account",
      billAllocations: [],
      costCentreAllocations: [],
    });
  } else if (voucherType === "receipt") {
    lines.unshift({
      accountId: headerAccountId,
      debit: totalAmount.toFixed(2),
      credit: "0.00",
      narration: "Header receipt account",
      billAllocations: [],
      costCentreAllocations: [],
    });
  } else if (voucherType === "contra") {
    lines.unshift({
      accountId: headerAccountId,
      debit: totalAmount.toFixed(2),
      credit: "0.00",
      narration: "Header contra account",
      billAllocations: [],
      costCentreAllocations: [],
    });
  }

  return lines;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// Tally migration engine (staging, commit, reconciliation).
export * from "./migration/types";
export * from "./migration/xml";
export * from "./migration/tally";
export * from "./migration/busy";
export * from "./migration/commit";
