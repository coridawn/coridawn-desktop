import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  verifyMetaWebhookSignature,
  buildWhatsAppReminderPayload,
  sendWhatsAppMessage,
} from "../communication/whatsapp";
import {
  calculateSmsSegments,
  renderDltTemplate,
  validateDltParameters,
  sendDltSms,
  type DltTemplateConfig,
} from "../communication/sms-dlt";
import {
  generateInvoiceEmailHtml,
  sendInvoiceEmail,
} from "../communication/resend";
import {
  checkCustomerConsent,
  recordCustomerConsent,
} from "../communication/consent";
import {
  createFollowUpTask,
  listFollowUpTasks,
  updateFollowUpTaskStatus,
} from "../communication/tasks";
import {
  recordTimelineEvent,
  getVoucherTimeline,
} from "../communication/timeline";

describe("Communication & Follow-up Suite (W7)", () => {
  describe("Meta WhatsApp Cloud API Adapter", () => {
    const testSecret = "meta_app_secret_super_secure_key_123";
    const testPayload = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          id: "12345",
          changes: [
            { field: "messages", value: { messaging_product: "whatsapp" } },
          ],
        },
      ],
    });

    it("verifies authentic webhook signature correctly", () => {
      const hmac = crypto
        .createHmac("sha256", testSecret)
        .update(testPayload)
        .digest("hex");
      const signatureHeader = `sha256=${hmac}`;

      expect(
        verifyMetaWebhookSignature(testPayload, signatureHeader, testSecret),
      ).toBe(true);
    });

    it("rejects tampered webhook payload", () => {
      const hmac = crypto
        .createHmac("sha256", testSecret)
        .update(testPayload)
        .digest("hex");
      const signatureHeader = `sha256=${hmac}`;
      const tampered = `${testPayload} `;

      expect(
        verifyMetaWebhookSignature(tampered, signatureHeader, testSecret),
      ).toBe(false);
    });

    it("rejects signature signed with wrong secret", () => {
      const hmac = crypto
        .createHmac("sha256", "wrong_secret")
        .update(testPayload)
        .digest("hex");
      const signatureHeader = `sha256=${hmac}`;

      expect(
        verifyMetaWebhookSignature(testPayload, signatureHeader, testSecret),
      ).toBe(false);
    });

    it("builds compliant Meta template message with payment URL CTA", () => {
      const payload = buildWhatsAppReminderPayload({
        toPhone: "9876543210",
        customerName: "Rohan Sharma",
        voucherNumber: "INV/26-27/0042",
        amountDue: "14500.00",
        dueDate: "2026-11-20",
        paymentUrl: "https://pay.indisoftpro.com/pay/cf_lnk_12345",
        companyName: "Acme Logistics Ltd",
      });

      expect(payload.messaging_product).toBe("whatsapp");
      expect(payload.to).toBe("919876543210");
      expect(payload.template?.name).toBe("payment_reminder_v1");

      const bodyComp = payload.template?.components.find(
        (c) => c.type === "body",
      );
      expect(bodyComp).toBeDefined();
      expect(bodyComp?.parameters[0]?.text).toBe("Rohan Sharma");
      expect(bodyComp?.parameters[1]?.text).toBe("INV/26-27/0042");
      expect(bodyComp?.parameters[2]?.text).toBe("₹14500.00");

      const btnComp = payload.template?.components.find(
        (c) => c.type === "button",
      );
      expect(btnComp).toBeDefined();
      expect(btnComp?.parameters[0]?.text).toBe("pay/cf_lnk_12345");
    });

    it("dispatches sandbox mock when credentials are not configured", async () => {
      const payload = buildWhatsAppReminderPayload({
        toPhone: "9876543210",
        customerName: "Sharma ji",
        voucherNumber: "INV-001",
        amountDue: "5000.00",
        dueDate: null,
        companyName: "Test Co",
      });

      const res = await sendWhatsAppMessage(payload);
      expect(res.ok).toBe(true);
      expect(res.isSandboxMock).toBe(true);
      expect(res.messageId).toContain("wamid.mock_");
    });
  });

  describe("SMS TRAI DLT Adapter", () => {
    it("calculates GSM-7 segments accurately (160 single, 153 multi-part)", () => {
      const shortMsg =
        "Dear Customer, Invoice INV-001 for Rs 5000 is due on 2026-11-20.";
      const shortInfo = calculateSmsSegments(shortMsg);
      expect(shortInfo.isUnicode).toBe(false);
      expect(shortInfo.segmentCount).toBe(1);

      // 161 characters of GSM-7 text -> 2 segments (153 chars per segment in multi-part)
      const longMsg = "A".repeat(161);
      const longInfo = calculateSmsSegments(longMsg);
      expect(longInfo.isUnicode).toBe(false);
      expect(longInfo.segmentCount).toBe(2);
      expect(longInfo.maxCharsPerSegment).toBe(153);
    });

    it("calculates Unicode segments accurately (70 single, 67 multi-part)", () => {
      const hindiMsg =
        "प्रिय ग्राहक, आपका बिल ₹5000 बकाया है। कृपया भुगतान करें।";
      const info = calculateSmsSegments(hindiMsg);
      expect(info.isUnicode).toBe(true);
      expect(info.segmentCount).toBe(1);

      // 71 Unicode chars -> 2 segments
      const longHindi = "अ".repeat(71);
      const longInfo = calculateSmsSegments(longHindi);
      expect(longInfo.isUnicode).toBe(true);
      expect(longInfo.segmentCount).toBe(2);
      expect(longInfo.maxCharsPerSegment).toBe(67);
    });

    it("renders DLT template variables correctly", () => {
      const tpl =
        "Dear {#var#}, invoice {#var#} of Rs {#var#} is due on {#var#}. Pay at {#var#}. Team INDSPT";
      const vars = {
        name: "Rohan",
        invoice: "INV-102",
        amount: "15000",
        due: "20 Nov",
        link: "pay.isp.to/c12",
      };

      const rendered = renderDltTemplate(tpl, vars);
      expect(rendered).toBe(
        "Dear Rohan, invoice INV-102 of Rs 15000 is due on 20 Nov. Pay at pay.isp.to/c12. Team INDSPT",
      );
    });

    it("validates DLT parameters (rejects invalid header or PE ID)", () => {
      const badHeader: DltTemplateConfig = {
        entityId: "1401550000000000000",
        header: "TOOLONGHEADER",
        templateId: "1407161000000000000",
        templateText: "Dear {#var#}, bill is due.",
      };
      expect(validateDltParameters(badHeader).valid).toBe(false);

      const goodConfig: DltTemplateConfig = {
        entityId: "1401550000000000000",
        header: "INDSPT",
        templateId: "1407161000000000000",
        templateText: "Dear {#var#}, bill is due.",
      };
      expect(validateDltParameters(goodConfig).valid).toBe(true);
    });

    it("dispatches DLT SMS sandbox mock gracefully", async () => {
      const res = await sendDltSms({
        toPhone: "9876543210",
        template: {
          entityId: "1401550000000000000",
          header: "INDSPT",
          templateId: "1407161000000000000",
          templateText: "Dear Customer, bill is due.",
        },
        variables: {},
      });

      expect(res.ok).toBe(true);
      expect(res.isSandboxMock).toBe(true);
      expect(res.segments).toBe(1);
    });
  });

  describe("Resend Branded Invoice Email Adapter", () => {
    it("generates responsive HTML template with invoice table and payment link button", () => {
      const html = generateInvoiceEmailHtml({
        toEmail: "rohan@apexlogistics.in",
        customerName: "Rohan Sharma",
        companyName: "Indisoft Pro Accounting",
        companyGstin: "27AABCA1234A1Z5",
        voucherNumber: "INV/26-27/0088",
        date: "13 Nov 2026",
        dueDate: "20 Nov 2026",
        totalAmount: "53,100.00",
        paymentUrl: "https://pay.indisoftpro.com/pay/cf_84920",
      });

      expect(html).toContain("<!DOCTYPE html>");
      expect(html).toContain("Indisoft Pro Accounting");
      expect(html).toContain("27AABCA1234A1Z5");
      expect(html).toContain("INV/26-27/0088");
      expect(html).toContain("₹53,100.00");
      expect(html).toContain("Pay ₹53,100.00 Instantly Online");
      expect(html).toContain("https://pay.indisoftpro.com/pay/cf_84920");
    });

    it("dispatches email sandbox mock when API key is unset", async () => {
      const res = await sendInvoiceEmail({
        toEmail: "test@example.com",
        customerName: "Client",
        companyName: "Acme Corp",
        voucherNumber: "INV-1",
        date: "Today",
        dueDate: null,
        totalAmount: "1000.00",
      });

      expect(res.ok).toBe(true);
      expect(res.isSandboxMock).toBe(true);
      expect(res.emailId).toContain("mock_email_");
    });
  });

  describe("Opt-in Consent & Compliance Store", () => {
    const companyId = "cmp_test_123";
    const partyId = "pty_456";

    it("checks default transactional consent and records explicit opt-out", () => {
      // By default transactional consent is permitted
      expect(
        checkCustomerConsent(companyId, partyId, "whatsapp").hasConsent,
      ).toBe(true);

      // Record opt-out
      recordCustomerConsent(companyId, {
        partyId,
        channel: "whatsapp",
        optedIn: false,
        optedInAt: new Date().toISOString(),
        source: "direct_opt_in",
        notes: "Customer requested WhatsApp DND",
      });

      expect(
        checkCustomerConsent(companyId, partyId, "whatsapp").hasConsent,
      ).toBe(false);
    });
  });

  describe("Follow-up Tasks & Timeline Tracking", () => {
    const companyId = "cmp_task_123";
    const voucherId = "vch_789";

    it("creates follow-up task and updates status", () => {
      const task = createFollowUpTask({
        companyId,
        voucherId,
        voucherNumber: "INV-99",
        assigneeUserId: "usr_rohan",
        assigneeName: "Rohan (Collections)",
        dueDate: "2026-11-25",
        priority: "high",
        title: "Call customer for overdue payment",
      });

      expect(task.id).toBeDefined();
      expect(task.status).toBe("pending");

      const tasks = listFollowUpTasks(companyId, voucherId);
      expect(tasks.length).toBe(1);
      expect(tasks[0]?.assigneeName).toBe("Rohan (Collections)");

      const updated = updateFollowUpTaskStatus(task.id, "completed");
      expect(updated?.status).toBe("completed");
      expect(updated?.completedAt).toBeDefined();
    });

    it("records voucher timeline events in chronological order", () => {
      recordTimelineEvent({
        companyId,
        voucherId,
        eventType: "created",
        actor: "Accountant",
        title: "Voucher Draft Created",
      });

      recordTimelineEvent({
        companyId,
        voucherId,
        eventType: "shared_whatsapp",
        actor: "System",
        title: "WhatsApp Reminder Sent",
      });

      recordTimelineEvent({
        companyId,
        voucherId,
        eventType: "paid",
        actor: "Cashfree Webhook",
        title: "Invoice Paid via UPI",
      });

      const timeline = getVoucherTimeline(companyId, voucherId);
      expect(timeline.length).toBe(3);
      expect(timeline[0]?.eventType).toBe("created");
      expect(timeline[1]?.eventType).toBe("shared_whatsapp");
      expect(timeline[2]?.eventType).toBe("paid");
    });
  });
});
