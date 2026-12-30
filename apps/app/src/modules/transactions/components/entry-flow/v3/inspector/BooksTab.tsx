"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  HelpCircleIcon,
  ViewIcon,
  ScaleIcon,
  TrendingUpIcon,
  TrendingDownIcon,
  CheckIcon,
  AlertTriangleIcon,
} from "@coridawn/ui/components/ui/icons";
import { useOptionalShell } from "@/components/shell/shell-context";
import { cn } from "@coridawn/ui/lib/utils";
import {
  generateVoucherEffectExplanation,
  getDocTypeCapabilities,
  type DocVoucherType,
} from "@coridawn/contracts";
import { formatInr } from "../../indian-states";
import type { FlowPreview } from "@coridawn/services/transactions";
import type { EntryFlow } from "@coridawn/services/transactions/flows";

function getBooksFlowMeta(
  flowId: string | undefined,
  resolvedPartyName: string,
) {
  switch (flowId) {
    case "purchase":
      return {
        defaultParty: "Supplier Account",
        partyTitle: `${resolvedPartyName} (Creditor)`,
        partySubtitle: "Liability increases (Amount payable to supplier)",
        policyText:
          "Payable is recorded when goods or services are received from the supplier.",
        counterTitle: "Purchase / Expense Account",
        counterSubtitle:
          "Expense / Purchase cost increases (Net taxable purchase cost)",
        counterPolicyTitle: "Expense & Inventory Costing",
        counterPolicyText:
          "Purchases are recorded net of trade discounts and recoverable input GST.",
        taxTitle: "GST Input Tax Credit (ITC)",
        taxSubtitle: "Asset increases (Recoverable input CGST/SGST/IGST)",
        standardLabel: "Accrual & Matching Principle",
      };
    case "purchase-return":
      return {
        defaultParty: "Supplier Account",
        partyTitle: `${resolvedPartyName} (Creditor)`,
        partySubtitle:
          "Liability decreases (Debit note reduces supplier payable)",
        policyText:
          "Supplier payable is reduced by goods returned and corresponding GST input reversal.",
        counterTitle: "Purchase Return Account",
        counterSubtitle:
          "Purchase cost decreases (Return / allowance on purchases)",
        counterPolicyTitle: "Purchase Return Adjustment",
        counterPolicyText:
          "Purchase cost and eligible input tax credit are reversed proportionally.",
        taxTitle: "GST Input Tax Reversal",
        taxSubtitle: "Input tax credit reduced on purchase return",
        standardLabel: "Accounting Standard & GST Sec. 34",
      };
    case "sale-return":
      return {
        defaultParty: "Customer Account",
        partyTitle: `${resolvedPartyName} (Debtor)`,
        partySubtitle: "Receivable decreases (Credit note issued to customer)",
        policyText:
          "Customer receivable is reduced on goods returned or rate revision.",
        counterTitle: "Sales Return Account",
        counterSubtitle:
          "Income decreases (Credit note reverses recognized sales)",
        counterPolicyTitle: "Sales Return & Sec. 34(2) Adjustment",
        counterPolicyText:
          "Recognized sales revenue decreases net of eligible output GST adjustment.",
        taxTitle: "GST Output Tax Adjustment",
        taxSubtitle: "Output tax liability reduced on credit note",
        standardLabel: "CGST Sec. 34 / AS 9",
      };
    case "money-in":
      return {
        defaultParty: "Customer Account",
        partyTitle: `${resolvedPartyName} (Debtor)`,
        partySubtitle: "Receivable settles (Payment received into Cash/Bank)",
        policyText:
          "Cash/Bank asset increases while customer receivable decreases.",
        counterTitle: "Cash / Bank Account",
        counterSubtitle: "Cash / Bank asset increases on receipt",
        counterPolicyTitle: "Liquidity Inflow",
        counterPolicyText:
          "Funds received are debited to the selected Cash or Bank ledger.",
        taxTitle: "GST Tax Component",
        taxSubtitle: "Included in settlement amount if applicable",
        standardLabel: "Receipt Settlement",
      };
    case "money-out":
      return {
        defaultParty: "Supplier Account",
        partyTitle: `${resolvedPartyName} (Creditor)`,
        partySubtitle: "Payable settles (Payment made from Cash/Bank)",
        policyText:
          "Supplier payable decreases as Cash/Bank funds are disbursed.",
        counterTitle: "Cash / Bank Account",
        counterSubtitle: "Cash / Bank asset decreases on disbursement",
        counterPolicyTitle: "Liquidity Outflow",
        counterPolicyText:
          "Funds disbursed are credited from the selected Cash or Bank ledger.",
        taxTitle: "GST Tax Component",
        taxSubtitle: "Included in settlement amount if applicable",
        standardLabel: "Payment Settlement",
      };
    case "transfer":
      return {
        defaultParty: "Cash / Bank Account",
        partyTitle: "Contra Fund Transfer",
        partySubtitle: "Internal transfer between Cash and Bank accounts",
        policyText:
          "Destination Cash/Bank ledger is debited and source ledger is credited equally.",
        counterTitle: "Source Cash / Bank Account",
        counterSubtitle: "Source account decreases as destination increases",
        counterPolicyTitle: "Internal Cash Movement",
        counterPolicyText:
          "Net cash & bank balance remains unchanged across the company.",
        taxTitle: "GST Tax Component",
        taxSubtitle: "Not applicable to contra transfers",
        standardLabel: "Contra Double-Entry",
      };
    case "adjustment":
      return {
        defaultParty: "Ledger Account",
        partyTitle: "Journal Adjustment",
        partySubtitle: "Double-entry ledger adjustment (Debits equal Credits)",
        policyText:
          "Each journal row posts directly to the selected ledger with balanced Dr/Cr.",
        counterTitle: "Offsetting Ledger Account",
        counterSubtitle: "Direct ledger Dr/Cr adjustment per posting matrix",
        counterPolicyTitle: "Double-Entry Invariant",
        counterPolicyText:
          "Total debits always equal total credits before posting is allowed.",
        taxTitle: "GST Tax Adjustment",
        taxSubtitle: "Posted per explicit tax ledger lines if included",
        standardLabel: "Double-Entry Invariant",
      };
    case "sale":
    default:
      return {
        defaultParty: "Customer Account",
        partyTitle: `${resolvedPartyName} (Debtor)`,
        partySubtitle: "Asset increases (Amount receivable from customer)",
        policyText:
          "Revenue and claims are recorded when goods are delivered, establishing an immediate legal claim to payment.",
        counterTitle: "Sales Revenue Account",
        counterSubtitle: "Sales revenue increases (Net taxable supply value)",
        counterPolicyTitle: "Revenue Recognition (AS 9 / Ind AS 115)",
        counterPolicyText:
          "Sales income is recognized net of trade discounts and taxes collected for the government.",
        taxTitle: "GST Output Tax Liability",
        taxSubtitle:
          "Liability increases (CGST/SGST/IGST collected for government)",
        standardLabel: "AS 9 / Ind AS 115",
      };
  }
}

export interface BooksCpcSummary {
  enabled: boolean;
  headerCostCentreName?: string | null;
  headerProfitCentreName?: string | null;
  splitByLine: boolean;
  allocatedLinesCount: number;
  totalLinesCount: number;
}

export interface BooksTabProps {
  preview: FlowPreview | null;
  onExpandBooks?: () => void;
  selectedPartyName?: string | null;
  totalAmount?: string;
  flow?: EntryFlow;
  cpcSummary?: BooksCpcSummary | null;
  className?: string;
}

export function BooksTab({
  preview,
  onExpandBooks,
  selectedPartyName,
  totalAmount = "0.00",
  flow,
  cpcSummary,
  className,
}: BooksTabProps) {
  const debits = (preview?.lines ?? []).reduce(
    (sum, l) => sum.plus(new Decimal(l.debit || "0")),
    new Decimal(0),
  );
  const credits = (preview?.lines ?? []).reduce(
    (sum, l) => sum.plus(new Decimal(l.credit || "0")),
    new Decimal(0),
  );
  const diff = debits.minus(credits).abs();
  const hasLines = debits.greaterThan(0) || credits.greaterThan(0);
  const isBalanced = hasLines && diff.isZero();

  // Plain-English beginner narratives derived from real preview and active flow
  const initialMeta = getBooksFlowMeta(flow?.id, "");
  const partyName = selectedPartyName || initialMeta.defaultParty;
  const flowMeta = getBooksFlowMeta(flow?.id, partyName);
  const voucherType = (flow?.voucherType ?? "sales") as DocVoucherType;
  const caps = getDocTypeCapabilities(voucherType);
  const generatedEffects = React.useMemo(
    () =>
      generateVoucherEffectExplanation({
        voucherType,
        partyName,
        lines: (preview?.lines ?? []).map((l) => ({
          accountName: l.ledgerName || "Ledger",
          nature:
            voucherType === "purchase" || voucherType === "debit_note"
              ? "expense"
              : "income",
          debit: l.debit,
          credit: l.credit,
        })),
      }),
    [partyName, preview?.lines, voucherType],
  );
  const standardRef =
    generatedEffects.accountingStandardRef ||
    caps.effectExplanationTemplateIds.accountingStandardRef ||
    flowMeta.standardLabel;
  const taxAmount = preview?.tax
    ? new Decimal(preview.tax.cgst || "0")
        .plus(new Decimal(preview.tax.sgst || "0"))
        .plus(new Decimal(preview.tax.igst || "0"))
        .plus(new Decimal(preview.tax.cess || "0"))
        .toFixed(2)
    : "0.00";
  const subtotal = preview?.tax?.taxableValue ?? totalAmount;

  const shell = useOptionalShell();
  const isFounderSimple = shell ? shell.isFounderSimple : true;
  const [showRawJournal, setShowRawJournal] = React.useState(!isFounderSimple);

  return (
    <div className={cn("flex flex-col gap-4 text-xs", className)}>
      {/* Plain-English Founder Mode Summary */}
      {isFounderSimple && (
        <section
          aria-label="Plain-English summary"
          className="rounded-xl bg-surface-secondary p-3.5 space-y-1.5"
        >
          <p className="text-xs font-semibold text-foreground">
            What happens when you post this?
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {flow?.id === "purchase" || flow?.id === "purchase-return"
              ? `Records ${formatInr(subtotal)} in purchase cost and ${formatInr(taxAmount)} in GST with ${partyName}.`
              : `Records ${formatInr(subtotal)} in sales and ${formatInr(taxAmount)} in GST owed by ${partyName}.`}
          </p>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={() => setShowRawJournal((p) => !p)}
            className="h-auto px-0 py-0.5 text-xs font-medium text-primary"
          >
            {showRawJournal
              ? "Hide Dr/Cr Journal"
              : "View Dr/Cr Journal (Learn accounting)"}
          </Button>
        </section>
      )}
      {(!isFounderSimple || showRawJournal) && cpcSummary?.enabled && (
        <section
          aria-label="Cost and profit centre summary"
          className="rounded-card bg-card p-4 shadow-container"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/70">
            <h3 className="text-xs font-semibold text-foreground">
              Cost &amp; Profit Centres
            </h3>
            <Badge variant="secondary">
              {cpcSummary.splitByLine ? "Per-line split" : "Header default"}
            </Badge>
          </div>
          <dl className="mt-2.5 flex flex-col gap-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Cost centre</dt>
              <dd className="truncate font-medium text-foreground">
                {cpcSummary.headerCostCentreName ?? "Auto / Unassigned"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Profit centre</dt>
              <dd className="truncate font-medium text-foreground">
                {cpcSummary.headerProfitCentreName ?? "Auto / Inherited"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Lines tagged</dt>
              <dd className="tabular-nums font-medium text-foreground">
                {cpcSummary.allocatedLinesCount} / {cpcSummary.totalLinesCount}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {/* 1. Double-Entry Balance Status Card */}
      {(!isFounderSimple || showRawJournal) && (
        <section
          aria-label="Accounting double-entry status"
          className="rounded-xl bg-card p-4 shadow-2xs"
        >
          <div className="flex items-center justify-between pb-2 border-b border-border/70">
            <div className="flex items-center gap-2 min-w-0">
              <ScaleIcon className="size-4 text-info-foreground shrink-0" />
              <h3 className="text-xs font-semibold text-foreground truncate">
                Double-Entry Balance
              </h3>
            </div>
            {isBalanced ? (
              <Badge variant="success-light" className="gap-1 shrink-0">
                <CheckIcon className="size-3" />
                <span>Dr = Cr ✓</span>
              </Badge>
            ) : hasLines ? (
              <Badge variant="destructive" className="gap-1 shrink-0">
                <AlertTriangleIcon className="size-3" />
                <span>Diff {formatInr(diff.toFixed(2))}</span>
              </Badge>
            ) : (
              <Badge variant="secondary" className="shrink-0">
                Awaiting lines
              </Badge>
            )}
          </div>

          <div className="pt-3 flex items-center justify-between text-xs">
            <div className="flex flex-col min-w-0">
              <span className="text-caption text-muted-foreground">
                Total Debits
              </span>
              <span className="tabular-nums font-semibold text-foreground truncate">
                {formatInr(
                  debits.greaterThan(0) ? debits.toFixed(2) : totalAmount,
                )}
              </span>
            </div>
            <div className="h-6 w-px bg-border shrink-0 mx-2" />
            <div className="flex flex-col text-right min-w-0">
              <span className="text-caption text-muted-foreground">
                Total Credits
              </span>
              <span className="tabular-nums font-semibold text-foreground truncate">
                {formatInr(
                  credits.greaterThan(0) ? credits.toFixed(2) : totalAmount,
                )}
              </span>
            </div>
          </div>

          {onExpandBooks && (
            <div className="pt-3 mt-2 border-t border-border/70">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={onExpandBooks}
                className="w-full h-8 text-xs gap-1.5 font-medium"
              >
                <ViewIcon className="size-3.5" />
                <span>Expand Journal &amp; Ledger Story</span>
              </Button>
            </div>
          )}
        </section>
      )}

      {/* 2. Live Ledger Lines Preview */}
      {(!isFounderSimple || showRawJournal) &&
        preview &&
        preview.lines.length > 0 && (
          <section
            aria-label="Double-entry journal lines"
            className="rounded-xl bg-card p-4 shadow-2xs space-y-2"
          >
            <div className="flex items-center justify-between pb-1 border-b border-border/60">
              <h3 className="text-xs font-semibold text-foreground truncate">
                Journal Ledger Postings
              </h3>
              <span className="text-caption text-muted-foreground">
                {preview.lines.length} accounts
              </span>
            </div>

            <div className="space-y-1.5 pt-1">
              {preview.lines.map((line, idx) => {
                const dr = new Decimal(line.debit || "0");
                const isDebit = dr.greaterThan(0);
                const name =
                  line.ledgerName ||
                  (isDebit ? flowMeta.partyTitle : flowMeta.counterTitle);
                const amt = isDebit ? line.debit : line.credit;

                return (
                  <div
                    key={`${line.accountId}-${idx}`}
                    className="flex items-center justify-between gap-2 text-xs py-1 px-1.5 rounded-md hover:bg-muted/30"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Badge
                        variant={isDebit ? "info-light" : "secondary"}
                        className="text-caption py-0 px-1 shrink-0 font-medium"
                      >
                        {isDebit ? "Dr" : "Cr"}
                      </Badge>
                      <span
                        className={cn(
                          "truncate text-foreground",
                          !isDebit && "pl-1 text-muted-foreground font-normal",
                        )}
                      >
                        {!isDebit && "To "}
                        {name}
                      </span>
                    </div>
                    <span className="tabular-nums font-semibold text-foreground shrink-0 text-right">
                      {formatInr(amt)}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}

      {/* 3. Plain-English Ledger Effect Cards */}
      <section
        aria-label="How this affects your books"
        className="rounded-xl bg-card p-4 shadow-2xs"
      >
        <h3 className="text-xs font-semibold text-foreground pb-2">
          How This Affects Your Books
        </h3>

        <div className="space-y-2 pt-1">
          {/* Card A: Party Receivable */}
          <div className="flex items-start gap-2.5 rounded-lg border border-border/80 bg-muted/15 p-2.5">
            <div className="flex size-6 shrink-0 items-center justify-center rounded-md bg-info/10 text-info-foreground">
              <TrendingUpIcon className="size-3.5" />
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-medium text-foreground truncate">
                  {flowMeta.partyTitle}
                </span>
                <span className="tabular-nums font-semibold text-success-foreground shrink-0">
                  +{formatInr(totalAmount)}
                </span>
              </div>
              <span className="text-caption text-muted-foreground">
                {flowMeta.partySubtitle}
              </span>
              <div className="pt-1.5 flex justify-end">
                <Popover>
                  <PopoverTrigger
                    render={
                      <Button
                        variant="tertiary"
                        size="sm"
                        className="h-5 text-caption gap-1 p-0 text-primary"
                      >
                        <HelpCircleIcon className="size-3" />
                        <span>Why? ({standardRef})</span>
                      </Button>
                    }
                  />
                  <PopoverContent
                    className="w-72 p-2.5 text-xs space-y-1"
                    align="end"
                  >
                    <div className="font-semibold text-foreground">
                      {standardRef}
                    </div>
                    <p className="text-caption text-muted-foreground leading-normal">
                      {flowMeta.policyText}
                    </p>
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          </div>

          {/* Card B: Sales Revenue */}
          <div className="flex items-start gap-2.5 rounded-lg border border-border/80 bg-muted/15 p-2.5">
            <div className="flex size-6 shrink-0 items-center justify-center rounded-md bg-success/10 text-success-foreground">
              <TrendingDownIcon className="size-3.5" />
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-medium text-foreground truncate">
                  {flowMeta.counterTitle}
                </span>
                <span className="tabular-nums font-semibold text-foreground shrink-0">
                  +{formatInr(subtotal)}
                </span>
              </div>
              <span className="text-caption text-muted-foreground">
                {generatedEffects.cards.find((c) => c.role === "counter")
                  ?.subtitle || flowMeta.counterSubtitle}
              </span>
              <div className="pt-1.5 flex justify-end">
                <Popover>
                  <PopoverTrigger
                    render={
                      <Button
                        variant="tertiary"
                        size="sm"
                        className="h-5 text-caption gap-1 p-0 text-primary"
                      >
                        <HelpCircleIcon className="size-3" />
                        <span>Why? ({standardRef})</span>
                      </Button>
                    }
                  />
                  <PopoverContent
                    className="w-72 p-2.5 text-xs space-y-1"
                    align="end"
                  >
                    <div className="font-semibold text-foreground">
                      {flowMeta.counterPolicyTitle}
                    </div>
                    <p className="text-caption text-muted-foreground leading-normal">
                      {flowMeta.counterPolicyText}
                    </p>
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          </div>

          {/* Card C: GST Output Liability */}
          {Number(taxAmount) > 0 && (
            <div className="flex items-start gap-2.5 rounded-lg border border-border/80 bg-muted/15 p-2.5">
              <div className="flex size-6 shrink-0 items-center justify-center rounded-md bg-warning/10 text-warning-foreground">
                <ScaleIcon className="size-3.5" />
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-medium text-foreground truncate">
                    {flowMeta.taxTitle}
                  </span>
                  <span className="tabular-nums font-semibold text-foreground shrink-0">
                    +{formatInr(taxAmount)}
                  </span>
                </div>
                <span className="text-caption text-muted-foreground">
                  {flowMeta.taxSubtitle}
                </span>
                <div className="pt-1.5 flex justify-end">
                  <Popover>
                    <PopoverTrigger
                      render={
                        <Button
                          variant="tertiary"
                          size="sm"
                          className="h-5 text-caption gap-1 p-0 text-primary"
                        >
                          <HelpCircleIcon className="size-3" />
                          <span>Why? (CGST Sec 9)</span>
                        </Button>
                      }
                    />
                    <PopoverContent
                      className="w-72 p-2.5 text-xs space-y-1"
                      align="end"
                    >
                      <div className="font-semibold text-foreground">
                        CGST Act 2017 Sec 9
                      </div>
                      <p className="text-caption text-muted-foreground leading-normal">
                        GST is collected in trust for the government and must be
                        discharged through your GSTR-3B return.
                      </p>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
