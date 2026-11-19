import { NextResponse } from "next/server";
import { createSql } from "@indisoftpro/db";
import { getBillingProvider } from "@indisoftpro/services";

const sql = createSql();

interface CashfreeWebhookPayload {
  event_id?: string;
  type?: string;
  event?: string;
  data?: {
    subscription?: { subscription_id?: string };
    payment?: { payment_amount?: number | string };
  };
}

export async function POST(req: Request) {
  try {
    const signature = req.headers.get("x-webhook-signature") || "";
    const timestamp = req.headers.get("x-webhook-timestamp") || "";
    const rawBody = await req.text();

    const provider = getBillingProvider();
    const isValid = provider.verifyWebhookSignature(
      timestamp,
      rawBody,
      signature,
    );

    if (!isValid) {
      return NextResponse.json(
        { error: "Invalid or expired webhook signature" },
        { status: 401 },
      );
    }

    let payload: CashfreeWebhookPayload;
    try {
      payload = JSON.parse(rawBody) as CashfreeWebhookPayload;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload" },
        { status: 400 },
      );
    }

    const eventId =
      payload.event_id ||
      payload.data?.subscription?.subscription_id ||
      `${Date.now()}`;
    const eventType = payload.type || payload.event || "UNKNOWN";

    // Idempotency check via billing_event
    const existing = (await sql`
      SELECT id FROM billing_event WHERE provider_event_id = ${eventId} LIMIT 1
    `) as Array<{ id: string }>;

    if (existing.length > 0) {
      return NextResponse.json({ received: true, duplicate: true });
    }

    // Insert billing event
    await sql`
      INSERT INTO billing_event (provider_event_id, event_type, raw_payload, processed_at, result)
      VALUES (${eventId}, ${eventType}, ${JSON.stringify(payload)}, NOW(), 'processed')
    `;

    const subDetails = payload.data?.subscription;
    const paymentDetails = payload.data?.payment;

    if (subDetails?.subscription_id) {
      const cfSubId = subDetails.subscription_id;

      if (
        eventType === "SUBSCRIPTION_ACTIVATED" ||
        eventType === "PAYMENT_SUCCESS"
      ) {
        await sql`
          UPDATE subscription
          SET status = 'active',
              current_period_start = NOW(),
              current_period_end = NOW() + INTERVAL '1 month',
              updated_at = NOW()
          WHERE cashfree_subscription_id = ${cfSubId}
        `;

        if (paymentDetails?.payment_amount) {
          const amountNum = Number(paymentDetails.payment_amount);
          const amountStr = Number.isFinite(amountNum)
            ? amountNum.toFixed(2)
            : "0.00";
          const taxAmountStr = Number.isFinite(amountNum)
            ? (amountNum * 0.18).toFixed(2)
            : "0.00";
          const invNum = `INV-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
          await sql`
            INSERT INTO billing_invoice (
              company_id, invoice_number, amount, tax_amount,
              status, paid_at, period_start, period_end
            )
            SELECT s.company_id, ${invNum}, ${amountStr}, ${taxAmountStr},
                   'paid', NOW(), NOW()::date::text, (NOW() + INTERVAL '1 month')::date::text
            FROM subscription s
            WHERE s.cashfree_subscription_id = ${cfSubId}
            LIMIT 1
          `;
        }
      } else if (eventType === "PAYMENT_FAILED") {
        await sql`
          UPDATE subscription
          SET status = 'past_due',
              updated_at = NOW()
          WHERE cashfree_subscription_id = ${cfSubId}
        `;
      } else if (eventType === "SUBSCRIPTION_CANCELLED") {
        await sql`
          UPDATE subscription
          SET status = 'canceled',
              cancel_at_period_end = true,
              updated_at = NOW()
          WHERE cashfree_subscription_id = ${cfSubId}
        `;
      }
    }

    return NextResponse.json({ received: true, status: "processed" });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        error: "Webhook processing error",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
