"use client";

import { useMemo } from "react";
import Decimal from "decimal.js";
import type { TrialBalanceRow } from "@coridawn/contracts";
import type { AccountGroupRow } from "@coridawn/services/accounts";
import {
  buildCoaTreeWithRollups,
  type CoaRootBucket,
  type CoaRootSummary,
} from "@coridawn/services/reports/coa-tree";
import {
  StatStrip,
  type StatItem,
} from "@coridawn/ui/components/patterns/stat-strip";
import { Money } from "@coridawn/ui/components/ui/money";

const BUCKETS: readonly {
  key: CoaRootBucket;
  label: string;
  normalSide: "Dr" | "Cr";
  href: string;
  statementLabel: string;
  dotClass: string;
  barClass: string;
}[] = [
  {
    key: "assets",
    label: "Assets",
    normalSide: "Dr",
    href: "/reports/balance-sheet",
    statementLabel: "Balance Sheet",
    dotClass: "bg-chart-1",
    barClass: "bg-chart-1",
  },
  {
    key: "liabilities",
    label: "Liabilities",
    normalSide: "Cr",
    href: "/reports/balance-sheet",
    statementLabel: "Balance Sheet",
    dotClass: "bg-chart-4",
    barClass: "bg-chart-4",
  },
  {
    key: "equity",
    label: "Equity",
    normalSide: "Cr",
    href: "/reports/balance-sheet",
    statementLabel: "Balance Sheet",
    dotClass: "bg-primary",
    barClass: "bg-primary",
  },
  {
    key: "income",
    label: "Income",
    normalSide: "Cr",
    href: "/reports/profit-loss",
    statementLabel: "Profit & Loss",
    dotClass: "bg-chart-2",
    barClass: "bg-chart-2",
  },
  {
    key: "expenses",
    label: "Expenses",
    normalSide: "Dr",
    href: "/reports/profit-loss",
    statementLabel: "Profit & Loss",
    dotClass: "bg-chart-5",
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

  const items: StatItem[] = BUCKETS.map((bucket) => {
    const summary = summaries[bucket.key];
    const normalSigned = new Decimal(summary.normalSignedAmount || "0");
    const absAmount = normalSigned.abs();
    const share = totalAbs.isZero()
      ? new Decimal(0)
      : absAmount.dividedBy(totalAbs).times(100);
    const isSelected = effectiveSelected.includes(bucket.key);

    const handleToggle = () => {
      if (onToggleBucket) {
        onToggleBucket(bucket.key);
        return;
      }
      onSelectNature?.(isSelected ? "all" : bucket.key);
    };

    return {
      id: bucket.key,
      label: bucket.label,
      dotClassName: bucket.dotClass,
      dottedLabel: true,
      tooltip: `${bucket.label} (normal ${bucket.normalSide}) — click to filter`,
      value: <Money value={absAmount.toFixed(2)} alignRight={false} />,
      badge: (
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {summary.displaySide} · {share.toFixed(1)}%
        </span>
      ),
      sub: `${summary.ledgerCount} ${summary.ledgerCount === 1 ? "ledger" : "ledgers"} · ${summary.groupCount} ${summary.groupCount === 1 ? "group" : "groups"}`,
      progressPercent: share.toDecimalPlaces(2).toNumber(),
      progressClassName: bucket.barClass,
      onClick: handleToggle,
      active: isSelected,
      href: bucket.href,
      hrefLabel: bucket.statementLabel,
    };
  });

  return (
    <StatStrip
      aria-label="Chart of Accounts summary"
      columns={5}
      items={items}
    />
  );
}
