"use client";

import * as React from "react";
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
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@coridawn/ui/components/ui/chart";
import {
  Dialog,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  ArrowDownRightIcon,
  ArrowUpRightIcon,
  BarChart3Icon,
  DownloadIcon,
  ExternalLinkIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  Illustration,
  type IllustrationName,
  type IllustrationSize,
} from "@coridawn/ui/components/ui/illustration";
import { serializeFormulaSafeCsv } from "@coridawn/ui/lib/table-query";
import { cn } from "@coridawn/ui/lib/utils";
import { formatIndianMetric, type MetricFormatKind } from "./format-metric";

export interface AnalyticsChartCardProps {
  title: string;
  description?: string;
  primaryStat?: string;
  deltaPercent?: string | null;
  invertDeltaColor?: boolean;
  exportFilename?: string;
  exportHeaders?: string[];
  exportRows?: Array<Array<string | number>>;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIllustration?: IllustrationName;
  emptyIllustrationSize?: IllustrationSize;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
  expandedContent?: React.ReactNode;
  className?: string;
}

export function AnalyticsChartCard({
  title,
  description,
  primaryStat,
  deltaPercent,
  invertDeltaColor = false,
  exportFilename,
  exportHeaders,
  exportRows,
  isEmpty,
  emptyTitle = "No records for this period",
  emptyDescription = "Adjust date filters or post new vouchers to populate this chart.",
  emptyIllustration,
  emptyIllustrationSize = "sm",
  headerExtra,
  children,
  expandedContent,
  className,
}: AnalyticsChartCardProps): React.ReactElement {
  const [expanded, setExpanded] = React.useState(false);

  const deltaDec = React.useMemo(() => {
    if (!deltaPercent) return null;
    try {
      const d = new Decimal(deltaPercent);
      return d.isFinite() ? d : null;
    } catch {
      return null;
    }
  }, [deltaPercent]);
  const isUp = deltaDec !== null && deltaDec.gt(0);
  const isDown = deltaDec !== null && deltaDec.lt(0);
  const isGood = invertDeltaColor ? isDown : isUp;
  const isBad = invertDeltaColor ? isUp : isDown;

  function handleExportCsv() {
    if (!exportHeaders || !exportRows) return;
    const csv = serializeFormulaSafeCsv(exportHeaders, exportRows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFilename ?? "analytics-export.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <div
        className={cn(
          "rounded-2xl border border-border bg-card p-5 flex flex-col justify-between gap-4",
          className,
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h3 className="w-fit max-w-full truncate border-b-2 border-dotted border-muted-foreground/45 pb-px text-sm font-semibold text-foreground">
              {title}
            </h3>
            {description && (
              <p className="text-xs text-muted-foreground">{description}</p>
            )}
            {primaryStat && (
              <div className="flex flex-wrap items-baseline gap-2 pt-0.5">
                <span className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                  {primaryStat}
                </span>
                {deltaDec !== null && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-0.5 text-xs font-medium tabular-nums",
                      isGood && "text-success-foreground dark:text-success",
                      isBad && "text-destructive",
                      !isGood && !isBad && "text-muted-foreground",
                    )}
                  >
                    {isUp ? (
                      <ArrowUpRightIcon
                        aria-hidden="true"
                        className="size-3.5"
                      />
                    ) : isDown ? (
                      <ArrowDownRightIcon
                        aria-hidden="true"
                        className="size-3.5"
                      />
                    ) : null}
                    <span>{deltaDec.abs().toDecimalPlaces(1).toFixed(1)}%</span>
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {headerExtra}
            {exportHeaders && exportRows && (
              <Button
                type="button"
                variant="tertiary"
                size="icon"
                aria-label={`Export ${title} CSV`}
                onClick={handleExportCsv}
              >
                <DownloadIcon className="size-3.5" aria-hidden="true" />
              </Button>
            )}
            <Button
              type="button"
              variant="tertiary"
              size="icon"
              aria-label={`Expand ${title}`}
              onClick={() => setExpanded(true)}
            >
              <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {isEmpty ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            {emptyIllustration ? (
              <Illustration
                name={emptyIllustration}
                size={emptyIllustrationSize}
                className="mb-2"
                fallback={
                  <BarChart3Icon
                    className="size-6 text-muted-foreground mb-2"
                    aria-hidden="true"
                  />
                }
              />
            ) : (
              <BarChart3Icon
                className="size-6 text-muted-foreground mb-2"
                aria-hidden="true"
              />
            )}
            <p className="text-sm font-medium text-foreground">{emptyTitle}</p>
            <p className="text-xs text-muted-foreground max-w-xs mt-1">
              {emptyDescription}
            </p>
          </div>
        ) : (
          <div className="w-full min-h-56">{children}</div>
        )}
      </div>

      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogPopup className="max-w-4xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <DialogTitle className="text-base font-semibold">
                {title}
              </DialogTitle>
              {description && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  {description}
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setExpanded(false)}
            >
              Close
            </Button>
          </div>
          <div className="min-h-80 w-full">{expandedContent ?? children}</div>
        </DialogPopup>
      </Dialog>
    </>
  );
}

export interface ComparisonTrendPoint {
  label: string;
  current: number;
  previous?: number;
}

export function ComparisonTrendChart({
  data,
  currentLabel = "Current period",
  previousLabel = "Previous period",
  kind = "money",
  compact = true,
  color = "var(--chart-1)",
}: {
  data: ComparisonTrendPoint[];
  currentLabel?: string;
  previousLabel?: string;
  kind?: MetricFormatKind;
  compact?: boolean;
  color?: string;
}): React.ReactElement {
  const gradientId = React.useId().replace(/:/g, "");
  const config: ChartConfig = {
    current: { label: currentLabel, color },
    previous: { label: previousLabel, color: "var(--chart-compare)" },
  };

  return (
    <ChartContainer config={config} className="h-60 w-full aspect-auto">
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.18} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid
          vertical={false}
          stroke="var(--chart-axis)"
          strokeOpacity={0.25}
          strokeDasharray="3 3"
        />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          tick={{ fill: "var(--chart-axis)" }}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={68}
          tick={{ fill: "var(--chart-axis)" }}
          tickFormatter={(v) =>
            formatIndianMetric(Number(v ?? 0), { compact, kind })
          }
        />
        <ChartTooltip content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        {data.some((d) => typeof d.previous === "number") && (
          <Area
            type="monotone"
            dataKey="previous"
            stroke="var(--chart-compare)"
            strokeOpacity={0.55}
            fill="transparent"
            strokeWidth={1.75}
            strokeDasharray="4 4"
            dot={false}
            activeDot={{ r: 3.5, stroke: "var(--card)", strokeWidth: 2 }}
          />
        )}
        <Area
          type="monotone"
          dataKey="current"
          stroke={color}
          fill={`url(#${gradientId})`}
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2 }}
        />
      </AreaChart>
    </ChartContainer>
  );
}

export interface DualBarSeriesPoint {
  label: string;
  primary: number;
  secondary: number;
}

export function DualBarComparisonChart({
  data,
  primaryLabel,
  secondaryLabel,
  primaryColor = "var(--chart-1)",
  secondaryColor = "var(--chart-2)",
  compact = true,
}: {
  data: DualBarSeriesPoint[];
  primaryLabel: string;
  secondaryLabel: string;
  primaryColor?: string;
  secondaryColor?: string;
  compact?: boolean;
}): React.ReactElement {
  const config: ChartConfig = {
    primary: { label: primaryLabel, color: primaryColor },
    secondary: { label: secondaryLabel, color: secondaryColor },
  };

  return (
    <ChartContainer config={config} className="h-60 w-full aspect-auto">
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid
          vertical={false}
          stroke="var(--chart-axis)"
          strokeOpacity={0.25}
          strokeDasharray="3 3"
        />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tick={{ fill: "var(--chart-axis)" }}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={68}
          tick={{ fill: "var(--chart-axis)" }}
          tickFormatter={(v) =>
            formatIndianMetric(Number(v ?? 0), { compact, kind: "money" })
          }
        />
        <ChartTooltip content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar
          dataKey="primary"
          fill={primaryColor}
          radius={[6, 6, 0, 0]}
          barSize={24}
          maxBarSize={28}
        />
        <Bar
          dataKey="secondary"
          fill={secondaryColor}
          radius={[6, 6, 0, 0]}
          barSize={24}
          maxBarSize={28}
        />
      </BarChart>
    </ChartContainer>
  );
}

export interface RankBarItem {
  label: string;
  value: number;
  meta?: string;
}

export function HorizontalRankList({
  items,
  compact = true,
  kind = "money",
}: {
  items: RankBarItem[];
  compact?: boolean;
  kind?: MetricFormatKind;
}): React.ReactElement {
  const maxVal = items.reduce((m, it) => Math.max(m, it.value), 0) || 1;
  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.max(4, Math.min(100, (item.value / maxVal) * 100));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium text-foreground truncate">
                {item.label}
              </span>
              <span className="tabular-nums text-foreground font-semibold shrink-0">
                {formatIndianMetric(item.value, { compact, kind })}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-surface-subdued overflow-hidden">
              <div
                className="h-full rounded-full bg-chart-1"
                style={{ width: `${pct.toFixed(1)}%` }}
              />
            </div>
            {item.meta && (
              <p className="text-xs text-muted-foreground">{item.meta}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

const DONUT_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
  "var(--chart-7)",
  "var(--chart-8)",
  "var(--chart-9)",
  "var(--chart-10)",
  "var(--chart-11)",
  "var(--chart-12)",
];

export function DistributionDonutChart({
  items,
  compact = true,
}: {
  items: Array<{ label: string; value: number }>;
  compact?: boolean;
}): React.ReactElement {
  const positive = items.filter((i) => i.value > 0);
  const filtered =
    positive.length > DONUT_COLORS.length
      ? [
          ...positive.slice(0, DONUT_COLORS.length),
          {
            label: "Other",
            value: positive
              .slice(DONUT_COLORS.length)
              .reduce((sum, item) => sum + item.value, 0),
          },
        ]
      : positive;
  const config: ChartConfig = {};
  filtered.forEach((item, idx) => {
    const isOther =
      positive.length > DONUT_COLORS.length && idx === DONUT_COLORS.length;
    config[item.label] = {
      label: item.label,
      color: isOther ? "var(--chart-neutral)" : DONUT_COLORS[idx]!,
    };
  });

  const total = filtered.reduce((sum, item) => sum + item.value, 0);

  return (
    <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
      <div className="relative">
        <ChartContainer config={config} className="h-52 w-full aspect-auto">
          <PieChart>
            <ChartTooltip content={<ChartTooltipContent />} />
            <Pie
              data={filtered}
              dataKey="value"
              nameKey="label"
              innerRadius="64%"
              outerRadius="86%"
              paddingAngle={2}
              cornerRadius={3}
              stroke="var(--card)"
              strokeWidth={1}
            >
              {filtered.map((entry, idx) => {
                const isOther =
                  positive.length > DONUT_COLORS.length &&
                  idx === DONUT_COLORS.length;
                return (
                  <Cell
                    key={entry.label}
                    fill={isOther ? "var(--chart-neutral)" : DONUT_COLORS[idx]!}
                  />
                );
              })}
            </Pie>
          </PieChart>
        </ChartContainer>
        {total > 0 && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-caption text-muted-foreground">Total</span>
            <span className="text-heading-sm font-semibold tabular-nums text-foreground">
              {formatIndianMetric(total, { compact, kind: "money" })}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2 text-xs">
        {filtered.map((item, idx) => {
          const isOther =
            positive.length > DONUT_COLORS.length &&
            idx === DONUT_COLORS.length;
          const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
          return (
            <div
              key={item.label}
              className="flex items-center justify-between gap-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="size-2.5 shrink-0 rounded-xs"
                  style={{
                    backgroundColor: isOther
                      ? "var(--chart-neutral)"
                      : DONUT_COLORS[idx]!,
                  }}
                />
                <span className="truncate text-foreground">{item.label}</span>
              </div>
              <div className="flex shrink-0 items-baseline gap-1.5 tabular-nums">
                <span className="font-medium text-foreground">
                  {formatIndianMetric(item.value, { compact, kind: "money" })}
                </span>
                <span className="w-8 text-right text-caption text-muted-foreground">
                  {pct}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
