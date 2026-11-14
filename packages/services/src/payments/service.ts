import Decimal from "decimal.js";
import {
  generateSecurePaymentToken,
  maskSecret,
  verifyCashfreeWebhookSignature,
} from "./crypto";
import { getTenantPaymentProvider } from "./provider";
import type {
  MaskedPaymentConfig,
  PaymentLinkInput,
  PaymentLinkRecord,
  ReconciliationResult,
  TenantPaymentConfig,
} from "./types";

// In-memory tenant config store fallback for sandboxing / testing without live DB migration
const tenantConfigStore = new Map<string, TenantPaymentConfig>();
const paymentLinkStore = new Map<string, PaymentLinkRecord>();
const processedEventStore = new Set<string>();

export function getTenantPaymentConfig(companyId: string): MaskedPaymentConfig {
  const config = tenantConfigStore.get(companyId);
  const webhookUrl = process.env["NEXT_PUBLIC_APP_URL"]
    ? `${process.env["NEXT_PUBLIC_APP_URL"]}/api/vouchers/webhook/cashfree`
    : "https://app.indisoftpro.com/api/vouchers/webhook/cashfree";

  if (!config) {
    return {
      maskedAppId: "",
      maskedSecretKey: "",
      environment: "sandbox",
      status: "not_connected",
      enabled: false,
      autoReconcile: true,
      webhookUrl,
      lastTestedAt: null,
    };
  }

  const status =
    config.environment === "production"
      ? config.enabled
        ? "live"
        : "not_connected"
      : "test_mode";

  return {
    maskedAppId: config.appId ? maskSecret(config.appId, "app_") : "",
    maskedSecretKey: config.secretKey ? maskSecret(config.secretKey, "cf_sec_") : "",
    environment: config.environment,
    status,
    enabled: config.enabled,
    autoReconcile: config.autoReconcile,
    webhookUrl,
    lastTestedAt: new Date().toISOString(),
  };
}

export async function saveTenantPaymentConfig(
  companyId: string,
  config: TenantPaymentConfig,
  options?: { requireStepUp?: boolean; stepUpVerified?: boolean },
): Promise<{ ok: boolean; message: string }> {
  if (options?.requireStepUp && !options?.stepUpVerified) {
    return {
      ok: false,
      message: "Step-up authentication is required to configure payment gateway credentials.",
    };
  }

  tenantConfigStore.set(companyId, config);
  return { ok: true, message: "Payment credentials saved successfully." };
}

export async function testTenantPaymentConnection(
  companyId: string,
): Promise<{ ok: boolean; message: string }> {
  const config = tenantConfigStore.get(companyId);
  if (!config) {
    return { ok: false, message: "No payment credentials configured for this company." };
  }

  const provider = getTenantPaymentProvider();
  return provider.testConnection(config);
}

export async function createVoucherPaymentLink(
  companyId: string,
  input: PaymentLinkInput,
): Promise<PaymentLinkRecord> {
  const config = tenantConfigStore.get(companyId);
  const token = generateSecurePaymentToken();
  const externalLinkId = `cf_${companyId.slice(0, 8)}_${token.slice(0, 8)}`;
  const expiresAt = new Date(
    Date.now() + (input.expiresInDays || 30) * 24 * 60 * 60 * 1000,
  ).toISOString();

  let paymentUrl = `https://pay.indisoftpro.com/pay/${token}`;
  const upiUri: string | null = null;

  if (config && config.enabled) {
    try {
      const provider = getTenantPaymentProvider();
      const cfLink = await provider.createPaymentLink(config, {
        linkId: externalLinkId,
        amount: Number(new Decimal(input.amount).toFixed(2)),
        purpose: `Invoice ${input.voucherNumber}`,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        customerEmail: input.customerEmail,
        expiryTime: expiresAt,
        returnUrl: `https://pay.indisoftpro.com/pay/${token}?status=return`,
      });
      paymentUrl = cfLink.link_url;
    } catch {
      // Fallback to internal pay page
    }
  }

  const record: PaymentLinkRecord = {
    id: `link_${token.slice(0, 12)}`,
    token,
    externalLinkId,
    voucherId: input.voucherId,
    voucherNumber: input.voucherNumber,
    amount: new Decimal(input.amount).toFixed(2),
    status: "open",
    paymentUrl,
    upiUri,
    createdAt: new Date().toISOString(),
    expiresAt,
  };

  paymentLinkStore.set(externalLinkId, record);
  paymentLinkStore.set(token, record);

  return record;
}

export function getPaymentLinkByToken(token: string): PaymentLinkRecord | null {
  return paymentLinkStore.get(token) || null;
}

/**
 * Evaluates whether a received short payment matches standard Indian TDS deduction rates.
 */
export function detectTdsDeduction(
  expectedAmountStr: string,
  receivedAmountStr: string,
): {
  section: "194C" | "194J" | "194Q";
  ratePercent: number;
  tdsAmount: string;
  grossAmount: string;
} | null {
  const expected = new Decimal(expectedAmountStr);
  const received = new Decimal(receivedAmountStr);

  if (received.gte(expected) || received.isZero()) return null;

  const diff = expected.minus(received);
  const ratio = diff.dividedBy(expected).toNumber();

  // 194C: 2% TDS on contractors/services (ratio ~ 0.02)
  if (Math.abs(ratio - 0.02) < 0.001) {
    return {
      section: "194C",
      ratePercent: 2.0,
      tdsAmount: diff.toFixed(2),
      grossAmount: expected.toFixed(2),
    };
  }

  // 194J: 10% TDS on professional fees (ratio ~ 0.10)
  if (Math.abs(ratio - 0.1) < 0.001) {
    return {
      section: "194J",
      ratePercent: 10.0,
      tdsAmount: diff.toFixed(2),
      grossAmount: expected.toFixed(2),
    };
  }

  // 194Q: 0.1% TDS on purchase of goods (ratio ~ 0.001)
  if (Math.abs(ratio - 0.001) < 0.0001) {
    return {
      section: "194Q",
      ratePercent: 0.1,
      tdsAmount: diff.toFixed(2),
      grossAmount: expected.toFixed(2),
    };
  }

  return null;
}

/**
 * Reconciles an incoming Cashfree webhook for a tenant's collection.
 */
export async function reconcileTenantPaymentWebhook(params: {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  tenantSecretKey: string;
  maxTimestampDeltaMs?: number;
}): Promise<ReconciliationResult> {
  const {
    rawBody,
    timestamp,
    signature,
    tenantSecretKey,
    maxTimestampDeltaMs = 5 * 60 * 1000,
  } = params;

  // 1. Replay attack protection (timestamp window check)
  if (timestamp) {
    const tsNum = Number(timestamp);
    if (!Number.isNaN(tsNum)) {
      const now = Date.now();
      const tsMs = tsNum > 1e11 ? tsNum : tsNum * 1000;
      if (Math.abs(now - tsMs) > maxTimestampDeltaMs) {
        throw new Error("Webhook timestamp expired (replay attack protection).");
      }
    }
  }

  // 2. Cryptographic signature check
  const isValid = verifyCashfreeWebhookSignature(
    rawBody,
    timestamp,
    signature,
    tenantSecretKey,
  );
  if (!isValid) {
    throw new Error("Invalid Cashfree webhook signature.");
  }

  let payload: {
    data?: {
      link_id?: string;
      link_status?: string;
      link_amount?: string | number;
    };
    event_time?: string;
  };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw new Error("Malformed JSON payload.");
  }

  const linkId = payload.data?.link_id;
  if (!linkId) {
    return {
      status: "ignored",
      voucherId: null,
      paymentLinkId: "",
      amountReceived: "0.00",
      expectedAmount: "0.00",
      message: "Webhook missing link_id.",
    };
  }
  const eventTime = payload.event_time || `${Date.now()}`;
  const eventId = `event_${linkId}_${eventTime}`;

  // 3. Idempotency guard
  if (processedEventStore.has(eventId)) {
    return {
      status: "duplicate",
      voucherId: null,
      paymentLinkId: linkId || "",
      amountReceived: "0.00",
      expectedAmount: "0.00",
      message: "Webhook event already processed (idempotent ignore).",
    };
  }
  processedEventStore.add(eventId);

  const linkRecord = paymentLinkStore.get(linkId);
  if (!linkRecord) {
    return {
      status: "ignored",
      voucherId: null,
      paymentLinkId: linkId || "",
      amountReceived: "0.00",
      expectedAmount: "0.00",
      message: "Payment link not found in local system.",
    };
  }

  const amountReceived = new Decimal(payload.data?.link_amount || "0").toFixed(2);
  const expectedAmount = new Decimal(linkRecord.amount).toFixed(2);

  // 4. Amount mismatch check
  if (amountReceived !== expectedAmount) {
    const tds = detectTdsDeduction(expectedAmount, amountReceived);
    if (tds) {
      // Valid TDS short-payment recognized!
      linkRecord.status = "paid";
      return {
        status: "settled",
        voucherId: linkRecord.voucherId,
        paymentLinkId: linkRecord.id,
        amountReceived,
        expectedAmount,
        tdsSuggested: tds,
        message: `Settled with TDS deduction of ₹${tds.tdsAmount} (${tds.ratePercent}% u/s ${tds.section}).`,
      };
    }

    // Unexplained mismatch -> Hold and alert
    linkRecord.status = "mismatch_hold";
    return {
      status: "mismatch_hold",
      voucherId: linkRecord.voucherId,
      paymentLinkId: linkRecord.id,
      amountReceived,
      expectedAmount,
      message: `Amount mismatch: Received ₹${amountReceived} but expected ₹${expectedAmount}. Held for review.`,
    };
  }

  // Exact match -> Settle
  linkRecord.status = "paid";

  // Compute standard gateway MDR suggestion (~ 1.95% + 18% GST)
  const estMdr = new Decimal(amountReceived).times(0.0195).toFixed(2);
  const estGst = new Decimal(estMdr).times(0.18).toFixed(2);
  const net = new Decimal(amountReceived).minus(estMdr).minus(estGst).toFixed(2);

  return {
    status: "settled",
    voucherId: linkRecord.voucherId,
    paymentLinkId: linkRecord.id,
    amountReceived,
    expectedAmount,
    gatewayFeeSuggested: {
      estimatedFee: estMdr,
      estimatedGst: estGst,
      netAmount: net,
    },
    message: "Payment verified and settled successfully.",
  };
}
