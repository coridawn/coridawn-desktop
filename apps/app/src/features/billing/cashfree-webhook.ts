import crypto from "node:crypto";
import { MoneyDecimal } from "./decimal";
import {
  type BillingWebhookStorageAdapter,
  InMemoryBillingWebhookStorage,
} from "./storage";
import {
  AI_BOOSTER_CREDITS,
  AI_BOOSTER_PRICE_INR,
  type LaneABillingTierId,
} from "./tiers";

export const DEFAULT_WEBHOOK_MAX_SKEW_SECONDS = 300;

export interface VerifyCashfreeSignatureInput {
  rawBody: string;
  timestamp: string;
  signature: string;
  secret: string;
  nowMs?: number;
  maxSkewSeconds?: number;
}

export interface VerifyCashfreeSignatureResult {
  valid: boolean;
  reason?: string;
}

/**
 * Fail-closed HMAC-SHA256 Cashfree webhook signature verification.
 * Signs exact `timestamp + rawBody` bytes and verifies using constant-time comparison.
 */
export function verifyCashfreeWebhookSignature(
  input: VerifyCashfreeSignatureInput,
): VerifyCashfreeSignatureResult {
  const secret = input.secret.trim();
  if (!secret) {
    return { valid: false, reason: "Webhook secret is not configured." };
  }

  const timestamp = input.timestamp.trim();
  const signature = input.signature.trim();
  if (!timestamp || !signature) {
    return {
      valid: false,
      reason: "Missing webhook signature or timestamp header.",
    };
  }

  if (!/^\d+$/.test(timestamp)) {
    return { valid: false, reason: "Invalid webhook timestamp format." };
  }

  const parsedTs = Number(timestamp);
  const tsMs = timestamp.length >= 13 ? parsedTs : parsedTs * 1000;
  const nowMs = input.nowMs ?? Date.now();
  const maxSkewMs =
    (input.maxSkewSeconds ?? DEFAULT_WEBHOOK_MAX_SKEW_SECONDS) * 1000;

  if (!Number.isFinite(tsMs) || Math.abs(nowMs - tsMs) > maxSkewMs) {
    return {
      valid: false,
      reason: "Webhook timestamp is outside allowed skew window.",
    };
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}${input.rawBody}`, "utf8")
    .digest("base64");

  const providedBuf = Buffer.from(signature, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");

  if (providedBuf.length !== expectedBuf.length) {
    return { valid: false, reason: "Invalid webhook signature." };
  }

  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return { valid: false, reason: "Invalid webhook signature." };
  }

  return { valid: true };
}

/**
 * Computes a deterministic Cashfree idempotency key:
 * `cashfree:<event_type>:<event_id_or_order_id>`
 */
export function buildCashfreeIdempotencyKey(
  eventType: string,
  eventIdOrOrderId: string,
): string {
  const normType = eventType
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, "_");
  const normId = eventIdOrOrderId.trim().replace(/[^a-zA-Z0-9_.:-]+/g, "_");

  if (!normType || !normId) {
    throw new Error(
      "Cannot build Cashfree idempotency key without event_type and event_id/order_id.",
    );
  }

  return `cashfree:${normType}:${normId}`;
}

function sha256Hex(rawBody: string): string {
  return crypto.createHash("sha256").update(rawBody, "utf8").digest("hex");
}

function normalizeTierId(raw: unknown): LaneABillingTierId | null {
  if (typeof raw !== "string") return null;
  const val = raw.trim().toLowerCase();
  if (val === "launch") return "launch";
  if (val === "starter") return "starter";
  if (val === "growth") return "growth";
  if (val === "scale" || val === "scale_erp" || val === "scale/erp") {
    return "scale_erp";
  }
  if (val === "ca_partner_portal" || val === "ca_partner") {
    return "ca_partner_portal";
  }
  return null;
}

interface ParsedCashfreeEvent {
  eventType: string;
  providerEventId: string;
  orderId: string | null;
  companyId: string | null;
  subscriptionId: string | null;
  tierId: LaneABillingTierId | null;
  boosterPacks: number | null;
  paymentAmountInr: string | null;
  paymentStatus: string | null;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function pickString(...values: unknown[]): string | null {
  for (const v of values) {
    if (typeof v === "string" && v.trim().length > 0) {
      return v.trim();
    }
  }
  return null;
}

function parseCashfreeWebhookPayload(rawBody: string): ParsedCashfreeEvent {
  const parsed = JSON.parse(rawBody) as unknown;
  const root = asRecord(parsed);
  if (!root) {
    throw new Error("Webhook payload must be a JSON object.");
  }

  const data = asRecord(root.data) ?? {};
  const order = asRecord(data.order) ?? {};
  const payment = asRecord(data.payment) ?? {};
  const subscription = asRecord(data.subscription) ?? {};
  const tags =
    asRecord(order.order_tags) ??
    asRecord(subscription.subscription_tags) ??
    asRecord(data.tags) ??
    {};

  const eventType =
    pickString(root.type, root.event, data.event_type) ?? "unknown_event";
  const orderId = pickString(
    order.order_id,
    data.order_id,
    payment.order_id,
    subscription.subscription_id,
  );
  const providerEventId =
    pickString(
      root.event_id,
      data.event_id,
      payment.cf_payment_id ? String(payment.cf_payment_id) : null,
      orderId,
    ) ?? "";

  if (!providerEventId) {
    throw new Error("Webhook payload missing event_id and order_id.");
  }

  const rawPacks = tags.booster_packs;
  let boosterPacks: number | null = null;
  if (
    typeof rawPacks === "number" &&
    Number.isInteger(rawPacks) &&
    rawPacks > 0
  ) {
    boosterPacks = rawPacks;
  } else if (typeof rawPacks === "string" && /^\d+$/.test(rawPacks.trim())) {
    const parsedPacks = Number.parseInt(rawPacks.trim(), 10);
    if (parsedPacks > 0) boosterPacks = parsedPacks;
  }

  const rawAmount = payment.payment_amount ?? order.order_amount;
  let paymentAmountInr: string | null = null;
  if (
    typeof rawAmount === "string" &&
    /^\d+(?:\.\d+)?$/.test(rawAmount.trim())
  ) {
    paymentAmountInr = new MoneyDecimal(rawAmount.trim())
      .toDecimalPlaces(2)
      .toFixed(2);
  } else if (
    typeof rawAmount === "number" &&
    Number.isFinite(rawAmount) &&
    rawAmount >= 0
  ) {
    paymentAmountInr = new MoneyDecimal(String(rawAmount))
      .toDecimalPlaces(2)
      .toFixed(2);
  }

  return {
    eventType,
    providerEventId,
    orderId,
    companyId: pickString(tags.company_id, data.company_id),
    subscriptionId: pickString(
      subscription.subscription_id,
      data.subscription_id,
    ),
    tierId: normalizeTierId(tags.tier_id ?? tags.plan_name),
    boosterPacks,
    paymentAmountInr,
    paymentStatus:
      pickString(
        payment.payment_status,
        order.order_status,
        subscription.subscription_status,
      )?.toUpperCase() ?? null,
  };
}

export interface CashfreeWebhookHandlerOptions {
  storage: BillingWebhookStorageAdapter;
  resolveWebhookSecret?: () => string;
  now?: () => Date;
  maxSkewSeconds?: number;
}

/**
 * Factory returning a testable Next.js App Router POST handler for Cashfree webhooks.
 * Reads the exact raw body via `await req.text()`, verifies HMAC-SHA256 fail-closed,
 * enforces deterministic idempotency, and emits atomic credit-ledger & subscription intents.
 */
export function createCashfreeWebhookHandler(
  options: CashfreeWebhookHandlerOptions,
): (req: Request) => Promise<Response> {
  const resolveSecret =
    options.resolveWebhookSecret ??
    (() =>
      (
        process.env.CASHFREE_WEBHOOK_SECRET ||
        process.env.CASHFREE_SUBSCRIPTIONS_CLIENT_SECRET ||
        process.env.CASHFREE_SECRET_KEY ||
        ""
      ).trim());
  const now = options.now ?? (() => new Date());

  return async function handleCashfreeWebhook(req: Request): Promise<Response> {
    const rawBody = await req.text();
    const signature = req.headers.get("x-webhook-signature") ?? "";
    const timestamp = req.headers.get("x-webhook-timestamp") ?? "";
    const secret = resolveSecret();

    const sigCheck = verifyCashfreeWebhookSignature({
      rawBody,
      timestamp,
      signature,
      secret,
      nowMs: now().getTime(),
      maxSkewSeconds: options.maxSkewSeconds,
    });

    if (!sigCheck.valid) {
      return Response.json(
        {
          ok: false,
          error: sigCheck.reason ?? "Invalid Cashfree webhook signature.",
        },
        { status: 401 },
      );
    }

    let event: ParsedCashfreeEvent;
    try {
      event = parseCashfreeWebhookPayload(rawBody);
    } catch (err) {
      return Response.json(
        {
          ok: false,
          error:
            err instanceof Error ? err.message : "Invalid Cashfree payload.",
        },
        { status: 400 },
      );
    }

    const idempotencyKey = buildCashfreeIdempotencyKey(
      event.eventType,
      event.providerEventId,
    );

    const recordResult = await options.storage.recordWebhookEvent({
      idempotencyKey,
      provider: "cashfree",
      eventType: event.eventType,
      providerEventId: event.providerEventId,
      orderId: event.orderId,
      companyId: event.companyId,
      signatureVerified: true,
      payloadHash: sha256Hex(rawBody),
      rawPayload: rawBody,
      status: "received",
      receivedAt: now().toISOString(),
    });

    if (!recordResult.inserted) {
      return Response.json(
        { ok: true, duplicate: true, idempotencyKey },
        { status: 200 },
      );
    }

    try {
      let actionTaken: "credit_topup" | "subscription_sync" | "ignored" =
        "ignored";

      if (
        event.companyId &&
        event.boosterPacks !== null &&
        (event.paymentStatus === "SUCCESS" || event.paymentStatus === "PAID")
      ) {
        const creditsDelta = new MoneyDecimal(event.boosterPacks)
          .mul(new MoneyDecimal(AI_BOOSTER_CREDITS))
          .toNumber();
        const amountInr = new MoneyDecimal(event.boosterPacks)
          .mul(new MoneyDecimal(AI_BOOSTER_PRICE_INR))
          .toDecimalPlaces(2)
          .toFixed(2);

        await options.storage.appendCreditLedgerIntent({
          idempotencyKey: `${idempotencyKey}:credits`,
          companyId: event.companyId,
          source: "cashfree_booster_purchase",
          creditsDelta,
          amountInr,
          referenceId: event.orderId ?? event.providerEventId,
          createdAt: now().toISOString(),
        });
        actionTaken = "credit_topup";
      } else if (event.companyId && event.tierId) {
        const mappedStatus =
          event.paymentStatus === "ACTIVE" ||
          event.paymentStatus === "SUCCESS" ||
          event.paymentStatus === "PAID"
            ? "active"
            : event.paymentStatus === "CANCELLED" ||
                event.paymentStatus === "CANCELED"
              ? "cancelled"
              : event.paymentStatus === "PAUSED"
                ? "paused"
                : "past_due";

        await options.storage.syncSubscriptionIntent({
          idempotencyKey: `${idempotencyKey}:subscription`,
          companyId: event.companyId,
          tierId: event.tierId,
          status: mappedStatus,
          providerSubscriptionId: event.subscriptionId,
          orderId: event.orderId,
          effectiveAt: now().toISOString(),
        });
        actionTaken = "subscription_sync";
      }

      await options.storage.markEventStatus(
        idempotencyKey,
        actionTaken === "ignored" ? "ignored" : "processed",
      );

      return Response.json(
        {
          ok: true,
          duplicate: false,
          idempotencyKey,
          action: actionTaken,
        },
        { status: 200 },
      );
    } catch (err) {
      await options.storage.markEventStatus(idempotencyKey, "failed");
      return Response.json(
        {
          ok: false,
          idempotencyKey,
          error:
            err instanceof Error ? err.message : "Webhook persistence failed.",
        },
        { status: 500 },
      );
    }
  };
}

let defaultStorage: BillingWebhookStorageAdapter | null = null;

/**
 * Returns the default webhook storage adapter.
 * Coordinator can replace this with the Drizzle-backed adapter during merge.
 */
export function getDefaultBillingWebhookStorage(): BillingWebhookStorageAdapter {
  if (!defaultStorage) {
    defaultStorage = new InMemoryBillingWebhookStorage();
  }
  return defaultStorage;
}
