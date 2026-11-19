import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { createSql, withTenantTx } from "@indisoftpro/db";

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
  // Extract company prefix or look up companyId from linkId format `cf_<8hex>_<ts>`
  try {
    const rows = await pgSql<
      Array<{
        id: string;
        company_id: string;
        status: string;
        voucher_id: string | null;
      }>
    >`
      SELECT id::text AS id, company_id::text AS company_id, status, voucher_id::text AS voucher_id
      FROM voucher_payment_link
      WHERE external_link_id = ${externalLinkId}
      LIMIT 1
    `;
    const linkRow = rows[0];
    if (!linkRow) {
      return NextResponse.json({ ok: true, ignored: true });
    }
    if (linkRow.status === "paid") {
      return NextResponse.json({ ok: true, idempotent: true });
    }

    await withTenantTx(
      pgSql,
      linkRow.company_id,
      "system:cashfree-webhook",
      async (tx) => {
        await tx.execute(sql`
          UPDATE voucher_payment_link
          SET
            status = 'paid',
            paid_at = NOW(),
            webhook_payload = ${rawBody}::jsonb,
            updated_at = NOW()
          WHERE id = ${linkRow.id}::uuid
            AND company_id = ${linkRow.company_id}::uuid
        `);

        // If link is tied to a voucher, record the settlement memo and audit log
        if (linkRow.voucher_id) {
          await tx.execute(sql`
            UPDATE voucher
            SET
              narration = COALESCE(narration, '') || ' [Paid via Cashfree: ' || ${externalLinkId} || ']'
            WHERE id = ${linkRow.voucher_id}::uuid
              AND company_id = ${linkRow.company_id}::uuid
          `);
        }

        // Emit audit log entry
        await tx.execute(sql`
          INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
          VALUES (
            ${linkRow.company_id}::uuid,
            'system:cashfree-webhook',
            'payment_reconciled',
            'voucher_payment_link',
            ${linkRow.id},
            ${JSON.stringify({
              externalLinkId,
              paidAt: new Date().toISOString(),
              voucherId: linkRow.voucher_id ?? null,
            })}::jsonb
          )
        `);
      },
    );

    return NextResponse.json({ ok: true, status: "paid" });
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
