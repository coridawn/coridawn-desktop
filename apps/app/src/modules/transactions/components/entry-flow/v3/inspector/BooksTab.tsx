"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  ScaleIcon,
  ViewIcon,
  TrendingUpIcon,
  TrendingDownIcon,
  HelpCircleIcon,
  CheckIcon,
  AlertTriangleIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatInr } from "../../indian-states";
import type { FlowPreview } from "@indisoftpro/services/transactions";

export interface BooksTabProps {
  preview: FlowPreview | null;
  onExpandBooks?: () => void;
  selectedPartyName?: string | null;
  totalAmount?: string;
  className?: string;
}

export function BooksTab({
  preview,
  onExpandBooks,
  selectedPartyName,
  totalAmount = "0.00",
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

  // Plain-English beginner narratives derived from real preview
  const partyName = selectedPartyName || "Customer Account";
  const taxAmount = preview?.tax
    ? new Decimal(preview.tax.cgst || "0")
        .plus(new Decimal(preview.tax.sgst || "0"))
        .plus(new Decimal(preview.tax.igst || "0"))
        .plus(new Decimal(preview.tax.cess || "0"))
        .toFixed(2)
    : "0.00";
  const subtotal = preview?.tax?.taxableValue ?? totalAmount;

  return (
    <div className={cn("flex flex-col gap-4 text-xs", className)}>
      {/* 1. Double-Entry Balance Status Card */}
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
              variant="outline"
              size="xs"
              onClick={onExpandBooks}
              className="w-full h-8 text-xs gap-1.5 font-medium"
            >
              <ViewIcon className="size-3.5" />
              <span>Expand Journal &amp; Ledger Story</span>
            </Button>
          </div>
        )}
      </section>

      {/* 2. Live Ledger Lines Preview */}
      {preview && preview.lines.length > 0 && (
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
                (isDebit ? "Party Account" : "Revenue / Tax");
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
                  {partyName} (Debtor)
                </span>
                <span className="tabular-nums font-semibold text-success-foreground shrink-0">
                  +{formatInr(totalAmount)}
                </span>
              </div>
              <span className="text-caption text-muted-foreground">
                Asset increases (Amount receivable from customer)
              </span>
              <div className="pt-1.5 flex justify-end">
                <Popover>
                  <PopoverTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="xs"
                        className="h-5 text-caption gap-1 p-0 text-primary"
                      >
                        <HelpCircleIcon className="size-3" />
                        <span>Why? (AS 1 / Ind AS 115)</span>
                      </Button>
                    }
                  />
                  <PopoverContent
                    className="w-72 p-2.5 text-xs space-y-1"
                    align="end"
                  >
                    <div className="font-semibold text-foreground">
                      Accrual Principle (AS 1)
                    </div>
                    <p className="text-caption text-muted-foreground leading-normal">
                      Revenue and claims are recorded when goods are delivered,
                      establishing an immediate legal claim to payment.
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
                  Sales Revenue Account
                </span>
                <span className="tabular-nums font-semibold text-foreground shrink-0">
                  +{formatInr(subtotal)}
                </span>
              </div>
              <span className="text-caption text-muted-foreground">
                Income increases (Net taxable sales value)
              </span>
              <div className="pt-1.5 flex justify-end">
                <Popover>
                  <PopoverTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="xs"
                        className="h-5 text-caption gap-1 p-0 text-primary"
                      >
                        <HelpCircleIcon className="size-3" />
                        <span>Why? (AS 9)</span>
                      </Button>
                    }
                  />
                  <PopoverContent
                    className="w-72 p-2.5 text-xs space-y-1"
                    align="end"
                  >
                    <div className="font-semibold text-foreground">
                      Revenue Recognition (AS 9)
                    </div>
                    <p className="text-caption text-muted-foreground leading-normal">
                      Sales income is recognized net of trade discounts and
                      taxes collected for the government.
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
                    GST Output Tax Liability
                  </span>
                  <span className="tabular-nums font-semibold text-foreground shrink-0">
                    +{formatInr(taxAmount)}
                  </span>
                </div>
                <span className="text-caption text-muted-foreground">
                  Liability increases (CGST/SGST collected for government)
                </span>
                <div className="pt-1.5 flex justify-end">
                  <Popover>
                    <PopoverTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="xs"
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
