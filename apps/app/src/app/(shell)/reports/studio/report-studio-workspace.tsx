"use client";
"use no memo";

import * as React from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import type {
  ReportingDatasetDefinition,
  ReportingDatasetKey,
  SavedReportRow,
  StudioQueryResult,
  VisualMeasureFn,
  VisualReportSpec,
} from "@indisoftpro/services/reports/studio-types";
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
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@indisoftpro/ui/components/ui/chart";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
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
  ArrowLeftIcon,
  ArrowRightIcon,
  BarChart3Icon,
  ClockIcon,
  ColumnsIcon,
  DownloadIcon,
  FileTextIcon,
  LockIcon,
  PlusIcon,
  RefreshCwIcon,
  TableIcon,
  TerminalIcon,
  TrashIcon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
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
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from "@indisoftpro/ui/components/ui/tabs";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import { RecordDataGrid } from "@/components/patterns/record-data-grid";
import { SceneHeader } from "@/components/shell/scene-header";
import { useCompanyHref } from "@/lib/company-urls";
import {
  deleteStudioReportAction,
  runGuardedSqlAction,
  runVisualReportAction,
  saveStudioReportAction,
} from "./actions";

const MEASURE_LABELS: Record<VisualMeasureFn, string> = {
  sum: "Sum",
  count: "Count",
  avg: "Average",
  min: "Minimum",
  max: "Maximum",
};

const STUDIO_CHART_CONFIG: ChartConfig = {
  value: { label: "Value", color: "var(--chart-1)" },
};

const MONEY_COL_HINT =
  /amount|total|revenue|balance|value|debit|credit|expense|tax|budget|cost|price|outstanding/i;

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

export interface ReportStudioWorkspaceProps {
  companyName: string;
  canEdit: boolean;
  hasVisualAccess: boolean;
  hasSqlAccess: boolean;
  planDisplayName: string;
  datasets: ReportingDatasetDefinition[];
  sqlExamples: Array<{ id: string; title: string; sql: string }>;
  initialSavedReports: SavedReportRow[];
  initialResult: StudioQueryResult | null;
}

export function ReportStudioWorkspace({
  companyName,
  canEdit,
  hasVisualAccess,
  hasSqlAccess,
  planDisplayName,
  datasets,
  sqlExamples,
  initialSavedReports,
  initialResult,
}: ReportStudioWorkspaceProps) {
  const hrefFor = useCompanyHref();
  const defaultDataset = datasets[0]!;

  const [activeTab, setActiveTab] = React.useState<"visual" | "sql" | "saved">(
    hasVisualAccess ? "visual" : hasSqlAccess ? "sql" : "visual",
  );
  const [visualSpec, setVisualSpec] = React.useState<VisualReportSpec>({
    datasetKey: defaultDataset.key,
    dimension: defaultDataset.defaultDimension,
    measureField: defaultDataset.defaultMeasureField,
    measureFn: defaultDataset.defaultMeasureFn,
    chartType: "bar",
    fromDate: "",
    toDate: "",
    limit: 50,
  });
  const [sqlText, setSqlText] = React.useState<string>(
    sqlExamples[0]?.sql ??
      "SELECT party_name, COUNT(*) AS invoice_count, SUM(total_amount) AS sales_total\nFROM reporting.rpt_invoices\nGROUP BY party_name\nORDER BY sales_total DESC",
  );

  const [savedReports, setSavedReports] =
    React.useState<SavedReportRow[]>(initialSavedReports);
  const [result, setResult] = React.useState<StudioQueryResult | null>(
    initialResult,
  );
  const [running, setRunning] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Save report dialog state
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [saveName, setSaveName] = React.useState("");
  const [saveDesc, setSaveDesc] = React.useState("");
  const [saveShared, setSaveShared] = React.useState(true);
  const [saving, setSaving] = React.useState(false);

  const activeDataset = React.useMemo(
    () =>
      datasets.find((d) => d.key === visualSpec.datasetKey) ?? defaultDataset,
    [datasets, defaultDataset, visualSpec.datasetKey],
  );

  const groupFields = React.useMemo(
    () => activeDataset.fields.filter((f) => f.canGroupBy),
    [activeDataset],
  );
  const measureFields = React.useMemo(
    () => activeDataset.fields.filter((f) => f.canMeasure),
    [activeDataset],
  );

  const handleDatasetChange = (nextKey: ReportingDatasetKey) => {
    const ds = datasets.find((d) => d.key === nextKey);
    if (!ds) return;
    setVisualSpec((prev) => ({
      ...prev,
      datasetKey: ds.key,
      dimension: ds.defaultDimension,
      measureField: ds.defaultMeasureField,
      measureFn: ds.defaultMeasureFn,
    }));
  };

  const runVisual = async (specOverride?: VisualReportSpec) => {
    const spec = specOverride ?? visualSpec;
    setRunning(true);
    setErrorMsg(null);
    try {
      const res = await runVisualReportAction({
        ...spec,
        fromDate: spec.fromDate || null,
        toDate: spec.toDate || null,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setResult(res.data);
    } finally {
      setRunning(false);
    }
  };

  const runSql = async (queryOverride?: string) => {
    const sqlQuery = queryOverride ?? sqlText;
    setRunning(true);
    setErrorMsg(null);
    try {
      const res = await runGuardedSqlAction({ sqlText: sqlQuery, limit: 200 });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setResult(res.data);
    } finally {
      setRunning(false);
    }
  };

  const handleSaveReport = async () => {
    const cleanName = saveName.trim();
    if (!cleanName) return;
    const saveMode: "visual" | "sql" = activeTab === "sql" ? "sql" : "visual";
    setSaving(true);
    try {
      const res = await saveStudioReportAction({
        name: cleanName,
        description: saveDesc.trim() || null,
        mode: saveMode,
        datasetKey: saveMode === "visual" ? visualSpec.datasetKey : null,
        specJson: saveMode === "visual" ? visualSpec : {},
        sqlQuery: saveMode === "sql" ? sqlText : null,
        isShared: saveShared,
      });
      if (!res.ok) {
        toastManager.add({
          type: "error",
          title: "Save failed",
          description: res.error,
        });
        return;
      }
      setSavedReports((prev) => [res.data, ...prev]);
      setSaveOpen(false);
      setSaveName("");
      setSaveDesc("");
      toastManager.add({
        type: "success",
        title: "Report saved",
        description: `"${res.data.name}" is now available in Saved Reports.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSaved = async (reportId: string) => {
    const res = await deleteStudioReportAction(reportId);
    if (!res.ok) {
      toastManager.add({
        type: "error",
        title: "Delete failed",
        description: res.error,
      });
      return;
    }
    setSavedReports((prev) => prev.filter((r) => r.id !== reportId));
    toastManager.add({
      type: "info",
      title: "Saved report deleted",
      description: "Removed from your workspace catalog.",
    });
  };

  const handleLoadSaved = (item: SavedReportRow) => {
    if (item.mode === "sql" && item.sqlQuery) {
      setSqlText(item.sqlQuery);
      setActiveTab("sql");
      void runSql(item.sqlQuery);
      return;
    }
    const spec = item.specJson as Partial<VisualReportSpec>;
    if (spec && spec.datasetKey) {
      const nextSpec: VisualReportSpec = {
        datasetKey: spec.datasetKey,
        dimension: spec.dimension ?? defaultDataset.defaultDimension,
        measureField: spec.measureField ?? defaultDataset.defaultMeasureField,
        measureFn: spec.measureFn ?? "sum",
        chartType: spec.chartType ?? "bar",
        fromDate: spec.fromDate ?? "",
        toDate: spec.toDate ?? "",
        limit: spec.limit ?? 50,
      };
      setVisualSpec(nextSpec);
      setActiveTab("visual");
      void runVisual(nextSpec);
    }
  };

  const handleExportCsv = () => {
    if (!result || result.columns.length === 0) return;
    const header = result.columns.map((c) => sanitizeCsvCell(c)).join(",");
    const lines = result.rows.map((row) =>
      result.columns
        .map((col) => {
          const val = row[col];
          const str = val === null || val === undefined ? "" : String(val);
          return sanitizeCsvCell(str);
        })
        .join(","),
    );
    downloadBlob(
      [header, ...lines].join("\r\n"),
      "text/csv;charset=utf-8",
      `report-studio-${activeTab}.csv`,
    );
  };

  const handleExportJson = () => {
    if (!result) return;
    downloadBlob(
      JSON.stringify(result.rows, null, 2),
      "application/json",
      `report-studio-${activeTab}.json`,
    );
  };

  const summaryMeasure = React.useMemo(() => {
    if (!result || result.rows.length === 0) return null;
    const preferredCol = result.columns.find((c) =>
      c === "metric_value"
        ? true
        : MONEY_COL_HINT.test(c) &&
          result.rows.some((r) => isNumericValue(r[c])),
    );
    if (!preferredCol) return null;
    let total = new Decimal(0);
    for (const row of result.rows) {
      const v = row[preferredCol];
      if (isNumericValue(v)) {
        try {
          total = total.plus(new Decimal(String(v)));
        } catch {
          // skip non-decimal
        }
      }
    }
    const isCount =
      (activeTab === "visual" && visualSpec.measureFn === "count") ||
      /count/i.test(preferredCol);
    return {
      column: preferredCol,
      total: total.toFixed(isCount ? 0 : 2),
      isCount,
    };
  }, [result, activeTab, visualSpec.measureFn]);

  const chartSeries = React.useMemo(() => {
    if (!result || result.rows.length === 0 || result.columns.length < 2) {
      return [];
    }
    const labelCol =
      result.columns.find((c) => c === "dimension") ?? result.columns[0]!;
    const valueCol =
      result.columns.find(
        (c) =>
          c !== labelCol &&
          (c === "metric_value" ||
            result.rows.some((r) => isNumericValue(r[c]))),
      ) ?? result.columns[1]!;
    return result.rows.slice(0, 20).map((row) => ({
      label: String(row[labelCol] ?? "—"),
      value: isNumericValue(row[valueCol])
        ? new Decimal(String(row[valueCol])).toDecimalPlaces(2).toNumber()
        : 0,
    }));
  }, [result]);

  const tableColumns = React.useMemo<
    ColumnDef<DataGridFeatures, Record<string, unknown>, unknown>[]
  >(() => {
    if (!result) return [];
    return result.columns.map((col) => ({
      id: col,
      accessorFn: (row) => row[col] ?? "",
      header: col.replace(/_/g, " "),
      cell: ({ row }) => {
        const raw = row.original[col];
        if (raw === null || raw === undefined || raw === "") {
          return <span className="text-muted-foreground">—</span>;
        }
        const str = String(raw);
        const treatAsMoney =
          (col === "metric_value" && visualSpec.measureFn !== "count") ||
          (MONEY_COL_HINT.test(col) &&
            !/count/i.test(col) &&
            isNumericValue(raw));
        if (treatAsMoney) {
          return <Money value={str} alignRight />;
        }
        return <span className="text-sm text-foreground">{str}</span>;
      },
      meta: {
        headerTitle: col.replace(/_/g, " "),
        cellClassName: isNumericValue(result.rows[0]?.[col])
          ? "text-right tabular-nums"
          : undefined,
      },
    }));
  }, [result, visualSpec.measureFn]);

  return (
    <main className="flex flex-col gap-6 px-4 py-4 @3xl/main:px-6">
      <SceneHeader
        icon={
          <BarChart3Icon className="size-5 text-chart-1" aria-hidden="true" />
        }
        title="Report Studio"
        description={`Custom visual queries and guarded read-only SQL analytics for ${companyName}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              render={<Link href={hrefFor("/reports")} />}
            >
              <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
              All reports
            </Button>
            {(hasVisualAccess || hasSqlAccess) && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="studio-export-csv"
                  disabled={!result || result.rows.length === 0}
                  onClick={handleExportCsv}
                >
                  <DownloadIcon className="size-3.5" aria-hidden="true" />
                  Export CSV
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!result || result.rows.length === 0}
                  onClick={handleExportJson}
                >
                  Export JSON
                </Button>
                {canEdit && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="studio-save-btn"
                    disabled={
                      (activeTab === "sql" && !hasSqlAccess) ||
                      (activeTab === "visual" && !hasVisualAccess)
                    }
                    onClick={() => setSaveOpen(true)}
                  >
                    <PlusIcon className="size-3.5" aria-hidden="true" />
                    Save report
                  </Button>
                )}
              </>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={activeTab}
          onValueChange={(next) => {
            if (next === "visual" || next === "sql" || next === "saved") {
              setActiveTab(next);
              setErrorMsg(null);
            }
          }}
        >
          <TabsList>
            <TabsTrigger value="visual">
              <ColumnsIcon className="size-3.5" aria-hidden="true" />
              Visual Builder
            </TabsTrigger>
            <TabsTrigger value="sql">
              <TerminalIcon className="size-3.5" aria-hidden="true" />
              SQL Studio (Scale)
            </TabsTrigger>
            <TabsTrigger value="saved">
              <FileTextIcon className="size-3.5" aria-hidden="true" />
              Saved Reports ({savedReports.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2">
          <Badge variant="outline">Plan: {planDisplayName}</Badge>
          {hasSqlAccess && (
            <Badge variant="success-light">Read-Only Guarded SQL Active</Badge>
          )}
        </div>
      </div>

      {activeTab === "visual" &&
        (!hasVisualAccess ? (
          <Frame>
            <FrameHeader>
              <FrameTitle className="flex items-center gap-2">
                <LockIcon className="size-4 text-warning" aria-hidden="true" />
                Visual Report Studio requires Pro or Scale
              </FrameTitle>
              <FrameDescription>
                Slice vouchers, invoices, bills, stock valuations, and cost
                centre splits dynamically on Pro or Scale plans.
              </FrameDescription>
            </FrameHeader>
            <FramePanel>
              <Button
                size="sm"
                variant="primary"
                render={<Link href={hrefFor("/billing/plans")} />}
              >
                Upgrade plan
                <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              </Button>
            </FramePanel>
          </Frame>
        ) : (
          <Frame>
            <FrameHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <FrameTitle>Query builder</FrameTitle>
                <FrameDescription>
                  Select a reconciled reporting dataset, grouping dimension, and
                  measure.
                </FrameDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="primary"
                data-testid="studio-visual-run"
                disabled={running}
                onClick={() => void runVisual()}
              >
                <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                {running ? "Running…" : "Run visual query"}
              </Button>
            </FrameHeader>
            <FramePanel className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label>Dataset</Label>
                <Select
                  value={visualSpec.datasetKey}
                  onValueChange={(val) => {
                    if (val) handleDatasetChange(val as ReportingDatasetKey);
                  }}
                >
                  <SelectTrigger aria-label="Reporting dataset">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {datasets.map((ds) => (
                      <SelectItem key={ds.key} value={ds.key}>
                        {ds.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Group by dimension</Label>
                <Select
                  value={visualSpec.dimension}
                  onValueChange={(val) => {
                    if (val)
                      setVisualSpec((prev) => ({ ...prev, dimension: val }));
                  }}
                >
                  <SelectTrigger aria-label="Group by dimension">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {groupFields.map((f) => (
                      <SelectItem key={f.key} value={f.key}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Measure field</Label>
                <Select
                  value={visualSpec.measureField}
                  onValueChange={(val) => {
                    if (val)
                      setVisualSpec((prev) => ({ ...prev, measureField: val }));
                  }}
                >
                  <SelectTrigger aria-label="Measure field">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {measureFields.map((f) => (
                      <SelectItem key={f.key} value={f.key}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Aggregation</Label>
                <Select
                  value={visualSpec.measureFn}
                  onValueChange={(val) => {
                    if (val)
                      setVisualSpec((prev) => ({
                        ...prev,
                        measureFn: val as VisualMeasureFn,
                      }));
                  }}
                >
                  <SelectTrigger aria-label="Measure aggregation">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(MEASURE_LABELS) as VisualMeasureFn[]).map(
                      (fn) => (
                        <SelectItem key={fn} value={fn}>
                          {MEASURE_LABELS[fn]}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Chart view</Label>
                <Select
                  value={visualSpec.chartType}
                  onValueChange={(val) => {
                    if (val === "bar" || val === "line" || val === "table") {
                      setVisualSpec((prev) => ({ ...prev, chartType: val }));
                    }
                  }}
                >
                  <SelectTrigger aria-label="Visualization type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bar">Bar chart</SelectItem>
                    <SelectItem value="line">Line chart</SelectItem>
                    <SelectItem value="table">Table only</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:col-span-2">
                <div className="space-y-1.5">
                  <Label htmlFor="studio-from">From</Label>
                  <Input
                    id="studio-from"
                    type="date"
                    value={visualSpec.fromDate ?? ""}
                    onChange={(e) =>
                      setVisualSpec((prev) => ({
                        ...prev,
                        fromDate: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="studio-to">To</Label>
                  <Input
                    id="studio-to"
                    type="date"
                    value={visualSpec.toDate ?? ""}
                    onChange={(e) =>
                      setVisualSpec((prev) => ({
                        ...prev,
                        toDate: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>
            </FramePanel>
          </Frame>
        ))}

      {activeTab === "sql" &&
        (!hasSqlAccess ? (
          <Frame>
            <FrameHeader>
              <FrameTitle className="flex items-center gap-2">
                <LockIcon className="size-4 text-warning" aria-hidden="true" />
                Guarded SQL Studio is included on Scale
              </FrameTitle>
              <FrameDescription>
                Write tenant-isolated SELECT / CTE queries against curated{" "}
                <code className="font-mono text-xs">reporting.rpt_*</code> views
                under a strict read-only Postgres transaction with automatic
                cost &amp; timeout protection.
              </FrameDescription>
            </FrameHeader>
            <FramePanel>
              <Button
                size="sm"
                variant="primary"
                render={<Link href={hrefFor("/billing/plans")} />}
              >
                Upgrade to Scale
                <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              </Button>
            </FramePanel>
          </Frame>
        ) : (
          <Frame>
            <FrameHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <FrameTitle>Read-only SQL editor</FrameTitle>
                <FrameDescription>
                  Allowed sources:{" "}
                  <span className="font-mono text-xs">
                    reporting.rpt_vouchers, rpt_invoices, rpt_bills,
                    rpt_ledger_entries, rpt_parties, rpt_items_stock,
                    rpt_cost_centres, rpt_budgets
                  </span>
                </FrameDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="primary"
                data-testid="studio-sql-run"
                disabled={running || !sqlText.trim()}
                onClick={() => void runSql()}
              >
                <TerminalIcon className="size-3.5" aria-hidden="true" />
                {running ? "Executing…" : "Run SQL query"}
              </Button>
            </FrameHeader>
            <FramePanel className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Starter queries:
                </span>
                {sqlExamples.map((ex) => (
                  <Button
                    key={ex.id}
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      setSqlText(ex.sql);
                      setErrorMsg(null);
                    }}
                  >
                    {ex.title}
                  </Button>
                ))}
              </div>
              <Textarea
                data-testid="studio-sql-editor"
                aria-label="SQL query editor"
                rows={7}
                value={sqlText}
                onChange={(e) => setSqlText(e.target.value)}
                className="font-mono text-xs"
                placeholder="SELECT party_name, SUM(total_amount) AS total FROM reporting.rpt_invoices GROUP BY party_name"
              />
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <LockIcon className="size-3.5" aria-hidden="true" />
                  RLS tenant-isolated via app role
                </span>
                <span className="inline-flex items-center gap-1">
                  <ClockIcon className="size-3.5" aria-hidden="true" />
                  5s timeout · max 500 rows
                </span>
              </div>
            </FramePanel>
          </Frame>
        ))}

      {activeTab === "saved" && (
        <Frame>
          <FrameHeader>
            <FrameTitle>Saved reports</FrameTitle>
            <FrameDescription>
              Re-open visual builders or guarded SQL queries across your team.
            </FrameDescription>
          </FrameHeader>
          <FramePanel className="space-y-3">
            {savedReports.length === 0 ? (
              <Empty className="py-10">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <TableIcon className="size-4" aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No saved studio reports yet</EmptyTitle>
                  <EmptyDescription>
                    Run a Visual Builder or SQL Studio query and click Save
                    report to pin it here.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setActiveTab("visual")}
                  >
                    Open Visual Builder
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              <div className="divide-y divide-border rounded-lg border border-border">
                {savedReports.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {item.name}
                        </span>
                        <Badge
                          variant={
                            item.mode === "sql" ? "info-light" : "success-light"
                          }
                        >
                          {item.mode === "sql" ? "SQL" : "Visual"}
                        </Badge>
                        {item.isShared && (
                          <Badge variant="outline">Shared</Badge>
                        )}
                      </div>
                      {item.description && (
                        <p className="text-xs text-muted-foreground">
                          {item.description}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => handleLoadSaved(item)}
                      >
                        Load &amp; run
                      </Button>
                      {canEdit && (
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          aria-label={`Delete ${item.name}`}
                          onClick={() => void handleDeleteSaved(item.id)}
                        >
                          <TrashIcon className="size-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </FramePanel>
        </Frame>
      )}

      {errorMsg && (
        <Alert variant="error" data-testid="studio-query-error">
          <TriangleAlertIcon className="size-4" aria-hidden="true" />
          <AlertTitle>Query could not run</AlertTitle>
          <AlertDescription>{errorMsg}</AlertDescription>
          <AlertAction>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => setErrorMsg(null)}
            >
              Dismiss
            </Button>
          </AlertAction>
        </Alert>
      )}

      {activeTab !== "saved" && running && (
        <Frame>
          <FramePanel className="space-y-3" aria-busy="true">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-44 w-full" />
            <Skeleton className="h-28 w-full" />
          </FramePanel>
        </Frame>
      )}

      {activeTab !== "saved" && !running && result && (
        <div className="space-y-6" data-testid="studio-results">
          <Frame>
            <FrameHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <FrameTitle>Query output</FrameTitle>
                <FrameDescription>
                  Live tenant-isolated data from PostgreSQL reporting views.
                </FrameDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{result.rowCount} rows</Badge>
                <Badge variant="outline">{result.durationMs} ms</Badge>
                {result.estimatedCost !== undefined && (
                  <Badge variant="outline">Cost {result.estimatedCost}</Badge>
                )}
                {summaryMeasure && (
                  <Badge variant="info-light" data-testid="studio-total-badge">
                    Total:{" "}
                    {summaryMeasure.isCount ? (
                      summaryMeasure.total
                    ) : (
                      <Money value={summaryMeasure.total} alignRight={false} />
                    )}
                  </Badge>
                )}
              </div>
            </FrameHeader>
            {activeTab === "visual" &&
              visualSpec.chartType !== "table" &&
              chartSeries.length > 0 && (
                <FramePanel className="pb-2">
                  <ChartContainer
                    config={STUDIO_CHART_CONFIG}
                    className="aspect-auto h-64 w-full"
                  >
                    {visualSpec.chartType === "line" ? (
                      <LineChart
                        data={chartSeries}
                        margin={{ left: 0, right: 12, top: 8 }}
                      >
                        <CartesianGrid vertical={false} />
                        <XAxis
                          dataKey="label"
                          tickLine={false}
                          axisLine={false}
                          fontSize={11}
                        />
                        <YAxis
                          tickLine={false}
                          axisLine={false}
                          width={64}
                          fontSize={11}
                        />
                        <ChartTooltip content={<ChartTooltipContent />} />
                        <Line
                          type="monotone"
                          dataKey="value"
                          stroke="var(--chart-1)"
                          strokeWidth={2}
                          dot={false}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    ) : (
                      <BarChart
                        data={chartSeries}
                        margin={{ left: 0, right: 12, top: 8 }}
                      >
                        <CartesianGrid vertical={false} />
                        <XAxis
                          dataKey="label"
                          tickLine={false}
                          axisLine={false}
                          fontSize={11}
                        />
                        <YAxis
                          tickLine={false}
                          axisLine={false}
                          width={64}
                          fontSize={11}
                        />
                        <ChartTooltip content={<ChartTooltipContent />} />
                        <Bar
                          dataKey="value"
                          fill="var(--chart-1)"
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={false}
                        />
                      </BarChart>
                    )}
                  </ChartContainer>
                </FramePanel>
              )}
          </Frame>

          <Frame>
            <FramePanel className="overflow-hidden p-0">
              <RecordDataGrid
                data={result.rows}
                columns={tableColumns}
                getRowId={(_r, idx) => String(idx)}
                emptyMessage="Query returned 0 rows for the active company."
                paginate={result.rows.length > 25}
              />
            </FramePanel>
          </Frame>
        </div>
      )}

      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save report</DialogTitle>
            <DialogDescription>
              Store this {activeTab === "sql" ? "Guarded SQL" : "Visual"} query
              in Saved Reports for {companyName}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="studio-save-name">Report name</Label>
              <Input
                id="studio-save-name"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder="e.g. Monthly GST Sales Breakdown"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="studio-save-desc">Description</Label>
              <Input
                id="studio-save-desc"
                value={saveDesc}
                onChange={(e) => setSaveDesc(e.target.value)}
                placeholder="Optional note for your accounting team"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="studio-save-shared">
                Share with company members
              </Label>
              <Switch
                id="studio-save-shared"
                checked={saveShared}
                onCheckedChange={setSaveShared}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSaveOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={saving || !saveName.trim()}
              onClick={() => void handleSaveReport()}
            >
              {saving ? "Saving…" : "Save report"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
