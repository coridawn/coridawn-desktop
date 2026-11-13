/* eslint-disable indisoftpro/no-raw-design-tokens */
"use client";

import * as React from "react";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@indisoftpro/ui/components/ui/dropdown-menu";
import {
  ArrowRightIcon,
  ChevronDownIcon,
  LandmarkIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatInr } from "../../../indian-states";
import type { CompanyInvoiceProfile } from "../../../types";
import type { VoucherBlueprint, PrintCopyLabel } from "../../blueprints/types";
import { PageHeader } from "../PageHeader";

export interface ContraPaperProps {
  blueprint: VoucherBlueprint;
  companyProfile: CompanyInvoiceProfile;
  voucherNumber: string;
  onVoucherNumberChange: (num: string) => void;
  date: string;
  onDateChange: (d: string) => void;
  cashAccounts: FlowAccount[];
  fromAccountId: string;
  onFromAccountIdChange: (id: string) => void;
  toAccountId: string;
  onToAccountIdChange: (id: string) => void;
  amount: string;
  onAmountChange: (amt: string) => void;
  reference: string;
  onReferenceChange: (ref: string) => void;
  narration: string;
  onNarrationChange: (n: string) => void;
  selectedCopyLabel: PrintCopyLabel;
  onCopyLabelChange: (label: PrintCopyLabel) => void;
  className?: string;
}

export function ContraPaper({
  blueprint,
  companyProfile,
  voucherNumber,
  onVoucherNumberChange,
  date,
  onDateChange: _onDateChange,
  cashAccounts,
  fromAccountId,
  onFromAccountIdChange,
  toAccountId,
  onToAccountIdChange,
  amount,
  onAmountChange,
  reference,
  onReferenceChange,
  narration,
  onNarrationChange,
  selectedCopyLabel,
  onCopyLabelChange,
  className,
}: ContraPaperProps) {
  const fromAccount = cashAccounts.find((c) => c.id === fromAccountId);
  const toAccount = cashAccounts.find((c) => c.id === toAccountId);

  // Format DD/MM/YYYY
  const formatDisplayDate = (isoStr: string) => {
    if (!isoStr) return "";
    const parts = isoStr.split("-");
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return isoStr;
  };

  return (
    <div className={cn("flex flex-col gap-6 text-xs text-zinc-900", className)}>
      {/* 1. Header with Business details + Title + Series Number */}
      <PageHeader
        blueprint={blueprint}
        companyProfile={companyProfile}
        documentTitle={blueprint.defaultTitle}
        onDocumentTitleChange={() => {}}
        voucherNumber={voucherNumber}
        onVoucherNumberChange={onVoucherNumberChange}
        selectedCopyLabel={selectedCopyLabel}
        onCopyLabelChange={onCopyLabelChange}
      />

      {/* 2. From Account ──► To Account Transfer Flow Cards */}
      <div className="grid items-center gap-4 sm:grid-cols-[1fr_auto_1fr] rounded-xl border border-slate-200/90 bg-slate-50/50 p-4">
        {/* Source Account (Transfer From) */}
        <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3.5 shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-600">
            Transfer From (Source)
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className="flex h-9 w-full items-center justify-between rounded border border-slate-200 px-3 text-left text-xs hover:bg-slate-50"
                />
              }
            >
              <div className="flex items-center gap-2 truncate">
                <LandmarkIcon className="size-3.5 text-zinc-400" />
                <span className="truncate font-medium text-zinc-800">
                  {fromAccount ? fromAccount.name : "Select source account..."}
                </span>
              </div>
              <ChevronDownIcon className="size-3 text-zinc-400" />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="max-h-60 w-64 overflow-y-auto">
              {cashAccounts.map((c) => (
                <DropdownMenuItem
                  key={c.id}
                  onClick={() => onFromAccountIdChange(c.id)}
                  disabled={c.id === toAccountId}
                  className="flex items-center justify-between py-2 text-xs"
                >
                  <span className="font-medium text-zinc-900">{c.name}</span>
                  <span className="tabular-nums text-[11px] text-zinc-600">
                    {formatInr(c.balance)}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {fromAccount && (
            <span className="text-[11px] text-zinc-500">
              Current Balance: <strong className="tabular-nums text-zinc-800">{formatInr(fromAccount.balance)}</strong>
            </span>
          )}
        </div>

        {/* Transfer Indicator Arrow */}
        <div className="flex justify-center text-zinc-400">
          <div className="flex size-8 items-center justify-center rounded-full bg-white border border-slate-200 shadow-2xs">
            <ArrowRightIcon className="size-4 text-blue-600" />
          </div>
        </div>

        {/* Destination Account (Transfer To) */}
        <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3.5 shadow-2xs">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600">
            Transfer To (Destination)
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className="flex h-9 w-full items-center justify-between rounded border border-slate-200 px-3 text-left text-xs hover:bg-slate-50"
                />
              }
            >
              <div className="flex items-center gap-2 truncate">
                <LandmarkIcon className="size-3.5 text-zinc-400" />
                <span className="truncate font-medium text-zinc-800">
                  {toAccount ? toAccount.name : "Select destination account..."}
                </span>
              </div>
              <ChevronDownIcon className="size-3 text-zinc-400" />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="max-h-60 w-64 overflow-y-auto">
              {cashAccounts.map((c) => (
                <DropdownMenuItem
                  key={c.id}
                  onClick={() => onToAccountIdChange(c.id)}
                  disabled={c.id === fromAccountId}
                  className="flex items-center justify-between py-2 text-xs"
                >
                  <span className="font-medium text-zinc-900">{c.name}</span>
                  <span className="tabular-nums text-[11px] text-zinc-600">
                    {formatInr(c.balance)}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {toAccount && (
            <span className="text-[11px] text-zinc-500">
              Current Balance: <strong className="tabular-nums text-zinc-800">{formatInr(toAccount.balance)}</strong>
            </span>
          )}
        </div>
      </div>

      {/* 3. Massive Amount & Reference Card */}
      <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between shadow-xs">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Transfer Amount
          </span>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-light text-zinc-400">₹</span>
            <input
              type="text"
              value={amount}
              onChange={(e) => onAmountChange(e.target.value)}
              placeholder="0.00"
              className="h-10 w-44 rounded-md border border-slate-200 bg-transparent px-2 tabular-nums text-2xl font-semibold tracking-tight text-zinc-900 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-zinc-500">Transfer Date</span>
            <input
              type="text"
              value={formatDisplayDate(date)}
              readOnly
              className="h-8 w-28 rounded border border-slate-200 bg-slate-50 px-2 tabular-nums text-xs text-zinc-700"
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-zinc-500">Cheque / UTR / Slip #</span>
            <input
              type="text"
              value={reference}
              onChange={(e) => onReferenceChange(e.target.value)}
              placeholder="e.g. CHQ-001294"
              className="h-8 w-36 rounded border border-slate-200 bg-white px-2 tabular-nums text-xs text-zinc-900 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* 4. Narration & Signatory */}
      <div className="flex flex-col gap-4 border-t border-slate-200 pt-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1 w-full max-w-sm">
          <span className="text-[11px] font-semibold text-zinc-600">Narration / Transfer Purpose</span>
          <textarea
            value={narration}
            onChange={(e) => onNarrationChange(e.target.value)}
            placeholder="e.g. Cash deposited into current account..."
            rows={2}
            className="w-full resize-none rounded-md border border-slate-200 bg-transparent p-2 text-xs text-zinc-900 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-col items-end gap-6 text-right">
          <span className="text-xs font-semibold text-zinc-800">
            For {companyProfile.tradeName || companyProfile.legalName || "Indisoftpro Enterprise"}
          </span>
          <div className="h-6" />
          <span className="border-t border-slate-400 pt-1 text-[11px] font-medium text-zinc-600">
            Authorised Signatory / Cashier
          </span>
        </div>
      </div>
    </div>
  );
}
