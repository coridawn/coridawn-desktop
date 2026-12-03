"use client";

import * as React from "react";
import type { FlowAccount } from "@indisoftpro/services/transactions";
import {
  Combobox,
  ComboboxButton,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearch,
} from "@indisoftpro/ui/components/ui/combobox";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  ArrowRightIcon,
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

      {/* 2. From Account ──► To Account Transfer Flow Cards */}
      <div className="grid items-center gap-4 sm:grid-cols-[1fr_auto_1fr] rounded-xl border border-paper-border/90 bg-paper-accent/50 p-4">
        {/* Source Account (Transfer From) */}
        <div className="flex flex-col gap-2 rounded-lg bg-paper p-3.5 shadow-2xs">
          <span className="text-caption font-semibold uppercase tracking-wider text-destructive">
            Transfer From (Source)
          </span>
          <Combobox
            items={cashAccounts.filter((account) => account.id !== toAccountId)}
            value={fromAccount ?? null}
            onValueChange={(account) => {
              if (account) onFromAccountIdChange(account.id);
            }}
            itemToStringValue={(account) => account.id}
            itemToStringLabel={(account) => account.name}
          >
            <ComboboxButton
              size="sm"
              variant="outline"
              aria-label="Transfer from account"
              className="w-full border-paper-border"
            >
              <div
                data-print-empty={!fromAccount ? "true" : undefined}
                className="flex items-center gap-2 truncate"
              >
                <LandmarkIcon className="size-3.5 text-paper-muted print:hidden" />
                <span className="truncate font-medium text-paper-foreground">
                  {fromAccount ? fromAccount.name : "Select source account..."}
                </span>
              </div>
            </ComboboxButton>
            <ComboboxPopup className="w-64">
              <ComboboxSearch
                aria-label="Search source accounts"
                placeholder="Search accounts…"
              />
              <ComboboxEmpty>No eligible accounts found.</ComboboxEmpty>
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
          {fromAccount && (
            <span className="text-caption text-paper-muted">
              Current Balance:{" "}
              <strong className="tabular-nums text-paper-foreground">
                {formatInr(fromAccount.balance)}
              </strong>
            </span>
          )}
        </div>

        {/* Transfer Indicator Arrow */}
        <div className="flex justify-center text-paper-muted">
          <div className="flex size-8 items-center justify-center rounded-full bg-paper shadow-2xs">
            <ArrowRightIcon className="size-4 text-info-foreground" />
          </div>
        </div>

        {/* Destination Account (Transfer To) */}
        <div className="flex flex-col gap-2 rounded-lg bg-paper p-3.5 shadow-2xs">
          <span className="text-caption font-semibold uppercase tracking-wider text-success-foreground">
            Transfer To (Destination)
          </span>
          <Combobox
            items={cashAccounts.filter(
              (account) => account.id !== fromAccountId,
            )}
            value={toAccount ?? null}
            onValueChange={(account) => {
              if (account) onToAccountIdChange(account.id);
            }}
            itemToStringValue={(account) => account.id}
            itemToStringLabel={(account) => account.name}
          >
            <ComboboxButton
              size="sm"
              variant="outline"
              aria-label="Transfer to account"
              className="w-full border-paper-border"
            >
              <div
                data-print-empty={!toAccount ? "true" : undefined}
                className="flex items-center gap-2 truncate"
              >
                <LandmarkIcon className="size-3.5 text-paper-muted print:hidden" />
                <span className="truncate font-medium text-paper-foreground">
                  {toAccount ? toAccount.name : "Select destination account..."}
                </span>
              </div>
            </ComboboxButton>
            <ComboboxPopup className="w-64">
              <ComboboxSearch
                aria-label="Search destination accounts"
                placeholder="Search accounts…"
              />
              <ComboboxEmpty>No eligible accounts found.</ComboboxEmpty>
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
          {toAccount && (
            <span className="text-caption text-paper-muted">
              Current Balance:{" "}
              <strong className="tabular-nums text-paper-foreground">
                {formatInr(toAccount.balance)}
              </strong>
            </span>
          )}
        </div>
      </div>

      {/* 3. Massive Amount & Reference Card */}
      <div className="flex flex-col gap-4 rounded-lg bg-paper p-4 sm:flex-row sm:items-center sm:justify-between shadow-xs">
        <div className="flex flex-col gap-1">
          <span className="text-caption font-semibold uppercase tracking-wider text-paper-muted">
            Transfer Amount
          </span>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-light text-paper-muted">₹</span>
            <Input
              type="text"
              value={amount}
              onChange={(e) => onAmountChange(e.target.value)}
              placeholder="0.00"
              size="lg"
              className="w-44 tabular-nums font-semibold tracking-tight text-paper-foreground [&_input]:text-2xl"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex flex-col gap-1">
            <span className="text-caption font-medium text-paper-muted">
              Transfer Date
            </span>
            <Input
              type="text"
              value={formatDisplayDate(date)}
              readOnly
              size="sm"
              className="w-28 border-paper-border bg-paper-accent tabular-nums text-paper-foreground"
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-caption font-medium text-paper-muted">
              Cheque / UTR / Slip #
            </span>
            <Input
              type="text"
              value={reference}
              onChange={(e) => onReferenceChange(e.target.value)}
              placeholder="e.g. CHQ-001294"
              size="sm"
              className="w-36 tabular-nums text-paper-foreground"
            />
          </div>
        </div>
      </div>

      {/* 4. Narration & Signatory */}
      <div className="flex flex-col gap-4 border-t border-paper-border pt-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1 w-full max-w-sm">
          <span className="text-caption font-semibold text-paper-muted">
            Narration / Transfer Purpose
          </span>
          <Textarea
            value={narration}
            onChange={(e) => onNarrationChange(e.target.value)}
            placeholder="e.g. Cash deposited into current account..."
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
            Authorised Signatory / Cashier
          </span>
        </div>
      </div>
    </div>
  );
}
