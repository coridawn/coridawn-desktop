"use client";

import { useState } from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  BoldIcon,
  PaperclipIcon,
  PlusIcon,
  TrashIcon,
  TriangleAlertIcon,
  UploadIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import type {
  CompanyInvoiceProfile,
  InvoiceStyleConfig,
  VoucherAttachmentItem,
} from "../types";

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

const TERMS_SNIPPETS: readonly { label: string; text: string }[] = [
  {
    label: "Net 30 credit",
    text: "1. Payment is due within 30 days of invoice date.\n2. Please quote the invoice number on all NEFT/RTGS/UPI transfers.",
  },
  {
    label: "MSME 45-day clause",
    text: "We are a registered MSME unit. As per Section 15 of the MSMED Act, payment must be settled within 45 days.",
  },
  {
    label: "Standard goods clause",
    text: "Goods once sold will only be exchanged against manufacturing defects within 7 days of delivery.",
  },
] as const;

/**
 * Verifies file header magic bytes (PDF, PNG, JPEG, WEBP) so spoofed extensions are rejected.
 */
export function verifyFileMagicBytes(bytes: Uint8Array): {
  valid: boolean;
  detectedMime: string | null;
} {
  if (bytes.length < 4) return { valid: false, detectedMime: null };

  // PDF: %PDF (0x25 0x50 0x44 0x46)
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  ) {
    return { valid: true, detectedMime: "application/pdf" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { valid: true, detectedMime: "image/png" };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valid: true, detectedMime: "image/jpeg" };
  }

  // WEBP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, detectedMime: "image/webp" };
  }

  return { valid: false, detectedMime: null };
}

export interface NotesAttachmentsSectionProps {
  narration: string;
  onNarrationChange: (val: string) => void;
  terms: string;
  onTermsChange: (val: string) => void;
  attachments: VoucherAttachmentItem[];
  onAttachmentsChange: (next: VoucherAttachmentItem[]) => void;
  companyProfile: CompanyInvoiceProfile;
  styleConfig: InvoiceStyleConfig;
}

export function NotesAttachmentsSection({
  narration,
  onNarrationChange,
  terms,
  onTermsChange,
  attachments,
  onAttachmentsChange,
  companyProfile,
  styleConfig,
}: NotesAttachmentsSectionProps) {
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadError(null);

    const added: VoucherAttachmentItem[] = [];

    for (const file of Array.from(files)) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setUploadError(
          `File "${file.name}" exceeds the 10 MB limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`,
        );
        continue;
      }

      const buffer = await file.arrayBuffer();
      const head = new Uint8Array(buffer.slice(0, 16));
      const check = verifyFileMagicBytes(head);

      if (!check.valid || !check.detectedMime) {
        setUploadError(
          `File "${file.name}" was rejected: unsupported file signature (only genuine PDF, PNG, JPG, and WEBP are allowed).`,
        );
        continue;
      }

      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve(typeof reader.result === "string" ? reader.result : "");
        reader.readAsDataURL(file);
      });

      added.push({
        id: `att-${attachments.length + added.length + 1}-${Math.floor(performance.now())}`,
        name: file.name,
        mimeType: check.detectedMime,
        sizeBytes: file.size,
        dataUrl,
        uploadedAt: new Date().toISOString(),
      });
    }

    if (added.length > 0) {
      onAttachmentsChange([...attachments, ...added]);
    }
    e.target.value = "";
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Left: Customer Notes / Narration */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label
              htmlFor="voucher-notes-textarea"
              className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Notes / Narration
            </Label>
            <div className="voucher-no-print flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  onNarrationChange(
                    narration ? `${narration}\n• ` : "• ",
                  )
                }
                title="Insert bullet point"
              >
                <BoldIcon className="size-3.5" aria-hidden="true" />
                <span>• List</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  onNarrationChange(
                    narration
                      ? `${narration}\nThank you for your business!`
                      : "Thank you for your business!",
                  )
                }
              >
                + Thank you
              </Button>
            </div>
          </div>
          <Textarea
            id="voucher-notes-textarea"
            rows={3}
            value={narration}
            onChange={(e) => onNarrationChange(e.target.value)}
            placeholder="Enter notes for the client or narration for the books (optional)"
            className="text-xs"
          />
        </div>

        {/* Right: Terms & Conditions */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label
              htmlFor="voucher-terms-textarea"
              className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
            >
              Terms &amp; Conditions
            </Label>
            <div className="voucher-no-print flex flex-wrap items-center gap-1">
              {TERMS_SNIPPETS.map((s) => (
                <Button
                  key={s.label}
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onTermsChange(s.text)}
                >
                  {s.label}
                </Button>
              ))}
            </div>
          </div>
          <Textarea
            id="voucher-terms-textarea"
            rows={3}
            value={terms}
            onChange={(e) => onTermsChange(e.target.value)}
            placeholder="Enter payment terms, warranty, or jurisdiction clauses"
            className="text-xs"
          />
        </div>
      </div>

      {/* Bottom Row: Attachments Dropzone + Authorised Signatory Block */}
      <div className="grid gap-5 lg:grid-cols-12 items-end">
        <div className="voucher-no-print flex flex-col gap-2 lg:col-span-7">
          <div className="flex items-center justify-between">
            <Label
              htmlFor="voucher-attachment-input"
              className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"
            >
              <PaperclipIcon className="size-3.5" aria-hidden="true" />
              <span>Attachments ({attachments.length})</span>
            </Label>
            <span className="text-xs text-muted-foreground">
              PDF, PNG, JPG, WEBP up to 10 MB (verified by file signature)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-sm border border-dashed border-border bg-muted/50 p-3">
            <UploadIcon
              className="size-4 text-muted-foreground shrink-0"
              aria-hidden="true"
            />
            <Input
              id="voucher-attachment-input"
              type="file"
              multiple
              accept=".pdf,image/png,image/jpeg,image/webp"
              onChange={handleFileSelect}
              className="max-w-xs text-xs"
            />
            <span className="text-xs text-muted-foreground">
              <PlusIcon className="inline size-3" aria-hidden="true" /> Add
              supporting PO, e-Way bill, or receipt
            </span>
          </div>

          {uploadError && (
            <div
              role="alert"
              className="flex items-center gap-2 text-xs text-destructive"
            >
              <TriangleAlertIcon
                className="size-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{uploadError}</span>
            </div>
          )}

          {attachments.length > 0 && (
            <ul className="grid gap-2 sm:grid-cols-2">
              {attachments.map((att) => (
                <li
                  key={att.id}
                  className="flex items-center justify-between gap-2 rounded-sm border border-border bg-surface px-2.5 py-1.5 text-xs"
                >
                  <div className="flex flex-col min-w-0">
                    <span className="font-medium text-foreground truncate">
                      {att.name}
                    </span>
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Badge variant="outline">{att.mimeType}</Badge>
                      <span className="tabular-nums">
                        {(att.sizeBytes / 1024).toFixed(1)} KB
                      </span>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onAttachmentsChange(
                        attachments.filter((a) => a.id !== att.id),
                      )
                    }
                    aria-label={`Remove attachment ${att.name}`}
                  >
                    <TrashIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Authorised Signatory Block on Sheet */}
        {styleConfig.showSignatureBlock && (
          <div className="flex flex-col items-end justify-end gap-6 rounded-sm border border-border bg-muted/40 p-4 text-right lg:col-span-5">
            <span className="text-xs font-semibold text-foreground">
              For {companyProfile.legalName || "Your Business"}
            </span>
            <div className="w-40 border-b border-dashed border-border-strong pt-4" />
            <span className="text-xs text-muted-foreground">
              {companyProfile.signatoryName
                ? `${companyProfile.signatoryName} · Authorised Signatory`
                : "Authorised Signatory"}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
