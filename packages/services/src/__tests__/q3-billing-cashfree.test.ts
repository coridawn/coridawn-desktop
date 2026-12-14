import crypto from "node:crypto";
import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql } from "@coridawn/db";
import {
  CashfreeBillingProvider,
  createBillingService,
  generatePlatformSubscriptionGstInvoice,
  getEntitlements,
  handleCashfreeWebhookEvent,
  resolveCashfreeBillingConfig,
} from "../billing";

describe("Q3 Cashfree Subscriptions, Mock Enforcement & SAC 998313 GST", () => {
  const sql = createSql();
  const service = createBillingService();
  const testUserId = `user_q3_bill_${randomUUID().slice(0, 8)}`;
  const companyId = randomUUID();

  beforeAll(async () => {
    await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${testUserId}, true)`;
      await tx`
        INSERT INTO company (id, legal_name, owner_user_id, handle, state_code, gstin)
        VALUES (
          ${companyId}::uuid,
          'Q3 Cashfree Billing Pvt Ltd',
          ${testUserId},
          ${`q3-bill-${companyId.slice(0, 8)}`},
          '27',
          '27AABCQ1234F1Z2'
        )
      `;
      await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
      await tx`
        INSERT INTO membership (company_id, user_id, role, is_active)
        VALUES (${companyId}::uuid, ${testUserId}, 'owner', true)
      `;
    });
  });

  afterAll(async () => {
    await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${testUserId}, true)`;
      await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
      await tx`DELETE FROM billing_invoice WHERE company_id = ${companyId}::uuid`;
      await tx`DELETE FROM subscription WHERE company_id = ${companyId}::uuid`;
      await tx`DELETE FROM membership WHERE company_id = ${companyId}::uuid`;
      await tx`DELETE FROM company WHERE id = ${companyId}::uuid`;
    });
    await sql.end();
  });

  it("refuses silent mock fallback when CASHFREE_ALLOW_MOCK=false or BILLING_PROVIDER=cashfree", () => {
    expect(() =>
      resolveCashfreeBillingConfig({
        NODE_ENV: "development",
        CASHFREE_ALLOW_MOCK: "false",
      }),
    ).toThrow(/Cashfree Subscriptions credentials missing/i);

    expect(() =>
      resolveCashfreeBillingConfig({
        NODE_ENV: "development",
        BILLING_PROVIDER: "cashfree",
      }),
    ).toThrow(/Cashfree Subscriptions credentials missing/i);

    const mockExplicit = resolveCashfreeBillingConfig({
      NODE_ENV: "development",
      BILLING_PROVIDER: "mock",
    });
    expect(mockExplicit.mode).toBe("mock");
  });

  it("computes SAC 998313 GST tax invoices precisely with decimal.js for CGST+SGST vs IGST", () => {
    const intra = generatePlatformSubscriptionGstInvoice({
      companyId,
      customerName: "Q3 Cashfree Billing Pvt Ltd",
      customerGstin: "27AABCQ1234F1Z2",
      customerStateCode: "27",
      planName: "growth",
      interval: "monthly",
      baseAmount: "799.00",
      invoiceSequence: 1,
    });
    expect(intra.sac).toBe("998313");
    expect(intra.lineItem.cgstAmount).toBe("71.91");
    expect(intra.lineItem.sgstAmount).toBe("71.91");
    expect(intra.lineItem.igstAmount).toBe("0.00");
    expect(
      new Decimal(intra.totalTaxable).plus(intra.totalTax).toFixed(2),
    ).toBe(intra.grandTotal);
    expect(intra.grandTotal).toBe("942.82");

    const inter = generatePlatformSubscriptionGstInvoice({
      companyId,
      customerName: "Delhi Logistics LLP",
      customerGstin: "07AABCD5678E1Z9",
      customerStateCode: "07",
      planName: "pro",
      interval: "yearly",
      baseAmount: "17990.00",
      invoiceSequence: 2,
    });
    expect(inter.lineItem.cgstRate).toBe(0);
    expect(inter.lineItem.sgstRate).toBe(0);
    expect(inter.lineItem.igstRate).toBe(18);
    expect(inter.lineItem.igstAmount).toBe("3238.20");
    expect(inter.grandTotal).toBe("21228.20");
  });

  it("enforces Cashfree x-api-version 2025-01-01, HMAC signatures, replay idempotency, and pause/resume lifecycle", async () => {
    // Provision initial subscription & start checkout session
    const initial = await service.getSubscription(companyId);
    expect(initial.status).toBe("trialing");
    const started = await service.startCheckout({
      companyId,
      userId: testUserId,
      planName: "growth",
      interval: "monthly",
      paymentMethod: "upi",
      usePromo: false,
      returnUrl: "/billing/checkout/return",
    });
    expect(started.subscriptionId).toBeTruthy();

    // Verify 2025-01-01 header and providerMode in CashfreeBillingProvider
    const originalFetch = globalThis.fetch;
    let seenVersion = "";
    globalThis.fetch = (async (
      _url: string | URL | Request,
      init?: RequestInit,
    ) => {
      const hdrs = (init?.headers ?? {}) as Record<string, string>;
      seenVersion = hdrs["x-api-version"] ?? "";
      return new Response(
        JSON.stringify({
          subscription_id: "sub_cf_q3_001",
          subscription_session_id: "sess_cf_q3_001",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    try {
      const cf = new CashfreeBillingProvider({
        mode: "cashfree",
        env: "sandbox",
        appId: "cf_app",
        secretKey: "cf_sec",
        webhookSecret: "cf_wh_sec",
        allowMock: false,
        appUrl: "http://localhost:3300",
      });
      const session = await cf.createSubscription({
        companyId,
        userId: testUserId,
        planName: "growth",
        interval: "monthly",
        paymentMethod: "upi",
        returnUrl: "/billing/checkout/return",
      });
      expect(seenVersion).toBe("2025-01-01");
      expect(session.providerMode).toBe("cashfree");
      expect(session.providerEnv).toBe("sandbox");
      expect(session.authSessionId).toBe("sess_cf_q3_001");
    } finally {
      globalThis.fetch = originalFetch;
    }

    // Activate via webhook with valid HMAC
    const prevSecret = process.env.CASHFREE_WEBHOOK_SECRET;
    process.env.CASHFREE_WEBHOOK_SECRET = "q3_webhook_test_secret";
    try {
      const ts = String(Math.floor(Date.now() / 1000));
      const actBody = JSON.stringify({
        event_id: `evt_q3_act_${Date.now()}`,
        type: "SUBSCRIPTION_ACTIVATED",
        data: {
          subscription: {
            subscription_id: started.subscriptionId,
            subscription_tags: {
              company_id: companyId,
              plan_name: "growth",
              interval: "monthly",
            },
          },
          payment: {
            payment_amount: "942.82",
            payment_method: "upi",
          },
        },
      });
      const sig = crypto
        .createHmac("sha256", "q3_webhook_test_secret")
        .update(ts + actBody)
        .digest("base64");

      // Invalid signature rejected with 401
      const badRes = await handleCashfreeWebhookEvent({
        rawBody: actBody,
        timestamp: ts,
        signature: "invalid_sig",
      });
      expect(badRes.status).toBe(401);

      const actRes = await handleCashfreeWebhookEvent({
        rawBody: actBody,
        timestamp: ts,
        signature: sig,
      });
      expect(actRes.status).toBe(200);

      // Replay must be idempotent
      const dupRes = await handleCashfreeWebhookEvent({
        rawBody: actBody,
        timestamp: ts,
        signature: sig,
      });
      expect(dupRes.body.duplicate).toBe(true);

      const subActive = await service.getSubscription(companyId);
      expect(subActive.status).toBe("active");

      // Pause & Resume AutoPay
      await service.manageSubscription(companyId, "PAUSE");
      const pausedEnt = await getEntitlements(companyId);
      expect(pausedEnt.status).toBe("paused");
      expect(pausedEnt.isWriteBlocked).toBe(true);

      await service.manageSubscription(companyId, "ACTIVATE");
      const resumedEnt = await getEntitlements(companyId);
      expect(resumedEnt.status).toBe("active");
      expect(resumedEnt.isWriteBlocked).toBe(false);

      // Payment failed -> past_due
      const failBody = JSON.stringify({
        event_id: `evt_q3_fail_${Date.now()}`,
        type: "PAYMENT_FAILED",
        data: {
          subscription: {
            subscription_tags: { company_id: companyId },
          },
        },
      });
      const failSig = crypto
        .createHmac("sha256", "q3_webhook_test_secret")
        .update(ts + failBody)
        .digest("base64");
      const failRes = await handleCashfreeWebhookEvent({
        rawBody: failBody,
        timestamp: ts,
        signature: failSig,
      });
      expect(failRes.status).toBe(200);
      const subPastDue = await service.getSubscription(companyId);
      expect(subPastDue.status).toBe("past_due");
    } finally {
      if (prevSecret === undefined) delete process.env.CASHFREE_WEBHOOK_SECRET;
      else process.env.CASHFREE_WEBHOOK_SECRET = prevSecret;
    }
  });
});
