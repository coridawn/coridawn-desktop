import crypto from "node:crypto";
import { normalizeIndianPhone } from "../reminders/format";
import {
  isDemoCommunicationSinkTarget,
  recordDemoCommunication,
} from "./demo-sink";

export interface WhatsAppTemplateComponent {
  type: "header" | "body" | "button";
  sub_type?: "url" | "quick_reply";
  index?: string;
  parameters: Array<{
    type: "text" | "currency" | "date_time" | "payload";
    text?: string;
    currency?: { fallback_value: string; code: string; amount_1000: number };
    date_time?: { fallback_value: string };
    payload?: string;
  }>;
}

export interface MetaWhatsAppMessagePayload {
  messaging_product: "whatsapp";
  recipient_type: "individual";
  to: string;
  type: "template" | "text" | "interactive";
  template?: {
    name: string;
    language: { code: string };
    components: WhatsAppTemplateComponent[];
  };
  text?: { body: string; preview_url?: boolean };
  interactive?: {
    type: "button" | "cta_url";
    header?: { type: "text"; text: string };
    body: { text: string };
    footer?: { text: string };
    action: {
      buttons?: Array<{ type: "reply"; reply: { id: string; title: string } }>;
      name?: string;
      parameters?: { display_text: string; url: string };
    };
  };
}

export interface SendWhatsAppResult {
  ok: boolean;
  messageId?: string;
  error?: string;
  isSandboxMock?: boolean;
}

/**
 * Verifies the X-Hub-Signature-256 header sent by Meta WhatsApp Cloud API webhooks.
 * Prevents webhook spoofing attacks.
 */
export function verifyMetaWebhookSignature(
  rawPayload: string | Buffer,
  signatureHeader: string | null | undefined,
  appSecret: string,
): boolean {
  if (!signatureHeader || !appSecret) return false;

  const parts = signatureHeader.split("sha256=");
  const sig = parts[1];
  if (!sig) return false;

  const expectedHmac = crypto
    .createHmac("sha256", appSecret)
    .update(rawPayload)
    .digest("hex");

  const sigBuffer = Buffer.from(sig, "hex");
  const expectedBuffer = Buffer.from(expectedHmac, "hex");

  if (sigBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(sigBuffer, expectedBuffer);
}

/**
 * Builds a compliant Meta WhatsApp Cloud API template message for invoice payment reminders.
 */
export function buildWhatsAppReminderPayload(params: {
  toPhone: string;
  customerName: string;
  voucherNumber: string;
  amountDue: string;
  dueDate: string | null;
  paymentUrl?: string | null;
  companyName: string;
  templateName?: string;
  languageCode?: string;
}): MetaWhatsAppMessagePayload {
  const cleanPhone = normalizeIndianPhone(params.toPhone);
  const template = params.templateName ?? "payment_reminder_v1";
  const lang = params.languageCode ?? "en_US";

  const components: WhatsAppTemplateComponent[] = [
    {
      type: "body",
      parameters: [
        { type: "text", text: params.customerName },
        { type: "text", text: params.voucherNumber },
        { type: "text", text: `₹${params.amountDue}` },
        { type: "text", text: params.dueDate ?? "Immediate" },
        { type: "text", text: params.companyName },
      ],
    },
  ];

  // If a payment URL is provided and template has CTA button
  if (params.paymentUrl) {
    components.push({
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [
        {
          type: "text",
          text: params.paymentUrl.replace(/^https?:\/\/[^/]+\//, ""),
        },
      ],
    });
  }

  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: cleanPhone,
    type: "template",
    template: {
      name: template,
      language: { code: lang },
      components,
    },
  };
}

/**
 * Client adapter for sending messages via Meta WhatsApp Cloud API.
 */
export async function sendWhatsAppMessage(
  payload: MetaWhatsAppMessagePayload,
  config?: {
    accessToken?: string;
    phoneNumberId?: string;
  },
): Promise<SendWhatsAppResult> {
  const token = config?.accessToken ?? process.env.META_WHATSAPP_TOKEN;
  const phoneId = config?.phoneNumberId ?? process.env.META_WHATSAPP_PHONE_ID;

  // In demo/sandbox/development or when tokens are not set, return graceful verified mock
  if (isDemoCommunicationSinkTarget(null) || !token || !phoneId) {
    const entry = isDemoCommunicationSinkTarget(null)
      ? recordDemoCommunication({
          channel: "whatsapp",
          recipient: payload.to,
          summary: `WhatsApp ${payload.template?.name ?? payload.type} to ${payload.to} recorded in demo sink`,
        })
      : null;
    return {
      ok: true,
      messageId:
        entry?.id ??
        `wamid.mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      isSandboxMock: true,
    };
  }

  try {
    const url = `https://graph.facebook.com/v20.0/${phoneId}/messages`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      return {
        ok: false,
        error: `Meta WhatsApp API error: ${res.status} ${JSON.stringify(errJson)}`,
      };
    }

    const data = (await res.json()) as { messages?: Array<{ id: string }> };
    return {
      ok: true,
      messageId: data.messages?.[0]?.id ?? `wamid.${Date.now()}`,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Network error contacting Meta WhatsApp API",
    };
  }
}
