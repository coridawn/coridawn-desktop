"use client";

import { useMemo } from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import type { TrialBalanceRow } from "@indisoftpro/contracts";
import type { AccountGroupRow } from "@indisoftpro/services/accounts";
import {
  buildCoaTreeWithRollups,
  type CoaRootBucket,
  type CoaRootSummary,
} from "@indisoftpro/services/reports/coa-tree";
import { FramePanel } from "@indisoftpro/ui/components/ui/frame";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  BookOpenIcon,
  ExternalLinkIcon,
  FileTextIcon,
  ScaleIcon,
  TrendingUpIcon,
  WalletIcon,
} from "@indisoftpro/ui/components/ui/icons";

const BUCKETS: readonly {
  key: CoaRootBucket;
  label: string;
  normalSide: "Dr" | "Cr";
  icon: typeof WalletIcon;
  href: string;
  statementLabel: string;
}[] = [
  {
    key: "assets",
    label: "Assets",
    normalSide: "Dr",
    icon: WalletIcon,
    href: "/reports/balance-sheet",
    statementLabel: "Balance Sheet",
  },
  {
    key: "liabilities",
    label: "Liabilities",
    normalSide: "Cr",
    icon: FileTextIcon,
    href: "/reports/balance-sheet",
    statementLabel: "Balance Sheet",
  },
  {
    key: "equity",
    label: "Equity",
    normalSide: "Cr",
    icon: ScaleIcon,
    href: "/reports/balance-sheet",
    statementLabel: "Balance Sheet",
  },
  {
    key: "income",
    label: "Income",
    normalSide: "Cr",
    icon: TrendingUpIcon,
    href: "/reports/profit-loss",
    statementLabel: "Profit & Loss",
  },
  {
    key: "expenses",
    label: "Expenses",
    normalSide: "Dr",
    icon: BookOpenIcon,
    href: "/reports/profit-loss",
    statementLabel: "Profit & Loss",
  },
];

export function CoaSummaryStrip({
  groups,
  trialBalanceRows,
  summaries: summariesProp,
  activeNature = "all",
  onSelectNature,
}: {
  groups: AccountGroupRow[];
  trialBalanceRows?: TrialBalanceRow[];
  summaries?: Record<CoaRootBucket, CoaRootSummary>;
  activeNature?: "all" | CoaRootBucket;
  onSelectNature?: (bucket: "all" | CoaRootBucket) => void;
}) {
  const summaries = useMemo(() => {
    if (summariesProp) return summariesProp;
    return buildCoaTreeWithRollups(groups, { trialBalanceRows }).summaries;
  }, [groups, trialBalanceRows, summariesProp]);

  return (
    <section
      aria-label="Chart of Accounts summary"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
    >
      {BUCKETS.map((bucket) => {
        const Icon = bucket.icon;
        const summary = summaries[bucket.key];
        const normalSigned = new Decimal(summary.normalSignedAmount || "0");
        const count = summary.ledgerCount;
        const isSelected = activeNature === bucket.key;
        return (
          <FramePanel
            key={bucket.key}
            className={`flex flex-col gap-2 p-4 transition-colors ${
              isSelected ? "ring-2 ring-primary/60 bg-primary/5" : ""
            }`}
          >
            <div
              role="button"
              tabIndex={0}
              onClick={() => onSelectNature?.(isSelected ? "all" : bucket.key)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectNature?.(isSelected ? "all" : bucket.key);
                }
              }}
              className="flex w-full cursor-pointer flex-col items-stretch gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  {bucket.label}
                </span>
                <Icon
                  aria-hidden="true"
                  className="size-4 text-muted-foreground"
                />
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <Money
                  value={normalSigned.abs().toFixed(2)}
                  alignRight={false}
                  className="text-base font-semibold text-foreground tabular-nums"
                />
                <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                  {summary.displaySide} · {count}
                </span>
              </div>
            </div>
            <Link
              href={bucket.href}
              className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary hover:underline"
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
