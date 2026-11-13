import crypto from "node:crypto";
import { describe, expect, it, beforeEach } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  generateSecurePaymentToken,
  maskSecret,
  verifyCashfreeWebhookSignature,
} from "../payments/crypto";
import {
  CashfreePgProvider,
  MockSandboxPaymentProvider,
  setTenantPaymentProvider,
} from "../payments/provider";
import {
  createVoucherPaymentLink,
  detectTdsDeduction,
  getPaymentLinkByToken,
  getTenantPaymentConfig,
  reconcileTenantPaymentWebhook,
  saveTenantPaymentConfig,
} from "../payments/service";

describe("Phase W8: Tenant Cashfree Payment Collection Suite", () => {
  const tenantSecret = "cf_sec_test_live_key_9876543210abcdef";
  const testCompanyId = "company-tenant-42";

  beforeEach(() => {
    setTenantPaymentProvider(new MockSandboxPaymentProvider());
  });

  describe("Security & Crypto Primitives", () => {
    it("generates a cryptographically secure token >= 128 bits (32 hex characters)", () => {
      const token = generateSecurePaymentToken();
      expect(token).toHaveLength(32);
      expect(/^[0-9a-f]{32}$/.test(token)).toBe(true);
    });

    it("encrypts and decrypts sensitive secrets using AES-256-GCM", () => {
      const plainSecret = "cf_sec_live_abcdef1234567890";
      const encrypted = encryptSecret(plainSecret);

      expect(encrypted).not.toEqual(plainSecret);
      expect(encrypted.split(".")).toHaveLength(3); // iv.authTag.ciphertext

      const decrypted = decryptSecret(encrypted);
      expect(decrypted).toEqual(plainSecret);
    });

    it("masks secrets for safe client UI display without leaking credentials", () => {
      expect(maskSecret("cf_sec_1234567890abcdef")).toBe("cf_sec_••••cdef");
      expect(maskSecret("short")).toBe("••••••••");
      expect(maskSecret("")).toBe("");
    });

    it("verifies authentic Cashfree webhook HMAC-SHA256 signature in constant time", () => {
      const rawBody = JSON.stringify({
        data: { link_id: "link_123", link_status: "PAID", link_amount: 5000 },
      });
      const timestamp = `${Date.now()}`;
      const computedSig = crypto
        .createHmac("sha256", tenantSecret)
        .update(`${timestamp}${rawBody}`)
        .digest("base64");

      const isValid = verifyCashfreeWebhookSignature(
        rawBody,
        timestamp,
        computedSig,
        tenantSecret,
      );
      expect(isValid).toBe(true);
    });

    it("rejects tampered or forged webhook signatures", () => {
      const rawBody = JSON.stringify({ data: { link_id: "link_123" } });
      const timestamp = `${Date.now()}`;
      const computedSig = crypto
        .createHmac("sha256", "wrong_secret_key")
        .update(`${timestamp}${rawBody}`)
        .digest("base64");

      const isValid = verifyCashfreeWebhookSignature(
        rawBody,
        timestamp,
        computedSig,
        tenantSecret,
      );
      expect(isValid).toBe(false);
    });

    it("rejects webhooks with timestamp older than replay attack threshold (> 5 min)", async () => {
      const rawBody = JSON.stringify({ data: { link_id: "link_old" } });
      const staleTimestamp = `${Date.now() - 10 * 60 * 1000}`; // 10 minutes ago
      const computedSig = crypto
        .createHmac("sha256", tenantSecret)
        .update(`${staleTimestamp}${rawBody}`)
        .digest("base64");

      await expect(
        reconcileTenantPaymentWebhook({
          rawBody,
          timestamp: staleTimestamp,
          signature: computedSig,
          tenantSecretKey: tenantSecret,
        }),
      ).rejects.toThrow(/replay attack protection/i);
    });
  });

  describe("Tenant Payment Configuration & Step-up Auth", () => {
    it("requires step-up authentication when changing credentials with requireStepUp flag", async () => {
      const result = await saveTenantPaymentConfig(
        testCompanyId,
        {
          appId: "app_12345",
          secretKey: tenantSecret,
          environment: "sandbox",
          enabled: true,
          autoReconcile: true,
        },
        { requireStepUp: true, stepUpVerified: false },
      );

      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/step-up authentication is required/i);
    });

    it("saves credentials and masks them when step-up is verified", async () => {
      const result = await saveTenantPaymentConfig(
        testCompanyId,
        {
          appId: "app_12345",
          secretKey: tenantSecret,
          environment: "sandbox",
          enabled: true,
          autoReconcile: true,
        },
        { requireStepUp: true, stepUpVerified: true },
      );

      expect(result.ok).toBe(true);
      const masked = getTenantPaymentConfig(testCompanyId);
      expect(masked.status).toBe("test_mode");
      expect(masked.maskedSecretKey).toBe("cf_sec_••••cdef");
      expect(masked.maskedSecretKey).not.toContain(tenantSecret);
    });
  });

  describe("Payment Link Creation & Pay Page Resolution", () => {
    it("creates server-side payment link with snapshot amount and token", async () => {
      const link = await createVoucherPaymentLink(testCompanyId, {
        companyId: testCompanyId,
        voucherId: "voucher_001",
        voucherNumber: "INV/26-27/0001",
        amount: "5310.00",
        customerName: "Sharma Electronics",
      });

      expect(link.token).toHaveLength(32);
      expect(link.amount).toBe("5310.00");
      expect(link.status).toBe("open");

      const resolved = getPaymentLinkByToken(link.token);
      expect(resolved).not.toBeNull();
      expect(resolved?.voucherNumber).toBe("INV/26-27/0001");
    });
  });

  describe("TDS Short-Pay Detection & Gateway Fee Accounting", () => {
    it("detects 2% TDS u/s 194C on contractors/services", () => {
      // Gross 50,000, 2% TDS = 1,000, Received = 49,000
      const tds = detectTdsDeduction("50000.00", "49000.00");
      expect(tds).not.toBeNull();
      expect(tds?.section).toBe("194C");
      expect(tds?.ratePercent).toBe(2.0);
      expect(tds?.tdsAmount).toBe("1000.00");
    });

    it("detects 10% TDS u/s 194J on professional fees", () => {
      // Gross 10,000, 10% TDS = 1,000, Received = 9,000
      const tds = detectTdsDeduction("10000.00", "9000.00");
      expect(tds).not.toBeNull();
      expect(tds?.section).toBe("194J");
      expect(tds?.ratePercent).toBe(10.0);
      expect(tds?.tdsAmount).toBe("1000.00");
    });

    it("returns null if payment matches or exceeds expected amount", () => {
      expect(detectTdsDeduction("10000.00", "10000.00")).toBeNull();
      expect(detectTdsDeduction("10000.00", "10500.00")).toBeNull();
    });
  });

  describe("Webhook Auto-Reconciliation & Mismatch Hold", () => {
    it("settles payment on exact amount match and calculates estimated MDR", async () => {
      const link = await createVoucherPaymentLink(testCompanyId, {
        companyId: testCompanyId,
        voucherId: "v_100",
        voucherNumber: "INV/26-27/0100",
        amount: "10000.00",
      });

      const rawBody = JSON.stringify({
        data: {
          link_id: link.externalLinkId,
          link_status: "PAID",
          link_amount: "10000.00",
        },
        event_time: "2026-11-13T12:00:00Z",
      });
      const timestamp = `${Date.now()}`;
      const sig = crypto
        .createHmac("sha256", tenantSecret)
        .update(`${timestamp}${rawBody}`)
        .digest("base64");

      const result = await reconcileTenantPaymentWebhook({
        rawBody,
        timestamp,
        signature: sig,
        tenantSecretKey: tenantSecret,
      });

      expect(result.status).toBe("settled");
      expect(result.gatewayFeeSuggested).toBeDefined();
      expect(result.gatewayFeeSuggested?.estimatedFee).toBe("195.00"); // 1.95% of 10,000
    });

    it("settles payment with TDS suggestion when customer deducts 2% TDS", async () => {
      const link = await createVoucherPaymentLink(testCompanyId, {
        companyId: testCompanyId,
        voucherId: "v_200",
        voucherNumber: "INV/26-27/0200",
        amount: "50000.00",
      });

      const rawBody = JSON.stringify({
        data: {
          link_id: link.externalLinkId,
          link_status: "PAID",
          link_amount: "49000.00", // Exactly 98% (2% TDS)
        },
        event_time: "2026-11-13T12:05:00Z",
      });
      const timestamp = `${Date.now()}`;
      const sig = crypto
        .createHmac("sha256", tenantSecret)
        .update(`${timestamp}${rawBody}`)
        .digest("base64");

      const result = await reconcileTenantPaymentWebhook({
        rawBody,
        timestamp,
        signature: sig,
        tenantSecretKey: tenantSecret,
      });

      expect(result.status).toBe("settled");
      expect(result.tdsSuggested).toBeDefined();
      expect(result.tdsSuggested?.section).toBe("194C");
      expect(result.tdsSuggested?.tdsAmount).toBe("1000.00");
    });

    it("places unexpected amount mismatch into mismatch_hold without auto-settling", async () => {
      const link = await createVoucherPaymentLink(testCompanyId, {
        companyId: testCompanyId,
        voucherId: "v_300",
        voucherNumber: "INV/26-27/0300",
        amount: "5000.00",
      });

      const rawBody = JSON.stringify({
        data: {
          link_id: link.externalLinkId,
          link_status: "PAID",
          link_amount: "2500.00", // Partial payment without policy
        },
        event_time: "2026-11-13T12:10:00Z",
      });
      const timestamp = `${Date.now()}`;
      const sig = crypto
        .createHmac("sha256", tenantSecret)
        .update(`${timestamp}${rawBody}`)
        .digest("base64");

      const result = await reconcileTenantPaymentWebhook({
        rawBody,
        timestamp,
        signature: sig,
        tenantSecretKey: tenantSecret,
      });

      expect(result.status).toBe("mismatch_hold");
      expect(result.message).toContain("Amount mismatch");
    });

    it("prevents double-settlement on duplicate webhook deliveries", async () => {
      const link = await createVoucherPaymentLink(testCompanyId, {
        companyId: testCompanyId,
        voucherId: "v_400",
        voucherNumber: "INV/26-27/0400",
        amount: "1500.00",
      });

      const rawBody = JSON.stringify({
        data: {
          link_id: link.externalLinkId,
          link_status: "PAID",
          link_amount: "1500.00",
        },
        event_time: "2026-11-13T12:15:00Z",
      });
      const timestamp = `${Date.now()}`;
      const sig = crypto
        .createHmac("sha256", tenantSecret)
        .update(`${timestamp}${rawBody}`)
        .digest("base64");

      const first = await reconcileTenantPaymentWebhook({
        rawBody,
        timestamp,
        signature: sig,
        tenantSecretKey: tenantSecret,
      });
      expect(first.status).toBe("settled");

      // Resend identical webhook
      const second = await reconcileTenantPaymentWebhook({
        rawBody,
        timestamp,
        signature: sig,
        tenantSecretKey: tenantSecret,
      });
      expect(second.status).toBe("duplicate");
    });
  });
});
