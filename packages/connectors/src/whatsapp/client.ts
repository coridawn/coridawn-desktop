import { z } from "zod";
import {
  verifyMetaWebhookChallenge,
  verifyMetaWebhookSignature,
  type MetaWebhookChallengeInput,
} from "../meta/signature";
import { decimalStringSchema, type StagedDraftEnvelope } from "../types";

export {
  verifyMetaWebhookChallenge,
  verifyMetaWebhookSignature,
  type MetaWebhookChallengeInput,
};

export const DEFAULT_META_GRAPH_API_VERSION = "v21.0";
export const WHATSAPP_MEDIA_GCS_REGION = "asia-south1" as const;

const invoiceDeliverySchema = z.object({
  recipientPhone: z
    .string()
    .regex(/^\d{8,15}$/, "Expected E.164 digits without +"),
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

/**
 * Descriptor for forwarding WhatsApp image/PDF/audio attachments to GCS
 * `asia-south1` and the Paper-to-Books draft extraction pipeline.
 */
export interface WhatsAppMediaDescriptor {
  mediaId: string;
  mediaKind: "image" | "document" | "audio";
  mimeType?: string;
  filename?: string;
  downloadMetadataUrl: string;
  targetGcsRegion: typeof WHATSAPP_MEDIA_GCS_REGION;
  suggestedObjectKey: string;
  pipelineTarget: "paper_to_books_draft" | "hinglish_voice_draft";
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
  mediaDescriptor?: WhatsAppMediaDescriptor;
}

/**
 * Adapter interface allowing the Coordinator to wire `connector_webhook_event`
 * and `ai_staged_changes` persistence cleanly without modifying this route's security logic.
 */
export interface WhatsAppWebhookStorageAdapter {
  resolveCompanyId(phoneNumberId: string): Promise<string | null>;
  persistDrafts(
    drafts: readonly StagedDraftEnvelope<WhatsAppInboundDraftPayload>[],
  ): Promise<{ stagedCount: number; duplicateCount: number }>;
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

function sanitizeKeySegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "file";
}

export function buildWhatsAppMediaDescriptor(input: {
  mediaId: string;
  mediaKind: "image" | "document" | "audio";
  phoneNumberId?: string;
  mimeType?: string;
  filename?: string;
  graphApiVersion?: string;
}): WhatsAppMediaDescriptor {
  const version = input.graphApiVersion ?? DEFAULT_META_GRAPH_API_VERSION;
  const safePhone = sanitizeKeySegment(input.phoneNumberId ?? "unknown");
  const safeMedia = sanitizeKeySegment(input.mediaId);
  const safeName = sanitizeKeySegment(input.filename ?? `${safeMedia}.bin`);

  return {
    mediaId: input.mediaId,
    mediaKind: input.mediaKind,
    ...(input.mimeType ? { mimeType: input.mimeType } : {}),
    ...(input.filename ? { filename: input.filename } : {}),
    downloadMetadataUrl: `https://graph.facebook.com/${version}/${encodeURIComponent(input.mediaId)}`,
    targetGcsRegion: WHATSAPP_MEDIA_GCS_REGION,
    suggestedObjectKey: `whatsapp-intake/${safePhone}/${safeMedia}-${safeName}`,
    pipelineTarget:
      input.mediaKind === "audio"
        ? "hinglish_voice_draft"
        : "paper_to_books_draft",
  };
}

/**
 * Parses a Meta WhatsApp Business webhook payload into strictly draft-only
 * `StagedDraftEnvelope` records with deterministic idempotency keys
 * (`whatsapp:<phone_number_id>:<message_id>`).
 */
export function parseWhatsAppWebhookPayload(
  rawPayload: unknown,
  receivedAt = new Date().toISOString(),
  graphApiVersion = DEFAULT_META_GRAPH_API_VERSION,
): StagedDraftEnvelope<WhatsAppInboundDraftPayload>[] {
  const parsed = webhookPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) return [];

  const drafts: StagedDraftEnvelope<WhatsAppInboundDraftPayload>[] = [];

  for (const entry of parsed.data.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const phoneNumberId = change.value?.metadata?.phone_number_id;
      const keyScope = phoneNumberId ?? "unknown";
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
        if (!phoneNumberId) {
          warnings.push(
            "Missing metadata.phone_number_id; scoped key uses unknown.",
          );
        }

        const mediaDescriptor =
          media?.id &&
          (messageType === "image" ||
            messageType === "document" ||
            messageType === "audio")
            ? buildWhatsAppMediaDescriptor({
                mediaId: media.id,
                mediaKind: messageType,
                phoneNumberId,
                mimeType: media.mime_type,
                filename: msg.document?.filename,
                graphApiVersion,
              })
            : undefined;

        drafts.push({
          sourceConnector: "whatsapp_cloud",
          externalEventId: msg.id,
          entityHint: classifyInboundIntent(msg),
          idempotencyKey: `whatsapp:${keyScope}:${msg.id}`,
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
            ...(msg.document?.filename
              ? { filename: msg.document.filename }
              : {}),
            ...(msg.document?.caption || msg.image?.caption
              ? { caption: msg.document?.caption ?? msg.image?.caption }
              : {}),
            ...(mediaDescriptor ? { mediaDescriptor } : {}),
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
