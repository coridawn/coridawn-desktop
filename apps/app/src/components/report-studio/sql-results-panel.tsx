"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  suggestVisualization,
  type ResultVizType,
} from "@indisoftpro/services/reports/sql-engine";
import type { StudioQueryResult } from "@indisoftpro/services/reports/studio-types";
import { sanitizeCsvCell } from "@indisoftpro/ui/components/data-grid";
import type { DataGridFeatures } from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/ui/card";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@indisoftpro/ui/components/ui/chart";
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
  BarChart3Icon,
  DownloadIcon,
  RefreshCwIcon,
  TableIcon,
  TrendingUpIcon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { cn } from "@indisoftpro/ui/lib/utils";
import { RecordDataGrid } from "@/components/patterns/record-data-grid";

const MONEY_COL_HINT =
  /amount|total|revenue|balance|value|debit|credit|expense|tax|budget|cost|price|outstanding|sales|payable|receivable/i;
const DATE_COL_HINT = /date|_at$|month|period/i;
const PCT_COL_HINT = /pct|percent|ratio|rate|margin/i;

const CHART_PALETTE = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
  "var(--chart-7)",
  "var(--chart-8)",
];

const VIZ_LABELS: Record<ResultVizType, string> = {
  table: "Table",
  line: "Line",
  bar: "Bar",
  stacked_bar: "Stacked bar",
  donut: "Donut",
  kpi: "KPI",
};

function isNumericValue(raw: unknown): boolean {
  if (typeof raw === "number") return Number.isFinite(raw);
  if (typeof raw === "string") {
    const t = raw.trim();
    return t.length > 0 && /^-?\d+(?:\.\d+)?$/.test(t);
  }
  return false;
}

function downloadBlob(content: string, mime: string, filename: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export interface SqlResultsPanelProps {
  result: StudioQueryResult | null;
  isPreview: boolean;
  loading: boolean;
  errorMsg: string | null;
  autoPreview: boolean;
  onAutoPreviewChange: (enabled: boolean) => void;
  onRetry: () => void;
  onLoadStarter: () => void;
}

export function SqlResultsPanel({
  result,
  isPreview,
  loading,
  errorMsg,
  autoPreview,
  onAutoPreviewChange,
  onRetry,
  onLoadStarter,
}: SqlResultsPanelProps) {
  const columnsSignature = result?.columns.join("|") ?? "";
  const [vizOverride, setVizOverride] = React.useState<ResultVizType | null>(
    null,
  );
  const [lastSignature, setLastSignature] = React.useState("");

  React.useEffect(() => {
    if (columnsSignature !== lastSignature) {
      setLastSignature(columnsSignature);
      setVizOverride(null);
    }
  }, [columnsSignature, lastSignature]);

  const suggestion = React.useMemo<{
    type: ResultVizType;
    dimensionKey: string;
    measureKeys: string[];
  } | null>(() => {
    if (!result) return null;
    const vizType = suggestVisualization(result.columns, result.rows);
    const measureKeys = result.columns.filter((col) =>
      result.rows.some((r) => isNumericValue(r[col])),
    );
    const dimensionKey =
      result.columns.find((c) => !measureKeys.includes(c)) ??
      result.columns[0] ??
      "";
    return { type: vizType, dimensionKey, measureKeys };
  }, [result]);

  const activeViz: ResultVizType = vizOverride ?? suggestion?.type ?? "table";

  const tableColumns = React.useMemo<
    Array<ColumnDef<DataGridFeatures, Record<string, unknown>, unknown>>
  >(() => {
    if (!result) return [];
    return result.columns.map((colKey) => ({
      id: colKey,
      accessorFn: (row) => row[colKey] ?? "",
      header: () => <span className="font-mono text-xs">{colKey}</span>,
      cell: ({ row }) => {
        const val = row.original[colKey];
        if (val === null || val === undefined) {
          return <span className="text-muted-foreground">—</span>;
        }
        if (DATE_COL_HINT.test(colKey) && typeof val === "string") {
          return <DateText value={val} />;
        }
        if (isNumericValue(val)) {
          const dec = new Decimal(String(val));
          if (MONEY_COL_HINT.test(colKey)) {
            return <Money value={dec.toFixed(2)} alignRight />;
          }
          if (PCT_COL_HINT.test(colKey)) {
            return <span className="tabular-nums">{dec.toFixed(2)}%</span>;
          }
          return (
            <span className="tabular-nums">
              {dec.toNumber().toLocaleString("en-IN")}
            </span>
          );
        }
        return <span className="text-sm">{String(val)}</span>;
      },
    }));
  }, [result]);

  const chartSeries = React.useMemo(() => {
    if (!result || result.rows.length === 0) return [];
    const dimKey = suggestion?.dimensionKey ?? result.columns[0] ?? "";
    const measureKeys = suggestion?.measureKeys ?? [];
    return result.rows.slice(0, 30).map((row) => {
      const point: Record<string, string | number> = {
        label: String(row[dimKey] ?? "—"),
      };
      for (const mk of measureKeys) {
        const raw = row[mk];
        point[mk] = isNumericValue(raw) ? Number(raw) : 0;
      }
      return point;
    });
  }, [result, suggestion]);

  const chartConfig = React.useMemo<ChartConfig>(() => {
    const cfg: ChartConfig = {};
    const keys = suggestion?.measureKeys ?? [];
    keys.forEach((k, idx) => {
      cfg[k] = {
        label: k,
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
      };
    });
    return cfg;
  }, [suggestion]);

  const handleExportCsv = React.useCallback(() => {
    if (!result) return;
    const header = result.columns.map(sanitizeCsvCell).join(",");
    const lines = result.rows.map((r) =>
      result.columns.map((c) => sanitizeCsvCell(r[c])).join(","),
    );
    downloadBlob(
      [header, ...lines].join("\n"),
      "text/csv;charset=utf-8",
      `report-studio-${Date.now()}.csv`,
    );
  }, [result]);

  const handleExportJson = React.useCallback(() => {
    if (!result) return;
    downloadBlob(
      JSON.stringify(result.rows, null, 2),
      "application/json;charset=utf-8",
      `report-studio-${Date.now()}.json`,
    );
  }, [result]);

  return (
    <Frame data-testid="sql-results-panel">
      <FrameHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <FrameTitle>Query output</FrameTitle>
          {result && (
            <Badge
              variant={isPreview ? "warning-light" : "success-light"}
              data-testid="sql-results-badge"
            >
              {isPreview
                ? `Preview — first ${result.rowCount} rows`
                : `Results — ${result.rowCount} rows`}
            </Badge>
          )}
          {result && (
            <FrameDescription className="tabular-nums">
              {result.durationMs} ms
            </FrameDescription>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Switch
              id="sql-autopreview-switch"
              data-testid="sql-autopreview-switch"
              checked={autoPreview}
              onCheckedChange={onAutoPreviewChange}
            />
            <Label
              htmlFor="sql-autopreview-switch"
              className="cursor-pointer text-xs text-muted-foreground"
            >
              Auto-preview
            </Label>
          </div>

          {result && result.rows.length > 0 && (
            <Select
              value={activeViz}
              onValueChange={(v) => {
                if (v) setVizOverride(v as ResultVizType);
              }}
            >
              <SelectTrigger
                size="sm"
                aria-label="Visualization type"
                data-testid="sql-viz-select"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(VIZ_LABELS) as ResultVizType[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {VIZ_LABELS[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={!result || result.rows.length === 0}
            onClick={handleExportCsv}
          >
            <DownloadIcon className="size-3.5" aria-hidden="true" />
            CSV
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={!result || result.rows.length === 0}
            onClick={handleExportJson}
          >
            <DownloadIcon className="size-3.5" aria-hidden="true" />
            JSON
          </Button>
        </div>
      </FrameHeader>

      <FramePanel className="flex flex-col gap-3">
        {errorMsg && (
          <Alert variant="error" data-testid="sql-results-error">
            <TriangleAlertIcon className="size-4" aria-hidden="true" />
            <AlertTitle>Query execution issue</AlertTitle>
            <AlertDescription>{errorMsg}</AlertDescription>
            <AlertAction>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={onRetry}
              >
                <RefreshCwIcon className="size-3" aria-hidden="true" />
                Retry
              </Button>
            </AlertAction>
          </Alert>
        )}

        {loading && !result && (
          <div
            className="flex flex-col gap-2"
            data-testid="sql-results-skeleton"
          >
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-3/4" />
          </div>
        )}

        {!loading && !errorMsg && (!result || result.rows.length === 0) && (
          <Empty data-testid="sql-results-empty">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <TableIcon className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>
                {result
                  ? "No matching rows for this company"
                  : "Run a query to inspect live data"}
              </EmptyTitle>
              <EmptyDescription>
                {result
                  ? "The guarded query executed cleanly and returned 0 rows."
                  : "Press Ctrl/⌘ + Enter or click Run to execute against tenant-isolated reporting views."}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onLoadStarter}
              >
                <BarChart3Icon className="size-3.5" aria-hidden="true" />
                Load starter query
              </Button>
            </EmptyContent>
          </Empty>
        )}

        {result && result.rows.length > 0 && (
          <div
            className={cn(
              "transition-opacity duration-200",
              loading && "pointer-events-none opacity-60",
            )}
          >
            {activeViz === "kpi" && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {result.columns.map((colKey) => {
                  const val = result.rows[0]?.[colKey];
                  const isMoney =
                    MONEY_COL_HINT.test(colKey) && isNumericValue(val);
                  return (
                    <Card key={colKey}>
                      <CardHeader>
                        <CardTitle className="font-mono text-xs text-muted-foreground">
                          {colKey}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="text-lg font-semibold tabular-nums">
                        {isMoney ? (
                          <Money value={new Decimal(String(val)).toFixed(2)} />
                        ) : (
                          String(val ?? "—")
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}

            {(activeViz === "bar" || activeViz === "stacked_bar") &&
              suggestion &&
              suggestion.measureKeys.length > 0 && (
                <ChartContainer config={chartConfig} className="h-72 w-full">
                  <BarChart data={chartSeries}>
                    <CartesianGrid vertical={false} />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tickMargin={8}
                    />
                    <YAxis tickLine={false} axisLine={false} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    {suggestion.measureKeys.map((mk, idx) => (
                      <Bar
                        key={mk}
                        dataKey={mk}
                        stackId={
                          activeViz === "stacked_bar" ? "stack" : undefined
                        }
                        fill={CHART_PALETTE[idx % CHART_PALETTE.length]}
                        radius={[4, 4, 0, 0]}
                      />
                    ))}
                  </BarChart>
                </ChartContainer>
              )}

            {activeViz === "line" &&
              suggestion &&
              suggestion.measureKeys.length > 0 && (
                <ChartContainer config={chartConfig} className="h-72 w-full">
                  <LineChart data={chartSeries}>
                    <CartesianGrid vertical={false} />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tickMargin={8}
                    />
                    <YAxis tickLine={false} axisLine={false} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    {suggestion.measureKeys.map((mk, idx) => (
                      <Line
                        key={mk}
                        type="monotone"
                        dataKey={mk}
                        stroke={CHART_PALETTE[idx % CHART_PALETTE.length]}
                        strokeWidth={2}
                        dot={false}
                      />
                    ))}
                  </LineChart>
                </ChartContainer>
              )}

            {activeViz === "donut" &&
              suggestion &&
              suggestion.measureKeys[0] && (
                <ChartContainer config={chartConfig} className="h-72 w-full">
                  <PieChart>
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Pie
                      data={chartSeries}
                      dataKey={suggestion.measureKeys[0]}
                      nameKey="label"
                      innerRadius={56}
                      outerRadius={96}
                      paddingAngle={2}
                    >
                      {chartSeries.map((_, idx) => (
                        <Cell
                          key={idx}
                          fill={CHART_PALETTE[idx % CHART_PALETTE.length]}
                        />
                      ))}
                    </Pie>
                  </PieChart>
                </ChartContainer>
              )}

            {activeViz === "table" && (
              <RecordDataGrid
                data={result.rows}
                columns={tableColumns}
                getRowId={(_r, idx) => String(idx)}
                emptyMessage="Query returned 0 rows for the active company."
                paginate={result.rows.length > 25}
              />
            )}

            {activeViz !== "table" &&
              activeViz !== "kpi" &&
              (!suggestion || suggestion.measureKeys.length === 0) && (
                <Alert variant="info">
                  <TrendingUpIcon className="size-4" aria-hidden="true" />
                  <AlertTitle>No numeric measure column found</AlertTitle>
                  <AlertDescription>
                    Add a numeric aggregate column (such as SUM or COUNT) to
                    plot a chart, or switch back to Table view.
                  </AlertDescription>
                </Alert>
              )}
          </div>
        )}
      </FramePanel>
    </Frame>
  );
}
