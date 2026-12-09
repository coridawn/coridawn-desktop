import Decimal from "decimal.js";
import {
  ensureMoneyDecimalConfig,
  formatMoney,
} from "@coridawn/contracts/money";
import { sql } from "drizzle-orm";

ensureMoneyDecimalConfig();
import { createSql, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher, withAtomicIdempotencyInTx } from "@coridawn/kernel";
import { syncBillWiseForPostedVoucherInTx } from "../billwise/engine";

type DbTx = Parameters<Parameters<typeof withTenantTx>[3]>[0];
type Sql = ReturnType<typeof createSql>;

export type VoucherPaymentMode =
  | "cash"
  | "bank"
  | "upi"
  | "cheque"
  | "cashfree";

export interface RecordVoucherPaymentInput {
  companyId: string;
  userId: string;
  voucherId?: string | null;
  voucherNumber?: string | null;
  paymentLinkId?: string | null;
  amount: string;
  mode: VoucherPaymentMode;
  date?: string | null;
  reference?: string | null;
  notes?: string | null;
  webhookPayload?: string | null;
  idempotencyKey?: string | null;
}

export interface RecordVoucherPaymentResult {
  receiptVoucherId: string;
  receiptVoucherNumber: string;
  voucherType: "receipt" | "payment";
  paidAmount: string;
  linkStatus:
    | "active"
    | "partially_paid"
    | "paid"
    | "expired"
    | "cancelled"
    | null;
  totalPaidOnLink: string | null;
}

function normalizeIsoDate(raw: string | null | undefined, fallback: string): string {
  const trimmed = (raw ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) return trimmed.slice(0, 10);
  return fallback;
}

/**
 * Atomically records a manual or gateway (Cashfree) payment against a posted voucher
 * by posting a balanced Receipt/Payment voucher through `@coridawn/kernel`,
 * attaching an `against_ref` bill allocation, syncing `bill_references`, and updating
 * `voucher_payment_link.paid_amount` + status (`partially_paid` vs `paid`).
 */
export async function recordVoucherPaymentInTx(
  tx: DbTx,
  input: RecordVoucherPaymentInput,
): Promise<RecordVoucherPaymentResult> {
  return withAtomicIdempotencyInTx(
    tx,
    {
      companyId: input.companyId,
      operation: "voucher_payment",
      idempotencyKey: input.idempotencyKey,
    },
    async () => executeVoucherPaymentLockedInTx(tx, input),
  );
}

async function executeVoucherPaymentLockedInTx(
  tx: DbTx,
  input: RecordVoucherPaymentInput,
): Promise<RecordVoucherPaymentResult> {
  const paymentAmount = new Decimal(input.amount || "0");
  if (!paymentAmount.isFinite() || paymentAmount.lte(0)) {
    throw new Error("Payment amount must be greater than zero.");
  }
  let amtDec = paymentAmount;

  // 1. Resolve target posted, non-cancelled voucher
  const voucherRows = input.voucherId
    ? await tx.execute<{
        id: string;
        voucher_type: string;
        voucher_number: string;
        reference_no: string | null;
        date: string;
        total_amount: string;
      }>(sql`
        SELECT
          id::text AS id,
          voucher_type,
          voucher_number,
          reference_no,
          date::text AS date,
          total_amount::text AS total_amount
        FROM voucher
        WHERE company_id = ${input.companyId}::uuid
          AND id = ${input.voucherId}::uuid
          AND status = 'posted'
          AND is_cancelled = false
        LIMIT 1
      `)
    : input.voucherNumber
      ? await tx.execute<{
          id: string;
          voucher_type: string;
          voucher_number: string;
          reference_no: string | null;
          date: string;
          total_amount: string;
        }>(sql`
          SELECT
            id::text AS id,
            voucher_type,
            voucher_number,
            reference_no,
            date::text AS date,
            total_amount::text AS total_amount
          FROM voucher
          WHERE company_id = ${input.companyId}::uuid
            AND voucher_number = ${input.voucherNumber}
            AND status = 'posted'
            AND is_cancelled = false
          ORDER BY created_at DESC
          LIMIT 1
        `)
      : [];

  const targetVoucher = voucherRows[0];
  if (!targetVoucher) {
    throw new Error("Target posted voucher could not be found.");
  }

  // 2. Lock matching payment link (if one exists)
  const linkRows = input.paymentLinkId
    ? await tx.execute<{
        id: string;
        party_account_id: string | null;
        amount: string;
        paid_amount: string;
        status: string;
        receipt_voucher_id: string | null;
      }>(sql`
        SELECT
          id::text AS id,
          party_account_id::text AS party_account_id,
          amount::text AS amount,
          paid_amount::text AS paid_amount,
          status,
          receipt_voucher_id::text AS receipt_voucher_id
        FROM voucher_payment_link
        WHERE company_id = ${input.companyId}::uuid
          AND id = ${input.paymentLinkId}::uuid
        FOR UPDATE
      `)
    : await tx.execute<{
        id: string;
        party_account_id: string | null;
        amount: string;
        paid_amount: string;
        status: string;
        receipt_voucher_id: string | null;
      }>(sql`
        SELECT
          id::text AS id,
          party_account_id::text AS party_account_id,
          amount::text AS amount,
          paid_amount::text AS paid_amount,
          status,
          receipt_voucher_id::text AS receipt_voucher_id
        FROM voucher_payment_link
        WHERE company_id = ${input.companyId}::uuid
          AND (
            voucher_id = ${targetVoucher.id}::uuid
            OR voucher_number = ${targetVoucher.voucher_number}
          )
        ORDER BY updated_at DESC
        LIMIT 1
        FOR UPDATE
      `);
  const paymentLink = linkRows[0] ?? null;

  // Idempotent guard inside the FOR UPDATE lock: never post duplicate receipt when already paid
  if (paymentLink?.status === "paid") {
    let existingReceiptNumber = targetVoucher.voucher_number;
    if (paymentLink.receipt_voucher_id) {
      const rRows = await tx.execute<{ voucher_number: string }>(sql`
        SELECT voucher_number
        FROM voucher
        WHERE company_id = ${input.companyId}::uuid
          AND id = ${paymentLink.receipt_voucher_id}::uuid
        LIMIT 1
      `);
      if (rRows[0]?.voucher_number) {
        existingReceiptNumber = rRows[0].voucher_number;
      }
    }
    return {
      receiptVoucherId: paymentLink.receipt_voucher_id ?? targetVoucher.id,
      receiptVoucherNumber: existingReceiptNumber,
      voucherType:
        targetVoucher.voucher_type === "sales" ||
        targetVoucher.voucher_type === "debit_note"
          ? "receipt"
          : "payment",
      paidAmount: "0.00",
      linkStatus: "paid",
      totalPaidOnLink: paymentLink.paid_amount,
    };
  }
  if (
    paymentLink &&
    (paymentLink.status === "cancelled" || paymentLink.status === "expired")
  ) {
    throw new Error(
      `Payment link is ${paymentLink.status} and cannot accept payments.`,
    );
  }
  if (paymentLink) {
    const linkRemaining = Decimal.max(
      0,
      new Decimal(paymentLink.amount || "0").minus(
        new Decimal(paymentLink.paid_amount || "0"),
      ),
    );
    if (linkRemaining.lte(0)) {
      return {
        receiptVoucherId: paymentLink.receipt_voucher_id ?? targetVoucher.id,
        receiptVoucherNumber: targetVoucher.voucher_number,
        voucherType:
          targetVoucher.voucher_type === "sales" ||
          targetVoucher.voucher_type === "debit_note"
            ? "receipt"
            : "payment",
        paidAmount: "0.00",
        linkStatus: "paid",
        totalPaidOnLink: paymentLink.paid_amount,
      };
    }
    if (amtDec.gt(linkRemaining)) {
      amtDec = linkRemaining;
    }
  }
  const amtStr = formatMoney(amtDec);

  // 3. Resolve party ledger from voucher lines (fallback payment link)
  const partyRows = await tx.execute<{
    id: string;
    name: string;
    bill_wise_enabled: boolean;
  }>(sql`
    SELECT
      a.id::text AS id,
      a.name,
      a.bill_wise_enabled
    FROM voucher_line vl
    JOIN account a ON a.id = vl.account_id
    WHERE vl.voucher_id = ${targetVoucher.id}::uuid
      AND vl.company_id = ${input.companyId}::uuid
      AND a.is_party = true
    LIMIT 1
  `);

  let partyAccount = partyRows[0] ?? null;
  if (!partyAccount && paymentLink?.party_account_id) {
    const fallbackParty = await tx.execute<{
      id: string;
      name: string;
      bill_wise_enabled: boolean;
    }>(sql`
      SELECT id::text AS id, name, bill_wise_enabled
      FROM account
      WHERE company_id = ${input.companyId}::uuid
        AND id = ${paymentLink.party_account_id}::uuid
      LIMIT 1
    `);
    partyAccount = fallbackParty[0] ?? null;
  }
  if (!partyAccount) {
    throw new Error("Cannot determine party ledger for payment settlement.");
  }

  // 4. Resolve cash or bank ledger matching payment mode
  const preferCash = input.mode === "cash";
  const cashBankRows = await tx.execute<{ id: string }>(sql`
    SELECT a.id::text AS id
    FROM account a
    JOIN account_group g ON g.id = a.account_group_id
    WHERE a.company_id = ${input.companyId}::uuid
      AND a.is_archived = false
      AND (
        g.reserved_key IN ('cash_in_hand', 'bank_accounts')
        OR LOWER(BTRIM(a.name)) = 'cash'
      )
    ORDER BY
      CASE
        WHEN ${preferCash} AND g.reserved_key = 'cash_in_hand' THEN 0
        WHEN ${preferCash} AND LOWER(BTRIM(a.name)) = 'cash' THEN 1
        WHEN NOT ${preferCash} AND g.reserved_key = 'bank_accounts' THEN 0
        WHEN g.reserved_key = 'cash_in_hand' THEN 2
        ELSE 3
      END,
      a.created_at ASC
    LIMIT 1
  `);
  const cashBankAccountId = cashBankRows[0]?.id;
  if (!cashBankAccountId) {
    throw new Error("No Cash or Bank ledger is configured for settlement.");
  }

  // Ensure the invoice itself has a bill_references row if bill-wise is enabled
  if (partyAccount.bill_wise_enabled) {
    await syncBillWiseForPostedVoucherInTx(
      tx,
      input.companyId,
      targetVoucher.id,
      input.userId,
    );
  }

  // 5. Resolve canonical bill_name for against_ref allocation
  const refRows = await tx.execute<{ ref_no: string }>(sql`
    SELECT ref_no
    FROM bill_references
    WHERE company_id = ${input.companyId}::uuid
      AND source_voucher_id = ${targetVoucher.id}::uuid
      AND ledger_id = ${partyAccount.id}::uuid
      AND status <> 'cancelled'
    ORDER BY created_at ASC
    LIMIT 1
  `);
  const targetBillName =
    refRows[0]?.ref_no ||
    targetVoucher.reference_no?.trim() ||
    targetVoucher.voucher_number;

  // 6. Post balanced Receipt (receivable) or Payment (payable) via @coridawn/kernel
  const settleVoucherType: "receipt" | "payment" =
    targetVoucher.voucher_type === "sales" ||
    targetVoucher.voucher_type === "debit_note"
      ? "receipt"
      : "payment";
  const voucherDate = normalizeIsoDate(input.date, targetVoucher.date);
  const narrationParts = [
    `${settleVoucherType === "receipt" ? "Receipt" : "Payment"} for ${targetVoucher.voucher_number} via ${input.mode.toUpperCase()}`,
    input.reference?.trim() ? `Ref: ${input.reference.trim()}` : null,
    input.notes?.trim() ? input.notes.trim() : null,
  ].filter(Boolean);

  const billAllocations = partyAccount.bill_wise_enabled
    ? [
        {
          billType: "against_ref" as const,
          billName: targetBillName,
          amount: amtStr,
        },
      ]
    : [];

  const posted = await createAndPostVoucher(tx, {
    companyId: input.companyId,
    userId: input.userId,
    voucherType: settleVoucherType,
    date: voucherDate,
    narration: narrationParts.join(" — "),
    partyName: partyAccount.name,
    referenceNo: input.reference?.trim() || targetVoucher.voucher_number,
    lines:
      settleVoucherType === "receipt"
        ? [
            {
              accountId: cashBankAccountId,
              debit: amtStr,
              credit: "0.00",
            },
            {
              accountId: partyAccount.id,
              debit: "0.00",
              credit: amtStr,
              isParty: true,
              billAllocations,
            },
          ]
        : [
            {
              accountId: partyAccount.id,
              debit: amtStr,
              credit: "0.00",
              isParty: true,
              billAllocations,
            },
            {
              accountId: cashBankAccountId,
              debit: "0.00",
              credit: amtStr,
            },
          ],
  });

  if (partyAccount.bill_wise_enabled) {
    await syncBillWiseForPostedVoucherInTx(
      tx,
      input.companyId,
      posted.id,
      input.userId,
    );
  }

  // 7. Update cumulative paid_amount & status on voucher_payment_link
  let linkStatus: RecordVoucherPaymentResult["linkStatus"] = null;
  let totalPaidOnLink: string | null = null;
  if (paymentLink) {
    const nextPaid = new Decimal(paymentLink.paid_amount || "0").plus(amtDec);
    const linkTotal = new Decimal(paymentLink.amount || "0");
    const nextStatus = nextPaid.gte(linkTotal) ? "paid" : "partially_paid";
    const nextPaidStr = formatMoney(nextPaid);

    await tx.execute(sql`
      UPDATE voucher_payment_link
      SET
        paid_amount = ${nextPaidStr}::numeric(18, 2),
        status = ${nextStatus},
        paid_at = CASE
          WHEN ${nextStatus} = 'paid' THEN COALESCE(paid_at, NOW())
          ELSE paid_at
        END,
        receipt_voucher_id = ${posted.id}::uuid,
        webhook_payload = COALESCE(${input.webhookPayload ?? null}::jsonb, webhook_payload),
        updated_at = NOW()
      WHERE id = ${paymentLink.id}::uuid
        AND company_id = ${input.companyId}::uuid
    `);

    linkStatus = nextStatus;
    totalPaidOnLink = nextPaidStr;
  }

  return {
    receiptVoucherId: posted.id,
    receiptVoucherNumber: posted.voucherNumber,
    voucherType: settleVoucherType,
    paidAmount: amtStr,
    linkStatus,
    totalPaidOnLink,
  };
}

export async function recordVoucherPayment(
  input: RecordVoucherPaymentInput,
  customClient?: Sql,
): Promise<RecordVoucherPaymentResult> {
  const client = customClient ?? createSql();
  return withTenantTx(client, input.companyId, input.userId, (tx) =>
    recordVoucherPaymentInTx(tx, input),
  );
}
