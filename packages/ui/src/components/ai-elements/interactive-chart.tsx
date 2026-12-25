"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Card } from "@coridawn/ui/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@coridawn/ui/components/ui/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  BarChart3Icon,
  DownloadIcon,
  HistogramIcon,
  TableIcon,
  TrendingUpIcon,
} from "@coridawn/ui/components/ui/icons";
import { serializeFormulaSafeCsv } from "@coridawn/ui/lib/table-query";
import { cn } from "@coridawn/ui/lib/utils";

export interface InteractiveChartPoint {
  label: string;
  value: number | string;
  secondaryValue?: number | string;
}

export interface InteractiveChartData {
  title: string;
  subtitle?: string;
  chartType?: "bar" | "line" | "area";
  unit?: "money" | "quantity" | "count" | "percent";
  currency?: "INR" | "USD" | "EUR" | "NONE";
  primarySeriesLabel?: string;
  secondarySeriesLabel?: string;
  points: InteractiveChartPoint[];
  summaryMetrics?: Array<{ label: string; value: string }>;
}

type ViewMode = "bar" | "line" | "area" | "table";
type SeriesFilter = "primary" | "secondary" | "both";

function formatMetricValue(
  raw: number,
  unit: InteractiveChartData["unit"],
  currency: InteractiveChartData["currency"],
  compact = false,
): string {
  if (!Number.isFinite(raw)) return "0";
  if (unit === "percent") {
    return `${raw.toFixed(1)}%`;
  }
  if (unit === "money") {
    const symbol =
      currency === "USD"
        ? "$"
        : currency === "EUR"
          ? "€"
          : currency === "NONE"
            ? ""
            : "₹";
    if (compact) {
      const abs = Math.abs(raw);
      if (currency === "INR") {
        if (abs >= 1_00_00_000)
          return `${symbol}${(raw / 1_00_00_000).toFixed(1)}Cr`;
        if (abs >= 1_00_000) return `${symbol}${(raw / 1_00_000).toFixed(1)}L`;
        if (abs >= 1_000) return `${symbol}${(raw / 1_000).toFixed(1)}k`;
      } else {
        if (abs >= 1_000_000)
          return `${symbol}${(raw / 1_000_000).toFixed(1)}M`;
        if (abs >= 1_000) return `${symbol}${(raw / 1_000).toFixed(1)}k`;
      }
    }
    const locale = currency === "INR" ? "en-IN" : "en-US";
    return `${symbol}${raw.toLocaleString(locale, {
      maximumFractionDigits: Number.isInteger(raw) ? 0 : 2,
    })}`;
  }
  if (compact && Math.abs(raw) >= 1_000) {
    return `${(raw / 1_000).toFixed(1)}k`;
  }
  return raw.toLocaleString("en-IN", {
    maximumFractionDigits: Number.isInteger(raw) ? 0 : 2,
  });
}

function downloadChartCsv(
  title: string,
  primaryLabel: string,
  secondaryLabel: string | undefined,
  rows: Array<{ label: string; primary: number; secondary?: number }>,
) {
  if (typeof window === "undefined") return;
  const columns = secondaryLabel
    ? ["Category", primaryLabel, secondaryLabel]
    : ["Category", primaryLabel];
  const matrix = rows.map((r) =>
    secondaryLabel
      ? [r.label, String(r.primary), String(r.secondary ?? 0)]
      : [r.label, String(r.primary)],
  );
  const csv = serializeFormulaSafeCsv(columns, matrix);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug || "chart-data"}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function ScoutInteractiveChartCard({
  data,
  className,
}: {
  data: InteractiveChartData;
  className?: string;
}) {
  const [viewMode, setViewMode] = React.useState<ViewMode>(
    data.chartType ?? "bar",
  );
  const hasSecondary = Boolean(
    data.secondarySeriesLabel &&
    data.points.some((p) => p.secondaryValue !== undefined),
  );
  const [seriesFilter, setSeriesFilter] =
    React.useState<SeriesFilter>("primary");

  const primaryLabel = data.primarySeriesLabel || "Value";
  const secondaryLabel = data.secondarySeriesLabel;
  const unit = data.unit ?? "money";
  const currency = data.currency ?? "INR";

  const chartData = React.useMemo(
    () =>
      data.points.map((pt) => {
        const primary =
          typeof pt.value === "number"
            ? pt.value
            : Number(String(pt.value).replace(/[^0-9.-]/g, "")) || 0;
        const secondary =
          pt.secondaryValue !== undefined
            ? typeof pt.secondaryValue === "number"
              ? pt.secondaryValue
              : Number(String(pt.secondaryValue).replace(/[^0-9.-]/g, "")) || 0
            : undefined;
        return {
          label: pt.label,
          primary,
          ...(secondary !== undefined ? { secondary } : {}),
        };
      }),
    [data.points],
  );

  const chartConfig = React.useMemo<ChartConfig>(
    () => ({
      primary: {
        label: primaryLabel,
        color: "var(--chart-1)",
      },
      ...(secondaryLabel
        ? {
            secondary: {
              label: secondaryLabel,
              color: "var(--chart-2)",
            },
          }
        : {}),
    }),
    [primaryLabel, secondaryLabel],
  );

  const showPrimary = seriesFilter === "primary" || seriesFilter === "both";
  const showSecondary =
    hasSecondary && (seriesFilter === "secondary" || seriesFilter === "both");

  const summaryMetrics = React.useMemo(() => {
    if (data.summaryMetrics && data.summaryMetrics.length > 0) {
      return data.summaryMetrics;
    }
    if (chartData.length === 0) return [];
    const total = chartData.reduce((acc, r) => acc + r.primary, 0);
    const avg = total / chartData.length;
    const top = [...chartData].sort((a, b) => b.primary - a.primary)[0];
    return [
      ...(top
        ? [
            {
              label: "Top",
              value: `${top.label} (${formatMetricValue(top.primary, unit, currency, true)})`,
            },
          ]
        : []),
      { label: "Total", value: formatMetricValue(total, unit, currency) },
      { label: "Average", value: formatMetricValue(avg, unit, currency) },
    ];
  }, [chartData, currency, data.summaryMetrics, unit]);

  if (chartData.length === 0) return null;

  return (
    <Card
      data-slot="scout-interactive-chart"
      data-testid="assistant-chart-card"
      className={cn("gap-3 p-3.5", className)}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-control bg-surface-secondary text-foreground">
            <BarChart3Icon className="size-3.5" aria-hidden="true" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-foreground">
                {data.title}
              </span>
              <Badge variant="outline">
                {chartData.length} {chartData.length === 1 ? "item" : "items"}
              </Badge>
            </div>
            {data.subtitle && (
              <p className="text-xs text-muted-foreground">{data.subtitle}</p>
            )}
          </div>
        </div>

        {/* Chart mode switcher & CSV export */}
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant={viewMode === "bar" ? "secondary" : "tertiary"}
            aria-label="Bar chart view"
            aria-pressed={viewMode === "bar"}
            onClick={() => setViewMode("bar")}
          >
            <BarChart3Icon className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant={viewMode === "line" ? "secondary" : "tertiary"}
            aria-label="Line chart view"
            aria-pressed={viewMode === "line"}
            onClick={() => setViewMode("line")}
          >
            <TrendingUpIcon className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant={viewMode === "area" ? "secondary" : "tertiary"}
            aria-label="Area chart view"
            aria-pressed={viewMode === "area"}
            onClick={() => setViewMode("area")}
          >
            <HistogramIcon className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant={viewMode === "table" ? "secondary" : "tertiary"}
            aria-label="Data table view"
            aria-pressed={viewMode === "table"}
            onClick={() => setViewMode("table")}
          >
            <TableIcon className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="tertiary"
            aria-label={`Export ${data.title} as CSV`}
            onClick={() =>
              downloadChartCsv(
                data.title,
                primaryLabel,
                secondaryLabel,
                chartData,
              )
            }
          >
            <DownloadIcon className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Series toggle when dual metrics exist (e.g. Revenue & Units Sold) */}
      {hasSecondary && secondaryLabel && viewMode !== "table" && (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant={seriesFilter === "primary" ? "secondary" : "tertiary"}
            onClick={() => setSeriesFilter("primary")}
          >
            {primaryLabel}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={seriesFilter === "secondary" ? "secondary" : "tertiary"}
            onClick={() => setSeriesFilter("secondary")}
          >
            {secondaryLabel}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={seriesFilter === "both" ? "secondary" : "tertiary"}
            onClick={() => setSeriesFilter("both")}
          >
            Compare both
          </Button>
        </div>
      )}

      {/* Visualization Canvas or Table */}
      {viewMode === "table" ? (
        <div className="overflow-x-auto border-t border-border/50 pt-2">
          <Table borderless>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs font-medium">Category</TableHead>
                <TableHead className="text-right text-xs font-medium">
                  {primaryLabel}
                </TableHead>
                {hasSecondary && secondaryLabel && (
                  <TableHead className="text-right text-xs font-medium">
                    {secondaryLabel}
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {chartData.map((row) => (
                <TableRow key={row.label}>
                  <TableCell className="text-xs font-medium">
                    {row.label}
                  </TableCell>
                  <TableCell className="text-right text-xs font-medium tabular-nums">
                    {formatMetricValue(row.primary, unit, currency)}
                  </TableCell>
                  {hasSecondary && secondaryLabel && (
                    <TableCell className="text-right text-xs tabular-nums">
                      {formatMetricValue(row.secondary ?? 0, "count", "NONE")}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="border-t border-border/50 pt-2.5">
          <ChartContainer config={chartConfig} className="h-52 w-full">
            {viewMode === "line" ? (
              <LineChart
                data={chartData}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  interval={0}
                  tickFormatter={(v: string) =>
                    v.length > 12 ? `${v.slice(0, 11)}…` : v
                  }
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  width={48}
                  tickFormatter={(v: number) =>
                    seriesFilter === "secondary"
                      ? formatMetricValue(v, "count", "NONE", true)
                      : formatMetricValue(v, unit, currency, true)
                  }
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={(val, name) => {
                        const num = Number(val) || 0;
                        const isSec = name === "secondary";
                        return (
                          <span className="font-medium tabular-nums">
                            {isSec
                              ? formatMetricValue(num, "count", "NONE")
                              : formatMetricValue(num, unit, currency)}
                          </span>
                        );
                      }}
                    />
                  }
                />
                {showPrimary && (
                  <Line
                    type="monotone"
                    dataKey="primary"
                    name={primaryLabel}
                    stroke="var(--color-primary)"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2 }}
                  />
                )}
                {showSecondary && (
                  <Line
                    type="monotone"
                    dataKey="secondary"
                    name={secondaryLabel}
                    stroke="var(--color-secondary)"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={false}
                    activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2 }}
                  />
                )}
              </LineChart>
            ) : viewMode === "area" ? (
              <AreaChart
                data={chartData}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  interval={0}
                  tickFormatter={(v: string) =>
                    v.length > 12 ? `${v.slice(0, 11)}…` : v
                  }
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  width={48}
                  tickFormatter={(v: number) =>
                    seriesFilter === "secondary"
                      ? formatMetricValue(v, "count", "NONE", true)
                      : formatMetricValue(v, unit, currency, true)
                  }
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={(val, name) => {
                        const num = Number(val) || 0;
                        const isSec = name === "secondary";
                        return (
                          <span className="font-medium tabular-nums">
                            {isSec
                              ? formatMetricValue(num, "count", "NONE")
                              : formatMetricValue(num, unit, currency)}
                          </span>
                        );
                      }}
                    />
                  }
                />
                {showPrimary && (
                  <Area
                    type="monotone"
                    dataKey="primary"
                    name={primaryLabel}
                    fill="var(--color-primary)"
                    fillOpacity={0.2}
                    stroke="var(--color-primary)"
                    strokeWidth={2}
                  />
                )}
                {showSecondary && (
                  <Area
                    type="monotone"
                    dataKey="secondary"
                    name={secondaryLabel}
                    fill="var(--color-secondary)"
                    fillOpacity={0.18}
                    stroke="var(--color-secondary)"
                    strokeWidth={2}
                  />
                )}
              </AreaChart>
            ) : (
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  interval={0}
                  tickFormatter={(v: string) =>
                    v.length > 12 ? `${v.slice(0, 11)}…` : v
                  }
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  width={48}
                  tickFormatter={(v: number) =>
                    seriesFilter === "secondary"
                      ? formatMetricValue(v, "count", "NONE", true)
                      : formatMetricValue(v, unit, currency, true)
                  }
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={(val, name) => {
                        const num = Number(val) || 0;
                        const isSec = name === "secondary";
                        return (
                          <span className="font-medium tabular-nums">
                            {isSec
                              ? formatMetricValue(num, "count", "NONE")
                              : formatMetricValue(num, unit, currency)}
                          </span>
                        );
                      }}
                    />
                  }
                />
                {showPrimary && (
                  <Bar
                    dataKey="primary"
                    name={primaryLabel}
                    fill="var(--color-primary)"
                    barSize={26}
                    radius={[6, 6, 0, 0]}
                  />
                )}
                {showSecondary && (
                  <Bar
                    dataKey="secondary"
                    name={secondaryLabel}
                    fill="var(--color-secondary)"
                    barSize={26}
                    radius={[6, 6, 0, 0]}
                  />
                )}
              </BarChart>
            )}
          </ChartContainer>
        </div>
      )}

      {/* Summary KPI footer — borderless hairline strip */}
      {summaryMetrics.length > 0 && (
        <div className="grid grid-cols-3 divide-x divide-border-subdued border-t border-border-subdued">
          {summaryMetrics.slice(0, 3).map((m) => (
            <div
              key={m.label}
              className="flex min-w-0 flex-col gap-0.5 px-2.5 py-2"
            >
              <span className="truncate text-caption text-muted-foreground">
                {m.label}
              </span>
              <span className="truncate text-caption font-semibold tabular-nums text-foreground">
                {m.value}
              </span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
