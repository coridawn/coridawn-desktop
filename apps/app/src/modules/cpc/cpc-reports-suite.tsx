"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { IsoDate } from "@coridawn/contracts";
import type {
  AllocationViewMode,
  CostCategoryRow,
  CostCentreDrilldownRow,
  CostCentreRow,
  CpcAuditIssueItem,
  CpcReportResult,
  CpcSettings,
  ProfitCentreRow,
} from "@coridawn/services/cpc";
import { sanitizeCsvCell } from "@coridawn/ui/components/data-grid";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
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
  BarChart3Icon,
  BuildingIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileTextIcon,
  PrinterIcon,
  RefreshCwIcon,
  SparklesIcon,
  StoreIcon,
} from "@coridawn/ui/components/ui/icons";
import { StatStrip } from "@coridawn/ui/components/patterns/stat-strip";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@coridawn/ui/components/ui/tabs";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { formatDate, formatINR } from "@coridawn/i18n";
import {
  CostCentrePicker,
  ProfitCentrePicker,
} from "@/components/patterns/centre-picker";
import { SceneHeader } from "@/components/shell/scene-header";
import {
  bulkReclassifyAuditItemsAction,
  generateGroundedCfoInsightsAction,
  getCostCentreDrilldownAction,
  getCpcReportsSuiteAction,
  getIndAs108SegmentReportAction,
  getProfitCentreBalanceSheetAction,
  saveTranslatedCpcRuleAction,
  translateNlControllingPromptAction,
  type CpcReportsSuitePayload,
} from "@/app/(shell)/accounting/cpc-actions";
import type {
  GroundedCfoInsight,
  IndAs108SegmentReport,
  ProfitCentreBalanceSheetReport,
} from "@coridawn/services/cpc";
import { Input } from "@coridawn/ui/components/ui/input";

interface CpcReportsSuiteProps {
  initialSuite: CpcReportsSuitePayload;
  settings: CpcSettings;
  categories: CostCategoryRow[];
  costCentres: CostCentreRow[];
  profitCentres: ProfitCentreRow[];
  canReclassify: boolean;
}

type ActiveTab =
  "pc-pnl" | "cc-summary" | "matrix" | "audit" | "pc-bs" | "segments";

function formatCellText(
  cell: { text: string; value?: string } | undefined,
  numeric?: boolean,
): string {
  if (!cell) return "—";
  if (
    numeric &&
    cell.value !== undefined &&
    /^-?\d+\.\d{2}$/.test(cell.value)
  ) {
    return formatINR(cell.value);
  }
  return cell.text || "—";
}

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function exportReportToCsv(report: CpcReportResult, filename: string) {
  const header = report.columns.map((c) => sanitizeCsvCell(c.label)).join(",");
  const rows = report.rows.map((r) =>
    report.columns
      .map((c) => {
        const cell = r.cells[c.key];
        const raw =
          c.numeric && cell?.value !== undefined
            ? cell.value
            : (cell?.text ?? "");
        return sanitizeCsvCell(raw);
      })
      .join(","),
  );
  const lines = [header, ...rows];
  if (report.footer) {
    lines.push(
      report.columns
        .map((c) => {
          const cell = report.footer?.[c.key];
          const raw =
            c.numeric && cell?.value !== undefined
              ? cell.value
              : (cell?.text ?? "");
          return sanitizeCsvCell(raw);
        })
        .join(","),
    );
  }
  downloadBlob(
    filename,
    `\uFEFF${lines.join("\n")}\n`,
    "text/csv;charset=utf-8",
  );
}

function exportReportToExcel(report: CpcReportResult, filename: string) {
  const buildRow = (cells: Array<{ text: string; numeric?: boolean }>) =>
    `<Row>${cells
      .map((cell) => {
        const isNum = cell.numeric && /^-?\d+(\.\d+)?$/.test(cell.text.trim());
        return isNum
          ? `<Cell><Data ss:Type="Number">${escapeXml(cell.text.trim())}</Data></Cell>`
          : `<Cell><Data ss:Type="String">${escapeXml(cell.text)}</Data></Cell>`;
      })
      .join("")}</Row>`;

  const xmlRows: string[] = [
    buildRow(report.columns.map((c) => ({ text: c.label }))),
    ...report.rows.map((r) =>
      buildRow(
        report.columns.map((c) => {
          const cell = r.cells[c.key];
          return {
            text:
              c.numeric && cell?.value !== undefined
                ? cell.value
                : (cell?.text ?? ""),
            numeric: c.numeric,
          };
        }),
      ),
    ),
  ];

  if (report.footer) {
    xmlRows.push(
      buildRow(
        report.columns.map((c) => {
          const cell = report.footer?.[c.key];
          return {
            text:
              c.numeric && cell?.value !== undefined
                ? cell.value
                : (cell?.text ?? ""),
            numeric: c.numeric,
          };
        }),
      ),
    );
  }

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="${escapeXml(report.title.slice(0, 31))}">
    <Table>${xmlRows.join("")}</Table>
  </Worksheet>
</Workbook>`;
  downloadBlob(filename, xml, "application/vnd.ms-excel;charset=utf-8");
}

function exportAuditToCsv(items: CpcAuditIssueItem[], filename: string) {
  const header = [
    "Date",
    "Voucher",
    "Type",
    "Party",
    "Ledger",
    "Amount",
    "Issue",
    "Current Cost Centre",
    "Current Profit Centre",
    "Suggested Cost Centre",
    "Suggested Profit Centre",
    "Reason",
  ]
    .map(sanitizeCsvCell)
    .join(",");
  const rows = items.map((item) =>
    [
      item.date,
      item.voucherNumber,
      item.voucherType,
      item.partyName ?? "",
      item.ledgerName,
      item.amount,
      item.kind,
      item.currentCostCentreName ?? "",
      item.currentProfitCentreName ?? "",
      item.suggestedCostCentreName ?? "",
      item.suggestedProfitCentreName ?? "",
      item.reason,
    ]
      .map(sanitizeCsvCell)
      .join(","),
  );
  downloadBlob(
    filename,
    `\uFEFF${[header, ...rows].join("\n")}\n`,
    "text/csv;charset=utf-8",
  );
}

export function CpcReportsSuite({
  initialSuite,
  settings,
  categories,
  costCentres,
  profitCentres,
  canReclassify,
}: CpcReportsSuiteProps) {
  const [suite, setSuite] =
    React.useState<CpcReportsSuitePayload>(initialSuite);
  const [activeTab, setActiveTab] = React.useState<ActiveTab>("pc-pnl");
  const [fromDate, setFromDate] = React.useState<string>(initialSuite.fromDate);
  const [toDate, setToDate] = React.useState<string>(initialSuite.toDate);
  const router = useRouter();
  const [allocationMode, setAllocationMode] =
    React.useState<AllocationViewMode>(initialSuite.allocationMode);
  const [proMode, setProMode] = React.useState(false);
  const [nlPrompt, setNlPrompt] = React.useState("");
  const [nlPreview, setNlPreview] = React.useState<{
    summary: string;
    previewDiff: string[];
    ruleDraft?: Parameters<typeof saveTranslatedCpcRuleAction>[0];
    aiUsed: boolean;
  } | null>(null);
  const [translatingNl, setTranslatingNl] = React.useState(false);
  const [pcBsReport, setPcBsReport] =
    React.useState<ProfitCentreBalanceSheetReport | null>(null);
  const [segmentReport, setSegmentReport] =
    React.useState<IndAs108SegmentReport | null>(null);
  const [loadingEnterpriseTab, setLoadingEnterpriseTab] = React.useState(false);
  const [postingType, setPostingType] = React.useState<
    "REAL" | "STATISTICAL" | "ALL"
  >("REAL");
  const [includeNetZeroPairs, setIncludeNetZeroPairs] = React.useState(true);
  const [cfoInsights, setCfoInsights] =
    React.useState<GroundedCfoInsight | null>(null);
  const [loadingInsights, setLoadingInsights] = React.useState(false);
  const [categoryId, setCategoryId] = React.useState<string>(
    categories.find((c) => c.isPrimary)?.id ?? categories[0]?.id ?? "",
  );
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const [expandedCcIds, setExpandedCcIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [drilldownByCcId, setDrilldownByCcId] = React.useState<
    Record<string, CostCentreDrilldownRow[]>
  >({});
  const [drilldownLoadingId, setDrilldownLoadingId] = React.useState<
    string | null
  >(null);

  const [selectedAuditIds, setSelectedAuditIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [draftAssignments, setDraftAssignments] = React.useState<
    Record<
      string,
      { costCentreId: string | null; profitCentreId: string | null }
    >
  >({});
  const [applyingAudit, setApplyingAudit] = React.useState(false);

  const allAuditItems = React.useMemo(
    () => [...suite.audit.unallocatedItems, ...suite.audit.mismatchedItems],
    [suite.audit.mismatchedItems, suite.audit.unallocatedItems],
  );

  const refreshSuite = React.useCallback(
    async (override?: {
      from?: string;
      to?: string;
      mode?: AllocationViewMode;
      catId?: string;
      pType?: "REAL" | "STATISTICAL" | "ALL";
      netZero?: boolean;
    }) => {
      const nextFrom = (override?.from ?? fromDate) as IsoDate;
      const nextTo = (override?.to ?? toDate) as IsoDate;
      const nextMode = override?.mode ?? allocationMode;
      const nextCat = override?.catId ?? categoryId;
      const nextPType = override?.pType ?? postingType;
      const nextNetZero = override?.netZero ?? includeNetZeroPairs;
      if (nextFrom > nextTo) {
        setLoadError("From date cannot be later than To date.");
        return;
      }
      setLoading(true);
      setLoadError(null);
      try {
        const res = await getCpcReportsSuiteAction({
          fromDate: nextFrom,
          toDate: nextTo,
          allocationMode: nextMode,
          costCategoryId: nextCat || null,
          postingType: nextPType,
          includeNetZeroPairs: nextNetZero,
        });
        if (!res.ok) {
          setLoadError(res.error);
          return;
        }
        setSuite(res.data);
        setExpandedCcIds(new Set());
        setDrilldownByCcId({});
        setSelectedAuditIds(new Set());
        setDraftAssignments({});
      } finally {
        setLoading(false);
      }
    },
    [
      allocationMode,
      categoryId,
      fromDate,
      includeNetZeroPairs,
      postingType,
      toDate,
    ],
  );

  const handleLoadCfoInsights = async () => {
    setLoadingInsights(true);
    try {
      const res = await generateGroundedCfoInsightsAction({
        fromDate: fromDate as IsoDate,
        toDate: toDate as IsoDate,
      });
      if (res.ok) {
        setCfoInsights(res.data);
      } else {
        toastManager.add({
          title: "Could not load CFO insights",
          description: res.error,
          type: "error",
        });
      }
    } finally {
      setLoadingInsights(false);
    }
  };

  const handleTranslateNl = async () => {
    if (!nlPrompt.trim()) return;
    setTranslatingNl(true);
    try {
      const res = await translateNlControllingPromptAction(nlPrompt);
      if (res.ok) {
        setNlPreview({
          summary: res.data.parsed.summary,
          previewDiff: res.data.parsed.previewDiff,
          ruleDraft: res.data.parsed.ruleDraft,
          aiUsed: res.data.aiUsed,
        });
      } else {
        toastManager.add({
          title: "Could not translate rule",
          description: res.error,
          type: "error",
        });
      }
    } finally {
      setTranslatingNl(false);
    }
  };

  const toggleDrilldown = async (ccId: string) => {
    const next = new Set(expandedCcIds);
    if (next.has(ccId)) {
      next.delete(ccId);
      setExpandedCcIds(next);
      return;
    }
    next.add(ccId);
    setExpandedCcIds(next);
    if (drilldownByCcId[ccId]) return;
    setDrilldownLoadingId(ccId);
    try {
      const res = await getCostCentreDrilldownAction({
        costCentreId: ccId,
        fromDate: suite.fromDate,
        toDate: suite.toDate,
        costCategoryId: categoryId || null,
      });
      if (!res.ok) {
        toastManager.add({ title: res.error, type: "error" });
        return;
      }
      setDrilldownByCcId((prev) => ({ ...prev, [ccId]: res.data }));
    } finally {
      setDrilldownLoadingId(null);
    }
  };

  const getDraftForItem = (item: CpcAuditIssueItem) =>
    draftAssignments[item.voucherLineId] ?? {
      costCentreId: item.suggestedCostCentreId ?? item.currentCostCentreId,
      profitCentreId:
        item.suggestedProfitCentreId ?? item.currentProfitCentreId,
    };

  const handleApplyAuditItems = async (
    items: Array<{
      voucherLineId: string;
      costCentreId: string | null;
      profitCentreId: string | null;
    }>,
    reason: string,
  ) => {
    const actionable = items.filter(
      (i) => Boolean(i.costCentreId) || Boolean(i.profitCentreId),
    );
    if (actionable.length === 0) {
      toastManager.add({
        title: "Choose a cost centre or profit centre before applying.",
        type: "error",
      });
      return;
    }
    setApplyingAudit(true);
    try {
      const res = await bulkReclassifyAuditItemsAction({
        items: actionable,
        reason,
      });
      if (!res.ok) {
        toastManager.add({ title: res.error, type: "error" });
        return;
      }
      toastManager.add({
        title: `Updated ${res.data.updated} transaction line(s).`,
        type: "success",
      });
      await refreshSuite();
    } finally {
      setApplyingAudit(false);
    }
  };

  const handleExport = (kind: "csv" | "xls") => {
    const suffix = `${suite.fromDate}_${suite.toDate}`;
    if (activeTab === "audit") {
      exportAuditToCsv(allAuditItems, `cpc-audit-${suffix}.csv`);
      return;
    }
    const report =
      activeTab === "pc-pnl"
        ? suite.profitCentrePnl
        : activeTab === "cc-summary"
          ? suite.costCentreSummary
          : suite.allocationMatrix;
    if (kind === "csv") {
      exportReportToCsv(report, `${report.reportId}-${suffix}.csv`);
    } else {
      exportReportToExcel(report, `${report.reportId}-${suffix}.xls`);
    }
  };

  if (!settings.costProfitCentresEnabled) {
    return (
      <main className="flex flex-col gap-6 p-6">
        <SceneHeader
          title="Cost & profit centre reports"
          description="Ledger-accurate P&L, spend breakdown, cross-allocation matrix, and data purity audit."
          icon={
            <BarChart3Icon className="size-4 text-chart-1" aria-hidden="true" />
          }
        />
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Cost &amp; profit centres are turned off</EmptyTitle>
            <EmptyDescription>
              Enable Cost Centres or Profit Centres in settings to view
              branch-level P&amp;L and departmental spend reports.
            </EmptyDescription>
          </EmptyHeader>
          <Button
            size="sm"
            render={<Link href="/accounting/cost-centres/wizard" />}
          >
            Run setup wizard
          </Button>
        </Empty>
      </main>
    );
  }

  const rangeLabel = `${formatDate(suite.fromDate)} to ${formatDate(suite.toDate)}`;

  return (
    <main
      data-print-root=""
      data-print-paper="a4-landscape"
      className="flex flex-col gap-5 p-6 print:max-w-none print:p-0"
    >
      {/* Print-only header */}
      <header className="hidden items-baseline justify-between border-b border-border pb-3 print:flex">
        <div>
          <h1 className="text-base font-semibold text-foreground">
            Cost &amp; Profit Centre Financial Reports
          </h1>
          <p className="text-xs text-muted-foreground">{rangeLabel}</p>
        </div>
        <span className="text-xs text-muted-foreground">
          {allocationMode === "post_allocation"
            ? "Post-allocation view"
            : "Pre-allocation view"}
        </span>
      </header>

      <div className="print:hidden voucher-no-print">
        <SceneHeader
          variant="index"
          title="Cost & profit centre reports"
          description={`${rangeLabel} · Reconciled directly to company GL`}
          icon={
            <BarChart3Icon className="size-4 text-chart-1" aria-hidden="true" />
          }
          badge={
            <Badge
              variant={
                suite.reconciliation.reconciled
                  ? "success-light"
                  : "destructive-light"
              }
            >
              {suite.reconciliation.reconciled
                ? `Reconciled to GL · ₹${suite.reconciliation.variance} diff`
                : `GL Variance · ₹${suite.reconciliation.variance}`}
            </Badge>
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex items-center gap-0.5 rounded-full bg-muted p-0.5"
                role="group"
                aria-label="Experience mode"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={!proMode ? "secondary" : "tertiary"}
                  aria-pressed={!proMode}
                  onClick={() => {
                    setProMode(false);
                  }}
                  className="rounded-full whitespace-nowrap"
                >
                  Standard
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={proMode ? "secondary" : "tertiary"}
                  aria-pressed={proMode}
                  onClick={() => {
                    setProMode(true);
                  }}
                  className="rounded-full whitespace-nowrap"
                >
                  CA Pro
                </Button>
              </div>

              <Menu>
                <MenuTrigger
                  render={
                    <Button size="sm" variant="secondary">
                      More actions
                      <ChevronDownIcon
                        className="size-3.5"
                        aria-hidden="true"
                      />
                    </Button>
                  }
                />
                <MenuPopup align="end" className="w-56">
                  <MenuItem
                    disabled={loadingInsights}
                    onClick={() => void handleLoadCfoInsights()}
                  >
                    <SparklesIcon
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    {loadingInsights
                      ? "Analyzing insights…"
                      : "AI CFO Insights"}
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem
                    onClick={() => router.push("/accounting/cost-centres")}
                  >
                    <BuildingIcon
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    Cost centres
                  </MenuItem>
                  <MenuItem
                    onClick={() => router.push("/accounting/profit-centres")}
                  >
                    <StoreIcon
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    Profit centres
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem onClick={() => handleExport("csv")}>
                    <DownloadIcon
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    Export CSV
                  </MenuItem>
                  {activeTab !== "audit" && (
                    <MenuItem onClick={() => handleExport("xls")}>
                      <FileTextIcon
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      Export Excel (.xls)
                    </MenuItem>
                  )}
                  <MenuItem onClick={() => window.print()}>
                    <PrinterIcon
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    Print / Save PDF
                  </MenuItem>
                </MenuPopup>
              </Menu>

              <Button
                size="sm"
                variant="primary"
                disabled={loading}
                onClick={() => void refreshSuite()}
              >
                <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                Refresh
              </Button>
            </div>
          }
        />
      </div>

      {/* Filters Strip */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-card bg-card p-4 shadow-container print:hidden voucher-no-print">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="cpc-rpt-from" className="text-xs">
              From
            </Label>
            <DateField
              id="cpc-rpt-from"
              className="w-40"
              value={fromDate}
              onChange={setFromDate}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="cpc-rpt-to" className="text-xs">
              To
            </Label>
            <DateField
              id="cpc-rpt-to"
              className="w-40"
              value={toDate}
              onChange={setToDate}
            />
          </div>
          {categories.length > 1 && (
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Cost category</Label>
              <Select
                value={categoryId}
                onValueChange={(v) => setCategoryId(v ?? "")}
              >
                <SelectTrigger size="sm" className="w-44">
                  <SelectValue placeholder="Primary category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex items-center gap-2 pb-1">
            <Switch
              aria-label="Include overhead allocations"
              checked={allocationMode === "post_allocation"}
              onCheckedChange={(checked) =>
                setAllocationMode(
                  checked ? "post_allocation" : "pre_allocation",
                )
              }
            />
            <Label className="text-xs text-muted-foreground">
              Post-allocation
            </Label>
          </div>
          {proMode && (
            <>
              <div className="flex flex-col gap-1">
                <Label className="text-xs">Posting scope</Label>
                <Select
                  value={postingType}
                  onValueChange={(v) =>
                    setPostingType(
                      (v as "REAL" | "STATISTICAL" | "ALL") ?? "REAL",
                    )
                  }
                >
                  <SelectTrigger size="sm" className="w-36">
                    <SelectValue placeholder="Posting scope" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="REAL">Real postings</SelectItem>
                    <SelectItem value="STATISTICAL">Statistical</SelectItem>
                    <SelectItem value="ALL">All scopes</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2 pb-1">
                <Switch
                  aria-label="Full audit trail including net-zero reversals"
                  checked={includeNetZeroPairs}
                  onCheckedChange={(checked) => setIncludeNetZeroPairs(checked)}
                />
                <Label className="text-xs text-muted-foreground">
                  Full audit trail
                </Label>
              </div>
            </>
          )}
          <Button
            size="sm"
            disabled={loading}
            onClick={() => void refreshSuite()}
          >
            Apply filters
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Badge
            variant={
              suite.reconciliation.reconciled
                ? "success-light"
                : "warning-light"
            }
          >
            {suite.reconciliation.reconciled
              ? "GL reconciled 100%"
              : "Reconciliation variance"}
          </Badge>
          {suite.audit.summary.totalActionableCount > 0 && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setActiveTab("audit")}
            >
              {suite.audit.summary.totalActionableCount} audit item(s)
            </Button>
          )}
        </div>
      </div>

      {loadError && (
        <Alert variant="error">
          <AlertTitle>Could not refresh reports</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
          <AlertAction>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void refreshSuite()}
            >
              Retry
            </Button>
          </AlertAction>
        </Alert>
      )}

      {proMode && (
        <Card className="print:hidden voucher-no-print">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">
              Gemini 4 Hydrogen — Describe Your Rule or Setup
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={nlPrompt}
                onChange={(e) => setNlPrompt(e.target.value)}
                placeholder="e.g. Block expenses above ₹50,000 without a Cost Centre..."
                className="flex-1"
              />
              <Button
                size="sm"
                disabled={translatingNl || !nlPrompt.trim()}
                onClick={() => void handleTranslateNl()}
              >
                <SparklesIcon className="size-3.5" aria-hidden="true" />
                {translatingNl ? "Translating…" : "Preview rule"}
              </Button>
            </div>
            {nlPreview && (
              <div className="flex flex-col gap-2 rounded-md border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    {nlPreview.summary}
                  </span>
                  <Badge variant="secondary">
                    {nlPreview.aiUsed
                      ? "Gemini 4 Hydrogen"
                      : "Structured Draft"}
                  </Badge>
                </div>
                <ul className="list-disc pl-4 text-xs text-muted-foreground">
                  {nlPreview.previewDiff.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
                {nlPreview.ruleDraft && (
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={async () => {
                        const saved = await saveTranslatedCpcRuleAction(
                          nlPreview.ruleDraft!,
                        );
                        if (saved.ok) {
                          toastManager.add({
                            title: "Controlling rule saved",
                            type: "success",
                          });
                          setNlPreview(null);
                          setNlPrompt("");
                        } else {
                          toastManager.add({
                            title: "Could not save rule",
                            description: saved.error,
                            type: "error",
                          });
                        }
                      }}
                    >
                      Approve &amp; save rule
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setNlPreview(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {cfoInsights && (
        <Card className="print:hidden voucher-no-print">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-2">
              <SparklesIcon
                className="size-4 text-primary"
                aria-hidden="true"
              />
              <CardTitle className="text-sm">{cfoInsights.headline}</CardTitle>
              <Badge
                variant={
                  cfoInsights.reconciledToGl
                    ? "success-light"
                    : "destructive-light"
                }
              >
                {cfoInsights.aiUsed
                  ? "Gemini 4 Hydrogen · Grounded"
                  : "SQL Verified"}
              </Badge>
            </div>
            <Button
              size="sm"
              variant="tertiary"
              onClick={() => setCfoInsights(null)}
            >
              Dismiss
            </Button>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {cfoInsights.insights.map((ins, idx) => (
              <div
                key={`${ins.title}-${idx}`}
                className="flex flex-col gap-1 rounded-md border border-border p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    {ins.title}
                  </span>
                  <Badge
                    variant={
                      ins.severity === "positive"
                        ? "success-light"
                        : ins.severity === "warning"
                          ? "warning-light"
                          : "secondary"
                    }
                  >
                    {ins.severity}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">{ins.detail}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Unified Polaris KPI Reconciliation Strip */}
      <StatStrip
        aria-label="Company GL reconciliation summary"
        columns={4}
        density="sm"
        variant="surface"
        items={[
          {
            id: "gl-revenue",
            label: "Company GL revenue",
            dottedLabel: true,
            value: formatINR(suite.reconciliation.glIncome),
          },
          {
            id: "gl-expense",
            label: "Company GL expense",
            dottedLabel: true,
            value: formatINR(suite.reconciliation.glExpense),
          },
          {
            id: "gl-net-profit",
            label: "Company net profit",
            dottedLabel: true,
            value: formatINR(suite.reconciliation.glNetProfit),
          },
          {
            id: "purity-audit",
            label: "Data purity & unallocated",
            dottedLabel: true,
            value: `${suite.audit.summary.unallocatedCount} unallocated`,
            badge: (
              <Badge
                variant={
                  suite.audit.healthy &&
                  suite.audit.summary.totalActionableCount === 0
                    ? "success-light"
                    : "warning-light"
                }
              >
                {suite.audit.summary.mismatchedCount > 0
                  ? `${suite.audit.summary.mismatchedCount} flagged`
                  : suite.audit.summary.unallocatedCount > 0
                    ? formatINR(suite.audit.summary.unallocatedVolume)
                    : "All mapped"}
              </Badge>
            ),
            onClick: () => setActiveTab("audit"),
          },
        ]}
      />

      {/* Multi-Tab Financial Suite */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => {
          const next = (v as ActiveTab) ?? "pc-pnl";
          setActiveTab(next);
          if (next === "pc-bs" && !pcBsReport) {
            setLoadingEnterpriseTab(true);
            void getProfitCentreBalanceSheetAction(toDate as IsoDate).then(
              (r) => {
                if (r.ok) setPcBsReport(r.data);
                setLoadingEnterpriseTab(false);
              },
            );
          } else if (next === "segments" && !segmentReport) {
            setLoadingEnterpriseTab(true);
            void getIndAs108SegmentReportAction({
              fromDate: fromDate as IsoDate,
              toDate: toDate as IsoDate,
            }).then((r) => {
              if (r.ok) setSegmentReport(r.data);
              setLoadingEnterpriseTab(false);
            });
          }
        }}
      >
        <TabsList className="print:hidden voucher-no-print">
          <TabsTrigger value="pc-pnl">Profit Centre P&amp;L</TabsTrigger>
          <TabsTrigger value="cc-summary">Cost Centre Summary</TabsTrigger>
          <TabsTrigger value="matrix">Allocation Matrix</TabsTrigger>
          {proMode && (
            <>
              <TabsTrigger value="pc-bs">
                PC Balance Sheet &amp; ROCE
              </TabsTrigger>
              <TabsTrigger value="segments">Ind AS 108 Segments</TabsTrigger>
            </>
          )}
          <TabsTrigger value="audit">
            Data Purity &amp; Audit
            {suite.audit.summary.totalActionableCount > 0 && (
              <Badge variant="warning-light" className="ms-1.5">
                {suite.audit.summary.totalActionableCount}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: Profit Centre P&L */}
        <TabsContent value="pc-pnl" className="mt-4">
          <Frame>
            <FramePanel>
              <FrameHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <FrameTitle>{suite.profitCentrePnl.title}</FrameTitle>
                    <FrameDescription>
                      {suite.profitCentrePnl.subtitle}
                    </FrameDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="print:hidden voucher-no-print"
                    render={<Link href="/reports/pc-pnl" />}
                  >
                    <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
                    Standalone report
                  </Button>
                </div>
              </FrameHeader>
              {loading ? (
                <div className="flex flex-col gap-2 p-4">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : suite.profitCentrePnl.rows.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>No P&amp;L activity in this period</EmptyTitle>
                    <EmptyDescription>
                      Post a sales invoice, purchase bill, or journal entry
                      within {rangeLabel} to populate Profit Centre P&amp;L.
                    </EmptyDescription>
                  </EmptyHeader>
                  <Button
                    size="sm"
                    variant="secondary"
                    render={<Link href="/vouchers/new?type=sales" />}
                  >
                    Record sales invoice
                  </Button>
                </Empty>
              ) : (
                <div className="p-4 pt-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {suite.profitCentrePnl.columns.map((col) => (
                          <TableHead
                            key={col.key}
                            className={col.numeric ? "text-right" : undefined}
                          >
                            {col.label}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {suite.profitCentrePnl.rows.map((row) => (
                        <TableRow key={row.id}>
                          {suite.profitCentrePnl.columns.map((col, idx) => {
                            const cell = row.cells[col.key];
                            const content = formatCellText(cell, col.numeric);
                            return (
                              <TableCell
                                key={col.key}
                                className={[
                                  col.numeric
                                    ? "text-right tabular-nums"
                                    : undefined,
                                  cell?.strong ? "font-medium" : undefined,
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {idx === 0 && row.href ? (
                                  <Link
                                    href={row.href}
                                    className="text-foreground hover:text-primary hover:underline"
                                  >
                                    {content}
                                  </Link>
                                ) : (
                                  content
                                )}
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}
                    </TableBody>
                    {suite.profitCentrePnl.footer && (
                      <TableFooter>
                        <TableRow>
                          {suite.profitCentrePnl.columns.map((col) => (
                            <TableCell
                              key={col.key}
                              className={
                                col.numeric
                                  ? "text-right tabular-nums font-semibold"
                                  : "font-semibold"
                              }
                            >
                              {formatCellText(
                                suite.profitCentrePnl.footer?.[col.key],
                                col.numeric,
                              )}
                            </TableCell>
                          ))}
                        </TableRow>
                      </TableFooter>
                    )}
                  </Table>
                </div>
              )}
            </FramePanel>
          </Frame>
        </TabsContent>

        {/* TAB 2: Cost Centre Summary with Expandable Drilldown */}
        <TabsContent value="cc-summary" className="mt-4">
          <Frame>
            <FramePanel>
              <FrameHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <FrameTitle>{suite.costCentreSummary.title}</FrameTitle>
                    <FrameDescription>
                      Click any cost centre row to expand its underlying
                      vouchers and purchase bills.
                    </FrameDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="print:hidden voucher-no-print"
                    render={<Link href="/reports/cc-summary" />}
                  >
                    <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
                    Standalone report
                  </Button>
                </div>
              </FrameHeader>
              {loading ? (
                <div className="flex flex-col gap-2 p-4">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : suite.costCentreSummary.rows.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>No cost centre spend recorded</EmptyTitle>
                    <EmptyDescription>
                      Tag purchase bills or expense vouchers to cost centres to
                      view spend breakdown and variance.
                    </EmptyDescription>
                  </EmptyHeader>
                  <Button
                    size="sm"
                    variant="secondary"
                    render={<Link href="/purchases/bills/new" />}
                  >
                    New purchase bill
                  </Button>
                </Empty>
              ) : (
                <div className="p-4 pt-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-8 print:hidden voucher-no-print" />
                        {suite.costCentreSummary.columns.map((col) => (
                          <TableHead
                            key={col.key}
                            className={col.numeric ? "text-right" : undefined}
                          >
                            {col.label}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {suite.costCentreSummary.rows.map((row) => {
                        const isExpanded = expandedCcIds.has(row.id);
                        const drillRows = drilldownByCcId[row.id];
                        const isDrillLoading = drilldownLoadingId === row.id;
                        return (
                          <React.Fragment key={row.id}>
                            <TableRow>
                              <TableCell className="w-8 print:hidden voucher-no-print">
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="tertiary"
                                  aria-label={`Toggle drilldown for ${row.cells[suite.costCentreSummary.columns[0]?.key ?? "name"]?.text ?? row.id}`}
                                  onClick={() => void toggleDrilldown(row.id)}
                                >
                                  {isExpanded ? (
                                    <ChevronDownIcon className="size-3.5" />
                                  ) : (
                                    <ChevronRightIcon className="size-3.5" />
                                  )}
                                </Button>
                              </TableCell>
                              {suite.costCentreSummary.columns.map(
                                (col, idx) => {
                                  const cell = row.cells[col.key];
                                  const content = formatCellText(
                                    cell,
                                    col.numeric,
                                  );
                                  return (
                                    <TableCell
                                      key={col.key}
                                      className={[
                                        col.numeric
                                          ? "text-right tabular-nums"
                                          : undefined,
                                        cell?.strong
                                          ? "font-medium"
                                          : undefined,
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                    >
                                      {idx === 0 ? (
                                        <Button
                                          type="button"
                                          variant="tertiary"
                                          size="sm"
                                          onClick={() =>
                                            void toggleDrilldown(row.id)
                                          }
                                        >
                                          {content}
                                        </Button>
                                      ) : (
                                        content
                                      )}
                                    </TableCell>
                                  );
                                },
                              )}
                            </TableRow>
                            {isExpanded && (
                              <TableRow className="bg-muted/30 hover:bg-muted/30">
                                <TableCell
                                  colSpan={
                                    suite.costCentreSummary.columns.length + 1
                                  }
                                  className="whitespace-normal p-3"
                                >
                                  {isDrillLoading ? (
                                    <div className="flex flex-col gap-2">
                                      <Skeleton className="h-6 w-full" />
                                      <Skeleton className="h-6 w-2/3" />
                                    </div>
                                  ) : !drillRows || drillRows.length === 0 ? (
                                    <p className="text-xs text-muted-foreground">
                                      No direct voucher postings found for this
                                      cost centre in {rangeLabel}.
                                    </p>
                                  ) : (
                                    <div className="flex flex-col gap-2">
                                      <div className="text-xs font-medium text-muted-foreground">
                                        Underlying vouchers &amp; bills (
                                        {drillRows.length})
                                      </div>
                                      <Table>
                                        <TableHeader>
                                          <TableRow>
                                            <TableHead>Date</TableHead>
                                            <TableHead>Voucher</TableHead>
                                            <TableHead>Party</TableHead>
                                            <TableHead>Ledger</TableHead>
                                            <TableHead>Profit centre</TableHead>
                                            <TableHead className="text-right">
                                              Share
                                            </TableHead>
                                            <TableHead className="text-right">
                                              Amount
                                            </TableHead>
                                          </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                          {drillRows.map((d) => (
                                            <TableRow
                                              key={`${d.voucherLineId}-${d.costCentreName}`}
                                            >
                                              <TableCell className="text-xs tabular-nums">
                                                {formatDate(d.date)}
                                              </TableCell>
                                              <TableCell className="text-xs">
                                                <Link
                                                  href={`/vouchers/${d.voucherId}`}
                                                  className="font-medium text-primary hover:underline"
                                                >
                                                  {d.voucherNumber}
                                                </Link>
                                                <span className="ms-1.5 text-muted-foreground">
                                                  ({d.voucherType})
                                                </span>
                                              </TableCell>
                                              <TableCell className="text-xs">
                                                {d.partyName ?? "—"}
                                              </TableCell>
                                              <TableCell className="text-xs">
                                                {d.ledgerName}
                                              </TableCell>
                                              <TableCell className="text-xs text-muted-foreground">
                                                {d.profitCentreName ?? "—"}
                                              </TableCell>
                                              <TableCell className="text-right text-xs tabular-nums">
                                                {d.sharePercent}%
                                              </TableCell>
                                              <TableCell className="text-right text-xs font-medium tabular-nums">
                                                {formatINR(d.amount)}
                                              </TableCell>
                                            </TableRow>
                                          ))}
                                        </TableBody>
                                      </Table>
                                    </div>
                                  )}
                                </TableCell>
                              </TableRow>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </TableBody>
                    {suite.costCentreSummary.footer && (
                      <TableFooter>
                        <TableRow>
                          <TableCell className="print:hidden voucher-no-print" />
                          {suite.costCentreSummary.columns.map((col) => (
                            <TableCell
                              key={col.key}
                              className={
                                col.numeric
                                  ? "text-right tabular-nums font-semibold"
                                  : "font-semibold"
                              }
                            >
                              {formatCellText(
                                suite.costCentreSummary.footer?.[col.key],
                                col.numeric,
                              )}
                            </TableCell>
                          ))}
                        </TableRow>
                      </TableFooter>
                    )}
                  </Table>
                </div>
              )}
            </FramePanel>
          </Frame>
        </TabsContent>

        {/* TAB 3: Allocation Matrix */}
        <TabsContent value="matrix" className="mt-4">
          <Frame>
            <FramePanel>
              <FrameHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <FrameTitle>{suite.allocationMatrix.title}</FrameTitle>
                    <FrameDescription>
                      Cross-tab distribution of every Cost Centre across Profit
                      Centres with row and column totals.
                    </FrameDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="print:hidden voucher-no-print"
                    render={<Link href="/reports/pc-cc-cross" />}
                  >
                    <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
                    Standalone report
                  </Button>
                </div>
              </FrameHeader>
              {loading ? (
                <div className="flex flex-col gap-2 p-4">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : suite.allocationMatrix.rows.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>No cross-allocation data yet</EmptyTitle>
                    <EmptyDescription>
                      Assign both Cost Centres and Profit Centres on posted
                      entries to inspect the cross-tab matrix.
                    </EmptyDescription>
                  </EmptyHeader>
                  <Button
                    size="sm"
                    variant="secondary"
                    render={<Link href="/accounting/cost-centres" />}
                  >
                    Manage centres
                  </Button>
                </Empty>
              ) : (
                <div className="p-4 pt-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {suite.allocationMatrix.columns.map((col) => (
                          <TableHead
                            key={col.key}
                            className={col.numeric ? "text-right" : undefined}
                          >
                            {col.label}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {suite.allocationMatrix.rows.map((row) => (
                        <TableRow key={row.id}>
                          {suite.allocationMatrix.columns.map((col) => {
                            const cell = row.cells[col.key];
                            return (
                              <TableCell
                                key={col.key}
                                className={[
                                  col.numeric
                                    ? "text-right tabular-nums"
                                    : undefined,
                                  cell?.strong ? "font-medium" : undefined,
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {formatCellText(cell, col.numeric)}
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}
                    </TableBody>
                    {suite.allocationMatrix.footer && (
                      <TableFooter>
                        <TableRow>
                          {suite.allocationMatrix.columns.map((col) => (
                            <TableCell
                              key={col.key}
                              className={
                                col.numeric
                                  ? "text-right tabular-nums font-semibold"
                                  : "font-semibold"
                              }
                            >
                              {formatCellText(
                                suite.allocationMatrix.footer?.[col.key],
                                col.numeric,
                              )}
                            </TableCell>
                          ))}
                        </TableRow>
                      </TableFooter>
                    )}
                  </Table>
                </div>
              )}
            </FramePanel>
          </Frame>
        </TabsContent>

        {/* TAB 4: Data Purity & Audit */}
        <TabsContent value="audit" className="mt-4 flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Orphan allocations
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-center justify-between">
                <span className="text-lg font-semibold tabular-nums">
                  {suite.audit.checks.orphanAllocationsCount}
                </span>
                <Badge
                  variant={
                    suite.audit.checks.orphanAllocationsCount === 0
                      ? "success-light"
                      : "destructive-light"
                  }
                >
                  {suite.audit.checks.orphanAllocationsCount === 0
                    ? "Clean"
                    : "Error"}
                </Badge>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Split sum mismatches
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-center justify-between">
                <span className="text-lg font-semibold tabular-nums">
                  {suite.audit.checks.sumMismatchCount}
                </span>
                <Badge
                  variant={
                    suite.audit.checks.sumMismatchCount === 0
                      ? "success-light"
                      : "destructive-light"
                  }
                >
                  {suite.audit.checks.sumMismatchCount === 0
                    ? "Exact"
                    : "Mismatch"}
                </Badge>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Invalid profit centres
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-center justify-between">
                <span className="text-lg font-semibold tabular-nums">
                  {suite.audit.checks.invalidProfitCentreCount}
                </span>
                <Badge
                  variant={
                    suite.audit.checks.invalidProfitCentreCount === 0
                      ? "success-light"
                      : "destructive-light"
                  }
                >
                  {suite.audit.checks.invalidProfitCentreCount === 0
                    ? "Valid"
                    : "Invalid"}
                </Badge>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  GL reconciliation diff
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-center justify-between">
                <span className="text-lg font-semibold tabular-nums">
                  {formatINR(suite.audit.checks.glReconciliationDiff)}
                </span>
                <Badge
                  variant={
                    suite.audit.checks.glReconciled
                      ? "success-light"
                      : "warning-light"
                  }
                >
                  {suite.audit.checks.glReconciled ? "Matched" : "Check"}
                </Badge>
              </CardContent>
            </Card>
          </div>

          <Frame>
            <FramePanel>
              <FrameHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <FrameTitle>
                      Unallocated &amp; flagged transactions
                    </FrameTitle>
                    <FrameDescription>
                      Tag missing Cost or Profit Centres inline or accept
                      historical / rule-based suggestions in batch.
                    </FrameDescription>
                  </div>
                  {canReclassify && allAuditItems.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 print:hidden voucher-no-print">
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={applyingAudit || selectedAuditIds.size === 0}
                        onClick={() => {
                          const selected = allAuditItems
                            .filter((i) =>
                              selectedAuditIds.has(i.voucherLineId),
                            )
                            .map((item) => {
                              const draft = getDraftForItem(item);
                              return {
                                voucherLineId: item.voucherLineId,
                                costCentreId: draft.costCentreId,
                                profitCentreId: draft.profitCentreId,
                              };
                            });
                          void handleApplyAuditItems(
                            selected,
                            "Bulk tagged from CPC Data Purity Audit",
                          );
                        }}
                      >
                        Apply selected ({selectedAuditIds.size})
                      </Button>
                      <Button
                        size="sm"
                        disabled={
                          applyingAudit ||
                          allAuditItems.every(
                            (i) =>
                              !i.suggestedCostCentreId &&
                              !i.suggestedProfitCentreId,
                          )
                        }
                        onClick={() => {
                          const suggested = allAuditItems
                            .filter(
                              (i) =>
                                Boolean(i.suggestedCostCentreId) ||
                                Boolean(i.suggestedProfitCentreId),
                            )
                            .map((i) => ({
                              voucherLineId: i.voucherLineId,
                              costCentreId: i.suggestedCostCentreId,
                              profitCentreId: i.suggestedProfitCentreId,
                            }));
                          void handleApplyAuditItems(
                            suggested,
                            "Batch applied CPC recommendations",
                          );
                        }}
                      >
                        <SparklesIcon className="size-3.5" aria-hidden="true" />
                        Apply all suggestions
                      </Button>
                    </div>
                  )}
                </div>
              </FrameHeader>

              {loading ? (
                <div className="flex flex-col gap-2 p-4">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : allAuditItems.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>All transactions are cleanly tagged</EmptyTitle>
                    <EmptyDescription>
                      Zero unallocated entries and zero historical mismatches
                      were detected between {rangeLabel}.
                    </EmptyDescription>
                  </EmptyHeader>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setActiveTab("pc-pnl")}
                  >
                    View Profit Centre P&amp;L
                  </Button>
                </Empty>
              ) : (
                <div className="p-4 pt-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-8 print:hidden voucher-no-print">
                          <Checkbox
                            aria-label="Select all audit items"
                            checked={
                              selectedAuditIds.size > 0 &&
                              selectedAuditIds.size === allAuditItems.length
                            }
                            onCheckedChange={(chk) => {
                              if (chk) {
                                setSelectedAuditIds(
                                  new Set(
                                    allAuditItems.map((i) => i.voucherLineId),
                                  ),
                                );
                              } else {
                                setSelectedAuditIds(new Set());
                              }
                            }}
                          />
                        </TableHead>
                        <TableHead>Voucher</TableHead>
                        <TableHead>Ledger &amp; party</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Flag</TableHead>
                        <TableHead>Cost centre</TableHead>
                        <TableHead>Profit centre</TableHead>
                        <TableHead className="text-right print:hidden voucher-no-print">
                          Action
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {allAuditItems.map((item) => {
                        const draft = getDraftForItem(item);
                        return (
                          <TableRow key={item.voucherLineId}>
                            <TableCell className="print:hidden voucher-no-print">
                              <Checkbox
                                checked={selectedAuditIds.has(
                                  item.voucherLineId,
                                )}
                                onCheckedChange={(chk) => {
                                  const next = new Set(selectedAuditIds);
                                  if (chk) next.add(item.voucherLineId);
                                  else next.delete(item.voucherLineId);
                                  setSelectedAuditIds(next);
                                }}
                              />
                            </TableCell>
                            <TableCell className="text-xs">
                              <Link
                                href={`/vouchers/${item.voucherId}`}
                                className="font-medium text-primary hover:underline"
                              >
                                {item.voucherNumber}
                              </Link>
                              <div className="text-muted-foreground tabular-nums">
                                {formatDate(item.date)}
                              </div>
                            </TableCell>
                            <TableCell className="whitespace-normal text-xs">
                              <div className="font-medium text-foreground">
                                {item.ledgerName}
                              </div>
                              <div className="text-muted-foreground">
                                {item.partyName ?? item.reason}
                              </div>
                            </TableCell>
                            <TableCell className="text-right text-xs font-medium tabular-nums">
                              {formatINR(item.amount)}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  item.kind === "mismatch"
                                    ? "warning-light"
                                    : "destructive-light"
                                }
                              >
                                {item.kind === "mismatch"
                                  ? "Mismatch"
                                  : "Unallocated"}
                              </Badge>
                            </TableCell>
                            <TableCell className="min-w-44">
                              <CostCentrePicker
                                costCentres={costCentres}
                                postingDate={item.date}
                                value={draft.costCentreId}
                                disabled={!canReclassify || applyingAudit}
                                onChange={(id) =>
                                  setDraftAssignments((prev) => ({
                                    ...prev,
                                    [item.voucherLineId]: {
                                      ...draft,
                                      costCentreId: id,
                                    },
                                  }))
                                }
                              />
                            </TableCell>
                            <TableCell className="min-w-44">
                              <ProfitCentrePicker
                                profitCentres={profitCentres}
                                postingDate={item.date}
                                value={draft.profitCentreId}
                                disabled={!canReclassify || applyingAudit}
                                onChange={(id) =>
                                  setDraftAssignments((prev) => ({
                                    ...prev,
                                    [item.voucherLineId]: {
                                      ...draft,
                                      profitCentreId: id,
                                    },
                                  }))
                                }
                              />
                            </TableCell>
                            <TableCell className="text-right print:hidden voucher-no-print">
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={
                                  !canReclassify ||
                                  applyingAudit ||
                                  (!draft.costCentreId && !draft.profitCentreId)
                                }
                                onClick={() =>
                                  void handleApplyAuditItems(
                                    [
                                      {
                                        voucherLineId: item.voucherLineId,
                                        costCentreId: draft.costCentreId,
                                        profitCentreId: draft.profitCentreId,
                                      },
                                    ],
                                    "Inline tagged from CPC Data Purity Audit",
                                  )
                                }
                              >
                                Apply
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </FramePanel>
          </Frame>
        </TabsContent>

        <TabsContent value="pc-bs" className="mt-4">
          <Frame>
            <FramePanel>
              <FrameHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <FrameTitle>
                      Profit Centre Balance Sheet &amp; ROCE
                    </FrameTitle>
                    <FrameDescription>
                      Per-PC Assets, Liabilities, Capital Employed, and ROCE %
                    </FrameDescription>
                  </div>
                  {pcBsReport && (
                    <Badge
                      variant={
                        pcBsReport.reconciled
                          ? "success-light"
                          : "destructive-light"
                      }
                    >
                      {pcBsReport.reconciled
                        ? "Balanced: ₹0.00 Variance"
                        : "Unbalanced"}
                    </Badge>
                  )}
                </div>
              </FrameHeader>
              {loadingEnterpriseTab || !pcBsReport ? (
                <div className="flex flex-col gap-2 p-4">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : (
                <div className="p-4 pt-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Profit Centre</TableHead>
                        <TableHead className="text-right">Assets</TableHead>
                        <TableHead className="text-right">
                          Liabilities
                        </TableHead>
                        <TableHead className="text-right">
                          Capital Employed
                        </TableHead>
                        <TableHead className="text-right">EBIT</TableHead>
                        <TableHead className="text-right">ROCE %</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pcBsReport.rows.map((r) => (
                        <TableRow key={r.profitCentreId}>
                          <TableCell className="text-xs font-medium">
                            {r.profitCentreName}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatINR(r.assets)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatINR(r.liabilities)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatINR(r.capitalEmployed)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatINR(r.ebit)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {r.rocePercent}%
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </FramePanel>
          </Frame>
        </TabsContent>

        <TabsContent value="segments" className="mt-4">
          <Frame>
            <FramePanel>
              <FrameHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <FrameTitle>Ind AS 108 Operating Segments</FrameTitle>
                    <FrameDescription>
                      External vs. Inter-Segment Revenue &amp; Consolidated
                      Eliminations
                    </FrameDescription>
                  </div>
                  {segmentReport && (
                    <Badge variant="secondary">
                      Eliminations:{" "}
                      {formatINR(segmentReport.eliminationsInterSegment)}
                    </Badge>
                  )}
                </div>
              </FrameHeader>
              {loadingEnterpriseTab || !segmentReport ? (
                <div className="flex flex-col gap-2 p-4">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : (
                <div className="p-4 pt-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Segment</TableHead>
                        <TableHead className="text-right">
                          External Revenue
                        </TableHead>
                        <TableHead className="text-right">
                          Inter-Segment
                        </TableHead>
                        <TableHead className="text-right">
                          Segment EBIT
                        </TableHead>
                        <TableHead className="text-right">
                          Segment Assets
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {segmentReport.segments.map((s) => (
                        <TableRow key={s.segmentId}>
                          <TableCell className="text-xs font-medium">
                            {s.segmentName}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatINR(s.externalRevenue)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatINR(s.interSegmentRevenue)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatINR(s.segmentEbit)}
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatINR(s.segmentAssets)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </FramePanel>
          </Frame>
        </TabsContent>
      </Tabs>
    </main>
  );
}
