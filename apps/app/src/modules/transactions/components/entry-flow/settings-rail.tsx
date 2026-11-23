"use client";

import * as React from "react";
import type {
  FlowAccount,
  FlowPreview,
} from "@indisoftpro/services/transactions";
import type { EntryFlow } from "@indisoftpro/services/transactions/flows";
import { Button } from "@indisoftpro/ui/components/ui/button";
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
import { AccentColorPicker } from "./accent-color-picker";
import { ShopifyInspector } from "./v3/inspector/ShopifyInspector";
import { PaymentGatewayDialog } from "./v3/dialogs/PaymentGatewayDialog";
import { RemindersSection } from "./sections/reminders-section";
import type {
  CompanyInvoiceProfile,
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
  companyProfile?: CompanyInvoiceProfile;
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
  supplyCategory?: string;
  onSupplyCategoryChange?: (category: string) => void;
  copyLabel?: string;
  onCopyLabelChange?: (label: string) => void;
  reverseCharge?: boolean;
  onReverseChargeChange?: (val: boolean) => void;
  taxInclusive?: boolean;
  onTaxInclusiveChange?: (val: boolean) => void;
  autoRoundOff?: boolean;
  onAutoRoundOffChange?: (val: boolean) => void;
  godowns?: Array<{ id: string; name: string }>;
  selectedGodownId?: string;
  onGodownChange?: (id: string) => void;
  onOpenTemplatesGallery?: () => void;
  lastSavedAt?: string | null;
  voucherNumber?: string;
  numberingSeries?: string;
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
    id: "modern-gst-a4",
    name: "Modern GST A4",
    desc: "FreshBooks-inspired borderless A4 GST invoice with clean hierarchy and HSN summary.",
  },
  {
    id: "thermal-pos-80mm",
    name: "80mm Thermal POS Receipt",
    desc: "Condensed 80mm receipt roll format with monospace figures and UPI QR.",
  },
  {
    id: "classic-tally-gst",
    name: "Classic Tally / Statutory GST Grid",
    desc: "Full bordered Indian GST grid with Seller/Buyer boxes and statutory declaration.",
  },
  {
    id: "minimal-service-proforma",
    name: "Minimalist Service / Proforma Quote",
    desc: "Airy layout tailored for consulting, agencies, and service quotes.",
  },
] as const;

export function SettingsRail({
  flow,
  companyProfile,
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
  attachments = [],
  onAttachmentsChange,
  onJumpToSection,
  preview,
  savedVoucherId = null,
  voucherNumber = "",
  numberingSeries,
  partyAccountId = "",
  supplyCategory = "B2B",
  onSupplyCategoryChange,
  copyLabel = "Original for Recipient",
  onCopyLabelChange,
  reverseCharge = false,
  onReverseChargeChange,
  taxInclusive = false,
  onTaxInclusiveChange,
  autoRoundOff = true,
  onAutoRoundOffChange,
  godowns = [],
  selectedGodownId = "",
  onGodownChange,
  onOpenTemplatesGallery,
  mobileOpen,
  onMobileOpenChange,
}: SettingsRailProps) {
  const [activeSheet, setActiveSheet] = React.useState<ActiveConfigSheet>(null);

  const hasBankConfigured = Boolean(
    companyProfile?.bankAccountNumber ||
    companyProfile?.bankIfsc ||
    companyProfile?.bankName,
  );
  const hasUpiConfigured = Boolean(companyProfile?.upiId);

  const railContent = (
    <ShopifyInspector
      flow={flow}
      documentProps={{
        voucherType: flow.voucherType,
        voucherNumber: voucherNumber || "Draft",
        series:
          numberingSeries || companyProfile?.invoicePrefix || "INV/26-27/",
        onChangeSeries: () => setActiveSheet("style"),
        copyLabel,
        onCopyLabelChange,
        supplyCategory,
        onSupplyCategoryChange,
        reverseCharge,
        onReverseChargeChange,
        taxInclusive,
        onTaxInclusiveChange,
        roundOff: autoRoundOff,
        onRoundOffChange: onAutoRoundOffChange,
        godowns,
        selectedGodownId,
        onGodownChange,
        attachments,
        onAttachmentsChange,
      }}
      collectProps={{
        onlinePayment,
        onOnlinePaymentChange,
        showBankDetails: styleConfig.showBankDetails && hasBankConfigured,
        onShowBankDetailsChange: (val) =>
          onStyleConfigChange({ ...styleConfig, showBankDetails: val }),
        showUpiQr: styleConfig.showUpiQr && hasUpiConfigured,
        onShowUpiQrChange: (val) =>
          onStyleConfigChange({ ...styleConfig, showUpiQr: val }),
        hasBankConfigured,
        hasUpiConfigured,
        lateFee,
        onLateFeeChange,
        onOpenPaymentsSheet: () => setActiveSheet("payments"),
        onGeneratePaymentLink,
        totalAmount: preview?.total ?? "0.00",
        voucherId: savedVoucherId,
        voucherNumber,
        partyAccountId,
      }}
      remindProps={{
        reminders,
        onRemindersChange,
        onOpenRemindersSheet: () => setActiveSheet("reminders"),
        selectedPartyName,
      }}
      booksProps={{
        preview,
        onExpandBooks: () => onJumpToSection?.("accounting"),
        selectedPartyName,
        totalAmount: preview?.total ?? "0.00",
      }}
      styleProps={{
        styleConfig: {
          ...styleConfig,
          showBankDetails: styleConfig.showBankDetails && hasBankConfigured,
          showUpiQr: styleConfig.showUpiQr && hasUpiConfigured,
        },
        hasBankConfigured,
        hasUpiConfigured,
        onStyleConfigChange,
        onOpenGallery:
          onOpenTemplatesGallery ?? (() => setActiveSheet("style")),
        onOpenEditor: () => setActiveSheet("style"),
      }}
    />
  );

  return (
    <div className="flex h-full w-full flex-col">
      <div className="h-full w-full">{railContent}</div>

      {/* Mobile / Tablet Slide-over Sheet */}
      <Sheet open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Entry Settings</SheetTitle>
            <SheetDescription>
              Configure payments, reminders, appearance and attachments for this{" "}
              {flow.noun}.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel className="p-4">{railContent}</SheetPanel>
        </SheetContent>
      </Sheet>

      {/* 1. Online Payments Configuration Dialog */}
      <PaymentGatewayDialog
        open={activeSheet === "payments"}
        onOpenChange={(o) => !o && setActiveSheet(null)}
        config={onlinePayment}
        onConfigUpdated={onOnlinePaymentChange}
      />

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
                Schedule automated WhatsApp &amp; Email reminders before and
                after the due date.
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
                variant="secondary"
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
              <Label className="text-xs font-semibold text-muted-foreground">
                Layout template
              </Label>
              <div className="grid grid-cols-2 gap-2">
                {LAYOUT_TEMPLATES.map((tmpl) => {
                  const isSelected = styleConfig.templateId === tmpl.id;
                  return (
                    <Button
                      key={tmpl.id}
                      type="button"
                      variant={isSelected ? "secondary" : "secondary"}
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
                      <span className="text-xs font-semibold">{tmpl.name}</span>
                      <span className="text-caption text-muted-foreground leading-tight">
                        {tmpl.desc}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label className="text-xs font-semibold text-muted-foreground">
                Accent color
              </Label>
              <AccentColorPicker
                value={styleConfig.accentColor}
                onChange={(accentColor) =>
                  onStyleConfigChange({ ...styleConfig, accentColor })
                }
                showLabels
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label className="text-xs font-semibold text-muted-foreground">
                Document density
              </Label>
              <Select
                items={[
                  { value: "compact", label: "Compact (Dense rows & numbers)" },
                  { value: "comfortable", label: "Comfortable (Standard)" },
                  {
                    value: "spacious",
                    label: "Spacious (Generous whitespace)",
                  },
                ]}
                value={
                  styleConfig.density ??
                  (styleConfig.fontScale === "compact"
                    ? "compact"
                    : styleConfig.fontScale === "relaxed"
                      ? "spacious"
                      : "comfortable")
                }
                onValueChange={(val) => {
                  if (val) {
                    onStyleConfigChange({
                      ...styleConfig,
                      density: val as InvoiceStyleConfig["density"],
                      fontScale:
                        val === "compact"
                          ? "compact"
                          : val === "spacious"
                            ? "relaxed"
                            : "default",
                    });
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select density" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="compact">
                    Compact (Dense rows &amp; numbers)
                  </SelectItem>
                  <SelectItem value="comfortable">
                    Comfortable (Standard)
                  </SelectItem>
                  <SelectItem value="spacious">
                    Spacious (Generous whitespace)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <span className="text-xs font-semibold text-muted-foreground">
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
              variant="secondary"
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
              Automatically generate this {flow.noun} on a schedule with QStash
              background jobs.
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
              <Label className="text-xs font-semibold text-muted-foreground">
                Frequency
              </Label>
              <Select
                items={[
                  { value: "weekly", label: "Weekly" },
                  { value: "monthly", label: "Monthly" },
                  { value: "quarterly", label: "Quarterly" },
                  { value: "yearly", label: "Yearly" },
                ]}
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
              <Label className="text-xs font-semibold text-muted-foreground">
                Generation mode
              </Label>
              <Select
                items={[
                  {
                    value: "draft",
                    label: "Create draft only (Requires manual review)",
                  },
                  { value: "post", label: "Auto-post immediately" },
                ]}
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
                  <SelectItem value="post">Auto-post immediately</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </SheetPanel>
          <SheetFooter>
            <Button
              type="button"
              variant="secondary"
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
              <Label className="text-xs font-semibold text-muted-foreground">
                Fee type
              </Label>
              <Select
                items={[
                  {
                    value: "percentage",
                    label: "Percentage of invoice total (%)",
                  },
                  { value: "flat", label: "Flat amount (INR ₹)" },
                ]}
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
              variant="secondary"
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
                statements are kept strictly in INR. Amounts use Indian
                numbering (lakhs and crores).
              </p>
            </div>
            <div className="rounded-lg border border-border p-3 space-y-1.5">
              <span className="font-semibold text-foreground">
                Document Locale: English (India)
              </span>
              <p className="text-muted-foreground">
                Dates are formatted as DD/MM/YYYY. Statutory amounts in words
                use Indian Lakhs and Crores naming.
              </p>
            </div>
          </SheetPanel>
          <SheetFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setActiveSheet(null)}
            >
              Done
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
