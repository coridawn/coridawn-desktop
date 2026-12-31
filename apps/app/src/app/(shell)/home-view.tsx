"use client";
"use no memo";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatVoucherType,
  type AgeingBucket,
  type CashFlowPoint,
  type OverdueInvoiceRow,
  type RecentEntryRow,
} from "@coridawn/contracts";
import type { ChecklistItem } from "@coridawn/services/automation";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@coridawn/ui/components/ui/chart";
import {
  DataTable,
  type DataTableColumn,
} from "@coridawn/ui/components/ui/data-table";
import { ReferenceCell } from "@coridawn/ui/components/ui/reference-cell";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import {
  Empty,
  EmptyContent,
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
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  LandmarkIcon,
  PackageIcon,
  PlusIcon,
  RefreshCwIcon,
  SalesIcon,
  SendIcon,
  TaxesIcon,
  UsersIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  Meter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
  MeterValue,
} from "@coridawn/ui/components/ui/meter";
import { Divider } from "@coridawn/ui/components/ui/divider";
import { Money } from "@coridawn/ui/components/ui/money";
import { QueryContainer } from "@coridawn/ui/components/ui/query-container";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { Stack } from "@coridawn/ui/components/ui/stack";
import { Tabs, TabsList, TabsTrigger } from "@coridawn/ui/components/ui/tabs";
import { type SetupTask } from "@/components/onboarding/setup-guide";
import { cn } from "@coridawn/ui/lib/utils";
import {
  useAiPanel,
  useAssistantPageContext,
} from "@/components/shell/ai-panel-context";
import { useOptionalFavorites } from "@/components/shell/favorites-context";
import { getNavIcon } from "@/components/shell/nav-icons";
import { useOptionalShell } from "@/components/shell/shell-context";
import { ModuleBadgeIcon } from "@coridawn/ui";
import {
  APP_MODULE_BY_ID,
  HOME_PILL_ORDER_BY_MODE,
} from "@/config/app-modules";
import { useCompanyHref } from "@/lib/company-urls";
import { useEffectsMode } from "@/hooks/use-effects-mode";
import { getCpcDashboardWidgetsAction } from "@/app/(shell)/accounting/cpc-actions";
import { HomeCanvasWorkspace } from "@/components/home-canvas/home-canvas-workspace";
import { ScoutCommandStage } from "@/components/home-canvas/scout-command-stage";
import { HomeDeskWorkbench } from "@/components/home-canvas/home-desk-workbench";
import {
  LiveBusinessOverviewStrip,
  RenameCompanyTitle,
} from "@/components/home-canvas/home-hero-sections";
import {
  buildPresetLayout,
  type BuiltinCardKey,
  type HomeCanvasState,
} from "@coridawn/services/dashboard/types";
import type { CpcDashboardWidgets } from "@coridawn/services/cpc";
import type { WorkTaskDto } from "@coridawn/contracts";
import type { DashboardData, GstLiabilityPoint } from "@/lib/dashboard-data";
import type { HomeQuickFixSummaryDto } from "@coridawn/services/quick-fix";

interface HomeViewProps {
  companyName: string;
  userName: string;
  isDemo?: boolean;
  userRole?: string;
  subscriptionStatus?: string;
  subscriptionPlanName?: string;
  trialDaysLeft?: number;
  dashboardData: DashboardData;
  checklist?: ChecklistItem[];
  initialCanvasState?: HomeCanvasState;
  initialMyDayTasks?: WorkTaskDto[];
  initialQuickFixes?: HomeQuickFixSummaryDto;
  canWriteWorkTasks?: boolean;
  isLoading?: boolean;
  loadError?: string | null;
  onRetry?: () => void;
}

const AGEING_LABELS: Array<{ key: AgeingBucket; label: string }> = [
  { key: "current", label: "Current" },
  { key: "days_1_30", label: "1–30d" },
  { key: "days_31_60", label: "31–60d" },
  { key: "days_61_90", label: "61–90d" },
  { key: "over_90", label: "90d+" },
];

const CASH_CHART_CONFIG: ChartConfig = {
  inflow: { label: "Inflow", color: "var(--chart-1)" },
  outflow: { label: "Outflow", color: "var(--chart-2)" },
  net: { label: "Net Cash", color: "var(--chart-3)" },
};

const GST_CHART_CONFIG: ChartConfig = {
  outputTax: { label: "Output Tax", color: "var(--chart-1)" },
  inputItc: { label: "Input ITC", color: "var(--chart-3)" },
  netPayable: { label: "Net Payable", color: "var(--chart-2)" },
};

const AR_AP_CHART_CONFIG: ChartConfig = {
  receivables: { label: "Receivables (AR)", color: "var(--chart-1)" },
  payables: { label: "Payables (AP)", color: "var(--chart-4)" },
};

function decNum(value: string | null | undefined): number {
  try {
    return new Decimal(value || "0").toDecimalPlaces(2).toNumber();
  } catch {
    return 0;
  }
}

function HomeNavigationShortcuts() {
  const fav = useOptionalFavorites();
  if (!fav) return null;

  const starred = fav.visibleFavorites;
  if (starred.length === 0) return null;

  return (
    <div className="flex w-full flex-col gap-3">
      <section
        aria-label="Shortcuts"
        data-home-shortcuts=""
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card px-5 py-3.5 shadow-container"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-caption font-semibold text-muted-foreground">
            Shortcuts
          </span>
          {starred.map((item) => {
            const Icon = getNavIcon(item.icon);
            return (
              <Link
                key={item.targetKey}
                href={item.href}
                className="inline-flex items-center gap-1.5 rounded-full bg-surface-secondary/70 px-3 py-1.5 text-caption font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon
                  className="size-3.5 text-muted-foreground"
                  aria-hidden={true}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
        <Button
          type="button"
          variant="tertiary"
          size="sm"
          onClick={() => fav.setStarredManagerOpen(true)}
        >
          Manage
        </Button>
      </section>
    </div>
  );
}

function DashboardLoadingState() {
  return (
    <div
      className="mt-4 flex w-full max-w-home flex-col gap-6"
      aria-busy="true"
    >
      <div className="grid grid-cols-1 gap-4 @md/main:grid-cols-2 @4xl/main:grid-cols-4">
        {[1, 2, 3, 4].map((slot) => (
          <Frame key={slot}>
            <FramePanel className="space-y-2">
              <Skeleton variant="text" className="w-24" />
              <Skeleton variant="heading" className="h-7 w-32" />
              <Skeleton variant="text" className="w-20" />
            </FramePanel>
          </Frame>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 @4xl/main:grid-cols-12">
        <Frame className="@4xl/main:col-span-7">
          <FramePanel className="space-y-4">
            <Skeleton variant="heading" className="h-4 w-36" />
            <Skeleton variant="card" className="h-60 w-full" />
          </FramePanel>
        </Frame>
        <Frame className="@4xl/main:col-span-5">
          <FramePanel className="space-y-4">
            <Skeleton variant="heading" className="h-4 w-40" />
            <Skeleton variant="card" className="h-60 w-full" />
          </FramePanel>
        </Frame>
      </div>
    </div>
  );
}

function CashFlowAnalyticsCard({
  weekly,
  monthly,
}: {
  weekly: CashFlowPoint[];
  monthly: CashFlowPoint[];
}) {
  const hrefFor = useCompanyHref();
  const effects = useEffectsMode();
  const [granularity, setGranularity] = React.useState<"monthly" | "weekly">(
    "monthly",
  );
  const series = granularity === "weekly" ? weekly : monthly;

  const chartData = React.useMemo(
    () =>
      series.map((pt) => ({
        label: pt.label,
        inflow: decNum(pt.inflow),
        outflow: decNum(pt.outflow),
        net: decNum(pt.net),
      })),
    [series],
  );

  const totals = React.useMemo(() => {
    let inflow = new Decimal(0);
    let outflow = new Decimal(0);
    for (const pt of series) {
      inflow = inflow.plus(new Decimal(pt.inflow || "0"));
      outflow = outflow.plus(new Decimal(pt.outflow || "0"));
    }
    return {
      inflow: inflow.toFixed(2),
      outflow: outflow.toFixed(2),
      net: inflow.minus(outflow).toFixed(2),
    };
  }, [series]);

  return (
    <Frame className="h-full">
      <FrameHeader className="flex-row items-start justify-between gap-3">
        <div className="space-y-1">
          <FrameTitle>Cash flow trend</FrameTitle>
          <FrameDescription>
            Money in, money out, and net cash across bank &amp; cash ledgers
          </FrameDescription>
        </div>
        <Tabs
          value={granularity}
          onValueChange={(next) => {
            if (next === "weekly" || next === "monthly") setGranularity(next);
          }}
        >
          <TabsList>
            <TabsTrigger value="monthly">Monthly</TabsTrigger>
            <TabsTrigger value="weekly">Weekly</TabsTrigger>
          </TabsList>
        </Tabs>
      </FrameHeader>
      <FramePanel className="space-y-4">
        {chartData.length === 0 ? (
          <Empty className="py-10">
            <EmptyHeader>
              <Illustration
                name="banking-reconciliation-empty"
                size="sm"
                fallback={
                  <EmptyMedia variant="icon">
                    <LandmarkIcon />
                  </EmptyMedia>
                }
              />
              <EmptyTitle>No cash movement yet</EmptyTitle>
              <EmptyDescription>
                Post receipts, payments, or opening cash balances to plot
                real-time inflow and outflow.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                size="sm"
                variant="secondary"
                render={<Link href={hrefFor("/vouchers/new?type=receipt")} />}
              >
                <PlusIcon />
                Record receipt
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-surface-secondary/60 px-3.5 py-2.5">
                <div className="text-xs text-muted-foreground">Total in</div>
                <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                  <Money value={totals.inflow} alignRight={false} />
                </div>
              </div>
              <div className="rounded-xl bg-surface-secondary/60 px-3.5 py-2.5">
                <div className="text-xs text-muted-foreground">Total out</div>
                <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                  <Money value={totals.outflow} alignRight={false} />
                </div>
              </div>
              <div className="rounded-xl bg-surface-secondary/60 px-3.5 py-2.5">
                <div className="text-xs text-muted-foreground">Net cash</div>
                <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                  <Money value={totals.net} alignRight={false} negativeDanger />
                </div>
              </div>
            </div>
            <ChartContainer
              className="aspect-auto h-60 w-full"
              config={CASH_CHART_CONFIG}
            >
              <AreaChart
                accessibilityLayer
                data={chartData}
                margin={{ left: 0, right: 8, top: 8 }}
              >
                <CartesianGrid vertical={false} />
                <XAxis
                  axisLine={false}
                  dataKey="label"
                  tickLine={false}
                  tickMargin={8}
                />
                <YAxis axisLine={false} tickLine={false} width={48} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Area
                  dataKey="inflow"
                  fill="var(--color-inflow)"
                  fillOpacity={0.14}
                  isAnimationActive={effects.chartAnimations}
                  stroke="var(--color-inflow)"
                  strokeWidth={2}
                  type="monotone"
                />
                <Area
                  dataKey="outflow"
                  fill="var(--color-outflow)"
                  fillOpacity={0.1}
                  isAnimationActive={effects.chartAnimations}
                  stroke="var(--color-outflow)"
                  strokeWidth={2}
                  type="monotone"
                />
                <Area
                  dataKey="net"
                  fill="var(--color-net)"
                  fillOpacity={0.05}
                  isAnimationActive={effects.chartAnimations}
                  stroke="var(--color-net)"
                  strokeDasharray="4 3"
                  strokeWidth={1.75}
                  type="monotone"
                />
                <ChartLegend content={<ChartLegendContent />} />
              </AreaChart>
            </ChartContainer>
          </>
        )}
      </FramePanel>
    </Frame>
  );
}

function ReceivablesPayablesDonutCard({
  dashboardData,
}: {
  dashboardData: DashboardData;
}) {
  const hrefFor = useCompanyHref();
  const effects = useEffectsMode();
  const pieData = React.useMemo(() => {
    const arTotal = new Decimal(dashboardData.receivablesSummary.total || "0");
    const apTotal = new Decimal(dashboardData.payablesSummary.total || "0");
    const combinedTotal = arTotal.plus(apTotal);
    if (combinedTotal.isZero()) return [];
    return [
      {
        name: "receivables",
        label: "Receivables (AR)",
        value: arTotal.toDecimalPlaces(2).toNumber(),
        fill: "var(--color-receivables)",
      },
      {
        name: "payables",
        label: "Payables (AP)",
        value: apTotal.toDecimalPlaces(2).toNumber(),
        fill: "var(--color-payables)",
      },
    ];
  }, [
    dashboardData.receivablesSummary.total,
    dashboardData.payablesSummary.total,
  ]);

  return (
    <Frame className="h-full">
      <FrameHeader className="flex-row items-start justify-between gap-3">
        <div className="space-y-1">
          <FrameTitle>Receivables &amp; Payables</FrameTitle>
          <FrameDescription>Open AR vs AP and aging buckets</FrameDescription>
        </div>
        <Button
          variant="secondary"
          size="sm"
          render={<Link href={hrefFor("/reminders")} />}
        >
          <SendIcon />
          Send reminders
        </Button>
      </FrameHeader>
      <FramePanel className="space-y-4">
        {pieData.length === 0 ? (
          <Empty className="py-10">
            <EmptyHeader>
              <Illustration name="reports-outstandings-empty" size="sm" />
              <EmptyTitle>No open party balances</EmptyTitle>
              <EmptyDescription>
                Customer receivables and supplier payables appear here once
                credit invoices or bills are posted.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                size="sm"
                variant="secondary"
                render={<Link href={hrefFor("/vouchers/new?type=sales")} />}
              >
                <PlusIcon />
                Create invoice
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-surface-secondary/60 px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs text-muted-foreground">
                    Customers owe
                  </span>
                  <Badge variant="info-light">AR</Badge>
                </div>
                <div className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                  <Money
                    value={dashboardData.receivablesSummary.total}
                    alignRight={false}
                  />
                </div>
              </div>
              <div className="rounded-xl bg-surface-secondary/60 px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs text-muted-foreground">
                    Suppliers due
                  </span>
                  <Badge variant="warning-light">AP</Badge>
                </div>
                <div className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                  <Money
                    value={dashboardData.payablesSummary.total}
                    alignRight={false}
                  />
                </div>
              </div>
            </div>

            <ChartContainer
              className="aspect-auto h-44 w-full"
              config={AR_AP_CHART_CONFIG}
            >
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                <Pie
                  data={pieData}
                  dataKey="value"
                  innerRadius={48}
                  isAnimationActive={effects.chartAnimations}
                  nameKey="name"
                  outerRadius={72}
                  paddingAngle={2}
                >
                  {pieData.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Pie>
                <ChartLegend content={<ChartLegendContent nameKey="name" />} />
              </PieChart>
            </ChartContainer>

            <div className="space-y-1.5 border-t border-border pt-3">
              <div className="text-xs font-medium text-muted-foreground">
                Receivables aging breakdown
              </div>
              <div className="grid grid-cols-5 gap-1.5 text-center">
                {AGEING_LABELS.map((bucket) => (
                  <div
                    key={bucket.key}
                    className="rounded-md bg-surface-secondary/50 px-1.5 py-1.5"
                  >
                    <div className="text-xs text-muted-foreground">
                      {bucket.label}
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-foreground tabular-nums">
                      <Money
                        value={
                          dashboardData.receivablesSummary.byBucket[bucket.key]
                        }
                        alignRight={false}
                        compact
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </FramePanel>
    </Frame>
  );
}

function GstLiabilityChartCard({
  gstLiability,
}: {
  gstLiability: GstLiabilityPoint[];
}) {
  const hrefFor = useCompanyHref();
  const effects = useEffectsMode();
  const chartData = React.useMemo(
    () =>
      gstLiability.map((row) => ({
        label: row.label,
        outputTax: decNum(row.outputTax),
        inputItc: decNum(row.inputItc),
        netPayable: decNum(row.netPayable),
      })),
    [gstLiability],
  );

  return (
    <Frame className="h-full">
      <FrameHeader className="flex-row items-start justify-between gap-3">
        <div className="space-y-1">
          <FrameTitle>6-Month GST liability</FrameTitle>
          <FrameDescription>
            Output GST vs eligible Input Tax Credit &amp; net payable
          </FrameDescription>
        </div>
        <Button
          variant="tertiary"
          size="sm"
          render={<Link href={hrefFor("/gst")} />}
        >
          GSTR summary
          <ArrowRightIcon />
        </Button>
      </FrameHeader>
      <FramePanel>
        {chartData.length === 0 ? (
          <Empty className="py-10">
            <EmptyHeader>
              <Illustration name="compliance-gst-empty" size="sm" />
              <EmptyTitle>No GST postings yet</EmptyTitle>
              <EmptyDescription>
                Post GST-taxed sales or purchases to track monthly Output Tax,
                Input ITC, and net tax liability.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                size="sm"
                variant="secondary"
                render={<Link href={hrefFor("/gst")} />}
              >
                Open GST center
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <ChartContainer
            className="aspect-auto h-64 w-full"
            config={GST_CHART_CONFIG}
          >
            <BarChart
              accessibilityLayer
              data={chartData}
              margin={{ left: 0, right: 8, top: 8 }}
            >
              <CartesianGrid vertical={false} />
              <XAxis
                axisLine={false}
                dataKey="label"
                tickLine={false}
                tickMargin={8}
              />
              <YAxis axisLine={false} tickLine={false} width={48} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar
                dataKey="outputTax"
                fill="var(--color-outputTax)"
                isAnimationActive={effects.chartAnimations}
                radius={4}
              />
              <Bar
                dataKey="inputItc"
                fill="var(--color-inputItc)"
                isAnimationActive={effects.chartAnimations}
                radius={4}
              />
              <Bar
                dataKey="netPayable"
                fill="var(--color-netPayable)"
                isAnimationActive={effects.chartAnimations}
                radius={4}
              />
              <ChartLegend content={<ChartLegendContent />} />
            </BarChart>
          </ChartContainer>
        )}
      </FramePanel>
    </Frame>
  );
}

function ProfitAndHealthCard({
  dashboardData,
}: {
  dashboardData: DashboardData;
}) {
  const { profitFlow, healthRatios } = dashboardData;
  const incomeDec = new Decimal(profitFlow.totalIncome || "0");
  const directDec = new Decimal(profitFlow.directCosts || "0");
  const indirectDec = new Decimal(profitFlow.indirectExpenses || "0");
  const netDec = new Decimal(profitFlow.netProfit || "0");

  const barScaleBase = Decimal.max(
    incomeDec,
    directDec.plus(indirectDec),
    new Decimal(1),
  );
  const directShare = directDec
    .div(barScaleBase)
    .times(100)
    .clamp(0, 100)
    .toNumber();
  const indirectShare = indirectDec
    .div(barScaleBase)
    .times(100)
    .clamp(0, 100)
    .toNumber();

  const profitMarginClamp = Decimal.max(
    0,
    Decimal.min(100, new Decimal(healthRatios.netProfitMarginPercent || "0")),
  ).toNumber();
  const collectionClamp = Decimal.max(
    0,
    Decimal.min(100, new Decimal(healthRatios.collectionHealthPercent || "0")),
  ).toNumber();
  const itcClamp = Decimal.max(
    0,
    Decimal.min(100, new Decimal(healthRatios.itcCoveragePercent || "0")),
  ).toNumber();

  return (
    <Frame className="h-full">
      <FrameHeader className="flex-row items-start justify-between gap-3">
        <div className="space-y-1">
          <FrameTitle>Profit flow &amp; business health</FrameTitle>
          <FrameDescription>
            Income → Direct Costs → Indirect Expenses → Net Margin
          </FrameDescription>
        </div>
        <Badge
          variant={profitFlow.isProfit ? "success-light" : "destructive-light"}
        >
          {profitFlow.isProfit ? "Net Profit" : "Net Loss"}
        </Badge>
      </FrameHeader>
      <FramePanel className="space-y-5">
        {/* Profit Flow Cascade */}
        <div className="grid grid-cols-2 gap-3 @2xl/main:grid-cols-4">
          <div className="rounded-xl bg-surface-secondary/60 px-3.5 py-2.5">
            <div className="text-xs text-muted-foreground">Income</div>
            <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
              <Money
                value={profitFlow.totalIncome}
                alignRight={false}
                compact
              />
            </div>
          </div>
          <div className="rounded-xl bg-surface-secondary/60 px-3.5 py-2.5">
            <div className="text-xs text-muted-foreground">Direct costs</div>
            <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
              <Money
                value={profitFlow.directCosts}
                alignRight={false}
                compact
              />
            </div>
          </div>
          <div className="rounded-xl bg-surface-secondary/60 px-3.5 py-2.5">
            <div className="text-xs text-muted-foreground">Indirect exp</div>
            <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
              <Money
                value={profitFlow.indirectExpenses}
                alignRight={false}
                compact
              />
            </div>
          </div>
          <div className="rounded-xl bg-surface-secondary/60 px-3.5 py-2.5">
            <div className="text-xs text-muted-foreground">
              {profitFlow.isProfit ? "Net profit" : "Net loss"}
            </div>
            <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
              <Money
                value={netDec.abs().toFixed(2)}
                alignRight={false}
                compact
              />
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Cost absorption against income</span>
            <span className="tabular-nums">
              {directShare.toFixed(0)}% direct · {indirectShare.toFixed(0)}%
              indirect
            </span>
          </div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-bar-stale">
            <div className="bg-chart-2" style={{ width: `${directShare}%` }} />
            <div
              className="bg-chart-4"
              style={{ width: `${indirectShare}%` }}
            />
          </div>
        </div>

        {/* 3 Computed Health Ratios */}
        <div className="space-y-3 border-t border-border pt-3">
          <Meter value={profitMarginClamp} max={100}>
            <div className="flex items-center justify-between gap-2">
              <MeterLabel className="text-xs">Net profit margin</MeterLabel>
              <MeterValue className="text-xs">
                {() => `${healthRatios.netProfitMarginPercent}%`}
              </MeterValue>
            </div>
            <MeterTrack className="rounded-full">
              <MeterIndicator className="bg-chart-3" />
            </MeterTrack>
          </Meter>

          <Meter value={collectionClamp} max={100}>
            <div className="flex items-center justify-between gap-2">
              <MeterLabel className="text-xs">
                Receivable collection health
              </MeterLabel>
              <MeterValue className="text-xs">
                {() => `${healthRatios.collectionHealthPercent}%`}
              </MeterValue>
            </div>
            <MeterTrack className="rounded-full">
              <MeterIndicator className="bg-chart-1" />
            </MeterTrack>
          </Meter>

          <Meter value={itcClamp} max={100}>
            <div className="flex items-center justify-between gap-2">
              <MeterLabel className="text-xs">
                ITC coverage (Input / Output GST)
              </MeterLabel>
              <MeterValue className="text-xs">
                {() => `${healthRatios.itcCoveragePercent}%`}
              </MeterValue>
            </div>
            <MeterTrack className="rounded-full">
              <MeterIndicator className="bg-chart-5" />
            </MeterTrack>
          </Meter>
        </div>
      </FramePanel>
    </Frame>
  );
}

type VoucherGridRow =
  | {
      kind: "recent";
      id: string;
      voucherNumber: string;
      subtitle: string;
      partyName: string;
      date: string;
      amount: string;
      status: RecentEntryRow["status"];
      href: string;
    }
  | {
      kind: "overdue";
      id: string;
      voucherNumber: string;
      subtitle: string;
      partyName: string;
      date: string;
      amount: string;
      status: "overdue";
      href: string;
    };

function statusVariant(
  status: RecentEntryRow["status"] | "overdue",
):
  | "success-light"
  | "warning-light"
  | "destructive-light"
  | "info-light"
  | "outline" {
  switch (status) {
    case "posted":
      return "success-light";
    case "draft":
      return "info-light";
    case "overdue":
      return "destructive-light";
    case "reversed":
    case "amended":
      return "warning-light";
    default:
      return "outline";
  }
}

function VouchersCommandGrid({
  recent,
  overdue,
  initialTab,
}: {
  recent: RecentEntryRow[];
  overdue: OverdueInvoiceRow[];
  initialTab?: "recent" | "overdue";
}) {
  const hrefFor = useCompanyHref();
  const [tab, setTab] = React.useState<"recent" | "overdue">(
    initialTab ??
      (overdue.length > 0 && recent.length === 0 ? "overdue" : "recent"),
  );

  const rows: VoucherGridRow[] = React.useMemo(() => {
    if (tab === "overdue") {
      return overdue.map((item) => ({
        kind: "overdue",
        id: item.voucherId,
        voucherNumber: item.voucherNumber,
        subtitle: item.daysLate > 0 ? `${item.daysLate}d overdue` : "Due today",
        partyName: item.partyName,
        date: item.dueDate ?? item.date,
        amount: item.outstanding || item.amount,
        status: "overdue",
        href: hrefFor(`/vouchers/${item.voucherId}`),
      }));
    }
    return recent.map((item) => ({
      kind: "recent",
      id: item.voucherId,
      voucherNumber: item.voucherNumber,
      subtitle: formatVoucherType(item.voucherType, "ca_pro"),
      partyName: item.partyName ?? "Direct ledger entry",
      date: item.date,
      amount: item.amount,
      status: item.status,
      href: hrefFor(`/vouchers/${item.voucherId}`),
    }));
  }, [tab, recent, overdue, hrefFor]);

  const columns = React.useMemo<DataTableColumn<VoucherGridRow>[]>(
    () => [
      {
        id: "voucherNumber",
        header: "Voucher #",
        dataType: "reference",
        sortable: true,
        sortValue: (row) => row.voucherNumber,
        cell: (row) => (
          <div className="flex flex-col">
            <ReferenceCell
              href={row.href}
              variant="inline"
              label={`Open voucher ${row.voucherNumber}`}
            >
              <span className="tabular-nums">{row.voucherNumber}</span>
            </ReferenceCell>
            <span className="text-xs text-muted-foreground">
              {row.subtitle}
            </span>
          </div>
        ),
      },
      {
        id: "partyName",
        header: "Party / Account",
        dataType: "party",
        sortable: true,
        sortValue: (row) => row.partyName,
        cell: (row) => (
          <span className="text-sm text-foreground">{row.partyName}</span>
        ),
      },
      {
        id: "date",
        header: tab === "overdue" ? "Due Date" : "Date",
        dataType: "date",
        sortable: true,
        sortValue: (row) => row.date,
        cell: (row) => <DateText value={row.date} />,
      },
      {
        id: "amount",
        header: "Amount",
        dataType: "currency",
        align: "right",
        sortable: true,
        sortValue: (row) => row.amount || "0",
        cell: (row) => (
          <span className="font-medium tabular-nums">
            <Money value={row.amount} />
          </span>
        ),
      },
      {
        id: "status",
        header: "Status",
        dataType: "status",
        sortable: true,
        sortValue: (row) => row.status,
        cell: (row) => (
          <Badge variant={statusVariant(row.status)}>
            {row.status === "overdue"
              ? "Overdue"
              : row.status.charAt(0).toUpperCase() + row.status.slice(1)}
          </Badge>
        ),
      },
      {
        id: "actions",
        header: <span className="sr-only">Open</span>,
        align: "right",
        width: 84,
        cell: (row) => (
          <div className="text-right">
            <Button
              size="sm"
              shape="control"
              variant="secondary"
              render={<Link href={row.href} />}
            >
              Open
            </Button>
          </div>
        ),
      },
    ],
    [tab],
  );

  return (
    <Frame className="h-full">
      <FrameHeader className="flex-row flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <FrameTitle>Recent &amp; overdue vouchers</FrameTitle>
          <FrameDescription>
            Live postings and pending receivables from your company ledger
          </FrameDescription>
        </div>
        <div className="flex items-center gap-2">
          <Tabs
            value={tab}
            onValueChange={(next) => {
              if (next === "recent" || next === "overdue") setTab(next);
            }}
          >
            <TabsList>
              <TabsTrigger value="recent">Recent ({recent.length})</TabsTrigger>
              <TabsTrigger value="overdue">
                Overdue ({overdue.length})
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <Button
            variant="tertiary"
            size="sm"
            render={<Link href={hrefFor("/vouchers")} />}
          >
            View all
            <ArrowRightIcon />
          </Button>
        </div>
      </FrameHeader>
      <FramePanel padding="none" className="overflow-hidden">
        {rows.length === 0 ? (
          <Empty className="py-10">
            <EmptyHeader>
              <Illustration
                name={
                  tab === "overdue"
                    ? "sales-bills-settled"
                    : "sales-invoices-empty"
                }
                size="sm"
              />
              <EmptyTitle>
                {tab === "overdue"
                  ? "No overdue customer invoices"
                  : "No vouchers recorded yet"}
              </EmptyTitle>
              <EmptyDescription>
                {tab === "overdue"
                  ? "All customer bills are settled or within due terms."
                  : "Create your first GST sales invoice, purchase bill, or journal voucher."}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                size="sm"
                variant="secondary"
                render={<Link href={hrefFor("/vouchers/new?type=sales")} />}
              >
                <PlusIcon />
                Create invoice
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            getRowId={(row) => `${row.kind}-${row.id}`}
            embedded
            density="comfortable"
          />
        )}
      </FramePanel>
    </Frame>
  );
}

export function HomeView({
  companyName,
  userName,
  userRole,
  trialDaysLeft: _trialDaysLeft,
  dashboardData,
  checklist = [],
  initialCanvasState,
  initialMyDayTasks: _initialMyDayTasks = [],
  initialQuickFixes,
  canWriteWorkTasks: _canWriteWorkTasks = true,
  isLoading = false,
  loadError = null,
  onRetry,
}: HomeViewProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const { ask } = useAiPanel();
  const shell = useOptionalShell();
  const effects = useEffectsMode();
  const cpcEnabled = shell?.cpcEnabled ?? false;
  const canEdit = (userRole ?? "owner") !== "viewer";
  const [timeGreeting, setTimeGreeting] = React.useState("Welcome");
  const [showEmptyCanvas, setShowEmptyCanvas] = React.useState(false);

  React.useEffect(() => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 9) setTimeGreeting("Fresh dawn");
    else if (hour >= 9 && hour < 12) setTimeGreeting("Bright morning");
    else if (hour >= 12 && hour < 17) setTimeGreeting("Steady day");
    else if (hour >= 17 && hour < 21) setTimeGreeting("Warm evening");
    else setTimeGreeting("Quiet night");
  }, []);

  const fallbackCanvasState = React.useMemo<HomeCanvasState>(
    () => ({
      presetKey: "owner",
      cards: buildPresetLayout("owner"),
      customCards: [],
      pendingApprovals: [],
      inventoryAlerts: [],
    }),
    [],
  );
  const [cpcWidgets, setCpcWidgets] =
    React.useState<CpcDashboardWidgets | null>(null);

  React.useEffect(() => {
    if (!cpcEnabled) {
      setCpcWidgets(null);
      return;
    }
    let cancelled = false;
    void getCpcDashboardWidgetsAction().then((res) => {
      if (!cancelled && res.ok && res.data.enabled) {
        setCpcWidgets(res.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [cpcEnabled]);

  const handleSendPrompt = React.useCallback(
    (textToSend: string) => {
      const q = textToSend.trim();
      if (!q) return;
      ask(q);
    },
    [ask],
  );

  const setupTasks: SetupTask[] = React.useMemo(() => {
    const itemsCheck = checklist.find((c) => c.key === "items")?.done ?? false;
    const partiesCheck =
      checklist.find((c) => c.key === "parties")?.done ??
      dashboardData.topCustomers.length > 0;
    const saleCheck =
      (checklist.find((c) => c.key === "sale")?.done ?? false) ||
      dashboardData.recent.some((r) => r.voucherType === "sales");
    const bankCheck = checklist.find((c) => c.key === "bank")?.done ?? false;
    const gstCheck = checklist.find((c) => c.key === "gst")?.done ?? false;

    return [
      {
        id: "item",
        title: "Add your first item or service",
        subtitle: "Track inventory, prices, units, and GST tax rates.",
        description:
          "Add items or services you buy and sell. Coridawn automatically computes your stock valuation, warns on low stock, and populates tax slabs in sales and purchases.",
        primaryAction: {
          label: "Add item",
          href: "/items/new",
        },
        secondaryAction: {
          label: "Import from spreadsheet",
          href: "/import",
        },
        icon: PackageIcon,
        accentColor: "text-foreground",
        moduleId: "inventory",
        illustration: "inventory-items-empty",
        benefitTag: "HSN & stock",
        serverDone: itemsCheck,
      },
      {
        id: "sale",
        title: "Issue a GST sales invoice",
        subtitle:
          "Bill customers with automatic CGST, SGST, IGST calculations.",
        description:
          "Issue a GST-compliant tax invoice. Our engine automatically calculates taxes based on customer location, generates UPI payment QR code, and updates books.",
        primaryAction: {
          label: "Create invoice",
          href: "/vouchers/new?type=sales",
        },
        secondaryAction: {
          label: "View sales register",
          href: "/vouchers?type=sales",
        },
        icon: SalesIcon,
        accentColor: "text-brand",
        moduleId: "sales",
        illustration: "sales-invoices-empty",
        benefitTag: "Auto GST & UPI",
        serverDone: saleCheck,
      },
      {
        id: "parties",
        title: "Add customers & suppliers",
        subtitle: "Maintain party accounts, GSTINs, and credit terms.",
        description:
          "Keep complete customer and vendor profiles with verified GSTIN, state code, credit limits, and contact details for automated payment reminders.",
        primaryAction: {
          label: "Add customer or party",
          href: "/parties",
        },
        secondaryAction: {
          label: "Import contacts",
          href: "/import",
        },
        icon: UsersIcon,
        accentColor: "text-ai",
        moduleId: "parties",
        illustration: "parties-empty",
        benefitTag: "GSTIN & dues",
        serverDone: partiesCheck,
      },
      {
        id: "gst",
        title: "Configure GST & business details",
        subtitle: "State code, invoice prefix, and tax categories.",
        description:
          "Ensure your 15-digit GSTIN, state code, registered business name, and invoice numbering sequence are verified for compliant GSTR-1, GSTR-3B, and e-invoicing.",
        primaryAction: {
          label: "Configure GST",
          href: "/gst/settings",
        },
        secondaryAction: {
          label: "Company settings",
          href: "/settings",
        },
        icon: TaxesIcon,
        accentColor: "text-success",
        moduleId: "gst",
        illustration: "compliance-gst-empty",
        benefitTag: "GSTR-1 & 3B",
        serverDone: gstCheck,
      },
      {
        id: "banking",
        title: "Set up bank account & UPI",
        subtitle: "Receive payments and reconcile bank transactions.",
        description:
          "Add your bank account details and UPI VPA. Payment links and QR codes print automatically on customer invoices for instant receivables collection.",
        primaryAction: {
          label: "Configure banking",
          href: "/banking",
        },
        secondaryAction: {
          label: "Import bank statement",
          href: "/banking",
        },
        icon: LandmarkIcon,
        accentColor: "text-interactive",
        moduleId: "banking",
        illustration: "banking-reconciliation-empty",
        benefitTag: "UPI & bank sync",
        serverDone: bankCheck,
      },
    ];
  }, [checklist, dashboardData.topCustomers.length, dashboardData.recent]);

  const completedSetupCount = setupTasks.filter((t) => t.serverDone).length;
  const totalSetupCount = setupTasks.length;

  useAssistantPageContext({
    pathname: "/",
    pageTitle: "Home",
    module: "home",
    activeEntity: { kind: "business", name: companyName },
    visibleSummary: {
      checklistDone: `${completedSetupCount}/${totalSetupCount}`,
      recentEntries: dashboardData.recent.length,
    },
  });

  const [focusNextStepNonce, setFocusNextStepNonce] = React.useState(0);
  const quickFixCount = initialQuickFixes?.totalRecordsNeedingAttention ?? 0;

  const handleOpenQuickFix = React.useCallback(() => {
    router.push(hrefFor("/work"));
  }, [router, hrefFor]);

  const handleOpenSetup = React.useCallback(() => {
    setFocusNextStepNonce((n) => n + 1);
    document.getElementById("home-setup-section")?.scrollIntoView({
      behavior: effects.basicTransitions ? "smooth" : "auto",
      block: "start",
    });
  }, [effects.basicTransitions]);
  const hasLiveActivity =
    dashboardData.recent.length > 0 ||
    new Decimal(dashboardData.payablesSummary.total || "0").gt(0) ||
    new Decimal(dashboardData.receivablesSummary.total || "0").gt(0) ||
    completedSetupCount >= totalSetupCount;

  const salesKpi = dashboardData.kpis.find((k) => k.key === "sales");
  const expensesKpi = dashboardData.kpis.find((k) => k.key === "expenses");
  const overdueTotal = dashboardData.overdue.reduce((acc, row) => {
    try {
      return acc.plus(new Decimal(row.outstanding || row.amount || "0"));
    } catch {
      return acc;
    }
  }, new Decimal(0));

  const renderBuiltinSlot = React.useCallback(
    (key: BuiltinCardKey): React.ReactNode => {
      switch (key) {
        case "kpi_sales":
          return (
            <Frame className="h-full">
              <FramePanel className="flex h-full flex-col justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Sales recorded
                </span>
                <div className="text-lg font-semibold text-foreground tabular-nums">
                  <Money value={salesKpi?.value ?? "0.00"} alignRight={false} />
                </div>
                <Link
                  href={hrefFor("/reports/sales-register")}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  Sales register
                  <ArrowRightIcon className="size-3" />
                </Link>
              </FramePanel>
            </Frame>
          );

        case "kpi_purchases":
          return (
            <Frame className="h-full">
              <FramePanel className="flex h-full flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    Purchases &amp; expenses
                  </span>
                  <Badge variant="outline">Period</Badge>
                </div>
                <div className="text-lg font-semibold text-foreground tabular-nums">
                  <Money
                    value={
                      expensesKpi?.value ??
                      dashboardData.profitFlow.directCosts ??
                      "0.00"
                    }
                    alignRight={false}
                  />
                </div>
                <Link
                  href={hrefFor("/reports/purchase-register")}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  Purchase register
                  <ArrowRightIcon className="size-3" />
                </Link>
              </FramePanel>
            </Frame>
          );

        case "kpi_receivables":
          return (
            <Frame className="h-full">
              <FramePanel className="flex h-full flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    Receivables &amp; overdue
                  </span>
                  <Badge
                    variant={
                      overdueTotal.gt(0) ? "warning-light" : "success-light"
                    }
                  >
                    {overdueTotal.gt(0)
                      ? `${dashboardData.overdue.length} overdue`
                      : "On time"}
                  </Badge>
                </div>
                <div className="text-lg font-semibold text-foreground tabular-nums">
                  <Money
                    value={dashboardData.receivablesSummary.total}
                    alignRight={false}
                  />
                </div>
                <Link
                  href={hrefFor("/reports/receivables")}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  Overdue:{" "}
                  <Money value={overdueTotal.toFixed(2)} alignRight={false} />
                </Link>
              </FramePanel>
            </Frame>
          );

        case "kpi_net_profit":
          return (
            <Frame className="h-full">
              <FramePanel className="flex h-full flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    Net profit / loss
                  </span>
                  <Badge
                    variant={
                      dashboardData.profitFlow.isProfit
                        ? "success-light"
                        : "destructive-light"
                    }
                  >
                    {dashboardData.profitFlow.isProfit ? "Profit" : "Loss"}
                  </Badge>
                </div>
                <div className="text-lg font-semibold text-foreground tabular-nums">
                  <Money
                    value={dashboardData.profitFlow.netProfit}
                    alignRight={false}
                    negativeDanger
                  />
                </div>
                <Link
                  href={hrefFor("/reports/profit-loss")}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  Profit &amp; Loss
                  <ArrowRightIcon className="size-3" />
                </Link>
              </FramePanel>
            </Frame>
          );

        case "cash_flow_trend":
          return (
            <CashFlowAnalyticsCard
              weekly={dashboardData.cashFlowWeekly}
              monthly={dashboardData.cashFlowMonthly}
            />
          );

        case "receivables_payables_mix":
          return <ReceivablesPayablesDonutCard dashboardData={dashboardData} />;

        case "gst_liability_6m":
          return (
            <GstLiabilityChartCard gstLiability={dashboardData.gstLiability} />
          );

        case "profit_and_health":
          return <ProfitAndHealthCard dashboardData={dashboardData} />;

        case "top_customers":
          return (
            <Frame className="h-full">
              <FrameHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <FrameTitle>Top 5 customers</FrameTitle>
                  <FrameDescription>
                    Revenue and open dues in current period
                  </FrameDescription>
                </div>
                <Button
                  size="sm"
                  variant="tertiary"
                  render={<Link href={hrefFor("/reports/receivables")} />}
                >
                  Receivables
                  <ArrowRightIcon className="size-3" />
                </Button>
              </FrameHeader>
              <FramePanel className="flex flex-col gap-2">
                {dashboardData.topCustomers.length === 0 ? (
                  <span className="text-xs text-muted-foreground">
                    No customer sales recorded in this period.
                  </span>
                ) : (
                  dashboardData.topCustomers.slice(0, 5).map((cust) => (
                    <div
                      key={cust.accountId}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate font-medium text-foreground">
                        {cust.name}
                      </span>
                      <div className="flex shrink-0 items-center gap-2 tabular-nums">
                        <span className="font-semibold text-foreground">
                          <Money value={cust.revenue} alignRight />
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </FramePanel>
            </Frame>
          );

        case "expense_breakdown":
          return (
            <Frame className="h-full">
              <FrameHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <FrameTitle>Expense breakdown</FrameTitle>
                  <FrameDescription>
                    Highest operating spend categories
                  </FrameDescription>
                </div>
                <Button
                  size="sm"
                  variant="tertiary"
                  render={<Link href={hrefFor("/reports/profit-loss")} />}
                >
                  P&amp;L
                  <ArrowRightIcon className="size-3" />
                </Button>
              </FrameHeader>
              <FramePanel className="flex flex-col gap-2">
                {dashboardData.expenses.length === 0 ? (
                  <span className="text-xs text-muted-foreground">
                    No expenses recorded in this period.
                  </span>
                ) : (
                  dashboardData.expenses.slice(0, 6).map((item) => (
                    <div
                      key={item.accountName}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate font-medium text-foreground">
                        {item.accountName}
                      </span>
                      <span className="shrink-0 font-semibold text-foreground tabular-nums">
                        <Money value={item.amount} alignRight />
                      </span>
                    </div>
                  ))
                )}
              </FramePanel>
            </Frame>
          );

        case "recent_vouchers":
          return (
            <VouchersCommandGrid
              recent={dashboardData.recent}
              overdue={dashboardData.overdue}
              initialTab="recent"
            />
          );

        case "overdue_invoices":
          return (
            <Frame className="h-full">
              <FrameHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <FrameTitle>Overdue invoices</FrameTitle>
                  <FrameDescription>
                    Receivables past due date requiring follow-up
                  </FrameDescription>
                </div>
                <Button
                  size="sm"
                  variant="tertiary"
                  render={<Link href={hrefFor("/reports/receivables")} />}
                >
                  Ageing
                  <ArrowRightIcon className="size-3" />
                </Button>
              </FrameHeader>
              <FramePanel className="flex flex-col gap-2">
                {dashboardData.overdue.length === 0 ? (
                  <span className="text-xs text-muted-foreground">
                    All customer bills are settled or within due terms.
                  </span>
                ) : (
                  dashboardData.overdue.slice(0, 6).map((row) => (
                    <div
                      key={row.voucherId}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <Link
                        href={hrefFor(`/vouchers/${row.voucherId}`)}
                        className="truncate font-medium text-foreground hover:underline"
                      >
                        {row.voucherNumber} · {row.partyName}
                      </Link>
                      <div className="flex shrink-0 items-center gap-2 tabular-nums">
                        <Badge variant="destructive-light">
                          {row.daysLate > 0 ? `${row.daysLate}d` : "Due"}
                        </Badge>
                        <span className="font-semibold text-foreground">
                          <Money
                            value={row.outstanding || row.amount}
                            alignRight={false}
                          />
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </FramePanel>
            </Frame>
          );

        case "top_profit_centres":
          return (
            <Frame className="h-full">
              <FrameHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <FrameTitle>Top profit centres</FrameTitle>
                  <FrameDescription>
                    Net profitability (
                    {cpcWidgets?.fromDate ?? dashboardData.period.from} to{" "}
                    {cpcWidgets?.toDate ?? dashboardData.period.to})
                  </FrameDescription>
                </div>
                <Button
                  size="sm"
                  variant="tertiary"
                  render={<Link href={hrefFor("/reports/pc-comparison")} />}
                >
                  Compare branches
                  <ArrowRightIcon className="size-3" />
                </Button>
              </FrameHeader>
              <FramePanel className="flex flex-col gap-2">
                {!cpcWidgets || cpcWidgets.topProfitCentres.length === 0 ? (
                  <span className="text-xs text-muted-foreground">
                    No profit centre transactions posted yet.
                  </span>
                ) : (
                  cpcWidgets.topProfitCentres.map((pc) => (
                    <div
                      key={pc.id}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <Link
                        href={hrefFor(
                          `/reports/pc-breakup?profitCentreId=${pc.id}`,
                        )}
                        className="truncate font-medium text-foreground hover:underline"
                      >
                        {pc.name}
                      </Link>
                      <div className="flex shrink-0 items-center gap-2 tabular-nums">
                        <span className="text-muted-foreground">
                          {pc.marginPercent}% margin
                        </span>
                        <span className="font-semibold text-foreground">
                          <Money value={pc.netProfit} alignRight />
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </FramePanel>
            </Frame>
          );

        case "top_cost_centres":
          return (
            <Frame className="h-full">
              <FrameHeader className="flex flex-row items-center justify-between gap-2">
                <div>
                  <FrameTitle>Top cost centres by spend</FrameTitle>
                  <FrameDescription>
                    Share of tracked operating costs
                  </FrameDescription>
                </div>
                <Button
                  size="sm"
                  variant="tertiary"
                  render={<Link href={hrefFor("/reports/cc-summary")} />}
                >
                  Cost summary
                  <ArrowRightIcon className="size-3" />
                </Button>
              </FrameHeader>
              <FramePanel className="flex flex-col gap-2">
                {!cpcWidgets || cpcWidgets.topCostCentres.length === 0 ? (
                  <span className="text-xs text-muted-foreground">
                    No cost centre expenses allocated yet.
                  </span>
                ) : (
                  cpcWidgets.topCostCentres.map((cc) => (
                    <div
                      key={cc.id}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <Link
                        href={hrefFor(
                          `/reports/cc-voucher-register?costCentreId=${cc.id}`,
                        )}
                        className="truncate font-medium text-foreground hover:underline"
                      >
                        {cc.name}
                      </Link>
                      <div className="flex shrink-0 items-center gap-2 tabular-nums">
                        <span className="text-muted-foreground">
                          {cc.sharePercent}%
                        </span>
                        <span className="font-semibold text-foreground">
                          <Money value={cc.expense} alignRight />
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </FramePanel>
            </Frame>
          );

        case "pending_approvals":
        case "inventory_alerts":
        default:
          return null;
      }
    },
    [salesKpi, expensesKpi, overdueTotal, dashboardData, cpcWidgets, hrefFor],
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-8 pb-8 cd-scroll-pb sm:px-6 sm:pt-12">
      {/* 1. Centered Hero & Scout Command Stage */}
      <div className="flex w-full flex-col items-center gap-5 pt-4 pb-6 sm:pt-6 sm:pb-10">
        <header className="cd-stagger flex w-full flex-col items-center gap-1.5 text-center">
          <p className="text-sm font-normal text-muted-foreground sm:text-base">
            {timeGreeting},{" "}
            <span className="font-medium text-primary">{userName}</span>
          </p>

          <h1 className="text-title font-semibold leading-tight tracking-tight text-foreground sm:text-kpi">
            {hasLiveActivity ? (
              <>
                <RenameCompanyTitle
                  companyName={companyName}
                  canEdit={canEdit}
                />{" "}
                Workspace
              </>
            ) : (
              <>
                Let&apos;s set up{" "}
                <RenameCompanyTitle
                  companyName={companyName}
                  canEdit={canEdit}
                />
              </>
            )}
          </h1>
        </header>

        {/* Centered Scout Command Stage + Integrated Quick-Action Bar */}
        <div className="flex w-full justify-center">
          <ScoutCommandStage
            companyName={companyName}
            isFreshWorkspace={!hasLiveActivity}
            dashboardData={dashboardData}
            quickFixCount={quickFixCount}
            completedSetupCount={completedSetupCount}
            totalSetupCount={totalSetupCount}
            onSubmitPrompt={handleSendPrompt}
            onOpenQuickFix={handleOpenQuickFix}
            onOpenSetup={handleOpenSetup}
          />
        </div>
      </div>

      {/* 3. Band 1 — IBM-Precision Financial Pulse Strip */}
      <div className="w-full">
        <LiveBusinessOverviewStrip
          dashboardData={dashboardData}
          hasLiveActivity={hasLiveActivity}
        />
      </div>

      {/* 4. Band 2 — Above-the-Fold 12-Col Asymmetric Bento */}
      <section
        id="home-setup-section"
        aria-label="Workspace setup and launchpad"
        className="grid w-full grid-cols-1 gap-4 lg:grid-cols-12"
      >
        {/* Left lg:col-span-7: Unified Interactive Illustrated Setup Checklist (or Cash Flow once 5/5 done) */}
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-7">
          {completedSetupCount < totalSetupCount ? (
            <HomeBentoSetupCard
              companyName={companyName}
              tasks={setupTasks}
              completedCount={completedSetupCount}
              totalCount={totalSetupCount}
              focusNextStepNonce={focusNextStepNonce}
            />
          ) : (
            <CashFlowAnalyticsCard
              weekly={dashboardData.cashFlowWeekly}
              monthly={dashboardData.cashFlowMonthly}
            />
          )}
        </div>

        {/* Right lg:col-span-5: Coridawn Workspace Launchpad + Statutory GST Pulse */}
        <div className="min-w-0 lg:col-span-5">
          <HomeWorkspaceLaunchpadCard
            dashboardData={dashboardData}
            quickFixCount={quickFixCount}
          />
        </div>
      </section>

      {/* 6. Height-Matched Row: Notifications + Jump back in (scroll-x) | Business Score */}
      <HomeDeskWorkbench sectionId="home-workbench" />

      {/* 7. Compact Shortcuts Pill Strip */}
      <HomeNavigationShortcuts />

      {/* 8. Unified Customizable Financial Canvas (collapsed on fresh workspaces) */}
      {loadError ? (
        <div className="w-full">
          <Alert variant="error">
            <AlertTitle>Unable to load financial analytics</AlertTitle>
            <AlertDescription>{loadError}</AlertDescription>
            <AlertAction>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  if (onRetry) onRetry();
                  else router.refresh();
                }}
              >
                <RefreshCwIcon />
                Retry
              </Button>
            </AlertAction>
          </Alert>
        </div>
      ) : isLoading ? (
        <DashboardLoadingState />
      ) : !hasLiveActivity && !showEmptyCanvas ? (
        <Stack
          accessibilityRole="region"
          accessibilityLabel="Financial analytics canvas"
          direction="inline"
          alignItems="center"
          justifyContent="space-between"
          gap="small-100"
          className="w-full rounded-2xl bg-card px-5 py-4 shadow-container"
        >
          <div className="flex flex-col gap-0.5">
            <h2 className="text-sm font-semibold text-foreground">
              Financial analytics canvas
            </h2>
            <p className="text-caption text-muted-foreground">
              Cash flow, GST liability, ageing, and profit cards populate
              automatically once you record your first voucher.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setShowEmptyCanvas(true)}
          >
            Preview canvas
          </Button>
        </Stack>
      ) : (
        <section
          aria-label="Financial command center"
          className="flex w-full flex-col gap-4"
        >
          <Divider />
          {cpcEnabled && cpcWidgets && cpcWidgets.unallocatedCount > 0 && (
            <Alert variant="warning" data-testid="home-unallocated-alert">
              <AlertTitle>
                {cpcWidgets.unallocatedCount} unallocated{" "}
                {cpcWidgets.unallocatedCount === 1 ? "entry" : "entries"}
              </AlertTitle>
              <AlertDescription>
                P&amp;L postings totalling{" "}
                <span className="font-semibold tabular-nums">
                  <Money
                    value={cpcWidgets.unallocatedAmount}
                    alignRight={false}
                  />
                </span>{" "}
                need a cost centre or profit centre tag.
              </AlertDescription>
              <AlertAction>
                <Button
                  size="sm"
                  variant="secondary"
                  render={<Link href={hrefFor("/reports/needs-allocation")} />}
                >
                  Assign now
                  <ArrowRightIcon />
                </Button>
              </AlertAction>
            </Alert>
          )}

          <QueryContainer containerName="home-canvas" className="w-full">
            <HomeCanvasWorkspace
              companyName={companyName}
              initialState={initialCanvasState ?? fallbackCanvasState}
              dashboardData={dashboardData}
              cpcWidgets={cpcWidgets}
              cpcEnabled={cpcEnabled}
              canEdit={canEdit}
              renderBuiltinSlot={renderBuiltinSlot}
            />
          </QueryContainer>
        </section>
      )}
    </div>
  );
}

function HomeBentoSetupCard({
  companyName,
  tasks,
  completedCount,
  totalCount,
  focusNextStepNonce,
}: {
  companyName: string;
  tasks: SetupTask[];
  completedCount: number;
  totalCount: number;
  focusNextStepNonce: number;
}) {
  const hrefFor = useCompanyHref();
  const firstIncompleteId = React.useMemo(
    () => tasks.find((t) => !t.serverDone)?.id ?? tasks[0]?.id ?? null,
    [tasks],
  );
  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(
    firstIncompleteId,
  );

  React.useEffect(() => {
    if (focusNextStepNonce > 0) {
      setSelectedTaskId(firstIncompleteId);
    }
  }, [focusNextStepNonce, firstIncompleteId]);

  const allDone = completedCount >= totalCount;

  return (
    <div
      data-slot="home-bento-setup-card"
      className="flex h-full flex-col justify-between gap-4 rounded-2xl bg-card p-5 shadow-container"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-heading-sm font-semibold text-foreground">
              Get {companyName} ready
            </h2>
            <Badge variant={allDone ? "success-light" : "info-light"}>
              {completedCount} of {totalCount} done
            </Badge>
          </div>
          <Button
            variant="tertiary"
            size="sm"
            render={<Link href={hrefFor("/import")} />}
          >
            Import Tally / Excel
          </Button>
        </div>

        {/* 5-segment progress bar */}
        <div
          role="progressbar"
          aria-valuenow={completedCount}
          aria-valuemin={0}
          aria-valuemax={totalCount}
          aria-label={`Setup progress: ${completedCount} of ${totalCount} done`}
          className="grid grid-cols-5 gap-1.5"
        >
          {tasks.slice(0, 5).map((task, idx) => (
            <span
              key={task.id}
              data-setup-segment={idx}
              className={cn(
                "h-1.5 rounded-full transition-colors duration-fast",
                task.serverDone
                  ? "bg-primary"
                  : selectedTaskId === task.id
                    ? "bg-primary/35"
                    : "bg-surface-secondary",
              )}
            />
          ))}
        </div>

        {/* Unified interactive illustrated checklist */}
        <div className="flex flex-col gap-1">
          {tasks.map((task, idx) => {
            const isDone = task.serverDone;
            const isSelected = selectedTaskId === task.id;

            return (
              <div key={task.id} className="flex flex-col">
                <Button
                  type="button"
                  variant="tertiary"
                  aria-expanded={isSelected}
                  onClick={() =>
                    setSelectedTaskId((curr) =>
                      curr === task.id ? null : task.id,
                    )
                  }
                  className={cn(
                    "h-auto w-full justify-between gap-3 rounded-xl px-3 py-2.5 text-left font-normal transition-colors [&>span]:w-full [&>span]:justify-between",
                    isSelected
                      ? "bg-shell-bg/80 hover:bg-shell-bg"
                      : "hover:bg-surface-hover/70",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full text-xs tabular-nums",
                        isDone
                          ? "bg-primary text-primary-foreground"
                          : isSelected
                            ? "bg-primary-subtle font-semibold text-primary"
                            : "bg-surface-secondary font-medium text-muted-foreground",
                      )}
                    >
                      {isDone ? (
                        <CheckIcon className="size-3.5" aria-hidden="true" />
                      ) : (
                        idx + 1
                      )}
                    </span>

                    <span
                      className={cn(
                        "truncate text-sm",
                        isDone
                          ? "font-medium text-muted-foreground line-through"
                          : "font-semibold text-foreground",
                      )}
                    >
                      {task.title}
                    </span>
                  </span>

                  <span className="flex shrink-0 items-center gap-2">
                    {isDone ? (
                      <Badge variant="success-light">Done</Badge>
                    ) : task.benefitTag ? (
                      <span className="hidden text-xs text-muted-foreground sm:inline">
                        {task.benefitTag}
                      </span>
                    ) : null}
                    <ChevronDownIcon
                      aria-hidden="true"
                      className={cn(
                        "size-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none",
                        isSelected && "rotate-180",
                      )}
                    />
                  </span>
                </Button>

                {isSelected && (
                  <div className="mt-1 flex flex-col gap-4 rounded-xl bg-shell-bg/80 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 flex-col gap-3">
                      <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                        {task.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          shape="pill"
                          render={
                            <Link href={hrefFor(task.primaryAction.href)} />
                          }
                        >
                          <span>{task.primaryAction.label}</span>
                          <ArrowRightIcon
                            className="size-3.5"
                            aria-hidden="true"
                          />
                        </Button>
                        {task.secondaryAction && (
                          <Button
                            variant="secondary"
                            size="sm"
                            render={
                              <Link href={hrefFor(task.secondaryAction.href)} />
                            }
                          >
                            {task.secondaryAction.label}
                          </Button>
                        )}
                      </div>
                    </div>

                    <Illustration
                      name={task.illustration}
                      size="sm"
                      className="hidden shrink-0 sm:block"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function HomeWorkspaceLaunchpadCard({
  dashboardData,
  quickFixCount,
}: {
  dashboardData: DashboardData;
  quickFixCount: number;
}) {
  const shell = useOptionalShell();
  const hrefFor = useCompanyHref(shell?.companyHandle);
  const workspaceMode = shell?.workspaceMode ?? "founder";

  const modules = React.useMemo(() => {
    const order = HOME_PILL_ORDER_BY_MODE[workspaceMode];
    return order
      .map((id) => APP_MODULE_BY_ID.get(id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m));
  }, [workspaceMode]);

  const badgeCounts = React.useMemo(() => {
    const catchUp = dashboardData.catchUpMetrics;
    return {
      accounting: catchUp.draftVouchersCount,
      sales: dashboardData.overdue.length,
      purchases: 0,
      parties: 0,
      inventory: catchUp.lowStockCount,
      banking: catchUp.unreconciledBankCount,
      gst: 0,
      reports: quickFixCount,
    } as Record<string, number>;
  }, [dashboardData, quickFixCount]);

  return (
    <div
      data-slot="home-workspace-launchpad"
      className="flex h-full flex-col justify-between gap-4 rounded-2xl bg-card p-5 shadow-container"
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-heading-sm font-semibold text-foreground">
            Workspace
          </h2>
          <Link
            href={hrefFor("/vouchers")}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <span>All modules</span>
            <ArrowRightIcon className="size-3 shrink-0" aria-hidden="true" />
          </Link>
        </div>

        <nav
          aria-label="Workspace modules"
          data-home-launchpad-grid="true"
          className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
        >
          {modules.map((mod) => {
            const dest = hrefFor(mod.overviewHref);
            const count = badgeCounts[mod.id] ?? 0;
            const label = mod.id === "gst" ? "GST & Tax" : mod.shortLabel;
            return (
              <Link
                key={mod.id}
                href={dest}
                data-home-launchpad-tile={mod.id}
                onClick={() => shell?.notifyNavigationStart(dest)}
                className="group relative flex flex-col items-center justify-center gap-2 rounded-2xl bg-surface-secondary/65 px-2 py-3.5 text-center transition-colors duration-fast hover:bg-surface-hover focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-1"
              >
                {count > 0 && (
                  <span className="absolute top-2 right-2 inline-flex min-w-5 items-center justify-center rounded-full bg-primary-subtle px-1.5 py-0.5 text-xs font-semibold leading-none tabular-nums text-primary-subtle-foreground">
                    {count}
                  </span>
                )}
                <ModuleBadgeIcon
                  module={mod.id}
                  variant="medallion"
                  surface="none"
                  size="lg"
                />
                <span className="max-w-full truncate text-xs font-semibold leading-tight text-foreground">
                  {label}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Statutory India GST Pulse Footer Strip */}
      <div className="border-t border-border/70 pt-3">
        <Link
          href={hrefFor("/gst")}
          data-home-gst-pulse="true"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-1.5 py-1 transition-colors hover:bg-surface-hover/70"
        >
          <span className="text-xs font-semibold text-muted-foreground">
            India GST · FY 26–27
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="warning-light">GSTR-1 · Due 11 Jan</Badge>
            <Badge variant="info-light">GSTR-3B · Ready</Badge>
            <Badge variant="secondary">E-Invoice · Setup</Badge>
          </div>
        </Link>
      </div>
    </div>
  );
}
