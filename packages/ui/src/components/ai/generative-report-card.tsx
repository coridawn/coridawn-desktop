"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@coridawn/ui/components/ui/chart";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@coridawn/ui/components/ui/collapsible";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  ArrowUpRightIcon,
  ChevronDownIcon,
  DownloadIcon,
} from "@coridawn/ui/components/ui/icons";
import { serializeFormulaSafeCsv } from "@coridawn/ui/lib/table-query";
import { cn } from "@coridawn/ui/lib/utils";

export interface GenerativeReportMetric {
  key: string;
  label: string;
  value: string;
  kind?: "money" | "count" | "quantity" | "date" | "text";
}

export interface GenerativeReportChart {
  type: "bar" | "area";
  title: string;
  points: Array<{
    label: string;
    value: string;
  }>;
}

export interface GenerativeReportCardProps {
  title: string;
  summary: string;
  periodLabel?: string;
  totals?: GenerativeReportMetric[];
  columns?: string[];
  rows?: Array<Record<string, string>>;
  chart?: GenerativeReportChart;
  link?: string;
  onOpenReport?: (href: string) => void;
  onOpenReader?: () => void;
  className?: string;
}

const REPORT_CHART_CONFIG: ChartConfig = {
  amount: {
    label: "Amount (INR)",
    color: "var(--chart-1)",
  },
};

function formatCompactInr(raw: number): string {
  if (!Number.isFinite(raw) || raw === 0) return "₹0";
  const sign = raw < 0 ? "-" : "";
  const abs = Math.abs(raw);
  if (abs >= 1_00_00_000) {
    return `${sign}₹${(abs / 1_00_00_000).toFixed(abs >= 10_00_00_000 ? 0 : 1)}Cr`;
  }
  if (abs >= 1_00_000) {
    return `${sign}₹${(abs / 1_00_000).toFixed(abs >= 10_00_000 ? 0 : 1)}L`;
  }
  if (abs >= 1_000) {
    return `${sign}₹${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}K`;
  }
  return `${sign}₹${Math.round(abs).toLocaleString("en-IN")}`;
}

function triggerCsvDownload(
  filename: string,
  columns: string[],
  rows: Array<Record<string, string>>,
) {
  if (typeof window === "undefined") return;
  const csvContent = serializeFormulaSafeCsv(
    columns,
    rows.map((r) => columns.map((col) => r[col] ?? "")),
  );
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function GenerativeReportCard({
  title,
  summary,
  periodLabel,
  totals = [],
  columns = [],
  rows = [],
  chart,
  link = "/reports",
  onOpenReport,
  onOpenReader,
  className,
}: GenerativeReportCardProps) {
  const [breakdownOpen, setBreakdownOpen] = React.useState(false);
  const gradientId = React.useId().replace(/:/g, "");

  const chartData = React.useMemo(() => {
    if (!chart?.points) return [];
    return chart.points.map((p) => ({
      label: p.label,
      amount: Number(p.value) || 0,
    }));
  }, [chart]);

  // Single quiet metadata line — never duplicate period strings (even with different dashes/slashes)
  const subtitle = React.useMemo(() => {
    const cleanPeriod = periodLabel?.trim();
    const cleanSummary = summary?.trim();
    if (cleanPeriod && cleanSummary) {
      const digits = (s: string) => s.replace(/[^0-9]/g, "");
      if (
        cleanSummary.toLowerCase().includes(cleanPeriod.toLowerCase()) ||
        /^period\b/i.test(cleanSummary) ||
        (digits(cleanPeriod).length >= 8 &&
          digits(cleanSummary) === digits(cleanPeriod))
      ) {
        return cleanPeriod;
      }
      return `${cleanPeriod} · ${cleanSummary}`;
    }
    return cleanPeriod || cleanSummary || "";
  }, [periodLabel, summary]);

  // Deduplicate KPI metrics against table rows (never show 2 identical datasets)
  const kpiLabels = React.useMemo(
    () => new Set(totals.slice(0, 4).map((m) => m.label.trim().toLowerCase())),
    [totals],
  );
  const extraRows = React.useMemo(() => {
    if (columns.length < 2 || rows.length === 0) return rows;
    const labelCol = columns[0]!;
    return rows.filter(
      (r) => !kpiLabels.has((r[labelCol] ?? "").trim().toLowerCase()),
    );
  }, [columns, rows, kpiLabels]);

  const handleExportCsv = () => {
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    triggerCsvDownload(`${slug || "report"}.csv`, columns, rows);
  };

  return (
    <div
      data-slot="generative-report-card"
      data-testid="assistant-report-card"
      className={cn(
        "flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card",
        className,
      )}
    >
      {/* Compact Single-Line Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border-subdued px-3.5 py-2.5">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-label font-semibold text-foreground">
            {title}
          </span>
          {subtitle && (
            <span className="truncate text-caption text-muted-foreground">
              {subtitle}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {columns.length > 0 && rows.length > 0 && (
            <Button
              type="button"
              size="icon"
              shape="control"
              variant="tertiary"
              className="size-7"
              onClick={handleExportCsv}
              title={`Export ${title} as CSV`}
              aria-label={`Export ${title} as CSV`}
            >
              <DownloadIcon className="size-3.5" aria-hidden="true" />
            </Button>
          )}
          {onOpenReader && (
            <Button
              type="button"
              size="sm"
              shape="control"
              variant="secondary"
              data-testid="scout-open-report-reader-btn"
              onClick={onOpenReader}
            >
              <span>Open report</span>
              <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
            </Button>
          )}
          {onOpenReport && !onOpenReader && (
            <Button
              type="button"
              size="sm"
              shape="control"
              variant="secondary"
              onClick={() => onOpenReport(link)}
            >
              <span>Open report</span>
              <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {/* Borderless Hairline Metric Grid (ZERO nested gray boxes, ZERO orphan half-row) */}
      {totals.length > 0 && (
        <div
          className={cn(
            "grid divide-x divide-y divide-border-subdued border-b border-border-subdued",
            totals.length === 1 ? "grid-cols-1" : "grid-cols-2",
          )}
        >
          {totals.slice(0, 4).map((item, idx, arr) => (
            <div
              key={`${item.key}-${idx}`}
              className={cn(
                "flex min-w-0 flex-col gap-0.5 bg-card px-3.5 py-2.5",
                arr.length === 3 && idx === 2 && "col-span-2",
              )}
            >
              <span className="truncate text-caption text-muted-foreground">
                {item.label}
              </span>
              <span className="truncate text-heading-sm font-semibold tabular-nums text-foreground">
                {item.kind === "money" ? (
                  <Money value={item.value} tabular />
                ) : (
                  item.value
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Single Clean Visualization */}
      {chart && chartData.length > 0 && (
        <div className="px-3.5 py-3">
          {chart.title && (
            <p className="mb-2 text-caption font-medium text-muted-foreground">
              {chart.title}
            </p>
          )}
          <ChartContainer config={REPORT_CHART_CONFIG} className="h-40 w-full">
            {chart.type === "area" ? (
              <AreaChart
                data={chartData}
                margin={{ top: 6, right: 6, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor="var(--color-amount)"
                      stopOpacity={0.18}
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--color-amount)"
                      stopOpacity={0}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  vertical={false}
                  strokeDasharray="3 3"
                  stroke="var(--border)"
                />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                  fontSize={10}
                  tickFormatter={(v: string) =>
                    v && v.length > 9 ? `${v.slice(0, 8)}…` : v
                  }
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  width={56}
                  tickFormatter={(v) => formatCompactInr(Number(v))}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={(val) => (
                        <span className="font-semibold tabular-nums">
                          {formatCompactInr(Number(val))}
                        </span>
                      )}
                    />
                  }
                />
                <Area
                  type="monotone"
                  dataKey="amount"
                  fill={`url(#${gradientId})`}
                  stroke="var(--color-amount)"
                  strokeWidth={2}
                  activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2 }}
                />
              </AreaChart>
            ) : (
              <BarChart
                data={chartData}
                margin={{ top: 6, right: 6, left: -12, bottom: 0 }}
              >
                <CartesianGrid
                  vertical={false}
                  strokeDasharray="3 3"
                  stroke="var(--border)"
                />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                  fontSize={10}
                  tickFormatter={(v: string) =>
                    v && v.length > 9 ? `${v.slice(0, 8)}…` : v
                  }
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  width={56}
                  tickFormatter={(v) => formatCompactInr(Number(v))}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={(val) => (
                        <span className="font-semibold tabular-nums">
                          {formatCompactInr(Number(val))}
                        </span>
                      )}
                    />
                  }
                />
                <Bar
                  dataKey="amount"
                  fill="var(--color-amount)"
                  barSize={26}
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            )}
          </ChartContainer>
        </div>
      )}

      {/* Optional Non-Duplicate Breakdown (Collapsible) */}
      {columns.length > 0 && extraRows.length > 0 && (
        <Collapsible
          open={breakdownOpen}
          onOpenChange={setBreakdownOpen}
          className="border-t border-border-subdued"
        >
          <CollapsibleTrigger
            type="button"
            className="flex w-full items-center justify-between px-3.5 py-2 text-caption font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <span>
              {breakdownOpen
                ? "Hide breakdown"
                : `View breakdown (${extraRows.length} ${extraRows.length === 1 ? "item" : "items"})`}
            </span>
            <ChevronDownIcon
              className={cn(
                "size-3.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                breakdownOpen && "rotate-180",
              )}
              aria-hidden="true"
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="overflow-x-auto border-t border-border-subdued">
              <Table borderless>
                <TableHeader>
                  <TableRow>
                    {columns.map((col, idx) => (
                      <TableHead
                        key={col}
                        className={cn(
                          "text-caption font-medium",
                          idx > 0 && "text-right",
                        )}
                      >
                        {col}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {extraRows.slice(0, 8).map((row, rowIdx) => (
                    <TableRow key={rowIdx}>
                      {columns.map((col, colIdx) => (
                        <TableCell
                          key={`${rowIdx}-${col}`}
                          className={cn(
                            "text-caption",
                            colIdx > 0 && "text-right tabular-nums font-medium",
                          )}
                        >
                          {row[col] ?? "—"}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}
