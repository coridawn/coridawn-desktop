"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  FileTextIcon,
  PaperclipIcon,
  TrashIcon,
  UploadIcon,
  CopyIcon,
  CheckIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { cn } from "@indisoftpro/ui/lib/utils";
import { SettingRow } from "../rail/RailCard";
import { verifyFileMagicBytes } from "../../sections/notes-attachments-section";
import type { VoucherAttachmentItem } from "../../types";

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export interface DocumentTabProps {
  voucherNumber: string;
  series?: string;
  onChangeSeries?: () => void;
  copyLabel?: string;
  onCopyLabelChange?: (label: string) => void;
  supplyCategory?: string;
  onSupplyCategoryChange?: (category: string) => void;
  reverseCharge?: boolean;
  onReverseChargeChange?: (val: boolean) => void;
  taxInclusive?: boolean;
  onTaxInclusiveChange?: (val: boolean) => void;
  roundOff?: boolean;
  onRoundOffChange?: (val: boolean) => void;
  currency?: string;
  language?: string;
  attachments?: VoucherAttachmentItem[];
  onAttachmentsChange?: (items: VoucherAttachmentItem[]) => void;
  className?: string;
}

export function DocumentTab({
  voucherNumber,
  series = "INV-2627",
  onChangeSeries,
  copyLabel = "Original for Recipient",
  onCopyLabelChange,
  supplyCategory = "b2b",
  onSupplyCategoryChange,
  reverseCharge = false,
  onReverseChargeChange,
  taxInclusive = false,
  onTaxInclusiveChange,
  roundOff = true,
  onRoundOffChange,
  currency = "₹ INR (Indian Rupee)",
  language = "English (India)",
  attachments = [],
  onAttachmentsChange,
  className,
}: DocumentTabProps) {
  const [copied, setCopied] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleCopyNumber = () => {
    if (voucherNumber && typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(voucherNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !onAttachmentsChange) return;
    setUploadError(null);

    const added: VoucherAttachmentItem[] = [];

    for (const file of Array.from(files)) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        setUploadError(
          `"${file.name}" exceeds the 10 MB limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`,
        );
        continue;
      }

      const buffer = await file.arrayBuffer();
      const head = new Uint8Array(buffer.slice(0, 16));
      const check = verifyFileMagicBytes(head);

      if (!check.valid || !check.detectedMime) {
        setUploadError(
          `"${file.name}" rejected: unsupported file signature (PDF, PNG, JPG, and WEBP only).`,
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
        id: `att-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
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
  };

  const handleRemoveAttachment = (id: string) => {
    if (onAttachmentsChange) {
      onAttachmentsChange(attachments.filter((a) => a.id !== id));
    }
  };

  return (
    <div className={cn("flex flex-col gap-4 text-xs", className)}>
      {/* 1. Document Series & Number Card */}
      <section
        aria-label="Voucher numbering"
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <div className="flex items-center justify-between pb-2">
          <div className="flex flex-col min-w-0 pr-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Document Number
            </span>
            <div className="flex items-center gap-2 pt-0.5">
              <span className="tabular-nums text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {voucherNumber || "Draft (unassigned)"}
              </span>
              {voucherNumber && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={handleCopyNumber}
                  className="size-5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                  aria-label="Copy voucher number"
                >
                  {copied ? (
                    <CheckIcon className="size-3 text-emerald-600" />
                  ) : (
                    <CopyIcon className="size-3" />
                  )}
                </Button>
              )}
            </div>
          </div>
          {onChangeSeries && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onChangeSeries}
              className="h-7 text-[11px]"
            >
              Change Series
            </Button>
          )}
        </div>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 border-t border-slate-100 pt-2 dark:border-zinc-800/80">
          Series: <span className="font-medium text-zinc-700 dark:text-zinc-300">{series}</span> · Financial year FY 2026-27 sequence.
        </p>
      </section>

      {/* 2. Statutory GST & Trade Rules Card */}
      <section
        aria-label="Statutory and tax rules"
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 pb-2">
          Statutory &amp; Tax Rules
        </h3>

        {/* Copy Label Select */}
        <div className="flex flex-col gap-1.5 py-2.5 border-b border-slate-100 dark:border-zinc-800/60">
          <label className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
            Document Copy
          </label>
          <Select
            value={copyLabel}
            onValueChange={(val) => {
              if (val) onCopyLabelChange?.(val);
            }}
          >
            <SelectTrigger className="w-full h-8 text-xs" aria-label="Document Copy">
              <SelectValue placeholder="Select copy label" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Original for Recipient">Original for Recipient</SelectItem>
              <SelectItem value="Duplicate for Transporter">Duplicate for Transporter</SelectItem>
              <SelectItem value="Triplicate for Supplier">Triplicate for Supplier</SelectItem>
              <SelectItem value="Extra Copy">Extra Copy</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Supply Category Select */}
        <div className="flex flex-col gap-1.5 py-2.5 border-b border-slate-100 dark:border-zinc-800/60">
          <label className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
            Supply Category
          </label>
          {(() => {
            const normalizedCategory = (() => {
              if (!supplyCategory) return "B2B";
              const upper = supplyCategory.toUpperCase();
              if (upper === "B2C_SMALL") return "B2CS";
              if (upper === "B2C_LARGE") return "B2CL";
              if (upper === "EXPORT_IGST" || upper === "EXPORT_LUT") return "EXP";
              if (upper === "SEZ_PAYMENT" || upper === "SEZ_LUT") return "SEZ";
              if (upper === "NIL_RATED" || upper === "EXEMPT") return "NIL";
              return upper;
            })();

            return (
              <Select
                value={normalizedCategory}
                onValueChange={(val) => {
                  if (val) onSupplyCategoryChange?.(val);
                }}
              >
                <SelectTrigger className="w-full h-8 text-xs" aria-label="Supply Category">
                  <SelectValue placeholder="Select supply category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="B2B">Business customer (B2B)</SelectItem>
                  <SelectItem value="B2CS">Consumer, small (B2C &lt; ₹2.5L)</SelectItem>
                  <SelectItem value="B2CL">Consumer, large (B2C &gt; ₹2.5L)</SelectItem>
                  <SelectItem value="EXP">Export (with / without IGST)</SelectItem>
                  <SelectItem value="SEZ">Special Economic Zone (SEZ)</SelectItem>
                  <SelectItem value="DEEMED">Deemed Export</SelectItem>
                  <SelectItem value="NIL">Nil Rated / Exempt</SelectItem>
                </SelectContent>
              </Select>
            );
          })()}
        </div>

        {/* 56px Setting Rows */}
        <SettingRow
          label="Reverse Charge (RCM)"
          description="Tax payable under Sec 9(3)/9(4)"
          control={
            <Switch
              aria-label="Reverse Charge (RCM)"
              checked={reverseCharge}
              onCheckedChange={(c) => onReverseChargeChange?.(Boolean(c))}
            />
          }
        />

        <SettingRow
          label="Tax-inclusive prices"
          description="Item rates include GST"
          control={
            <Switch
              aria-label="Tax-inclusive prices"
              checked={taxInclusive}
              onCheckedChange={(c) => onTaxInclusiveChange?.(Boolean(c))}
            />
          }
        />

        <SettingRow
          label="Auto round-off"
          description="Round total to nearest ₹1"
          control={
            <Switch
              aria-label="Auto round-off"
              checked={roundOff}
              onCheckedChange={(c) => onRoundOffChange?.(Boolean(c))}
            />
          }
        />
      </section>

      {/* 3. Currency & Locale Card */}
      <section
        aria-label="Currency and language"
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 pb-2">
          Currency &amp; Localization
        </h3>
        <div className="flex flex-col gap-2 pt-1">
          <div className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-zinc-800/60">
            <span className="text-zinc-600 dark:text-zinc-400">Currency</span>
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">{currency}</span>
          </div>
          <div className="flex items-center justify-between text-xs py-1.5">
            <span className="text-zinc-600 dark:text-zinc-400">Language</span>
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">{language}</span>
          </div>
        </div>
      </section>

      {/* 4. Attachments Card (Dropzone) */}
      <section
        aria-label="Attachments"
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <div className="flex items-center justify-between pb-2">
          <div className="flex items-center gap-1.5">
            <PaperclipIcon className="size-3.5 text-zinc-500" />
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Attachments ({attachments.length})
            </h3>
          </div>
          <span className="text-[11px] text-zinc-400">Max 10 MB</span>
        </div>

        {/* Real Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(false);
            if (e.dataTransfer.files) {
              handleFiles(e.dataTransfer.files);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed p-4 text-center transition-colors",
            isDragging
              ? "border-blue-500 bg-blue-50/50 dark:border-blue-400 dark:bg-blue-950/20"
              : "border-slate-200 bg-slate-50/60 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-950/40 dark:hover:bg-zinc-900",
          )}
        >
          <UploadIcon className="size-4 text-zinc-400" />
          <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
            Click to upload or drag &amp; drop
          </span>
          <span className="text-[10px] text-zinc-400">PDF, PNG, JPG or WEBP</span>
          <Input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
        </div>

        {uploadError && (
          <p className="mt-2 text-[11px] text-rose-600 dark:text-rose-400">
            {uploadError}
          </p>
        )}

        {/* Uploaded attachments list */}
        {attachments.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-100 dark:divide-zinc-800 dark:border-zinc-800">
            {attachments.map((att) => (
              <li
                key={att.id}
                className="flex items-center justify-between gap-2 p-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileTextIcon className="size-3.5 text-zinc-400 shrink-0" />
                  <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                    {att.name}
                  </span>
                  <span className="tabular-nums text-[10px] text-zinc-400 shrink-0">
                    {(att.sizeBytes / 1024).toFixed(0)} KB
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleRemoveAttachment(att.id)}
                  className="size-6 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                  aria-label={`Remove ${att.name}`}
                >
                  <TrashIcon className="size-3" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
