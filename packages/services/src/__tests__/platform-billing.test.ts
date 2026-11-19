import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  CashfreeBillingProvider,
  MockBillingProvider,
} from "../billing/provider";
import {
  evaluateDunningState,
  transitionDunningState,
} from "../billing/dunning";
import { generatePlatformSubscriptionGstInvoice } from "../billing/gst-invoice";
import { calculateProration } from "../billing/proration";

describe("Phase W9: Platform Subscription Billing Suite", () => {
  const provider = new MockBillingProvider();

  describe("Dunning & Grace Period State Machine", () => {
    it("recognizes active subscription in good standing as full access", () => {
      const state = evaluateDunningState({
        status: "active",
        trialEndsAt: null,
        graceEndsAt: null,
      });

      expect(state.status).toBe("active");
      expect(state.isReadOnly).toBe(false);
      expect(state.isLocked).toBe(false);
      expect(state.dunningNotice).toBeNull();
    });

    it("allows full access during active 14-day trial", () => {
      const futureTrial = new Date(
        Date.now() + 10 * 24 * 60 * 60 * 1000,
      ).toISOString();
      const state = evaluateDunningState({
        status: "trialing",
        trialEndsAt: futureTrial,
        graceEndsAt: null,
      });

      expect(state.status).toBe("trialing");
      expect(state.isReadOnly).toBe(false);
      expect(state.isLocked).toBe(false);
    });

    it("transitions expired trial to read-only mode with 7-day grace period", () => {
      const pastTrial = new Date(
        Date.now() - 1 * 24 * 60 * 60 * 1000,
      ).toISOString();
      const state = evaluateDunningState({
        status: "trialing",
        trialEndsAt: pastTrial,
        graceEndsAt: null,
      });

      expect(state.status).toBe("past_due");
      expect(state.isReadOnly).toBe(true);
      expect(state.isLocked).toBe(false);
      expect(state.graceEndsAt).not.toBeNull();
      expect(state.dunningNotice).toMatch(
        /read-only mode during 7-day grace period/i,
      );
    });

    it("locks account when grace period expires", () => {
      const pastGrace = new Date(
        Date.now() - 2 * 24 * 60 * 60 * 1000,
      ).toISOString();
      const state = evaluateDunningState({
        status: "past_due",
        trialEndsAt: null,
        graceEndsAt: pastGrace,
      });

      expect(state.status).toBe("expired");
      expect(state.isReadOnly).toBe(true);
      expect(state.isLocked).toBe(true);
      expect(state.dunningNotice).toMatch(/Grace period expired/i);
    });

    it("handles state transitions cleanly via transition reducer", () => {
      const baseNow = new Date("2026-11-13T12:00:00Z");

      // Payment failed -> past_due with 7 days grace
      const failed = transitionDunningState(
        "active",
        "PAYMENT_FAILED",
        baseNow,
      );
      expect(failed.status).toBe("past_due");
      expect(new Date(failed.graceEndsAt!).getTime() - baseNow.getTime()).toBe(
        7 * 24 * 60 * 60 * 1000,
      );

      // Payment recovered -> back to active
      const recovered = transitionDunningState(
        "past_due",
        "PAYMENT_RECOVERED",
        baseNow,
      );
      expect(recovered.status).toBe("active");
      expect(recovered.graceEndsAt).toBeNull();

      // Grace expired -> expired
      const expired = transitionDunningState(
        "past_due",
        "GRACE_EXPIRED",
        baseNow,
      );
      expect(expired.status).toBe("expired");
    });
  });

  describe("Platform GST Tax Invoices (SAC 998313)", () => {
    it("generates compliant intra-state GST invoice with CGST 9% + SGST 9% for Maharashtra (27)", () => {
      const invoice = generatePlatformSubscriptionGstInvoice({
        companyId: "comp-123",
        customerName: "Sharma Textiles Pvt Ltd",
        customerGstin: "27AABCS1429B1ZB",
        customerStateCode: "27", // Maharashtra -> Intra-state
        planName: "pro",
        interval: "monthly",
        baseAmount: "3999.00",
        invoiceSequence: 1,
      });

      expect(invoice.invoiceNumber).toBe("ISP/26-27/0001");
      expect(invoice.sac).toBe("998313");
      expect(invoice.supplier.gstin).toBe("27AABCI1234F1Z5");
      expect(invoice.recipient.isB2b).toBe(true);
      expect(invoice.recipient.gstin).toBe("27AABCS1429B1ZB");

      // Tax calculations
      expect(invoice.lineItem.cgstRate).toBe(9);
      expect(invoice.lineItem.sgstRate).toBe(9);
      expect(invoice.lineItem.igstRate).toBe(0);
      expect(invoice.lineItem.cgstAmount).toBe("359.91"); // 9% of 3999
      expect(invoice.lineItem.sgstAmount).toBe("359.91"); // 9% of 3999
      expect(invoice.totalTax).toBe("719.82");
      expect(invoice.grandTotal).toBe("4718.82");
    });

    it("generates compliant inter-state GST invoice with IGST 18% for other states (e.g. Delhi 07)", () => {
      const invoice = generatePlatformSubscriptionGstInvoice({
        companyId: "comp-456",
        customerName: "Delhi Retailers Association",
        customerGstin: "07AAACD1111A1Z1",
        customerStateCode: "07", // Delhi -> Inter-state
        planName: "growth",
        interval: "yearly",
        baseAmount: "19999.00",
        invoiceSequence: 42,
      });

      expect(invoice.invoiceNumber).toBe("ISP/26-27/0042");
      expect(invoice.lineItem.cgstRate).toBe(0);
      expect(invoice.lineItem.sgstRate).toBe(0);
      expect(invoice.lineItem.igstRate).toBe(18);
      expect(invoice.lineItem.igstAmount).toBe("3599.82"); // 18% of 19999
      expect(invoice.grandTotal).toBe("23598.82");
    });

    it("supports B2C subscribers without GSTIN", () => {
      const invoice = generatePlatformSubscriptionGstInvoice({
        companyId: "comp-789",
        customerName: "Pooja Verma",
        customerGstin: null,
        customerStateCode: "27",
        planName: "starter",
        interval: "monthly",
        baseAmount: "999.00",
        invoiceSequence: 105,
      });

      expect(invoice.recipient.isB2b).toBe(false);
      expect(invoice.recipient.gstin).toBeNull();
      expect(invoice.grandTotal).toBe("1178.82"); // 999 + 18% tax
    });
  });

  describe("Proration & Plan Changes", () => {
    it("calculates exact credit when upgrading halfway through a 30-day billing period", () => {
      const periodStart = new Date("2026-11-01T00:00:00Z");
      const periodEnd = new Date("2026-11-30T23:59:59Z");
      const changeDate = new Date("2026-11-16T00:00:00Z"); // Exactly 15 days remaining

      const proration = calculateProration({
        currentPlanAmount: "1999.00",
        newPlanAmount: "3999.00",
        periodStart,
        periodEnd,
        changeDate,
      });

      expect(proration.totalDaysInPeriod).toBe(30);
      expect(proration.remainingDays).toBe(15);
      expect(proration.unusedCredit).toBe("999.50"); // 1999 * (15/30)
      expect(proration.netPayable).toBe("2999.50"); // 3999 - 999.50
      expect(proration.immediateChargeRequired).toBe(true);
    });

    it("clamps net payable to 0 when unused credit exceeds the new plan charge", () => {
      const periodStart = new Date("2026-11-01T00:00:00Z");
      const periodEnd = new Date("2026-11-30T23:59:59Z");
      const changeDate = new Date("2026-11-05T00:00:00Z"); // 26 days left

      const proration = calculateProration({
        currentPlanAmount: "3999.00",
        newPlanAmount: "999.00",
        periodStart,
        periodEnd,
        changeDate,
      });

      expect(Number(proration.unusedCredit)).toBeGreaterThan(999);
      expect(proration.netPayable).toBe("0.00");
      expect(proration.immediateChargeRequired).toBe(false);
    });
  });

  describe("Provider Webhook Verification", () => {
    it("verifies webhook signature using timingSafeEqual", () => {
      const timestamp = `${Math.floor(Date.now() / 1000)}`;
      const rawBody = JSON.stringify({
        event: "SUBSCRIPTION_ACTIVATED",
        data: { subscription: { subscription_id: "sub_123" } },
      });
      const sig = provider.generateTestSignature(timestamp, rawBody);

      expect(provider.verifyWebhookSignature(timestamp, rawBody, sig)).toBe(
        true,
      );
    });

    it("rejects webhook signature with expired timestamp (> 300s)", () => {
      const staleTimestamp = `${Math.floor(Date.now() / 1000) - 600}`;
      const rawBody = JSON.stringify({ event: "SUBSCRIPTION_ACTIVATED" });
      const sig = provider.generateTestSignature(staleTimestamp, rawBody);

      expect(
        provider.verifyWebhookSignature(staleTimestamp, rawBody, sig),
      ).toBe(false);
    });

    it("verifies CashfreeBillingProvider HMAC-SHA256 webhook signature only with (timestamp, rawBody, signature) order", () => {
      const prevSecret = process.env.CASHFREE_SECRET_KEY;
      process.env.CASHFREE_SECRET_KEY = "test_cf_webhook_secret_v7";
      try {
        const cfProvider = new CashfreeBillingProvider();
        const timestamp = `${Math.floor(Date.now() / 1000)}`;
        const rawBody = JSON.stringify({
          type: "PAYMENT_SUCCESS",
          data: {
            subscription: { subscription_id: "sub_cf_99" },
            payment: { payment_amount: 3999 },
          },
        });
        const sig = crypto
          .createHmac("sha256", "test_cf_webhook_secret_v7")
          .update(timestamp + rawBody)
          .digest("base64");

        expect(cfProvider.verifyWebhookSignature(timestamp, rawBody, sig)).toBe(
          true,
        );
        // Old swapped bug order (rawBody, sig, timestamp) must be rejected cleanly
        expect(cfProvider.verifyWebhookSignature(rawBody, sig, timestamp)).toBe(
          false,
        );
        expect(
          cfProvider.verifyWebhookSignature(timestamp, rawBody + " ", sig),
        ).toBe(false);
      } finally {
        if (prevSecret === undefined) delete process.env.CASHFREE_SECRET_KEY;
        else process.env.CASHFREE_SECRET_KEY = prevSecret;
      }
    });
  });
});
