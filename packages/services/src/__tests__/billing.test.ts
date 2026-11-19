import { beforeAll, describe, expect, it } from "vitest";
import { createSql } from "@indisoftpro/db";
import { createBillingService } from "../billing/service";
import { MockBillingProvider } from "../billing/provider";
import {
  getEntitlements,
  requireFeature,
  requireWithinLimit,
} from "../billing/entitlements";

describe("Billing Service & Entitlements", () => {
  const service = createBillingService();
  const testCompanyId = "00000000-0000-0000-0000-000000000001";
  const testUserId = "user_test_billing";

  beforeAll(async () => {
    const sql = createSql();
    await sql`
      CREATE TABLE IF NOT EXISTS plan (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS plan_price (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        plan_id UUID NOT NULL REFERENCES plan(id) ON DELETE CASCADE,
        interval TEXT NOT NULL,
        amount NUMERIC(18,2) NOT NULL,
        currency TEXT NOT NULL DEFAULT 'INR',
        is_tax_inclusive BOOLEAN NOT NULL DEFAULT FALSE,
        cashfree_plan_id TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS subscription (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        company_id UUID NOT NULL,
        plan_id UUID NOT NULL REFERENCES plan(id),
        interval TEXT NOT NULL DEFAULT 'monthly',
        status TEXT NOT NULL DEFAULT 'trialing',
        trial_ends_at TIMESTAMP,
        current_period_start TIMESTAMP,
        current_period_end TIMESTAMP,
        cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
        cashfree_subscription_id TEXT,
        cashfree_customer_id TEXT,
        grace_ends_at TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS billing_invoice (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        company_id UUID NOT NULL,
        invoice_number TEXT NOT NULL UNIQUE,
        amount TEXT NOT NULL,
        tax_amount TEXT NOT NULL DEFAULT '0.00',
        status TEXT NOT NULL DEFAULT 'paid',
        paid_at TIMESTAMP,
        period_start TEXT,
        period_end TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS billing_event (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        provider_event_id TEXT NOT NULL UNIQUE,
        event_type TEXT NOT NULL,
        raw_payload JSONB NOT NULL,
        received_at TIMESTAMP NOT NULL DEFAULT NOW(),
        processed_at TIMESTAMP,
        result TEXT
      );
    `;

    const plans = [
      { name: "starter", displayName: "Starter Plan" },
      { name: "growth", displayName: "Growth Plan" },
      { name: "pro", displayName: "Business Pro Plan" },
      { name: "enterprise", displayName: "Enterprise Plan" },
    ];

    for (const p of plans) {
      await sql`
        INSERT INTO plan (name, display_name)
        VALUES (${p.name}, ${p.displayName})
        ON CONFLICT (name) DO UPDATE SET display_name = EXCLUDED.display_name;
      `;
    }

    await sql`DELETE FROM billing_invoice WHERE company_id = ${testCompanyId};`;
    await sql`DELETE FROM subscription WHERE company_id = ${testCompanyId};`;
  });

  it("provisions a 14-day trial when no subscription exists", async () => {
    const sub = await service.getSubscription(testCompanyId);
    expect(sub).toBeDefined();
    expect(sub.companyId).toBe(testCompanyId);
    expect(sub.status).toBe("trialing");
    expect(sub.trialDaysLeft).toBeGreaterThanOrEqual(13);
  });

  it("creates checkout session and updates subscription status", async () => {
    const res = await service.startCheckout({
      companyId: testCompanyId,
      userId: testUserId,
      planName: "pro",
      interval: "monthly",
      paymentMethod: "upi",
      upiId: "billing@okhdfcbank",
      returnUrl: "http://localhost:3400/billing",
    });

    expect(res.ok).toBe(true);
    expect(res.subscriptionId).toContain("sub_mock_");
    expect(res.status).toBe("active");

    const sub = await service.getSubscription(testCompanyId);
    expect(sub.status).toBe("active");
    expect(sub.planName).toBe("pro");
  });

  it("lists generated billing invoices", async () => {
    const invoices = await service.listInvoices(testCompanyId);
    expect(invoices.length).toBeGreaterThanOrEqual(1);
    expect(invoices[0]!.amount).toBe("3999.00");
    expect(invoices[0]!.status).toBe("paid");
  });

  it("cancels subscription at period end", async () => {
    const success = await service.cancelSubscription(testCompanyId);
    expect(success).toBe(true);

    const sub = await service.getSubscription(testCompanyId);
    expect(sub.cancelAtPeriodEnd).toBe(true);
  });

  it("checks entitlements and features", async () => {
    const ent = await getEntitlements(testCompanyId);
    expect(ent.isReadOnly).toBe(false);
    expect(ent.features.basic_accounting).toBe(true);
    expect(ent.features.ai_assistant).toBe(true);

    // Should not throw for entitled features
    await expect(
      requireFeature(testCompanyId, "ai_assistant"),
    ).resolves.not.toThrow();

    // Should not throw within limits
    await expect(
      requireWithinLimit(testCompanyId, "max_entries_per_month", 50, 1),
    ).resolves.not.toThrow();
  });

  it("verifies webhook HMAC signatures and rejects tampered signatures", () => {
    const provider = new MockBillingProvider();
    const timestamp = String(Math.floor(Date.now() / 1000));
    const rawBody = JSON.stringify({
      event: "SUBSCRIPTION_CHARGED",
      amount: 1999,
    });

    const validSig = provider.generateTestSignature(timestamp, rawBody);
    expect(provider.verifyWebhookSignature(timestamp, rawBody, validSig)).toBe(
      true,
    );

    // Tampered body
    const tamperedBody = JSON.stringify({
      event: "SUBSCRIPTION_CHARGED",
      amount: 1,
    });
    expect(
      provider.verifyWebhookSignature(timestamp, tamperedBody, validSig),
    ).toBe(false);

    // Old timestamp outside 5-minute replay window
    const oldTimestamp = String(Math.floor(Date.now() / 1000) - 400);
    const oldSig = provider.generateTestSignature(oldTimestamp, rawBody);
    expect(provider.verifyWebhookSignature(oldTimestamp, rawBody, oldSig)).toBe(
      false,
    );
  });
});
