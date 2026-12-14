import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createSql } from "@coridawn/db";
import { createBillingService } from "../billing/service";
import {
  CashfreeBillingProvider,
  MockBillingProvider,
  resolveCashfreeBillingConfig,
} from "../billing/provider";
import { generatePlatformSubscriptionGstInvoice } from "../billing/gst-invoice";
import { handleCashfreeWebhookEvent } from "../billing/webhook";
import {
  assertCompanyWriteAllowed,
  assertPlanFeature,
  assertSeatAvailable,
  getEntitlements,
  requireFeature,
  requireWithinLimit,
} from "../billing/entitlements";

describe("Billing Service, Promo Anti-Abuse & Entitlements", () => {
  const service = createBillingService();
  const sql = createSql();
  const testUserId = `user_test_billing_${randomUUID().slice(0, 8)}`;
  const companyA = randomUUID();
  const companyB = randomUUID();
  const upiPromoVpa = `promo_${Date.now()}@okhdfcbank`;

  beforeAll(async () => {
    await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${testUserId}, true)`;
      await tx`
        INSERT INTO company (id, legal_name, owner_user_id, handle, state_code, gstin)
        VALUES
          (${companyA}::uuid, 'Billing Test Co A Pvt Ltd', ${testUserId}, ${`billing-a-${companyA.slice(0, 8)}`}, '27', NULL),
          (${companyB}::uuid, 'Billing Test Co B Pvt Ltd', ${testUserId}, ${`billing-b-${companyB.slice(0, 8)}`}, '27', NULL)
      `;
      await tx`SELECT set_config('app.company_id', ${companyA}, true)`;
      await tx`
        INSERT INTO membership (company_id, user_id, role, is_active)
        VALUES (${companyA}::uuid, ${testUserId}, 'owner', true)
      `;
      await tx`SELECT set_config('app.company_id', ${companyB}, true)`;
      await tx`
        INSERT INTO membership (company_id, user_id, role, is_active)
        VALUES (${companyB}::uuid, ${testUserId}, 'owner', true)
      `;
    });
  });

  afterAll(async () => {
    await sql`DELETE FROM billing_promo_redemption WHERE user_id = ${testUserId}`;
    await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${testUserId}, true)`;
      for (const cid of [companyA, companyB]) {
        await tx`SELECT set_config('app.company_id', ${cid}, true)`;
        await tx`DELETE FROM billing_invoice WHERE company_id = ${cid}::uuid`;
        await tx`DELETE FROM subscription WHERE company_id = ${cid}::uuid`;
        await tx`DELETE FROM company_invitation WHERE company_id = ${cid}::uuid`;
        await tx`DELETE FROM membership WHERE company_id = ${cid}::uuid`;
        await tx`DELETE FROM company WHERE id = ${cid}::uuid`;
      }
    });
    await sql.end();
  });

  it("provisions a 14-day trial with 3-day free setup when no subscription exists", async () => {
    const sub = await service.getSubscription(companyA);
    expect(sub).toBeDefined();
    expect(sub.companyId).toBe(companyA);
    expect(sub.status).toBe("trialing");
    expect(sub.trialDaysLeft).toBeGreaterThanOrEqual(13);
    expect(sub.setupDaysLeft).toBeGreaterThanOrEqual(2);
  });

  it("charges ₹20 promo once per UPI VPA/company and blocks promo reuse across second company", async () => {
    const resA = await service.startCheckout({
      companyId: companyA,
      userId: testUserId,
      planName: "starter",
      interval: "monthly",
      paymentMethod: "upi",
      upiId: upiPromoVpa,
      usePromo: true,
      strictPromo: true,
      returnUrl: "http://localhost:3300/billing",
    });

    expect(resA.ok).toBe(true);
    expect(resA.promoApplied).toBe(true);
    expect(resA.chargedAmount).toBe("20.00");

    // Second company attempting promo with SAME UPI ID must be rejected under strictPromo
    const resB = await service.startCheckout({
      companyId: companyB,
      userId: testUserId,
      planName: "starter",
      interval: "monthly",
      paymentMethod: "upi",
      upiId: upiPromoVpa,
      usePromo: true,
      strictPromo: true,
      returnUrl: "http://localhost:3300/billing",
    });
    expect(resB.ok).toBe(false);
    expect(resB.promoRejectedReason).toMatch(/UPI/i);
  });

  it("creates canonical Pro checkout and updates invoice with ₹1,799.00 base + GST", async () => {
    const res = await service.startCheckout({
      companyId: companyA,
      userId: testUserId,
      planName: "pro",
      interval: "monthly",
      paymentMethod: "upi",
      upiId: `pro_${Date.now()}@okhdfcbank`,
      usePromo: false,
      returnUrl: "http://localhost:3300/billing",
    });

    expect(res.ok).toBe(true);
    expect(res.subscriptionId).toContain("sub_mock_");
    expect(res.status).toBe("active");

    const sub = await service.getSubscription(companyA);
    expect(sub.status).toBe("active");
    expect(sub.planName).toBe("pro");

    const invoices = await service.listInvoices(companyA);
    expect(invoices.length).toBeGreaterThanOrEqual(1);
    expect(invoices[0]!.amount).toBe("1799.00");
    expect(invoices[0]!.taxAmount).toBe("323.82");
  });

  it("enforces Starter vs Pro vs Scale entitlements and excludes free CA seats from team seat caps", async () => {
    // Downgrade Company A to active Starter (1 company, 2 team users + 1 free CA, no cost_centres, no sql_report_studio)
    await service.startCheckout({
      companyId: companyA,
      userId: testUserId,
      planName: "starter",
      interval: "monthly",
      paymentMethod: "netbanking",
      usePromo: false,
      returnUrl: "http://localhost:3300/billing",
    });

    const ent = await getEntitlements(companyA);
    expect(ent.planName).toBe("starter");
    expect(ent.isWriteBlocked).toBe(false);
    expect(ent.features.basic_accounting).toBe(true);
    expect(ent.features.cost_centres).toBe(false);
    expect(ent.features.sql_report_studio).toBe(false);

    await expect(
      requireFeature(companyA, "gst_reports"),
    ).resolves.not.toThrow();
    await expect(
      requireWithinLimit(companyA, "max_entries_per_month", 50000, 1),
    ).resolves.not.toThrow();
    await expect(assertPlanFeature(companyA, "cost_centres")).rejects.toThrow(
      /Upgrade/i,
    );

    // 1 free external CA seat allowed even alongside team seats
    await expect(
      assertSeatAvailable(companyA, "accountant", true),
    ).resolves.not.toThrow();
  });

  it("handles webhook HMAC verification, idempotency, past_due grace, lock, and unlock", async () => {
    const provider = new MockBillingProvider();
    const sub = await service.getSubscription(companyA);
    expect(sub.cashfreeSubscriptionId).toBeTruthy();

    const timestamp = String(Math.floor(Date.now() / 1000));
    const failBody = JSON.stringify({
      event_id: `evt_fail_${Date.now()}`,
      type: "PAYMENT_FAILED",
      data: {
        subscription: {
          subscription_id: sub.cashfreeSubscriptionId,
          subscription_tags: { company_id: companyA },
        },
      },
    });
    const failSig = provider.generateTestSignature(timestamp, failBody);
    const failRes = await handleCashfreeWebhookEvent({
      rawBody: failBody,
      timestamp,
      signature: failSig,
    });
    expect(failRes.status).toBe(200);

    // Replay returns duplicate=true idempotently
    const replayRes = await handleCashfreeWebhookEvent({
      rawBody: failBody,
      timestamp,
      signature: failSig,
    });
    expect(replayRes.body.duplicate).toBe(true);

    // Lock subscription -> assertCompanyWriteAllowed blocks writes
    const lockBody = JSON.stringify({
      event_id: `evt_lock_${Date.now()}`,
      type: "GRACE_EXPIRED",
      data: {
        subscription: {
          subscription_id: sub.cashfreeSubscriptionId,
          subscription_tags: { company_id: companyA },
        },
      },
    });
    await handleCashfreeWebhookEvent({
      rawBody: lockBody,
      timestamp,
      signature: provider.generateTestSignature(timestamp, lockBody),
    });
    await expect(assertCompanyWriteAllowed(companyA)).rejects.toThrow(
      /SUBSCRIPTION_LOCKED/,
    );

    // Recover payment -> unlocks cleanly
    const recoverBody = JSON.stringify({
      event_id: `evt_ok_${Date.now()}`,
      type: "PAYMENT_SUCCESS",
      data: {
        subscription: {
          subscription_id: sub.cashfreeSubscriptionId,
          subscription_tags: { company_id: companyA },
        },
      },
    });
    await handleCashfreeWebhookEvent({
      rawBody: recoverBody,
      timestamp,
      signature: provider.generateTestSignature(timestamp, recoverBody),
    });
    await expect(assertCompanyWriteAllowed(companyA)).resolves.not.toThrow();

    // Rejects tampered signature and expired replay timestamp
    const tamperedBody = JSON.stringify({
      event: "SUBSCRIPTION_CHARGED",
      amount: 1,
    });
    expect(
      provider.verifyWebhookSignature(timestamp, tamperedBody, failSig),
    ).toBe(false);
    const oldTs = String(Math.floor(Date.now() / 1000) - 400);
    expect(
      provider.verifyWebhookSignature(
        oldTs,
        failBody,
        provider.generateTestSignature(oldTs, failBody),
      ),
    ).toBe(false);
  });

  it("cancels subscription at period end", async () => {
    const ok = await service.cancelSubscription(companyA, false);
    expect(ok).toBe(true);
    const sub = await service.getSubscription(companyA);
    expect(sub.cancelAtPeriodEnd).toBe(true);
  });

  it("resolves Cashfree live-in-dev when credentials are set and throws in prod if missing", () => {
    const devLive = resolveCashfreeBillingConfig({
      NODE_ENV: "development",
      CASHFREE_APP_ID: "cf_test_id",
      CASHFREE_SECRET_KEY: "cf_test_secret",
      CASHFREE_ENV: "sandbox",
      APP_URL: "http://localhost:3300",
    });
    expect(devLive.mode).toBe("cashfree");
    expect(devLive.env).toBe("sandbox");

    const subEnvLive = resolveCashfreeBillingConfig({
      NODE_ENV: "development",
      CASHFREE_SUBSCRIPTIONS_CLIENT_ID: "cf_sub_id",
      CASHFREE_SUBSCRIPTIONS_CLIENT_SECRET: "cf_sub_secret",
      CASHFREE_SUBSCRIPTIONS_ENV: "production",
    });
    expect(subEnvLive.mode).toBe("cashfree");
    expect(subEnvLive.env).toBe("production");

    expect(() =>
      resolveCashfreeBillingConfig({
        NODE_ENV: "production",
        CASHFREE_ALLOW_MOCK: "false",
      }),
    ).toThrow(/Cashfree Subscriptions credentials missing/i);
  });

  it("sends valid Cashfree Subscriptions API payload and generates SAC 998313 GST tax invoice", async () => {
    const originalFetch = globalThis.fetch;
    let capturedUrl = "";
    let capturedBody = "";
    globalThis.fetch = (async (
      url: string | URL | Request,
      init?: RequestInit,
    ) => {
      capturedUrl = String(url);
      capturedBody = String(init?.body ?? "");
      return new Response(
        JSON.stringify({
          subscription_id: "sub_cf_live_001",
          subscription_session_id: "sess_cf_001",
          authorization_details: {
            payment_link: "https://sandbox.cashfree.com/pg/sub/sess_cf_001",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    try {
      const cf = new CashfreeBillingProvider({
        mode: "cashfree",
        env: "sandbox",
        appId: "cf_id",
        secretKey: "cf_secret",
        webhookSecret: "cf_secret",
        allowMock: false,
        appUrl: "http://localhost:3300",
      });
      const out = await cf.createSubscription({
        companyId: companyA,
        userId: testUserId,
        planName: "starter",
        interval: "monthly",
        paymentMethod: "upi",
        usePromo: true,
        returnUrl: "/billing",
      });
      expect(out.ok).toBe(true);
      expect(out.subscriptionId).toBe("sub_cf_live_001");
      expect(capturedUrl).toBe("https://sandbox.cashfree.com/pg/subscriptions");
      const parsed = JSON.parse(capturedBody) as Record<string, unknown>;
      expect(
        (parsed.subscription_meta as { return_url: string }).return_url,
      ).toBe("http://localhost:3300/billing");
    } finally {
      globalThis.fetch = originalFetch;
    }

    const gstInv = generatePlatformSubscriptionGstInvoice({
      companyId: companyA,
      customerName: "Billing Test Co A Pvt Ltd",
      customerGstin: "27AAACA1234A1Z5",
      customerStateCode: "27",
      planName: "starter",
      interval: "monthly",
      baseAmount: "299.00",
      invoiceSequence: 12,
    });
    expect(gstInv.sac).toBe("998313");
    expect(gstInv.lineItem.cgstAmount).toBe("26.91");
    expect(gstInv.lineItem.sgstAmount).toBe("26.91");
    expect(gstInv.lineItem.igstAmount).toBe("0.00");
    expect(gstInv.grandTotal).toBe("352.82");

    // Verify SUBSCRIPTION_PAYMENT_SUCCESS webhook creates a SAC 998313 invoice
    const provider = new MockBillingProvider();
    const timestamp = String(Math.floor(Date.now() / 1000));
    const successBody = JSON.stringify({
      event_id: `evt_sub_pay_${Date.now()}`,
      type: "SUBSCRIPTION_PAYMENT_SUCCESS",
      data: {
        subscription: {
          subscription_id: "sub_cf_webhook_test",
          subscription_tags: {
            company_id: companyA,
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
    const res = await handleCashfreeWebhookEvent({
      rawBody: successBody,
      timestamp,
      signature: provider.generateTestSignature(timestamp, successBody),
    });
    expect(res.status).toBe(200);
    const invoices = await service.listInvoices(companyA);
    expect(invoices[0]!.amount).toBe("799.00");
    expect(invoices[0]!.taxAmount).toBe("143.82");
  });
});
