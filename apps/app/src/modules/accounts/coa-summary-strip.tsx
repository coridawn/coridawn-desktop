"use client";

import { useMemo } from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import type { AccountGroupRow } from "@indisoftpro/services/accounts";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { FramePanel } from "@indisoftpro/ui/components/ui/frame";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  BookOpenIcon,
  ExternalLinkIcon,
  TrendingUpIcon,
  WalletIcon,
} from "@indisoftpro/ui/components/ui/icons";

type NatureBucket = "assets" | "liabilities" | "income" | "expenses";

const BUCKETS: readonly {
  key: NatureBucket;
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
    label: "Liabilities & Capital",
    normalSide: "Cr",
    icon: BookOpenIcon,
    href: "/reports/balance-sheet",
    statementLabel: "Balance Sheet",
  },
  {
    key: "income",
    label: "Income",
    normalSide: "Cr",
    icon: TrendingUpIcon,
    href: "/reports/profit-and-loss",
    statementLabel: "Profit & Loss",
  },
  {
    key: "expenses",
    label: "Expenses",
    normalSide: "Dr",
    icon: BookOpenIcon,
    href: "/reports/profit-and-loss",
    statementLabel: "Profit & Loss",
  },
];

export function CoaSummaryStrip({
  groups,
  activeNature = "all",
  onSelectNature,
}: {
  groups: AccountGroupRow[];
  activeNature?: "all" | NatureBucket;
  onSelectNature?: (bucket: "all" | NatureBucket) => void;
}) {
  const totals = useMemo(() => {
    const signed: Record<NatureBucket, Decimal> = {
      assets: new Decimal(0),
      liabilities: new Decimal(0),
      income: new Decimal(0),
      expenses: new Decimal(0),
    };
    const counts: Record<NatureBucket, number> = {
      assets: 0,
      liabilities: 0,
      income: 0,
      expenses: 0,
    };

    for (const group of groups) {
      const nature = group.nature.toLowerCase();
      const bucket: NatureBucket =
        nature === "asset" || nature === "assets"
          ? "assets"
          : nature === "liability" ||
              nature === "liabilities" ||
              nature === "equity"
            ? "liabilities"
            : nature === "income"
              ? "income"
              : "expenses";

      for (const ledger of group.ledgers) {
        counts[bucket] += 1;
        const amount = new Decimal(
          ledger.netBalance ?? ledger.openingBalance ?? "0",
        );
        const side = ledger.netBalanceType ?? ledger.openingBalanceType;
        // Sign balances relative to Dr (+Dr, -Cr), then convert per normal side
        signed[bucket] = signed[bucket].plus(
          side === "Cr" ? amount.neg() : amount,
        );
      }
    }

    return { signed, counts };
  }, [groups]);

  return (
    <section
      aria-label="Chart of Accounts summary"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      {BUCKETS.map((bucket) => {
        const Icon = bucket.icon;
        const raw = totals.signed[bucket.key];
        const normalSigned = bucket.normalSide === "Cr" ? raw.neg() : raw;
        const displaySide = raw.isZero()
          ? bucket.normalSide
          : raw.isNegative()
            ? "Cr"
            : "Dr";
        const count = totals.counts[bucket.key];
        const isSelected = activeNature === bucket.key;
        return (
          <FramePanel
            key={bucket.key}
            className={`flex flex-col gap-2 p-4 transition-colors ${
              isSelected ? "ring-2 ring-primary/60 bg-primary/5" : ""
            }`}
          >
            <Button
              type="button"
              variant="tertiary"
              onClick={() => onSelectNature?.(isSelected ? "all" : bucket.key)}
              className="h-auto w-full flex-col items-stretch gap-2 p-0 text-left font-normal hover:bg-transparent"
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
                  className="text-base font-semibold text-foreground"
                />
                <span className="text-xs text-muted-foreground tabular-nums">
                  {displaySide} · {count} {count === 1 ? "ledger" : "ledgers"}
                </span>
              </div>
            </Button>
            <Link
              href={bucket.href}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline w-fit"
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
