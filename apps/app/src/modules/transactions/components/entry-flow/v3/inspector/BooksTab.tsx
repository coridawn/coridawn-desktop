"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ScaleIcon,
  ViewIcon,
  TrendingUpIcon,
  TrendingDownIcon,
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
  const isBalanced = debits.equals(credits) && debits.greaterThan(0);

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
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-zinc-800/80">
          <div className="flex items-center gap-2 min-w-0">
            <ScaleIcon className="size-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              Double-Entry Balance
            </h3>
          </div>
          <Badge variant={isBalanced ? "success-light" : "secondary"} className="shrink-0">
            {isBalanced ? "Dr = Cr ✓" : "Updating..."}
          </Badge>
        </div>

        <div className="pt-3 flex items-center justify-between text-xs">
          <div className="flex flex-col min-w-0">
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Total Debits</span>
            <span className="tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {formatInr(debits.greaterThan(0) ? debits.toFixed(2) : totalAmount)}
            </span>
          </div>
          <div className="h-6 w-px bg-slate-200 dark:bg-zinc-800 shrink-0 mx-2" />
          <div className="flex flex-col text-right min-w-0">
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Total Credits</span>
            <span className="tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {formatInr(credits.greaterThan(0) ? credits.toFixed(2) : totalAmount)}
            </span>
          </div>
        </div>

        {onExpandBooks && (
          <div className="pt-3 mt-2 border-t border-slate-100 dark:border-zinc-800/80">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onExpandBooks}
              className="w-full h-8 text-xs gap-1.5 font-medium"
            >
              <ViewIcon className="size-3.5" />
              <span>Expand Journal &amp; Ledger Story ⤢</span>
            </Button>
          </div>
        )}
      </section>

      {/* 2. Plain-English Ledger Effect Cards */}
      <section
        aria-label="How this affects your books"
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 pb-2">
          How This Affects Your Books
        </h3>

        <div className="space-y-2 pt-1">
          {/* Card A: Party Receivable */}
          <div className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/60 p-2.5 dark:border-zinc-800 dark:bg-zinc-950/40">
            <div className="flex size-6 shrink-0 items-center justify-center rounded-md bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
              <TrendingUpIcon className="size-3.5" />
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                  {partyName} (Debtor)
                </span>
                <span className="tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                  +{formatInr(totalAmount)}
                </span>
              </div>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Asset increases (Amount receivable from customer)
              </span>
            </div>
          </div>

          {/* Card B: Sales Revenue */}
          <div className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/60 p-2.5 dark:border-zinc-800 dark:bg-zinc-950/40">
            <div className="flex size-6 shrink-0 items-center justify-center rounded-md bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <TrendingDownIcon className="size-3.5" />
            </div>
            <div className="flex flex-col min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                  Sales Revenue Account
                </span>
                <span className="tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 shrink-0">
                  +{formatInr(subtotal)}
                </span>
              </div>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Income increases (Net taxable sales value)
              </span>
            </div>
          </div>

          {/* Card C: GST Output Liability */}
          {Number(taxAmount) > 0 && (
            <div className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/60 p-2.5 dark:border-zinc-800 dark:bg-zinc-950/40">
              <div className="flex size-6 shrink-0 items-center justify-center rounded-md bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                <TrendingDownIcon className="size-3.5" />
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                    GST Output Tax Liability
                  </span>
                  <span className="tabular-nums font-semibold text-zinc-900 dark:text-zinc-100 shrink-0">
                    +{formatInr(taxAmount)}
                  </span>
                </div>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Liability increases (CGST/SGST collected for government)
                </span>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

