"use client";

import * as React from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  TruckIcon,
  FileTextIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  InlineDatePicker,
  InlineSelect,
  InlineTextField,
  PolarisActionPill,
} from "@/components/voucher/inline-fields";
import { formatInr } from "../../indian-states";
import {
  isThermalTemplate,
  normalizeTemplateId,
} from "../templates/registry";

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
  aiFilledDates?: boolean;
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
  aiFilledDates = false,
  className,
}: DetailsGridProps) {
  const canonicalTemplate = normalizeTemplateId(templateId);

  const [showPoInput, setShowPoInput] = React.useState(Boolean(poNumber));
  const [showTransport, setShowTransport] = React.useState(
    Boolean(transportDetails.vehicleNo || transportDetails.transporterId),
  );

  React.useEffect(() => {
    if (poNumber) setShowPoInput(true);
  }, [poNumber]);

  React.useEffect(() => {
    if (transportDetails.vehicleNo || transportDetails.transporterId) {
      setShowTransport(true);
    }
  }, [transportDetails.vehicleNo, transportDetails.transporterId]);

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
        <div className="p-2.5 space-y-1">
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

        <div className="p-2.5 space-y-1">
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

        <div className="p-2.5 space-y-1">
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

        <div className="p-2.5 space-y-1">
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

        <div className="col-span-2 flex items-center justify-between bg-paper-accent/70 p-2.5">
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

        <div className="space-y-0.5">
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
        </div>
      </div>

      {/* Column B: Reference + Optional PO # / Transport Chips */}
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
            placeholder="Enter value (e.g. PO #)"
            onChange={onReferenceChange}
            className="-translate-x-2 print:translate-x-0"
          />
        </div>

        {showPoInput ? (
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
        ) : (
          <div className="flex flex-wrap gap-1.5 -translate-x-1 voucher-no-print">
            <PolarisActionPill
              icon={<FileTextIcon className="size-3" />}
              label="Add PO #"
              onClick={() => setShowPoInput(true)}
            />
            {!showTransport && (
              <PolarisActionPill
                icon={<TruckIcon className="size-3" />}
                label="E-Way / Vehicle"
                onClick={() => setShowTransport(true)}
              />
            )}
          </div>
        )}

        {showTransport && (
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
