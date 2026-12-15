"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { roundTo } from "@coridawn/contracts/money";
import type { SettlementAnalysisRatios } from "@coridawn/services/cpc";
import type { FlowAccount, OpenBill } from "@coridawn/services/transactions";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Combobox,
  ComboboxButton,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearch,
} from "@coridawn/ui/components/ui/combobox";
import { Input } from "@coridawn/ui/components/ui/input";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  BuildingIcon,
  LandmarkIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { formatInr } from "../../../indian-states";
import type { CompanyInvoiceProfile } from "../../../types";
import type { VoucherBlueprint, PrintCopyLabel } from "../../blueprints/types";
import { PageHeader } from "../PageHeader";
import { allocateOldestFirst } from "../../../sections/payment-section";
import { safeDecimal } from "../LineTable/line-dimensions";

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
  cpcEnabled?: boolean;
  settlementRatios?: SettlementAnalysisRatios | null;
  billRatiosByVoucherId?: Record<string, SettlementAnalysisRatios>;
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
  cpcEnabled = false,
  settlementRatios = null,
  billRatiosByVoucherId = {},
  className,
}: ReceiptPaperProps) {
  const isReceipt = blueprint.flowId === "money-in";
  const selectedParty = parties.find((p) => p.id === selectedPartyId);
  const selectedCashAccount = cashAccounts.find(
    (c) => c.id === selectedCashAccountId,
  );

  // Auto FIFO allocation helper (Decimal.js)
  const handleAutoAllocate = () => {
    if (!amount || safeDecimal(amount).lte(0) || openBills.length === 0) return;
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
    (acc, val) => acc.plus(safeDecimal(val)),
    new Decimal(0),
  );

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

      {/* 2. Primary Transaction Strip: Party & Bank Account Selection */}
      <div className="grid gap-4 sm:grid-cols-2 rounded-lg border border-paper-border/90 bg-paper-accent/50 p-3.5">
        {/* Left: Party */}
        <div className="flex flex-col gap-1.5">
          <span className="text-caption font-semibold uppercase tracking-wider text-paper-muted">
            {blueprint.partyLabel}
          </span>
          <Combobox
            items={parties}
            value={selectedParty ?? null}
            onValueChange={(party) => {
              if (party) onSelectPartyId(party.id);
            }}
            itemToStringValue={(party) => party.id}
            itemToStringLabel={(party) =>
              `${party.name} ${party.gstin ?? ""}`.trim()
            }
          >
            <ComboboxButton
              size="sm"
              variant="outline"
              aria-label={blueprint.partyLabel || "Party"}
              className={cn(
                "w-full",
                selectedParty
                  ? "border-paper-border bg-paper hover:bg-paper-accent"
                  : "border-info bg-info/10 text-info-foreground",
              )}
            >
              <div
                data-print-empty={!selectedParty ? "true" : undefined}
                className="flex items-center gap-2 truncate"
              >
                <BuildingIcon className="size-3.5 text-paper-muted print:hidden" />
                <span className="truncate font-medium">
                  {selectedParty
                    ? selectedParty.name
                    : `Select ${blueprint.partyLabel.toLowerCase()}...`}
                </span>
              </div>
            </ComboboxButton>
            <ComboboxPopup className="w-72">
              <ComboboxSearch
                aria-label={`Search ${blueprint.partyLabel.toLowerCase()}`}
                placeholder={`Search ${blueprint.partyLabel.toLowerCase()}…`}
              />
              <ComboboxEmpty>No matching parties found.</ComboboxEmpty>
              <ComboboxList>
                {(party) => (
                  <ComboboxItem
                    key={party.id}
                    value={party}
                    description={[
                      party.gstin,
                      `Balance: ${formatInr(party.balance)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  >
                    {party.name}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxPopup>
          </Combobox>
          {selectedParty && (
            <span className="text-caption text-paper-muted">
              Current Outstanding Balance:{" "}
              <strong className="tabular-nums text-paper-foreground">
                {formatInr(selectedParty.balance)}
              </strong>
            </span>
          )}
        </div>

        {/* Right: Deposit To / Paid From Bank Account */}
        <div className="flex flex-col gap-1.5">
          <span className="text-caption font-semibold uppercase tracking-wider text-paper-muted">
            {isReceipt ? "Deposit To (Bank / Cash)" : "Paid From (Bank / Cash)"}
          </span>
          <Combobox
            items={cashAccounts}
            value={selectedCashAccount ?? null}
            onValueChange={(account) => {
              if (account) onSelectCashAccountId(account.id);
            }}
            itemToStringValue={(account) => account.id}
            itemToStringLabel={(account) => account.name}
          >
            <ComboboxButton
              size="sm"
              variant="outline"
              aria-label={isReceipt ? "Deposit to account" : "Pay from account"}
              className="w-full border-paper-border bg-paper"
            >
              <div className="flex items-center gap-2 truncate">
                <LandmarkIcon className="size-3.5 text-paper-muted" />
                <span className="truncate font-medium">
                  {selectedCashAccount
                    ? selectedCashAccount.name
                    : "Select account..."}
                </span>
              </div>
            </ComboboxButton>
            <ComboboxPopup className="w-72">
              <ComboboxSearch
                aria-label="Search accounts"
                placeholder="Search accounts…"
              />
              <ComboboxEmpty>No matching accounts found.</ComboboxEmpty>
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
          {selectedCashAccount && (
            <span className="text-caption text-paper-muted">
              Account Balance:{" "}
              <strong className="tabular-nums text-paper-foreground">
                {formatInr(selectedCashAccount.balance)}
              </strong>
            </span>
          )}
        </div>
      </div>

      {/* 3. Massive Amount & Reference Card */}
      <div className="flex flex-col gap-4 rounded-lg bg-paper p-4 sm:flex-row sm:items-center sm:justify-between shadow-xs">
        <div className="flex flex-col gap-1">
          <span className="text-caption font-semibold uppercase tracking-wider text-paper-muted">
            {isReceipt ? "Amount Received" : "Amount Paid"}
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
              Payment Date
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
              Ref / Cheque / UTR #
            </span>
            <Input
              type="text"
              value={reference}
              onChange={(e) => onReferenceChange(e.target.value)}
              placeholder="e.g. UTR-9823412"
              size="sm"
              className="w-36 tabular-nums text-paper-foreground"
            />
          </div>
        </div>
      </div>

      {/* 4. Open Bills Settlement Section */}
      {openBills.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg bg-paper p-3.5 shadow-xs">
          <div className="flex items-center justify-between border-b border-paper-border pb-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-paper-foreground">
                Pending Bills Settlement
              </span>
              <span className="rounded-full bg-paper-accent px-2 py-0.5 text-caption font-medium text-paper-muted">
                {openBills.length} open{" "}
                {openBills.length === 1 ? "bill" : "bills"}
              </span>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleAutoAllocate}
              className="h-7 gap-1 text-caption text-info-foreground hover:text-info"
            >
              <SparklesIcon className="size-3" />
              <span>Auto-allocate (Oldest First)</span>
            </Button>
          </div>

          <Table className="text-left text-caption tabular-nums">
            <TableHeader>
              <TableRow className="border-b border-paper-border text-paper-muted">
                <TableHead className="h-auto p-0 pb-1.5 font-medium normal-case tracking-normal text-paper-muted">
                  Bill #
                </TableHead>
                <TableHead className="h-auto p-0 pb-1.5 font-medium normal-case tracking-normal text-paper-muted">
                  Date
                </TableHead>
                <TableHead className="h-auto p-0 pb-1.5 text-right font-medium normal-case tracking-normal text-paper-muted">
                  Outstanding
                </TableHead>
                <TableHead className="h-auto p-0 pb-1.5 text-right font-medium normal-case tracking-normal text-paper-muted">
                  Settlement (₹)
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-paper-border">
              {openBills.map((bill) => {
                const allocVal = allocated[bill.billName] || "0.00";
                const isSettling = safeDecimal(allocVal).gt(0);
                const billRatios = bill.voucherId
                  ? billRatiosByVoucherId[bill.voucherId]
                  : undefined;
                const pcChips = billRatios?.profitCentreRatios ?? [];
                const ccChips = billRatios?.costCentreRatios ?? [];

                return (
                  <TableRow
                    key={bill.billName}
                    className="hover:bg-paper-accent/50"
                  >
                    <TableCell className="p-0 py-2 font-medium text-paper-foreground">
                      <div className="flex flex-col gap-1">
                        <span>{bill.billName}</span>
                        {cpcEnabled &&
                          (pcChips.length > 0 || ccChips.length > 0) && (
                            <div
                              className={cn(
                                "flex flex-wrap items-center gap-1 voucher-no-print",
                                !isSettling && "opacity-70",
                              )}
                            >
                              {pcChips.length > 0 && (
                                <Badge variant="outline">
                                  PC:{" "}
                                  {pcChips
                                    .slice(0, 2)
                                    .map(
                                      (r) =>
                                        `${r.profitCentreName} ${roundTo(safeDecimal(r.sharePercent), 0).toString()}%`,
                                    )
                                    .join(" · ")}
                                  {pcChips.length > 2
                                    ? ` +${pcChips.length - 2}`
                                    : ""}
                                </Badge>
                              )}
                              {ccChips.length > 0 && (
                                <Badge variant="outline">
                                  CC:{" "}
                                  {ccChips
                                    .slice(0, 2)
                                    .map(
                                      (r) =>
                                        `${r.costCentreName} ${roundTo(safeDecimal(r.sharePercent), 0).toString()}%`,
                                    )
                                    .join(" · ")}
                                  {ccChips.length > 2
                                    ? ` +${ccChips.length - 2}`
                                    : ""}
                                </Badge>
                              )}
                            </div>
                          )}
                      </div>
                    </TableCell>
                    <TableCell className="p-0 py-2 text-paper-muted">
                      {formatDisplayDate(bill.voucherDate)}
                    </TableCell>
                    <TableCell className="p-0 py-2 text-right text-paper-foreground">
                      {formatInr(bill.outstanding)}
                    </TableCell>
                    <TableCell className="p-0 py-2 text-right">
                      <Input
                        type="text"
                        value={allocVal}
                        onChange={(e) =>
                          onAllocatedChange({
                            ...allocated,
                            [bill.billName]: e.target.value,
                          })
                        }
                        size="xs"
                        className="w-24 text-right tabular-nums text-paper-foreground"
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter className="border-t border-paper-border bg-transparent">
              <TableRow className="text-xs font-semibold text-paper-foreground">
                <TableCell colSpan={3} className="p-0 pt-2 text-right">
                  Total Allocated:
                </TableCell>
                <TableCell className="p-0 pt-2 text-right tabular-nums text-info-foreground">
                  {formatInr(totalAllocated.toFixed(2))}
                </TableCell>
              </TableRow>
            </TableFooter>
          </Table>

          {cpcEnabled &&
            settlementRatios &&
            (settlementRatios.profitCentreRatios.length > 0 ||
              settlementRatios.costCentreRatios.length > 0) && (
              <div
                data-testid="settlement-passive-ratios"
                className="flex flex-wrap items-center gap-1.5 border-t border-paper-border/70 pt-2 text-caption text-paper-muted voucher-no-print"
              >
                <span className="font-medium text-paper-foreground">
                  {settlementRatios.provenanceLabel ??
                    "Passive analysis split preview"}
                  :
                </span>
                {settlementRatios.profitCentreRatios.map((r) => (
                  <Badge key={r.profitCentreId} variant="secondary">
                    PC: {r.profitCentreName}{" "}
                    {roundTo(safeDecimal(r.sharePercent), 0).toString()}%
                  </Badge>
                ))}
                {settlementRatios.costCentreRatios.map((r) => (
                  <Badge key={r.costCentreId} variant="outline">
                    CC: {r.costCentreName}{" "}
                    {roundTo(safeDecimal(r.sharePercent), 0).toString()}%
                  </Badge>
                ))}
              </div>
            )}
        </div>
      )}

      {/* 5. Notes & Authorized Signatory */}
      <div className="flex flex-col gap-4 border-t border-paper-border pt-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1 w-full max-w-sm">
          <span className="text-caption font-semibold text-paper-muted">
            Narration / Notes
          </span>
          <Textarea
            value={narration}
            onChange={(e) => onNarrationChange(e.target.value)}
            placeholder="Enter payment notes or narration..."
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
