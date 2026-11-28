"use client";
"use no memo";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { useTable, type ColumnDef } from "@tanstack/react-table";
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
import type {
  AgeingBucket,
  CashFlowPoint,
  OverdueInvoiceRow,
  RecentEntryRow,
} from "@indisoftpro/contracts";
import type { ChecklistItem } from "@indisoftpro/services/automation";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@indisoftpro/ui/components/ui/chart";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridTable } from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@indisoftpro/ui/components/ui/empty";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import {
  ArrowRightIcon,
  BarChart3Icon,
  CheckIcon,
  HistoryIcon,
  FileTextIcon,
  LandmarkIcon,
  MicIcon,
  PackageIcon,
  PlusIcon,
  RefreshCwIcon,
  SalesIcon,
  SendIcon,
  SparklesIcon,
  TaxesIcon,
  UploadIcon,
  UsersIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Meter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
  MeterValue,
} from "@indisoftpro/ui/components/ui/meter";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from "@indisoftpro/ui/components/ui/tabs";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  SetupGuide,
  type SetupTask,
} from "@/components/onboarding/setup-guide";
import {
  useAiPanel,
  useAssistantPageContext,
} from "@/components/shell/ai-panel-context";
import { useOptionalFavorites } from "@/components/shell/favorites-context";
import { getNavIcon } from "@/components/shell/nav-icons";
import { useOptionalShell } from "@/components/shell/shell-context";
import { useCompanyHref } from "@/lib/company-urls";
import { getCpcDashboardWidgetsAction } from "@/app/(shell)/accounting/cpc-actions";
import { HomeCanvasWorkspace } from "@/components/home-canvas/home-canvas-workspace";
import {
  CatchUpRecommendedActions,
  LiveBusinessOverviewStrip,
  RenameCompanyTitle,
  TrialStatusPill,
  VisualSetupCardPreview,
} from "@/components/home-canvas/home-hero-sections";
import {
  buildPresetLayout,
  type BuiltinCardKey,
  type HomeCanvasState,
} from "@indisoftpro/services/dashboard/types";
import type { CpcDashboardWidgets } from "@indisoftpro/services/cpc";
import type { WorkTaskDto } from "@indisoftpro/contracts";
import type { DashboardData, GstLiabilityPoint } from "@/lib/dashboard-data";
import { HomeMyDayCard } from "@/modules/work/home-my-day-card";
import { BusinessScoreCard } from "@/modules/work/business-score-card";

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
  canWriteWorkTasks?: boolean;
  isLoading?: boolean;
  loadError?: string | null;
  onRetry?: () => void;
}

interface SetupCardItem {
  id: string;
  title: string;
  description: string;
  href: string;
  actionText: string;
  done: boolean;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    ((event: { results: Array<Array<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface WindowWithSpeech {
  SpeechRecognition?: new () => SpeechRecognitionInstance;
  webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
}

const VOUCHER_TYPE_LABELS: Record<string, string> = {
  sales: "Sales Invoice",
  purchases: "Purchase Bill",
  receipt: "Receipt",
  payment: "Payment",
  journal: "Journal",
  contra: "Contra",
  credit_note: "Credit Note",
  debit_note: "Debit Note",
};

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
  const starredKeys = new Set(starred.map((s) => s.targetKey));
  const jumpBackIn = fav.recents
    .filter((r) => !starredKeys.has(r.targetKey) && r.href !== "/")
    .slice(0, 4);

  if (starred.length === 0 && jumpBackIn.length === 0) return null;

  return (
    <div className="mt-6 flex w-full flex-col gap-5">
      {starred.length > 0 && (
        <section
          aria-label="Shortcuts"
          data-home-shortcuts=""
          className="flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Shortcuts</h2>
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => fav.setStarredManagerOpen(true)}
            >
              Manage
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-3 @md/main:grid-cols-4">
            {starred.map((item) => {
              const Icon = getNavIcon(item.icon);
              return (
                <Link
                  key={item.targetKey}
                  href={item.href}
                  className="flex items-center gap-2.5 rounded-xl border border-border bg-card p-3 transition-colors hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-foreground">
                    <Icon className="size-4" aria-hidden={true} />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium text-foreground">
                      {item.label}
                    </span>
                    {item.parentLabel && (
                      <span className="truncate text-xs text-muted-foreground">
                        {item.parentLabel}
                      </span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {jumpBackIn.length > 0 && (
        <section
          aria-label="Jump back in"
          data-home-jump-back=""
          className="flex flex-col gap-2.5"
        >
          <h2 className="text-sm font-semibold text-foreground">
            Jump back in
          </h2>
          <div className="grid grid-cols-2 gap-3 @md/main:grid-cols-4">
            {jumpBackIn.map((item) => {
              const Icon = getNavIcon(item.icon);
              return (
                <Link
                  key={item.targetKey}
                  href={item.href}
                  className="flex items-center gap-2.5 rounded-xl border border-border bg-card p-3 transition-colors hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-muted-foreground">
                    <Icon className="size-4" aria-hidden={true} />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium text-foreground">
                      {item.title}
                    </span>
                    {item.parentTitle && (
                      <span className="truncate text-xs text-muted-foreground">
                        {item.parentTitle}
                      </span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

function DashboardLoadingState() {
  return (
    <div className="mt-8 w-full max-w-5xl space-y-6" aria-busy="true">
      <div className="grid grid-cols-1 gap-4 @md/main:grid-cols-2 @4xl/main:grid-cols-4">
        {[1, 2, 3, 4].map((slot) => (
          <Frame key={slot}>
            <FramePanel className="space-y-2">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-7 w-32" />
              <Skeleton className="h-3.5 w-20" />
            </FramePanel>
          </Frame>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 @4xl/main:grid-cols-12">
        <Frame className="@4xl/main:col-span-7">
          <FramePanel className="space-y-4">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-60 w-full" />
          </FramePanel>
        </Frame>
        <Frame className="@4xl/main:col-span-5">
          <FramePanel className="space-y-4">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-60 w-full" />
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
              <EmptyMedia variant="icon">
                <LandmarkIcon className="size-4" />
              </EmptyMedia>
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
                <PlusIcon className="size-4" />
                Record receipt
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-border bg-surface-secondary/40 px-3 py-2">
                <div className="text-xs text-muted-foreground">Total in</div>
                <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                  <Money value={totals.inflow} alignRight={false} />
                </div>
              </div>
              <div className="rounded-lg border border-border bg-surface-secondary/40 px-3 py-2">
                <div className="text-xs text-muted-foreground">Total out</div>
                <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                  <Money value={totals.outflow} alignRight={false} />
                </div>
              </div>
              <div className="rounded-lg border border-border bg-surface-secondary/40 px-3 py-2">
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
                  isAnimationActive={false}
                  stroke="var(--color-inflow)"
                  strokeWidth={2}
                  type="monotone"
                />
                <Area
                  dataKey="outflow"
                  fill="var(--color-outflow)"
                  fillOpacity={0.1}
                  isAnimationActive={false}
                  stroke="var(--color-outflow)"
                  strokeWidth={2}
                  type="monotone"
                />
                <Area
                  dataKey="net"
                  fill="var(--color-net)"
                  fillOpacity={0.05}
                  isAnimationActive={false}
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
          <SendIcon className="size-4" />
          Send reminders
        </Button>
      </FrameHeader>
      <FramePanel className="space-y-4">
        {pieData.length === 0 ? (
          <Empty className="py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <UsersIcon className="size-4" />
              </EmptyMedia>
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
                <PlusIcon className="size-4" />
                Create invoice
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-border bg-surface-secondary/40 px-3 py-2">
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
              <div className="rounded-lg border border-border bg-surface-secondary/40 px-3 py-2">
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
                  isAnimationActive={false}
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
          <ArrowRightIcon className="size-4" />
        </Button>
      </FrameHeader>
      <FramePanel>
        {chartData.length === 0 ? (
          <Empty className="py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <TaxesIcon className="size-4" />
              </EmptyMedia>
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
                isAnimationActive={false}
                radius={4}
              />
              <Bar
                dataKey="inputItc"
                fill="var(--color-inputItc)"
                isAnimationActive={false}
                radius={4}
              />
              <Bar
                dataKey="netPayable"
                fill="var(--color-netPayable)"
                isAnimationActive={false}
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
          <div className="rounded-lg border border-border bg-surface-secondary/40 px-3 py-2">
            <div className="text-xs text-muted-foreground">Income</div>
            <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
              <Money
                value={profitFlow.totalIncome}
                alignRight={false}
                compact
              />
            </div>
          </div>
          <div className="rounded-lg border border-border bg-surface-secondary/40 px-3 py-2">
            <div className="text-xs text-muted-foreground">Direct costs</div>
            <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
              <Money
                value={profitFlow.directCosts}
                alignRight={false}
                compact
              />
            </div>
          </div>
          <div className="rounded-lg border border-border bg-surface-secondary/40 px-3 py-2">
            <div className="text-xs text-muted-foreground">Indirect exp</div>
            <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
              <Money
                value={profitFlow.indirectExpenses}
                alignRight={false}
                compact
              />
            </div>
          </div>
          <div className="rounded-lg border border-border bg-surface-secondary/40 px-3 py-2">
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
      subtitle: VOUCHER_TYPE_LABELS[item.voucherType] ?? item.voucherType,
      partyName: item.partyName ?? "Direct ledger entry",
      date: item.date,
      amount: item.amount,
      status: item.status,
      href: hrefFor(`/vouchers/${item.voucherId}`),
    }));
  }, [tab, recent, overdue, hrefFor]);

  const columns = React.useMemo<
    ColumnDef<DataGridFeatures, VoucherGridRow, unknown>[]
  >(
    () => [
      {
        id: "voucherNumber",
        accessorKey: "voucherNumber",
        header: "Voucher #",
        cell: ({ row }) => (
          <div className="flex flex-col">
            <Link
              href={row.original.href}
              className="font-medium text-foreground hover:underline tabular-nums"
            >
              {row.original.voucherNumber}
            </Link>
            <span className="text-xs text-muted-foreground">
              {row.original.subtitle}
            </span>
          </div>
        ),
        meta: { headerTitle: "Voucher #" },
      },
      {
        id: "partyName",
        accessorKey: "partyName",
        header: "Party / Account",
        cell: ({ row }) => (
          <span className="text-sm text-foreground">
            {row.original.partyName}
          </span>
        ),
        meta: { headerTitle: "Party / Account" },
      },
      {
        id: "date",
        accessorKey: "date",
        header: tab === "overdue" ? "Due Date" : "Date",
        cell: ({ row }) => <DateText value={row.original.date} />,
        meta: { headerTitle: tab === "overdue" ? "Due Date" : "Date" },
      },
      {
        id: "amount",
        accessorKey: "amount",
        header: () => <div className="text-right">Amount</div>,
        cell: ({ row }) => (
          <div className="text-right font-medium tabular-nums">
            <Money value={row.original.amount} />
          </div>
        ),
        meta: {
          headerTitle: "Amount",
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
      },
      {
        id: "status",
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <Badge variant={statusVariant(row.original.status)}>
            {row.original.status === "overdue"
              ? "Overdue"
              : row.original.status.charAt(0).toUpperCase() +
                row.original.status.slice(1)}
          </Badge>
        ),
        meta: { headerTitle: "Status" },
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Open</span>,
        cell: ({ row }) => (
          <div className="text-right">
            <Button
              size="sm"
              variant="secondary"
              render={<Link href={row.original.href} />}
            >
              Open
            </Button>
          </div>
        ),
        meta: {
          headerTitle: "Open",
          cellClassName: "text-right",
        },
      },
    ],
    [tab],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: rows,
    columns,
    getRowId: (row) => `${row.kind}-${row.id}`,
  });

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
            <ArrowRightIcon className="size-4" />
          </Button>
        </div>
      </FrameHeader>
      <FramePanel className="overflow-hidden p-0">
        {rows.length === 0 ? (
          <Empty className="py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileTextIcon className="size-4" />
              </EmptyMedia>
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
                <PlusIcon className="size-4" />
                Create invoice
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <DataGridContainer border={false}>
            <DataGrid
              table={table}
              recordCount={rows.length}
              tableLayout={{
                dense: true,
                rowBorder: true,
                headerBackground: true,
                headerBorder: true,
              }}
            >
              <DataGridTable />
            </DataGrid>
          </DataGridContainer>
        )}
      </FramePanel>
    </Frame>
  );
}

export function HomeView({
  companyName,
  isDemo = false,
  userRole,
  subscriptionStatus,
  subscriptionPlanName,
  trialDaysLeft,
  dashboardData,
  checklist = [],
  initialCanvasState,
  initialMyDayTasks = [],
  canWriteWorkTasks = true,
  isLoading = false,
  loadError = null,
  onRetry,
}: HomeViewProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const { ask } = useAiPanel();
  const shell = useOptionalShell();
  const cpcEnabled = shell?.cpcEnabled ?? false;
  const canEdit = (userRole ?? "owner") !== "viewer";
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
  const [prompt, setPrompt] = React.useState("");
  const [isFocused, setIsFocused] = React.useState(false);
  const [isListening, setIsListening] = React.useState(false);
  const [hasSpeechSupport] = React.useState(() => {
    if (typeof window === "undefined") return false;
    const win = window as unknown as WindowWithSpeech;
    return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
  });
  const recognitionRef = React.useRef<SpeechRecognitionInstance | null>(null);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const win = window as unknown as WindowWithSpeech;
      const SpeechRecognition =
        win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recog = new SpeechRecognition();
        recog.lang = "en-IN";
        recog.continuous = false;
        recog.interimResults = false;

        recog.onresult = (event) => {
          const transcript = event.results[0]?.[0]?.transcript;
          if (transcript) {
            setPrompt(transcript);
          }
          setIsListening(false);
        };

        recog.onerror = () => setIsListening(false);
        recog.onend = () => setIsListening(false);

        recognitionRef.current = recog;
      }
    }
  }, []);

  const toggleMic = () => {
    if (!hasSpeechSupport || !recognitionRef.current) {
      ask("Voice input requested");
      return;
    }
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      setIsListening(true);
      recognitionRef.current.start();
    }
  };

  const handleSendPrompt = (textToSend?: string) => {
    const q = (textToSend ?? prompt).trim();
    if (!q) return;
    setPrompt("");
    setIsFocused(false);
    ask(q);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSendPrompt();
    } else if (e.key === "Escape") {
      setIsFocused(false);
    }
  };

  const suggestions = [
    {
      label: "Create a sales invoice",
      onClick: () => handleSendPrompt("Create a sales invoice"),
    },
    {
      label: "Help me add items and opening stock",
      onClick: () => handleSendPrompt("Help me add items and opening stock"),
    },
    {
      label: "Show who owes me money this month",
      onClick: () => handleSendPrompt("Show who owes me money this month"),
    },
    {
      label: "Check my GST summary for this period",
      onClick: () => handleSendPrompt("Check my GST summary for this period"),
    },
    {
      label: "Record a supplier bill or expense",
      onClick: () => handleSendPrompt("Record a supplier bill or expense"),
    },
    {
      label: "Explain how to import bank statements",
      onClick: () => handleSendPrompt("Explain how to import bank statements"),
    },
  ];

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
          "Add items or services you buy and sell. Indisoftpro automatically computes your stock valuation, warns on low stock, and populates tax slabs in sales and purchases.",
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
        serverDone: bankCheck,
      },
    ];
  }, [checklist, dashboardData.topCustomers.length, dashboardData.recent]);

  const completedSetupCount = setupTasks.filter((t) => t.serverDone).length;
  const totalSetupCount = setupTasks.length;
  const taskDoneById = React.useMemo(
    () => new Map(setupTasks.map((t) => [t.id, t.serverDone])),
    [setupTasks],
  );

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

  const [setupExpanded, setSetupExpanded] = React.useState(false);
  const setupCards: SetupCardItem[] = [
    {
      id: "item",
      title: "Add your first item",
      description:
        "Start with a name, HSN/SAC code, unit, and sale price. You can always add batch or godown details later.",
      href: "/items/new",
      actionText: "Add item",
      done: taskDoneById.get("item") ?? false,
      icon: PlusIcon,
      accentClass: "text-foreground",
    },
    {
      id: "sale",
      title: "Create a tax invoice",
      description:
        "Issue a GST-compliant sales invoice with automatic CGST, SGST, or IGST calculation and print layout.",
      href: "/vouchers/new?type=sales",
      actionText: "Create invoice",
      done: taskDoneById.get("sale") ?? false,
      icon: SalesIcon,
      accentClass: "text-brand",
    },
    {
      id: "banking",
      title: "Set up bank & UPI",
      description:
        "Connect your current account or add a UPI ID so customers can pay you directly from shared invoices.",
      href: "/banking",
      actionText: "Configure banking",
      done: taskDoneById.get("banking") ?? false,
      icon: LandmarkIcon,
      accentClass: "text-interactive",
    },
    {
      id: "gst",
      title: "Configure GST & e-invoicing",
      description:
        "Verify your state code, GSTIN, default tax slabs, and e-invoice credentials before filing returns.",
      href: "/gst/settings",
      actionText: "Review GST setup",
      done: taskDoneById.get("gst") ?? false,
      badge: taskDoneById.get("gst") ? "GST ready" : "Action needed",
      icon: TaxesIcon,
      accentClass: "text-success",
    },
    {
      id: "parties",
      title: "Add customers & suppliers",
      description:
        "Maintain party GSTINs, billing addresses, credit limits, and opening receivable or payable balances.",
      href: "/parties",
      actionText: "Add party",
      done: taskDoneById.get("parties") ?? false,
      icon: UsersIcon,
      accentClass: "text-ai",
    },
    {
      id: "import",
      title: "Import existing records",
      description:
        "Bring your chart of accounts, stock items, and party balances from XML or spreadsheet backups.",
      href: "/import",
      actionText: "Import data",
      done: false,
      badge: `${completedSetupCount}/${totalSetupCount} tasks completed`,
      icon: UploadIcon,
      accentClass: "text-warning",
    },
  ];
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
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center px-4 py-8 sm:px-8 sm:py-10">
      <div className="w-full flex justify-start pb-2">
        <TrialStatusPill
          status={subscriptionStatus}
          planName={subscriptionPlanName}
          trialDaysLeft={trialDaysLeft}
          isDemo={isDemo}
        />
      </div>

      {/* Centered Two-Line Greeting */}
      <div className="space-y-1 pt-2 pb-6 text-center">
        <h1 className="text-2xl font-bold leading-tight tracking-tight text-foreground sm:text-3xl">
          <span className="block">Welcome to Indisoftpro</span>
          <span className="block">
            Let&apos;s set up{" "}
            <RenameCompanyTitle companyName={companyName} canEdit={canEdit} />
          </span>
        </h1>
      </div>

      {/* Centered Composer Card */}
      <div
        data-home-composer=""
        className="w-full max-w-2xl rounded-card border-0 bg-card px-4 pt-3.5 pb-3 shadow-container transition-colors focus-within:shadow-input-focus"
      >
        <Input
          aria-label="Work with Indi"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onKeyDown={handleKeyDown}
          placeholder="Work with Indi — create an invoice, check GST, or import Tally"
          unstyled
          className="flex h-control-lg w-full items-center [&_input]:bg-transparent [&_input]:px-0 [&_input]:text-body [&_input]:text-foreground [&_input]:placeholder:text-text-disabled [&_input]:focus-visible:outline-none"
        />

        <div className="mt-3 flex items-center justify-between">
          <Button
            type="button"
            variant="tertiary"
            size="icon"
            aria-label="Open Assistant"
            onClick={() =>
              ask(prompt.trim() || "How can you help with my books?")
            }
            className="flex size-7 items-center justify-center rounded-md border-transparent bg-ai/15 text-ai hover:bg-ai/25 hover:text-ai"
          >
            <SparklesIcon className="size-4" />
          </Button>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => ask("Show my recent questions")}
              className="h-7 gap-1.5 rounded-md border-transparent px-2.5 text-xs font-medium text-foreground hover:bg-surface-secondary"
            >
              <HistoryIcon className="size-4 text-muted-foreground" />
              <span>Recents</span>
            </Button>

            <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />

            <Button
              type="button"
              variant="tertiary"
              size="icon"
              aria-label="Attach file or bill"
              onClick={() => ask("Attach a supplier bill")}
              className="size-7 rounded-md border-transparent text-foreground hover:bg-surface-secondary"
            >
              <PlusIcon className="size-4" />
            </Button>

            <Button
              type="button"
              variant="tertiary"
              size="icon"
              aria-label="Voice input"
              onClick={toggleMic}
              className={cn(
                "size-7 rounded-md border-transparent text-foreground transition-colors hover:bg-surface-secondary",
                isListening &&
                  "bg-destructive/15 text-destructive ring-1 ring-destructive/40",
              )}
            >
              <MicIcon className="size-4" />
            </Button>
          </div>
        </div>
      </div>

      {isFocused && (
        <div
          data-home-suggestions=""
          role="listbox"
          aria-label="Suggested prompts"
          className="mt-3 w-full max-w-2xl space-y-1 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        >
          {suggestions.map((item, idx) => (
            <Button
              key={item.label}
              type="button"
              variant="tertiary"
              role="option"
              aria-selected={idx === 0}
              onMouseDown={(e) => {
                e.preventDefault();
                item.onClick();
              }}
              onClick={() => item.onClick()}
              className={cn(
                "flex h-9 w-full items-center justify-start gap-3 rounded-md border-transparent px-4 text-left text-sm text-foreground transition-colors",
                idx === 0
                  ? "bg-surface-secondary font-medium"
                  : "font-normal hover:bg-surface-secondary/80",
              )}
            >
              <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{item.label}</span>
            </Button>
          ))}
        </div>
      )}

      {/* Context-Aware Prompt Chips */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2 max-w-2xl">
        {[
          "Create a GST sales invoice",
          "Show who owes me money",
          "Preview GSTR-3B summary",
          "Import Tally or Excel data",
        ].map((chip) => (
          <Button
            key={chip}
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => handleSendPrompt(chip)}
          >
            {chip}
          </Button>
        ))}
      </div>

      {/* Live Business Overview Strip */}
      <div className="mt-8 w-full">
        <LiveBusinessOverviewStrip dashboardData={dashboardData} />
      </div>

      {/* Catch Up & Recommended Actions */}
      <div className="mt-6 w-full">
        <CatchUpRecommendedActions
          dashboardData={dashboardData}
          cpcEnabled={cpcEnabled}
          cpcWidgets={cpcWidgets}
          onAskIndi={handleSendPrompt}
        />
      </div>

      {/* Work Hub "My day" card + Business Score summary */}
      <div className="mt-6 flex w-full flex-col gap-4">
        <HomeMyDayCard
          initialTasks={initialMyDayTasks}
          canWrite={canWriteWorkTasks}
        />
        <BusinessScoreCard compact />
      </div>

      {/* Onboarding front-and-center on new/empty workspaces */}
      {!hasLiveActivity && (
        <>
          <div className="mt-8 flex w-full justify-center">
            <SetupGuide companyName={companyName} initialTasks={setupTasks} />
          </div>

          <HomeNavigationShortcuts />

          <div
            data-home-setup-grid=""
            className="mt-8 grid w-full grid-cols-1 gap-4 @lg/main:grid-cols-2 @4xl/main:grid-cols-3"
          >
            {setupCards.map((card) => (
              <div
                key={card.id}
                data-slot="card"
                className="flex flex-col justify-between rounded-card border-0 bg-card p-3 shadow-container"
              >
                <div>
                  <div className="relative mb-3.5 flex h-36 w-full items-center justify-center overflow-hidden rounded-card bg-surface-secondary">
                    {card.badge && (
                      <Badge
                        variant={card.done ? "success-light" : "secondary"}
                        className="absolute top-2.5 left-2.5"
                      >
                        {card.done && <CheckIcon className="size-3" />}
                        <span>{card.badge}</span>
                      </Badge>
                    )}
                    <VisualSetupCardPreview cardId={card.id} />
                  </div>

                  <div className="px-1.5">
                    <h2 className="text-sm font-semibold leading-snug text-foreground">
                      {card.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {card.description}
                    </p>
                  </div>
                </div>

                <div className="mt-4 px-1.5 pt-2 pb-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    render={<Link href={hrefFor(card.href)} />}
                    className="rounded-md px-3.5 text-xs font-semibold"
                  >
                    {card.actionText}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {hasLiveActivity && <HomeNavigationShortcuts />}

      {/* Executive Financial Command Center */}
      {loadError ? (
        <div className="mt-8 w-full">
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
                <RefreshCwIcon className="size-4" />
                Retry
              </Button>
            </AlertAction>
          </Alert>
        </div>
      ) : isLoading ? (
        <DashboardLoadingState />
      ) : (
        <section
          aria-label="Financial command center"
          className="mt-8 w-full space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Financial overview &amp; compliance
              </h2>
              <p className="text-xs text-muted-foreground">
                Real-time books for {companyName} ({dashboardData.period.from}{" "}
                to {dashboardData.period.to})
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              render={<Link href={hrefFor("/analytics")} />}
            >
              <BarChart3Icon className="size-4" />
              Full analytics view
            </Button>
          </div>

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
                  <ArrowRightIcon className="size-4" />
                </Button>
              </AlertAction>
            </Alert>
          )}

          <HomeCanvasWorkspace
            companyName={companyName}
            initialState={initialCanvasState ?? fallbackCanvasState}
            dashboardData={dashboardData}
            cpcWidgets={cpcWidgets}
            cpcEnabled={cpcEnabled}
            canEdit={canEdit}
            renderBuiltinSlot={renderBuiltinSlot}
          />
        </section>
      )}

      {/* Collapsible Setup Checklist on populated workspaces */}
      {hasLiveActivity && (
        <div className="mt-8 w-full space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 shadow-container">
            <div className="flex items-center gap-2.5">
              <Badge
                variant={
                  completedSetupCount === totalSetupCount
                    ? "success-light"
                    : "secondary"
                }
              >
                {completedSetupCount}/{totalSetupCount} tasks completed
              </Badge>
              <span className="text-xs text-muted-foreground">
                Workspace setup &amp; data import checklist
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setSetupExpanded((v) => !v)}
            >
              {setupExpanded ? "Hide setup checklist" : "Show setup checklist"}
            </Button>
          </div>
          {setupExpanded && (
            <div className="flex w-full justify-center">
              <SetupGuide companyName={companyName} initialTasks={setupTasks} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
