"use client";

import { useMemo } from "react";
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
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@coridawn/ui/components/ui/chart";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import { BarChart3Icon } from "@coridawn/ui/components/ui/icons";
import { Money } from "@coridawn/ui/components/ui/money";

const BUCKET_META: readonly {
  key: CoaRootBucket;
  label: string;
  colorVar: string;
  dotClass: string;
}[] = [
  { key: "assets", label: "Assets", colorVar: "var(--chart-1)", dotClass: "bg-chart-1" },
  { key: "liabilities", label: "Liabilities", colorVar: "var(--chart-4)", dotClass: "bg-chart-4" },
  { key: "equity", label: "Equity", colorVar: "var(--primary)", dotClass: "bg-primary" },
  { key: "income", label: "Income", colorVar: "var(--chart-2)", dotClass: "bg-chart-2" },
  { key: "expenses", label: "Expenses", colorVar: "var(--chart-5)", dotClass: "bg-chart-5" },
];

const CHART_CONFIG: ChartConfig = {
  assets: { label: "Assets", color: "var(--chart-1)" },
  liabilities: { label: "Liabilities", color: "var(--chart-4)" },
  equity: { label: "Equity", color: "var(--primary)" },
  income: { label: "Income", color: "var(--chart-2)" },
  expenses: { label: "Expenses", color: "var(--chart-5)" },
};

function FactRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="flex items-center gap-1.5 text-sm font-medium text-foreground tabular-nums">
        {children}
      </span>
    </div>
  );
}

export function CoaAnalytics({
  groups,
  trialBalanceRows,
  openingBalanceSummary,
  canAdjustSuspense = false,
  onReviewSuspense,
}: {
  groups: AccountGroupRow[];
  trialBalanceRows?: TrialBalanceRow[];
  openingBalanceSummary?: OpeningBalanceSummary;
  canAdjustSuspense?: boolean;
  onReviewSuspense?: () => void;
}) {
  const tree = useMemo(
    () => buildCoaTreeWithRollups(groups, { trialBalanceRows, includeArchived: true }),
    [groups, trialBalanceRows],
  );

  const pieData = useMemo(
    () =>
      BUCKET_META.map((bucket) => {
        const amount = new Decimal(
          tree.summaries[bucket.key].normalSignedAmount || "0",
        ).abs();
        return {
          name: bucket.key,
          label: bucket.label,
          value: amount.toDecimalPlaces(2).toNumber(),
          amount: amount.toFixed(2),
          fill: `var(--color-${bucket.key})`,
        };
      }).filter((slice) => slice.value > 0),
    [tree.summaries],
  );

  const totalAbs = useMemo(() => {
    let sum = new Decimal(0);
    for (const slice of pieData) sum = sum.plus(slice.amount);
    return sum;
  }, [pieData]);

  const counts = useMemo(() => {
    let ledgers = 0;
    let party = 0;
    let zeroBalance = 0;
    let archived = 0;
    for (const group of groups) {
      for (const ledger of group.ledgers) {
        ledgers += 1;
        if (ledger.isParty) party += 1;
        if (ledger.isArchived) archived += 1;
        const balance = new Decimal(
          ledger.netBalance ?? ledger.openingBalance ?? "0",
        );
        if (balance.isZero()) zeroBalance += 1;
      }
    }
    return { ledgers, party, zeroBalance, archived };
  }, [groups]);

  const hasTb = (trialBalanceRows?.length ?? 0) > 0;
  const variance = new Decimal(tree.varianceDr || "0").plus(tree.varianceCr || "0");
  const openingDifference = openingBalanceSummary
    ? new Decimal(openingBalanceSummary.differenceAmount || "0")
    : new Decimal(0);

  return (
    <section
      aria-label="Chart of accounts insights"
      className="grid grid-cols-1 gap-3 lg:grid-cols-3"
    >
      <Frame className="lg:col-span-1">
        <FrameHeader>
          <FrameTitle>Balance composition</FrameTitle>
          <FrameDescription>Closing balances by nature</FrameDescription>
        </FrameHeader>
        <FramePanel>
          {pieData.length === 0 ? (
            <Empty className="py-8">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BarChart3Icon aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>No balances yet</EmptyTitle>
                <EmptyDescription>
                  Composition appears once ledgers carry opening or posted
                  balances.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="flex flex-col gap-3">
              <ChartContainer
                className="mx-auto aspect-square max-h-44 w-full"
                config={CHART_CONFIG}
              >
                <PieChart>
                  <ChartTooltip content={<ChartTooltipContent nameKey="label" />} />
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="label"
                    innerRadius="62%"
                    outerRadius="88%"
                    paddingAngle={2}
                    strokeWidth={0}
                  >
                    {pieData.map((slice) => (
                      <Cell key={slice.name} fill={slice.fill} />
                    ))}
                  </Pie>
                </PieChart>
              </ChartContainer>
              <ul className="flex flex-col gap-1.5">
                {pieData.map((slice) => {
                  const meta = BUCKET_META.find((b) => b.key === slice.name);
                  const share = totalAbs.isZero()
                    ? new Decimal(0)
                    : new Decimal(slice.amount).dividedBy(totalAbs).times(100);
                  return (
                    <li
                      key={slice.name}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="flex min-w-0 items-center gap-1.5 text-foreground">
                        <span
                          aria-hidden="true"
                          className={`size-2 shrink-0 rounded-full ${meta?.dotClass ?? "bg-muted-foreground"}`}
                        />
                        <span className="truncate">{slice.label}</span>
                        <span className="text-muted-foreground tabular-nums">
                          {share.toFixed(1)}%
                        </span>
                      </span>
                      <Money
                        value={slice.amount}
                        alignRight={false}
                        className="shrink-0 font-medium text-foreground tabular-nums"
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </FramePanel>
      </Frame>

      <Frame className="lg:col-span-2">
        <FrameHeader>
          <FrameTitle>Book health</FrameTitle>
          <FrameDescription>Opening parity and ledger totals</FrameDescription>
        </FrameHeader>
        <FramePanel className="flex flex-col gap-3">
          {openingBalanceSummary && (
            <div className="flex flex-col gap-2">
              <FactRow label="Opening balance check">
                {openingBalanceSummary.isBalanced ? (
                  <Badge variant="success-light">Balanced</Badge>
                ) : (
                  <Badge variant="warning-light">
                    Difference ₹{openingBalanceSummary.differenceAmount}{" "}
                    {openingBalanceSummary.differenceType}
                  </Badge>
                )}
              </FactRow>
              <FactRow label="Opening debits">
                <Money value={openingBalanceSummary.debitTotal} alignRight={false} />
              </FactRow>
              <FactRow label="Opening credits">
                <Money value={openingBalanceSummary.creditTotal} alignRight={false} />
              </FactRow>
              {!openingBalanceSummary.isBalanced &&
                canAdjustSuspense &&
                onReviewSuspense && (
                  <div className="flex justify-end pt-0.5">
                    <Button type="button" size="sm" onClick={onReviewSuspense}>
                      Review suspense adjustment
                    </Button>
                  </div>
                )}
              {!openingBalanceSummary.isBalanced && openingDifference.gt(0) && (
                <p className="text-xs text-muted-foreground">
                  No suspense adjustment has been applied yet. Customer and
                  supplier opening balances are managed on Parties.
                </p>
              )}
            </div>
          )}

          <div aria-hidden="true" className="h-px bg-border" />

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <FactRow label="Closing debits">
              <Money value={tree.totalClosingDr} alignRight={false} />
            </FactRow>
            <FactRow label="Closing credits">
              <Money value={tree.totalClosingCr} alignRight={false} />
            </FactRow>
            <FactRow label="Groups">
              {Object.keys(tree.groupById).length}
            </FactRow>
            <FactRow label="Ledgers">
              {counts.ledgers} total
            </FactRow>
            <FactRow label="Party ledgers">{counts.party}</FactRow>
            <FactRow label="Zero-balance ledgers">{counts.zeroBalance}</FactRow>
            <FactRow label="Archived ledgers">{counts.archived}</FactRow>
            {hasTb && (
              <FactRow label="Trial balance variance">
                {variance.isZero() ? (
                  <Badge variant="success-light">₹0.00</Badge>
                ) : (
                  <Badge variant="destructive-light">
                    ₹{tree.varianceDr}
                  </Badge>
                )}
              </FactRow>
            )}
          </div>
        </FramePanel>
      </Frame>
    </section>
  );
}
