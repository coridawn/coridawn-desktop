/* eslint-disable indisoftpro/no-raw-design-tokens */
"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@indisoftpro/ui/components/ui/dropdown-menu";
import {
  ChevronDownIcon,
  PlusIcon,
  TrashIcon,
  CheckCircle2Icon,
  AlertTriangleIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatInr } from "../../../indian-states";
import type { CompanyInvoiceProfile } from "../../../types";
import type { VoucherBlueprint, PrintCopyLabel } from "../../blueprints/types";
import { PageHeader } from "../PageHeader";

export interface JournalLineItem {
  accountId: string;
  debit: string;
  credit: string;
}

export interface JournalPaperProps {
  blueprint: VoucherBlueprint;
  companyProfile: CompanyInvoiceProfile;
  voucherNumber: string;
  onVoucherNumberChange: (num: string) => void;
  date: string;
  onDateChange: (d: string) => void;
  accounts: FlowAccount[];
  journal: JournalLineItem[];
  onJournalChange: (lines: JournalLineItem[]) => void;
  narration: string;
  onNarrationChange: (n: string) => void;
  selectedCopyLabel: PrintCopyLabel;
  onCopyLabelChange: (label: PrintCopyLabel) => void;
  className?: string;
}

export function JournalPaper({
  blueprint,
  companyProfile,
  voucherNumber,
  onVoucherNumberChange,
  date,
  onDateChange: _onDateChange,
  accounts,
  journal,
  onJournalChange,
  narration,
  onNarrationChange,
  selectedCopyLabel,
  onCopyLabelChange,
  className,
}: JournalPaperProps) {
  // Add a new row
  const handleAddRow = (type: "dr" | "cr" = "dr") => {
    const defaultAcc = accounts[0]?.id ?? "";
    onJournalChange([
      ...journal,
      {
        accountId: defaultAcc,
        debit: type === "dr" ? "0.00" : "0.00",
        credit: type === "cr" ? "0.00" : "0.00",
      },
    ]);
  };

  const handleUpdateLine = (index: number, patch: Partial<JournalLineItem>) => {
    const updated = journal.map((l, i) => (i === index ? { ...l, ...patch } : l));
    onJournalChange(updated);
  };

  const handleRemoveLine = (index: number) => {
    if (journal.length <= 2) {
      // Keep at least 2 rows for double entry
      return;
    }
    onJournalChange(journal.filter((_, i) => i !== index));
  };

  // Compute total Dr, total Cr and Difference
  const totalDebit = journal.reduce(
    (acc, l) => acc.plus(l.debit || "0"),
    new Decimal(0),
  );
  const totalCredit = journal.reduce(
    (acc, l) => acc.plus(l.credit || "0"),
    new Decimal(0),
  );
  const diff = totalDebit.minus(totalCredit).abs();
  const isBalanced = diff.isZero() && totalDebit.gt(0);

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

      {/* 2. Date & Balance Summary Ribbon */}
      <div className="flex items-center justify-between rounded-lg border border-slate-200/90 bg-slate-50/60 p-3">
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Voucher Date:
          </span>
          <span className="tabular-nums text-xs font-medium text-zinc-800">
            {formatDisplayDate(date)}
          </span>
        </div>

        {/* Live Double-entry Status Badge */}
        {isBalanced ? (
          <div className="flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-700">
            <CheckCircle2Icon className="size-3.5" />
            <span>Balanced (Total: {formatInr(totalDebit.toFixed(2))})</span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-medium text-amber-700">
            <AlertTriangleIcon className="size-3.5" />
            <span>
              Unbalanced: Difference of {formatInr(diff.toFixed(2))}
            </span>
          </div>
        )}
      </div>

      {/* 3. Monday-grade Double-Entry Grid */}
      <div className="flex flex-col gap-1 w-full rounded-lg border border-slate-200 bg-white p-3 shadow-xs">
        {/* Header */}
        <div className="grid grid-cols-12 gap-2 border-b border-slate-200/90 pb-2 text-[11px] font-medium text-zinc-500 uppercase tracking-wider select-none">
          <div className="col-span-1 text-center">Type</div>
          <div className="col-span-6 text-left">Ledger Account</div>
          <div className="col-span-2 text-right">Debit (₹)</div>
          <div className="col-span-2 text-right">Credit (₹)</div>
          <div className="col-span-1 text-center"></div>
        </div>

        {/* Rows */}
        <div className="space-y-1">
          {journal.map((line, idx) => {
            const currentAcc = accounts.find((a) => a.id === line.accountId);
            const isDr = Number(line.debit) > 0 || Number(line.credit) === 0;

            return (
              <div
                key={idx}
                className="group grid grid-cols-12 gap-2 items-center rounded-md py-1.5 transition-colors hover:bg-slate-50/70"
              >
                {/* Dr / Cr Pill */}
                <div className="col-span-1 flex justify-center">
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
                      isDr
                        ? "bg-blue-100 text-blue-700"
                        : "bg-emerald-100 text-emerald-700",
                    )}
                  >
                    {isDr ? "Dr" : "Cr"}
                  </span>
                </div>

                {/* Account Picker */}
                <div className="col-span-6">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <button
                          type="button"
                          className="flex h-8 w-full items-center justify-between rounded border border-transparent px-2 text-left text-xs font-medium hover:bg-slate-100/70"
                        />
                      }
                    >
                      <span className="truncate text-zinc-800">
                        {currentAcc ? currentAcc.name : "Select account..."}
                      </span>
                      <ChevronDownIcon className="size-3 text-zinc-400 voucher-no-print" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="max-h-60 w-72 overflow-y-auto">
                      {accounts.map((a) => (
                        <DropdownMenuItem
                          key={a.id}
                          onClick={() => handleUpdateLine(idx, { accountId: a.id })}
                          className="flex items-center justify-between py-1.5 text-xs"
                        >
                          <span className="font-medium text-zinc-900">{a.name}</span>
                          <span className="tabular-nums text-[10px] text-zinc-500">
                            Balance: {formatInr(a.balance)}
                          </span>
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                {/* Debit Input */}
                <div className="col-span-2">
                  <input
                    type="text"
                    value={line.debit}
                    onChange={(e) => {
                      const val = e.target.value;
                      handleUpdateLine(idx, {
                        debit: val,
                        credit: Number(val) > 0 ? "0.00" : line.credit,
                      });
                    }}
                    placeholder="0.00"
                    className="h-8 w-full rounded border-0 bg-transparent px-2 text-right tabular-nums text-xs text-zinc-900 hover:bg-slate-100/60 focus:bg-white focus:ring-1 focus:ring-blue-500 outline-hidden"
                  />
                </div>

                {/* Credit Input */}
                <div className="col-span-2">
                  <input
                    type="text"
                    value={line.credit}
                    onChange={(e) => {
                      const val = e.target.value;
                      handleUpdateLine(idx, {
                        credit: val,
                        debit: Number(val) > 0 ? "0.00" : line.debit,
                      });
                    }}
                    placeholder="0.00"
                    className="h-8 w-full rounded border-0 bg-transparent px-2 text-right tabular-nums text-xs text-zinc-900 hover:bg-slate-100/60 focus:bg-white focus:ring-1 focus:ring-blue-500 outline-hidden"
                  />
                </div>

                {/* Trash */}
                <div className="col-span-1 flex justify-center">
                  <button
                    type="button"
                    onClick={() => handleRemoveLine(idx)}
                    disabled={journal.length <= 2}
                    className="p-1 text-zinc-300 opacity-0 group-hover:opacity-100 hover:text-rose-600 disabled:opacity-0 voucher-no-print"
                  >
                    <TrashIcon className="size-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Add Row Button */}
        <div className="mt-2 flex items-center gap-2 border-t border-slate-100 pt-2 voucher-no-print">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => handleAddRow("dr")}
            className="h-7 gap-1 text-[11px] text-blue-600 hover:text-blue-700"
          >
            <PlusIcon className="size-3" />
            <span>＋ Add Debit (Dr) line</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => handleAddRow("cr")}
            className="h-7 gap-1 text-[11px] text-emerald-600 hover:text-emerald-700"
          >
            <PlusIcon className="size-3" />
            <span>＋ Add Credit (Cr) line</span>
          </Button>
        </div>

        {/* Totals Summary Row */}
        <div className="grid grid-cols-12 gap-2 border-t border-slate-200/90 pt-2 tabular-nums text-xs font-semibold text-zinc-800">
          <div className="col-span-7 text-right">Totals:</div>
          <div className="col-span-2 text-right text-blue-700">
            {formatInr(totalDebit.toFixed(2))}
          </div>
          <div className="col-span-2 text-right text-emerald-700">
            {formatInr(totalCredit.toFixed(2))}
          </div>
          <div className="col-span-1" />
        </div>
      </div>

      {/* 4. Narration & Auditor Signatory */}
      <div className="flex flex-col gap-4 border-t border-slate-200 pt-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1 w-full max-w-sm">
          <span className="text-[11px] font-semibold text-zinc-600">Narration / Being...</span>
          <textarea
            value={narration}
            onChange={(e) => onNarrationChange(e.target.value)}
            placeholder="Being rectification of entry / depreciation entry..."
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
            Auditor / Authorised Signatory
          </span>
        </div>
      </div>
    </div>
  );
}
