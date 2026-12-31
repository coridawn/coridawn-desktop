"use client";

import * as React from "react";
import Image from "next/image";
import { Button } from "@coridawn/ui/components/ui/button";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  EditIcon,
  QrCodeIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import {
  InlineSelect,
  InlineTextField,
  type InlineSelectOption,
} from "@/components/voucher/inline-fields";
import { INDIAN_STATES } from "../../indian-states";
import type { CompanyInvoiceProfile } from "../../types";
import type { VoucherBlueprint, PrintCopyLabel } from "../blueprints/types";
import { isThermalTemplate, normalizeTemplateId } from "../templates/registry";
import type { PaperAccentColor } from "./Paper";

export interface PageHeaderProps {
  blueprint: VoucherBlueprint;
  companyProfile: CompanyInvoiceProfile;
  documentTitle: string;
  onDocumentTitleChange: (title: string) => void;
  voucherNumber: string;
  onVoucherNumberChange: (num: string) => void;
  voucherNumberUnique?: boolean;
  selectedCopyLabel: PrintCopyLabel;
  onCopyLabelChange: (label: PrintCopyLabel) => void;
  onEditBusinessProfile?: () => void;
  irnData?: {
    irn: string;
    ackNo: string;
    ackDate: string;
    qrBase64?: string;
  } | null;
  templateId?: string;
  accentColor?: PaperAccentColor;
  logoPosition?: "left" | "center" | "right" | "hidden";
  reverseCharge?: boolean;
  voucherStatus?: string;
  isCancelled?: boolean;
  aiFilledTitle?: boolean;
  /** Compact single-line seller identity strip for Voucher Studio structured Edit mode. */
  workspaceMode?: boolean;
  className?: string;
}

export function PageHeader({
  blueprint,
  companyProfile,
  documentTitle,
  onDocumentTitleChange,
  voucherNumber,
  onVoucherNumberChange,
  voucherNumberUnique = true,
  selectedCopyLabel,
  onCopyLabelChange,
  onEditBusinessProfile,
  irnData,
  templateId = "modern-gst-a4",
  logoPosition = "left",
  reverseCharge = false,
  voucherStatus = "draft",
  isCancelled = false,
  aiFilledTitle = false,
  workspaceMode = false,
  className,
}: PageHeaderProps) {
  const canonicalTemplate = normalizeTemplateId(templateId);

  const companyName =
    companyProfile.tradeName ||
    companyProfile.legalName ||
    "Your Business Name";
  const distinctLegalName =
    companyProfile.tradeName &&
    companyProfile.legalName &&
    companyProfile.tradeName.trim() !== companyProfile.legalName.trim()
      ? companyProfile.legalName.trim()
      : null;
  const companyMonogram = React.useMemo(() => {
    const words = companyName.trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`.toUpperCase();
    }
    return (words[0]?.slice(0, 2) || "CO").toUpperCase();
  }, [companyName]);
  const stateName =
    INDIAN_STATES.find((s) => s.code === companyProfile.stateCode)?.name || "";

  const normalizedAddress = companyProfile.address?.trim() ?? "";
  const addressHasState =
    Boolean(stateName) &&
    normalizedAddress.toLowerCase().includes(stateName.toLowerCase());
  const addressLine = [normalizedAddress, addressHasState ? "" : stateName]
    .filter(Boolean)
    .join(", ");

  const titleOptions: InlineSelectOption[] = React.useMemo(() => {
    const raw = [
      blueprint.defaultTitle,
      ...(blueprint.alternativeTitles ?? []),
    ];
    const unique = Array.from(new Set(raw));
    return unique.map((t) => ({
      value: t,
      label: t,
    }));
  }, [blueprint.defaultTitle, blueprint.alternativeTitles]);

  const copyOptions: InlineSelectOption[] = React.useMemo(
    () =>
      blueprint.copyLabels.map((lbl) => ({
        value: lbl,
        label: lbl,
      })),
    [blueprint.copyLabels],
  );

  const safeDocumentTitle = React.useMemo(
    () =>
      titleOptions.some((o) => o.value === documentTitle)
        ? documentTitle
        : (titleOptions[0]?.value ?? documentTitle),
    [titleOptions, documentTitle],
  );

  const safeCopyLabel = React.useMemo(
    () =>
      copyOptions.some((o) => o.value === selectedCopyLabel)
        ? selectedCopyLabel
        : (copyOptions[0]?.value ?? selectedCopyLabel),
    [copyOptions, selectedCopyLabel],
  );

  // 1b. Structured Voucher Studio Edit Mode: Whisper-compact single-line seller identity strip
  if (workspaceMode && !isThermalTemplate(canonicalTemplate)) {
    return (
      <header
        data-testid="paper-page-header"
        data-template-header="workspace"
        className={cn(
          "-mx-5 -mt-5 mb-5 flex flex-wrap items-center justify-between gap-3 rounded-t-xl border-b border-border/80 bg-surface-subdued/70 px-5 py-3",
          className,
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          {logoPosition !== "hidden" && (
            <div className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary/10 text-xs font-bold text-primary">
              {companyProfile.logoUrl ? (
                <Image
                  src={companyProfile.logoUrl}
                  alt={companyName}
                  width={28}
                  height={28}
                  className="size-7 object-contain"
                />
              ) : (
                companyMonogram
              )}
            </div>
          )}
          <span className="truncate text-sm font-semibold text-foreground">
            {companyName}
          </span>
          {companyProfile.gstin && (
            <span className="hidden text-xs tabular-nums text-muted-foreground sm:inline">
              · GSTIN {companyProfile.gstin}
            </span>
          )}
          {stateName && (
            <span className="hidden text-xs text-muted-foreground lg:inline">
              · {stateName}
            </span>
          )}
          {onEditBusinessProfile && (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={onEditBusinessProfile}
              className="h-6 px-2 text-xs font-medium text-primary hover:bg-primary/10"
            >
              Edit
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex h-8 items-center rounded-lg bg-card px-1 shadow-input">
            <InlineSelect
              id="document-title-select"
              ariaLabel="Document title"
              value={safeDocumentTitle}
              options={titleOptions}
              onChange={onDocumentTitleChange}
              align="end"
              popoverAlign="end"
              popoverWidthClass="w-56"
              valueClassName="rounded-md px-2 py-0.5 text-xs font-semibold tracking-wide text-foreground whitespace-nowrap hover:bg-surface-hover"
              aiFilled={aiFilledTitle}
            />
          </div>
          <div className="inline-flex h-8 items-center gap-0.5 rounded-lg bg-card px-1 shadow-input hover:bg-surface-hover">
            <InlineSelect
              ariaLabel="Print copy label"
              value={safeCopyLabel}
              options={copyOptions}
              onChange={(val: string) =>
                onCopyLabelChange(val as PrintCopyLabel)
              }
              align="end"
              popoverAlign="end"
              popoverWidthClass="w-56"
              valueClassName="text-xs font-medium text-muted-foreground whitespace-nowrap"
            />
            {copyOptions.length > 1 && (
              <ChevronDownIcon
                className="pointer-events-none mr-1 size-3 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            )}
          </div>
          <div className="inline-flex h-8 items-center gap-0.5 rounded-lg bg-card px-2.5 shadow-input">
            <span className="text-xs font-medium text-muted-foreground">#</span>
            <InlineTextField
              id="voucher-number-button"
              ariaLabel="Document number"
              value={voucherNumber}
              placeholder="INV/26-27/0001"
              onChange={onVoucherNumberChange}
              align="right"
              noWrap
              fullWidth={false}
              showEditIcon={false}
              valueClassName={cn(
                "text-xs font-semibold tabular-nums whitespace-nowrap",
                !voucherNumberUnique && "text-destructive",
              )}
              inputClassName="w-36 tabular-nums text-xs"
              invalid={!voucherNumberUnique}
            />
          </div>
          {reverseCharge && (
            <Badge variant="warning-light" className="text-badge">
              RCM
            </Badge>
          )}
          {!voucherNumberUnique && (
            <span className="text-xs font-medium text-destructive">
              Duplicate #
            </span>
          )}
        </div>
      </header>
    );
  }

  // 1. Thermal POS Receipt Header (centered tabular)
  if (isThermalTemplate(canonicalTemplate)) {
    return (
      <header
        data-testid="paper-page-header"
        data-template-header={canonicalTemplate}
        className={cn(
          "flex flex-col items-center gap-2 border-b border-solid border-paper-border pb-3 text-center tabular-nums",
          className,
        )}
      >
        <div className="space-y-0.5">
          <p className="text-heading-sm font-bold uppercase tracking-tight text-paper-foreground">
            {companyName}
          </p>
          {addressLine && (
            <p className="text-caption leading-snug text-paper-muted">
              {addressLine}
            </p>
          )}
          {companyProfile.gstin && (
            <p className="text-caption font-semibold tabular-nums text-paper-foreground">
              GSTIN: {companyProfile.gstin}
            </p>
          )}
          {companyProfile.phone && (
            <p className="text-caption text-paper-muted tabular-nums">
              Ph: {companyProfile.phone}
            </p>
          )}
        </div>

        <div className="w-full border-t border-solid border-paper-border pt-2 flex flex-col items-center gap-1">
          <InlineSelect
            id="document-title-select"
            ariaLabel="Document title"
            value={documentTitle}
            options={titleOptions}
            onChange={onDocumentTitleChange}
            valueClassName="text-heading font-semibold whitespace-nowrap justify-center"
            popoverWidthClass="w-56"
            aiFilled={aiFilledTitle}
          />
          <div className="flex items-center justify-center gap-2 text-caption tabular-nums text-paper-muted whitespace-nowrap">
            <span>Bill #</span>
            <InlineTextField
              id="voucher-number-button"
              ariaLabel="Invoice number"
              value={voucherNumber}
              placeholder="INV/26-27/0001"
              onChange={onVoucherNumberChange}
              noWrap
              fullWidth={false}
              showEditIcon={false}
              valueClassName={cn(
                "tabular-nums font-semibold whitespace-nowrap",
                !voucherNumberUnique && "text-destructive",
              )}
              invalid={!voucherNumberUnique}
            />
          </div>
          {reverseCharge && (
            <Badge variant="warning-light" className="text-badge">
              Reverse Charge Applicable
            </Badge>
          )}
        </div>
      </header>
    );
  }

  // 2. Classic Statutory GST Header (full bordered banner + Seller block)
  if (canonicalTemplate === "classic-tally-gst") {
    return (
      <header
        data-testid="paper-page-header"
        data-template-header="classic-tally-gst"
        className={cn("border border-paper-foreground", className)}
      >
        <div className="flex items-center justify-between border-b border-paper-foreground bg-paper-accent/70 px-3 py-1.5">
          <span className="text-label text-paper-label">
            {companyProfile.gstin
              ? `GSTIN: ${companyProfile.gstin}`
              : "Statutory GST Document"}
          </span>
          <InlineSelect
            id="document-title-select"
            ariaLabel="Document title"
            value={documentTitle}
            options={titleOptions}
            onChange={onDocumentTitleChange}
            valueClassName="text-heading font-semibold whitespace-nowrap"
            aiFilled={aiFilledTitle}
          />
          <InlineSelect
            ariaLabel="Copy label"
            value={selectedCopyLabel}
            options={copyOptions}
            onChange={(val: string) => onCopyLabelChange(val as PrintCopyLabel)}
            valueClassName="text-caption italic text-paper-muted whitespace-nowrap"
            align="end"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1.15fr_1fr] print:grid-cols-[1.15fr_1fr] divide-y md:divide-y-0 md:divide-x print:divide-y-0 print:divide-x divide-paper-foreground">
          <div className="flex items-start justify-between gap-3 p-3 print:p-2">
            <div className="space-y-0.5 min-w-0">
              <p className="text-heading-sm font-bold text-paper-foreground">
                {companyName}
              </p>
              {addressLine && (
                <p className="text-caption leading-snug text-paper-muted">
                  {addressLine}
                </p>
              )}
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-caption text-paper-muted">
                {companyProfile.stateCode && (
                  <span>
                    State Code:{" "}
                    <strong className="text-paper-foreground tabular-nums">
                      {companyProfile.stateCode}
                    </strong>
                  </span>
                )}
                {companyProfile.phone && (
                  <span>Ph: {companyProfile.phone}</span>
                )}
                {companyProfile.email && <span>{companyProfile.email}</span>}
              </div>
            </div>

            {onEditBusinessProfile && (
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={onEditBusinessProfile}
                className="shrink-0 gap-1 text-caption text-paper-muted hover:text-paper-foreground voucher-no-print"
              >
                <EditIcon className="size-3" />
                <span>Edit</span>
              </Button>
            )}
          </div>

          <div className="grid grid-cols-[minmax(0,1.28fr)_minmax(0,1fr)] divide-x divide-paper-foreground text-caption">
            <div className="min-w-0 p-2.5 print:p-2 space-y-1">
              <span className="block text-caption text-paper-muted">
                Invoice No.
              </span>
              <InlineTextField
                id="voucher-number-button"
                ariaLabel="Invoice number"
                value={voucherNumber}
                placeholder="INV/26-27/0001"
                onChange={onVoucherNumberChange}
                noWrap
                fullWidth={false}
                showEditIcon={false}
                valueClassName={cn(
                  "tabular-nums font-bold whitespace-nowrap print:text-xs",
                  !voucherNumberUnique && "text-destructive",
                )}
                invalid={!voucherNumberUnique}
              />
              {!voucherNumberUnique && (
                <span className="block text-caption text-destructive">
                  Duplicate number
                </span>
              )}
            </div>
            <div className="min-w-0 p-2.5 print:p-2 space-y-1">
              <span className="block text-caption text-paper-muted">
                Tax Liability (RCM)
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-paper-foreground">
                <CheckCircle2Icon className="size-3.5 text-paper-muted" />
                {reverseCharge ? "Yes (Reverse Charge)" : "No (Regular)"}
              </span>
            </div>
          </div>
        </div>
      </header>
    );
  }

  // 3. Modern FreshBooks GST A4 & Minimal Service Proforma Header
  return (
    <header
      data-testid="paper-page-header"
      data-template-header={canonicalTemplate}
      className={cn(
        "flex items-start justify-between gap-6",
        canonicalTemplate === "minimal-service-proforma" &&
          "border-b border-paper-border pb-6",
        className,
      )}
    >
      {/* Left Tier: Brand Logo / Monogram + Seller Identity */}
      <div
        className={cn(
          "flex min-w-0 max-w-md items-start gap-4",
          logoPosition === "right" && "flex-row-reverse text-right",
          logoPosition === "center" && "flex-col items-center text-center",
        )}
      >
        {logoPosition !== "hidden" &&
          (companyProfile.logoUrl ? (
            <div className="relative size-14 shrink-0 overflow-hidden rounded-card border border-paper-border bg-paper p-1">
              <Image
                src={companyProfile.logoUrl}
                alt={companyName}
                fill
                className="object-contain"
                unoptimized
              />
            </div>
          ) : (
            <div
              aria-hidden="true"
              className="flex size-14 shrink-0 items-center justify-center rounded-card border border-paper-border bg-paper-accent text-sm font-boldr text-paper-foreground"
            >
              {companyMonogram}
            </div>
          ))}

        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-heading font-semibold text-paper-foreground">
              {companyName}
            </h2>
            {onEditBusinessProfile && (
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={onEditBusinessProfile}
                className="h-6 px-2 text-caption text-info-foreground hover:bg-info-soft/60 voucher-no-print"
              >
                Edit Business Info
              </Button>
            )}
          </div>
          {distinctLegalName && (
            <p className="text-caption text-paper-muted">
              Legal name: {distinctLegalName}
            </p>
          )}

          {addressLine ? (
            <p className="text-caption leading-relaxed text-paper-muted">
              {addressLine}
            </p>
          ) : (
            onEditBusinessProfile && (
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={onEditBusinessProfile}
                className="h-6 px-1.5 text-caption text-paper-muted hover:text-paper-foreground voucher-no-print"
              >
                + Add registered address & GSTIN
              </Button>
            )
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-paper-muted">
            {companyProfile.gstin && (
              <span className="tabular-nums font-medium tabular-nums text-paper-foreground">
                GSTIN {companyProfile.gstin}
              </span>
            )}
            {companyProfile.phone && (
              <span className="tabular-nums">{companyProfile.phone}</span>
            )}
            {companyProfile.email && <span>{companyProfile.email}</span>}
          </div>
        </div>
      </div>

      {/* Right Tier: Untruncated FreshBooks Document Title + Copy Label + Invoice # */}
      <div className="flex shrink-0 flex-col items-end gap-1.5 text-right">
        <InlineSelect
          id="document-title-select"
          ariaLabel="Document title"
          value={safeDocumentTitle}
          options={titleOptions}
          onChange={onDocumentTitleChange}
          align="end"
          popoverAlign="end"
          popoverWidthClass="w-60"
          valueClassName="text-title translate-x-5 print:translate-x-0 font-semibold tracking-tight text-paper-foreground whitespace-nowrap"
          aiFilled={aiFilledTitle}
        />

        <div className="flex flex-wrap items-center justify-end gap-2">
          <InlineSelect
            ariaLabel="Print copy label"
            value={safeCopyLabel}
            options={copyOptions}
            onChange={(val: string) => onCopyLabelChange(val as PrintCopyLabel)}
            align="end"
            popoverAlign="end"
            popoverWidthClass="w-64"
            valueClassName="text-caption translate-x-5 print:translate-x-0 font-medium text-paper-muted whitespace-nowrap"
          />

          {reverseCharge && (
            <Badge variant="warning-light" className="text-badge">
              Reverse Charge (RCM)
            </Badge>
          )}
        </div>

        <div className="mt-1 flex items-center justify-end whitespace-nowrap">
          <span className="text-caption font-medium text-paper-muted">#</span>
          <InlineTextField
            id="voucher-number-button"
            ariaLabel="Invoice number"
            value={voucherNumber}
            placeholder="INV/26-27/0001"
            onChange={onVoucherNumberChange}
            align="right"
            noWrap
            fullWidth={false}
            showEditIcon={false}
            valueClassName={cn(
              "tabular-nums text-body font-semibold tabular-nums whitespace-nowrap",
              !voucherNumberUnique && "text-destructive",
            )}
            inputClassName="w-40 tabular-nums"
            invalid={!voucherNumberUnique}
          />
          {voucherNumberUnique &&
            voucherStatus === "posted" &&
            !isCancelled && (
              <CheckCircle2Icon
                weight="fill"
                className="size-4 text-success-foreground shrink-0"
              />
            )}
        </div>

        {!voucherNumberUnique && (
          <span className="text-caption font-medium text-destructive">
            Voucher number already exists
          </span>
        )}

        {irnData && (
          <div className="mt-2 flex items-center gap-2 rounded-control border border-paper-border bg-paper-accent/70 p-2 text-left text-caption">
            {irnData.qrBase64 ? (
              <Image
                src={irnData.qrBase64}
                alt="e-Invoice QR"
                width={48}
                height={48}
                className="size-12 shrink-0 rounded-control bg-paper p-0.5"
              />
            ) : (
              <QrCodeIcon className="size-10 text-paper-muted" />
            )}
            <div className="min-w-0 tabular-nums text-paper-muted">
              <span className="block truncate tabular-nums font-semibold text-paper-foreground">
                IRN: {irnData.irn}
              </span>
              <span>
                Ack No: {irnData.ackNo} · {irnData.ackDate}
              </span>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
