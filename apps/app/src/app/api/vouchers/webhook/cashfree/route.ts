import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { createSql, withTenantTx } from "@coridawn/db";
import { withAtomicIdempotencyInTx } from "@coridawn/kernel";
import { recordVoucherPaymentInTx } from "@coridawn/services/transactions";

const pgSql = createSql();

const cashfreeWebhookSchema = z.object({
  data: z.object({
    link_id: z.string().min(1),
    link_status: z.string().optional(),
    link_amount: z.union([z.number(), z.string()]).optional(),
    customer_details: z
      .object({
        customer_name: z.string().optional().nullable(),
        customer_phone: z.string().optional().nullable(),
      })
      .optional(),
  }),
  event_time: z.string().optional(),
  type: z.string().optional(),
});

/**
 * Verifies Cashfree webhook HMAC-SHA256 signature (`timestamp + rawBody`).
 */
export function verifyCashfreeSignature(
  rawBody: string,
  timestamp: string | null,
  signature: string | null,
  secretKey: string,
): boolean {
  if (!timestamp || !signature || !secretKey) return false;
  const computed = crypto
    .createHmac("sha256", secretKey)
    .update(`${timestamp}${rawBody}`)
    .digest("base64");
  const a = Buffer.from(computed, "utf8");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const secretKey = process.env["CASHFREE_SECRET_KEY"];
  if (!secretKey) {
    return NextResponse.json(
      { ok: false, error: "Cashfree webhook secret is not configured." },
      { status: 503 },
    );
  }

  const rawBody = await req.text();
  const timestamp = req.headers.get("x-webhook-timestamp");
  const signature = req.headers.get("x-webhook-signature");

  // Replay protection: reject timestamps > 5 minutes old
  if (timestamp) {
    const tsNum = Number(timestamp);
    if (!Number.isNaN(tsNum)) {
      const now = Date.now();
      const tsMs = tsNum > 1e11 ? tsNum : tsNum * 1000;
      if (Math.abs(now - tsMs) > 5 * 60 * 1000) {
        return NextResponse.json(
          {
            ok: false,
            error: "Webhook timestamp expired (replay protection).",
          },
          { status: 401 },
        );
      }
    }
  }

  if (!verifyCashfreeSignature(rawBody, timestamp, signature, secretKey)) {
    return NextResponse.json(
      { ok: false, error: "Invalid Cashfree webhook signature." },
      { status: 401 },
    );
  }

  let parsedBody: z.infer<typeof cashfreeWebhookSchema>;
  try {
    const json = JSON.parse(rawBody) as unknown;
    const validated = cashfreeWebhookSchema.safeParse(json);
    if (!validated.success) {
      return NextResponse.json(
        { ok: false, error: "Malformed Cashfree payload." },
        { status: 400 },
      );
    }
    parsedBody = validated.data;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body." },
      { status: 400 },
    );
  }

  const externalLinkId = parsedBody.data.link_id;
  const linkStatus = (parsedBody.data.link_status ?? "").trim().toUpperCase();
  const payloadHash = crypto
    .createHash("sha256")
    .update(rawBody)
    .digest("hex")
    .slice(0, 24);
  const webhookEventId =
    request.headers.get("x-webhook-id")?.trim() ||
    `cf:${externalLinkId}:${linkStatus || "UNKNOWN"}:${payloadHash}`;

  try {
    const rows = await pgSql<
      Array<{
        id: string;
        company_id: string;
        voucher_id: string | null;
        voucher_number: string;
      }>
    >`
      SELECT
        id::text AS id,
        company_id::text AS company_id,
        voucher_id::text AS voucher_id,
        voucher_number
      FROM resolve_payment_link_by_token(${externalLinkId}::text)
    `;
    const linkRow = rows[0];
    if (!linkRow) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const finalResult = await withTenantTx(
      pgSql,
      linkRow.company_id,
      "system:cashfree-webhook",
      (tx) =>
        withAtomicIdempotencyInTx(
          tx,
          {
            companyId: linkRow.company_id,
            operation: "cashfree_voucher_webhook",
            idempotencyKey: webhookEventId,
          },
          async () => {
            const lockedRows = await tx.execute<{
              id: string;
              status: string;
              amount: string;
              paid_amount: string;
              receipt_voucher_id: string | null;
            }>(sql`
              SELECT
                id::text AS id,
                status,
                amount::text AS amount,
                paid_amount::text AS paid_amount,
                receipt_voucher_id::text AS receipt_voucher_id
              FROM voucher_payment_link
              WHERE id = ${linkRow.id}::uuid
                AND company_id = ${linkRow.company_id}::uuid
              FOR UPDATE
              LIMIT 1
            `);
            const lockedLink = lockedRows[0];
            if (!lockedLink) {
              return { ok: true, ignored: true as const };
            }
            if (lockedLink.status === "paid") {
              return {
                ok: true,
                idempotent: true as const,
                status: "paid",
                receiptVoucherId: lockedLink.receipt_voucher_id,
              };
            }

            if (
              linkStatus === "EXPIRED" ||
              linkStatus === "CANCELLED" ||
              linkStatus === "TERMINATED"
            ) {
              const nextStatus =
                linkStatus === "EXPIRED" ? "expired" : "cancelled";
              await tx.execute(sql`
                UPDATE voucher_payment_link
                SET
                  status = ${nextStatus},
                  webhook_payload = ${rawBody}::jsonb,
                  updated_at = NOW()
                WHERE id = ${lockedLink.id}::uuid
                  AND company_id = ${linkRow.company_id}::uuid
              `);
              await tx.execute(sql`
                INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
                VALUES (
                  ${linkRow.company_id}::uuid,
                  'system:cashfree-webhook',
                  'payment_link_status_updated',
                  'voucher_payment_link',
                  ${lockedLink.id},
                  ${JSON.stringify({ externalLinkId, status: nextStatus })}::jsonb
                )
              `);
              return { ok: true, status: nextStatus };
            }

            if (linkStatus !== "PAID") {
              return { ok: true, ignored: true as const };
            }

            const linkAmountDec = new Decimal(lockedLink.amount || "0");
            const alreadyPaidDec = new Decimal(lockedLink.paid_amount || "0");
            const remainingDec = Decimal.max(
              0,
              linkAmountDec.minus(alreadyPaidDec),
            );
            const rawEventAmtDec =
              parsedBody.data.link_amount != null
                ? new Decimal(String(parsedBody.data.link_amount))
                : remainingDec;
            const eventAmtDec = Decimal.min(remainingDec, rawEventAmtDec);

            if (!eventAmtDec.isFinite() || eventAmtDec.lte(0)) {
              return { ok: true, ignored: true as const };
            }

            const postedCheck = linkRow.voucher_id
              ? await tx.execute<{ id: string }>(sql`
                  SELECT id::text AS id
                  FROM voucher
                  WHERE company_id = ${linkRow.company_id}::uuid
                    AND id = ${linkRow.voucher_id}::uuid
                    AND status = 'posted'
                    AND is_cancelled = false
                  LIMIT 1
                `)
              : await tx.execute<{ id: string }>(sql`
                  SELECT id::text AS id
                  FROM voucher
                  WHERE company_id = ${linkRow.company_id}::uuid
                    AND voucher_number = ${linkRow.voucher_number}
                    AND status = 'posted'
                    AND is_cancelled = false
                  ORDER BY created_at DESC
                  LIMIT 1
                `);

            let receiptVoucherId: string | null = null;
            let nextStatus: string;
            if (postedCheck[0]?.id) {
              const settled = await recordVoucherPaymentInTx(tx, {
                companyId: linkRow.company_id,
                userId: "system:cashfree-webhook",
                voucherId: postedCheck[0].id,
                voucherNumber: linkRow.voucher_number,
                paymentLinkId: lockedLink.id,
                amount: eventAmtDec.toFixed(2),
                mode: "cashfree",
                reference: externalLinkId,
                webhookPayload: rawBody,
              });
              receiptVoucherId = settled.receiptVoucherId;
              nextStatus = settled.linkStatus ?? "paid";
            } else {
              const nextPaid = alreadyPaidDec.plus(eventAmtDec);
              nextStatus = nextPaid.gte(linkAmountDec)
                ? "paid"
                : "partially_paid";
              await tx.execute(sql`
                UPDATE voucher_payment_link
                SET
                  paid_amount = ${nextPaid.toFixed(2)}::numeric(18, 2),
                  status = ${nextStatus},
                  paid_at = CASE
                    WHEN ${nextStatus} = 'paid' THEN COALESCE(paid_at, NOW())
                    ELSE paid_at
                  END,
                  webhook_payload = ${rawBody}::jsonb,
                  updated_at = NOW()
                WHERE id = ${lockedLink.id}::uuid
                  AND company_id = ${linkRow.company_id}::uuid
              `);
            }

            // Emit audit log entry (never mutate posted voucher narration directly)
            await tx.execute(sql`
              INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
              VALUES (
                ${linkRow.company_id}::uuid,
                'system:cashfree-webhook',
                'payment_reconciled',
                'voucher_payment_link',
                ${lockedLink.id},
                ${JSON.stringify({
                  externalLinkId,
                  paidAmount: eventAmtDec.toFixed(2),
                  status: nextStatus,
                  paidAt: new Date().toISOString(),
                  voucherId: linkRow.voucher_id ?? null,
                  receiptVoucherId,
                })}::jsonb
              )
            `);

            return { ok: true, status: nextStatus, receiptVoucherId };
          },
        ),
    );

    return NextResponse.json(finalResult);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Webhook processing failed.",
      },
      { status: 500 },
    );
  }
}
