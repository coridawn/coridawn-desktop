import { z } from "zod";
import type { StagedDraftEnvelope } from "../types";

export const ALLOWED_BILL_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const emailAttachmentSchema = z.object({
  attachmentId: z.string().min(1),
  filename: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().nonnegative(),
});

const vendorBillEmailSchema = z.object({
  provider: z.enum(["gmail", "outlook"]),
  messageId: z.string().min(1),
  mailboxAddress: z.string().email(),
  fromAddress: z.string().email(),
  subject: z.string().default(""),
  receivedAtIso: z.string().datetime(),
  attachments: z.array(emailAttachmentSchema).default([]),
});

export type VendorBillEmailInput = z.input<typeof vendorBillEmailSchema>;

export interface EmailBillDraftPayload {
  provider: "gmail" | "outlook";
  messageId: string;
  mailboxAddress: string;
  fromAddress: string;
  subject: string;
  attachmentId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  pipelineTarget: "paper_to_books_draft";
}

/**
 * Extracts eligible vendor-bill PDF/image attachments from Gmail or Outlook
 * messages into strictly draft-only `StagedDraftEnvelope` records.
 */
export function extractVendorBillEmailDrafts(
  rawInput: VendorBillEmailInput,
): StagedDraftEnvelope<EmailBillDraftPayload>[] {
  const email = vendorBillEmailSchema.parse(rawInput);
  const sourceConnector =
    email.provider === "gmail" ? "google_workspace" : "microsoft_365";

  const drafts: StagedDraftEnvelope<EmailBillDraftPayload>[] = [];
  for (const att of email.attachments) {
    if (!ALLOWED_BILL_MIME_TYPES.has(att.mimeType.toLowerCase())) continue;

    drafts.push({
      sourceConnector,
      externalEventId: `${email.messageId}:${att.attachmentId}`,
      entityHint: "purchase_invoice",
      idempotencyKey: `${email.provider}:${email.mailboxAddress}:${email.messageId}:${att.attachmentId}`,
      requiresApproval: true,
      receivedAt: email.receivedAtIso,
      warnings:
        att.sizeBytes === 0
          ? ["Attachment reported 0 bytes; inspect source."]
          : [],
      payload: {
        provider: email.provider,
        messageId: email.messageId,
        mailboxAddress: email.mailboxAddress,
        fromAddress: email.fromAddress,
        subject: email.subject,
        attachmentId: att.attachmentId,
        filename: att.filename,
        mimeType: att.mimeType,
        sizeBytes: att.sizeBytes,
        pipelineTarget: "paper_to_books_draft",
      },
    });
  }

  return drafts;
}
