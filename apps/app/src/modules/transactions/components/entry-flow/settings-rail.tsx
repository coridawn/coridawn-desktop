"use client";

import { useState } from "react";
import type { FlowPreview } from "@indisoftpro/services/transactions";
import type { EntryFlow } from "@indisoftpro/services/transactions/flows";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card, CardContent } from "@indisoftpro/ui/components/ui/card";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  AlarmClockIcon,
  CheckCircle2Icon,
  ChevronRightIcon,
  CreditCardIcon,
  IndianRupeeIcon,
  PaletteIcon,
  PaperclipIcon,
  RepeatIcon,
  TagIcon,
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
import { formatInr } from "./indian-states";
import type {
  InvoiceStyleConfig,
  LateFeeConfig,
  LayoutTemplateId,
  OnlinePaymentConfig,
  RecurringEntryConfig,
  ReminderScheduleState,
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
  attachmentCount: number;
  onJumpToSection: (sectionId: VoucherSectionId) => void;
  preview: FlowPreview | null;
  hasPartyOrNotRequired: boolean;
  hasVoucherNumber: boolean;
  hasValidLines: boolean;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}

type ActiveConfigSheet =
  | null
  | "payments"
  | "style"
  | "recurring"
  | "late-fees"
  | "currency";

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
  onRemindersChange: _onRemindersChange,
  lateFee,
  onLateFeeChange,
  attachPdfToEmails,
  onAttachPdfToEmailsChange,
  attachmentCount,
  onJumpToSection,
  preview,
  hasPartyOrNotRequired,
  hasVoucherNumber,
  hasValidLines,
  mobileOpen,
  onMobileOpenChange,
}: SettingsRailProps) {
  const [activeSheet, setActiveSheet] = useState<ActiveConfigSheet>(null);

  const activeRemindersCount = reminders.rules.filter((r) => r.enabled).length;
  const templateMeta =
    LAYOUT_TEMPLATES.find((t) => t.id === styleConfig.templateId) ??
    LAYOUT_TEMPLATES[0]!;

  const checklistSteps = [
    { label: "1. Party & Date", done: hasPartyOrNotRequired },
    { label: "2. Document Number", done: hasVoucherNumber },
    { label: "3. Line Items & GST", done: hasValidLines },
    {
      label: "4. Double-entry balanced",
      done: Boolean(preview && preview.lines.length >= 2),
    },
  ];
  const completedSteps = checklistSteps.filter((s) => s.done).length;
  const totalTaxDisplay = preview
    ? (
        Number(preview.tax.cgst || 0) +
        Number(preview.tax.sgst || 0) +
        Number(preview.tax.igst || 0) +
        Number(preview.tax.cess || 0)
      ).toFixed(2)
    : "0.00";

  const railContent = (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-sm font-semibold tracking-tight text-foreground">
                Settings
              </h2>
              <p className="text-xs text-muted-foreground">
                For This {flow.noun}
              </p>
            </div>
            <Badge variant="success-light">GST Ready</Badge>
          </div>

          <div className="flex flex-col divide-y divide-border">
            {/* 1. Accept Online Payments */}
            <Button
              type="button"
              variant="ghost"
              onClick={() => setActiveSheet("payments")}
              className="w-full justify-between py-3 text-left font-normal"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <CreditCardIcon
                  className="size-4 shrink-0 text-muted-foreground mt-0.5"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-sm font-medium text-foreground">
                    Accept Online Payments
                  </span>
                  <span className="text-xs text-muted-foreground truncate">
                    UPI QR, Cards &amp; Netbanking via Cashfree
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Badge
                  variant={
                    onlinePayment.enabled ? "success-light" : "secondary"
                  }
                >
                  {onlinePayment.enabled ? "YES" : "NO"}
                </Badge>
                <ChevronRightIcon
                  className="size-4 text-muted-foreground"
                  aria-hidden="true"
                />
              </div>
            </Button>

            {/* 2. Customize Invoice Style */}
            <Button
              type="button"
              variant="ghost"
              onClick={() => setActiveSheet("style")}
              className="w-full justify-between py-3 text-left font-normal"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <PaletteIcon
                  className="size-4 shrink-0 text-muted-foreground mt-0.5"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-sm font-medium text-foreground">
                    Customize Invoice Style
                  </span>
                  <span className="text-xs text-muted-foreground truncate">
                    {templateMeta.name} · {styleConfig.accentColor}
                  </span>
                </div>
              </div>
              <ChevronRightIcon
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </Button>

            {/* 3. Make Recurring */}
            <Button
              type="button"
              variant="ghost"
              onClick={() => setActiveSheet("recurring")}
              className="w-full justify-between py-3 text-left font-normal"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <RepeatIcon
                  className="size-4 shrink-0 text-muted-foreground mt-0.5"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-sm font-medium text-foreground">
                    Make Recurring
                  </span>
                  <span className="text-xs text-muted-foreground truncate">
                    {recurring.enabled
                      ? `Every ${recurring.frequency} (${recurring.mode})`
                      : "Bill your clients automatically"}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Badge
                  variant={recurring.enabled ? "success-light" : "secondary"}
                >
                  {recurring.enabled ? "YES" : "NO"}
                </Badge>
                <ChevronRightIcon
                  className="size-4 text-muted-foreground"
                  aria-hidden="true"
                />
              </div>
            </Button>
          </div>

          {/* Client / Party Specific Settings */}
          <div className="border-t border-border pt-2">
            <p className="text-xs font-medium text-muted-foreground pb-1">
              For {selectedPartyName || "Selected Party"}
            </p>
            <div className="flex flex-col divide-y divide-border">
              {/* 4. Send Reminders */}
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  onMobileOpenChange(false);
                  onJumpToSection("reminders");
                }}
                className="w-full justify-between py-3 text-left font-normal"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlarmClockIcon
                    className="size-4 shrink-0 text-muted-foreground mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-sm font-medium text-foreground">
                      Send Reminders
                    </span>
                    <span className="text-xs text-muted-foreground truncate">
                      {reminders.enabled
                        ? `${activeRemindersCount} rule${activeRemindersCount === 1 ? "" : "s"} active`
                        : "Automated due-date follow-ups"}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Badge
                    variant={reminders.enabled ? "success-light" : "secondary"}
                  >
                    {reminders.enabled ? "YES" : "NO"}
                  </Badge>
                  <ChevronRightIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
              </Button>

              {/* 5. Charge Late Fees */}
              <Button
                type="button"
                variant="ghost"
                onClick={() => setActiveSheet("late-fees")}
                className="w-full justify-between py-3 text-left font-normal"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <TagIcon
                    className="size-4 shrink-0 text-muted-foreground mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-sm font-medium text-foreground">
                      Charge Late Fees
                    </span>
                    <span className="text-xs text-muted-foreground truncate">
                      {lateFee.enabled
                        ? `${lateFee.feeType === "percentage" ? `${lateFee.value}%` : `₹${lateFee.value}`} after ${lateFee.graceDays}d`
                        : "Percentage or flat-rate fees"}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Badge
                    variant={lateFee.enabled ? "warning-light" : "secondary"}
                  >
                    {lateFee.enabled ? "YES" : "NO"}
                  </Badge>
                  <ChevronRightIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
              </Button>

              {/* 6. Currency & Language */}
              <Button
                type="button"
                variant="ghost"
                onClick={() => setActiveSheet("currency")}
                className="w-full justify-between py-3 text-left font-normal"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <IndianRupeeIcon
                    className="size-4 shrink-0 text-muted-foreground mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-sm font-medium text-foreground">
                      Currency &amp; Language
                    </span>
                    <span className="text-xs text-muted-foreground truncate">
                      INR (₹) · English (India, Lakh/Crore)
                    </span>
                  </div>
                </div>
                <ChevronRightIcon
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </Button>

              {/* 7. Invoice Attachments */}
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  onAttachPdfToEmailsChange(!attachPdfToEmails);
                  onJumpToSection("notes");
                }}
                className="w-full justify-between py-3 text-left font-normal"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <PaperclipIcon
                    className="size-4 shrink-0 text-muted-foreground mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-sm font-medium text-foreground">
                      Invoice Attachments
                    </span>
                    <span className="text-xs text-muted-foreground truncate">
                      Attach PDF copy to emails ({attachmentCount} file
                      {attachmentCount === 1 ? "" : "s"})
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Badge
                    variant={attachPdfToEmails ? "success-light" : "secondary"}
                  >
                    {attachPdfToEmails ? "YES" : "NO"}
                  </Badge>
                  <ChevronRightIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Entry Readiness & Live Totals Card */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Entry Guide
            </span>
            <Badge
              variant={completedSteps === 4 ? "success-light" : "info-light"}
            >
              {completedSteps}/4
            </Badge>
          </div>

          <ul className="flex flex-col gap-1.5">
            {checklistSteps.map((step) => (
              <li
                key={step.label}
                className="flex items-center gap-2 text-xs text-muted-foreground"
              >
                <CheckCircle2Icon
                  className={`size-3.5 shrink-0 ${
                    step.done ? "text-foreground" : "opacity-30"
                  }`}
                  aria-hidden="true"
                />
                <span className={step.done ? "text-foreground font-medium" : ""}>
                  {step.label}
                </span>
              </li>
            ))}
          </ul>

          <div className="border-t border-border pt-3 flex flex-col gap-1.5 text-xs tabular-nums">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Taxable value</span>
              <span>{formatInr(preview?.tax.taxableValue ?? "0.00")}</span>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Total GST</span>
              <span>{formatInr(totalTaxDisplay)}</span>
            </div>
            <div className="flex items-center justify-between font-semibold text-sm text-foreground pt-1 border-t border-border/60">
              <span>Total amount</span>
              <span>{formatInr(preview?.total ?? "0.00")}</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Rail */}
      <aside
        aria-label="Invoice settings rail"
        className="hidden xl:block xl:w-80 xl:shrink-0 print:hidden"
      >
        <div className="sticky top-16">{railContent}</div>
      </aside>

      {/* Mobile / Tablet Slide-over Sheet */}
      <Sheet open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Entry Settings</SheetTitle>
            <SheetDescription>
              Configure payments, style, recurring schedule, and reminders for
              this {flow.noun.toLowerCase()}.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel>{railContent}</SheetPanel>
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
            <div className="flex items-center justify-between gap-3 rounded-sm border border-border p-3">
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

            <div className="flex flex-col gap-2.5 rounded-sm border border-border p-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Allowed payment rails
              </span>
              <label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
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
              </label>
              <label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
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
              </label>
              <label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                <span>Netbanking (All Indian banks)</span>
                <Checkbox
                  checked={onlinePayment.allowNetbanking}
                  onCheckedChange={(c) =>
                    onOnlinePaymentChange({
                      ...onlinePayment,
                      allowNetbanking: Boolean(c),
                    })
                  }
                />
              </label>
            </div>

            {!onlinePayment.cashfreeConfigured ? (
              <div className="rounded-sm border border-border bg-muted/40 p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    Cashfree Gateway Status
                  </span>
                  <Badge variant="warning-light">Credentials not set</Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  Set <code>CASHFREE_APP_ID</code> and{" "}
                  <code>CASHFREE_SECRET_KEY</code> in your environment to create
                  live hosted Cashfree payment links. Standard UPI QR codes work
                  immediately with your company UPI ID.
                </p>
              </div>
            ) : (
              <div className="rounded-sm border border-border bg-muted/40 p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    Cashfree Gateway Status
                  </span>
                  <Badge variant="success-light">Connected</Badge>
                </div>
                {onlinePayment.paymentLinkUrl ? (
                  <p className="text-xs font-mono break-all text-foreground">
                    {onlinePayment.paymentLinkUrl}
                  </p>
                ) : (
                  onGeneratePaymentLink && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={onGeneratePaymentLink}
                    >
                      Generate Cashfree Payment Link
                    </Button>
                  )
                )}
              </div>
            )}
          </SheetPanel>
          <SheetFooter>
            <Button
              type="button"
              size="sm"
              onClick={() => setActiveSheet(null)}
            >
              Done
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* 2. Customize Invoice Style Sheet */}
      <Sheet
        open={activeSheet === "style"}
        onOpenChange={(o) => !o && setActiveSheet(null)}
      >
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Customize Invoice Style</SheetTitle>
            <SheetDescription>
              Choose a layout template, accent colour, font density, and visible
              line columns.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Layout template
              </Label>
              <div className="grid gap-2">
                {LAYOUT_TEMPLATES.map((tpl) => {
                  const selected = styleConfig.templateId === tpl.id;
                  return (
                    <Button
                      key={tpl.id}
                      type="button"
                      variant={selected ? "default" : "outline"}
                      onClick={() =>
                        onStyleConfigChange({
                          ...styleConfig,
                          templateId: tpl.id,
                        })
                      }
                      className="flex-col items-start gap-0.5 text-left font-normal"
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="text-sm font-semibold">
                          {tpl.name}
                        </span>
                        {selected && (
                          <Badge variant="primary-light">Active</Badge>
                        )}
                      </div>
                      <span className="text-xs opacity-80 whitespace-normal">
                        {tpl.desc}
                      </span>
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label className="text-xs">Accent colour</Label>
                <Select
                  value={styleConfig.accentColor}
                  onValueChange={(val) => {
                    if (val) {
                      onStyleConfigChange({
                        ...styleConfig,
                        accentColor: val as InvoiceStyleConfig["accentColor"],
                      });
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="slate">Slate (Classic)</SelectItem>
                    <SelectItem value="blue">Royal Blue</SelectItem>
                    <SelectItem value="emerald">Emerald</SelectItem>
                    <SelectItem value="indigo">Indigo</SelectItem>
                    <SelectItem value="amber">Warm Amber</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-xs">Logo position</Label>
                <Select
                  value={styleConfig.logoPosition}
                  onValueChange={(val) => {
                    if (val) {
                      onStyleConfigChange({
                        ...styleConfig,
                        logoPosition: val as InvoiceStyleConfig["logoPosition"],
                      });
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="left">Top Left</SelectItem>
                    <SelectItem value="right">Top Right</SelectItem>
                    <SelectItem value="hidden">Hidden</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-col gap-2 rounded-sm border border-border p-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Visible columns &amp; blocks
              </span>
              {(
                [
                  ["showHsnColumn", "HSN / SAC code column"],
                  ["showDescriptionColumn", "Line description column"],
                  ["showUnitColumn", "Unit (Nos / Kg / Pcs) column"],
                  ["showDiscountColumn", "Line discount column"],
                  ["showTaxColumn", "GST rate & tax amount columns"],
                  ["showLedgerColumn", "Sales / Purchase ledger column"],
                  ["showHsnSummary", "HSN-wise GST summary table"],
                  ["showSignatureBlock", "Authorised signatory block"],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-2 text-xs cursor-pointer py-0.5"
                >
                  <span>{label}</span>
                  <Checkbox
                    checked={styleConfig[key]}
                    onCheckedChange={(c) =>
                      onStyleConfigChange({
                        ...styleConfig,
                        [key]: Boolean(c),
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </SheetPanel>
          <SheetFooter>
            <Button
              type="button"
              size="sm"
              onClick={() => setActiveSheet(null)}
            >
              Done
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* 3. Make Recurring Sheet */}
      <Sheet
        open={activeSheet === "recurring"}
        onOpenChange={(o) => !o && setActiveSheet(null)}
      >
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>Make Recurring</SheetTitle>
            <SheetDescription>
              Automatically generate this {flow.noun.toLowerCase()} on
              a fixed schedule.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3 rounded-sm border border-border p-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">
                  Enable recurring schedule
                </span>
                <span className="text-xs text-muted-foreground">
                  Runs via the Indisoftpro automation scheduler.
                </span>
              </div>
              <Switch
                checked={recurring.enabled}
                onCheckedChange={(c) =>
                  onRecurringChange({ ...recurring, enabled: Boolean(c) })
                }
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label className="text-xs">Repeat frequency</Label>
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

            <div className="flex flex-col gap-1">
              <Label className="text-xs">Next run date</Label>
              <Input
                type="date"
                value={recurring.nextRunDate}
                onChange={(e) =>
                  onRecurringChange({
                    ...recurring,
                    nextRunDate: e.target.value,
                  })
                }
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label className="text-xs">When scheduled</Label>
              <Select
                value={recurring.mode}
                onValueChange={(val) => {
                  if (val === "draft" || val === "post") {
                    onRecurringChange({ ...recurring, mode: val });
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">
                    Save as Draft for review
                  </SelectItem>
                  <SelectItem value="post">
                    Post directly to books
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </SheetPanel>
          <SheetFooter>
            <Button
              type="button"
              size="sm"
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
              Print late-payment fee terms on the invoice and include them in
              overdue reminders.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3 rounded-sm border border-border p-3">
              <span className="text-sm font-medium">Enable late fee clause</span>
              <Switch
                checked={lateFee.enabled}
                onCheckedChange={(c) =>
                  onLateFeeChange({ ...lateFee, enabled: Boolean(c) })
                }
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label className="text-xs">Fee type</Label>
                <Select
                  value={lateFee.feeType}
                  onValueChange={(val) => {
                    if (val === "percentage" || val === "flat") {
                      onLateFeeChange({ ...lateFee, feeType: val });
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentage">
                      Percentage (% per month)
                    </SelectItem>
                    <SelectItem value="flat">Flat amount (₹)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-xs">
                  {lateFee.feeType === "percentage"
                    ? "Rate (%)"
                    : "Amount (₹)"}
                </Label>
                <Input
                  value={lateFee.value}
                  onChange={(e) =>
                    onLateFeeChange({ ...lateFee, value: e.target.value })
                  }
                  className="tabular-nums font-mono"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <Label className="text-xs">Grace period after due date (days)</Label>
              <Input
                type="number"
                min={0}
                max={90}
                value={lateFee.graceDays}
                onChange={(e) =>
                  onLateFeeChange({
                    ...lateFee,
                    graceDays: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="tabular-nums font-mono"
              />
            </div>
          </SheetPanel>
          <SheetFooter>
            <Button
              type="button"
              size="sm"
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
              Statutory Indian accounting format settings for this document.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel className="flex flex-col gap-3 text-xs">
            <div className="rounded-sm border border-border p-3 flex flex-col gap-1">
              <span className="font-semibold text-foreground">
                Currency: INR (₹) — Indian Rupee
              </span>
              <span className="text-muted-foreground">
                All ledger postings and GST returns are recorded in INR with
                2-decimal precision (<code>numeric(18,2)</code>).
              </span>
            </div>
            <div className="rounded-sm border border-border p-3 flex flex-col gap-1">
              <span className="font-semibold text-foreground">
                Number grouping: Indian Lakh / Crore (1,00,000.00)
              </span>
              <span className="text-muted-foreground">
                Amounts in words use Rupees, Lakhs, Crores, and Paise.
              </span>
            </div>
            <div className="rounded-sm border border-border p-3 flex flex-col gap-1">
              <span className="font-semibold text-foreground">
                Date format: DD/MM/YYYY
              </span>
              <span className="text-muted-foreground">
                Supports natural shortcuts (<code>t</code> today, <code>y</code>{" "}
                yesterday, <code>+15</code> days).
              </span>
            </div>
          </SheetPanel>
          <SheetFooter>
            <Button
              type="button"
              size="sm"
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
