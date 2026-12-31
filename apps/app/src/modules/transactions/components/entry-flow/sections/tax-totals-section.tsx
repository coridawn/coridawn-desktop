"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { FlowAccount, FlowPreview } from "@coridawn/services/transactions";
import {
  lineAmount,
  type EntryFlow,
  type FlowLine,
} from "@coridawn/services/transactions/flows";
import { AmountInWords } from "@coridawn/ui/components/ui/amount-in-words";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Combobox,
  ComboboxButton,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearch,
} from "@coridawn/ui/components/ui/combobox";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { formatInr } from "../indian-states";
import type {
  CompanyInvoiceProfile,
  InvoiceStyleConfig,
  TaxRateOption,
} from "../types";
import type { LineExtraMeta } from "./items-section";

const TERMS_PRESETS = [
  {
    label: "Net 30 credit",
    text: "1. Payment is due within 30 days of invoice date.\n2. Please quote the invoice number on all NEFT/RTGS/UPI transfers.",
  },
  {
    label: "MSME 45-day clause",
    text: "We are a registered MSME unit. As per Section 15 of the MSMED Act, payment must be settled within 45 days.",
  },
  {
    label: "Standard goods clause",
    text: "Goods once sold will only be exchanged against manufacturing defects within 7 days of delivery.",
  },
  {
    label: "Due on receipt",
    text: "Payment is due immediately upon receipt of invoice.",
  },
];

export interface TaxTotalsSectionProps {
  flow: EntryFlow;
  items: FlowLine[];
  lineMeta: Record<string, LineExtraMeta>;
  taxRates: TaxRateOption[];
  preview: FlowPreview | null;
  previewPending: boolean;
  companyProfile?: CompanyInvoiceProfile;
  companyStateCode: string | null;
  placeOfSupplyStateCode: string;
  notes?: string;
  onNotesChange?: (notes: string) => void;
  terms?: string;
  onTermsChange?: (terms: string) => void;
  amountPaidNow: string;
  onAmountPaidNowChange?: (amt: string) => void;
  cashAccountId?: string;
  onCashAccountIdChange?: (id: string) => void;
  cashAccounts?: FlowAccount[];
  styleConfig: InvoiceStyleConfig;
  onFixMissingState?: () => void;
  onDraftAiNotes?: () => void;
}

interface HsnSummaryBucket {
  hsn: string;
  ratePercent: string;
  taxable: Decimal;
  cgst: Decimal;
  sgst: Decimal;
  igst: Decimal;
  cess: Decimal;
  totalTax: Decimal;
}

/**
 * TaxTotalsSection — FreshBooks-grade right-aligned totals stack + click-to-edit notes/terms.
 * Supports expandable GST breakdown, Record payment popover, and HSN tax breakup disclosure table.
 */
export function TaxTotalsSection({
  flow: _flow,
  items,
  lineMeta,
  taxRates,
  preview,
  previewPending: _previewPending,
  companyProfile,
  companyStateCode,
  placeOfSupplyStateCode,
  notes = "",
  onNotesChange,
  terms = "",
  onTermsChange,
  amountPaidNow,
  onAmountPaidNowChange,
  cashAccountId,
  onCashAccountIdChange,
  cashAccounts = [],
  styleConfig,
  onDraftAiNotes,
}: TaxTotalsSectionProps) {
  const [showDiscount, setShowDiscount] = React.useState(false);
  const [discountValue, setDiscountValue] = React.useState("0.00");
  const [taxBreakdownExpanded, setTaxBreakdownExpanded] = React.useState(false);
  const [showHsnDisclosure, setShowHsnDisclosure] = React.useState(false);
  const [recordPaymentOpen, setRecordPaymentOpen] = React.useState(false);

  // Subtotal & Line Discounts
  const grossAndDiscount = React.useMemo(() => {
    let gross = new Decimal(0);
    let discount = new Decimal(0);
    for (const l of items) {
      const q = new Decimal(l.quantity || "0");
      const r = new Decimal(l.rate || "0");
      const d = new Decimal(l.discount || "0");
      gross = gross.plus(q.times(r));
      discount = discount.plus(d);
    }
    return { gross, discount };
  }, [items]);

  const subtotal = grossAndDiscount.gross.minus(grossAndDiscount.discount);

  // Tax and Total derived from server preview
  const serverTotal = preview ? new Decimal(preview.total) : subtotal;
  const serverTax = preview
    ? new Decimal(preview.tax.cgst)
        .plus(preview.tax.sgst)
        .plus(preview.tax.igst)
        .plus(preview.tax.cess)
    : new Decimal(0);
  const paidDec = new Decimal(amountPaidNow || "0");
  const amountDue = serverTotal.minus(paidDec);

  const isInterState = Boolean(
    companyStateCode &&
    placeOfSupplyStateCode &&
    companyStateCode !== placeOfSupplyStateCode,
  );

  // HSN summary table buckets
  const hsnBuckets = React.useMemo((): HsnSummaryBucket[] => {
    const map = new Map<string, HsnSummaryBucket>();

    for (const l of items) {
      const meta = lineMeta[l.key];
      const hsn = meta?.hsnSac?.trim() || "OTHER";
      const rateOpt = taxRates.find((t) => t.id === l.taxRateId);
      const ratePct = rateOpt ? rateOpt.rate : "18";
      const bucketKey = `${hsn}-${ratePct}`;

      const amt = lineAmount(l);
      const rateDec = new Decimal(ratePct).dividedBy(100);

      let b = map.get(bucketKey);
      if (!b) {
        b = {
          hsn,
          ratePercent: ratePct,
          taxable: new Decimal(0),
          cgst: new Decimal(0),
          sgst: new Decimal(0),
          igst: new Decimal(0),
          cess: new Decimal(0),
          totalTax: new Decimal(0),
        };
        map.set(bucketKey, b);
      }

      b.taxable = b.taxable.plus(amt);
      const taxAmt = amt.times(rateDec);
      b.totalTax = b.totalTax.plus(taxAmt);

      if (isInterState) {
        b.igst = b.igst.plus(taxAmt);
      } else {
        const half = taxAmt.dividedBy(2);
        b.cgst = b.cgst.plus(half);
        b.sgst = b.sgst.plus(half);
      }
    }

    return Array.from(map.values());
  }, [items, lineMeta, taxRates, isInterState]);

  return (
    <div className="py-6 border-b border-border/60 text-xs">
      <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
        {/* Left column (7 cols): Click-to-edit Notes & Terms */}
        <div className="space-y-6 md:col-span-7">
          {/* Notes */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-caption font-semibold text-muted-foreground">
                Notes
              </span>
              {onDraftAiNotes && (
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={onDraftAiNotes}
                  className="h-5 gap-1 text-caption text-primary hover:text-primary/80 print:hidden"
                >
                  <SparklesIcon className="size-3" />
                  <span>Draft notes ✦</span>
                </Button>
              )}
            </div>
            <Textarea
              value={notes}
              onChange={(e) => onNotesChange?.(e.target.value)}
              placeholder="Thanks for your business! Add notes or payment instructions…"
              className="min-h-[70px] resize-none border-0 border-b border-transparent bg-transparent p-1 text-xs placeholder:text-muted-foreground/40 hover:border-border/80 focus-visible:border-focus focus-visible:bg-background/80 rounded-xs shadow-none"
            />
          </div>

          {/* Terms with Insert Terms ▾ dropdown */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-caption font-semibold text-muted-foreground">
                Terms & Conditions
              </span>

              {/* Insert terms dropdown */}
              <Select
                value=""
                onValueChange={(val: string | null) => {
                  if (!val) return;
                  const preset = TERMS_PRESETS.find((p) => p.label === val);
                  if (preset) {
                    const next = terms
                      ? `${terms}\n${preset.text}`
                      : preset.text;
                    onTermsChange?.(next);
                  }
                }}
              >
                <SelectTrigger className="h-5 border-none p-0 text-caption text-muted-foreground hover:text-foreground font-normal print:hidden">
                  <SelectValue placeholder="Insert terms ▾" />
                </SelectTrigger>
                <SelectContent>
                  {TERMS_PRESETS.map((p) => (
                    <SelectItem key={p.label} value={p.label}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Textarea
              value={terms}
              onChange={(e) => onTermsChange?.(e.target.value)}
              placeholder="Enter terms and conditions (e.g. Please pay within 30 days)..."
              className="min-h-[70px] resize-none border-0 border-b border-transparent bg-transparent p-1 text-xs placeholder:text-muted-foreground/40 hover:border-border/80 focus-visible:border-focus focus-visible:bg-background/80 rounded-xs shadow-none"
            />
          </div>
        </div>

        {/* Right column (5 cols): FreshBooks Right-Aligned Totals Stack */}
        <div className="space-y-2 md:col-span-5 md:pl-4">
          {/* Subtotal */}
          <div className="flex items-center justify-between py-1 text-muted-foreground">
            <span>Subtotal</span>
            <span className="tabular-nums text-foreground">
              {formatInr(subtotal.toString())}
            </span>
          </div>

          {/* Add discount disclosure */}
          {!showDiscount ? (
            <div className="flex justify-end print:hidden">
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => setShowDiscount(true)}
                className="h-auto p-0 text-caption text-muted-foreground hover:text-foreground"
              >
                ＋ Add a discount
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-between py-1 text-muted-foreground">
              <span className="flex items-center gap-1">
                <span>Discount</span>
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => setShowDiscount(false)}
                  className="h-4 px-1 text-caption text-muted-foreground hover:text-destructive print:hidden"
                >
                  ✕
                </Button>
              </span>
              <Input
                size="xs"
                type="text"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                placeholder="0.00"
                className="w-20 text-right tabular-nums"
              />
            </div>
          )}

          {/* GST Tax Row with Expandable Breakdown */}
          <div className="space-y-1">
            <div className="flex items-center justify-between py-1 text-muted-foreground">
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => setTaxBreakdownExpanded((prev) => !prev)}
                className="h-auto p-0 gap-1 font-normal text-muted-foreground hover:text-foreground"
              >
                {taxBreakdownExpanded ? (
                  <ChevronDownIcon className="size-3" />
                ) : (
                  <ChevronRightIcon className="size-3" />
                )}
                <span>GST Tax</span>
              </Button>
              <span className="tabular-nums text-foreground">
                {formatInr(serverTax.toString())}
              </span>
            </div>

            {/* Expanded CGST / SGST or IGST breakdown */}
            {taxBreakdownExpanded && (
              <div className="space-y-1 pl-4 text-caption text-muted-foreground border-l border-border/50">
                {isInterState ? (
                  <div className="flex justify-between">
                    <span>Output IGST</span>
                    <span className="tabular-nums">
                      {formatInr(serverTax.toString())}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span>Output CGST</span>
                      <span className="tabular-nums">
                        {formatInr(serverTax.dividedBy(2).toString())}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Output SGST</span>
                      <span className="tabular-nums">
                        {formatInr(serverTax.dividedBy(2).toString())}
                      </span>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="my-2 border-t border-border/60" />

          {/* Total */}
          <div className="flex items-center justify-between py-1 text-sm font-semibold text-foreground">
            <span>Total</span>
            <span className="tabular-nums">
              {formatInr(serverTotal.toString())}
            </span>
          </div>

          {/* Amount Paid with Record Payment Popover */}
          <div className="flex items-center justify-between py-1 text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <span>Amount Paid</span>
              {onAmountPaidNowChange && (
                <Popover
                  open={recordPaymentOpen}
                  onOpenChange={setRecordPaymentOpen}
                >
                  <PopoverTrigger
                    render={
                      <Button
                        type="button"
                        variant="tertiary"
                        size="sm"
                        className="h-auto p-0 text-caption font-normal text-muted-foreground hover:text-foreground print:hidden underline"
                      >
                        {paidDec.gt(0) ? "Edit" : "＋ Record payment"}
                      </Button>
                    }
                  />
                  <PopoverPopup
                    align="end"
                    className="w-64 p-3 shadow-md space-y-3 text-xs"
                  >
                    <div className="font-semibold text-foreground">
                      Record Payment
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="pay-amt">Amount (₹)</Label>
                      <Input
                        size="sm"
                        id="pay-amt"
                        type="text"
                        value={amountPaidNow}
                        onChange={(e) => onAmountPaidNowChange(e.target.value)}
                        placeholder="0.00"
                      />
                    </div>

                    {cashAccounts.length > 0 && onCashAccountIdChange && (
                      <div className="space-y-1">
                        <Label htmlFor="pay-acc">Deposit Account</Label>
                        <Combobox
                          items={cashAccounts}
                          value={
                            cashAccounts.find(
                              (account) => account.id === cashAccountId,
                            ) ?? null
                          }
                          onValueChange={(account) => {
                            if (account) onCashAccountIdChange(account.id);
                          }}
                          itemToStringValue={(account) => account.id}
                          itemToStringLabel={(account) => account.name}
                        >
                          <ComboboxButton
                            id="pay-acc"
                            size="sm"
                            variant="outline"
                            aria-label="Deposit account"
                            className="w-full"
                          >
                            {cashAccounts.find(
                              (account) => account.id === cashAccountId,
                            )?.name ?? "Select account"}
                          </ComboboxButton>
                          <ComboboxPopup className="w-72">
                            <ComboboxSearch
                              aria-label="Search deposit accounts"
                              placeholder="Search accounts…"
                            />
                            <ComboboxEmpty>
                              No matching accounts found.
                            </ComboboxEmpty>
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
                    )}

                    <div className="flex justify-end pt-1">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setRecordPaymentOpen(false)}
                      >
                        Apply
                      </Button>
                    </div>
                  </PopoverPopup>
                </Popover>
              )}
            </div>
            <span className="tabular-nums text-foreground">
              {formatInr(amountPaidNow || "0.00")}
            </span>
          </div>

          <div className="my-2 border-t-2 border-border/80" />

          {/* Amount Due (Large right-aligned callout) */}
          <div className="flex items-baseline justify-between py-1">
            <span className="text-sm font-semibold text-foreground">
              Amount Due
            </span>
            <span className="text-xl font-bold tracking-tight text-foreground tabular-nums">
              {formatInr(amountDue.toString())}
            </span>
          </div>

          {/* Amount in words below in small muted text */}
          <div className="text-right text-caption text-muted-foreground pt-1">
            <AmountInWords
              value={amountDue.isNegative() ? "0.00" : amountDue.toString()}
            />
          </div>
        </div>
      </div>

      {/* "View tax breakup" Disclosure */}
      <div className="mt-6 pt-4 border-t border-border/40">
        <div className="flex items-center justify-between print:hidden">
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => setShowHsnDisclosure((prev) => !prev)}
            className="h-7 gap-1 text-caption text-muted-foreground hover:text-foreground"
          >
            {showHsnDisclosure ? (
              <ChevronDownIcon className="size-3" />
            ) : (
              <ChevronRightIcon className="size-3" />
            )}
            <span>View tax breakup (HSN / SAC summary)</span>
          </Button>
        </div>

        {/* HSN Table — wraps/scrolls with visible scroll hint, always visible in print */}
        <div
          className={
            showHsnDisclosure ? "mt-3 block" : "hidden print:block print:mt-4"
          }
        >
          <div className="overflow-x-auto rounded-lg border border-border/60">
            <Table className="w-full text-caption">
              <TableHeader>
                <TableRow className="bg-muted/20">
                  <TableHead className="w-10 font-medium text-muted-foreground/75 tabular-nums">
                    #
                  </TableHead>
                  <TableHead className="font-medium text-foreground">
                    HSN/SAC
                  </TableHead>
                  <TableHead className="text-right font-medium text-foreground">
                    Taxable Value
                  </TableHead>
                  <TableHead className="text-right font-medium text-foreground">
                    Rate
                  </TableHead>
                  {isInterState ? (
                    <TableHead className="text-right font-medium text-foreground">
                      IGST
                    </TableHead>
                  ) : (
                    <>
                      <TableHead className="text-right font-medium text-foreground">
                        CGST
                      </TableHead>
                      <TableHead className="text-right font-medium text-foreground">
                        SGST
                      </TableHead>
                    </>
                  )}
                  <TableHead className="text-right font-medium text-foreground">
                    Total Tax
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {hsnBuckets.map((b, rowIdx) => (
                  <TableRow key={`${b.hsn}-${b.ratePercent}`}>
                    <TableCell className="w-10 text-muted-foreground/80 tabular-nums">
                      {rowIdx + 1}
                    </TableCell>
                    <TableCell className="tabular-nums">{b.hsn}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatInr(b.taxable.toString())}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {b.ratePercent}%
                    </TableCell>
                    {isInterState ? (
                      <TableCell className="text-right tabular-nums">
                        {formatInr(b.igst.toString())}
                      </TableCell>
                    ) : (
                      <>
                        <TableCell className="text-right tabular-nums">
                          {formatInr(b.cgst.toString())}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatInr(b.sgst.toString())}
                        </TableCell>
                      </>
                    )}
                    <TableCell className="text-right tabular-nums font-medium tabular-nums">
                      {formatInr(b.totalTax.toString())}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </div>

      {/* Document Footer: Signature Block & Bank / UPI Details */}
      <div className="mt-8 pt-6 border-t border-border/60 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        {/* Bank & UPI block */}
        <div className="flex flex-col gap-1 text-caption text-muted-foreground">
          {styleConfig.showBankDetails && companyProfile?.bankAccountNumber && (
            <div className="space-y-0.5">
              <span className="font-semibold text-foreground text-caption">
                Bank Details
              </span>
              {companyProfile.bankName && (
                <p>Bank: {companyProfile.bankName}</p>
              )}
              <p className="tabular-nums">
                A/C: {companyProfile.bankAccountNumber}
              </p>
              {companyProfile.bankIfsc && (
                <p className="tabular-nums">IFSC: {companyProfile.bankIfsc}</p>
              )}
            </div>
          )}
          {styleConfig.showUpiQr && companyProfile?.upiId && (
            <p className="tabular-nums text-foreground mt-1">
              UPI ID: {companyProfile.upiId}
            </p>
          )}
        </div>

        {/* Signature block */}
        {styleConfig.showSignatureBlock && (
          <div className="flex flex-col items-start sm:items-end gap-12 text-right">
            <span className="text-xs text-muted-foreground">
              For {companyProfile?.legalName || "Your Company"}
            </span>
            <div className="border-t border-border/80 pt-1 text-caption text-muted-foreground">
              Authorised Signatory
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
