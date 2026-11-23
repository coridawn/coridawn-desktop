"use client";

import * as React from "react";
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
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@indisoftpro/ui/components/ui/chart";
import {
  Dialog,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  BarChart3Icon,
  DownloadIcon,
  ExternalLinkIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { serializeFormulaSafeCsv } from "@indisoftpro/ui/lib/table-query";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatIndianMetric, type MetricFormatKind } from "./format-metric";

export interface AnalyticsChartCardProps {
  title: string;
  description?: string;
  primaryStat?: string;
  exportFilename?: string;
  exportHeaders?: string[];
  exportRows?: Array<Array<string | number>>;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
  expandedContent?: React.ReactNode;
  className?: string;
}

export function AnalyticsChartCard({
  title,
  description,
  primaryStat,
  exportFilename,
  exportHeaders,
  exportRows,
  isEmpty,
  emptyTitle = "No records for this period",
  emptyDescription = "Adjust date filters or post new vouchers to populate this chart.",
  headerExtra,
  children,
  expandedContent,
  className,
}: AnalyticsChartCardProps): React.ReactElement {
  const [expanded, setExpanded] = React.useState(false);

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
          "rounded-card border border-border bg-card p-5 shadow-container flex flex-col justify-between gap-4",
          className,
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            {description && (
              <p className="text-xs text-muted-foreground">{description}</p>
            )}
            {primaryStat && (
              <p className="text-xl font-semibold tracking-tight tabular-nums text-foreground pt-1">
                {primaryStat}
              </p>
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
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <BarChart3Icon
              className="size-6 text-muted-foreground mb-2"
              aria-hidden="true"
            />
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
  color = "var(--chart-2)",
}: {
  data: ComparisonTrendPoint[];
  currentLabel?: string;
  previousLabel?: string;
  kind?: MetricFormatKind;
  compact?: boolean;
  color?: string;
}): React.ReactElement {
  const config: ChartConfig = {
    current: { label: currentLabel, color },
    previous: { label: previousLabel, color: "var(--chart-neutral)" },
  };

  return (
    <ChartContainer config={config} className="h-60 w-full aspect-auto">
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={68}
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
            stroke="var(--chart-neutral)"
            fill="transparent"
            strokeWidth={1.75}
            strokeDasharray="4 4"
            dot={false}
          />
        )}
        <Area
          type="monotone"
          dataKey="current"
          stroke={color}
          fill={color}
          fillOpacity={0.14}
          strokeWidth={2}
          dot={false}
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
  secondaryColor = "var(--chart-5)",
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
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={68}
          tickFormatter={(v) =>
            formatIndianMetric(Number(v ?? 0), { compact, kind: "money" })
          }
        />
        <ChartTooltip content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar
          dataKey="primary"
          fill={primaryColor}
          radius={[4, 4, 0, 0]}
          maxBarSize={32}
        />
        <Bar
          dataKey="secondary"
          fill={secondaryColor}
          radius={[4, 4, 0, 0]}
          maxBarSize={32}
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
                className="h-full rounded-full bg-chart-2"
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
  "var(--chart-2)",
  "var(--chart-1)",
  "var(--chart-3)",
  "var(--chart-5)",
  "var(--chart-4)",
  "var(--chart-7)",
];

export function DistributionDonutChart({
  items,
  compact = true,
}: {
  items: Array<{ label: string; value: number }>;
  compact?: boolean;
}): React.ReactElement {
  const filtered = items.filter((i) => i.value > 0);
  const config: ChartConfig = {};
  filtered.forEach((item, idx) => {
    config[item.label] = {
      label: item.label,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
    };
  });

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
      <ChartContainer config={config} className="h-52 w-full aspect-auto">
        <PieChart>
          <ChartTooltip content={<ChartTooltipContent />} />
          <Pie
            data={filtered}
            dataKey="value"
            nameKey="label"
            innerRadius={48}
            outerRadius={78}
            paddingAngle={2}
          >
            {filtered.map((entry, idx) => (
              <Cell
                key={entry.label}
                fill={DONUT_COLORS[idx % DONUT_COLORS.length]}
              />
            ))}
          </Pie>
        </PieChart>
      </ChartContainer>

      <div className="space-y-2 text-xs">
        {filtered.map((item, idx) => (
          <div key={item.label} className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="size-2.5 rounded-full shrink-0"
                style={{
                  backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length],
                }}
              />
              <span className="truncate text-foreground">{item.label}</span>
            </div>
            <span className="tabular-nums font-medium text-foreground shrink-0">
              {formatIndianMetric(item.value, { compact, kind: "money" })}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
