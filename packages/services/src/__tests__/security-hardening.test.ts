import { describe, expect, it } from "vitest";
import { isSsrfSafeUrl } from "../security/ssrf";
import {
  computeAuditEntryHash,
  verifyAuditChain,
  type AuditLogEntry,
} from "../security/audit-chain";
import { validateFileSafety } from "../security/file-security";
import {
  getTenantPaymentConfig,
  saveTenantPaymentConfig,
} from "../payments/service";

describe("Phase W11: Security & Compliance Hardening Suite", () => {
  describe("SSRF Outbound Fetch Defense", () => {
    it("blocks local loopback addresses (127.0.0.1, localhost, ::1)", () => {
      expect(isSsrfSafeUrl("http://127.0.0.1:8080/admin").safe).toBe(false);
      expect(isSsrfSafeUrl("http://localhost:3000/api").safe).toBe(false);
      expect(isSsrfSafeUrl("http://[::1]:5432").safe).toBe(false);
    });

    it("blocks RFC 1918 private IPv4 networks (10.x, 172.16-31.x, 192.168.x)", () => {
      expect(isSsrfSafeUrl("http://10.0.0.5/internal").safe).toBe(false);
      expect(isSsrfSafeUrl("http://192.168.1.1/router").safe).toBe(false);
      expect(isSsrfSafeUrl("http://172.20.0.10/database").safe).toBe(false);
    });

    it("blocks cloud metadata service IP (169.254.169.254)", () => {
      expect(
        isSsrfSafeUrl(
          "http://169.254.169.254/latest/meta-data/iam/security-credentials",
        ).safe,
      ).toBe(false);
      expect(
        isSsrfSafeUrl("http://metadata.google.internal/computeMetadata/v1")
          .safe,
      ).toBe(false);
    });

    it("blocks dangerous non-HTTP URI schemes", () => {
      expect(isSsrfSafeUrl("file:///etc/passwd").safe).toBe(false);
      expect(isSsrfSafeUrl("gopher://127.0.0.1:6379").safe).toBe(false);
      expect(isSsrfSafeUrl("ftp://ftp.example.com").safe).toBe(false);
    });

    it("permits safe public outbound URLs", () => {
      expect(isSsrfSafeUrl("https://api.cashfree.com/pg/orders").safe).toBe(
        true,
      );
      expect(
        isSsrfSafeUrl("https://graph.facebook.com/v18.0/messages").safe,
      ).toBe(true);
      expect(isSsrfSafeUrl("https://api.resend.com/emails").safe).toBe(true);
    });
  });

  describe("Tamper-Evident Hash-Chained Audit Log", () => {
    const genesisHash = "GENESIS_HASH_00000000000000000000000000000000";

    const createEntry = (
      id: string,
      prevHash: string,
      action: string,
      changes: Record<string, unknown>,
    ): AuditLogEntry => {
      const base = {
        id,
        companyId: "comp-sec-1",
        userId: "usr-admin-1",
        action,
        entityType: "voucher",
        entityId: "v-001",
        timestamp: "2026-11-13T12:00:00Z",
        changes,
      };
      const currentHash = computeAuditEntryHash(prevHash, base);
      return {
        ...base,
        previousHash: prevHash,
        currentHash,
      };
    };

    it("verifies authentic audit log chain successfully", () => {
      const entry1 = createEntry("log_1", genesisHash, "voucher_created", {
        total: "5310.00",
      });
      const entry2 = createEntry(
        "log_2",
        entry1.currentHash,
        "payment_link_created",
        { linkId: "cf_123" },
      );
      const entry3 = createEntry(
        "log_3",
        entry2.currentHash,
        "payment_settled",
        { amount: "5310.00" },
      );

      const result = verifyAuditChain([entry1, entry2, entry3]);
      expect(result.valid).toBe(true);
    });

    it("detects modification of data within an audit entry", () => {
      const entry1 = createEntry("log_1", genesisHash, "voucher_created", {
        total: "5310.00",
      });
      const entry2 = createEntry(
        "log_2",
        entry1.currentHash,
        "payment_link_created",
        { linkId: "cf_123" },
      );

      // Malicious modification of historical changes
      entry1.changes["total"] = "100.00";

      const result = verifyAuditChain([entry1, entry2]);
      expect(result.valid).toBe(false);
      expect(result.tamperedIndex).toBe(0);
      expect(result.reason).toMatch(/modified or forged/i);
    });

    it("detects broken hash pointer link between entries", () => {
      const entry1 = createEntry("log_1", genesisHash, "voucher_created", {
        total: "5000",
      });
      const entry2 = createEntry(
        "log_2",
        "FORGED_PREVIOUS_HASH_1234567890",
        "payment_settled",
        { total: "5000" },
      );

      const result = verifyAuditChain([entry1, entry2]);
      expect(result.valid).toBe(false);
      expect(result.tamperedIndex).toBe(1);
      expect(result.reason).toMatch(/Hash pointer broken/i);
    });
  });

  describe("File Upload Magic Bytes & Security Caps", () => {
    it("accepts valid JPEG by magic bytes FF D8 FF", () => {
      const jpegBuffer = new Uint8Array([
        0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
      ]);
      const res = validateFileSafety(jpegBuffer, "invoice_scan.jpg");
      expect(res.valid).toBe(true);
      expect(res.mimeType).toBe("image/jpeg");
    });

    it("accepts valid PNG by magic bytes 89 50 4E 47", () => {
      const pngBuffer = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);
      const res = validateFileSafety(pngBuffer, "receipt.png");
      expect(res.valid).toBe(true);
      expect(res.mimeType).toBe("image/png");
    });

    it("accepts valid PDF by magic bytes %PDF (25 50 44 46)", () => {
      const pdfBuffer = new Uint8Array([
        0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37,
      ]);
      const res = validateFileSafety(pdfBuffer, "contract.pdf");
      expect(res.valid).toBe(true);
      expect(res.mimeType).toBe("application/pdf");
    });

    it("rejects executable or script files disguised with png extension", () => {
      // Fake PNG that actually contains plain text or bash script
      const fakePngBuffer = new TextEncoder().encode("#!/bin/bash\nrm -rf /");
      const res = validateFileSafety(fakePngBuffer, "malware.png");
      expect(res.valid).toBe(false);
      expect(res.error).toMatch(/Invalid file signature/i);
    });

    it("blocks SVG files to eliminate SVG-based stored XSS vectors", () => {
      const svgBuffer = new TextEncoder().encode(
        "<svg><script>alert(1)</script></svg>",
      );
      const res = validateFileSafety(svgBuffer, "logo.svg");
      expect(res.valid).toBe(false);
      expect(res.error).toMatch(/prohibited for security reasons/i);
    });

    it("rejects files exceeding 5 MB limit", () => {
      const hugeBuffer = new Uint8Array(6 * 1024 * 1024); // 6 MB
      const res = validateFileSafety(hugeBuffer, "huge_file.pdf");
      expect(res.valid).toBe(false);
      expect(res.error).toMatch(/exceeds the 5 MB security limit/i);
    });
  });

  describe("Secret Isolation & Client Non-Leakage", () => {
    it("never returns raw secrets in getTenantPaymentConfig", async () => {
      const companyId = "company-secret-check";
      const rawSecret = "cf_sec_super_confidential_api_secret_key_123456";

      await saveTenantPaymentConfig(companyId, {
        appId: "cf_app_999",
        secretKey: rawSecret,
        environment: "production",
        enabled: true,
        autoReconcile: true,
      });

      const maskedConfig = getTenantPaymentConfig(companyId);

      // Verify maskedConfig does NOT contain the full secret
      expect(maskedConfig.maskedSecretKey).not.toContain(rawSecret);
      expect(maskedConfig.maskedSecretKey).toBe("cf_sec_••••3456");
      expect(JSON.stringify(maskedConfig)).not.toContain(rawSecret);
    });
  });
});
