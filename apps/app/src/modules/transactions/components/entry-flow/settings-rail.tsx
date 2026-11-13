"use client";

import * as React from "react";
import type { FlowAccount, FlowPreview } from "@indisoftpro/services/transactions";
import type { EntryFlow } from "@indisoftpro/services/transactions/flows";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  AlarmClockIcon,
  CreditCardIcon,
  FileTextIcon,
  IndianRupeeIcon,
  PaletteIcon,
  PaperclipIcon,
  TrashIcon,
  UploadIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetTitle,
} from "@indisoftpro/ui/components/ui/sheet";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { cn } from "@indisoftpro/ui/lib/utils";
import { RailCard, SettingRow } from "./v3/rail/RailCard";
import { AccountingImpactSection } from "./sections/accounting-impact-section";
import { ActivityTimelineSection } from "./sections/activity-timeline-section";
import { verifyFileMagicBytes } from "./sections/notes-attachments-section";
import { RemindersSection } from "./sections/reminders-section";
import type {
  InvoiceStyleConfig,
  LateFeeConfig,
  LayoutTemplateId,
  OnlinePaymentConfig,
  RecurringEntryConfig,
  ReminderScheduleState,
  VoucherAttachmentItem,
  VoucherSectionId,
} from "./types";

export interface SettingsRailProps {
  flow: EntryFlow;
  selectedPartyName: string | null;
  styleConfig: InvoiceStyleConfig;
  onStyleConfigChange: (next: InvoiceStyleConfig) => void;
  onlinePayment: OnlinePaymentConfig;
  onOnlinePaymentChange: (next: OnlinePaymentConfig) => void;
  onGeneratePaymentLink?: () => void;
  recurring: RecurringEntryConfig;
  onRecurringChange: (next: RecurringEntryConfig) => void;
  reminders: ReminderScheduleState;
  onRemindersChange: (next: ReminderScheduleState) => void;
  lateFee: LateFeeConfig;
  onLateFeeChange: (next: LateFeeConfig) => void;
  attachPdfToEmails: boolean;
  onAttachPdfToEmailsChange: (next: boolean) => void;
  attachments?: VoucherAttachmentItem[];
  onAttachmentsChange?: (next: VoucherAttachmentItem[]) => void;
  attachmentCount?: number;
  onJumpToSection?: (sectionId: VoucherSectionId) => void;
  preview: FlowPreview | null;
  previewPending?: boolean;
  accounts?: FlowAccount[];
  savedVoucherId?: string | null;
  lastSavedAt?: string | null;
  voucherNumber?: string;
  partyAccountId?: string;
  hasPartyOrNotRequired?: boolean;
  hasVoucherNumber?: boolean;
  hasValidLines?: boolean;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}

type ActiveConfigSheet =
  | null
  | "payments"
  | "style"
  | "recurring"
  | "late-fees"
  | "currency"
  | "reminders";

const LAYOUT_TEMPLATES: readonly {
  id: LayoutTemplateId;
  name: string;
  desc: string;
}[] = [
  {
    id: "classic",
    name: "Classic GST",
    desc: "Full bordered GST tax invoice with HSN summary & signatory block.",
  },
  {
    id: "modern",
    name: "Modern Studio",
    desc: "Clean editorial hierarchy with bold Amount Due callout.",
  },
  {
    id: "minimal",
    name: "Minimal Paper",
    desc: "Borderless whitespace-led layout for consulting & services.",
  },
  {
    id: "thermal",
    name: "Compact 80mm Thermal",
    desc: "Monospace counter receipt formatted for 80mm POS printers.",
  },
] as const;

const ACCENT_SWATCHES: readonly {
  id: InvoiceStyleConfig["accentColor"];
  name: string;
  bgClass: string;
}[] = [
  { id: "slate", name: "Slate", bgClass: "bg-slate-700" },
  { id: "blue", name: "Blue", bgClass: "bg-blue-600" },
  { id: "emerald", name: "Emerald", bgClass: "bg-emerald-600" },
  { id: "indigo", name: "Indigo", bgClass: "bg-indigo-600" },
  { id: "amber", name: "Amber", bgClass: "bg-amber-600" },
] as const;

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export function SettingsRail({
  flow,
  selectedPartyName,
  styleConfig,
  onStyleConfigChange,
  onlinePayment,
  onOnlinePaymentChange,
  onGeneratePaymentLink,
  recurring,
  onRecurringChange,
  reminders,
  onRemindersChange,
  lateFee,
  onLateFeeChange,
  attachPdfToEmails,
  onAttachPdfToEmailsChange,
  attachments = [],
  onAttachmentsChange,
  attachmentCount = 0,
  preview,
  previewPending = false,
  accounts = [],
  savedVoucherId = null,
  lastSavedAt = null,
  voucherNumber = "",
  partyAccountId = "",
  mobileOpen,
  onMobileOpenChange,
}: SettingsRailProps) {
  const [activeSheet, setActiveSheet] = React.useState<ActiveConfigSheet>(null);

  // Card toggle state
  const [openCards, setOpenCards] = React.useState<Record<string, boolean>>({
    "get-paid": true,
    reminders: true,
    style: false,
    attachments: false,
    books: true,
    history: false,
  });

  const toggleCard = (cardId: string) => {
    setOpenCards((prev) => ({ ...prev, [cardId]: !prev[cardId] }));
  };

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = React.useState<string | null>(null);

  const activeRemindersCount = reminders.rules.filter((r) => r.enabled).length;
  const templateMeta =
    LAYOUT_TEMPLATES.find((t) => t.id === styleConfig.templateId) ??
    LAYOUT_TEMPLATES[0]!;

  const totalAttachments = attachments.length > 0 ? attachments.length : attachmentCount;

  // File upload processing with magic bytes check
  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !onAttachmentsChange) return;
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
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer.files) {
      handleFiles(e.dataTransfer.files);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleRemoveAttachment = (id: string) => {
    if (!onAttachmentsChange) return;
    onAttachmentsChange(attachments.filter((a) => a.id !== id));
  };

  const railContent = (
    <div className="flex flex-col gap-3">
      {/* 1. GET PAID */}
      <RailCard
        id="get-paid"
        title="Get Paid"
        icon={CreditCardIcon}
        isOpen={Boolean(openCards["get-paid"])}
        onToggle={() => toggleCard("get-paid")}
        status={
          <Badge
            variant={
              onlinePayment.cashfreeConfigured && onlinePayment.enabled
                ? "success-light"
                : "secondary"
            }
          >
            {!onlinePayment.cashfreeConfigured
              ? "Not connected"
              : onlinePayment.enabled
                ? "Active"
                : "Off"}
          </Badge>
        }
      >
        <div className="flex flex-col">
          <SettingRow
            label="Accept online payments"
            description="Cashfree UPI QR & Netbanking"
            control={
              <Switch
                checked={onlinePayment.enabled}
                onCheckedChange={(c) =>
                  onOnlinePaymentChange({
                    ...onlinePayment,
                    enabled: Boolean(c),
                  })
                }
              />
            }
          />
          <SettingRow
            label="Show bank details"
            description="Print IFSC & Account No."
            control={
              <Switch
                checked={styleConfig.showBankDetails}
                onCheckedChange={(c) =>
                  onStyleConfigChange({
                    ...styleConfig,
                    showBankDetails: Boolean(c),
                  })
                }
              />
            }
          />
          <SettingRow
            label="Show UPI QR code"
            description="Print scan-to-pay QR"
            control={
              <Switch
                checked={styleConfig.showUpiQr}
                onCheckedChange={(c) =>
                  onStyleConfigChange({
                    ...styleConfig,
                    showUpiQr: Boolean(c),
                  })
                }
              />
            }
          />
          <div className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setActiveSheet("payments")}
              className="w-full text-xs"
            >
              Configure gateway &amp; keys...
            </Button>
          </div>
        </div>
      </RailCard>

      {/* 2. REMINDERS */}
      {(flow.id === "sale" || flow.id === "purchase") && (
        <RailCard
          id="reminders"
          title="Reminders"
          icon={AlarmClockIcon}
          isOpen={Boolean(openCards["reminders"])}
          onToggle={() => toggleCard("reminders")}
          status={
            <Badge variant={reminders.enabled ? "success-light" : "secondary"}>
              {reminders.enabled ? `${activeRemindersCount} active` : "Off"}
            </Badge>
          }
        >
          <div className="flex flex-col">
            <SettingRow
              label="Automated follow-ups"
              description={
                reminders.enabled
                  ? `${activeRemindersCount} reminder rule${activeRemindersCount === 1 ? "" : "s"} scheduled`
                  : "Due-date follow-ups turned off"
              }
              control={
                <Switch
                  checked={reminders.enabled}
                  onCheckedChange={(c) =>
                    onRemindersChange({
                      ...reminders,
                      enabled: Boolean(c),
                    })
                  }
                />
              }
            />
            <div className="py-2 text-[11px] text-muted-foreground">
              {reminders.enabled
                ? "Rules: 3 days before · On due date · 7 days after."
                : "Turn on to automatically follow up with customers via Email or WhatsApp."}
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setActiveSheet("reminders")}
              className="w-full text-xs"
            >
              Edit schedule &amp; templates...
            </Button>
          </div>
        </RailCard>
      )}

      {/* 3. LOOK & FEEL */}
      <RailCard
        id="style"
        title="Look & Feel"
        icon={PaletteIcon}
        isOpen={Boolean(openCards["style"])}
        onToggle={() => toggleCard("style")}
        status={
          <span className="text-[11px] font-medium text-foreground">
            {templateMeta.name}
          </span>
        }
      >
        <div className="flex flex-col gap-3">
          {/* Quick template selector */}
          <div className="flex flex-col gap-1.5">
            <Label className="text-[11px] font-medium text-muted-foreground">
              Document Template
            </Label>
            <div className="grid grid-cols-2 gap-1.5">
              {LAYOUT_TEMPLATES.map((tmpl) => (
                <Button
                  key={tmpl.id}
                  type="button"
                  variant={styleConfig.templateId === tmpl.id ? "secondary" : "outline"}
                  size="xs"
                  onClick={() =>
                    onStyleConfigChange({
                      ...styleConfig,
                      templateId: tmpl.id,
                    })
                  }
                  className="h-8 justify-start text-[11px] font-medium"
                >
                  {tmpl.name}
                </Button>
              ))}
            </div>
          </div>

          {/* Quick accent color picker */}
          <div className="flex flex-col gap-1.5">
            <Label className="text-[11px] font-medium text-muted-foreground">
              Accent Color
            </Label>
            <div className="flex items-center gap-2">
              {ACCENT_SWATCHES.map((swatch) => (
                <Button
                  key={swatch.id}
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() =>
                    onStyleConfigChange({
                      ...styleConfig,
                      accentColor: swatch.id,
                    })
                  }
                  className={cn(
                    "size-6 rounded-full p-0 transition-transform hover:scale-110",
                    swatch.bgClass,
                    styleConfig.accentColor === swatch.id &&
                      "ring-2 ring-foreground ring-offset-2 ring-offset-card",
                  )}
                  aria-label={swatch.name}
                />
              ))}
            </div>
          </div>

          <SettingRow
            label="Authorised signatory"
            description="Show signature block"
            control={
              <Switch
                checked={styleConfig.showSignatureBlock}
                onCheckedChange={(c) =>
                  onStyleConfigChange({
                    ...styleConfig,
                    showSignatureBlock: Boolean(c),
                  })
                }
              />
            }
          />

          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => setActiveSheet("style")}
            className="w-full text-xs"
          >
            More style options...
          </Button>
        </div>
      </RailCard>

      {/* 4. ATTACHMENTS */}
      <RailCard
        id="attachments"
        title="Attachments"
        icon={PaperclipIcon}
        isOpen={Boolean(openCards["attachments"])}
        onToggle={() => toggleCard("attachments")}
        status={
          <Badge variant="secondary">
            {totalAttachments} file{totalAttachments === 1 ? "" : "s"}
          </Badge>
        }
      >
        <div className="flex flex-col gap-3">
          {/* File dropzone */}
          <div
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-border/80 bg-muted/20 px-4 py-4 text-center hover:bg-muted/30 transition-colors cursor-pointer"
            onClick={() => fileInputRef.current?.click()}
          >
            <UploadIcon className="size-4 text-muted-foreground" />
            <span className="text-xs font-medium text-foreground">
              Drop files here or browse
            </span>
            <span className="text-[10px] text-muted-foreground">
              Genuine PDF, PNG, JPG ≤ 10 MB
            </span>
            <Input
              ref={fileInputRef}
              type="file"
              multiple
              accept="application/pdf,image/png,image/jpeg,image/webp"
              onChange={(e) => handleFiles(e.target.files)}
              className="sr-only hidden"
            />
          </div>

          {uploadError && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-[11px] text-destructive">
              {uploadError}
            </div>
          )}

          {/* List of uploaded attachments */}
          {attachments.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {attachments.map((file) => (
                <div
                  key={file.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-border/50 bg-muted/30 px-2 py-1.5 text-[11px]"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <PaperclipIcon className="size-3 shrink-0 text-muted-foreground" />
                    <span className="truncate font-medium text-foreground">
                      {file.name}
                    </span>
                    <span className="shrink-0 text-muted-foreground">
                      ({(file.sizeBytes / 1024).toFixed(0)} KB)
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemoveAttachment(file.id)}
                    className="size-5 text-muted-foreground hover:text-destructive"
                  >
                    <TrashIcon className="size-3" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          <SettingRow
            label="Attach PDF to emails"
            description="Send PDF copy when emailing"
            control={
              <Switch
                checked={attachPdfToEmails}
                onCheckedChange={onAttachPdfToEmailsChange}
              />
            }
          />
        </div>
      </RailCard>

      {/* 5. HOW THIS AFFECTS YOUR BOOKS */}
      <RailCard
        id="books"
        title="How this affects your books"
        icon={IndianRupeeIcon}
        isOpen={Boolean(openCards["books"])}
        onToggle={() => toggleCard("books")}
        status={
          preview && preview.lines.length >= 2 ? (
            <Badge variant="success-light">Balanced ✓</Badge>
          ) : (
            <Badge variant="secondary">Updating...</Badge>
          )
        }
      >
        <AccountingImpactSection
          preview={preview}
          previewPending={previewPending}
          accounts={accounts}
        />
      </RailCard>

      {/* 6. HISTORY & AUDIT */}
      <RailCard
        id="history"
        title="History & Audit"
        icon={FileTextIcon}
        isOpen={Boolean(openCards["history"])}
        onToggle={() => toggleCard("history")}
        status={
          <Badge variant={savedVoucherId ? "info-light" : "secondary"}>
            {savedVoucherId ? "Saved" : "Draft"}
          </Badge>
        }
      >
        <ActivityTimelineSection
          voucherId={savedVoucherId}
          lastSavedAt={lastSavedAt}
        />
      </RailCard>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Rail (320px) */}
      <aside
        aria-label="Invoice settings rail"
        className="hidden w-[340px] shrink-0 xl:block print:hidden"
      >
        <div className="sticky top-16">{railContent}</div>
      </aside>

      {/* Mobile / Tablet Slide-over Sheet */}
      <Sheet open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Entry Settings</SheetTitle>
            <SheetDescription>
              Configure payments, reminders, appearance and attachments for this {flow.noun}.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel className="p-4">{railContent}</SheetPanel>
        </SheetContent>
      </Sheet>

      {/* 1. Online Payments Configuration Sheet */}
      <Sheet
        open={activeSheet === "payments"}
        onOpenChange={(o) => !o && setActiveSheet(null)}
      >
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Accept Online Payments</SheetTitle>
            <SheetDescription>
              Let customers pay via UPI QR, credit/debit cards, and netbanking
              through Cashfree Payments.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">
                  Enable online payment link &amp; UPI QR
                </span>
                <span className="text-xs text-muted-foreground">
                  Embeds a payable link and scannable UPI QR on the invoice.
                </span>
              </div>
              <Switch
                checked={onlinePayment.enabled}
                onCheckedChange={(checked) =>
                  onOnlinePaymentChange({
                    ...onlinePayment,
                    enabled: Boolean(checked),
                  })
                }
              />
            </div>

            <div className="flex flex-col gap-2.5 rounded-lg border border-border p-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Allowed payment rails
              </span>
              <Label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                <span>UPI (GPay, PhonePe, Paytm, BHIM)</span>
                <Checkbox
                  checked={onlinePayment.allowUpi}
                  onCheckedChange={(c) =>
                    onOnlinePaymentChange({
                      ...onlinePayment,
                      allowUpi: Boolean(c),
                    })
                  }
                />
              </Label>
              <Label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                <span>Cards (RuPay, Visa, Mastercard)</span>
                <Checkbox
                  checked={onlinePayment.allowCards}
                  onCheckedChange={(c) =>
                    onOnlinePaymentChange({
                      ...onlinePayment,
                      allowCards: Boolean(c),
                    })
                  }
                />
              </Label>
              <Label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                <span>Netbanking (all Indian banks)</span>
                <Checkbox
                  checked={onlinePayment.allowNetbanking}
                  onCheckedChange={(c) =>
                    onOnlinePaymentChange({
                      ...onlinePayment,
                      allowNetbanking: Boolean(c),
                    })
                  }
                />
              </Label>
            </div>

            <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Cashfree Gateway Status
              </span>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  Cashfree App Keys
                </span>
                <Badge
                  variant={
                    onlinePayment.cashfreeConfigured ? "success-light" : "secondary"
                  }
                >
                  {onlinePayment.cashfreeConfigured ? "CONFIGURED" : "NOT SET"}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  Payment Link Status
                </span>
                <span className="text-xs font-medium uppercase">
                  {onlinePayment.paymentStatus}
                </span>
              </div>
            </div>

            {onGeneratePaymentLink && (
              <Button
                type="button"
                variant="outline"
                onClick={onGeneratePaymentLink}
                className="w-full"
              >
                Generate Payment Link Now
              </Button>
            )}
          </SheetPanel>
          <SheetFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setActiveSheet(null)}
            >
              Done
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* 2. Reminders Configuration Sheet */}
      {(flow.id === "sale" || flow.id === "purchase") && (
        <Sheet
          open={activeSheet === "reminders"}
          onOpenChange={(o) => !o && setActiveSheet(null)}
        >
          <SheetContent side="right">
            <SheetHeader>
              <SheetTitle>Payment Reminders</SheetTitle>
              <SheetDescription>
                Schedule automated WhatsApp &amp; Email reminders before and after the due date.
              </SheetDescription>
            </SheetHeader>
            <SheetPanel className="flex flex-col gap-4">
              <RemindersSection
                reminders={reminders}
                onRemindersChange={onRemindersChange}
                onlinePayment={onlinePayment}
                onOnlinePaymentChange={onOnlinePaymentChange}
                voucherId={savedVoucherId}
                voucherNumber={voucherNumber}
                partyAccountId={partyAccountId}
                partyName={selectedPartyName}
                grandTotal={preview?.total ?? "0.00"}
              />
            </SheetPanel>
            <SheetFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setActiveSheet(null)}
              >
                Done
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      )}

      {/* 3. Customize Invoice Style Sheet */}
      <Sheet
        open={activeSheet === "style"}
        onOpenChange={(o) => !o && setActiveSheet(null)}
      >
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Customize Invoice Style</SheetTitle>
            <SheetDescription>
              Change templates, typography, accent color, and document layout
              options.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Layout template
              </Label>
              <div className="grid grid-cols-2 gap-2">
                {LAYOUT_TEMPLATES.map((tmpl) => {
                  const isSelected = styleConfig.templateId === tmpl.id;
                  return (
                    <Button
                      key={tmpl.id}
                      type="button"
                      variant={isSelected ? "secondary" : "outline"}
                      onClick={() =>
                        onStyleConfigChange({
                          ...styleConfig,
                          templateId: tmpl.id,
                        })
                      }
                      className={cn(
                        "h-auto flex-col items-start gap-1 p-2.5 text-left",
                        isSelected && "ring-1 ring-foreground",
                      )}
                    >
                      <span className="text-xs font-semibold">
                        {tmpl.name}
                      </span>
                      <span className="text-[10px] text-muted-foreground leading-tight">
                        {tmpl.desc}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Accent color
              </Label>
              <div className="flex flex-wrap gap-2">
                {ACCENT_SWATCHES.map((swatch) => (
                  <Button
                    key={swatch.id}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      onStyleConfigChange({
                        ...styleConfig,
                        accentColor: swatch.id,
                      })
                    }
                    className={cn(
                      "flex items-center gap-2",
                      styleConfig.accentColor === swatch.id &&
                        "border-foreground font-semibold",
                    )}
                  >
                    <span
                      className={cn("size-3.5 rounded-full border border-black/20", swatch.bgClass)}
                    />
                    <span>{swatch.name}</span>
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Document density &amp; scale
              </Label>
              <Select
                value={styleConfig.fontScale}
                onValueChange={(val) => {
                  if (val) {
                    onStyleConfigChange({
                      ...styleConfig,
                      fontScale: val as InvoiceStyleConfig["fontScale"],
                    });
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="compact">Compact (Dense numbers &amp; tables)</SelectItem>
                  <SelectItem value="default">Default (Balanced spacing)</SelectItem>
                  <SelectItem value="relaxed">Relaxed (Generous margins)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Document Sections
              </span>
              <Label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                <span>Show company logo</span>
                <Switch
                  checked={styleConfig.logoPosition !== "hidden"}
                  onCheckedChange={(c) =>
                    onStyleConfigChange({
                      ...styleConfig,
                      logoPosition: c ? "left" : "hidden",
                    })
                  }
                />
              </Label>
              <Label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                <span>Show bank details</span>
                <Switch
                  checked={styleConfig.showBankDetails}
                  onCheckedChange={(c) =>
                    onStyleConfigChange({
                      ...styleConfig,
                      showBankDetails: Boolean(c),
                    })
                  }
                />
              </Label>
              <Label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                <span>Show UPI QR code</span>
                <Switch
                  checked={styleConfig.showUpiQr}
                  onCheckedChange={(c) =>
                    onStyleConfigChange({
                      ...styleConfig,
                      showUpiQr: Boolean(c),
                    })
                  }
                />
              </Label>
              <Label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                <span>Show authorised signatory block</span>
                <Switch
                  checked={styleConfig.showSignatureBlock}
                  onCheckedChange={(c) =>
                    onStyleConfigChange({
                      ...styleConfig,
                      showSignatureBlock: Boolean(c),
                    })
                  }
                />
              </Label>
            </div>
          </SheetPanel>
          <SheetFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setActiveSheet(null)}
            >
              Done
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* 4. Make Recurring Sheet */}
      <Sheet
        open={activeSheet === "recurring"}
        onOpenChange={(o) => !o && setActiveSheet(null)}
      >
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Make Recurring</SheetTitle>
            <SheetDescription>
              Automatically generate this {flow.noun} on a schedule with
              QStash background jobs.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">
                  Enable recurring schedule
                </span>
                <span className="text-xs text-muted-foreground">
                  Spawns drafts or auto-posts according to frequency.
                </span>
              </div>
              <Switch
                checked={recurring.enabled}
                onCheckedChange={(checked) =>
                  onRecurringChange({
                    ...recurring,
                    enabled: Boolean(checked),
                  })
                }
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Frequency
              </Label>
              <Select
                value={recurring.frequency}
                onValueChange={(val) => {
                  if (val) {
                    onRecurringChange({
                      ...recurring,
                      frequency: val as RecurringEntryConfig["frequency"],
                    });
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="weekly">Weekly</SelectItem>
                  <SelectItem value="monthly">Monthly</SelectItem>
                  <SelectItem value="quarterly">Quarterly</SelectItem>
                  <SelectItem value="yearly">Yearly</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Generation mode
              </Label>
              <Select
                value={recurring.mode}
                onValueChange={(val) => {
                  if (val) {
                    onRecurringChange({
                      ...recurring,
                      mode: val as RecurringEntryConfig["mode"],
                    });
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">
                    Create draft only (Requires manual review)
                  </SelectItem>
                  <SelectItem value="post">
                    Auto-post immediately
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </SheetPanel>
          <SheetFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setActiveSheet(null)}
            >
              Done
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* 5. Charge Late Fees Sheet */}
      <Sheet
        open={activeSheet === "late-fees"}
        onOpenChange={(o) => !o && setActiveSheet(null)}
      >
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Charge Late Fees</SheetTitle>
            <SheetDescription>
              Automatically apply a percentage or flat-fee penalty for overdue
              invoices.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">
                  Enable late payment fees
                </span>
                <span className="text-xs text-muted-foreground">
                  Applied as a separate debit line after the grace period
                  expires.
                </span>
              </div>
              <Switch
                checked={lateFee.enabled}
                onCheckedChange={(checked) =>
                  onLateFeeChange({
                    ...lateFee,
                    enabled: Boolean(checked),
                  })
                }
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Fee type
              </Label>
              <Select
                value={lateFee.feeType}
                onValueChange={(val) => {
                  if (val) {
                    onLateFeeChange({
                      ...lateFee,
                      feeType: val as LateFeeConfig["feeType"],
                    });
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="percentage">
                    Percentage of invoice total (%)
                  </SelectItem>
                  <SelectItem value="flat">Flat amount (INR ₹)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label
                  htmlFor="late-fee-value-input"
                  className="text-xs text-muted-foreground"
                >
                  {lateFee.feeType === "percentage" ? "Rate (%)" : "Amount (₹)"}
                </Label>
                <Input
                  id="late-fee-value-input"
                  value={lateFee.value}
                  onChange={(e) =>
                    onLateFeeChange({ ...lateFee, value: e.target.value })
                  }
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label
                  htmlFor="late-fee-grace-input"
                  className="text-xs text-muted-foreground"
                >
                  Grace days
                </Label>
                <Input
                  id="late-fee-grace-input"
                  type="number"
                  value={lateFee.graceDays}
                  onChange={(e) =>
                    onLateFeeChange({
                      ...lateFee,
                      graceDays: Number(e.target.value) || 0,
                    })
                  }
                />
              </div>
            </div>
          </SheetPanel>
          <SheetFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setActiveSheet(null)}
            >
              Done
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* 6. Currency & Language Sheet */}
      <Sheet
        open={activeSheet === "currency"}
        onOpenChange={(o) => !o && setActiveSheet(null)}
      >
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Currency &amp; Language</SheetTitle>
            <SheetDescription>
              Statutory currency and locale settings for Indisoftpro books.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel className="flex flex-col gap-3 text-xs">
            <div className="rounded-lg border border-border p-3 space-y-1.5">
              <span className="font-semibold text-foreground">
                Base Currency: Indian Rupee (INR · ₹)
              </span>
              <p className="text-muted-foreground">
                All ledger postings, GST returns (GSTR-1 / 3B), and financial
                statements are kept strictly in INR. Amounts use Indian numbering
                (lakhs and crores).
              </p>
            </div>
            <div className="rounded-lg border border-border p-3 space-y-1.5">
              <span className="font-semibold text-foreground">
                Document Locale: English (India)
              </span>
              <p className="text-muted-foreground">
                Dates are formatted as DD/MM/YYYY. Statutory amounts in words use
                Indian Lakhs and Crores naming.
              </p>
            </div>
          </SheetPanel>
          <SheetFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setActiveSheet(null)}
            >
              Done
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
