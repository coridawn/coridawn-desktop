import { createSql } from "@indisoftpro/db";
import { getBillingProvider } from "./provider";
import { emitNotificationEvent } from "../notifications/events";

const sql = createSql();

export interface CashfreeWebhookPayload {
  event_id?: string;
  type?: string;
  event?: string;
  data?: {
    subscription?: {
      subscription_id?: string;
      subscription_tags?: { company_id?: string };
    };
    payment?: {
      payment_amount?: number | string;
    };
  };
}

export interface ProcessCashfreeWebhookResult {
  status: number;
  body: Record<string, unknown>;
}

export async function handleCashfreeWebhookEvent(params: {
  rawBody: string;
  signature: string;
  timestamp: string;
}): Promise<ProcessCashfreeWebhookResult> {
  const provider = getBillingProvider();
  const isValid = provider.verifyWebhookSignature(
    params.timestamp,
    params.rawBody,
    params.signature,
  );

  if (!isValid) {
    return {
      status: 401,
      body: { error: "Invalid or expired webhook signature" },
    };
  }

  let payload: CashfreeWebhookPayload;
  try {
    payload = JSON.parse(params.rawBody) as CashfreeWebhookPayload;
  } catch {
    return {
      status: 400,
      body: { error: "Invalid JSON payload" },
    };
  }

  const eventId =
    payload.event_id ||
    payload.data?.subscription?.subscription_id ||
    `${Date.now()}`;
  const eventType = (payload.type || payload.event || "UNKNOWN").toUpperCase();

  // Idempotency check via billing_event
  const existing = (await sql`
    SELECT id FROM billing_event WHERE provider_event_id = ${eventId} LIMIT 1
  `) as Array<{ id: string }>;

  if (existing.length > 0) {
    return {
      status: 200,
      body: { received: true, duplicate: true },
    };
  }

  await sql`
    INSERT INTO billing_event (provider_event_id, event_type, raw_payload, processed_at, result)
    VALUES (${eventId}, ${eventType}, ${JSON.stringify(payload)}, NOW(), 'processed')
  `;

  const cfSubId = payload.data?.subscription?.subscription_id;
  const tagCompanyId =
    payload.data?.subscription?.subscription_tags?.company_id;
  const paymentDetails = payload.data?.payment;

  if (cfSubId || tagCompanyId) {
    // Resolve company_id first so RLS transaction context is ALWAYS set explicitly.
    let companyId = tagCompanyId ?? null;
    if (!companyId && cfSubId) {
      const subRows = (await sql`
        SELECT company_id::text AS company_id
        FROM subscription
        WHERE cashfree_subscription_id = ${cfSubId}
        LIMIT 1
      `) as Array<{ company_id: string }>;
      companyId = subRows[0]?.company_id ?? null;
    }

    if (companyId) {
      await sql.begin(async (tx) => {
        await tx`SELECT set_config('app.company_id', ${companyId}, true)`;

        if (
          eventType === "SUBSCRIPTION_ACTIVATED" ||
          eventType === "PAYMENT_SUCCESS" ||
          eventType === "SUBSCRIPTION_CHARGED"
        ) {
          await tx`
            UPDATE subscription
            SET status = 'active',
                grace_ends_at = NULL,
                locked_at = NULL,
                cancelled_at = NULL,
                cancel_at_period_end = false,
                current_period_start = NOW(),
                current_period_end = NOW() + INTERVAL '1 month',
                updated_at = NOW()
            WHERE company_id = ${companyId}::uuid
              AND (${cfSubId ?? ""} = '' OR cashfree_subscription_id = ${cfSubId ?? ""})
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
            await tx`
              INSERT INTO billing_invoice (
                company_id, invoice_number, amount, tax_amount,
                status, paid_at, period_start, period_end
              )
              VALUES (
                ${companyId}::uuid, ${invNum}, ${amountStr}, ${taxAmountStr},
                'paid', NOW(), NOW()::date::text, (NOW() + INTERVAL '1 month')::date::text
              )
            `;
          }
        } else if (eventType === "PAYMENT_FAILED") {
          await tx`
            UPDATE subscription
            SET status = 'past_due',
                grace_ends_at = NOW() + INTERVAL '7 days',
                locked_at = NULL,
                updated_at = NOW()
            WHERE company_id = ${companyId}::uuid
              AND (${cfSubId ?? ""} = '' OR cashfree_subscription_id = ${cfSubId ?? ""})
          `;
        } else if (
          eventType === "GRACE_EXPIRED" ||
          eventType === "SUBSCRIPTION_LOCKED" ||
          eventType === "SUBSCRIPTION_EXPIRED"
        ) {
          await tx`
            UPDATE subscription
            SET status = 'locked',
                locked_at = COALESCE(locked_at, NOW()),
                updated_at = NOW()
            WHERE company_id = ${companyId}::uuid
              AND (${cfSubId ?? ""} = '' OR cashfree_subscription_id = ${cfSubId ?? ""})
          `;
        } else if (
          eventType === "SUBSCRIPTION_CANCELLED" ||
          eventType === "SUBSCRIPTION_CANCELED"
        ) {
          await tx`
            UPDATE subscription
            SET status = 'cancelled',
                cancel_at_period_end = true,
                cancelled_at = NOW(),
                locked_at = COALESCE(locked_at, NOW()),
                updated_at = NOW()
            WHERE company_id = ${companyId}::uuid
              AND (${cfSubId ?? ""} = '' OR cashfree_subscription_id = ${cfSubId ?? ""})
          `;
        }
      });

      const billingNotice =
        eventType === "PAYMENT_FAILED"
          ? {
              severity: "error" as const,
              title: "Subscription payment failed",
              body: "A 7-day grace window is active. Update payment method in Billing to avoid read-only lock.",
            }
          : eventType === "GRACE_EXPIRED" ||
              eventType === "SUBSCRIPTION_LOCKED" ||
              eventType === "SUBSCRIPTION_EXPIRED"
            ? {
                severity: "error" as const,
                title: "Workspace locked after grace period",
                body: "Subscription expired. Renew a plan in Billing to unlock voucher writes.",
              }
            : eventType === "SUBSCRIPTION_ACTIVATED" ||
                eventType === "PAYMENT_SUCCESS"
              ? {
                  severity: "success" as const,
                  title: "Subscription payment confirmed",
                  body: "Your plan is active and Billing invoice is ready.",
                }
              : null;

      if (billingNotice) {
        await emitNotificationEvent(
          { companyId, userId: "system" },
          {
            eventType: `billing_${eventType.toLowerCase()}`,
            category: "billing",
            severity: billingNotice.severity,
            title: billingNotice.title,
            body: billingNotice.body,
            link: "/billing",
            entityType: "subscription",
            entityId: companyId,
            dedupeKey: `billing-webhook:${eventId}`,
            targetMinRole: "admin",
            broadcastIfNoTargetMatch: true,
          },
        );
      }
    }
  }

  return {
    status: 200,
    body: { received: true, status: "processed", eventType },
  };
}
