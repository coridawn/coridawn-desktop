"use client";

import { useMemo, useState } from "react";
import { Cell, Pie, PieChart } from "recharts";
import Decimal from "decimal.js";
import type { TrialBalanceRow } from "@coridawn/contracts";
import type {
  AccountGroupRow,
  OpeningBalanceSummary,
} from "@coridawn/services/accounts";
import {
  buildCoaTreeWithRollups,
  type CoaRootBucket,
} from "@coridawn/services/reports/coa-tree";
import {
  CompositionList,
  CompositionSegmentedBar,
  type CompositionSegmentItem,
} from "@coridawn/ui/components/analytics";
import { StatStrip } from "@coridawn/ui/components/patterns/stat-strip";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@coridawn/ui/components/ui/chart";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import {
  BarChart3Icon,
  CircleDashedIcon,
  RefreshCwIcon,
} from "@coridawn/ui/components/ui/icons";
import { Money } from "@coridawn/ui/components/ui/money";
import type { CoaBalanceFilter, CoaKindFilter } from "./coa-tree-table";

const BUCKET_META: readonly {
  key: CoaRootBucket;
  label: string;
  normalSide: "Dr" | "Cr";
  colorVar: string;
  dotClass: string;
  barClass: string;
}[] = [
  {
    key: "assets",
    label: "Assets",
    normalSide: "Dr",
    colorVar: "var(--chart-1)",
    dotClass: "bg-chart-1",
    barClass: "bg-chart-1",
  },
  {
    key: "liabilities",
    label: "Liabilities",
    normalSide: "Cr",
    colorVar: "var(--chart-4)",
    dotClass: "bg-chart-4",
    barClass: "bg-chart-4",
  },
  {
    key: "equity",
    label: "Equity",
    normalSide: "Cr",
    colorVar: "var(--primary)",
    dotClass: "bg-primary",
    barClass: "bg-primary",
  },
  {
    key: "income",
    label: "Income",
    normalSide: "Cr",
    colorVar: "var(--chart-2)",
    dotClass: "bg-chart-2",
    barClass: "bg-chart-2",
  },
  {
    key: "expenses",
    label: "Expenses",
    normalSide: "Dr",
    colorVar: "var(--chart-5)",
    dotClass: "bg-chart-5",
    barClass: "bg-chart-5",
  },
];

const CHART_CONFIG: ChartConfig = {
  assets: { label: "Assets", color: "var(--chart-1)" },
  liabilities: { label: "Liabilities", color: "var(--chart-4)" },
  equity: { label: "Equity", color: "var(--primary)" },
  income: { label: "Income", color: "var(--chart-2)" },
  expenses: { label: "Expenses", color: "var(--chart-5)" },
};

function splitMeterRatio(
  drStr: string,
  crStr: string,
): {
  drPct: number;
  crPct: number;
  hasAny: boolean;
} {
  const dr = new Decimal(drStr || "0").abs();
  const cr = new Decimal(crStr || "0").abs();
  const sum = dr.plus(cr);
  if (sum.isZero()) {
    return { drPct: 50, crPct: 50, hasAny: false };
  }
  const drPct = dr.dividedBy(sum).times(100).toDecimalPlaces(1).toNumber();
  const crPct = new Decimal(100).minus(drPct).toDecimalPlaces(1).toNumber();
  return { drPct, crPct, hasAny: true };
}

export function CoaAnalytics({
  groups,
  trialBalanceRows,
  openingBalanceSummary,
  canAdjustSuspense = false,
  onReviewSuspense,
  selectedBuckets = [],
  onToggleBucket,
  onClearBuckets,
  kindFilter = "all",
  onSelectKindFilter,
  balanceFilter = "all",
  onSelectBalanceFilter,
  showArchived = false,
  onToggleShowArchived,
  onResetLedgerFilters,
}: {
  groups: AccountGroupRow[];
  trialBalanceRows?: TrialBalanceRow[];
  openingBalanceSummary?: OpeningBalanceSummary;
  canAdjustSuspense?: boolean;
  onReviewSuspense?: () => void;
  selectedBuckets?: CoaRootBucket[];
  onToggleBucket?: (bucket: CoaRootBucket) => void;
  onClearBuckets?: () => void;
  kindFilter?: CoaKindFilter;
  onSelectKindFilter?: (kind: CoaKindFilter) => void;
  balanceFilter?: CoaBalanceFilter;
  onSelectBalanceFilter?: (balance: CoaBalanceFilter) => void;
  showArchived?: boolean;
  onToggleShowArchived?: () => void;
  onResetLedgerFilters?: () => void;
}) {
  const [compositionView, setCompositionView] = useState<"donut" | "bars">(
    "donut",
  );
  const [hoveredBucket, setHoveredBucket] = useState<CoaRootBucket | null>(
    null,
  );

  const tree = useMemo(
    () =>
      buildCoaTreeWithRollups(groups, {
        trialBalanceRows,
        includeArchived: true,
      }),
    [groups, trialBalanceRows],
  );

  const bucketRows = useMemo(() => {
    let totalAmount = new Decimal(0);
    let totalLedgers = 0;

    const base = BUCKET_META.map((meta) => {
      const summary = tree.summaries[meta.key];
      const absAmount = new Decimal(summary.normalSignedAmount || "0").abs();
      totalAmount = totalAmount.plus(absAmount);
      totalLedgers += summary.ledgerCount;
      return {
        ...meta,
        amount: absAmount.toFixed(2),
        numericValue: absAmount.toDecimalPlaces(2).toNumber(),
        ledgerCount: summary.ledgerCount,
        groupCount: summary.groupCount,
        displaySide: summary.displaySide,
      };
    });

    return {
      totalAmount,
      totalLedgers,
      rows: base.map((row) => {
        const balanceShare = totalAmount.isZero()
          ? new Decimal(0)
          : new Decimal(row.amount).dividedBy(totalAmount).times(100);
        const ledgerShare =
          totalLedgers === 0
            ? new Decimal(0)
            : new Decimal(row.ledgerCount).dividedBy(totalLedgers).times(100);
        return {
          ...row,
          balanceShare,
          ledgerShare,
        };
      }),
    };
  }, [tree.summaries]);

  const pieData = useMemo(
    () =>
      bucketRows.rows
        .filter((row) => row.numericValue > 0)
        .map((row) => ({
          name: row.key,
          label: row.label,
          value: row.numericValue,
          amount: row.amount,
          shareText: `${row.balanceShare.toFixed(1)}%`,
          fill: `var(--color-${row.key})`,
        })),
    [bucketRows.rows],
  );

  const counts = useMemo(() => {
    let ledgers = 0;
    let party = 0;
    let zeroBalance = 0;
    let archived = 0;
    for (const group of groups) {
      for (const ledger of group.ledgers) {
        ledgers += 1;
        if (
          ledger.isParty ||
          ledger.ledgerKind === "customer" ||
          ledger.ledgerKind === "supplier"
        ) {
          party += 1;
        }
        if (ledger.isArchived) archived += 1;
        const balance = new Decimal(
          ledger.netBalance ?? ledger.openingBalance ?? "0",
        );
        if (balance.isZero()) zeroBalance += 1;
      }
    }
    return {
      groups: Object.keys(tree.groupById).length,
      ledgers,
      party,
      zeroBalance,
      archived,
    };
  }, [groups, tree.groupById]);

  const hasBalances = pieData.length > 0;
  const hasTb = (trialBalanceRows?.length ?? 0) > 0;
  const variance = new Decimal(tree.varianceDr || "0").plus(
    tree.varianceCr || "0",
  );
  const openingDifference = openingBalanceSummary
    ? new Decimal(openingBalanceSummary.differenceAmount || "0")
    : new Decimal(0);
  const openingBalanced = openingBalanceSummary?.isBalanced ?? true;

  const openingMeter = splitMeterRatio(
    openingBalanceSummary?.debitTotal ?? "0",
    openingBalanceSummary?.creditTotal ?? "0",
  );
  const closingMeter = splitMeterRatio(
    tree.totalClosingDr,
    tree.totalClosingCr,
  );

  const activeBucketKey =
    hoveredBucket ??
    (selectedBuckets.length === 1 ? selectedBuckets[0]! : null);
  const activeSlice = activeBucketKey
    ? (bucketRows.rows.find((r) => r.key === activeBucketKey) ?? null)
    : null;

  const hasHygieneFilter =
    kindFilter !== "all" || balanceFilter !== "all" || showArchived;

  const formatShare = (count: number) => {
    if (counts.ledgers === 0) return "0%";
    return `${new Decimal(count).dividedBy(counts.ledgers).times(100).toFixed(0)}% of ledgers`;
  };

  const compositionItems: CompositionSegmentItem[] = bucketRows.rows.map(
    (row) => {
      const isSelected = selectedBuckets.includes(row.key);
      const isDimmed = selectedBuckets.length > 0 && !isSelected;
      const pct = hasBalances
        ? row.balanceShare.toDecimalPlaces(2).toNumber()
        : row.ledgerShare.toDecimalPlaces(2).toNumber();
      const pctLabel = hasBalances
        ? `${row.balanceShare.toFixed(1)}%`
        : `${row.ledgerShare.toFixed(0)}%`;

      return {
        id: row.key,
        label: row.label,
        dotClass: row.dotClass,
        barClass: row.barClass,
        percent: pct,
        percentLabel: pctLabel,
        meta: `${row.ledgerCount} ${row.ledgerCount === 1 ? "ledger" : "ledgers"}`,
        valueNode: <Money value={row.amount} alignRight={false} />,
        active: isSelected,
        dimmed: isDimmed,
        onClick: () => onToggleBucket?.(row.key),
        onMouseEnter: () => setHoveredBucket(row.key),
        onMouseLeave: () => setHoveredBucket(null),
      };
    },
  );

  return (
    <section
      aria-label="Chart of accounts insights"
      className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12"
    >
      {/* Left: Balance composition */}
      <Frame className="flex flex-col lg:col-span-5">
        <FrameHeader className="flex-row flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <FrameTitle>Balance composition</FrameTitle>
            <FrameDescription>
              {hasBalances
                ? "Closing balances by nature · click to filter"
                : "Ledger structure by nature · click to filter"}
            </FrameDescription>
          </div>
          <div className="flex items-center gap-1.5">
            {selectedBuckets.length > 0 && onClearBuckets && (
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                onClick={onClearBuckets}
              >
                Clear
              </Button>
            )}
            {hasBalances && (
              <div
                role="group"
                aria-label="Composition view"
                className="flex items-center gap-0.5 rounded-full bg-muted p-0.5"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={
                    compositionView === "donut" ? "secondary" : "tertiary"
                  }
                  aria-pressed={compositionView === "donut"}
                  aria-label="Donut view"
                  onClick={() => setCompositionView("donut")}
                  className="rounded-full"
                >
                  <CircleDashedIcon aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={
                    compositionView === "bars" ? "secondary" : "tertiary"
                  }
                  aria-pressed={compositionView === "bars"}
                  aria-label="Bars view"
                  onClick={() => setCompositionView("bars")}
                  className="rounded-full"
                >
                  <BarChart3Icon aria-hidden="true" />
                </Button>
              </div>
            )}
          </div>
        </FrameHeader>

        <FramePanel className="flex flex-1 flex-col justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <CompositionSegmentedBar
              aria-label="Balance distribution by nature"
              items={compositionItems}
              muted={!hasBalances}
            />
            {!hasBalances && (
              <p className="text-xs text-muted-foreground">
                No balances yet — composition shows ledger distribution across{" "}
                {bucketRows.totalLedgers} accounts until balances are posted.
              </p>
            )}
          </div>

          {hasBalances && compositionView === "donut" ? (
            <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[152px_1fr]">
              <div className="relative mx-auto size-38">
                <ChartContainer
                  className="aspect-square size-full"
                  config={CHART_CONFIG}
                >
                  <PieChart>
                    <ChartTooltip
                      content={<ChartTooltipContent nameKey="label" />}
                    />
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="label"
                      innerRadius="64%"
                      outerRadius="92%"
                      paddingAngle={2}
                      strokeWidth={0}
                      onClick={(_, index) => {
                        const slice = pieData[index];
                        if (slice && onToggleBucket) {
                          onToggleBucket(slice.name);
                        }
                      }}
                    >
                      {pieData.map((slice) => {
                        const isDimmed =
                          selectedBuckets.length > 0 &&
                          !selectedBuckets.includes(slice.name);
                        return (
                          <Cell
                            key={slice.name}
                            fill={slice.fill}
                            fillOpacity={isDimmed ? 0.35 : 1}
                            className="cursor-pointer outline-none"
                          />
                        );
                      })}
                    </Pie>
                  </PieChart>
                </ChartContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
                  <span className="max-w-full truncate text-xs text-muted-foreground">
                    {activeSlice ? activeSlice.label : "Natures"}
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-foreground">
                    {activeSlice
                      ? `${activeSlice.balanceShare.toFixed(1)}%`
                      : `${pieData.length} active`}
                  </span>
                </div>
              </div>

              <CompositionList items={compositionItems} variant="compact" />
            </div>
          ) : (
            <CompositionList
              items={compositionItems}
              variant="bars"
              mutedBars={!hasBalances}
            />
          )}
        </FramePanel>
      </Frame>

      {/* Right: Book health */}
      <Frame className="flex flex-col lg:col-span-7">
        <FrameHeader className="flex-row flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <FrameTitle>Book health</FrameTitle>
            <FrameDescription>
              Opening parity, trial balance &amp; ledger hygiene
            </FrameDescription>
          </div>
          <div className="flex items-center gap-2">
            {hasTb && !variance.isZero() ? (
              <Badge variant="destructive-light">
                TB variance ₹{tree.varianceDr}
              </Badge>
            ) : !openingBalanced ? (
              <Badge variant="warning-light">
                Opening diff ₹{openingBalanceSummary?.differenceAmount}{" "}
                {openingBalanceSummary?.differenceType}
              </Badge>
            ) : (
              <Badge variant="success-light">Books balanced</Badge>
            )}
          </div>
        </FrameHeader>

        <FramePanel className="flex flex-1 flex-col justify-between gap-4">
          {/* Zone 1: Opening parity vs Closing trial balance */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col justify-between gap-3 rounded-lg bg-surface-secondary p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">
                  Opening parity
                </span>
                {openingBalanceSummary ? (
                  openingBalanceSummary.isBalanced ? (
                    <Badge variant="success-light">Balanced</Badge>
                  ) : (
                    <Badge variant="warning-light">
                      Diff ₹{openingBalanceSummary.differenceAmount}{" "}
                      {openingBalanceSummary.differenceType}
                    </Badge>
                  )
                ) : (
                  <Badge variant="outline">Opening</Badge>
                )}
              </div>

              {openingBalanceSummary ? (
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs text-muted-foreground">
                      Opening debits
                    </span>
                    <Money
                      value={openingBalanceSummary.debitTotal}
                      alignRight={false}
                      className="text-sm font-semibold text-foreground tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs text-muted-foreground">
                      Opening credits
                    </span>
                    <Money
                      value={openingBalanceSummary.creditTotal}
                      alignRight={false}
                      className="text-sm font-semibold text-foreground tabular-nums"
                    />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Opening summary unavailable.
                </p>
              )}

              <div className="flex flex-col gap-2">
                <div
                  aria-hidden="true"
                  className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted"
                >
                  {openingMeter.hasAny && (
                    <>
                      <span
                        className="h-full bg-chart-1"
                        style={{ width: `${openingMeter.drPct}%` }}
                      />
                      <span
                        className="h-full bg-chart-2"
                        style={{ width: `${openingMeter.crPct}%` }}
                      />
                    </>
                  )}
                </div>

                {openingBalanceSummary &&
                  !openingBalanceSummary.isBalanced &&
                  canAdjustSuspense &&
                  onReviewSuspense && (
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      {openingDifference.gt(0) && (
                        <span className="text-xs text-muted-foreground">
                          Parties open on Parties.
                        </span>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        onClick={onReviewSuspense}
                      >
                        Review suspense
                      </Button>
                    </div>
                  )}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-lg bg-surface-secondary p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">
                  Closing trial balance
                </span>
                {hasTb ? (
                  variance.isZero() ? (
                    <Badge variant="success-light">Variance ₹0.00</Badge>
                  ) : (
                    <Badge variant="destructive-light">
                      Variance ₹{tree.varianceDr}
                    </Badge>
                  )
                ) : (
                  <Badge variant="outline">From ledgers</Badge>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">
                    Closing debits
                  </span>
                  <Money
                    value={tree.totalClosingDr}
                    alignRight={false}
                    className="text-sm font-semibold text-foreground tabular-nums"
                  />
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">
                    Closing credits
                  </span>
                  <Money
                    value={tree.totalClosingCr}
                    alignRight={false}
                    className="text-sm font-semibold text-foreground tabular-nums"
                  />
                </div>
              </div>

              <div
                aria-hidden="true"
                className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted"
              >
                {closingMeter.hasAny && (
                  <>
                    <span
                      className="h-full bg-chart-1"
                      style={{ width: `${closingMeter.drPct}%` }}
                    />
                    <span
                      className="h-full bg-chart-2"
                      style={{ width: `${closingMeter.crPct}%` }}
                    />
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Zone 2: Interactive ledger hygiene quick-filter strip */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Ledger hygiene · click a tile to filter the table
              </span>
              {hasHygieneFilter && onResetLedgerFilters && (
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  onClick={onResetLedgerFilters}
                >
                  <RefreshCwIcon aria-hidden="true" />
                  Reset
                </Button>
              )}
            </div>

            <StatStrip
              aria-label="Ledger hygiene filters"
              columns={5}
              variant="embedded"
              density="sm"
              items={[
                {
                  id: "groups",
                  label: "Groups",
                  dottedLabel: false,
                  value: counts.groups,
                  sub: "Hierarchy",
                },
                {
                  id: "ledgers",
                  label: "Ledgers",
                  dottedLabel: true,
                  tooltip: "Reset type, balance, and archive filters",
                  value: counts.ledgers,
                  sub: "All active",
                  active: !hasHygieneFilter,
                  onClick: () => onResetLedgerFilters?.(),
                },
                {
                  id: "party-ledgers",
                  label: "Party ledgers",
                  dottedLabel: true,
                  tooltip: "Filter table to customer and supplier ledgers",
                  value: counts.party,
                  sub: formatShare(counts.party),
                  active: kindFilter === "party",
                  onClick: () =>
                    onSelectKindFilter?.(
                      kindFilter === "party" ? "all" : "party",
                    ),
                },
                {
                  id: "zero-balance",
                  label: "Zero-balance",
                  dottedLabel: true,
                  tooltip: "Filter table to zero-balance ledgers",
                  value: counts.zeroBalance,
                  sub: formatShare(counts.zeroBalance),
                  active: balanceFilter === "zero",
                  onClick: () =>
                    onSelectBalanceFilter?.(
                      balanceFilter === "zero" ? "all" : "zero",
                    ),
                },
                {
                  id: "archived",
                  label: "Archived",
                  dottedLabel: true,
                  tooltip: "Toggle archived ledgers visibility in the table",
                  value: counts.archived,
                  sub: showArchived ? "Visible" : "Hidden",
                  active: showArchived,
                  onClick: () => onToggleShowArchived?.(),
                },
              ]}
            />
          </div>
        </FramePanel>
      </Frame>
    </section>
  );
}
