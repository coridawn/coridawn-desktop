/* eslint-disable indisoftpro/no-raw-design-tokens */
"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { FlowAccount, OpenBill } from "@indisoftpro/services/transactions";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@indisoftpro/ui/components/ui/dropdown-menu";
import {
  BuildingIcon,
  ChevronDownIcon,
  LandmarkIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatInr } from "../../../indian-states";
import type { CompanyInvoiceProfile } from "../../../types";
import type { VoucherBlueprint, PrintCopyLabel } from "../../blueprints/types";
import { PageHeader } from "../PageHeader";
import { allocateOldestFirst } from "../../../sections/payment-section";

export interface ReceiptPaperProps {
  blueprint: VoucherBlueprint;
  companyProfile: CompanyInvoiceProfile;
  voucherNumber: string;
  onVoucherNumberChange: (num: string) => void;
  date: string;
  onDateChange: (d: string) => void;
  parties: FlowAccount[];
  selectedPartyId: string;
  onSelectPartyId: (id: string) => void;
  cashAccounts: FlowAccount[];
  selectedCashAccountId: string;
  onSelectCashAccountId: (id: string) => void;
  amount: string;
  onAmountChange: (amt: string) => void;
  reference: string;
  onReferenceChange: (ref: string) => void;
  openBills: OpenBill[];
  allocated: Record<string, string>;
  onAllocatedChange: (alloc: Record<string, string>) => void;
  narration: string;
  onNarrationChange: (n: string) => void;
  selectedCopyLabel: PrintCopyLabel;
  onCopyLabelChange: (label: PrintCopyLabel) => void;
  className?: string;
}

export function ReceiptPaper({
  blueprint,
  companyProfile,
  voucherNumber,
  onVoucherNumberChange,
  date,
  onDateChange: _onDateChange,
  parties,
  selectedPartyId,
  onSelectPartyId,
  cashAccounts,
  selectedCashAccountId,
  onSelectCashAccountId,
  amount,
  onAmountChange,
  reference,
  onReferenceChange,
  openBills,
  allocated,
  onAllocatedChange,
  narration,
  onNarrationChange,
  selectedCopyLabel,
  onCopyLabelChange,
  className,
}: ReceiptPaperProps) {
  const isReceipt = blueprint.flowId === "money-in";
  const selectedParty = parties.find((p) => p.id === selectedPartyId);
  const selectedCashAccount = cashAccounts.find((c) => c.id === selectedCashAccountId);

  // Auto FIFO allocation helper
  const handleAutoAllocate = () => {
    if (!amount || Number(amount) <= 0 || openBills.length === 0) return;
    const result = allocateOldestFirst(openBills, amount);
    onAllocatedChange(result);
  };

  // Format DD/MM/YYYY
  const formatDisplayDate = (isoStr: string) => {
    if (!isoStr) return "";
    const parts = isoStr.split("-");
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return isoStr;
  };

  const totalAllocated = Object.values(allocated).reduce(
    (acc, val) => acc.plus(val || "0"),
    new Decimal(0),
  );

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

      {/* 2. Primary Transaction Strip: Party & Bank Account Selection */}
      <div className="grid gap-4 sm:grid-cols-2 rounded-lg border border-slate-200/90 bg-slate-50/50 p-3.5">
        {/* Left: Party */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            {blueprint.partyLabel}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className={cn(
                    "flex h-9 w-full items-center justify-between rounded-lg border px-3 text-left text-xs transition-colors",
                    selectedParty
                      ? "border-slate-200 bg-white hover:bg-slate-50"
                      : "border-blue-300 bg-blue-50/40 text-blue-800",
                  )}
                />
              }
            >
              <div className="flex items-center gap-2 truncate">
                <BuildingIcon className="size-3.5 text-zinc-400" />
                <span className="truncate font-medium">
                  {selectedParty ? selectedParty.name : `Select ${blueprint.partyLabel.toLowerCase()}...`}
                </span>
              </div>
              <ChevronDownIcon className="size-3 text-zinc-400" />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="max-h-60 w-72 overflow-y-auto">
              {parties.map((p) => (
                <DropdownMenuItem
                  key={p.id}
                  onClick={() => onSelectPartyId(p.id)}
                  className="flex items-center justify-between py-2 text-xs"
                >
                  <div className="flex flex-col">
                    <span className="font-medium text-zinc-900">{p.name}</span>
                    {p.gstin && <span className="tabular-nums text-[10px] text-zinc-500">{p.gstin}</span>}
                  </div>
                  <span className="tabular-nums text-[11px] text-zinc-600">
                    Balance: {formatInr(p.balance)}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {selectedParty && (
            <span className="text-[11px] text-zinc-500">
              Current Outstanding Balance: <strong className="tabular-nums text-zinc-800">{formatInr(selectedParty.balance)}</strong>
            </span>
          )}
        </div>

        {/* Right: Deposit To / Paid From Bank Account */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            {isReceipt ? "Deposit To (Bank / Cash)" : "Paid From (Bank / Cash)"}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  className="flex h-9 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 text-left text-xs hover:bg-slate-50"
                >
                  <div className="flex items-center gap-2 truncate">
                    <LandmarkIcon className="size-3.5 text-zinc-400" />
                    <span className="truncate font-medium">
                      {selectedCashAccount ? selectedCashAccount.name : "Select account..."}
                    </span>
                  </div>
                  <ChevronDownIcon className="size-3 text-zinc-400" />
                </button>
              }
            />
            <DropdownMenuContent className="max-h-60 w-72 overflow-y-auto">
              {cashAccounts.map((c) => (
                <DropdownMenuItem
                  key={c.id}
                  onClick={() => onSelectCashAccountId(c.id)}
                  className="flex items-center justify-between py-2 text-xs"
                >
                  <span className="font-medium text-zinc-900">{c.name}</span>
                  <span className="tabular-nums text-[11px] text-zinc-600">
                    Balance: {formatInr(c.balance)}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {selectedCashAccount && (
            <span className="text-[11px] text-zinc-500">
              Account Balance: <strong className="tabular-nums text-zinc-800">{formatInr(selectedCashAccount.balance)}</strong>
            </span>
          )}
        </div>
      </div>

      {/* 3. Massive Amount & Reference Card */}
      <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between shadow-xs">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            {isReceipt ? "Amount Received" : "Amount Paid"}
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
            <span className="text-[11px] font-medium text-zinc-500">Payment Date</span>
            <input
              type="text"
              value={formatDisplayDate(date)}
              readOnly
              className="h-8 w-28 rounded border border-slate-200 bg-slate-50 px-2 tabular-nums text-xs text-zinc-700"
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-zinc-500">Ref / Cheque / UTR #</span>
            <input
              type="text"
              value={reference}
              onChange={(e) => onReferenceChange(e.target.value)}
              placeholder="e.g. UTR-9823412"
              className="h-8 w-36 rounded border border-slate-200 bg-white px-2 tabular-nums text-xs text-zinc-900 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* 4. Open Bills Settlement Section */}
      {openBills.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-zinc-800">
                Pending Bills Settlement
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-zinc-600">
                {openBills.length} open {openBills.length === 1 ? "bill" : "bills"}
              </span>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAutoAllocate}
              className="h-7 gap-1 text-[11px] text-blue-600 hover:text-blue-700"
            >
              <SparklesIcon className="size-3" />
              <span>Auto-allocate (Oldest First)</span>
            </Button>
          </div>

          <table className="w-full text-left tabular-nums text-[11px]">
            <thead>
              <tr className="border-b border-slate-200 text-zinc-500">
                <th className="pb-1.5 font-medium">Bill #</th>
                <th className="pb-1.5 font-medium">Date</th>
                <th className="pb-1.5 text-right font-medium">Outstanding</th>
                <th className="pb-1.5 text-right font-medium">Settlement (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {openBills.map((bill) => {
                const allocVal = allocated[bill.billName] || "0.00";
                return (
                  <tr key={bill.billName} className="hover:bg-slate-50/50">
                    <td className="py-2 font-medium text-zinc-800">{bill.billName}</td>
                    <td className="py-2 text-zinc-500">{formatDisplayDate(bill.voucherDate)}</td>
                    <td className="py-2 text-right text-zinc-700">{formatInr(bill.outstanding)}</td>
                    <td className="py-2 text-right">
                      <input
                        type="text"
                        value={allocVal}
                        onChange={(e) =>
                          onAllocatedChange({
                            ...allocated,
                            [bill.billName]: e.target.value,
                          })
                        }
                        className="h-7 w-24 rounded border border-slate-200 px-1.5 text-right tabular-nums text-xs text-zinc-900 focus:border-blue-500 focus:outline-none"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 text-xs font-semibold text-zinc-800">
                <td colSpan={3} className="pt-2 text-right">
                  Total Allocated:
                </td>
                <td className="pt-2 text-right tabular-nums text-blue-600">
                  {formatInr(totalAllocated.toFixed(2))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* 5. Notes & Authorized Signatory */}
      <div className="flex flex-col gap-4 border-t border-slate-200 pt-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1 w-full max-w-sm">
          <span className="text-[11px] font-semibold text-zinc-600">Narration / Notes</span>
          <textarea
            value={narration}
            onChange={(e) => onNarrationChange(e.target.value)}
            placeholder="Enter payment notes or narration..."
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
