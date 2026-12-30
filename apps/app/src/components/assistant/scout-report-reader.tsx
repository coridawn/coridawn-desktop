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
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@coridawn/ui/components/ui/chart";
import {
  ChevronLeftIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileTextIcon,
  PanelLeftIcon,
} from "@coridawn/ui/components/ui/icons";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { serializeFormulaSafeCsv } from "@coridawn/ui/lib/table-query";
import { stripUuidsFromText } from "@coridawn/ai";
import type { ReportReaderArtifact } from "./indi-message-parts";

const READER_CHART_CONFIG: ChartConfig = {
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

function exportArtifactCsv(
  title: string,
  columns: string[],
  rows: Array<Record<string, string>>,
) {
  if (typeof window === "undefined") return;
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const csvContent = serializeFormulaSafeCsv(
    columns,
    rows.map((r) => columns.map((col) => r[col] ?? "")),
  );
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug || "scout-report"}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface ScoutReportReaderProps {
  artifact: ReportReaderArtifact;
  onBackToChat: () => void;
  onOpenReportRoute?: (href: string) => void;
  onDockToSidePanel?: () => void;
}

/**
 * Full-canvas reader view for structured reports and tables generated in Scout.
 */
export function ScoutReportReader({
  artifact,
  onBackToChat,
  onOpenReportRoute,
  onDockToSidePanel,
}: ScoutReportReaderProps) {
  const safeTitle = stripUuidsFromText(artifact.title) || "Financial Report";
  const safeSummary = artifact.summary
    ? stripUuidsFromText(artifact.summary)
    : "";
  const columns = artifact.columns ?? [];
  const rows = artifact.rows ?? [];
  const totals = artifact.totals ?? [];
  const [chartMode, setChartMode] = React.useState<"bar" | "area">(
    artifact.chart?.type === "area" ? "area" : "bar",
  );
  const gradientId = React.useId().replace(/:/g, "");
  const chartPoints = React.useMemo(
    () =>
      (artifact.chart?.points ?? []).map((p) => ({
        label: p.label,
        amount: Number(p.value) || 0,
      })),
    [artifact.chart],
  );

  return (
    <div
      data-testid="scout-report-reader"
      className="flex min-h-0 flex-1 flex-col bg-page-bg"
    >
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border/60 px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="tertiary"
            data-testid="scout-report-back-btn"
            onClick={onBackToChat}
          >
            <ChevronLeftIcon aria-hidden="true" />
            <span>Back to chat</span>
          </Button>
          <span
            aria-hidden="true"
            className="size-1 shrink-0 rounded-full bg-muted-foreground/40"
          />
          <div className="flex min-w-0 items-center gap-2">
            <FileTextIcon
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="truncate text-sm font-medium text-foreground">
              {safeTitle}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {columns.length > 0 && rows.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => exportArtifactCsv(safeTitle, columns, rows)}
            >
              <DownloadIcon className="size-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </Button>
          )}
          {onOpenReportRoute && artifact.link && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onOpenReportRoute(artifact.link!)}
            >
              <span>Open in Reports</span>
              <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
            </Button>
          )}
          {onDockToSidePanel && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={onDockToSidePanel}
            >
              <PanelLeftIcon className="size-3.5" aria-hidden="true" />
              <span>Open in side panel</span>
            </Button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
          <div className="flex flex-col gap-2 border-b border-border/60 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-foreground">
                {safeTitle}
              </h1>
              {artifact.periodLabel && (
                <Badge variant="outline">
                  {stripUuidsFromText(artifact.periodLabel)}
                </Badge>
              )}
            </div>
            {safeSummary && (
              <p className="text-sm leading-relaxed text-muted-foreground">
                {safeSummary}
              </p>
            )}
          </div>

          {/* Single Hero Visualization Surface (Polaris v2 Analytics style) */}
          {(totals.length > 0 ||
            (artifact.chart && chartPoints.length > 0)) && (
            <div className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card">
              {totals.length > 0 && (
                <div className="grid grid-cols-2 divide-x divide-y divide-border-subdued border-b border-border-subdued md:grid-cols-4 md:divide-y-0">
                  {totals.slice(0, 4).map((item, idx) => (
                    <div
                      key={`${item.key}-${idx}`}
                      className="flex min-w-0 flex-col gap-0.5 px-4 py-3"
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

              {artifact.chart && chartPoints.length > 0 && (
                <div className="flex flex-col gap-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">
                      {artifact.chart.title}
                    </span>
                    <div className="flex items-center gap-1 rounded-md bg-surface-secondary p-0.5">
                      <Button
                        type="button"
                        size="sm"
                        shape="control"
                        variant={chartMode === "bar" ? "secondary" : "tertiary"}
                        onClick={() => setChartMode("bar")}
                      >
                        Bar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        shape="control"
                        variant={
                          chartMode === "area" ? "secondary" : "tertiary"
                        }
                        onClick={() => setChartMode("area")}
                      >
                        Area
                      </Button>
                    </div>
                  </div>
                  <ChartContainer
                    config={READER_CHART_CONFIG}
                    className="h-60 w-full"
                  >
                    {chartMode === "area" ? (
                      <AreaChart
                        data={chartPoints}
                        margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient
                            id={gradientId}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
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
                          fontSize={11}
                        />
                        <YAxis
                          tickLine={false}
                          axisLine={false}
                          fontSize={11}
                          width={58}
                          tickFormatter={(val) => formatCompactInr(Number(val))}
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
                          stroke="var(--color-amount)"
                          fill={`url(#${gradientId})`}
                          strokeWidth={2}
                          activeDot={{
                            r: 4,
                            stroke: "var(--card)",
                            strokeWidth: 2,
                          }}
                        />
                      </AreaChart>
                    ) : (
                      <BarChart
                        data={chartPoints}
                        margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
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
                          fontSize={11}
                        />
                        <YAxis
                          tickLine={false}
                          axisLine={false}
                          fontSize={11}
                          width={58}
                          tickFormatter={(val) => formatCompactInr(Number(val))}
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
                          barSize={28}
                          radius={[6, 6, 0, 0]}
                        />
                      </BarChart>
                    )}
                  </ChartContainer>
                </div>
              )}
            </div>
          )}

          {columns.length > 0 && rows.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              <div className="overflow-x-auto">
                <Table borderless>
                  <TableHeader>
                    <TableRow>
                      {columns.map((col, idx) => (
                        <TableHead
                          key={col}
                          className={
                            idx > 0
                              ? "text-right text-caption font-medium"
                              : "text-caption font-medium"
                          }
                        >
                          {col}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row, rIdx) => (
                      <TableRow key={rIdx}>
                        {columns.map((col, cIdx) => (
                          <TableCell
                            key={col}
                            className={
                              cIdx > 0
                                ? "text-right text-label font-medium tabular-nums"
                                : "text-label"
                            }
                          >
                            {row[col] ?? "—"}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
