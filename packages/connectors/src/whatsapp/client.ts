import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { decimalStringSchema, type StagedDraftEnvelope } from "../types";

export const DEFAULT_META_GRAPH_API_VERSION = "v21.0";

export interface MetaWebhookChallengeInput {
  mode: string | null;
  verifyToken: string | null;
  challenge: string | null;
  expectedVerifyToken: string | undefined;
}

/**
 * Verifies Meta WhatsApp Cloud API GET webhook subscription handshake.
 */
export function verifyMetaWebhookChallenge(
  input: MetaWebhookChallengeInput,
): { ok: true; challenge: string } | { ok: false; status: number; error: string } {
  if (!input.expectedVerifyToken) {
    return {
      ok: false,
      status: 503,
      error: "WHATSAPP_WEBHOOK_VERIFY_TOKEN is not configured.",
    };
  }
  if (input.mode !== "subscribe" || !input.verifyToken || !input.challenge) {
    return { ok: false, status: 400, error: "Invalid webhook challenge parameters." };
  }

  const actual = Buffer.from(input.verifyToken, "utf8");
  const expected = Buffer.from(input.expectedVerifyToken, "utf8");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return { ok: false, status: 403, error: "Webhook verify token mismatch." };
  }

  return { ok: true, challenge: input.challenge };
}

/**
 * Constant-time verification of Meta `x-hub-signature-256` header over raw request bytes.
 * Fails closed when `appSecret` or signature header is missing.
 */
export function verifyMetaWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null,
  appSecret: string | undefined,
): boolean {
  if (!appSecret || !signatureHeader) return false;
  if (!signatureHeader.startsWith("sha256=")) return false;

  const providedHex = signatureHeader.slice("sha256=".length).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) return false;

  const expectedHex = createHmac("sha256", appSecret)
    .update(rawBody)
    .digest("hex");

  const provided = Buffer.from(providedHex, "hex");
  const expected = Buffer.from(expectedHex, "hex");
  if (provided.length !== expected.length) return false;

  return timingSafeEqual(provided, expected);
}

const invoiceDeliverySchema = z.object({
  recipientPhone: z.string().regex(/^\d{8,15}$/, "Expected E.164 digits without +"),
  partyName: z.string().trim().min(1).max(160),
  documentNumber: z.string().trim().min(1).max(64),
  amountDue: decimalStringSchema,
  pdfUrl: z.string().url(),
  filename: z.string().trim().min(1).max(120),
  cashfreePaymentUrl: z.string().url().optional(),
  templateName: z.string().trim().min(1).default("coridawn_gst_invoice"),
  languageCode: z.string().trim().min(2).default("en"),
});

export type InvoiceDeliveryInput = z.infer<typeof invoiceDeliverySchema>;

export interface WhatsAppMessagePayload {
  messaging_product: "whatsapp";
  recipient_type: "individual";
  to: string;
  type: "template";
  template: {
    name: string;
    language: { code: string };
    components: Array<Record<string, unknown>>;
  };
}

/**
 * Builds a Meta Graph API payload delivering a GST invoice PDF + optional
 * Cashfree Dynamic UPI / Payment Link CTA.
 */
export function buildWhatsAppInvoiceMessage(
  input: InvoiceDeliveryInput,
): WhatsAppMessagePayload {
  const data = invoiceDeliverySchema.parse(input);
  const components: Array<Record<string, unknown>> = [
    {
      type: "header",
      parameters: [
        {
          type: "document",
          document: { link: data.pdfUrl, filename: data.filename },
        },
      ],
    },
    {
      type: "body",
      parameters: [
        { type: "text", text: data.partyName },
        { type: "text", text: data.documentNumber },
        { type: "text", text: `INR ${data.amountDue}` },
      ],
    },
  ];

  if (data.cashfreePaymentUrl) {
    components.push({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: data.cashfreePaymentUrl }],
    });
  }

  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: data.recipientPhone,
    type: "template",
    template: {
      name: data.templateName,
      language: { code: data.languageCode },
      components,
    },
  };
}

const paymentReminderSchema = z.object({
  recipientPhone: z.string().regex(/^\d{8,15}$/),
  partyName: z.string().trim().min(1).max(160),
  documentNumber: z.string().trim().min(1).max(64),
  amountDue: decimalStringSchema,
  dueDateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reminderKind: z.enum(["polite_payment", "msme_43bh_alert"]),
  paymentUrl: z.string().url().optional(),
  templateName: z.string().trim().min(1).optional(),
  languageCode: z.string().trim().min(2).default("en"),
});

export type PaymentReminderInput = z.infer<typeof paymentReminderSchema>;

/**
 * Builds a polite overdue payment or configurable MSME Section 43B(h) reminder payload.
 */
export function buildWhatsAppReminderMessage(
  input: PaymentReminderInput,
): WhatsAppMessagePayload {
  const data = paymentReminderSchema.parse(input);
  const templateName =
    data.templateName ??
    (data.reminderKind === "msme_43bh_alert"
      ? "coridawn_msme_payment_reminder"
      : "coridawn_payment_reminder");

  const components: Array<Record<string, unknown>> = [
    {
      type: "body",
      parameters: [
        { type: "text", text: data.partyName },
        { type: "text", text: data.documentNumber },
        { type: "text", text: `INR ${data.amountDue}` },
        { type: "text", text: data.dueDateIso },
      ],
    },
  ];

  if (data.paymentUrl) {
    components.push({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: data.paymentUrl }],
    });
  }

  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: data.recipientPhone,
    type: "template",
    template: {
      name: templateName,
      language: { code: data.languageCode },
      components,
    },
  };
}

export interface WhatsAppInboundDraftPayload {
  messageId: string;
  fromPhone: string;
  phoneNumberId?: string;
  messageType: "text" | "image" | "document" | "audio" | "unknown";
  textBody?: string;
  mediaId?: string;
  mimeType?: string;
  filename?: string;
  caption?: string;
}

const inboundMessageSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  timestamp: z.string().optional(),
  type: z.string().default("unknown"),
  text: z.object({ body: z.string() }).optional(),
  image: z
    .object({
      id: z.string(),
      mime_type: z.string().optional(),
      caption: z.string().optional(),
    })
    .optional(),
  document: z
    .object({
      id: z.string(),
      mime_type: z.string().optional(),
      filename: z.string().optional(),
      caption: z.string().optional(),
    })
    .optional(),
  audio: z
    .object({
      id: z.string(),
      mime_type: z.string().optional(),
      voice: z.boolean().optional(),
    })
    .optional(),
});

const webhookPayloadSchema = z.object({
  object: z.string().optional(),
  entry: z
    .array(
      z.object({
        id: z.string().optional(),
        changes: z
          .array(
            z.object({
              field: z.string().optional(),
              value: z
                .object({
                  metadata: z
                    .object({
                      phone_number_id: z.string().optional(),
                    })
                    .optional(),
                  messages: z.array(inboundMessageSchema).optional(),
                })
                .optional(),
            }),
          )
          .optional(),
      }),
    )
    .optional(),
});

function classifyInboundIntent(
  msg: z.infer<typeof inboundMessageSchema>,
): StagedDraftEnvelope["entityHint"] {
  if (msg.type === "image" || msg.type === "document") {
    return "purchase_invoice";
  }
  if (msg.type === "audio") {
    return "voice_draft";
  }
  const text = (msg.text?.body ?? "").toLowerCase();
  if (/\b(balance|ledger|dues|outstanding|payable|receivable)\b/.test(text)) {
    return "ledger_query";
  }
  if (/\b(stock|qty|quantity|inventory|godown)\b/.test(text)) {
    return "stock_query";
  }
  if (/\b(bill|invoice|sale|sold)\b/.test(text)) {
    return "sales_invoice";
  }
  if (/\b(received|receipt)\b/.test(text)) {
    return "receipt";
  }
  return "unknown";
}

/**
 * Parses a Meta WhatsApp Business webhook payload into strictly draft-only
 * `StagedDraftEnvelope` records ready for `ai_staged_changes` (never auto-posting).
 */
export function parseWhatsAppWebhookPayload(
  rawPayload: unknown,
  receivedAt = new Date().toISOString(),
): StagedDraftEnvelope<WhatsAppInboundDraftPayload>[] {
  const parsed = webhookPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) return [];

  const drafts: StagedDraftEnvelope<WhatsAppInboundDraftPayload>[] = [];

  for (const entry of parsed.data.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const phoneNumberId = change.value?.metadata?.phone_number_id;
      for (const msg of change.value?.messages ?? []) {
        const messageType: WhatsAppInboundDraftPayload["messageType"] =
          msg.type === "text" ||
          msg.type === "image" ||
          msg.type === "document" ||
          msg.type === "audio"
            ? msg.type
            : "unknown";

        const media = msg.document ?? msg.image ?? msg.audio;
        const warnings: string[] = [];
        if (messageType === "unknown") {
          warnings.push(`Unsupported WhatsApp message type: ${msg.type}`);
        }

        drafts.push({
          sourceConnector: "whatsapp_cloud",
          externalEventId: msg.id,
          entityHint: classifyInboundIntent(msg),
          idempotencyKey: `whatsapp:${msg.id}`,
          requiresApproval: true,
          receivedAt,
          warnings,
          payload: {
            messageId: msg.id,
            fromPhone: msg.from,
            ...(phoneNumberId ? { phoneNumberId } : {}),
            messageType,
            ...(msg.text?.body ? { textBody: msg.text.body } : {}),
            ...(media?.id ? { mediaId: media.id } : {}),
            ...(media?.mime_type ? { mimeType: media.mime_type } : {}),
            ...(msg.document?.filename ? { filename: msg.document.filename } : {}),
            ...(msg.document?.caption || msg.image?.caption
              ? { caption: msg.document?.caption ?? msg.image?.caption }
              : {}),
          },
        });
      }
    }
  }

  return drafts;
}

export function buildMetaGraphMessagesUrl(
  phoneNumberId: string,
  graphApiVersion = DEFAULT_META_GRAPH_API_VERSION,
): string {
  return `https://graph.facebook.com/${graphApiVersion}/${encodeURIComponent(phoneNumberId)}/messages`;
}
