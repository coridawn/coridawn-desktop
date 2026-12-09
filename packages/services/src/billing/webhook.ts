import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { createSql } from "@coridawn/db";
import { getBillingProvider } from "./provider";
import { emitNotificationEvent } from "../notifications/events";
import { generatePlatformSubscriptionGstInvoice } from "./gst-invoice";

const sql = createSql();

export interface CashfreeWebhookPayload {
  event_id?: string;
  type?: string;
  event?: string;
  data?: {
    subscription?: {
      subscription_id?: string;
      subscription_status?: string;
      subscription_tags?: {
        company_id?: string;
        plan_name?: string;
        interval?: string;
      };
    };
    authorization_details?: {
      authorization_status?: string;
    };
    payment?: {
      payment_amount?: number | string;
      payment_method?: string;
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

  const cfSubId = payload.data?.subscription?.subscription_id;
  const tagCompanyId =
    payload.data?.subscription?.subscription_tags?.company_id;
  const paymentDetails = payload.data?.payment;
  const eventType = (payload.type || payload.event || "UNKNOWN").toUpperCase();
  const payloadHash = createHash("sha256").update(params.rawBody).digest("hex");
  const eventId =
    payload.event_id?.trim() ||
    `cf:${eventType}:${cfSubId ?? "anon"}:${payloadHash}`;
  const subStatus = (
    payload.data?.subscription?.subscription_status || ""
  ).toUpperCase();
  const authStatus = (
    payload.data?.authorization_details?.authorization_status || ""
  ).toUpperCase();

  const isActivationOrSuccess =
    eventType === "SUBSCRIPTION_ACTIVATED" ||
    eventType === "PAYMENT_SUCCESS" ||
    eventType === "SUBSCRIPTION_PAYMENT_SUCCESS" ||
    eventType === "SUBSCRIPTION_CHARGED" ||
    (eventType === "SUBSCRIPTION_AUTH_STATUS" &&
      (authStatus === "ACTIVE" || authStatus === "AUTHORIZED")) ||
    (eventType === "SUBSCRIPTION_STATUS_CHANGE" && subStatus === "ACTIVE");

  const isPaymentFailure =
    eventType === "PAYMENT_FAILED" ||
    eventType === "SUBSCRIPTION_PAYMENT_FAILED" ||
    (eventType === "SUBSCRIPTION_STATUS_CHANGE" &&
      (subStatus === "ON_HOLD" || subStatus === "PAUSED"));

  const isLockOrExpire =
    eventType === "GRACE_EXPIRED" ||
    eventType === "SUBSCRIPTION_LOCKED" ||
    eventType === "SUBSCRIPTION_EXPIRED" ||
    (eventType === "SUBSCRIPTION_STATUS_CHANGE" &&
      (subStatus === "EXPIRED" || subStatus === "COMPLETED"));

  const isCancelOrMandateRevoked =
    eventType === "SUBSCRIPTION_CANCELLED" ||
    eventType === "SUBSCRIPTION_CANCELED" ||
    eventType === "SUBSCRIPTION_PAYMENT_CANCELLED" ||
    eventType === "MANDATE_CANCELLED" ||
    (eventType === "SUBSCRIPTION_STATUS_CHANGE" &&
      (subStatus === "CANCELLED" || subStatus === "CUSTOMER_CANCELLED"));

  const outcome = await sql.begin(async (tx) => {
    const claimedEvents = (await tx`
      INSERT INTO billing_event (provider_event_id, event_type, raw_payload, processed_at, result)
      VALUES (${eventId}, ${eventType}, ${JSON.stringify(payload)}::jsonb, NOW(), 'processed')
      ON CONFLICT (provider_event_id) DO NOTHING
      RETURNING id::text AS id
    `) as Array<{ id: string }>;

    if (claimedEvents.length === 0) {
      return { duplicate: true as const, companyId: null as string | null };
    }

    let companyId = tagCompanyId ?? null;
    if (!companyId && cfSubId) {
      const subRows = (await tx`
        SELECT company_id::text AS company_id
        FROM subscription
        WHERE cashfree_subscription_id = ${cfSubId}
        LIMIT 1
      `) as Array<{ company_id: string }>;
      companyId = subRows[0]?.company_id ?? null;
    }

    if (companyId && (cfSubId || tagCompanyId)) {
      await tx`SELECT set_config('app.company_id', ${companyId}, true)`;

      // Lock the tenant's subscription row inside this transaction before applying state transitions
      await tx`
        SELECT id
        FROM subscription
        WHERE company_id = ${companyId}::uuid
          AND (${cfSubId ?? ""} = '' OR cashfree_subscription_id = ${cfSubId ?? ""})
        FOR UPDATE
      `;

      if (isActivationOrSuccess) {
        const intervalDays =
          payload.data?.subscription?.subscription_tags?.interval === "yearly"
            ? 365
            : 30;
        await tx`
          UPDATE subscription
          SET status = 'active',
              grace_ends_at = NULL,
              locked_at = NULL,
              cancelled_at = NULL,
              cancel_at_period_end = false,
              current_period_start = NOW(),
              current_period_end = NOW() + (${intervalDays}::text || ' days')::interval,
              updated_at = NOW()
          WHERE company_id = ${companyId}::uuid
            AND (${cfSubId ?? ""} = '' OR cashfree_subscription_id = ${cfSubId ?? ""})
        `;

        if (paymentDetails?.payment_amount) {
          const gross = new Decimal(
            String(paymentDetails.payment_amount),
          ).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          if (gross.gt(0)) {
            const base = gross
              .dividedBy("1.18")
              .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
            const compRows = (await tx`
              SELECT legal_name, gstin, state_code
              FROM company
              WHERE id = ${companyId}::uuid
              LIMIT 1
            `) as Array<{
              legal_name: string;
              gstin: string | null;
              state_code: string | null;
            }>;
            const comp = compRows[0];
            const countRows = (await tx`
              SELECT COUNT(*)::int AS cnt FROM billing_invoice
            `) as Array<{ cnt: number }>;
            const seq = Number(countRows[0]?.cnt ?? 0) + 1;
            const planName =
              payload.data?.subscription?.subscription_tags?.plan_name ??
              "starter";
            const interval =
              payload.data?.subscription?.subscription_tags?.interval ===
              "yearly"
                ? "yearly"
                : "monthly";
            const gstInv = generatePlatformSubscriptionGstInvoice({
              companyId,
              customerName: comp?.legal_name ?? "Customer Workspace",
              customerGstin: comp?.gstin ?? null,
              customerStateCode: comp?.state_code ?? "27",
              planName,
              interval,
              baseAmount: base.toFixed(2),
              invoiceSequence: seq,
            });
            const invNum = `${gstInv.invoiceNumber}-${payloadHash.slice(0, 6).toUpperCase()}`;

            await tx`
              INSERT INTO billing_invoice (
                company_id, invoice_number, amount, tax_amount,
                status, paid_at, period_start, period_end,
                gstin, plan_name, payment_method
              )
              VALUES (
                ${companyId}::uuid, ${invNum}, ${gstInv.totalTaxable}, ${gstInv.totalTax},
                'paid', NOW(), NOW()::date::text,
                (NOW() + (${intervalDays}::text || ' days')::interval)::date::text,
                ${comp?.gstin ?? null}, ${planName},
                ${paymentDetails.payment_method ?? "autopay"}
              )
              ON CONFLICT (invoice_number) DO NOTHING
            `;
          }
        }
      } else if (isPaymentFailure) {
        await tx`
          UPDATE subscription
          SET status = 'past_due',
              grace_ends_at = NOW() + INTERVAL '7 days',
              locked_at = NULL,
              updated_at = NOW()
          WHERE company_id = ${companyId}::uuid
            AND (${cfSubId ?? ""} = '' OR cashfree_subscription_id = ${cfSubId ?? ""})
        `;
      } else if (isLockOrExpire) {
        await tx`
          UPDATE subscription
          SET status = 'locked',
              locked_at = COALESCE(locked_at, NOW()),
              updated_at = NOW()
          WHERE company_id = ${companyId}::uuid
            AND (${cfSubId ?? ""} = '' OR cashfree_subscription_id = ${cfSubId ?? ""})
        `;
      } else if (isCancelOrMandateRevoked) {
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
    }

    return { duplicate: false as const, companyId };
  });

  if (outcome.duplicate) {
    return {
      status: 200,
      body: { received: true, duplicate: true },
    };
  }

  const companyId = outcome.companyId;
  if (companyId) {
    const billingNotice = isPaymentFailure
      ? {
          severity: "error" as const,
          title: "Subscription payment failed",
          body: "A 7-day grace window is active. Update payment method in Billing to avoid read-only lock.",
        }
      : isLockOrExpire
        ? {
            severity: "error" as const,
            title: "Workspace locked after grace period",
            body: "Subscription expired. Renew a plan in Billing to unlock voucher writes.",
          }
        : isActivationOrSuccess
          ? {
              severity: "success" as const,
              title: "Subscription payment confirmed",
              body: "Your plan is active and SAC 998313 GST tax invoice is ready.",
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

  return {
    status: 200,
    body: { received: true, status: "processed", eventType },
  };
}
