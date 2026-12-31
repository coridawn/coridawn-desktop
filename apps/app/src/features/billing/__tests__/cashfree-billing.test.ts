import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  BILLING_TIERS,
  InMemoryBillingWebhookStorage,
  buildCashfreeIdempotencyKey,
  calculateAiBoosterQuote,
  calculateTierProration,
  createCashfreeWebhookHandler,
  evaluateLaunchTurnoverGuardrail,
  verifyCashfreeWebhookSignature,
} from "../index";

const TEST_SECRET = "cf_lane_a_webhook_secret_1234567890";

function signRawBody(rawBody: string, timestamp: string, secret = TEST_SECRET) {
  return crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}${rawBody}`, "utf8")
    .digest("base64");
}

function makeSignedRequest(
  rawBody: string,
  timestamp: string,
  signature: string,
): Request {
  return new Request("http://localhost:3310/api/webhooks/cashfree", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-webhook-timestamp": timestamp,
      "x-webhook-signature": signature,
    },
    body: rawBody,
  });
}

describe("Cashfree HMAC-SHA256 webhook verification & idempotency", () => {
  it("verifies exact raw body signature and fails closed on tampering or skew", () => {
    const nowMs = 1_760_000_000_000;
    const ts = String(Math.floor(nowMs / 1000));
    const rawBody =
      '{"type":"PAYMENT_SUCCESS_WEBHOOK","data":{"order":{"order_id":"ord_1"}}}';
    const sig = signRawBody(rawBody, ts);

    expect(
      verifyCashfreeWebhookSignature({
        rawBody,
        timestamp: ts,
        signature: sig,
        secret: TEST_SECRET,
        nowMs,
      }).valid,
    ).toBe(true);

    // Tampered whitespace changes raw body HMAC -> must fail
    expect(
      verifyCashfreeWebhookSignature({
        rawBody: rawBody + " ",
        timestamp: ts,
        signature: sig,
        secret: TEST_SECRET,
        nowMs,
      }).valid,
    ).toBe(false);

    // Missing secret -> fail closed
    expect(
      verifyCashfreeWebhookSignature({
        rawBody,
        timestamp: ts,
        signature: sig,
        secret: "",
        nowMs,
      }).valid,
    ).toBe(false);

    // Stale timestamp (> 300s)
    expect(
      verifyCashfreeWebhookSignature({
        rawBody,
        timestamp: String(Math.floor(nowMs / 1000) - 301),
        signature: signRawBody(rawBody, String(Math.floor(nowMs / 1000) - 301)),
        secret: TEST_SECRET,
        nowMs,
      }).valid,
    ).toBe(false);
  });

  it("builds deterministic Cashfree idempotency keys", () => {
    expect(
      buildCashfreeIdempotencyKey("PAYMENT_SUCCESS_WEBHOOK", "ord_12345"),
    ).toBe("cashfree:payment_success_webhook:ord_12345");
    expect(() => buildCashfreeIdempotencyKey("", "ord_1")).toThrow();
  });

  it("processes AI Booster top-up once and deduplicates replay deterministically", async () => {
    const storage = new InMemoryBillingWebhookStorage();
    const fixedNow = new Date("2026-12-23T12:00:00.000Z");
    const ts = String(Math.floor(fixedNow.getTime() / 1000));
    const handler = createCashfreeWebhookHandler({
      storage,
      resolveWebhookSecret: () => TEST_SECRET,
      now: () => fixedNow,
    });

    const rawBody = JSON.stringify({
      type: "PAYMENT_SUCCESS_WEBHOOK",
      event_id: "evt_boost_001",
      data: {
        order: {
          order_id: "ord_boost_001",
          order_amount: "998.00",
          order_tags: {
            company_id: "comp-123",
            booster_packs: "2",
          },
        },
        payment: {
          payment_status: "SUCCESS",
        },
      },
    });
    const sig = signRawBody(rawBody, ts);

    const first = await handler(makeSignedRequest(rawBody, ts, sig));
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      ok: true,
      duplicate: false,
      idempotencyKey: "cashfree:payment_success_webhook:evt_boost_001",
      action: "credit_topup",
    });

    expect(storage.creditLedger.size).toBe(1);
    const ledgerEntry = [...storage.creditLedger.values()][0]!;
    expect(ledgerEntry.creditsDelta).toBe(5000);
    expect(ledgerEntry.amountInr).toBe("998.00");

    // Duplicate replay must return 200 duplicate:true without double-crediting
    const second = await handler(makeSignedRequest(rawBody, ts, sig));
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({
      ok: true,
      duplicate: true,
      idempotencyKey: "cashfree:payment_success_webhook:evt_boost_001",
    });
    expect(storage.creditLedger.size).toBe(1);
  });

  it("rejects unsigned webhook with 401 and records nothing", async () => {
    const storage = new InMemoryBillingWebhookStorage();
    const handler = createCashfreeWebhookHandler({
      storage,
      resolveWebhookSecret: () => TEST_SECRET,
    });

    const res = await handler(
      makeSignedRequest(
        '{"type":"TEST"}',
        String(Math.floor(Date.now() / 1000)),
        "bad-sig",
      ),
    );
    expect(res.status).toBe(401);
    expect(storage.events.size).toBe(0);
  });
});

describe("Decimal.js billing tiers, turnover guardrails & AI Boosters", () => {
  it("matches canonical Lane A tier catalog pricing", () => {
    expect(BILLING_TIERS.launch.annualPriceInr).toBe("0.00");
    expect(BILLING_TIERS.launch.annualTurnoverCapInr).toBe("2500000.00");
    expect(BILLING_TIERS.starter.annualPriceInr).toBe("2499.00");
    expect(BILLING_TIERS.growth.annualPriceInr).toBe("5999.00");
    expect(BILLING_TIERS.scale_erp.annualPriceInr).toBe("14999.00");
    expect(BILLING_TIERS.ca_partner_portal.annualPriceInr).toBe("0.00");
    expect(BILLING_TIERS.ca_partner_portal.multiClientWorkspace).toBe(true);
    expect(BILLING_TIERS.ca_partner_portal.readAuditOnly).toBe(true);
  });

  it("enforces Launch tier turnover guardrail (< ₹25,00,000)", () => {
    const under = evaluateLaunchTurnoverGuardrail("launch", "2499999.99");
    expect(under.allowed).toBe(true);
    expect(under.requiresUpgrade).toBe(false);

    const atCap = evaluateLaunchTurnoverGuardrail("launch", "2500000.00");
    expect(atCap.allowed).toBe(false);
    expect(atCap.requiresUpgrade).toBe(true);
    expect(atCap.recommendedTierId).toBe("starter");

    const starterHigh = evaluateLaunchTurnoverGuardrail(
      "starter",
      "9900000.00",
    );
    expect(starterHigh.allowed).toBe(true);
  });

  it("calculates exact AI Booster quotes (₹499 per 2,500 credits + 18% GST)", () => {
    expect(calculateAiBoosterQuote(1)).toEqual({
      packs: 1,
      credits: 2500,
      unitPriceInr: "499.00",
      subtotalInr: "499.00",
      gstAmountInr: "89.82",
      totalInr: "588.82",
    });

    expect(calculateAiBoosterQuote(3)).toEqual({
      packs: 3,
      credits: 7500,
      unitPriceInr: "499.00",
      subtotalInr: "1497.00",
      gstAmountInr: "269.46",
      totalInr: "1766.46",
    });
  });

  it("computes exact annual subscription upgrade proration with Decimal.js", () => {
    const proration = calculateTierProration("starter", "growth", 180, 365);
    expect(proration.unusedCreditInr).toBe("1232.38");
    expect(proration.newChargeInr).toBe("2958.41");
    expect(proration.netPayableInr).toBe("1726.03");
    expect(proration.gstAmountInr).toBe("310.69");
    expect(proration.totalDueInr).toBe("2036.72");
  });
});
