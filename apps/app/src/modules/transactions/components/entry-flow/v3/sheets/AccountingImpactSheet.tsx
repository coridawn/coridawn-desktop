"use client";

import * as React from "react";
import Decimal from "decimal.js";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@coridawn/ui/components/ui/sheet";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  ScaleIcon,
  CheckIcon,
  AlertTriangleIcon,
  FileTextIcon,
  TrendingUpIcon,
  TrendingDownIcon,
  HelpCircleIcon,
  InfoIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { formatInr } from "../../indian-states";
import type { EntryFlow } from "@coridawn/services/transactions/flows";
import type { CpcEntryContext } from "@/components/patterns/allocation-editor-popover";
import type {
  FlowAccount,
  FlowPreview,
} from "@coridawn/services/transactions";

export interface AccountingImpactSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  flow: EntryFlow;
  preview: FlowPreview | null;
  accounts: FlowAccount[];
  selectedPartyName?: string | null;
  voucherNumber?: string;
  date?: string;
  narration?: string | null;
  cpcContext?: CpcEntryContext | null;
}

type ImpactTab = "story" | "journal" | "reports";

interface AccountingStandardRationale {
  standard: string;
  citation: string;
  principle: string;
}

const RATIONALE_MAP: Record<string, AccountingStandardRationale> = {
  debtor: {
    standard: "AS 1 / Ind AS 115",
    citation:
      "Revenue from Contracts with Customers & Accrual Basis (Sec 128 Companies Act 2013)",
    principle:
      "Under accrual accounting, a trade receivable is recognized when goods/services are delivered and the unconditional right to receive consideration is established, irrespective of payment timing.",
  },
  creditor: {
    standard: "AS 1 (Disclosure of Accounting Policies)",
    citation: "Matching Principle & Prudence Concept",
    principle:
      "A trade payable represents a present legal obligation arising from past events (procurement of goods/services), settlement of which will result in an outflow of economic benefits.",
  },
  revenue: {
    standard: "AS 9 / Ind AS 115",
    citation: "Revenue Recognition at Transaction Price",
    principle:
      "Revenue is measured at the fair value of consideration received or receivable, net of trade discounts and GST taxes collected on behalf of the government.",
  },
  expense: {
    standard: "AS 1 (Accrual)",
    citation: "Matching Principle",
    principle:
      "Expenses incurred in earning revenue during the accounting period are matched and charged to the Profit & Loss statement.",
  },
  gst_output: {
    standard: "CGST Act 2017 Sec 9 & Sec 49",
    citation: "Statutory Indirect Tax Trust Liability",
    principle:
      "GST collected from customers is a statutory liability collected on behalf of the Government. It does not form part of business revenue and must be discharged via GSTR-3B.",
  },
  gst_input: {
    standard: "CGST Act 2017 Sec 16 & Rule 36",
    citation: "Input Tax Credit (ITC) as a Current Asset",
    principle:
      "GST paid on business purchases forms an eligible tax credit (ITC) that offsets output GST liability, classified as a Current Asset in the Balance Sheet until utilized.",
  },
  cash: {
    standard: "AS 3 / Ind AS 7",
    citation: "Statement of Cash Flows (Operating Activity)",
    principle:
      "Cash and bank account balances directly reflect liquid funds available for business operations, recognized immediately upon receipt or disbursement.",
  },
};

export function AccountingImpactSheet({
  open,
  onOpenChange,
  flow,
  preview,
  accounts,
  selectedPartyName,
  voucherNumber = "DRAFT",
  date = "Today",
  narration,
  cpcContext,
}: AccountingImpactSheetProps) {
  const [activeTab, setActiveTab] = React.useState<ImpactTab>("story");

  // Account metadata map by ID and by Name
  const accountMeta = React.useMemo(() => {
    const byId = new Map<string, FlowAccount>();
    const byName = new Map<string, FlowAccount>();
    for (const acc of accounts) {
      byId.set(acc.id, acc);
      byName.set(acc.name.toLowerCase(), acc);
    }
    return { byId, byName };
  }, [accounts]);

  // Double entry calculation
  const { totalDr, totalCr, diff, hasLines, isBalanced, linesWithMeta } =
    React.useMemo(() => {
      let drSum = new Decimal(0);
      let crSum = new Decimal(0);
      const lines = preview?.lines ?? [];

      const decorated = lines.map((line, idx) => {
        const dr = new Decimal(line.debit || "0");
        const cr = new Decimal(line.credit || "0");
        drSum = drSum.plus(dr);
        crSum = crSum.plus(cr);

        const acc =
          accountMeta.byId.get(line.accountId) ??
          accountMeta.byName.get(line.ledgerName?.toLowerCase() ?? "");

        const isDebit = dr.greaterThan(0);
        const isParty =
          acc?.isParty ??
          (line.billAllocations && line.billAllocations.length > 0);
        const nature =
          acc?.nature ??
          (isParty ? (isDebit ? "asset" : "liability") : "nominal");

        const rawPcId =
          (line as { profitCentreId?: string | null }).profitCentreId ?? null;
        const rawAllocs =
          (
            line as {
              costCentreAllocations?: Array<{
                costCentreId: string;
                costCentreName?: string | null;
                amount?: string | null;
                amountPaise?: number | null;
                sharePercent?: string | null;
                percent?: string | number | null;
              }>;
            }
          ).costCentreAllocations ?? [];

        const pcName = rawPcId
          ? (cpcContext?.profitCentres.find((p) => p.id === rawPcId)?.name ??
            null)
          : null;
        const ccAllocItems = rawAllocs.map((a) => ({
          costCentreId: a.costCentreId,
          costCentreName:
            a.costCentreName ||
            cpcContext?.costCentres.find((c) => c.id === a.costCentreId)
              ?.name ||
            "Cost Centre",
          amount:
            a.amount ??
            (a.amountPaise !== null && a.amountPaise !== undefined
              ? new Decimal(a.amountPaise).div(100).toFixed(2)
              : null),
          sharePercent:
            a.sharePercent ??
            (a.percent !== undefined && a.percent !== null
              ? String(a.percent)
              : null),
        }));
        const isPnLAccount =
          !isParty &&
          (nature === "income" || nature === "expense") &&
          !/cgst|sgst|igst|cess|tds|tcs|round\s*off/i.test(
            line.ledgerName || acc?.name || "",
          );

        return {
          id: line.accountId || `line-${idx}`,
          name:
            line.ledgerName ||
            acc?.name ||
            (isParty ? selectedPartyName || "Party Account" : "Ledger Account"),
          code: acc?.reservedKey ?? null,
          nature,
          isDebit,
          amount: isDebit ? dr.toFixed(2) : cr.toFixed(2),
          dr: dr.toFixed(2),
          cr: cr.toFixed(2),
          narration: line.narration,
          profitCentreName: pcName,
          ccAllocItems,
          isPnLAccount,
        };
      });

      const diffVal = drSum.minus(crSum).abs();
      const hasLines = drSum.greaterThan(0) || crSum.greaterThan(0);
      const balanced = hasLines && diffVal.isZero();

      return {
        totalDr: drSum.toFixed(2),
        totalCr: crSum.toFixed(2),
        diff: diffVal.toFixed(2),
        hasLines,
        isBalanced: balanced,
        linesWithMeta: decorated,
      };
    }, [preview, accountMeta, selectedPartyName, cpcContext]);

  // Financial impact metrics
  const taxableValue = preview?.tax?.taxableValue ?? preview?.total ?? "0.00";
  const taxSum = preview?.tax
    ? new Decimal(preview.tax.cgst || "0")
        .plus(new Decimal(preview.tax.sgst || "0"))
        .plus(new Decimal(preview.tax.igst || "0"))
        .plus(new Decimal(preview.tax.cess || "0"))
        .toFixed(2)
    : "0.00";

  const totalValue = preview?.total ?? totalDr;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-[720px] p-0 flex flex-col bg-card text-foreground"
      >
        {/* Header */}
        <SheetHeader className="px-6 py-4 border-b border-border bg-muted/20 shrink-0">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-info/10 text-info-foreground">
                <ScaleIcon className="size-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <SheetTitle className="text-base font-semibold truncate">
                    Accounting &amp; Ledger Impact
                  </SheetTitle>
                  <Badge
                    variant="outline"
                    className="text-caption capitalize font-medium"
                  >
                    {flow.noun}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground truncate">
                  Voucher {voucherNumber} · {date}
                </p>
              </div>
            </div>

            <div className="shrink-0">
              {!hasLines ? (
                <Badge
                  variant="secondary"
                  className="gap-1 text-xs px-2.5 py-1"
                >
                  <span>Awaiting entries</span>
                </Badge>
              ) : isBalanced ? (
                <Badge
                  variant="success-light"
                  className="gap-1 text-xs px-2.5 py-1"
                >
                  <CheckIcon className="size-3.5" />
                  <span>Dr = Cr Balanced</span>
                </Badge>
              ) : (
                <Badge
                  variant="destructive"
                  className="gap-1 text-xs px-2.5 py-1"
                >
                  <AlertTriangleIcon className="size-3.5" />
                  <span>Unbalanced (Diff {formatInr(diff)})</span>
                </Badge>
              )}
            </div>
          </div>

          {/* Segmented Tab Navigation */}
          <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1 mt-4">
            <Button
              type="button"
              variant={activeTab === "story" ? "secondary" : "tertiary"}
              size="sm"
              onClick={() => setActiveTab("story")}
              className="flex-1 text-xs font-medium h-7"
            >
              <InfoIcon className="size-3.5 mr-1.5" />
              Story (Narrative)
            </Button>
            <Button
              type="button"
              variant={activeTab === "journal" ? "secondary" : "tertiary"}
              size="sm"
              onClick={() => setActiveTab("journal")}
              className="flex-1 text-xs font-medium h-7"
            >
              <FileTextIcon className="size-3.5 mr-1.5" />
              Journal (Dr = Cr)
            </Button>
            <Button
              type="button"
              variant={activeTab === "reports" ? "secondary" : "tertiary"}
              size="sm"
              onClick={() => setActiveTab("reports")}
              className="flex-1 text-xs font-medium h-7"
            >
              <TrendingUpIcon className="size-3.5 mr-1.5" />
              Reports Impact
            </Button>
          </div>
        </SheetHeader>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === "story" && (
            <div className="space-y-6">
              {/* Executive Summary Metrics */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-border bg-muted/15 p-3.5 flex flex-col gap-1">
                  <span className="text-caption text-muted-foreground font-medium">
                    Total Value
                  </span>
                  <span className="text-base font-semibold tabular-nums text-foreground">
                    {formatInr(totalValue)}
                  </span>
                  <span className="text-caption text-muted-foreground">
                    Voucher gross amount
                  </span>
                </div>

                <div className="rounded-xl border border-border bg-muted/15 p-3.5 flex flex-col gap-1">
                  <span className="text-caption text-muted-foreground font-medium">
                    Cash Flow Effect
                  </span>
                  <span className="text-base font-semibold tabular-nums text-foreground">
                    {flow.cash === "in"
                      ? `+${formatInr(totalValue)}`
                      : flow.cash === "out"
                        ? `-${formatInr(totalValue)}`
                        : "₹0.00"}
                  </span>
                  <span className="text-caption text-muted-foreground">
                    {flow.cash === "none"
                      ? "Accrual / credit (non-cash)"
                      : "Immediate liquid funds"}
                  </span>
                </div>

                <div className="rounded-xl border border-border bg-muted/15 p-3.5 flex flex-col gap-1">
                  <span className="text-caption text-muted-foreground font-medium">
                    Working Capital
                  </span>
                  <span className="text-base font-semibold tabular-nums text-success-foreground">
                    +{formatInr(taxableValue)}
                  </span>
                  <span className="text-caption text-muted-foreground">
                    Net operating contribution
                  </span>
                </div>
              </div>

              {/* Plain-English Business Impact Cards */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                  Plain-English Ledger Movement
                </h4>

                {/* 1. Party / Debtor or Creditor Card */}
                {flow.party !== "none" && (
                  <div className="rounded-xl bg-card p-4 space-y-3 shadow-2xs">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-info/10 text-info-foreground">
                          <TrendingUpIcon className="size-4" />
                        </div>
                        <div className="min-w-0">
                          <h5 className="text-xs font-semibold text-foreground truncate">
                            {selectedPartyName ||
                              (flow.party === "customer"
                                ? "Customer Account"
                                : "Supplier Account")}
                          </h5>
                          <span className="text-caption text-muted-foreground">
                            {flow.party === "customer"
                              ? "Current Assets · Sundry Debtors"
                              : "Current Liabilities · Sundry Creditors"}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Badge variant="info-light" className="text-xs">
                          {flow.party === "customer"
                            ? "Asset ↑"
                            : "Liability ↑"}
                        </Badge>
                        <span className="text-sm font-semibold tabular-nums text-foreground">
                          {formatInr(totalValue)}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {flow.party === "customer"
                        ? `An accounts receivable claim of ${formatInr(totalValue)} is recognized against ${selectedPartyName || "the customer"}. They owe this amount under your agreed payment terms.`
                        : `A trade liability of ${formatInr(totalValue)} is recorded in favor of ${selectedPartyName || "the supplier"}. You owe this amount for goods or services supplied.`}
                    </p>

                    <div className="pt-2 border-t border-border flex items-center justify-between">
                      <span className="text-caption text-muted-foreground font-medium">
                        Accounting Principle:
                      </span>
                      <Popover>
                        <PopoverTrigger
                          render={
                            <Button
                              variant="tertiary"
                              size="sm"
                              className="h-6 text-caption gap-1 text-primary"
                            >
                              <HelpCircleIcon className="size-3" />
                              <span>
                                Why? (
                                {flow.party === "customer"
                                  ? "AS 1 / Ind AS 115"
                                  : "Matching Principle"}
                                )
                              </span>
                            </Button>
                          }
                        />
                        <PopoverContent
                          className="w-80 p-3 text-xs space-y-1.5"
                          align="end"
                        >
                          <div className="font-semibold text-foreground">
                            {flow.party === "customer"
                              ? RATIONALE_MAP.debtor?.standard
                              : RATIONALE_MAP.creditor?.standard}
                          </div>
                          <div className="text-caption text-muted-foreground">
                            {flow.party === "customer"
                              ? RATIONALE_MAP.debtor?.citation
                              : RATIONALE_MAP.creditor?.citation}
                          </div>
                          <p className="text-xs text-foreground/90 leading-normal pt-1 border-t border-border">
                            {flow.party === "customer"
                              ? RATIONALE_MAP.debtor?.principle
                              : RATIONALE_MAP.creditor?.principle}
                          </p>
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>
                )}

                {/* 2. Value / Revenue or Expense Card */}
                <div className="rounded-xl bg-card p-4 space-y-3 shadow-2xs">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-success/10 text-success-foreground">
                        <TrendingDownIcon className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <h5 className="text-xs font-semibold text-foreground truncate">
                          {flow.voucherType === "sales"
                            ? "Sales Revenue Account"
                            : flow.voucherType === "credit_note"
                              ? "Sales Return Account"
                              : flow.voucherType === "debit_note"
                                ? "Purchase Return Account"
                                : "Purchase / Direct Expense Account"}
                        </h5>
                        <span className="text-caption text-muted-foreground">
                          {flow.voucherType === "sales" ||
                          flow.voucherType === "credit_note"
                            ? "Profit & Loss · Operating Incomes"
                            : "Profit & Loss · Direct Expenses / Purchases"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="success-light" className="text-xs">
                        {flow.voucherType === "sales"
                          ? "Income ↑"
                          : flow.voucherType === "credit_note"
                            ? "Income ↓"
                            : flow.voucherType === "debit_note"
                              ? "Expense ↓"
                              : "Expense ↑"}
                      </Badge>
                      <span className="text-sm font-semibold tabular-nums text-foreground">
                        {formatInr(taxableValue)}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {flow.voucherType === "sales"
                      ? `Net operating revenue of ${formatInr(taxableValue)} is credited to your Profit & Loss statement (excluding statutory taxes collected).`
                      : flow.voucherType === "credit_note"
                        ? `Sales return of ${formatInr(taxableValue)} reduces operating revenue on your Profit & Loss statement (excluding eligible GST reversal).`
                        : flow.voucherType === "debit_note"
                          ? `Purchase return of ${formatInr(taxableValue)} reduces procurement cost on your Profit & Loss statement.`
                          : `Procurement cost of ${formatInr(taxableValue)} is debited to Direct Expenses / Purchases to reflect cost of goods sold.`}
                  </p>

                  <div className="pt-2 border-t border-border flex items-center justify-between">
                    <span className="text-caption text-muted-foreground font-medium">
                      Accounting Principle:
                    </span>
                    <Popover>
                      <PopoverTrigger
                        render={
                          <Button
                            variant="tertiary"
                            size="sm"
                            className="h-6 text-caption gap-1 text-primary"
                          >
                            <HelpCircleIcon className="size-3" />
                            <span>
                              Why? (
                              {flow.voucherType === "sales"
                                ? "AS 9 / Ind AS 115"
                                : "Matching Principle"}
                              )
                            </span>
                          </Button>
                        }
                      />
                      <PopoverContent
                        className="w-80 p-3 text-xs space-y-1.5"
                        align="end"
                      >
                        <div className="font-semibold text-foreground">
                          {flow.voucherType === "sales"
                            ? RATIONALE_MAP.revenue?.standard
                            : RATIONALE_MAP.expense?.standard}
                        </div>
                        <div className="text-caption text-muted-foreground">
                          {flow.voucherType === "sales"
                            ? RATIONALE_MAP.revenue?.citation
                            : RATIONALE_MAP.expense?.citation}
                        </div>
                        <p className="text-xs text-foreground/90 leading-normal pt-1 border-t border-border">
                          {flow.voucherType === "sales"
                            ? RATIONALE_MAP.revenue?.principle
                            : RATIONALE_MAP.expense?.principle}
                        </p>
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>

                {/* 3. Statutory GST Liability Card */}
                {Number(taxSum) > 0 && (
                  <div className="rounded-xl bg-card p-4 space-y-3 shadow-2xs">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-warning/10 text-warning-foreground">
                          <ScaleIcon className="size-4" />
                        </div>
                        <div className="min-w-0">
                          <h5 className="text-xs font-semibold text-foreground truncate">
                            {flow.voucherType === "sales"
                              ? "Duties & Taxes · Output GST"
                              : "Current Assets · Input Tax Credit (ITC)"}
                          </h5>
                          <span className="text-caption text-muted-foreground">
                            CGST · SGST · IGST Statutory Allocation
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Badge variant="warning-light" className="text-xs">
                          {flow.voucherType === "sales"
                            ? "Liability ↑"
                            : "Asset ↑"}
                        </Badge>
                        <span className="text-sm font-semibold tabular-nums text-foreground">
                          {formatInr(taxSum)}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {flow.voucherType === "sales"
                        ? `Goods & Services Tax of ${formatInr(taxSum)} is collected in trust for the Government. This is payable when filing your monthly/quarterly GSTR-3B return.`
                        : `Input tax of ${formatInr(taxSum)} paid to the supplier will be credited into your electronic credit ledger upon verification in GSTR-2B.`}
                    </p>

                    <div className="pt-2 border-t border-border flex items-center justify-between">
                      <span className="text-caption text-muted-foreground font-medium">
                        Statutory Mandate:
                      </span>
                      <Popover>
                        <PopoverTrigger
                          render={
                            <Button
                              variant="tertiary"
                              size="sm"
                              className="h-6 text-caption gap-1 text-primary"
                            >
                              <HelpCircleIcon className="size-3" />
                              <span>
                                Why? (
                                {flow.voucherType === "sales"
                                  ? "CGST Sec 9"
                                  : "CGST Sec 16"}
                                )
                              </span>
                            </Button>
                          }
                        />
                        <PopoverContent
                          className="w-80 p-3 text-xs space-y-1.5"
                          align="end"
                        >
                          <div className="font-semibold text-foreground">
                            {flow.voucherType === "sales"
                              ? RATIONALE_MAP.gst_output?.standard
                              : RATIONALE_MAP.gst_input?.standard}
                          </div>
                          <div className="text-caption text-muted-foreground">
                            {flow.voucherType === "sales"
                              ? RATIONALE_MAP.gst_output?.citation
                              : RATIONALE_MAP.gst_input?.citation}
                          </div>
                          <p className="text-xs text-foreground/90 leading-normal pt-1 border-t border-border">
                            {flow.voucherType === "sales"
                              ? RATIONALE_MAP.gst_output?.principle
                              : RATIONALE_MAP.gst_input?.principle}
                          </p>
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "journal" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground pb-1">
                <span>Traditional Indian Double-Entry Voucher Format</span>
                <span className="tabular-nums">Date: {date}</span>
              </div>

              {/* Journal Table */}
              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow className="border-b border-border bg-muted/40">
                      <TableHead className="px-3 py-2.5 font-semibold text-foreground">
                        Particulars / Ledger
                      </TableHead>
                      <TableHead className="w-24 px-3 py-2.5 font-semibold text-foreground">
                        Nature
                      </TableHead>
                      <TableHead className="w-32 px-3 py-2.5 text-right font-semibold text-foreground">
                        Debit (Dr ₹)
                      </TableHead>
                      <TableHead className="w-32 px-3 py-2.5 text-right font-semibold text-foreground">
                        Credit (Cr ₹)
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {linesWithMeta.map((line, idx) => (
                      <TableRow
                        key={`${line.id}-${idx}`}
                        className="border-b border-border/60"
                      >
                        <TableCell className="px-3 py-2.5 font-medium text-foreground">
                          <div
                            className={cn(
                              "flex flex-col gap-1",
                              !line.isDebit && "pl-6",
                            )}
                          >
                            <span className="flex flex-wrap items-center gap-1.5">
                              {!line.isDebit && (
                                <span className="text-muted-foreground font-normal">
                                  To
                                </span>
                              )}
                              <span>{line.name}</span>
                              <Badge
                                variant={
                                  line.isDebit ? "info-light" : "secondary"
                                }
                                className="text-caption py-0 px-1.5"
                              >
                                {line.isDebit ? "Dr" : "Cr"}
                              </Badge>
                              {cpcContext?.enabled && line.profitCentreName && (
                                <Badge variant="outline">
                                  {line.profitCentreName}
                                </Badge>
                              )}
                              {cpcContext?.enabled &&
                                line.isPnLAccount &&
                                line.ccAllocItems.length === 0 &&
                                !line.profitCentreName && (
                                  <Badge variant="warning-light">
                                    Not allocated
                                  </Badge>
                                )}
                            </span>
                            {line.narration && (
                              <span className="text-caption text-muted-foreground italic pl-2">
                                ({line.narration})
                              </span>
                            )}
                            {cpcContext?.enabled &&
                              line.ccAllocItems.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 pl-2">
                                  {line.ccAllocItems.map((cc, ccIdx) => (
                                    <Badge
                                      key={`${cc.costCentreId}-${ccIdx}`}
                                      variant="secondary"
                                    >
                                      {cc.costCentreName}
                                      {cc.sharePercent
                                        ? ` (${Number(cc.sharePercent).toFixed(0)}%)`
                                        : ""}
                                      {cc.amount
                                        ? ` · ${formatInr(cc.amount)}`
                                        : ""}
                                    </Badge>
                                  ))}
                                </div>
                              )}
                          </div>
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-muted-foreground capitalize">
                          {line.nature}
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right tabular-nums text-foreground font-medium">
                          {line.isDebit ? formatInr(line.dr) : "—"}
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right tabular-nums text-foreground font-medium">
                          {!line.isDebit ? formatInr(line.cr) : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                {/* Footer Totals */}
                <div className="flex items-center justify-between border-t border-border bg-muted/20 px-3 py-3 text-xs font-semibold">
                  <div className="flex items-center gap-2">
                    <span>Journal Total:</span>
                    {isBalanced ? (
                      <Badge
                        variant="success-light"
                        className="gap-1 text-caption"
                      >
                        <CheckIcon className="size-3" />
                        <span>Balanced (Dr = Cr)</span>
                      </Badge>
                    ) : (
                      <Badge
                        variant="destructive"
                        className="gap-1 text-caption"
                      >
                        <AlertTriangleIcon className="size-3" />
                        <span>Unbalanced: Diff {formatInr(diff)}</span>
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-6">
                    <span className="tabular-nums font-bold text-foreground">
                      Dr {formatInr(totalDr)}
                    </span>
                    <span className="tabular-nums font-bold text-foreground">
                      Cr {formatInr(totalCr)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Narration preview */}
              <div className="rounded-xl border border-border bg-muted/15 p-3.5 text-xs space-y-1">
                <span className="font-semibold text-foreground">
                  Voucher Narration:
                </span>
                <p className="text-muted-foreground italic">
                  {narration ||
                    `(Being ${flow.noun.toLowerCase()} recorded for ${selectedPartyName || "customer"} vide ${voucherNumber})`}
                </p>
              </div>
            </div>
          )}

          {activeTab === "reports" && (
            <div className="space-y-6">
              {/* Balance Sheet Impact */}
              <div className="rounded-xl bg-card p-4 space-y-4 shadow-2xs">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                    Balance Sheet Impact (Schedule III)
                  </h4>
                  <Badge variant="outline" className="text-caption">
                    Position Statement
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-4 text-xs">
                  {/* Assets Side */}
                  <div className="space-y-2 border-r border-border pr-3">
                    <span className="font-semibold text-foreground text-caption block pb-1 border-b border-border/60">
                      Assets
                    </span>
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>Trade Receivables (Debtors)</span>
                      <span className="tabular-nums font-medium text-success-foreground">
                        {flow.party === "customer"
                          ? `+${formatInr(totalValue)}`
                          : "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>Cash &amp; Bank Balances</span>
                      <span className="tabular-nums font-medium text-foreground">
                        {flow.cash === "in"
                          ? `+${formatInr(totalValue)}`
                          : flow.cash === "out"
                            ? `-${formatInr(totalValue)}`
                            : "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>Input Tax Credit (ITC Asset)</span>
                      <span className="tabular-nums font-medium text-success-foreground">
                        {flow.voucherType === "purchase" && Number(taxSum) > 0
                          ? `+${formatInr(taxSum)}`
                          : "—"}
                      </span>
                    </div>
                  </div>

                  {/* Liabilities Side */}
                  <div className="space-y-2 pl-1">
                    <span className="font-semibold text-foreground text-caption block pb-1 border-b border-border/60">
                      Liabilities &amp; Equity
                    </span>
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>Duties &amp; Taxes (GST Liability)</span>
                      <span className="tabular-nums font-medium text-warning-foreground">
                        {flow.voucherType === "sales" && Number(taxSum) > 0
                          ? `+${formatInr(taxSum)}`
                          : "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>Trade Payables (Creditors)</span>
                      <span className="tabular-nums font-medium text-warning-foreground">
                        {flow.party === "supplier"
                          ? `+${formatInr(totalValue)}`
                          : "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>Retained Earnings (from P&amp;L)</span>
                      <span className="tabular-nums font-medium text-foreground">
                        {flow.voucherType === "sales"
                          ? `+${formatInr(taxableValue)}`
                          : flow.voucherType === "purchase"
                            ? `-${formatInr(taxableValue)}`
                            : "—"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Profit & Loss Impact */}
              <div className="rounded-xl bg-card p-4 space-y-4 shadow-2xs">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                    Profit &amp; Loss Statement Impact
                  </h4>
                  <Badge variant="outline" className="text-caption">
                    Income Statement
                  </Badge>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Revenue from Operations (Gross Sales)</span>
                    <span className="tabular-nums font-semibold text-success-foreground">
                      {flow.voucherType === "sales"
                        ? `+${formatInr(taxableValue)}`
                        : "₹0.00"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Cost of Materials Consumed / Procurement</span>
                    <span className="tabular-nums font-semibold text-destructive">
                      {flow.voucherType === "purchase"
                        ? `-${formatInr(taxableValue)}`
                        : "₹0.00"}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-border flex items-center justify-between font-semibold text-foreground">
                    <span>Net Contribution to Operating Profit:</span>
                    <span className="tabular-nums text-sm text-foreground">
                      {flow.voucherType === "sales"
                        ? `+${formatInr(taxableValue)}`
                        : flow.voucherType === "purchase"
                          ? `-${formatInr(taxableValue)}`
                          : "₹0.00"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
