"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxButton,
  ComboboxSearch,
} from "@indisoftpro/ui/components/ui/combobox";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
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
import {
  AllocationEditorPopover,
  EMPTY_COST_ALLOCATIONS,
  type CpcEntryContext,
  type LineAllocationDraft,
} from "@/components/patterns/allocation-editor-popover";

export interface JournalLineItem {
  accountId: string;
  debit: string;
  credit: string;
  profitCentreId?: string | null;
  costCentreAllocations?: LineAllocationDraft[];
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
  cpcContext?: CpcEntryContext | null;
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
  cpcContext,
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
    const updated = journal.map((l, i) =>
      i === index ? { ...l, ...patch } : l,
    );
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
    <div
      className={cn(
        "flex flex-col gap-6 text-xs text-paper-foreground",
        className,
      )}
    >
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
      <div className="flex items-center justify-between rounded-lg border border-paper-border/90 bg-paper-accent/60 p-3">
        <div className="flex items-center gap-3">
          <span className="text-caption font-semibold uppercase tracking-wider text-paper-muted">
            Voucher Date:
          </span>
          <span className="tabular-nums text-xs font-medium text-paper-foreground">
            {formatDisplayDate(date)}
          </span>
        </div>

        {/* Live Double-entry Status Badge */}
        {isBalanced ? (
          <div className="flex items-center gap-1.5 rounded-full bg-success/10 border border-success/20 px-3 py-1 text-xs font-medium text-success-foreground">
            <CheckCircle2Icon className="size-3.5" />
            <span>Balanced (Total: {formatInr(totalDebit.toFixed(2))})</span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 rounded-full bg-warning/10 border border-warning/20 px-3 py-1 text-xs font-medium text-warning-foreground">
            <AlertTriangleIcon className="size-3.5" />
            <span>Unbalanced: Difference of {formatInr(diff.toFixed(2))}</span>
          </div>
        )}
      </div>

      {/* 3. Monday-grade Double-Entry Grid */}
      <div className="flex flex-col gap-1 w-full rounded-lg bg-paper p-3 shadow-xs">
        {/* Header */}
        <div className="grid grid-cols-12 gap-2 border-b border-paper-border/90 pb-2 text-caption font-medium text-paper-muted uppercase tracking-wider select-none">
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
                className="group grid grid-cols-12 gap-2 items-center rounded-md py-1.5 transition-colors hover:bg-paper-accent/70"
              >
                {/* Dr / Cr Pill */}
                <div className="col-span-1 flex justify-center">
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-caption font-bold uppercase",
                      isDr
                        ? "bg-info/10 text-foreground"
                        : "bg-success/10 text-foreground",
                    )}
                  >
                    {isDr ? "Dr" : "Cr"}
                  </span>
                </div>

                {/* Account Picker */}
                <div className="col-span-6 flex items-center gap-1.5 min-w-0">
                  <div className="min-w-0 flex-1">
                    <Combobox
                      items={accounts}
                      value={currentAcc ?? null}
                      onValueChange={(account) => {
                        if (account) {
                          handleUpdateLine(idx, { accountId: account.id });
                        }
                      }}
                      itemToStringValue={(account) => account.id}
                      itemToStringLabel={(account) => account.name}
                    >
                      <ComboboxButton
                        size="sm"
                        variant="ghost"
                        aria-label={`Ledger account for line ${idx + 1}`}
                        className="w-full font-medium"
                      >
                        <span className="truncate text-paper-foreground">
                          {currentAcc ? currentAcc.name : "Select account..."}
                        </span>
                      </ComboboxButton>
                      <ComboboxPopup className="w-72">
                        <ComboboxSearch
                          aria-label={`Search ledger accounts for line ${idx + 1}`}
                          placeholder="Search accounts…"
                        />
                        <ComboboxEmpty>No accounts found.</ComboboxEmpty>
                        <ComboboxList>
                          {(account) => (
                            <ComboboxItem
                              key={account.id}
                              value={account}
                              description={`Balance: ${formatInr(account.balance)}`}
                            >
                              {account.name}
                            </ComboboxItem>
                          )}
                        </ComboboxList>
                      </ComboboxPopup>
                    </Combobox>
                  </div>
                  {cpcContext?.enabled && (
                    <div className="shrink-0 voucher-no-print">
                      <AllocationEditorPopover
                        lineAmountPaise={Math.max(
                          0,
                          Math.round(
                            (Number(line.debit || 0) > 0
                              ? Number(line.debit || 0)
                              : Number(line.credit || 0)) * 100,
                          ),
                        )}
                        postingDate={cpcContext.postingDate}
                        costCategories={cpcContext.costCategories}
                        costCentres={cpcContext.costCentres}
                        profitCentres={cpcContext.profitCentres}
                        allowMultiCentreSplits={
                          cpcContext.settings?.allowMultiCentreSplits ?? true
                        }
                        trackCostCentres={
                          cpcContext.settings?.trackCostCentres ?? true
                        }
                        trackProfitCentres={
                          cpcContext.settings?.trackProfitCentres ?? true
                        }
                        profitCentreId={line.profitCentreId ?? null}
                        allocations={
                          line.costCentreAllocations ?? EMPTY_COST_ALLOCATIONS
                        }
                        suggestedCostCentreId={
                          cpcContext.lineSuggestions?.[`journal-${idx}`]
                            ?.suggestedCostCentreId
                        }
                        suggestedCostCentreName={
                          cpcContext.lineSuggestions?.[`journal-${idx}`]
                            ?.suggestedCostCentreName
                        }
                        suggestedProfitCentreId={
                          cpcContext.lineSuggestions?.[`journal-${idx}`]
                            ?.suggestedProfitCentreId
                        }
                        suggestedProfitCentreName={
                          cpcContext.lineSuggestions?.[`journal-${idx}`]
                            ?.suggestedProfitCentreName
                        }
                        suggestionLabel={
                          cpcContext.lineSuggestions?.[`journal-${idx}`]
                            ?.suggestionLabel
                        }
                        onApply={({ profitCentreId, allocations }) =>
                          handleUpdateLine(idx, {
                            profitCentreId,
                            costCentreAllocations: allocations,
                          })
                        }
                        onCreateCostCentre={cpcContext.onCreateCostCentre}
                        onCreateProfitCentre={cpcContext.onCreateProfitCentre}
                      />
                    </div>
                  )}
                </div>

                {/* Debit Input */}
                <div className="col-span-2">
                  <Input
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
                    size="sm"
                    variant="ghost"
                    className="w-full text-right tabular-nums text-paper-foreground hover:bg-paper-accent/60 focus-within:bg-paper"
                  />
                </div>

                {/* Credit Input */}
                <div className="col-span-2">
                  <Input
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
                    size="sm"
                    variant="ghost"
                    className="w-full text-right tabular-nums text-paper-foreground hover:bg-paper-accent/60 focus-within:bg-paper"
                  />
                </div>

                {/* Trash */}
                <div className="col-span-1 flex justify-center">
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    onClick={() => handleRemoveLine(idx)}
                    disabled={journal.length <= 2}
                    className="h-6 w-6 p-0 text-paper-muted opacity-0 group-hover:opacity-100 hover:text-destructive disabled:opacity-0 voucher-no-print"
                  >
                    <TrashIcon className="size-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Add Row Button */}
        <div className="mt-2 flex items-center gap-2 border-t border-paper-border pt-2 voucher-no-print">
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => handleAddRow("dr")}
            className="h-7 gap-1 text-caption text-info-foreground hover:text-info"
          >
            <PlusIcon className="size-3" />
            <span>＋ Add Debit (Dr) line</span>
          </Button>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => handleAddRow("cr")}
            className="h-7 gap-1 text-caption text-success-foreground hover:text-success"
          >
            <PlusIcon className="size-3" />
            <span>＋ Add Credit (Cr) line</span>
          </Button>
        </div>

        {/* Totals Summary Row */}
        <div className="grid grid-cols-12 gap-2 border-t border-paper-border/90 pt-2 tabular-nums text-xs font-semibold text-paper-foreground">
          <div className="col-span-7 text-right">Totals:</div>
          <div className="col-span-2 text-right text-info-foreground">
            {formatInr(totalDebit.toFixed(2))}
          </div>
          <div className="col-span-2 text-right text-success-foreground">
            {formatInr(totalCredit.toFixed(2))}
          </div>
          <div className="col-span-1" />
        </div>
      </div>

      {/* 4. Narration & Auditor Signatory */}
      <div className="flex flex-col gap-4 border-t border-paper-border pt-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1 w-full max-w-sm">
          <span className="text-caption font-semibold text-paper-muted">
            Narration / Being...
          </span>
          <Textarea
            value={narration}
            onChange={(e) => onNarrationChange(e.target.value)}
            placeholder="Being rectification of entry / depreciation entry..."
            rows={2}
            size="sm"
            className="w-full border-paper-border bg-paper text-paper-foreground [&_textarea]:resize-none"
          />
        </div>

        <div className="flex flex-col items-end gap-6 text-right">
          <span className="text-xs font-semibold text-paper-foreground">
            For{" "}
            {companyProfile.tradeName ||
              companyProfile.legalName ||
              "Coridawn Enterprise"}
          </span>
          <div className="h-6" />
          <span className="border-t border-paper-border pt-1 text-caption font-medium text-paper-muted">
            Auditor / Authorised Signatory
          </span>
        </div>
      </div>
    </div>
  );
}
