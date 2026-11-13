/* eslint-disable indisoftpro/no-raw-design-tokens */
"use client";

import * as React from "react";
import Image from "next/image";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@indisoftpro/ui/components/ui/dropdown-menu";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { BuildingIcon, CheckCircle2Icon, ChevronDownIcon, EditIcon, QrCodeIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { INDIAN_STATES } from "../../indian-states";
import type { CompanyInvoiceProfile } from "../../types";
import type { VoucherBlueprint, PrintCopyLabel } from "../blueprints/types";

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
  className,
}: PageHeaderProps) {
  const [isEditingNumber, setIsEditingNumber] = React.useState(false);

  return (
    <div
      className={cn(
        "flex flex-col gap-4 border-b border-slate-200/90 pb-5 sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
    >
      {/* Left: Company Logo + Business Information */}
      <div className="flex items-start gap-4">
        {companyProfile.logoUrl ? (
          <div className="relative size-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
            <Image
              src={companyProfile.logoUrl}
              alt={companyProfile.legalName}
              fill
              className="object-contain p-1"
            />
          </div>
        ) : (
          <div className="flex size-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-400">
            <BuildingIcon className="size-6 text-slate-300" />
          </div>
        )}

        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-2">
            {onEditBusinessProfile ? (
              <button
                type="button"
                data-testid="edit-business-profile"
                onClick={onEditBusinessProfile}
                className="text-left text-base font-bold tracking-tight text-zinc-900 hover:text-primary transition-colors cursor-pointer"
                title="Click to edit business profile"
              >
                {companyProfile.tradeName || companyProfile.legalName || "Indisoftpro Enterprise"}
              </button>
            ) : (
              <span className="text-base font-bold tracking-tight text-zinc-900">
                {companyProfile.tradeName || companyProfile.legalName || "Indisoftpro Enterprise"}
              </span>
            )}
            {onEditBusinessProfile && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-testid="edit-business-profile-icon"
                onClick={onEditBusinessProfile}
                className="size-5 rounded text-zinc-400 hover:text-zinc-700 voucher-no-print"
                aria-label="Edit business profile"
              >
                <EditIcon className="size-3" />
              </Button>
            )}
          </div>

          {companyProfile.gstin && (
            <span className="tabular-nums text-xs text-zinc-600">
              GSTIN: <strong className="font-semibold text-zinc-800">{companyProfile.gstin}</strong>
              {" • "}
              <span>
                State: {INDIAN_STATES.find((s) => s.code === (companyProfile.stateCode || "27"))?.name || "Maharashtra"} ({companyProfile.stateCode || "27"})
              </span>
            </span>
          )}

          {companyProfile.address && (
            <span className="text-xs text-zinc-500">
              {companyProfile.address}
            </span>
          )}
        </div>
      </div>

      {/* Right: Document Title + Number + Copy Pill + e-Invoice IRN */}
      <div className="flex flex-col items-start sm:items-end gap-1.5 text-right">
        {/* Document Title Selector */}
        {blueprint.alternativeTitles && blueprint.alternativeTitles.length > 1 ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label="Document Title"
                  className="group inline-flex items-center gap-1.5 text-2xl font-black uppercase tracking-wider text-zinc-900 hover:text-blue-600 transition-colors"
                >
                  <span data-testid="document-title">{documentTitle || blueprint.defaultTitle || "TAX INVOICE"}</span>
                  <ChevronDownIcon className="size-4 text-zinc-400 group-hover:text-blue-600 voucher-no-print" />
                </button>
              }
            />
            <DropdownMenuContent align="end">
              {blueprint.alternativeTitles.map((t) => (
                <DropdownMenuItem key={t} onClick={() => onDocumentTitleChange(t)}>
                  <span className={cn(t === documentTitle && "font-semibold text-blue-600")}>
                    {t}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <h2 data-testid="document-title" className="text-2xl font-black uppercase tracking-wider text-zinc-900">
            {documentTitle || blueprint.defaultTitle || "TAX INVOICE"}
          </h2>
        )}

        {/* Print Copy Label Pill */}
        {blueprint.copyLabels.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label="Print copy label"
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50/80 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-600 hover:bg-slate-100 transition-colors"
                >
                  <span data-testid="copy-label">{selectedCopyLabel || "Original for Recipient"}</span>
                  <ChevronDownIcon className="size-3 text-zinc-400 voucher-no-print" />
                </button>
              }
            />
            <DropdownMenuContent align="end">
              {blueprint.copyLabels.map((lbl) => (
                <DropdownMenuItem key={lbl} onClick={() => onCopyLabelChange(lbl)}>
                  <span className={cn(lbl === selectedCopyLabel && "font-semibold text-blue-600")}>
                    {lbl}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {/* Reverse Charge Indicator (Rule 46 Requirement) */}
        <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
          <span>Tax payable on reverse charge: <strong className="font-medium text-zinc-700">No</strong></span>
        </div>

        {/* Voucher Number Row */}
        <div className="mt-1 flex flex-col items-start gap-1">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-zinc-500">No.</span>
            {isEditingNumber ? (
              <input
                id="voucher-number-input"
                aria-label="Invoice number"
                type="text"
                value={voucherNumber}
                autoFocus
                onBlur={() => setIsEditingNumber(false)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === "Escape") {
                    setIsEditingNumber(false);
                  }
                }}
                onChange={(e) => onVoucherNumberChange(e.target.value)}
                className={cn(
                  "h-6 w-36 rounded border bg-white px-1.5 tabular-nums text-xs font-semibold text-zinc-900 shadow-2xs outline-hidden",
                  !voucherNumberUnique
                    ? "border-rose-500 ring-1 ring-rose-500"
                    : "border-blue-500",
                )}
                aria-invalid={!voucherNumberUnique}
              />
            ) : (
              <button
                id="voucher-number-button"
                aria-label="Invoice number"
                type="button"
                onClick={() => setIsEditingNumber(true)}
                className={cn(
                  "group inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 tabular-nums text-xs font-semibold transition-colors",
                  !voucherNumberUnique
                    ? "border border-rose-400 bg-rose-50 text-rose-800"
                    : "text-zinc-900 hover:bg-slate-100",
                )}
                title="Click to edit document number"
                aria-invalid={!voucherNumberUnique}
              >
                <span>{voucherNumber || "INV/26-27/0001"}</span>
                {voucherNumberUnique ? (
                  <CheckCircle2Icon className="size-3.5 text-emerald-600" />
                ) : (
                  <span className="text-[10px] font-bold text-rose-600">!</span>
                )}
              </button>
            )}
          </div>
          {!voucherNumberUnique && (
            <span className="text-[11px] font-medium text-rose-600">
              Voucher number is already in use
            </span>
          )}
        </div>

        {/* e-Invoice Slot (Only displayed when IRN data is populated) */}
        {irnData && (
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2 text-left text-[10px]">
            {irnData.qrBase64 ? (
              <Image
                src={irnData.qrBase64}
                alt="e-Invoice QR"
                width={48}
                height={48}
                className="size-12 shrink-0 rounded bg-white p-0.5"
              />
            ) : (
              <QrCodeIcon className="size-10 text-zinc-600" />
            )}
            <div className="min-w-0 tabular-nums text-zinc-600">
              <span className="block truncate font-semibold text-zinc-900">
                IRN: {irnData.irn}
              </span>
              <span>Ack No: {irnData.ackNo} · Date: {irnData.ackDate}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
