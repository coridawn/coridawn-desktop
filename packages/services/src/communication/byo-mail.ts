import { normalizeIndianPhone } from "../reminders/format";

export interface ComposeMessageParams {
  to: string;
  subject: string;
  body: string;
}

export interface CommunicationChannelStatus {
  waDeepLink: { enabled: boolean; label: string };
  byoGmailMailto: { enabled: boolean; label: string };
  byoSmtp: { enabled: boolean; hostSet: boolean };
  resendEmail: { enabled: boolean };
  whatsappCloud: { enabled: boolean };
}

/** Zero-cost `mailto:` link for desktop email clients or user's own inbox. */
export function buildMailtoUri(params: ComposeMessageParams): string {
  const q = new URLSearchParams({
    subject: params.subject,
    body: params.body,
  });
  return `mailto:${encodeURIComponent(params.to.trim())}?${q.toString().replace(/\+/g, "%20")}`;
}

/** Zero-cost Gmail web compose link prefilled with invoice/reminder summary. */
export function buildGmailComposeUrl(params: ComposeMessageParams): string {
  const q = new URLSearchParams({
    view: "cm",
    fs: "1",
    to: params.to.trim(),
    su: params.subject,
    body: params.body,
  });
  return `https://mail.google.com/mail/?${q.toString()}`;
}

/** Zero-cost click-to-send `wa.me` queue URL with normalized Indian country code. */
export function buildWhatsAppDeepLink(params: {
  phone: string;
  message: string;
}): string {
  const digits = normalizeIndianPhone(params.phone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(params.message)}`;
}

/** Reads channel availability using env var existence only (no secret values exposed). */
export function getCommunicationChannelStatus(
  env: NodeJS.ProcessEnv = process.env,
): CommunicationChannelStatus {
  const smtpConfigured = Boolean(env.SMTP_HOST && env.SMTP_USER);
  return {
    waDeepLink: { enabled: true, label: "Click-to-send wa.me (Free)" },
    byoGmailMailto: { enabled: true, label: "Gmail / Mailto Draft (Free)" },
    byoSmtp: { enabled: smtpConfigured, hostSet: Boolean(env.SMTP_HOST) },
    resendEmail: { enabled: Boolean(env.RESEND_API_KEY) },
    whatsappCloud: { enabled: Boolean(env.WHATSAPP_API_TOKEN) },
  };
}
