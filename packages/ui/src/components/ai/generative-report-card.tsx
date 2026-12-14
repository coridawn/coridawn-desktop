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
import { Card } from "@coridawn/ui/components/ui/card";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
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
import { Money } from "@coridawn/ui/components/ui/money";
import {
  DownloadIcon,
  ExternalLinkIcon,
  FileTextIcon,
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
  const chartData = React.useMemo(() => {
    if (!chart?.points) return [];
    return chart.points.map((p) => ({
      label: p.label,
      amount: Number(p.value) || 0,
    }));
  }, [chart]);

  const handleExportCsv = () => {
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    triggerCsvDownload(`${slug || "report"}.csv`, columns, rows);
  };

  return (
    <Card
      data-slot="generative-report-card"
      data-testid="assistant-report-card"
      className={cn("gap-3 p-3.5", className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-control bg-fill-secondary text-foreground">
            <FileTextIcon className="size-3.5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1 flex flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-sm text-foreground truncate">
                {title}
              </span>
              {periodLabel && (
                <Badge variant="outline">
                  {periodLabel}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{summary}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {columns.length > 0 && rows.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handleExportCsv}
              aria-label={`Export ${title} as CSV`}
            >
              <DownloadIcon className="size-3.5" aria-hidden="true" />
              <span>CSV</span>
            </Button>
          )}
          {onOpenReader && (
            <Button
              type="button"
              size="sm"
              variant="primary"
              data-testid="scout-open-report-reader-btn"
              onClick={onOpenReader}
            >
              <span>Open report</span>
              <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
            </Button>
          )}
          {onOpenReport && !onOpenReader && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onOpenReport(link)}
            >
              <span>Open in Reports</span>
              <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {totals.length > 0 && (
        <div className="grid grid-cols-2 gap-2 border-t border-border/50 pt-2.5">
          {totals.slice(0, 4).map((item, idx) => (
            <div
              key={`${item.key}-${idx}`}
              className="flex flex-col gap-0.5 rounded-control bg-surface-secondary/60 px-2.5 py-2"
            >
              <span className="truncate text-xs text-muted-foreground">
                {item.label}
              </span>
              <span className="text-sm font-semibold text-foreground tabular-nums">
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

      {chart && chartData.length > 0 && (
        <div className="border-t border-border/50 pt-2.5">
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">
            {chart.title}
          </p>
          <ChartContainer config={REPORT_CHART_CONFIG} className="h-36 w-full">
            {chart.type === "area" ? (
              <AreaChart
                data={chartData}
                margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                />
                <YAxis hide />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Area
                  type="monotone"
                  dataKey="amount"
                  fill="var(--color-amount)"
                  fillOpacity={0.2}
                  stroke="var(--color-amount)"
                  strokeWidth={2}
                />
              </AreaChart>
            ) : (
              <BarChart
                data={chartData}
                margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                />
                <YAxis hide />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar
                  dataKey="amount"
                  fill="var(--color-amount)"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            )}
          </ChartContainer>
        </div>
      )}

      {columns.length > 0 && rows.length > 0 && (
        <div className="overflow-x-auto border-t border-border/50 pt-2">
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((col, idx) => (
                  <TableHead
                    key={col}
                    className={cn(
                      "text-xs font-medium",
                      idx > 0 && "text-right",
                    )}
                  >
                    {col}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, 8).map((row, rowIdx) => (
                <TableRow key={rowIdx}>
                  {columns.map((col, colIdx) => (
                    <TableCell
                      key={`${rowIdx}-${col}`}
                      className={cn(
                        "text-xs",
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
      )}
    </Card>
  );
}
