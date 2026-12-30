import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildMetaGraphMessagesUrl,
  buildWhatsAppInvoiceMessage,
  buildWhatsAppReminderMessage,
  parseWhatsAppWebhookPayload,
  verifyMetaWebhookChallenge,
  verifyMetaWebhookSignature,
} from "../whatsapp/client";

describe("P9-03 Meta WhatsApp webhook security", () => {
  it("verifies valid subscription challenge", () => {
    const out = verifyMetaWebhookChallenge({
      mode: "subscribe",
      verifyToken: "my-secret-token",
      challenge: "123456",
      expectedVerifyToken: "my-secret-token",
    });
    expect(out).toEqual({ ok: true, challenge: "123456" });
  });

  it("fails closed when verify token is missing or mismatched", () => {
    expect(
      verifyMetaWebhookChallenge({
        mode: "subscribe",
        verifyToken: "x",
        challenge: "123",
        expectedVerifyToken: undefined,
      }).ok,
    ).toBe(false);

    const mismatch = verifyMetaWebhookChallenge({
      mode: "subscribe",
      verifyToken: "wrong",
      challenge: "123",
      expectedVerifyToken: "right",
    });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.status).toBe(403);
  });

  it("verifies valid HMAC-SHA256 signature and rejects tampering", () => {
    const secret = "meta-app-secret";
    const body = JSON.stringify({ object: "whatsapp_business_account" });
    const sig =
      "sha256=" + createHmac("sha256", secret).update(body).digest("hex");

    expect(verifyMetaWebhookSignature(body, sig, secret)).toBe(true);
    expect(verifyMetaWebhookSignature(body + " ", sig, secret)).toBe(false);
    expect(verifyMetaWebhookSignature(body, sig, undefined)).toBe(false);
    expect(verifyMetaWebhookSignature(body, "sha256=bad", secret)).toBe(false);
    expect(verifyMetaWebhookSignature(body, null, secret)).toBe(false);
  });
});

describe("P9-03 outbound message builders", () => {
  it("builds invoice PDF delivery payload with Cashfree payment CTA", () => {
    const payload = buildWhatsAppInvoiceMessage({
      recipientPhone: "919876543210",
      partyName: "Shree Ganesh Traders",
      documentNumber: "INV-2026-042",
      amountDue: "11800.00",
      pdfUrl: "https://cdn.coridawn.com/invoices/inv-042.pdf",
      filename: "INV-2026-042.pdf",
      cashfreePaymentUrl: "https://payments.cashfree.com/links/abc",
    });

    expect(payload.to).toBe("919876543210");
    expect(payload.template.name).toBe("coridawn_gst_invoice");
    expect(payload.template.components).toHaveLength(3);
    expect(buildMetaGraphMessagesUrl("1099887766")).toBe(
      "https://graph.facebook.com/v21.0/1099887766/messages",
    );
  });

  it("builds MSME 43B(h) reminder template payload", () => {
    const payload = buildWhatsAppReminderMessage({
      recipientPhone: "919876543210",
      partyName: "Kaveri Components",
      documentNumber: "PO-101",
      amountDue: "45000.00",
      dueDateIso: "2026-04-15",
      reminderKind: "msme_43bh_alert",
    });

    expect(payload.template.name).toBe("coridawn_msme_payment_reminder");
    expect(payload.template.components).toHaveLength(1);
  });
});

describe("P9-03 inbound Forward-to-WhatsApp draft staging", () => {
  it("parses forwarded vendor bill PDF and text query as strictly draft-only envelopes", () => {
    const drafts = parseWhatsAppWebhookPayload(
      {
        object: "whatsapp_business_account",
        entry: [
          {
            id: "entry-1",
            changes: [
              {
                field: "messages",
                value: {
                  metadata: { phone_number_id: "phone-1" },
                  messages: [
                    {
                      id: "wamid.pdf1",
                      from: "919876543210",
                      type: "document",
                      document: {
                        id: "media-99",
                        mime_type: "application/pdf",
                        filename: "vendor-bill.pdf",
                        caption: "March cement bill",
                      },
                    },
                    {
                      id: "wamid.txt1",
                      from: "919876543210",
                      type: "text",
                      text: { body: "Check Sharma ledger balance" },
                    },
                    {
                      id: "wamid.aud1",
                      from: "919876543210",
                      type: "audio",
                      audio: {
                        id: "media-aud",
                        mime_type: "audio/ogg",
                        voice: true,
                      },
                    },
                  ],
                },
              },
            ],
          },
        ],
      },
      "2026-12-23T15:00:00.000Z",
    );

    expect(drafts).toHaveLength(3);
    expect(drafts[0]).toMatchObject({
      sourceConnector: "whatsapp_cloud",
      externalEventId: "wamid.pdf1",
      entityHint: "purchase_invoice",
      idempotencyKey: "whatsapp:phone-1:wamid.pdf1",
      requiresApproval: true,
      payload: {
        mediaId: "media-99",
        filename: "vendor-bill.pdf",
        phoneNumberId: "phone-1",
        mediaDescriptor: {
          mediaId: "media-99",
          mediaKind: "document",
          targetGcsRegion: "asia-south1",
          pipelineTarget: "paper_to_books_draft",
        },
      },
    });
    expect(drafts[0]?.payload.mediaDescriptor?.suggestedObjectKey).toContain(
      "whatsapp-intake/phone-1/media-99-vendor-bill.pdf",
    );
    expect(drafts[1]?.entityHint).toBe("ledger_query");
    expect(drafts[1]?.idempotencyKey).toBe("whatsapp:phone-1:wamid.txt1");
    expect(drafts[2]?.entityHint).toBe("voice_draft");
    expect(drafts[2]?.payload.mediaDescriptor?.pipelineTarget).toBe(
      "hinglish_voice_draft",
    );
  });

  it("returns empty array for invalid payloads", () => {
    expect(parseWhatsAppWebhookPayload(null)).toEqual([]);
    expect(parseWhatsAppWebhookPayload({ foo: "bar" })).toEqual([]);
  });
});
