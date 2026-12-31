"use client";

import * as React from "react";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  TruckIcon,
  FileTextIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  CREDIT_DEBIT_NOTE_REASON_CODES,
  evaluateCreditNoteSec34Deadline,
  getDocTypeCapabilities,
} from "@coridawn/contracts";
import type { VoucherBlueprint } from "../blueprints/types";
import {
  InlineDatePicker,
  InlineSelect,
  InlineTextField,
  PolarisActionPill,
} from "@/components/voucher/inline-fields";
import { EwayDistanceButton } from "@/components/integrations/eway-distance-button";
import { formatInr } from "../../indian-states";
import { isThermalTemplate, normalizeTemplateId } from "../templates/registry";

export interface DetailsGridProps {
  issueDate: string;
  onIssueDateChange: (date: string) => void;
  dueDate: string;
  onDueDateChange: (date: string) => void;
  creditDays: number;
  onCreditDaysChange: (days: number) => void;
  amountDue: string;
  reference: string;
  onReferenceChange: (ref: string) => void;
  poNumber: string;
  onPoNumberChange: (po: string) => void;
  transportDetails: {
    transporterId?: string;
    vehicleNo?: string;
    distanceKm?: string;
  };
  onTransportDetailsChange: (t: {
    transporterId?: string;
    vehicleNo?: string;
    distanceKm?: string;
  }) => void;
  templateId?: string;
  blueprint?: VoucherBlueprint;
  voucherType?: string;
  originalInvoiceNumber?: string;
  onOriginalInvoiceNumberChange?: (num: string) => void;
  originalInvoiceDate?: string;
  onOriginalInvoiceDateChange?: (date: string) => void;
  originalInvoiceValue?: string;
  onOriginalInvoiceValueChange?: (val: string) => void;
  noteReasonCode?: string;
  onNoteReasonCodeChange?: (code: string) => void;
  aiFilledDates?: boolean;
  /** Optional tax-inclusive pricing flag for workspace mode metadata grid. */
  taxInclusive?: boolean;
  onTaxInclusiveChange?: (inclusive: boolean) => void;
  /** Render crisp 2-row tactile metadata grid for Voucher Studio Edit mode. */
  workspaceMode?: boolean;
  className?: string;
}

const CREDIT_TERMS_OPTIONS = [
  { value: "0", label: "Due on Receipt" },
  { value: "7", label: "Net 7 Days" },
  { value: "15", label: "Net 15 Days" },
  { value: "30", label: "Net 30 Days" },
  { value: "45", label: "Net 45 Days" },
  { value: "60", label: "Net 60 Days" },
];

export function DetailsGrid({
  issueDate,
  onIssueDateChange,
  dueDate,
  onDueDateChange,
  creditDays,
  onCreditDaysChange,
  amountDue,
  reference,
  onReferenceChange,
  poNumber,
  onPoNumberChange,
  transportDetails,
  onTransportDetailsChange,
  templateId = "modern-gst-a4",
  blueprint,
  voucherType,
  originalInvoiceNumber = "",
  onOriginalInvoiceNumberChange,
  originalInvoiceDate = "",
  onOriginalInvoiceDateChange,
  originalInvoiceValue = "",
  onOriginalInvoiceValueChange,
  noteReasonCode = "",
  onNoteReasonCodeChange,
  aiFilledDates = false,
  taxInclusive = false,
  onTaxInclusiveChange,
  workspaceMode = false,
  className,
}: DetailsGridProps) {
  const canonicalTemplate = normalizeTemplateId(templateId);
  const caps = voucherType ? getDocTypeCapabilities(voucherType) : null;
  const hasTransportDetails =
    blueprint?.hasTransportDetails ?? (caps ? caps.eWay.enabled : true);
  const hasDueDate = caps
    ? caps.dueDate.enabled
    : blueprint?.flowId !== "sale-return" &&
      blueprint?.flowId !== "purchase-return";
  const hasPoNumber = blueprint
    ? blueprint.allowedChips.includes("poNumber") ||
      Boolean(caps?.fields.poNumber.visible)
    : true;
  const isCreditOrDebitNote =
    voucherType === "credit_note" ||
    voucherType === "debit_note" ||
    blueprint?.flowId === "sale-return" ||
    blueprint?.flowId === "purchase-return";
  const noteVoucherType: "credit_note" | "debit_note" =
    voucherType === "debit_note" || blueprint?.flowId === "purchase-return"
      ? "debit_note"
      : "credit_note";
  const sec34Eval =
    isCreditOrDebitNote && issueDate
      ? evaluateCreditNoteSec34Deadline({
          voucherType: noteVoucherType,
          noteDate: issueDate,
          originalInvoiceDates: originalInvoiceDate
            ? [originalInvoiceDate]
            : [],
          reasonCode: noteReasonCode || null,
        })
      : null;
  const noteReasonOptions = React.useMemo(
    () => [
      { value: "", label: "Linked to original invoice" },
      ...CREDIT_DEBIT_NOTE_REASON_CODES.map((r) => ({
        value: r.code,
        label: r.label,
      })),
    ],
    [],
  );

  const [showPoInput, setShowPoInput] = React.useState(
    Boolean(poNumber) && hasPoNumber,
  );
  const [showTransport, setShowTransport] = React.useState(
    hasTransportDetails &&
      Boolean(transportDetails.vehicleNo || transportDetails.transporterId),
  );

  React.useEffect(() => {
    if (poNumber && hasPoNumber) setShowPoInput(true);
  }, [hasPoNumber, poNumber]);

  React.useEffect(() => {
    if (
      hasTransportDetails &&
      (transportDetails.vehicleNo || transportDetails.transporterId)
    ) {
      setShowTransport(true);
    } else if (!hasTransportDetails) {
      setShowTransport(false);
    }
  }, [
    hasTransportDetails,
    transportDetails.vehicleNo,
    transportDetails.transporterId,
  ]);

  const dueDateLabel =
    canonicalTemplate === "minimal-service-proforma"
      ? "Valid Until"
      : "Due Date";
  const issueDateLabel =
    canonicalTemplate === "classic-tally-gst" ? "Dated" : "Date of Issue";

  // 1. Thermal POS Compact Details
  if (isThermalTemplate(canonicalTemplate)) {
    return (
      <section
        data-testid="paper-details-grid"
        data-template-details={canonicalTemplate}
        className={cn(
          "flex flex-col gap-1 border-b border-solid border-paper-border pb-2.5 text-caption tabular-nums",
          className,
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-paper-muted">Date:</span>
          <InlineDatePicker
            id="voucher-date-button"
            ariaLabel="Date of issue"
            value={issueDate}
            onChange={onIssueDateChange}
            valueClassName="tabular-nums text-caption"
            align="end"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-paper-muted">Amount Due:</span>
          <span className="font-bold tabular-nums text-body text-paper-foreground">
            {formatInr(amountDue)}
          </span>
        </div>
      </section>
    );
  }

  // 2. Classic Statutory Boxed Metadata
  if (canonicalTemplate === "classic-tally-gst") {
    return (
      <section
        data-testid="paper-details-grid"
        data-template-details="classic-tally-gst"
        className={cn(
          "grid grid-cols-2 border border-paper-foreground divide-x divide-y divide-paper-foreground text-caption",
          className,
        )}
      >
        <div className="p-2.5 print:p-1.5 space-y-1 print:space-y-0.5">
          <span className="block text-caption text-paper-muted">
            {issueDateLabel}
          </span>
          <InlineDatePicker
            id="voucher-date-button"
            ariaLabel="Date of issue"
            value={issueDate}
            onChange={onIssueDateChange}
            aiFilled={aiFilledDates}
          />
        </div>

        {hasDueDate && (
          <>
            <div className="p-2.5 print:p-1.5 space-y-1 print:space-y-0.5">
              <span className="block text-caption text-paper-muted">
                Mode / Terms of Payment
              </span>
              <InlineSelect
                ariaLabel="Payment terms"
                value={String(creditDays)}
                options={CREDIT_TERMS_OPTIONS}
                onChange={(val: string) => onCreditDaysChange(Number(val) || 0)}
                valueClassName="text-caption font-semibold text-paper-foreground"
              />
            </div>

            <div className="p-2.5 print:p-1.5 space-y-1 print:space-y-0.5">
              <span className="block text-caption text-paper-muted">
                {dueDateLabel}
              </span>
              <InlineDatePicker
                id="due-date-button"
                ariaLabel={dueDateLabel}
                value={dueDate}
                onChange={onDueDateChange}
                baseDateIso={issueDate}
                aiFilled={aiFilledDates}
              />
            </div>
          </>
        )}

        {hasPoNumber && (
          <div className="p-2.5 print:p-1.5 space-y-1 print:space-y-0.5">
            <span className="block text-caption text-paper-muted">
              Buyer&apos;s Order / Ref No.
            </span>
            <InlineTextField
              id="voucher-reference-input"
              ariaLabel="Reference or PO number"
              value={poNumber || reference}
              placeholder="e.g. PO No. 1024"
              onChange={(val) => {
                onReferenceChange(val);
                onPoNumberChange(val);
              }}
            />
          </div>
        )}

        <div className="col-span-2 flex items-center justify-between bg-paper-accent/70 p-2.5 print:p-1.5">
          <span className="text-label font-semibold text-paper-foreground">
            Amount Due (INR)
          </span>
          <span
            data-testid="header-amount-due"
            className="text-heading font-bold tabular-nums text-paper-foreground"
          >
            {formatInr(amountDue)}
          </span>
        </div>
      </section>
    );
  }

  // 1b. Structured Voucher Studio Edit Mode: Razor-straight 2-Row Metadata Grid
  if (workspaceMode && !isThermalTemplate(canonicalTemplate)) {
    const termsPresetValue = CREDIT_TERMS_OPTIONS.some(
      (o) => o.value === String(creditDays),
    )
      ? String(creditDays)
      : "custom";
    return (
      <section
        data-testid="paper-details-grid"
        data-template-details="workspace"
        className={cn("flex flex-col gap-3", className)}
      >
        {/* Row 1: Issue Date | Payment Terms | Due Date (exact shared horizontal baseline) */}
        <div
          className={cn(
            "grid grid-cols-1 gap-3",
            hasDueDate ? "sm:grid-cols-3" : "sm:grid-cols-1",
          )}
        >
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-foreground/80">
              {issueDateLabel}
            </span>
            <div className="flex h-9 items-center rounded-lg bg-card px-2 shadow-input focus-within:shadow-input-focus">
              <InlineDatePicker
                id="voucher-date-button"
                ariaLabel={issueDateLabel}
                value={issueDate}
                onChange={onIssueDateChange}
                aiFilled={aiFilledDates}
                className="w-full px-1"
              />
            </div>
          </div>

          {hasDueDate && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-foreground/80">
                  Payment terms
                </span>
                <Select
                  items={[
                    ...CREDIT_TERMS_OPTIONS.map((o) => ({
                      value: o.value,
                      label: o.label,
                    })),
                    { value: "custom", label: "Custom" },
                  ]}
                  value={termsPresetValue}
                  onValueChange={(val) => {
                    if (!val || val === "custom") return;
                    const days = Number(val);
                    if (!Number.isFinite(days)) return;
                    onCreditDaysChange(days);
                    const base = issueDate
                      ? new Date(`${issueDate}T12:00:00`)
                      : new Date();
                    const next = new Date(
                      base.getFullYear(),
                      base.getMonth(),
                      base.getDate() + days,
                      12,
                      0,
                      0,
                    );
                    const iso = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
                    onDueDateChange(iso);
                  }}
                >
                  <SelectTrigger
                    aria-label="Payment terms"
                    className="h-9 w-full rounded-lg bg-card text-sm"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CREDIT_TERMS_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                    <SelectItem value="custom">Custom</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-foreground/80">
                  {dueDateLabel}
                </span>
                <div className="flex h-9 items-center rounded-lg bg-card px-2 shadow-input focus-within:shadow-input-focus">
                  <InlineDatePicker
                    id="due-date-button"
                    ariaLabel={dueDateLabel}
                    value={dueDate}
                    onChange={onDueDateChange}
                    baseDateIso={issueDate}
                    aiFilled={aiFilledDates}
                    className="w-full px-1"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* Row 2: Reference / PO # | Tax pricing */}
        <div
          className={cn(
            "grid grid-cols-1 gap-3",
            onTaxInclusiveChange ? "sm:grid-cols-2" : "sm:grid-cols-1",
          )}
        >
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-foreground/80">
              {isCreditOrDebitNote ? "Reference / Note #" : "Reference / PO #"}
            </span>
            <div className="flex h-9 items-center rounded-lg bg-card px-2 shadow-input focus-within:shadow-input-focus">
              <InlineTextField
                id="voucher-reference-input"
                ariaLabel="Reference or PO number"
                value={poNumber || reference}
                placeholder={
                  isCreditOrDebitNote
                    ? "Enter note reference"
                    : "e.g. PO-2026-041"
                }
                onChange={(val) => {
                  onReferenceChange(val);
                  if (hasPoNumber) onPoNumberChange(val);
                }}
                fullWidth
              />
            </div>
          </div>

          {onTaxInclusiveChange && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-foreground/80">
                Tax pricing
              </span>
              <Select
                items={[
                  { value: "exclusive", label: "Tax exclusive" },
                  { value: "inclusive", label: "Tax inclusive" },
                ]}
                value={taxInclusive ? "inclusive" : "exclusive"}
                onValueChange={(val) => {
                  if (val === "inclusive" || val === "exclusive") {
                    onTaxInclusiveChange(val === "inclusive");
                  }
                }}
              >
                <SelectTrigger
                  aria-label="Tax pricing"
                  className="h-9 w-full rounded-lg bg-card text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="exclusive">Tax exclusive</SelectItem>
                  <SelectItem value="inclusive">Tax inclusive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {isCreditOrDebitNote && (
          <div
            data-testid="note-original-invoice-panel"
            className="flex flex-col gap-2 rounded-lg bg-surface-secondary/60 p-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                Original Invoice Link (Sec. 34)
              </span>
              {sec34Eval?.treatment === "commercial_only" && (
                <Badge variant="warning-light" size="xs">
                  Commercial only
                </Badge>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex h-8 items-center rounded-md bg-card px-2 shadow-input">
                <InlineTextField
                  id="original-invoice-number-input"
                  ariaLabel="Original invoice number"
                  value={originalInvoiceNumber}
                  placeholder="Orig Inv # (INV/26-27/0001)"
                  onChange={(val) => onOriginalInvoiceNumberChange?.(val)}
                  valueClassName="tabular-nums text-xs"
                  fullWidth
                />
              </div>
              <div className="flex h-8 items-center rounded-md bg-card px-2 shadow-input">
                <InlineDatePicker
                  id="original-invoice-date-button"
                  ariaLabel="Original invoice date"
                  value={originalInvoiceDate}
                  onChange={(val) => onOriginalInvoiceDateChange?.(val)}
                  showQuickPresets={false}
                  valueClassName="tabular-nums text-xs"
                />
              </div>
              <div className="flex h-8 items-center rounded-md bg-card px-2 shadow-input">
                <InlineTextField
                  id="original-invoice-value-input"
                  ariaLabel="Original invoice value"
                  value={originalInvoiceValue}
                  placeholder="Original value (INR)"
                  onChange={(val) => onOriginalInvoiceValueChange?.(val)}
                  valueClassName="tabular-nums text-xs"
                  fullWidth
                />
              </div>
              <div className="flex h-8 items-center rounded-md bg-card px-2 shadow-input">
                <InlineSelect
                  id="note-reason-code-select"
                  ariaLabel="Note reason code"
                  value={noteReasonCode}
                  options={noteReasonOptions}
                  onChange={(val) => onNoteReasonCodeChange?.(val)}
                  valueClassName="text-xs text-foreground"
                  popoverWidthClass="w-64"
                />
              </div>
            </div>
            {sec34Eval?.warning && (
              <p className="text-xs text-warning-foreground">
                {sec34Eval.warning}
              </p>
            )}
          </div>
        )}

        {hasTransportDetails && (
          <div className="flex flex-col gap-2">
            {showTransport ? (
              <div className="flex flex-col gap-2 rounded-lg bg-surface-secondary/60 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                    <TruckIcon className="size-3.5 text-muted-foreground" />
                    E-Way / Dispatch details
                  </span>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    aria-label="Hide transport details"
                    onClick={() => setShowTransport(false)}
                    className="size-6 text-muted-foreground hover:text-foreground"
                  >
                    <XIcon className="size-3.5" />
                  </Button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="flex h-8 items-center rounded-md bg-card px-2 shadow-input">
                    <InlineTextField
                      ariaLabel="Vehicle number"
                      value={transportDetails.vehicleNo ?? ""}
                      placeholder="Vehicle No."
                      onChange={(val) =>
                        onTransportDetailsChange({
                          ...transportDetails,
                          vehicleNo: val,
                        })
                      }
                      valueClassName="text-xs uppercase tabular-nums"
                      fullWidth
                    />
                  </div>
                  <div className="flex h-8 items-center rounded-md bg-card px-2 shadow-input">
                    <InlineTextField
                      ariaLabel="Transporter ID"
                      value={transportDetails.transporterId ?? ""}
                      placeholder="Transporter ID"
                      onChange={(val) =>
                        onTransportDetailsChange({
                          ...transportDetails,
                          transporterId: val,
                        })
                      }
                      valueClassName="text-xs tabular-nums"
                      fullWidth
                    />
                  </div>
                  <div className="flex h-8 items-center rounded-md bg-card px-2 shadow-input">
                    <InlineTextField
                      ariaLabel="Distance km"
                      value={transportDetails.distanceKm ?? ""}
                      placeholder="Dist. (km)"
                      onChange={(val) =>
                        onTransportDetailsChange({
                          ...transportDetails,
                          distanceKm: val,
                        })
                      }
                      valueClassName="text-xs tabular-nums"
                      fullWidth
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <PolarisActionPill
                  icon={<TruckIcon className="size-3.5" />}
                  label="+ E-Way / Dispatch details"
                  onClick={() => setShowTransport(true)}
                />
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  // 3. Modern FreshBooks A4 & Minimal Service Proforma Metadata Strip
  return (
    <section
      data-testid="paper-details-grid"
      data-template-details={canonicalTemplate}
      className={cn(
        "grid grid-cols-1 sm:grid-cols-3 gap-y-4 items-start",
        className,
      )}
    >
      {/* Column A: Issue Date + Due Date + Payment Terms */}
      <div className="flex flex-col gap-3 min-w-0">
        <div className="space-y-0.5">
          <span className="block text-label text-paper-label">
            {issueDateLabel}
          </span>
          <InlineDatePicker
            id="voucher-date-button"
            ariaLabel={issueDateLabel}
            value={issueDate}
            onChange={onIssueDateChange}
            aiFilled={aiFilledDates}
            className="-translate-x-2 print:translate-x-0"
          />
        </div>

        {hasDueDate && (
          <div className="space-y-1">
            <span className="block text-label text-paper-label">
              {dueDateLabel}
            </span>
            <InlineDatePicker
              id="due-date-button"
              ariaLabel={dueDateLabel}
              value={dueDate}
              onChange={onDueDateChange}
              baseDateIso={issueDate}
              aiFilled={aiFilledDates}
              className="-translate-x-2 print:translate-x-0"
            />
            <div
              className="flex flex-wrap items-center gap-1 voucher-no-print"
              role="group"
              aria-label="Quick due date presets"
            >
              {(
                [
                  { label: "Due on receipt", days: 0 },
                  { label: "Net 7", days: 7 },
                  { label: "Net 15", days: 15 },
                  { label: "Net 30", days: 30 },
                ] as const
              ).map((preset) => (
                <Button
                  key={preset.label}
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => {
                    onCreditDaysChange(preset.days);
                    const base = issueDate
                      ? new Date(`${issueDate}T12:00:00`)
                      : new Date();
                    const next = new Date(
                      base.getFullYear(),
                      base.getMonth(),
                      base.getDate() + preset.days,
                      12,
                      0,
                      0,
                    );
                    const iso = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
                    onDueDateChange(iso);
                  }}
                  className={cn(
                    "h-6 rounded-full px-2 py-0.5 text-xs",
                    creditDays === preset.days
                      ? "border border-border-strong/50 bg-card font-semibold text-foreground"
                      : "bg-surface-secondary text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                  )}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Column B: Reference + Optional PO # / Transport Chips / CN-DN Invoice Link */}
      <div className="flex flex-col gap-3 min-w-0">
        <div
          data-print-empty={!reference ? "true" : undefined}
          className="space-y-0.5"
        >
          <span className="block text-label text-paper-label">Reference</span>
          <InlineTextField
            id="voucher-reference-input"
            ariaLabel="Reference"
            value={reference}
            placeholder={
              isCreditOrDebitNote
                ? "Enter note reference"
                : "Enter value (e.g. PO #)"
            }
            onChange={onReferenceChange}
            className="-translate-x-2 print:translate-x-0"
          />
        </div>

        {isCreditOrDebitNote && (
          <div
            data-testid="note-original-invoice-panel"
            className="rounded-control border border-paper-border/80 bg-paper-accent/40 p-2 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-caption font-semibold text-paper-foreground">
                Original Invoice Link (Sec. 34)
              </span>
              {sec34Eval?.treatment === "commercial_only" && (
                <Badge variant="warning-light" size="xs">
                  Commercial only
                </Badge>
              )}
            </div>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              <InlineTextField
                id="original-invoice-number-input"
                ariaLabel="Original invoice number"
                value={originalInvoiceNumber}
                placeholder="Orig Inv # (e.g. INV/26-27/0001)"
                onChange={(val) => onOriginalInvoiceNumberChange?.(val)}
                valueClassName="tabular-nums text-caption"
              />
              <InlineDatePicker
                id="original-invoice-date-button"
                ariaLabel="Original invoice date"
                value={originalInvoiceDate}
                onChange={(val) => onOriginalInvoiceDateChange?.(val)}
                showQuickPresets={false}
                valueClassName="tabular-nums text-caption"
              />
            </div>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              <InlineTextField
                id="original-invoice-value-input"
                ariaLabel="Original invoice value"
                value={originalInvoiceValue}
                placeholder="Orig Inv Value (INR)"
                onChange={(val) => onOriginalInvoiceValueChange?.(val)}
                valueClassName="tabular-nums text-caption"
              />
              <InlineSelect
                id="note-reason-code-select"
                ariaLabel="Note reason code"
                value={noteReasonCode}
                options={noteReasonOptions}
                onChange={(val) => onNoteReasonCodeChange?.(val)}
                valueClassName="text-caption text-paper-foreground"
                popoverWidthClass="w-64"
              />
            </div>
            {sec34Eval?.warning && (
              <p className="text-xs text-warning-foreground">
                {sec34Eval.warning}
              </p>
            )}
          </div>
        )}

        {hasPoNumber && showPoInput && (
          <div className="space-y-0.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-label text-paper-label">Buyer PO #</span>
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                onClick={() => {
                  onPoNumberChange("");
                  setShowPoInput(false);
                }}
                aria-label="Remove PO number"
                className="text-paper-muted hover:text-paper-foreground voucher-no-print"
              >
                <XIcon className="size-3" />
              </Button>
            </div>
            <InlineTextField
              ariaLabel="Buyer PO number"
              value={poNumber}
              placeholder="e.g. PO-2026-041"
              onChange={onPoNumberChange}
            />
          </div>
        )}

        {((hasPoNumber && !showPoInput) ||
          (hasTransportDetails && !showTransport)) && (
          <div className="flex flex-wrap gap-1.5 -translate-x-1 voucher-no-print">
            {hasPoNumber && !showPoInput && (
              <PolarisActionPill
                icon={<FileTextIcon className="size-3" />}
                label="Add PO #"
                onClick={() => setShowPoInput(true)}
              />
            )}
            {hasTransportDetails && !showTransport && (
              <PolarisActionPill
                icon={<TruckIcon className="size-3" />}
                label="E-Way / Vehicle"
                onClick={() => setShowTransport(true)}
              />
            )}
          </div>
        )}

        {hasTransportDetails && showTransport && (
          <div className="rounded-control border border-paper-border/80 bg-paper-accent/40 p-2 space-y-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-caption font-semibold text-paper-foreground">
                Transport / E-Way
              </span>
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                onClick={() => {
                  onTransportDetailsChange({});
                  setShowTransport(false);
                }}
                aria-label="Remove transport details"
                className="text-paper-muted hover:text-paper-foreground voucher-no-print"
              >
                <XIcon className="size-3" />
              </Button>
            </div>
            <InlineTextField
              ariaLabel="Vehicle number"
              value={transportDetails.vehicleNo || ""}
              placeholder="Vehicle No (MH12AB1234)"
              onChange={(val) =>
                onTransportDetailsChange({
                  ...transportDetails,
                  vehicleNo: val,
                })
              }
              valueClassName="tabular-nums text-caption"
            />
            <InlineTextField
              ariaLabel="Distance km"
              value={transportDetails.distanceKm || ""}
              placeholder="Distance (km)"
              onChange={(val) =>
                onTransportDetailsChange({
                  ...transportDetails,
                  distanceKm: val,
                })
              }
              valueClassName="tabular-nums text-caption"
            />
            <EwayDistanceButton
              onDistanceCalculated={(km) =>
                onTransportDetailsChange({
                  ...transportDetails,
                  distanceKm: km,
                })
              }
            />
          </div>
        )}
      </div>

      {/* Column C: Right-aligned FreshBooks Hero Amount Due Callout */}
      <div className="flex flex-col sm:items-end justify-start text-left sm:text-right">
        <span className="text-label text-paper-label">Amount Due (INR)</span>
        <span
          data-testid="header-amount-due"
          className="text-display font-medium tabular-nums lining-nums tracking-tight text-paper-foreground"
        >
          {formatInr(amountDue)}
        </span>
      </div>
    </section>
  );
}
