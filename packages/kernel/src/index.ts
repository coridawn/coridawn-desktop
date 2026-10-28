import { eq, and } from "drizzle-orm";
import Decimal from "decimal.js";
import { z } from "zod";
import { schema } from "@indisoftpro/db";

export const voucherLineSchema = z.object({
  accountId: z.string().uuid(),
  debit: z.string().refine((val) => !isNaN(Number(val)) && Number(val) >= 0, {
    message: "Debit must be a valid non-negative number string",
  }),
  credit: z.string().refine((val) => !isNaN(Number(val)) && Number(val) >= 0, {
    message: "Credit must be a valid non-negative number string",
  }),
  narration: z.string().optional(),
});

export const createVoucherSchema = z.object({
  companyId: z.string().uuid(),
  userId: z.string(),
  voucherType: z.enum([
    "sales",
    "purchase",
    "receipt",
    "payment",
    "journal",
    "contra",
    "credit_note",
    "debit_note",
  ]),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Date must be YYYY-MM-DD" }),
  narration: z.string().optional(),
  lines: z
    .array(voucherLineSchema)
    .min(2, { message: "Voucher must have at least 2 lines" }),
  voucherNumber: z.string().optional(),
});

export type CreateVoucherInput = z.infer<typeof createVoucherSchema>;

export interface VoucherPreviewResult {
  isBalanced: boolean;
  totalDebit: string;
  totalCredit: string;
  difference: string;
  linesCount: number;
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
  const isBalanced = totalDebit.equals(totalCredit);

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
 * Helper to get or generate next voucher number for a company & type.
 */
async function getNextVoucherNumber(
  tx: any,
  companyId: string,
  voucherType: string,
): Promise<string> {
  const seqs = await tx
    .select()
    .from(schema.numberingSequence)
    .where(
      and(
        eq(schema.numberingSequence.companyId, companyId),
        eq(schema.numberingSequence.voucherType, voucherType),
      ),
    );

  const seq = seqs[0];
  let nextVal = 1;
  let prefix = voucherType.toUpperCase().slice(0, 3) + "-";
  let padding = 5;

  if (seq) {
    nextVal = seq.currentValue + 1;
    prefix = seq.prefix;
    padding = seq.padding;
    await tx
      .update(schema.numberingSequence)
      .set({ currentValue: nextVal, updatedAt: new Date() })
      .where(eq(schema.numberingSequence.id, seq.id));
  } else {
    // Create sequence if not exists
    await tx.insert(schema.numberingSequence).values({
      companyId,
      voucherType,
      prefix,
      currentValue: nextVal,
      padding,
    });
  }

  const numStr = String(nextVal).padStart(padding, "0");
  return `${prefix}${numStr}`;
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

  // Check period lock
  const locks = await tx
    .select()
    .from(schema.periodLock)
    .where(eq(schema.periodLock.companyId, parsed.companyId));

  for (const lock of locks) {
    if (parsed.date <= lock.lockedUptoDate) {
      throw new Error(
        `Transaction date ${parsed.date} falls within locked period up to ${lock.lockedUptoDate}`,
      );
    }
  }

  const voucherNumber =
    parsed.voucherNumber ||
    (await getNextVoucherNumber(tx, parsed.companyId, parsed.voucherType));

  const [newVoucher] = await tx
    .insert(schema.voucher)
    .values({
      companyId: parsed.companyId,
      voucherType: parsed.voucherType,
      voucherNumber,
      date: parsed.date,
      narration: parsed.narration,
      status: "draft",
      createdBy: parsed.userId,
    })
    .returning();

  const lineValues = parsed.lines.map((line) => ({
    companyId: parsed.companyId,
    voucherId: newVoucher.id,
    accountId: line.accountId,
    debit: line.debit,
    credit: line.credit,
    narration: line.narration,
  }));

  const insertedLines = await tx
    .insert(schema.voucherLine)
    .values(lineValues)
    .returning();

  // Audit log
  await tx.insert(schema.auditLog).values({
    companyId: parsed.companyId,
    userId: parsed.userId,
    action: "CREATE_VOUCHER_DRAFT",
    entityType: "voucher",
    entityId: newVoucher.id,
    changes: { voucher: newVoucher, lines: insertedLines },
  });

  return { voucher: newVoucher, lines: insertedLines };
}

/**
 * Posts a draft voucher, updating account balance projections.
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
    );

  if (!v) {
    throw new Error("Voucher not found");
  }

  if (v.status !== "draft") {
    throw new Error(`Voucher is already ${v.status} and cannot be posted`);
  }

  const lines = await tx
    .select()
    .from(schema.voucherLine)
    .where(eq(schema.voucherLine.voucherId, voucherId));

  // Verify balance
  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);
  for (const line of lines) {
    totalDebit = totalDebit.plus(new Decimal(line.debit));
    totalCredit = totalCredit.plus(new Decimal(line.credit));
  }

  if (!totalDebit.equals(totalCredit)) {
    throw new Error("Voucher lines are unbalanced at post time");
  }

  // Update voucher status to posted
  const [updatedVoucher] = await tx
    .update(schema.voucher)
    .set({ status: "posted", updatedAt: new Date() })
    .where(eq(schema.voucher.id, voucherId))
    .returning();

  // Update account balance projections
  for (const line of lines) {
    const debitDelta = new Decimal(line.debit);
    const creditDelta = new Decimal(line.credit);

    const [existingBal] = await tx
      .select()
      .from(schema.accountBalance)
      .where(
        and(
          eq(schema.accountBalance.companyId, companyId),
          eq(schema.accountBalance.accountId, line.accountId),
        ),
      );

    if (existingBal) {
      const newDebitTotal = new Decimal(existingBal.debitTotal).plus(
        debitDelta,
      );
      const newCreditTotal = new Decimal(existingBal.creditTotal).plus(
        creditDelta,
      );
      let net = newDebitTotal.minus(newCreditTotal);
      let netType = "Dr";
      if (net.isNegative()) {
        netType = "Cr";
        net = net.abs();
      }

      await tx
        .update(schema.accountBalance)
        .set({
          debitTotal: newDebitTotal.toFixed(2),
          creditTotal: newCreditTotal.toFixed(2),
          netBalance: net.toFixed(2),
          netBalanceType: netType,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.accountBalance.companyId, companyId),
            eq(schema.accountBalance.accountId, line.accountId),
          ),
        );
    } else {
      let net = debitDelta.minus(creditDelta);
      let netType = "Dr";
      if (net.isNegative()) {
        netType = "Cr";
        net = net.abs();
      }

      await tx.insert(schema.accountBalance).values({
        companyId,
        accountId: line.accountId,
        debitTotal: debitDelta.toFixed(2),
        creditTotal: creditDelta.toFixed(2),
        netBalance: net.toFixed(2),
        netBalanceType: netType,
      });
    }
  }

  // Audit log
  await tx.insert(schema.auditLog).values({
    companyId,
    userId,
    action: "POST_VOUCHER",
    entityType: "voucher",
    entityId: voucherId,
    changes: { status: "posted" },
  });

  return updatedVoucher;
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

  const lines = await tx
    .select()
    .from(schema.voucherLine)
    .where(eq(schema.voucherLine.voucherId, voucherId));

  // Create reversal voucher
  const voucherNumber = await getNextVoucherNumber(tx, companyId, "journal");
  const today = new Date().toISOString().slice(0, 10);

  const [revVoucher] = await tx
    .insert(schema.voucher)
    .values({
      companyId,
      voucherType: "journal",
      voucherNumber,
      date: today,
      narration: narration || `Reversal of voucher ${v.voucherNumber}`,
      status: "posted",
      referenceId: v.id,
      createdBy: userId,
    })
    .returning();

  // Swap debits and credits for reversal lines
  const revLinesData = lines.map((line: any) => ({
    companyId,
    voucherId: revVoucher.id,
    accountId: line.accountId,
    debit: line.credit,
    credit: line.debit,
    narration: `Reversal line for ${line.id}`,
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

  // Update account balance projections for reversal
  for (const line of revLines) {
    const debitDelta = new Decimal(line.debit);
    const creditDelta = new Decimal(line.credit);

    const [existingBal] = await tx
      .select()
      .from(schema.accountBalance)
      .where(
        and(
          eq(schema.accountBalance.companyId, companyId),
          eq(schema.accountBalance.accountId, line.accountId),
        ),
      );

    if (existingBal) {
      const newDebitTotal = new Decimal(existingBal.debitTotal).plus(
        debitDelta,
      );
      const newCreditTotal = new Decimal(existingBal.creditTotal).plus(
        creditDelta,
      );
      let net = newDebitTotal.minus(newCreditTotal);
      let netType = "Dr";
      if (net.isNegative()) {
        netType = "Cr";
        net = net.abs();
      }

      await tx
        .update(schema.accountBalance)
        .set({
          debitTotal: newDebitTotal.toFixed(2),
          creditTotal: newCreditTotal.toFixed(2),
          netBalance: net.toFixed(2),
          netBalanceType: netType,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.accountBalance.companyId, companyId),
            eq(schema.accountBalance.accountId, line.accountId),
          ),
        );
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
/* eslint-enable @typescript-eslint/no-explicit-any */

// Tally migration engine (staging, commit, reconciliation).
export * from "./migration/types";
export * from "./migration/xml";
export * from "./migration/tally";
export * from "./migration/commit";
