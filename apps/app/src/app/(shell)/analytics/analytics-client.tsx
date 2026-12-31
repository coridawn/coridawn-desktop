"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AnalyticsOverview } from "@coridawn/services";
import {
  AnalyticsChartCard,
  AnalyticsMetricStrip,
  CohortHeatmapGrid,
  ComparisonTrendChart,
  DistributionDonutChart,
  DualBarComparisonChart,
  HorizontalRankList,
  formatIndianMetric,
} from "@coridawn/ui/components/analytics";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BarChart3Icon,
  EyeIcon,
  SlidersIcon,
  TerminalIcon,
} from "@coridawn/ui/components/ui/icons";
import { FilterPillBar } from "@coridawn/ui/components/patterns/filter-pill-bar";
import { SceneHeader } from "@/components/shell/scene-header";
import { useCompanyHref } from "@/lib/company-urls";

type SectionId =
  | "revenue_expense"
  | "cash_profit"
  | "gst_states"
  | "top_customers_items"
  | "ageing_expenses"
  | "sales_waterfall"
  | "cohorts";

const DEFAULT_SECTION_ORDER: SectionId[] = [
  "revenue_expense",
  "cash_profit",
  "gst_states",
  "top_customers_items",
  "ageing_expenses",
  "sales_waterfall",
  "cohorts",
];

const SECTION_LABELS: Record<SectionId, string> = {
  revenue_expense: "Revenue & Expense Trends",
  cash_profit: "Cash Flow & Profit Composition",
  gst_states: "GST Output vs ITC & State Supply",
  top_customers_items: "Top Customers & Stock Items",
  ageing_expenses: "Receivables Ageing & Expense Mix",
  sales_waterfall: "Sales Summary Waterfall",
  cohorts: "Receivable & Retention Cohorts",
};

const LAYOUT_STORAGE_KEY = "indisoftpro:analytics-layout:v1";

export function AnalyticsClient({
  data,
  periodKey,
  compareEnabled,
  companyName,
}: {
  data: AnalyticsOverview;
  periodKey: string;
  compareEnabled: boolean;
  customFrom: string;
  customTo: string;
  companyName: string;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref();

  const [compactFormat, setCompactFormat] = React.useState(true);
  const [customizeOpen, setCustomizeOpen] = React.useState(false);
  const [sectionOrder, setSectionOrder] = React.useState<SectionId[]>(
    DEFAULT_SECTION_ORDER,
  );
  const [hiddenSections, setHiddenSections] = React.useState<SectionId[]>([]);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          order?: SectionId[];
          hidden?: SectionId[];
        };
        if (Array.isArray(parsed.order) && parsed.order.length > 0) {
          setSectionOrder(parsed.order);
        }
        if (Array.isArray(parsed.hidden)) {
          setHiddenSections(parsed.hidden);
        }
      }
    } catch {
      // ignore local storage parse errors
    }
  }, []);

  function persistLayout(nextOrder: SectionId[], nextHidden: SectionId[]) {
    setSectionOrder(nextOrder);
    setHiddenSections(nextHidden);
    try {
      window.localStorage.setItem(
        LAYOUT_STORAGE_KEY,
        JSON.stringify({ order: nextOrder, hidden: nextHidden }),
      );
    } catch {
      // ignore storage quota errors
    }
  }

  function moveSection(id: SectionId, dir: -1 | 1) {
    const idx = sectionOrder.indexOf(id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sectionOrder.length) return;
    const copy = [...sectionOrder];
    const tmp = copy[swapIdx]!;
    copy[swapIdx] = copy[idx]!;
    copy[idx] = tmp;
    persistLayout(copy, hiddenSections);
  }

  function toggleSection(id: SectionId) {
    const nextHidden = hiddenSections.includes(id)
      ? hiddenSections.filter((s) => s !== id)
      : [...hiddenSections, id];
    persistLayout(sectionOrder, nextHidden);
  }

  function navigateFilters(next: {
    period?: string;
    compare?: boolean;
    cc?: string;
  }) {
    const p = next.period ?? periodKey;
    const c = next.compare !== undefined ? next.compare : compareEnabled;
    const cc =
      next.cc !== undefined ? next.cc : (data.selectedCostCentreId ?? "");
    const sp = new URLSearchParams();
    sp.set("period", p);
    if (c) sp.set("compare", "1");
    if (cc) sp.set("cc", cc);
    router.push(`${hrefFor("/analytics")}?${sp.toString()}`);
  }

  const waterfallRows = [
    { label: "Gross sales", value: data.salesWaterfall.grossSales },
    {
      label: "Credit notes & returns",
      value: `-${data.salesWaterfall.creditNotes}`,
    },
    { label: "Net taxable sales", value: data.salesWaterfall.netSales },
    { label: "GST collected", value: data.salesWaterfall.gstCollected },
    { label: "Total billed", value: data.salesWaterfall.totalBilled },
    {
      label: "Collected against bills",
      value: data.salesWaterfall.collectedAmount,
    },
    { label: "Unpaid receivables", value: data.salesWaterfall.unpaidBalance },
  ];

  return (
    <div className="flex flex-col gap-5 px-4 py-4 @3xl/main:px-6 pb-8">
      <SceneHeader
        variant="analytics"
        title="Analytics"
        description={`${companyName} · ${data.period.from} to ${data.period.to}`}
        icon={
          <BarChart3Icon aria-hidden="true" className="size-4 text-chart-1" />
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              render={<Link href={hrefFor("/analytics/live")} />}
              className="max-sm:hidden"
            >
              <EyeIcon className="size-3.5" aria-hidden="true" />
              <span>Live View</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              render={<Link href={hrefFor("/reports/studio")} />}
            >
              <TerminalIcon className="size-3.5" aria-hidden="true" />
              <span>Scout Query</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setCustomizeOpen((o) => !o)}
              className="max-sm:px-2"
              aria-label="Customize analytics"
            >
              <SlidersIcon className="size-3.5" aria-hidden="true" />
              <span className="max-sm:hidden">Customize</span>
            </Button>
          </>
        }
        filterBar={
          <FilterPillBar
            start={
              <>
                <Select
                  value={periodKey}
                  items={[
                    { value: "this_month", label: "This month" },
                    { value: "last_30_days", label: "Last 30 days" },
                    { value: "this_quarter", label: "This quarter" },
                    { value: "this_fy", label: "This financial year" },
                  ]}
                  onValueChange={(val) => {
                    if (typeof val === "string")
                      navigateFilters({ period: val });
                  }}
                >
                  <SelectTrigger
                    id="analytics-period-select"
                    size="sm"
                    className="rounded-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="this_month">This month</SelectItem>
                    <SelectItem value="last_30_days">Last 30 days</SelectItem>
                    <SelectItem value="this_quarter">This quarter</SelectItem>
                    <SelectItem value="this_fy">This financial year</SelectItem>
                  </SelectContent>
                </Select>

                {data.costCentres.length > 0 && (
                  <Select
                    value={data.selectedCostCentreId ?? "__all__"}
                    items={[
                      { value: "__all__", label: "All cost centres" },
                      ...data.costCentres.map((c) => ({
                        value: c.id,
                        label: c.name,
                      })),
                    ]}
                    onValueChange={(val) => {
                      if (typeof val === "string") {
                        navigateFilters({ cc: val === "__all__" ? "" : val });
                      }
                    }}
                  >
                    <SelectTrigger
                      id="analytics-cc-select"
                      size="sm"
                      className="rounded-full"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__all__">All cost centres</SelectItem>
                      {data.costCentres.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </>
            }
            end={
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex cursor-pointer items-center gap-2">
                  <Switch
                    checked={compareEnabled}
                    onCheckedChange={(checked) =>
                      navigateFilters({ compare: Boolean(checked) })
                    }
                  />
                  <span className="font-medium text-foreground">
                    Compare previous period
                  </span>
                </label>

                <label className="flex cursor-pointer items-center gap-2">
                  <Switch
                    checked={compactFormat}
                    onCheckedChange={(checked) =>
                      setCompactFormat(Boolean(checked))
                    }
                  />
                  <span className="font-medium text-foreground">
                    Compact ₹Cr / ₹L
                  </span>
                </label>
              </div>
            }
          />
        }
      />

      {/* Customize Layout Panel */}
      {customizeOpen && (
        <div className="rounded-card border border-border bg-surface-subdued p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-foreground">
              Reorder or hide analytics sections (saved automatically)
            </p>
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => persistLayout(DEFAULT_SECTION_ORDER, [])}
            >
              Reset default
            </Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {sectionOrder.map((secId, idx) => {
              const hidden = hiddenSections.includes(secId);
              return (
                <div
                  key={secId}
                  className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs"
                >
                  <label className="flex items-center gap-2 cursor-pointer min-w-0">
                    <Switch
                      checked={!hidden}
                      onCheckedChange={() => toggleSection(secId)}
                    />
                    <span className="truncate font-medium text-foreground">
                      {SECTION_LABELS[secId]}
                    </span>
                  </label>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      variant="tertiary"
                      size="icon"
                      disabled={idx === 0}
                      aria-label={`Move ${SECTION_LABELS[secId]} up`}
                      onClick={() => moveSection(secId, -1)}
                    >
                      <ArrowUpIcon className="size-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="tertiary"
                      size="icon"
                      disabled={idx === sectionOrder.length - 1}
                      aria-label={`Move ${SECTION_LABELS[secId]} down`}
                      onClick={() => moveSection(secId, 1)}
                    >
                      <ArrowDownIcon className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 10 KPI Shopify Metric Strip */}
      <AnalyticsMetricStrip
        aria-label="Key metrics"
        columns={5}
        compact={compactFormat}
        items={data.kpis.map((kpi) => ({
          id: kpi.key,
          title: kpi.label,
          value: kpi.value,
          previousValue: kpi.previousValue,
          changePercent: kpi.changePercent,
          kind: kpi.kind,
          invertDeltaColor: kpi.invertDeltaColor,
          sparkline: kpi.sparkline,
          href: hrefFor(kpi.href),
        }))}
      />

      {/* Reorderable Bento Analytics Sections */}
      {sectionOrder.map((secId) => {
        if (hiddenSections.includes(secId)) return null;

        if (secId === "revenue_expense") {
          return (
            <section key={secId} className="grid gap-5 lg:grid-cols-2">
              <AnalyticsChartCard
                title="Sales revenue over time"
                description="Posted sales credits vs previous period"
                primaryStat={formatIndianMetric(data.kpis[0]?.value ?? "0", {
                  compact: compactFormat,
                })}
                deltaPercent={data.kpis[0]?.changePercent}
                isEmpty={data.revenueTrend.length === 0}
                emptyIllustration="reports-empty"
                exportFilename="revenue-trend.csv"
                exportHeaders={["Period", "Current Revenue", "Previous Period"]}
                exportRows={data.revenueTrend.map((r) => [
                  r.label,
                  r.current,
                  r.previous ?? 0,
                ])}
              >
                <ComparisonTrendChart
                  data={data.revenueTrend}
                  currentLabel="Sales"
                  compact={compactFormat}
                />
              </AnalyticsChartCard>

              <AnalyticsChartCard
                title="Operating expenses over time"
                description="Posted expenses vs previous period"
                primaryStat={formatIndianMetric(data.kpis[2]?.value ?? "0", {
                  compact: compactFormat,
                })}
                deltaPercent={data.kpis[2]?.changePercent}
                invertDeltaColor
                isEmpty={data.expenseTrend.length === 0}
                emptyIllustration="reports-empty"
                exportFilename="expense-trend.csv"
                exportHeaders={[
                  "Period",
                  "Current Expenses",
                  "Previous Period",
                ]}
                exportRows={data.expenseTrend.map((r) => [
                  r.label,
                  r.current,
                  r.previous ?? 0,
                ])}
              >
                <ComparisonTrendChart
                  data={data.expenseTrend}
                  currentLabel="Expenses"
                  color="var(--chart-5)"
                  compact={compactFormat}
                />
              </AnalyticsChartCard>
            </section>
          );
        }

        if (secId === "cash_profit") {
          return (
            <section key={secId} className="grid gap-5 lg:grid-cols-2">
              <AnalyticsChartCard
                title="Cash & bank flow"
                description="Inflows vs outflows across cash & bank ledgers"
                isEmpty={data.cashFlowTrend.length === 0}
                emptyIllustration="reports-empty"
                exportFilename="cash-flow.csv"
                exportHeaders={["Period", "Inflow", "Outflow"]}
                exportRows={data.cashFlowTrend.map((c) => [
                  c.label,
                  c.primary,
                  c.secondary,
                ])}
              >
                <DualBarComparisonChart
                  data={data.cashFlowTrend}
                  primaryLabel="Inflow"
                  secondaryLabel="Outflow"
                  compact={compactFormat}
                />
              </AnalyticsChartCard>

              <AnalyticsChartCard
                title="Profit & margin composition"
                description="Income reconciled directly with P&L statement"
                primaryStat={formatIndianMetric(
                  data.reconciliation.pnlNetProfit,
                  { compact: compactFormat },
                )}
                isEmpty={data.profitComposition.every((p) => p.value === 0)}
                emptyIllustration="reports-empty"
              >
                <HorizontalRankList
                  items={data.profitComposition}
                  compact={compactFormat}
                />
              </AnalyticsChartCard>
            </section>
          );
        }

        if (secId === "gst_states") {
          return (
            <section key={secId} className="grid gap-5 lg:grid-cols-2">
              <AnalyticsChartCard
                title="Output GST vs Input ITC"
                description="Monthly GST liability and eligible input credits"
                isEmpty={data.gstTrend.length === 0}
                emptyIllustration="reports-empty"
                exportFilename="gst-output-vs-itc.csv"
                exportHeaders={[
                  "Month",
                  "Output Tax",
                  "Input ITC",
                  "Net Payable",
                ]}
                exportRows={data.gstTrend.map((g) => [
                  g.label,
                  g.outputTax,
                  g.inputItc,
                  g.netPayable,
                ])}
              >
                <DualBarComparisonChart
                  data={data.gstTrend.map((g) => ({
                    label: g.label,
                    primary: g.outputTax,
                    secondary: g.inputItc,
                  }))}
                  primaryLabel="Output GST"
                  secondaryLabel="Input ITC"
                  primaryColor="var(--chart-3)"
                  secondaryColor="var(--chart-1)"
                  compact={compactFormat}
                />
              </AnalyticsChartCard>

              <AnalyticsChartCard
                title="Sales by place of supply"
                description="State-wise billed revenue distribution"
                isEmpty={data.stateSupplyBreakdown.length === 0}
                emptyIllustration="reports-empty"
              >
                <HorizontalRankList
                  items={data.stateSupplyBreakdown}
                  compact={compactFormat}
                />
              </AnalyticsChartCard>
            </section>
          );
        }

        if (secId === "top_customers_items") {
          return (
            <section key={secId} className="grid gap-5 lg:grid-cols-2">
              <AnalyticsChartCard
                title="Top customers by revenue"
                description="Leading debtor ledgers in selected period"
                isEmpty={data.topCustomers.length === 0}
                emptyIllustration="reports-empty"
                exportFilename="top-customers.csv"
                exportHeaders={["Customer", "Revenue"]}
                exportRows={data.topCustomers.map((c) => [c.label, c.value])}
              >
                <HorizontalRankList
                  items={data.topCustomers}
                  compact={compactFormat}
                />
              </AnalyticsChartCard>

              <AnalyticsChartCard
                title="Top stock items by turnover"
                description="Highest selling SKUs & billed quantities"
                isEmpty={data.topStockItems.length === 0}
                emptyIllustration="reports-empty"
                exportFilename="top-stock-items.csv"
                exportHeaders={["Item", "Turnover", "Notes"]}
                exportRows={data.topStockItems.map((i) => [
                  i.label,
                  i.value,
                  i.meta ?? "",
                ])}
              >
                <HorizontalRankList
                  items={data.topStockItems}
                  compact={compactFormat}
                />
              </AnalyticsChartCard>
            </section>
          );
        }

        if (secId === "ageing_expenses") {
          return (
            <section key={secId} className="grid gap-5 lg:grid-cols-2">
              <AnalyticsChartCard
                title="Receivables ageing buckets"
                description="Open debtor bills grouped by overdue days"
                primaryStat={formatIndianMetric(
                  data.reconciliation.receivablesTotal,
                  { compact: compactFormat },
                )}
                isEmpty={data.receivablesAgeing.every((a) => a.value === 0)}
                emptyIllustration="reports-empty"
              >
                <DistributionDonutChart
                  items={data.receivablesAgeing}
                  compact={compactFormat}
                />
              </AnalyticsChartCard>

              <AnalyticsChartCard
                title="Expense breakdown by ledger"
                description="Top expense categories for period"
                isEmpty={data.expenseBreakdown.length === 0}
                emptyIllustration="reports-empty"
              >
                <DistributionDonutChart
                  items={data.expenseBreakdown}
                  compact={compactFormat}
                />
              </AnalyticsChartCard>
            </section>
          );
        }

        if (secId === "sales_waterfall") {
          return (
            <section key={secId}>
              <AnalyticsChartCard
                title="Sales summary breakdown"
                description="Reconciles billed invoices, GST collected, and debtor settlement"
                exportFilename="sales-summary.csv"
                exportHeaders={["Line item", "Amount (INR)"]}
                exportRows={waterfallRows.map((w) => [w.label, w.value])}
              >
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                        #
                      </TableHead>
                      <TableHead>Component</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {waterfallRows.map((row, rowIdx) => (
                      <TableRow key={row.label}>
                        <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                          {rowIdx + 1}
                        </TableCell>
                        <TableCell className="text-sm font-medium text-foreground">
                          {row.label}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-sm font-semibold text-foreground">
                          {formatIndianMetric(row.value, {
                            compact: compactFormat,
                          })}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </AnalyticsChartCard>
            </section>
          );
        }

        return (
          <section key={secId} className="grid gap-5 lg:grid-cols-2">
            <AnalyticsChartCard
              title="Receivable collection velocity cohort"
              description="% of monthly invoice value collected within M+0 to M+5 months"
              isEmpty={data.collectionCohorts.length === 0}
              emptyIllustration="reports-empty"
              emptyDescription="Post sales invoices with bill-wise references to view collection velocity cohorts."
            >
              <CohortHeatmapGrid
                rows={data.collectionCohorts}
                entityLabel="Invoice Month"
                countHeader="Bills"
              />
            </AnalyticsChartCard>

            <AnalyticsChartCard
              title="Customer repeat billing cohort"
              description="% of customers acquired in month returning for repeat invoices"
              isEmpty={data.customerRetentionCohorts.length === 0}
              emptyIllustration="reports-empty"
              emptyDescription="Post sales across multiple months to populate repeat retention cohorts."
            >
              <CohortHeatmapGrid
                rows={data.customerRetentionCohorts}
                entityLabel="Acquired Month"
                countHeader="Cohort"
              />
            </AnalyticsChartCard>
          </section>
        );
      })}

      {/* Reconciliation Guarantee Footer */}
      <div className="rounded-card bg-surface-subdued px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <Badge variant="success-light">Reconciled</Badge>
          <span>
            Totals align 1:1 with Trial Balance, Profit &amp; Loss, and
            Receivables/Payables subledgers.
          </span>
        </div>
        <Button
          variant="tertiary"
          size="sm"
          render={<Link href={hrefFor("/reports")} />}
        >
          Open all statutory reports
        </Button>
      </div>
    </div>
  );
}
