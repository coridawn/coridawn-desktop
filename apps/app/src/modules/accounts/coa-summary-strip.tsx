"use client";

import { useMemo } from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import type { TrialBalanceRow } from "@coridawn/contracts";
import type { AccountGroupRow } from "@coridawn/services/accounts";
import {
  buildCoaTreeWithRollups,
  type CoaRootBucket,
  type CoaRootSummary,
} from "@coridawn/services/reports/coa-tree";
import { Button } from "@coridawn/ui/components/ui/button";
import { FramePanel } from "@coridawn/ui/components/ui/frame";
import {
  BookOpenIcon,
  ExternalLinkIcon,
  FileTextIcon,
  ScaleIcon,
  TrendingUpIcon,
  WalletIcon,
} from "@coridawn/ui/components/ui/icons";
import { Money } from "@coridawn/ui/components/ui/money";
import { cn } from "@coridawn/ui/lib/utils";

const BUCKETS: readonly {
  key: CoaRootBucket;
  label: string;
  normalSide: "Dr" | "Cr";
  icon: typeof WalletIcon;
  href: string;
  statementLabel: string;
  barClass: string;
}[] = [
  {
    key: "assets",
    label: "Assets",
    normalSide: "Dr",
    icon: WalletIcon,
    href: "/reports/balance-sheet",
    statementLabel: "Balance Sheet",
    barClass: "bg-chart-1",
  },
  {
    key: "liabilities",
    label: "Liabilities",
    normalSide: "Cr",
    icon: FileTextIcon,
    href: "/reports/balance-sheet",
    statementLabel: "Balance Sheet",
    barClass: "bg-chart-4",
  },
  {
    key: "equity",
    label: "Equity",
    normalSide: "Cr",
    icon: ScaleIcon,
    href: "/reports/balance-sheet",
    statementLabel: "Balance Sheet",
    barClass: "bg-primary",
  },
  {
    key: "income",
    label: "Income",
    normalSide: "Cr",
    icon: TrendingUpIcon,
    href: "/reports/profit-loss",
    statementLabel: "Profit & Loss",
    barClass: "bg-chart-2",
  },
  {
    key: "expenses",
    label: "Expenses",
    normalSide: "Dr",
    icon: BookOpenIcon,
    href: "/reports/profit-loss",
    statementLabel: "Profit & Loss",
    barClass: "bg-chart-5",
  },
];

export function CoaSummaryStrip({
  groups,
  trialBalanceRows,
  summaries: summariesProp,
  selectedBuckets = [],
  onToggleBucket,
  /** Legacy single-bucket selection (reports page). */
  activeNature,
  onSelectNature,
}: {
  groups: AccountGroupRow[];
  trialBalanceRows?: TrialBalanceRow[];
  summaries?: Record<CoaRootBucket, CoaRootSummary>;
  selectedBuckets?: CoaRootBucket[];
  onToggleBucket?: (bucket: CoaRootBucket) => void;
  activeNature?: "all" | CoaRootBucket;
  onSelectNature?: (bucket: "all" | CoaRootBucket) => void;
}) {
  const summaries = useMemo(() => {
    if (summariesProp) return summariesProp;
    return buildCoaTreeWithRollups(groups, { trialBalanceRows }).summaries;
  }, [groups, trialBalanceRows, summariesProp]);

  const effectiveSelected: CoaRootBucket[] =
    selectedBuckets.length > 0
      ? selectedBuckets
      : activeNature && activeNature !== "all"
        ? [activeNature]
        : [];

  const totalAbs = useMemo(() => {
    let sum = new Decimal(0);
    for (const bucket of BUCKETS) {
      sum = sum.plus(
        new Decimal(summaries[bucket.key].normalSignedAmount || "0").abs(),
      );
    }
    return sum;
  }, [summaries]);

  const toggle = (bucket: CoaRootBucket) => {
    if (onToggleBucket) {
      onToggleBucket(bucket);
      return;
    }
    const isSelected = effectiveSelected.includes(bucket);
    onSelectNature?.(isSelected ? "all" : bucket);
  };

  return (
    <section
      aria-label="Chart of Accounts summary"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
    >
      {BUCKETS.map((bucket) => {
        const Icon = bucket.icon;
        const summary = summaries[bucket.key];
        const normalSigned = new Decimal(summary.normalSignedAmount || "0");
        const absAmount = normalSigned.abs();
        const share = totalAbs.isZero()
          ? new Decimal(0)
          : absAmount.dividedBy(totalAbs).times(100);
        const isSelected = effectiveSelected.includes(bucket.key);
        return (
          <FramePanel
            key={bucket.key}
            className={cn(
              "flex flex-col gap-2.5 p-4 transition-colors",
              isSelected && "bg-primary/5 ring-2 ring-primary/60",
            )}
          >
            <Button
              type="button"
              variant="tertiary"
              aria-pressed={isSelected}
              onClick={() => toggle(bucket.key)}
              className="h-auto w-full flex-col items-stretch gap-2.5 rounded-md px-0 text-left hover:bg-transparent focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  {bucket.label}
                </span>
                <Icon
                  aria-hidden="true"
                  className="size-4 text-muted-foreground"
                />
              </span>
              <span className="flex items-baseline justify-between gap-2">
                <Money
                  value={absAmount.toFixed(2)}
                  alignRight={false}
                  className="truncate text-xl font-semibold tracking-tight text-foreground tabular-nums"
                />
                <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                  {summary.displaySide} · {summary.ledgerCount}{" "}
                  {summary.ledgerCount === 1 ? "ledger" : "ledgers"}
                </span>
              </span>
              <span
                aria-hidden="true"
                className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted"
              >
                <span
                  className={cn("h-full rounded-full transition-colors", bucket.barClass)}
                  style={{ width: `${share.toFixed(2)}%` }}
                />
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {share.toFixed(1)}% of balances · {summary.groupCount}{" "}
                {summary.groupCount === 1 ? "group" : "groups"}
              </span>
            </Button>
            <Link
              href={bucket.href}
              className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary transition-colors hover:underline"
            >
              <span>{bucket.statementLabel}</span>
              <ExternalLinkIcon aria-hidden="true" className="size-3" />
            </Link>
          </FramePanel>
        );
      })}
    </section>
  );
}
