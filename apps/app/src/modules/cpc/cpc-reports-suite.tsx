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
  CpcBreakupPresentationMode,
  CpcMatrixMeasure,
  CpcRegisterFilterMode,
  CpcReportResult,
  CpcSettings,
  CpcTimelineCategory,
  CpcTimelineEventDto,
  GroundedCfoInsight,
  IndAs108SegmentReport,
  MatrixCellDrilldownRow,
  PcComparisonMode,
  PeriodEndAllocationDraftSuggestion,
  ProfitCentreBalanceSheetReport,
  ProfitCentreRow,
  UnitEconomicsReport,
} from "@coridawn/services/cpc";
import { sanitizeCsvCell } from "@coridawn/ui/components/data-grid";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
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
  HistoryIcon,
  PackageIcon,
  PrinterIcon,
  RefreshCwIcon,
  ScaleIcon,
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
  Sheet,
  SheetDescription,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@coridawn/ui/components/ui/sheet";
import { CpcTimelineFeed } from "./cpc-timeline-feed";
import {
  bulkReclassifyAuditItemsAction,
  exportCpcWorkbookXlsxAction,
  generateGroundedCfoInsightsAction,
  getCostCentreDrilldownAction,
  getCpcReportsSuiteAction,
  getGlobalControllingTimelineAction,
  getIndAs108SegmentReportAction,
  getMatrixCellDrilldownAction,
  getProfitCentreBalanceSheetAction,
  getProfitCentreUnitEconomicsAction,
  getVoucherCausalTimelineAction,
  saveTranslatedCpcRuleAction,
  suggestPeriodEndAllocationDraftAction,
  translateNlControllingPromptAction,
  type CpcReportsSuitePayload,
} from "@/app/(shell)/accounting/cpc-actions";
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
  | "pc-pnl"
  | "cc-summary"
  | "matrix"
  | "register"
  | "recon"
  | "audit"
  | "timeline"
  | "pc-bs"
  | "segments";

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
  const [breakupPresentation, setBreakupPresentation] =
    React.useState<CpcBreakupPresentationMode>(
      initialSuite.breakupPresentation ?? "management",
    );
  const [matrixMeasure, setMatrixMeasure] = React.useState<CpcMatrixMeasure>(
    initialSuite.matrixMeasure ?? "all",
  );
  const [comparisonMode, setComparisonMode] = React.useState<PcComparisonMode>(
    initialSuite.comparisonMode ?? "single",
  );
  const [registerFilter, setRegisterFilter] =
    React.useState<CpcRegisterFilterMode>(initialSuite.registerFilter ?? "all");
  const [exportingXlsx, setExportingXlsx] = React.useState(false);

  const [unitEconDrawerOpen, setUnitEconDrawerOpen] = React.useState(false);
  const [unitEconReport, setUnitEconReport] =
    React.useState<UnitEconomicsReport | null>(null);
  const [loadingUnitEcon, setLoadingUnitEcon] = React.useState(false);

  const [matrixCellDrawerOpen, setMatrixCellDrawerOpen] = React.useState(false);
  const [matrixCellTitle, setMatrixCellTitle] = React.useState("");
  const [matrixCellRows, setMatrixCellRows] = React.useState<
    MatrixCellDrilldownRow[]
  >([]);
  const [loadingMatrixCell, setLoadingMatrixCell] = React.useState(false);

  const [allocDraftSuggestion, setAllocDraftSuggestion] =
    React.useState<PeriodEndAllocationDraftSuggestion | null>(null);
  const [loadingAllocDraft, setLoadingAllocDraft] = React.useState(false);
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

  // Controlling Activity Timeline (global feed + voucher causal drawer)
  const [globalTimelineEvents, setGlobalTimelineEvents] = React.useState<
    CpcTimelineEventDto[]
  >([]);
  const [globalTimelineTotal, setGlobalTimelineTotal] = React.useState(0);
  const [globalTimelineHasMore, setGlobalTimelineHasMore] =
    React.useState(false);
  const [globalTimelineLoading, setGlobalTimelineLoading] =
    React.useState(false);
  const [globalTimelineLoadingMore, setGlobalTimelineLoadingMore] =
    React.useState(false);
  const [globalTimelineError, setGlobalTimelineError] = React.useState<
    string | null
  >(null);
  const [globalTimelineCategory, setGlobalTimelineCategory] = React.useState<
    CpcTimelineCategory | "all"
  >("all");
  const [globalTimelineSearch, setGlobalTimelineSearch] = React.useState("");
  const [causalDrawerOpen, setCausalDrawerOpen] = React.useState(false);
  const [causalTitle, setCausalTitle] = React.useState("");
  const [causalEvents, setCausalEvents] = React.useState<CpcTimelineEventDto[]>(
    [],
  );
  const [causalLoading, setCausalLoading] = React.useState(false);
  const [causalError, setCausalError] = React.useState<string | null>(null);
  const [causalVoucherId, setCausalVoucherId] = React.useState<string | null>(
    null,
  );

  const loadGlobalTimeline = React.useCallback(
    async (opts?: {
      cat?: CpcTimelineCategory | "all";
      q?: string;
      append?: boolean;
      offset?: number;
    }) => {
      const nextCat = opts?.cat ?? globalTimelineCategory;
      const nextQ = opts?.q ?? globalTimelineSearch;
      const nextOffset = opts?.append
        ? (opts.offset ?? globalTimelineEvents.length)
        : 0;
      if (opts?.append) setGlobalTimelineLoadingMore(true);
      else setGlobalTimelineLoading(true);
      setGlobalTimelineError(null);
      try {
        const res = await getGlobalControllingTimelineAction({
          fromDate: fromDate as IsoDate,
          toDate: toDate as IsoDate,
          category: nextCat,
          search: nextQ.trim() || undefined,
          limit: 40,
          offset: nextOffset,
        });
        if (res.ok) {
          setGlobalTimelineTotal(res.data.totalCount);
          setGlobalTimelineHasMore(res.data.hasMore);
          setGlobalTimelineEvents((prev) =>
            opts?.append ? [...prev, ...res.data.events] : res.data.events,
          );
        } else {
          setGlobalTimelineError(res.error);
        }
      } finally {
        setGlobalTimelineLoading(false);
        setGlobalTimelineLoadingMore(false);
      }
    },
    [
      fromDate,
      toDate,
      globalTimelineCategory,
      globalTimelineSearch,
      globalTimelineEvents.length,
    ],
  );

  const openVoucherCausalChain = React.useCallback(
    async (voucherId: string, voucherNumber: string) => {
      setCausalVoucherId(voucherId);
      setCausalTitle(voucherNumber);
      setCausalDrawerOpen(true);
      setCausalLoading(true);
      setCausalError(null);
      try {
        const res = await getVoucherCausalTimelineAction(voucherId);
        if (res.ok) {
          setCausalEvents(res.data.events);
        } else {
          setCausalError(res.error);
        }
      } finally {
        setCausalLoading(false);
      }
    },
    [],
  );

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
      breakup?: CpcBreakupPresentationMode;
      measure?: CpcMatrixMeasure;
      comparison?: PcComparisonMode;
      regFilter?: CpcRegisterFilterMode;
    }) => {
      const nextFrom = (override?.from ?? fromDate) as IsoDate;
      const nextTo = (override?.to ?? toDate) as IsoDate;
      const nextMode = override?.mode ?? allocationMode;
      const nextCat = override?.catId ?? categoryId;
      const nextPType = override?.pType ?? postingType;
      const nextNetZero = override?.netZero ?? includeNetZeroPairs;
      const nextBreakup = override?.breakup ?? breakupPresentation;
      const nextMeasure = override?.measure ?? matrixMeasure;
      const nextComparison = override?.comparison ?? comparisonMode;
      const nextRegFilter = override?.regFilter ?? registerFilter;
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
          breakupPresentation: nextBreakup,
          matrixMeasure: nextMeasure,
          comparisonMode: nextComparison,
          registerFilter: nextRegFilter,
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
      breakupPresentation,
      categoryId,
      comparisonMode,
      fromDate,
      includeNetZeroPairs,
      matrixMeasure,
      postingType,
      registerFilter,
      toDate,
    ],
  );

  const handleOpenUnitEconomicsDrawer = async (
    profitCentreId?: string | null,
  ) => {
    setUnitEconDrawerOpen(true);
    setLoadingUnitEcon(true);
    try {
      const res = await getProfitCentreUnitEconomicsAction({
        profitCentreId: profitCentreId ?? null,
        fromDate: suite.fromDate,
        toDate: suite.toDate,
      });
      if (res.ok) setUnitEconReport(res.data);
      else toastManager.add({ title: res.error, type: "error" });
    } finally {
      setLoadingUnitEcon(false);
    }
  };

  const handleOpenMatrixCellDrawer = async (
    costCentreId: string,
    costCentreName: string,
    profitCentreId: string,
    profitCentreName: string,
  ) => {
    setMatrixCellTitle(`${costCentreName} × ${profitCentreName}`);
    setMatrixCellDrawerOpen(true);
    setLoadingMatrixCell(true);
    try {
      const res = await getMatrixCellDrilldownAction({
        costCentreId,
        profitCentreId,
        fromDate: suite.fromDate,
        toDate: suite.toDate,
        costCategoryId: categoryId || null,
        allocationMode,
      });
      if (res.ok) setMatrixCellRows(res.data);
      else toastManager.add({ title: res.error, type: "error" });
    } finally {
      setLoadingMatrixCell(false);
    }
  };

  const handlePreviewAllocDraft = async (
    preferredDriver?: "revenue" | "direct_cost" | "equal",
  ) => {
    setLoadingAllocDraft(true);
    try {
      const res = await suggestPeriodEndAllocationDraftAction({
        fromDate: suite.fromDate,
        toDate: suite.toDate,
        preferredDriver,
      });
      if (res.ok) setAllocDraftSuggestion(res.data);
      else toastManager.add({ title: res.error, type: "error" });
    } finally {
      setLoadingAllocDraft(false);
    }
  };

  const handleExportWorkbookXlsx = async () => {
    setExportingXlsx(true);
    try {
      const res = await exportCpcWorkbookXlsxAction({
        fromDate: suite.fromDate,
        toDate: suite.toDate,
        allocationMode,
        costCategoryId: categoryId || null,
        postingType,
        includeNetZeroPairs,
      });
      if (!res.ok) {
        toastManager.add({ title: res.error, type: "error" });
        return;
      }
      const binStr = atob(res.data.base64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) {
        bytes[i] = binStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.data.filename;
      a.click();
      URL.revokeObjectURL(url);
      toastManager.add({
        title: "Downloaded 9-sheet CA/CMA Audit Workbook (.xlsx)",
        type: "success",
      });
    } finally {
      setExportingXlsx(false);
    }
  };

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
        ? comparisonMode === "single"
          ? suite.profitCentrePnl
          : suite.pcComparison
        : activeTab === "cc-summary"
          ? suite.costCentreSummary
          : activeTab === "register"
            ? suite.voucherRegister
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
            <Illustration name="cpc-disabled" size="md" />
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
                className="flex items-center gap-0.5 rounded-full bg-surface-secondary p-0.5"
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
                  Accountant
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
                  <MenuItem
                    disabled={exportingXlsx}
                    onClick={() => void handleExportWorkbookXlsx()}
                  >
                    <FileTextIcon
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    {exportingXlsx
                      ? "Generating .xlsx workbook…"
                      : "Export Audit Workbook (.xlsx)"}
                  </MenuItem>
                  <MenuItem onClick={() => handleExport("csv")}>
                    <DownloadIcon
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    Export Current CSV
                  </MenuItem>
                  {activeTab !== "audit" && (
                    <MenuItem onClick={() => handleExport("xls")}>
                      <FileTextIcon
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      Export Current Tab (.xls)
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
              <div className="flex flex-col gap-2 rounded-xl bg-surface-secondary p-3.5">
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
                className="flex flex-col gap-1 rounded-md bg-muted/40 p-3"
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

      {!proMode &&
        (() => {
          const topPc = suite.profitCentrePnl.rows[0];
          const invReclass = (suite.reconciliation.excludedSchedule ?? []).find(
            (e) => e.category === "INVENTORY_RECLASSIFICATION",
          );
          const topPcName = topPc?.cells.profitCentre?.text ?? "Profit Centres";
          const topGp = formatCellText(topPc?.cells.grossProfit, true);
          const gpTot = formatCellText(
            suite.profitCentrePnl.footer?.grossProfit,
            true,
          );
          return (
            <Alert variant="info" className="print:hidden voucher-no-print">
              <AlertTitle>Executive Controlling Summary</AlertTitle>
              <AlertDescription>
                {suite.profitCentrePnl.rows.length > 0
                  ? `${topPcName} leads with ${topGp} gross profit (Company Gross Profit: ${gpTot}). `
                  : "No P&L postings in this range yet. "}
                {invReclass
                  ? `${formatINR(invReclass.grossDebit)} of perpetual inventory purchase reclassification is cleanly excluded from departmental P&L.`
                  : suite.reconciliation.reconciled
                    ? "All Cost & Profit Centres reconcile 100% to your General Ledger (₹0.00 variance)."
                    : "GL variance detected — review the GL Reconciliation tab."}
              </AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleExportWorkbookXlsx()}
                  disabled={exportingXlsx}
                >
                  {exportingXlsx ? "Exporting…" : "Audit Pack (.xlsx)"}
                </Button>
              </AlertAction>
            </Alert>
          );
        })()}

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
          } else if (next === "timeline" && globalTimelineEvents.length === 0) {
            void loadGlobalTimeline({
              cat: globalTimelineCategory,
              q: globalTimelineSearch,
            });
          }
        }}
      >
        <TabsList className="print:hidden voucher-no-print">
          <TabsTrigger value="pc-pnl">Profit Centre P&amp;L</TabsTrigger>
          <TabsTrigger value="cc-summary">Cost Centre Summary</TabsTrigger>
          <TabsTrigger value="matrix">Breakup &amp; Matrix</TabsTrigger>
          <TabsTrigger value="register">Voucher Register</TabsTrigger>
          <TabsTrigger value="recon">
            GL Reconciliation
            {!suite.reconciliation.reconciled && (
              <Badge variant="destructive-light" className="ms-1.5">
                Diff
              </Badge>
            )}
          </TabsTrigger>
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
          <TabsTrigger value="timeline">Controlling timeline</TabsTrigger>
        </TabsList>

        {/* TAB 1: Profit Centre P&L + Multi-Period Comparison + Unit Economics */}
        <TabsContent value="pc-pnl" className="mt-4 flex flex-col gap-4">
          <Frame>
            <FramePanel>
              <FrameHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <FrameTitle>
                      {comparisonMode === "single"
                        ? suite.profitCentrePnl.title
                        : suite.pcComparison.title}
                    </FrameTitle>
                    <FrameDescription>
                      {comparisonMode === "single"
                        ? suite.profitCentrePnl.subtitle
                        : suite.pcComparison.subtitle}
                    </FrameDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 print:hidden voucher-no-print">
                    <Select
                      value={comparisonMode}
                      onValueChange={(v) => {
                        const next = (v as PcComparisonMode) ?? "single";
                        setComparisonMode(next);
                        void refreshSuite({ comparison: next });
                      }}
                    >
                      <SelectTrigger size="sm" className="w-44">
                        <SelectValue placeholder="Comparison mode" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="single">Single period</SelectItem>
                        <SelectItem value="pop">
                          Previous period (PoP)
                        </SelectItem>
                        <SelectItem value="mom">
                          Month-over-Month (MoM)
                        </SelectItem>
                        <SelectItem value="qoq">
                          Quarter (Indian FY QoQ)
                        </SelectItem>
                        <SelectItem value="yoy">
                          Year-over-Year (YoY)
                        </SelectItem>
                        <SelectItem value="budget">Actual vs Budget</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleOpenUnitEconomicsDrawer(null)}
                    >
                      <PackageIcon className="size-3.5" aria-hidden="true" />
                      Unit economics ({suite.unitEconomics.rows.length})
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      render={<Link href="/reports/pc-pnl" />}
                    >
                      <ExternalLinkIcon
                        className="size-3.5"
                        aria-hidden="true"
                      />
                      Standalone report
                    </Button>
                  </div>
                </div>
              </FrameHeader>
              {loading ? (
                <div className="flex flex-col gap-2 p-4">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : (
                (() => {
                  const activeReport =
                    comparisonMode === "single"
                      ? suite.profitCentrePnl
                      : suite.pcComparison;
                  if (activeReport.rows.length === 0) {
                    return (
                      <Empty>
                        <EmptyHeader>
                          <Illustration name="reports-pnl-empty" size="sm" />
                          <EmptyTitle>
                            No P&amp;L activity in this period
                          </EmptyTitle>
                          <EmptyDescription>
                            Post a sales invoice, purchase bill, or journal
                            entry within {rangeLabel} to populate Profit Centre
                            P&amp;L.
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
                    );
                  }
                  return (
                    <div className="overflow-x-auto p-4 pt-0">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            {activeReport.columns.map((col) => (
                              <TableHead
                                key={col.key}
                                className={
                                  col.numeric ? "text-right" : undefined
                                }
                              >
                                {col.label}
                              </TableHead>
                            ))}
                            <TableHead className="text-right print:hidden voucher-no-print">
                              SKU Economics
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {activeReport.rows.map((row) => (
                            <TableRow key={row.id}>
                              {activeReport.columns.map((col, idx) => {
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
                              <TableCell className="text-right print:hidden voucher-no-print">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="tertiary"
                                  onClick={() =>
                                    void handleOpenUnitEconomicsDrawer(row.id)
                                  }
                                >
                                  Drill down
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                        {activeReport.footer && (
                          <TableFooter>
                            <TableRow>
                              {activeReport.columns.map((col) => (
                                <TableCell
                                  key={col.key}
                                  className={
                                    col.numeric
                                      ? "text-right tabular-nums font-semibold"
                                      : "font-semibold"
                                  }
                                >
                                  {formatCellText(
                                    activeReport.footer?.[col.key],
                                    col.numeric,
                                  )}
                                </TableCell>
                              ))}
                              <TableCell className="print:hidden voucher-no-print" />
                            </TableRow>
                          </TableFooter>
                        )}
                      </Table>
                    </div>
                  );
                })()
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
                    <Illustration
                      name="accounting-cost-centres-empty"
                      size="sm"
                    />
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

        {/* TAB 3: Cost Centre Breakup (Dual Mode) & Multi-Measure Matrix */}
        <TabsContent value="matrix" className="mt-4 flex flex-col gap-5">
          <Frame>
            <FramePanel>
              <FrameHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <FrameTitle>{suite.costCentreBreakup.title}</FrameTitle>
                    <FrameDescription>
                      {suite.costCentreBreakup.subtitle}
                    </FrameDescription>
                  </div>
                  <div className="flex items-center gap-1 rounded-full bg-muted p-0.5 print:hidden voucher-no-print">
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        breakupPresentation === "management"
                          ? "secondary"
                          : "tertiary"
                      }
                      className="rounded-full"
                      onClick={() => {
                        setBreakupPresentation("management");
                        void refreshSuite({ breakup: "management" });
                      }}
                    >
                      Management view
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        breakupPresentation === "ledger"
                          ? "secondary"
                          : "tertiary"
                      }
                      className="rounded-full"
                      onClick={() => {
                        setBreakupPresentation("ledger");
                        void refreshSuite({ breakup: "ledger" });
                      }}
                    >
                      Ledger Dr/Cr
                    </Button>
                  </div>
                </div>
              </FrameHeader>
              {loading ? (
                <div className="flex flex-col gap-2 p-4">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : suite.costCentreBreakup.rows.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <Illustration name="reports-pnl-empty" size="sm" />
                    <EmptyTitle>No account group breakup data</EmptyTitle>
                    <EmptyDescription>
                      Allocate P&amp;L entries to cost centres to compare
                      Account Groups in Management and Ledger Dr/Cr views.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="overflow-x-auto p-4 pt-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {suite.costCentreBreakup.columns.map((col) => (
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
                      {suite.costCentreBreakup.rows.map((row) => (
                        <TableRow
                          key={row.id}
                          className={
                            row.meta?.isComputedSummary
                              ? "bg-muted/40 font-semibold"
                              : undefined
                          }
                        >
                          {suite.costCentreBreakup.columns.map((col) => {
                            const cell = row.cells[col.key];
                            return (
                              <TableCell
                                key={col.key}
                                className={[
                                  col.numeric
                                    ? "text-right tabular-nums"
                                    : undefined,
                                  cell?.strong ? "font-semibold" : undefined,
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {cell?.side === "Dr" || cell?.side === "Cr"
                                  ? cell.text
                                  : formatCellText(cell, col.numeric)}
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}
                    </TableBody>
                    {suite.costCentreBreakup.footer && (
                      <TableFooter>
                        <TableRow>
                          {suite.costCentreBreakup.columns.map((col) => (
                            <TableCell
                              key={col.key}
                              className={
                                col.numeric
                                  ? "text-right tabular-nums font-semibold"
                                  : "font-semibold"
                              }
                            >
                              {suite.costCentreBreakup.footer?.[col.key]
                                ?.side === "Dr" ||
                              suite.costCentreBreakup.footer?.[col.key]
                                ?.side === "Cr"
                                ? suite.costCentreBreakup.footer[col.key]?.text
                                : formatCellText(
                                    suite.costCentreBreakup.footer?.[col.key],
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

          <Frame>
            <FramePanel>
              <FrameHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <FrameTitle>{suite.allocationMatrix.title}</FrameTitle>
                    <FrameDescription>
                      Click any Cost Centre × Profit Centre cell to inspect its
                      underlying vouchers and stock items.
                    </FrameDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 print:hidden voucher-no-print">
                    <Select
                      value={matrixMeasure}
                      onValueChange={(v) => {
                        const next = (v as CpcMatrixMeasure) ?? "all";
                        setMatrixMeasure(next);
                        void refreshSuite({ measure: next });
                      }}
                    >
                      <SelectTrigger size="sm" className="w-44">
                        <SelectValue placeholder="Measure lens" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">
                          All measures (Net Focus)
                        </SelectItem>
                        <SelectItem value="net_profit">Net profit</SelectItem>
                        <SelectItem value="gross_profit">
                          Gross profit
                        </SelectItem>
                        <SelectItem value="revenue">Revenue</SelectItem>
                        <SelectItem value="cogs">COGS</SelectItem>
                        <SelectItem value="direct_expenses">
                          Direct OpEx
                        </SelectItem>
                        <SelectItem value="allocated_overheads">
                          Allocated overheads
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      variant="secondary"
                      render={<Link href="/reports/pc-cc-cross" />}
                    >
                      <ExternalLinkIcon
                        className="size-3.5"
                        aria-hidden="true"
                      />
                      Standalone report
                    </Button>
                  </div>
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
                    <Illustration
                      name="accounting-allocations-empty"
                      size="sm"
                    />
                    <EmptyTitle>No cross-allocation data yet</EmptyTitle>
                    <EmptyDescription>
                      Assign both Cost Centres and Profit Centres on posted
                      entries to inspect the multi-measure matrix.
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
                <div className="overflow-x-auto p-4 pt-0">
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
                          {suite.allocationMatrix.columns.map((col, cIdx) => {
                            const cell = row.cells[col.key];
                            const m = cell?.measures;
                            const isDrillable =
                              cIdx > 0 && col.key !== "rowTotal" && Boolean(m);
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
                                {isDrillable ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="tertiary"
                                    className="h-auto px-1.5 py-0.5 text-right tabular-nums"
                                    onClick={() =>
                                      void handleOpenMatrixCellDrawer(
                                        row.id,
                                        row.cells.costCentre?.text.trim() ??
                                          "Cost Centre",
                                        col.key,
                                        col.label,
                                      )
                                    }
                                  >
                                    <span className="flex flex-col items-end gap-0.5">
                                      <span>
                                        {formatCellText(cell, col.numeric)}
                                      </span>
                                      {matrixMeasure === "all" &&
                                        m &&
                                        (m.revenuePaise !== 0 ||
                                          m.cogsPaise !== 0 ||
                                          m.allocatedOverheadsPaise !== 0) && (
                                          <span className="text-xs font-normal text-muted-foreground">
                                            Rev {formatINR(m.revenue)} · COGS{" "}
                                            {formatINR(m.cogs)}
                                            {m.allocatedOverheadsPaise !== 0
                                              ? ` · OH ${formatINR(m.allocatedOverheads)}`
                                              : ""}
                                          </span>
                                        )}
                                    </span>
                                  </Button>
                                ) : (
                                  formatCellText(cell, col.numeric)
                                )}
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

        {/* TAB 4: Enriched Audit-Grade Voucher Register */}
        <TabsContent value="register" className="mt-4">
          <Frame>
            <FramePanel>
              <FrameHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <FrameTitle>{suite.voucherRegister.title}</FrameTitle>
                    <FrameDescription>
                      Line-level Cost &amp; Profit Centre ledger with source
                      refs, GRN, SKU, warehouse, and P&amp;L impact
                      classification.
                    </FrameDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 print:hidden voucher-no-print">
                    {(
                      [
                        { key: "all", label: "All" },
                        { key: "pnl_active", label: "P&L Active Only" },
                        { key: "excluded", label: "Excluded Reclass & BS" },
                        { key: "reversals", label: "Reversals" },
                      ] as const
                    ).map((opt) => (
                      <Button
                        key={opt.key}
                        type="button"
                        size="sm"
                        variant={
                          registerFilter === opt.key ? "secondary" : "tertiary"
                        }
                        onClick={() => {
                          setRegisterFilter(opt.key);
                          void refreshSuite({ regFilter: opt.key });
                        }}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                </div>
              </FrameHeader>
              {loading ? (
                <div className="flex flex-col gap-2 p-4">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : suite.voucherRegister.rows.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <Illustration name="reports-registers-empty" size="sm" />
                    <EmptyTitle>No matching register entries</EmptyTitle>
                    <EmptyDescription>
                      Adjust your filter or date range to inspect voucher
                      allocations and inventory reclassifications.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="overflow-x-auto p-4 pt-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {suite.voucherRegister.columns.map((col) => (
                          <TableHead
                            key={col.key}
                            className={col.numeric ? "text-right" : undefined}
                          >
                            {col.label}
                          </TableHead>
                        ))}
                        <TableHead className="print:hidden voucher-no-print">
                          Lineage
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {suite.voucherRegister.rows.map((row) => {
                        const voucherIdFromHref = row.href?.startsWith(
                          "/vouchers/",
                        )
                          ? row.href.slice("/vouchers/".length)
                          : null;
                        const vNumber =
                          row.cells.voucherNumber?.text ?? "Voucher";
                        return (
                          <TableRow key={row.id}>
                            {suite.voucherRegister.columns.map((col) => {
                              const cell = row.cells[col.key];
                              if (col.key === "pnlImpactIndicator") {
                                const status = cell?.value ?? "";
                                return (
                                  <TableCell key={col.key}>
                                    <Badge
                                      variant={
                                        status === "INCLUDED_PNL"
                                          ? "success-light"
                                          : status === "INCLUDED_ALLOCATION"
                                            ? "info-light"
                                            : "secondary"
                                      }
                                    >
                                      {cell?.text ?? "—"}
                                    </Badge>
                                  </TableCell>
                                );
                              }
                              return (
                                <TableCell
                                  key={col.key}
                                  className={
                                    col.numeric
                                      ? "text-right tabular-nums"
                                      : undefined
                                  }
                                >
                                  {formatCellText(cell, col.numeric)}
                                </TableCell>
                              );
                            })}
                            <TableCell className="print:hidden voucher-no-print">
                              {voucherIdFromHref ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="tertiary"
                                  onClick={() =>
                                    void openVoucherCausalChain(
                                      voucherIdFromHref,
                                      vNumber,
                                    )
                                  }
                                >
                                  <HistoryIcon
                                    className="size-3"
                                    aria-hidden="true"
                                  />
                                  Causal chain
                                </Button>
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  —
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                    {suite.voucherRegister.footer && (
                      <TableFooter>
                        <TableRow>
                          {suite.voucherRegister.columns.map((col) => (
                            <TableCell
                              key={col.key}
                              className={
                                col.numeric
                                  ? "text-right tabular-nums font-semibold"
                                  : "font-semibold"
                              }
                            >
                              {formatCellText(
                                suite.voucherRegister.footer?.[col.key],
                                col.numeric,
                              )}
                            </TableCell>
                          ))}
                          <TableCell className="print:hidden voucher-no-print" />
                        </TableRow>
                      </TableFooter>
                    )}
                  </Table>
                </div>
              )}
            </FramePanel>
          </Frame>
        </TabsContent>

        {/* TAB 5: Three-Section Statutory GL Reconciliation & AI Draft Close */}
        <TabsContent value="recon" className="mt-4 flex flex-col gap-5">
          <Frame>
            <FramePanel>
              <FrameHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <FrameTitle>
                      Section A — Account &amp; Group GL P&amp;L Reconciliation
                    </FrameTitle>
                    <FrameDescription>
                      Per-ledger tie-out comparing GL Net P&amp;L against Cost
                      Centres and Profit Centres.
                    </FrameDescription>
                  </div>
                  <Badge
                    variant={
                      suite.reconciliation.reconciled
                        ? "success-light"
                        : "destructive-light"
                    }
                  >
                    <ScaleIcon className="size-3.5" aria-hidden="true" />
                    {suite.reconciliation.reconciled
                      ? "Reconciled: ₹0.00 Variance"
                      : `Variance: ${formatINR(suite.reconciliation.variance)}`}
                  </Badge>
                </div>
              </FrameHeader>
              <div className="overflow-x-auto p-4 pt-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Account Group</TableHead>
                      <TableHead>Ledger</TableHead>
                      <TableHead>Nature</TableHead>
                      <TableHead className="text-right">
                        GL Net P&amp;L
                      </TableHead>
                      <TableHead className="text-right">Allocated CC</TableHead>
                      <TableHead className="text-right">
                        Unallocated CC
                      </TableHead>
                      <TableHead className="text-right">Allocated PC</TableHead>
                      <TableHead className="text-right">
                        Unallocated PC
                      </TableHead>
                      <TableHead className="text-right">Variance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(suite.reconciliation.accountGroupRows ?? []).map((r) => (
                      <TableRow key={r.accountId}>
                        <TableCell className="text-xs">
                          {r.accountGroupName}
                        </TableCell>
                        <TableCell className="text-xs font-medium">
                          {r.accountName}
                        </TableCell>
                        <TableCell className="text-xs capitalize">
                          {r.nature}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatINR(r.glNetPnl)}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatINR(r.allocatedCc)}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatINR(r.unallocatedCc)}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatINR(r.allocatedPc)}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatINR(r.unallocatedPc)}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums font-medium">
                          {formatINR(r.variance)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </FramePanel>
          </Frame>

          <Frame>
            <FramePanel>
              <FrameHeader>
                <FrameTitle>
                  Section B — Excluded Inventory Reclassifications &amp; Balance
                  Sheet Schedule
                </FrameTitle>
                <FrameDescription>
                  Auditable summary of stock capitalization pairs, tax control
                  ledgers, and Balance Sheet movements excluded from P&amp;L.
                </FrameDescription>
              </FrameHeader>
              {(suite.reconciliation.excludedSchedule ?? []).length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <Illustration name="reports-registers-empty" size="sm" />
                    <EmptyTitle>
                      No excluded movements in this period
                    </EmptyTitle>
                    <EmptyDescription>
                      Perpetual inventory reclassifications and tax control
                      lines appear here whenever recorded.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="overflow-x-auto p-4 pt-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Category</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead className="text-right">Vouchers</TableHead>
                        <TableHead className="text-right">Lines</TableHead>
                        <TableHead className="text-right">
                          Gross Debit
                        </TableHead>
                        <TableHead className="text-right">
                          Gross Credit
                        </TableHead>
                        <TableHead className="text-right">
                          Net Movement
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(suite.reconciliation.excludedSchedule ?? []).map(
                        (ex) => (
                          <TableRow key={ex.category}>
                            <TableCell className="text-xs font-medium">
                              {ex.label}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {ex.description}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {ex.voucherCount}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {ex.lineCount}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatINR(ex.grossDebit)}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatINR(ex.grossCredit)}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums font-medium">
                              {formatINR(ex.netMovement)}
                            </TableCell>
                          </TableRow>
                        ),
                      )}
                    </TableBody>
                  </Table>
                </div>
              )}
            </FramePanel>
          </Frame>

          <Frame>
            <FramePanel>
              <FrameHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <FrameTitle>
                      Section C — Mapping &amp; Period-End Close Diagnostics
                    </FrameTitle>
                    <FrameDescription>
                      Detect unallocated shared overhead cost centres and
                      preview a DRAFT allocation cycle before month-end close.
                    </FrameDescription>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={loadingAllocDraft}
                    onClick={() => void handlePreviewAllocDraft()}
                  >
                    <SparklesIcon className="size-3.5" aria-hidden="true" />
                    {loadingAllocDraft
                      ? "Simulating draft…"
                      : "Preview draft overhead allocation"}
                  </Button>
                </div>
              </FrameHeader>
              <div className="flex flex-col gap-3 p-4 pt-0">
                {(suite.reconciliation.diagnostics ?? []).map((diag) => (
                  <Alert
                    key={diag.id}
                    variant={diag.severity === "warning" ? "warning" : "info"}
                  >
                    <AlertTitle>{diag.title}</AlertTitle>
                    <AlertDescription>{diag.detail}</AlertDescription>
                    {diag.href && (
                      <AlertAction>
                        <Button
                          size="sm"
                          variant="secondary"
                          render={<Link href={diag.href} />}
                        >
                          Open allocations
                        </Button>
                      </AlertAction>
                    )}
                  </Alert>
                ))}
                {allocDraftSuggestion &&
                  allocDraftSuggestion.hasUnallocatedOverhead && (
                    <Card>
                      <CardHeader className="pb-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <CardTitle className="text-sm">
                            Draft Proposal:{" "}
                            {allocDraftSuggestion.suggestedCycleName}
                          </CardTitle>
                          <Badge variant="warning-light">
                            {allocDraftSuggestion.aiUsed
                              ? "Draft · Gemini 4 Hydrogen"
                              : "Draft · Rule Simulation"}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-3">
                        <p className="text-xs text-muted-foreground">
                          {allocDraftSuggestion.rationale}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            Senders:{" "}
                            {allocDraftSuggestion.senderCentres
                              .map(
                                (s) => `${s.name} (${formatINR(s.poolAmount)})`,
                              )
                              .join(", ")}
                          </span>
                          <Button
                            size="sm"
                            variant="primary"
                            render={<Link href="/accounting/cost-allocation" />}
                          >
                            Configure &amp; post in Cost Allocation
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  )}
              </div>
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
                    <Illustration
                      name="accounting-allocations-empty"
                      size="sm"
                    />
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

        {/* TAB 6: Controlling Activity Timeline (Global Causal Feed) */}
        <TabsContent value="timeline" className="mt-4">
          <Frame>
            <FramePanel>
              <FrameHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <FrameTitle>Controlling Activity Timeline</FrameTitle>
                    <FrameDescription>
                      Causal audit feed spanning vouchers, inventory
                      reclassifications, allocations, budgets, governance, and
                      AI suggestions ({globalTimelineTotal} event
                      {globalTimelineTotal === 1 ? "" : "s"}).
                    </FrameDescription>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={globalTimelineLoading}
                    onClick={() =>
                      void loadGlobalTimeline({
                        cat: globalTimelineCategory,
                        q: globalTimelineSearch,
                      })
                    }
                  >
                    <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                    Refresh
                  </Button>
                </div>
              </FrameHeader>
              <div className="p-4 pt-0">
                <CpcTimelineFeed
                  events={globalTimelineEvents}
                  loading={globalTimelineLoading}
                  error={globalTimelineError}
                  onRetry={() =>
                    void loadGlobalTimeline({
                      cat: globalTimelineCategory,
                      q: globalTimelineSearch,
                    })
                  }
                  category={globalTimelineCategory}
                  onCategoryChange={(cat) => {
                    setGlobalTimelineCategory(cat);
                    void loadGlobalTimeline({ cat, q: globalTimelineSearch });
                  }}
                  search={globalTimelineSearch}
                  onSearchChange={(q) => {
                    setGlobalTimelineSearch(q);
                    void loadGlobalTimeline({ cat: globalTimelineCategory, q });
                  }}
                  hasMore={globalTimelineHasMore}
                  loadingMore={globalTimelineLoadingMore}
                  onLoadMore={() =>
                    void loadGlobalTimeline({
                      cat: globalTimelineCategory,
                      q: globalTimelineSearch,
                      append: true,
                      offset: globalTimelineEvents.length,
                    })
                  }
                  onInspectVoucherChain={(vId, vNo) =>
                    void openVoucherCausalChain(vId, vNo)
                  }
                />
              </div>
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

      {/* Profit Centre SKU Unit Economics & Closing Inventory Sheet */}
      <Sheet open={unitEconDrawerOpen} onOpenChange={setUnitEconDrawerOpen}>
        <SheetPopup side="right" className="w-full sm:max-w-3xl">
          <SheetHeader>
            <SheetTitle>
              SKU Unit Economics &amp; Closing Stock Valuation
            </SheetTitle>
            <SheetDescription>
              {unitEconReport?.profitCentreName
                ? `${unitEconReport.profitCentreName} · `
                : "All Profit Centres · "}
              {rangeLabel}
            </SheetDescription>
          </SheetHeader>
          <SheetPanel>
            {loadingUnitEcon ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : !unitEconReport || unitEconReport.rows.length === 0 ? (
              <Empty>
                <EmptyHeader>
                  <Illustration name="reports-pnl-empty" size="sm" />
                  <EmptyTitle>
                    No item unit economics in this selection
                  </EmptyTitle>
                  <EmptyDescription>
                    Post item-based sales invoices to inspect ASP, Avg Cost,
                    GP/Unit, and perpetual closing inventory.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="flex flex-col gap-4">
                <StatStrip
                  columns={4}
                  density="sm"
                  variant="surface"
                  items={[
                    {
                      id: "ue-qty",
                      label: "Net qty sold",
                      value: unitEconReport.totals.netQtySold,
                    },
                    {
                      id: "ue-rev",
                      label: "Net revenue",
                      value: formatINR(unitEconReport.totals.netRevenue),
                    },
                    {
                      id: "ue-gp",
                      label: "Gross profit",
                      value: formatINR(unitEconReport.totals.grossProfit),
                    },
                    {
                      id: "ue-stock",
                      label: "Closing stock",
                      value: formatINR(unitEconReport.totals.closingStockValue),
                    },
                  ]}
                />
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead className="text-right">Qty Sold</TableHead>
                      <TableHead className="text-right">ASP</TableHead>
                      <TableHead className="text-right">Avg Cost</TableHead>
                      <TableHead className="text-right">GP / Unit</TableHead>
                      <TableHead className="text-right">Margin %</TableHead>
                      <TableHead className="text-right">Closing Qty</TableHead>
                      <TableHead className="text-right">
                        Closing Value
                      </TableHead>
                      {proMode && (
                        <TableHead className="text-right">GMROI</TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {unitEconReport.rows.map((u, idx) => (
                      <TableRow
                        key={`${u.profitCentreId}-${u.stockItemId ?? idx}`}
                      >
                        <TableCell className="text-xs font-medium">
                          {u.itemName}
                          <div className="text-xs text-muted-foreground">
                            {u.profitCentreName}
                          </div>
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {u.netQtySold} {u.uom ?? ""}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatINR(u.avgSellingPrice)}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatINR(u.avgCostPerUnit)}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {formatINR(u.grossProfitPerUnit)}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {u.grossMarginPct}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums">
                          {u.closingStockQty}
                        </TableCell>
                        <TableCell className="text-right text-xs tabular-nums font-medium">
                          {formatINR(u.closingStockValue)}
                        </TableCell>
                        {proMode && (
                          <TableCell className="text-right text-xs tabular-nums">
                            {u.gmroi ?? "—"}
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </SheetPanel>
        </SheetPopup>
      </Sheet>

      {/* Matrix (Cost Centre x Profit Centre) Cell Drilldown Sheet */}
      <Sheet open={matrixCellDrawerOpen} onOpenChange={setMatrixCellDrawerOpen}>
        <SheetPopup side="right" className="w-full sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>{matrixCellTitle}</SheetTitle>
            <SheetDescription>
              Source vouchers, stock items, and measure breakdown for{" "}
              {rangeLabel}
            </SheetDescription>
          </SheetHeader>
          <SheetPanel>
            {loadingMatrixCell ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : matrixCellRows.length === 0 ? (
              <Empty>
                <EmptyHeader>
                  <Illustration name="system-search-empty" size="sm" />
                  <EmptyTitle>No vouchers in this intersection</EmptyTitle>
                  <EmptyDescription>
                    No P&amp;L postings matched this Cost Centre and Profit
                    Centre pair.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Voucher</TableHead>
                    <TableHead>Ledger / Item</TableHead>
                    <TableHead>Measure</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Chain</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {matrixCellRows.map((m) => (
                    <TableRow key={`${m.voucherLineId}-${m.voucherId}`}>
                      <TableCell className="text-xs">{m.date}</TableCell>
                      <TableCell className="text-xs font-medium">
                        {m.voucherNumber}
                        {m.sourceVoucherRef && (
                          <div className="text-xs text-muted-foreground">
                            Ref: {m.sourceVoucherRef}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {m.ledgerName}
                        {m.stockItemSummary && (
                          <div className="text-xs text-muted-foreground">
                            {m.stockItemSummary}{" "}
                            {m.qtyUomSummary ? `(${m.qtyUomSummary})` : ""}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{m.measureBucket}</Badge>
                      </TableCell>
                      <TableCell className="text-right text-xs tabular-nums font-medium">
                        {formatINR(m.amount)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          onClick={() =>
                            void openVoucherCausalChain(
                              m.voucherId,
                              m.voucherNumber,
                            )
                          }
                        >
                          <HistoryIcon className="size-3" aria-hidden="true" />
                          Chain
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </SheetPanel>
        </SheetPopup>
      </Sheet>

      {/* Voucher Causal Chain Timeline Sheet */}
      <Sheet open={causalDrawerOpen} onOpenChange={setCausalDrawerOpen}>
        <SheetPopup side="right" className="w-full sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>Causal Timeline · {causalTitle}</SheetTitle>
            <SheetDescription>
              Ordered lifecycle from Purchase Order / GRN / Invoice through
              COGS, Inventory Reclassification, Reversals, and
              Reclassifications.
            </SheetDescription>
          </SheetHeader>
          <SheetPanel>
            <CpcTimelineFeed
              events={causalEvents}
              loading={causalLoading}
              error={causalError}
              onRetry={() => {
                if (causalVoucherId) {
                  void openVoucherCausalChain(causalVoucherId, causalTitle);
                }
              }}
              showControls={false}
              showCausalOrderTag
              emptyTitle="No causal chain found"
              emptyDescription="No linked upstream or downstream vouchers were found for this document."
            />
          </SheetPanel>
        </SheetPopup>
      </Sheet>
    </main>
  );
}
