"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  listOrderedMasterCatalog,
  MASTER_IMPORT_CATALOG,
  type TemplateDepth,
} from "@coridawn/importers/catalog";
import type {
  MappableEntityType,
  MappingConfidenceTier,
  TransformRowsResult,
} from "@coridawn/importers";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { FileUpload } from "@coridawn/ui/components/ui/file-upload";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from "@coridawn/ui/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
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
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  DownloadIcon,
  SpreadsheetIcon,
  UndoIcon,
  UploadIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  commitUniversalImportAction,
  downloadCatalogWorkbookAction,
  downloadImportErrorReportAction,
  downloadImportIssuesXlsxAction,
  downloadImportTemplateAction,
  downloadSmartXlsxTemplateAction,
  previewUniversalImportAction,
  revalidateImportRowAction,
  reviewUniversalImportAction,
  rollbackImportJobAction,
  validateImportRowsAction,
  type UniversalImportPreviewData,
} from "@/app/(shell)/import/actions";
import { ImportReviewGrid } from "@/components/import/import-review-grid";
import { OpeningAllocationDialog } from "@/components/import/opening-allocation-dialog";
import type {
  OpeningReconciliationResult,
  WorkbookOpeningAllocationRow,
  WorkbookUnitConversionRow,
} from "@coridawn/contracts";
import type {
  ImportReviewResult,
  ImportReviewRowItem,
  ImportReviewSummaryCounts,
  ImportRowResolutionChoice,
} from "@coridawn/services/duplicates";
import { useCompanyHref } from "@/lib/company-urls";

type WizardStep = 1 | 2 | 3 | 4 | 5 | 6;

const HUB_STEP_LABELS: Array<{ step: WizardStep; num: number; title: string }> =
  [
    { step: 1, num: 1, title: "Source & template" },
    { step: 2, num: 2, title: "Upload & sheet" },
    { step: 3, num: 3, title: "Map columns" },
    { step: 4, num: 4, title: "Review & fix" },
    { step: 5, num: 5, title: "Import" },
    { step: 6, num: 6, title: "Summary" },
  ];

const LOCKED_STEP_LABELS: Array<{
  step: WizardStep;
  num: number;
  title: string;
}> = [
  { step: 1, num: 1, title: "Upload & template" },
  { step: 3, num: 2, title: "Map columns" },
  { step: 4, num: 3, title: "Review & fix" },
  { step: 5, num: 4, title: "Import" },
  { step: 6, num: 5, title: "Summary" },
];

const ENTITY_TARGET_PATHS: Partial<Record<MappableEntityType, string>> = {
  parties: "/parties",
  items: "/items",
  goods: "/items",
  services: "/items",
  units: "/inventory/units",
  stock_groups: "/inventory/groups",
  stock_categories: "/inventory/categories",
  godowns: "/inventory/godowns",
  account_groups: "/books/accounts",
  ledgers: "/books/accounts",
  opening_balances: "/books/accounts",
  tax_hsn: "/tax/rates",
  price_lists: "/items",
  cost_centres: "/cpc",
  profit_centres: "/cpc",
  opening_stock: "/stock",
  vouchers: "/vouchers",
};

const ENTITY_OPTIONS: Array<{
  id: MappableEntityType;
  dependencyOrder: number;
  category: string;
  label: string;
  description: string;
  targetPath: string;
}> = listOrderedMasterCatalog().map((spec) => ({
  id: spec.entityType,
  dependencyOrder: spec.dependencyOrder,
  category: spec.category,
  label: spec.titleEn,
  description: spec.descriptionEn,
  targetPath: ENTITY_TARGET_PATHS[spec.entityType] ?? "/import",
}));

function downloadBase64File(
  filename: string,
  base64: string,
  mimeType: string,
) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function fileToBase64(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function tierBadgeVariant(
  tier: MappingConfidenceTier,
): "success-light" | "info-light" | "warning-light" | "outline" {
  switch (tier) {
    case "exact":
      return "success-light";
    case "high":
      return "info-light";
    case "suggested":
      return "warning-light";
    default:
      return "outline";
  }
}

export interface GuidedImportWizardProps {
  initialEntityType?: MappableEntityType;
  /** Locks the wizard to a single master (hides the 4-card entity chooser and merges upload into Step 1). */
  lockedEntity?: MappableEntityType;
  canWrite: boolean;
  companyName: string;
  embedded?: boolean;
  onComplete?: () => void;
  onClose?: () => void;
}

export function GuidedImportWizard({
  initialEntityType = "parties",
  lockedEntity,
  canWrite,
  companyName,
  embedded = false,
  onComplete,
  onClose,
}: GuidedImportWizardProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const isEntityLocked = Boolean(lockedEntity);

  const [step, setStep] = React.useState<WizardStep>(1);
  const [selectedEntityType, setSelectedEntityType] =
    React.useState<MappableEntityType>(lockedEntity ?? initialEntityType);
  const entityType = lockedEntity ?? selectedEntityType;
  const stepLabels = isEntityLocked ? LOCKED_STEP_LABELS : HUB_STEP_LABELS;
  const activeStepOrdinal = stepLabels.findIndex((s) => s.step === step);
  const [sourceMode, setSourceMode] = React.useState<"file" | "gsheet">("file");

  const [file, setFile] = React.useState<File | null>(null);
  const [fileBase64, setFileBase64] = React.useState<string>("");
  const [googleSheetUrl, setGoogleSheetUrl] = React.useState("");
  const [selectedSheet, setSelectedSheet] = React.useState<string>("");
  const [selectedPresetId, setSelectedPresetId] = React.useState<string>("");
  const [savePresetName, setSavePresetName] = React.useState<string>("");
  const duplicateMode = "skip" as const;

  const [preview, setPreview] =
    React.useState<UniversalImportPreviewData | null>(null);
  const [editedRows, setEditedRows] = React.useState<string[][]>([]);
  const [columnMap, setColumnMap] = React.useState<Record<string, number>>({});
  const [validation, setValidation] =
    React.useState<TransformRowsResult | null>(null);
  const [reviewResult, setReviewResult] =
    React.useState<ImportReviewResult | null>(null);
  const [canOverrideDuplicates, setCanOverrideDuplicates] =
    React.useState<boolean>(true);
  const [reviewJobId, setReviewJobId] = React.useState<string>("");
  const [rowResolutions, setRowResolutions] = React.useState<
    Record<number, ImportRowResolutionChoice>
  >({});
  const [reviewLoading, setReviewLoading] = React.useState(false);
  const [reviewError, setReviewError] = React.useState<string | null>(null);
  const [workbookUnitConversions, setWorkbookUnitConversions] = React.useState<
    WorkbookUnitConversionRow[]
  >([]);
  const [workbookOpeningAllocations, setWorkbookOpeningAllocations] =
    React.useState<WorkbookOpeningAllocationRow[]>([]);
  const [reconciliationsByRow, setReconciliationsByRow] = React.useState<
    Record<number, OpeningReconciliationResult>
  >({});
  const [orphanOpeningAllocations, setOrphanOpeningAllocations] =
    React.useState<WorkbookOpeningAllocationRow[]>([]);
  const [editingOpeningRowNumber, setEditingOpeningRowNumber] = React.useState<
    number | null
  >(null);

  const [templateDepth, setTemplateDepth] =
    React.useState<TemplateDepth>("basic");
  const [includeSampleRows, setIncludeSampleRows] = React.useState(true);
  const [catalogFilter, setCatalogFilter] = React.useState<
    | "all"
    | "inventory_foundation"
    | "accounting_foundation"
    | "catalog_pricing"
    | "balances_vouchers"
  >("all");
  const [busy, setBusy] = React.useState(false);
  const [downloading, setDownloading] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  // Step 5 progress & Step 6 summary state
  const [progressCount, setProgressCount] = React.useState(0);
  const [progressTotal, setProgressTotal] = React.useState(0);
  const [importResult, setImportResult] = React.useState<{
    jobId: string;
    created: number;
    updated: number;
    skipped: number;
    warnings: string[];
    errorRows: Array<{ rowNumber: number; values: string[]; errors: string[] }>;
    rolledBack?: boolean;
  } | null>(null);
  const [undoBusy, setUndoBusy] = React.useState(false);

  const activeEntityMeta =
    ENTITY_OPTIONS.find((e) => e.id === entityType) ?? ENTITY_OPTIONS[0]!;
  const activeCatalogSpec = MASTER_IMPORT_CATALOG[entityType];
  const canDownloadCsv =
    entityType === "parties" ||
    entityType === "items" ||
    entityType === "opening_balances" ||
    entityType === "cost_centres";

  async function handleDownloadTemplate(mode: "blank" | "prefilled" | "csv") {
    setError(null);
    setDownloading(mode);
    try {
      if (mode === "csv") {
        if (!canDownloadCsv) {
          setError(
            `Use the Smart Excel Workbook (.xlsx) for ${activeCatalogSpec.titleEn}.`,
          );
          return;
        }
        const res = await downloadImportTemplateAction(
          entityType as
            "parties" | "items" | "opening_balances" | "cost_centres",
        );
        if (!res.ok) {
          setError(res.error);
          return;
        }
        downloadTextFile(
          res.data.filename,
          res.data.csv,
          "text/csv;charset=utf-8",
        );
        return;
      }

      if (entityType === "items" || entityType === "goods") {
        const catRes = await downloadCatalogWorkbookAction({
          mode: templateDepth,
          populated: mode === "prefilled",
        });
        if (!catRes.ok) {
          setError(catRes.error);
          return;
        }
        downloadBase64File(
          catRes.data.filename,
          catRes.data.base64,
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        );
        toastManager.add({
          type: "success",
          title: `${templateDepth === "advanced" ? "Advanced" : "Basic"} dynamic catalog downloaded`,
          description: `Saved ${catRes.data.filename} with README, Items, Stock Groups, Categories, Units, Godowns & dynamic Lists.`,
        });
        return;
      }

      const res = await downloadSmartXlsxTemplateAction(
        entityType,
        mode,
        templateDepth,
        includeSampleRows,
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      downloadBase64File(
        res.data.filename,
        res.data.base64,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      toastManager.add({
        type: "success",
        title: `${templateDepth === "advanced" ? "Advanced" : "Basic"} workbook downloaded`,
        description: `Saved ${res.data.filename} with Data Entry, Field Guide & Reference Lists.`,
      });
    } finally {
      setDownloading(null);
    }
  }

  async function runPreview(opts?: {
    nextFile?: File | null;
    nextBase64?: string;
    nextSheet?: string;
    nextPresetId?: string;
    nextUrl?: string;
    advanceToStep3?: boolean;
  }) {
    const activeFile = opts?.nextFile !== undefined ? opts.nextFile : file;
    const activeBase64 =
      opts?.nextBase64 !== undefined ? opts.nextBase64 : fileBase64;
    const activeUrl =
      opts?.nextUrl !== undefined ? opts.nextUrl : googleSheetUrl;

    if (sourceMode === "file" && !activeFile && !activeBase64) return;
    if (sourceMode === "gsheet" && !activeUrl.trim()) return;

    setBusy(true);
    setError(null);
    try {
      let b64 = activeBase64;
      if (sourceMode === "file" && activeFile && !b64) {
        b64 = await fileToBase64(activeFile);
        setFileBase64(b64);
      }

      const res = await previewUniversalImportAction({
        entityType,
        filename: activeFile?.name,
        base64: sourceMode === "file" ? b64 : undefined,
        googleSheetUrl: sourceMode === "gsheet" ? activeUrl.trim() : undefined,
        selectedSheet: opts?.nextSheet ?? (selectedSheet || undefined),
        presetId: opts?.nextPresetId ?? (selectedPresetId || undefined),
      });

      if (!res.ok) {
        setError(res.error);
        setPreview(null);
        return;
      }

      setPreview(res.data);
      setEditedRows(res.data.rows.map((r) => [...r]));
      setSelectedSheet(res.data.selectedSheet);
      setColumnMap(res.data.mapping.columnMap);
      setValidation(res.data.validation);
      setReviewResult(null);
      setRowResolutions({});
      setReviewJobId("");
      setWorkbookUnitConversions(res.data.workbookUnitConversions ?? []);
      setWorkbookOpeningAllocations(res.data.workbookOpeningAllocations ?? []);
      setReconciliationsByRow({});
      setOrphanOpeningAllocations([]);
      setEditingOpeningRowNumber(null);

      if (opts?.advanceToStep3) {
        setStep(3);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not parse import source.",
      );
    } finally {
      setBusy(false);
    }
  }

  function recomputeReviewCounts(
    rowsList: ImportReviewRowItem[],
  ): ImportReviewSummaryCounts {
    const counts: ImportReviewSummaryCounts = {
      total: rowsList.length,
      ready: 0,
      exact_duplicate_existing: 0,
      duplicate_in_file: 0,
      similar_existing: 0,
      invalid: 0,
      needingAttention: 0,
    };
    for (const r of rowsList) {
      counts[r.bucket] += 1;
      if (r.bucket !== "ready") counts.needingAttention += 1;
    }
    return counts;
  }

  async function runServerValidation(
    nextRows: string[][] = editedRows,
    nextMap: Record<string, number> = columnMap,
    nextUnitConvs: WorkbookUnitConversionRow[] = workbookUnitConversions,
    nextOpeningAllocs: WorkbookOpeningAllocationRow[] = workbookOpeningAllocations,
  ): Promise<TransformRowsResult | null> {
    setBusy(true);
    setReviewLoading(true);
    setError(null);
    setReviewError(null);
    try {
      const [valRes, revRes] = await Promise.all([
        validateImportRowsAction({
          entityType,
          rows: nextRows,
          columnMap: nextMap,
          unitConversions: nextUnitConvs,
          openingAllocations: nextOpeningAllocs,
        }),
        reviewUniversalImportAction({
          entityType,
          rows: nextRows,
          columnMap: nextMap,
          unitConversions: nextUnitConvs,
          openingAllocations: nextOpeningAllocs,
        }),
      ]);
      if (!valRes.ok) {
        setError(valRes.error);
        return null;
      }
      setValidation(valRes.data);
      if (revRes.ok) {
        setReviewResult(revRes.data.review);
        setCanOverrideDuplicates(revRes.data.canOverrideDuplicates);
        setReviewJobId(revRes.data.importJobId);
        setReconciliationsByRow(revRes.data.reconciliationsByRow ?? {});
        setOrphanOpeningAllocations(revRes.data.orphanAllocations ?? []);
        const initResolutions: Record<number, ImportRowResolutionChoice> = {};
        for (const r of revRes.data.review.rows) {
          initResolutions[r.rowNumber] = {
            action: r.defaultResolution,
            matchedId: r.matches[0]?.id ?? null,
          };
        }
        setRowResolutions(initResolutions);
      } else {
        setReviewError(revRes.error);
      }
      return valRes.data;
    } finally {
      setBusy(false);
      setReviewLoading(false);
    }
  }

  async function handleGoToReviewStep() {
    const res = await runServerValidation(editedRows, columnMap);
    if (res) {
      setStep(4);
    }
  }

  async function handleCellCommit(
    rowIndex: number,
    colIndex: number,
    value: string,
    mapOverride?: Record<string, number>,
  ) {
    const activeMap = mapOverride ?? columnMap;
    const nextRows = editedRows.map((row, idx) => {
      if (idx !== rowIndex) return row;
      const cloned = [...row];
      while (cloned.length <= colIndex) cloned.push("");
      cloned[colIndex] = value;
      return cloned;
    });
    setEditedRows(nextRows);

    const rowNumber = rowIndex + 2;
    const rawCells = nextRows[rowIndex] ?? [];
    const peerRows = (reviewResult?.rows ?? [])
      .filter((r) => r.rowNumber !== rowNumber)
      .map((r) => ({ rowNumber: r.rowNumber, values: r.values }));

    const res = await revalidateImportRowAction({
      entityType,
      rowIndex,
      rowNumber,
      rawCells,
      columnMap: activeMap,
      peerRows,
      unitConversions: workbookUnitConversions,
      openingAllocations: workbookOpeningAllocations,
    });
    if (!res.ok) {
      setReviewError(res.error);
      return;
    }
    const updatedItem = res.data.row;
    const updatedReconciliation = res.data.reconciliation;
    if (updatedReconciliation) {
      setReconciliationsByRow((prev) => ({
        ...prev,
        [rowNumber]: updatedReconciliation,
      }));
    }
    setReviewResult((prev) => {
      if (!prev) return prev;
      const updatedRows = prev.rows.map((r) =>
        r.rowNumber === rowNumber ? updatedItem : r,
      );
      return {
        ...prev,
        rows: updatedRows,
        counts: recomputeReviewCounts(updatedRows),
      };
    });
    setRowResolutions((prev) => ({
      ...prev,
      [rowNumber]: {
        action: updatedItem.defaultResolution,
        matchedId: updatedItem.matches[0]?.id ?? null,
      },
    }));
  }

  function ensureProfitCentreColumn(): {
    colIdx: number;
    nextMap: Record<string, number>;
  } {
    const existingIdx = columnMap["profitCentreName"];
    if (existingIdx !== undefined && existingIdx >= 0) {
      return { colIdx: existingIdx, nextMap: columnMap };
    }
    const maxRowLen = editedRows.reduce((m, r) => Math.max(m, r.length), 0);
    const maxMapped = Object.values(columnMap).reduce(
      (m, c) => (c >= 0 ? Math.max(m, c + 1) : m),
      0,
    );
    const colIdx = Math.max(preview?.headers.length ?? 0, maxRowLen, maxMapped);
    const nextMap = { ...columnMap, profitCentreName: colIdx };
    setColumnMap(nextMap);
    setPreview((prev) => {
      if (!prev) return prev;
      const nextHeaders = [...prev.headers];
      while (nextHeaders.length < colIdx) {
        nextHeaders.push(`Column ${nextHeaders.length + 1}`);
      }
      nextHeaders[colIdx] = "Profit Centre";
      return { ...prev, headers: nextHeaders };
    });
    return { colIdx, nextMap };
  }

  async function handleProfitCentreChange(
    rowIndex: number,
    profitCentreName: string,
  ) {
    const { colIdx, nextMap } = ensureProfitCentreColumn();
    await handleCellCommit(rowIndex, colIdx, profitCentreName, nextMap);
  }

  async function handleBulkAssignProfitCentre(
    profitCentreName: string,
    target: "unassigned" | "all",
  ) {
    const { colIdx, nextMap } = ensureProfitCentreColumn();
    const nextRows = editedRows.map((row, idx) => {
      const cloned = [...row];
      while (cloned.length <= colIdx) cloned.push("");
      const existingVal =
        (cloned[colIdx] ?? "").trim() ||
        (reviewResult?.rows[idx]?.values["profitCentreName"] ?? "").trim();
      if (target === "all" || !existingVal) {
        cloned[colIdx] = profitCentreName;
      }
      return cloned;
    });
    setEditedRows(nextRows);
    await runServerValidation(nextRows, nextMap);
  }

  async function handleSaveOpeningAllocations(
    rowNumber: number,
    nextItemAllocations: WorkbookOpeningAllocationRow[],
    summaryOverride?: { qty: string; rate: string },
  ) {
    const revItem = reviewResult?.rows.find((r) => r.rowNumber === rowNumber);
    if (!revItem) return;
    const itemNameKey = (revItem.values["name"] ?? "").trim().toLowerCase();
    const itemSkuKey = (revItem.values["sku"] ?? "").trim().toLowerCase();

    const filteredOthers = workbookOpeningAllocations.filter((a) => {
      const k = a.itemKey.trim().toLowerCase();
      return k !== itemNameKey && (!itemSkuKey || k !== itemSkuKey);
    });
    const nextAllocs = [...filteredOthers, ...nextItemAllocations];
    setWorkbookOpeningAllocations(nextAllocs);

    let nextRows = editedRows;
    if (summaryOverride) {
      const qtyCol = columnMap["openingQty"];
      const rateCol = columnMap["openingRate"];
      nextRows = editedRows.map((row, idx) => {
        if (idx !== revItem.rowIndex) return row;
        const cloned = [...row];
        if (qtyCol !== undefined && qtyCol >= 0) {
          while (cloned.length <= qtyCol) cloned.push("");
          cloned[qtyCol] = summaryOverride.qty;
        }
        if (rateCol !== undefined && rateCol >= 0) {
          while (cloned.length <= rateCol) cloned.push("");
          cloned[rateCol] = summaryOverride.rate;
        }
        return cloned;
      });
      setEditedRows(nextRows);
    }

    const peerRows = (reviewResult?.rows ?? [])
      .filter((r) => r.rowNumber !== rowNumber)
      .map((r) => ({ rowNumber: r.rowNumber, values: r.values }));
    const rawCells = nextRows[revItem.rowIndex] ?? revItem.rawCells;
    const res = await revalidateImportRowAction({
      entityType,
      rowIndex: revItem.rowIndex,
      rowNumber,
      rawCells,
      columnMap,
      peerRows,
      unitConversions: workbookUnitConversions,
      openingAllocations: nextAllocs,
    });
    if (!res.ok) {
      setReviewError(res.error);
      return;
    }
    const updatedItem = res.data.row;
    const updatedReconciliation = res.data.reconciliation;
    if (updatedReconciliation) {
      setReconciliationsByRow((prev) => ({
        ...prev,
        [rowNumber]: updatedReconciliation,
      }));
    }
    setReviewResult((prev) => {
      if (!prev) return prev;
      const updatedRows = prev.rows.map((r) =>
        r.rowNumber === rowNumber ? updatedItem : r,
      );
      return {
        ...prev,
        rows: updatedRows,
        counts: recomputeReviewCounts(updatedRows),
      };
    });
    setRowResolutions((prev) => ({
      ...prev,
      [rowNumber]: {
        action: updatedItem.defaultResolution,
        matchedId: updatedItem.matches[0]?.id ?? null,
      },
    }));
  }

  async function handleDownloadReviewIssuesXlsx() {
    if (!preview || !reviewResult) return;
    const issueRows = reviewResult.rows.filter((r) => r.bucket !== "ready");
    if (issueRows.length === 0) return;

    setDownloading("error-report");
    try {
      const res = await downloadImportIssuesXlsxAction({
        entityType,
        headers: preview.headers,
        rows: issueRows.map((r) => ({
          rowNumber: r.rowNumber,
          values: r.rawCells,
          bucket: r.bucket,
          reasons: r.reasons,
          matchedExisting: r.matches[0]?.label ?? null,
        })),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      downloadBase64File(
        res.data.filename,
        res.data.base64,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
    } finally {
      setDownloading(null);
    }
  }

  async function handleDownloadErrorReport(
    overrideRows?: Array<{
      rowNumber: number;
      values: string[];
      errors: string[];
    }>,
  ) {
    if (!preview) return;
    const errorPayload =
      overrideRows ??
      (validation?.invalidRows ?? []).map((inv) => ({
        rowNumber: inv.rowNumber,
        values: editedRows[inv.rowNumber - 2] ?? [],
        errors: inv.errors,
      }));
    if (errorPayload.length === 0) return;

    setDownloading("error-report");
    try {
      const res = await downloadImportErrorReportAction({
        entityType,
        headers: preview.headers,
        invalidRows: errorPayload,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      downloadBase64File(
        res.data.filename,
        res.data.base64,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
    } finally {
      setDownloading(null);
    }
  }

  async function handleStartChunkedImport() {
    if (!preview || !canWrite) return;
    setStep(5);
    setError(null);
    const totalRowsToProcess = editedRows.length;
    setProgressTotal(totalRowsToProcess);
    setProgressCount(0);

    const chunkSize = 100;
    const batchKey =
      reviewJobId ||
      `${entityType}:${file?.name ?? googleSheetUrl}:${Date.now()}`;
    let activeJobId: string | undefined;
    let totalCreated = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    const allWarnings: string[] = [];
    const allErrorRows: Array<{
      rowNumber: number;
      values: string[];
      errors: string[];
    }> = [];

    try {
      const knownKeys: string[] = [];
      for (const r of reviewResult?.rows ?? []) {
        const nm = (r.values["name"] ?? "").trim();
        const sk = (r.values["sku"] ?? "").trim();
        if (nm) knownKeys.push(nm);
        if (sk) knownKeys.push(sk);
      }

      for (let start = 0; start < editedRows.length; start += chunkSize) {
        const end = Math.min(editedRows.length, start + chunkSize);
        const chunkRows = editedRows.slice(start, end);
        const isFinalChunk = end >= editedRows.length;

        const chunkResolutions: Record<number, ImportRowResolutionChoice> = {};
        if (reviewResult) {
          for (let i = start; i < end; i += 1) {
            const rowNum = i + 2;
            const revItem = reviewResult.rows[i];
            if (revItem) {
              chunkResolutions[rowNum] = rowResolutions[rowNum] ?? {
                action: revItem.defaultResolution,
                matchedId: revItem.matches[0]?.id ?? null,
              };
            }
          }
        }

        const res = await commitUniversalImportAction({
          entityType,
          filename: file?.name ?? "sheet-import.csv",
          googleSheetUrl:
            sourceMode === "gsheet" ? googleSheetUrl.trim() : undefined,
          selectedSheet: selectedSheet || undefined,
          headers: preview.headers,
          rows: chunkRows,
          columnMap,
          duplicateMode,
          rowResolutions: reviewResult ? chunkResolutions : undefined,
          importJobId: reviewJobId || undefined,
          savePresetName:
            start === 0 && savePresetName.trim()
              ? savePresetName.trim()
              : undefined,
          batchKey: start === 0 ? batchKey : undefined,
          existingJobId: activeJobId,
          finalizeJob: isFinalChunk,
          unitConversions: workbookUnitConversions,
          openingAllocations: workbookOpeningAllocations,
          knownItemKeys: start === 0 ? knownKeys : undefined,
        });

        if (!res.ok) {
          setError(res.error);
          setStep(4);
          return;
        }

        activeJobId = res.data.jobId;
        totalCreated += res.data.created;
        totalUpdated += res.data.updated;
        totalSkipped += res.data.skipped;
        allWarnings.push(...res.data.warnings);
        allErrorRows.push(...res.data.errorRows);
        setProgressCount(end);
      }

      setImportResult({
        jobId: activeJobId ?? "",
        created: totalCreated,
        updated: totalUpdated,
        skipped: totalSkipped,
        warnings: allWarnings,
        errorRows: allErrorRows,
      });
      setStep(6);
      toastManager.add({
        type: "success",
        title: "Import batch committed",
        description: `${totalCreated} created, ${totalUpdated} updated, ${totalSkipped} skipped.`,
      });
      onComplete?.();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chunked import failed.");
      setStep(4);
    }
  }

  async function handleUndoImportBatch() {
    if (!importResult?.jobId || importResult.rolledBack) return;
    setUndoBusy(true);
    setError(null);
    try {
      const res = await rollbackImportJobAction(importResult.jobId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setImportResult((prev) => (prev ? { ...prev, rolledBack: true } : prev));
      toastManager.add({
        type: "success",
        title: "Import batch undone",
        description: `Removed ${res.data.removedAccounts} ledgers, ${res.data.removedItems} items, reversed ${res.data.reversedVouchers} vouchers.`,
      });
      router.refresh();
    } finally {
      setUndoBusy(false);
    }
  }

  function handleResetWizard() {
    setStep(1);
    setFile(null);
    setFileBase64("");
    setPreview(null);
    setEditedRows([]);
    setValidation(null);
    setReviewResult(null);
    setRowResolutions({});
    setReviewJobId("");
    setImportResult(null);
    setError(null);
    setReviewError(null);
  }

  const commitCount = React.useMemo(() => {
    if (!reviewResult) return validation?.validRows.length ?? 0;
    let count = 0;
    for (const r of reviewResult.rows) {
      const action = rowResolutions[r.rowNumber]?.action ?? r.defaultResolution;
      if (action !== "skip") count += 1;
    }
    return count;
  }, [reviewResult, rowResolutions, validation?.validRows.length]);

  return (
    <div className="flex flex-col gap-6">
      {/* 5-Step (contextual) or 6-Step (hub) Progress Header */}
      <nav
        aria-label="Import progress"
        className={
          embedded
            ? "overflow-x-auto border-b border-border-subdued pb-3"
            : "rounded-2xl bg-card p-3.5 shadow-container overflow-x-auto"
        }
      >
        <ol className="flex items-center gap-2 min-w-max">
          {stepLabels.map((item, idx) => {
            const isCurrent = step === item.step;
            const isDone = activeStepOrdinal > idx;
            return (
              <li key={item.step} className="flex items-center gap-2">
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      isDone
                        ? "success-light"
                        : isCurrent
                          ? "primary-light"
                          : "outline"
                    }
                  >
                    {isDone ? (
                      <CheckIcon className="size-3.5" aria-hidden="true" />
                    ) : (
                      item.num
                    )}
                  </Badge>
                  <span
                    className={
                      isCurrent
                        ? "text-xs font-semibold text-foreground"
                        : isDone
                          ? "text-xs font-medium text-foreground"
                          : "text-xs text-muted-foreground"
                    }
                  >
                    {item.title}
                  </span>
                </div>
                {idx < stepLabels.length - 1 && (
                  <ArrowRightIcon
                    className="size-3.5 text-muted-foreground shrink-0"
                    aria-hidden="true"
                  />
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      {error && (
        <Alert variant="error">
          <AlertTitle>Import check failed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Step 1 (Locked Mode): Direct Template + Upload & Sheet Selection */}
      {step === 1 && isEntityLocked && (
        <div className="flex flex-col gap-5">
          <div className="rounded-xl bg-surface-subdued p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <h3 className="text-sm font-semibold text-foreground">
                  Bulk import {activeEntityMeta.label} via spreadsheet
                </h3>
                <p className="text-xs text-muted-foreground">
                  Choose Basic ({activeCatalogSpec.basicColumns.length} fields)
                  or Advanced ({activeCatalogSpec.advancedColumns.length}{" "}
                  fields) workbook with Field Guide, Reference Lists, and
                  dropdowns.
                </p>
              </div>
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Template depth"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={templateDepth === "basic" ? "primary" : "secondary"}
                  onClick={() => setTemplateDepth("basic")}
                >
                  Basic ({activeCatalogSpec.basicColumns.length} cols)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={
                    templateDepth === "advanced" ? "primary" : "secondary"
                  }
                  onClick={() => setTemplateDepth("advanced")}
                >
                  Advanced ({activeCatalogSpec.advancedColumns.length} cols)
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-subdued">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={downloading === "blank"}
                  onClick={() => void handleDownloadTemplate("blank")}
                >
                  <SpreadsheetIcon className="size-4" aria-hidden="true" />
                  <span>Blank template (.xlsx)</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={downloading === "prefilled"}
                  onClick={() => void handleDownloadTemplate("prefilled")}
                >
                  <DownloadIcon className="size-4" aria-hidden="true" />
                  <span>Prefilled (.xlsx)</span>
                </Button>
                {canDownloadCsv && (
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    loading={downloading === "csv"}
                    onClick={() => void handleDownloadTemplate("csv")}
                  >
                    <span>CSV sample</span>
                  </Button>
                )}
              </div>
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => setIncludeSampleRows((v) => !v)}
              >
                {includeSampleRows ? "Samples: Included" : "Samples: Blank"}
              </Button>
            </div>
          </div>

          <Tabs
            value={sourceMode}
            onValueChange={(v) => {
              if (v === "file" || v === "gsheet") {
                setSourceMode(v);
                setError(null);
              }
            }}
          >
            <TabsList>
              <TabsTrigger value="file">Upload Excel / CSV / XML</TabsTrigger>
              <TabsTrigger value="gsheet">Google Sheets URL</TabsTrigger>
            </TabsList>

            <TabsContent value="file" className="pt-3 flex flex-col gap-3">
              <FileUpload
                accept=".xlsx,.xls,.csv,.tsv,.xml,.txt"
                disabled={busy}
                className="[&>div[role=button]]:rounded-xl [&>div[role=button]]:border [&>div[role=button]]:border-dashed [&>div[role=button]]:border-border-strong [&>div[role=button]]:bg-surface-subdued/60"
                label="Drop your Excel (.xlsx / .xls), CSV, TSV, or XML export"
                helperText="Supports UTF-8/UTF-16 files and Smart Workbooks. Raw binary backups (.900, .tsf, .sav, .bds) are blocked."
                onFilesChange={(files) => {
                  const chosen = files[0] ?? null;
                  setFile(chosen);
                  setFileBase64("");
                  setSelectedSheet("");
                  if (chosen) {
                    void runPreview({ nextFile: chosen, nextBase64: "" });
                  }
                }}
              />
            </TabsContent>

            <TabsContent value="gsheet" className="pt-3 flex flex-col gap-2">
              <Label htmlFor="wizard-gsheet-url" className="text-xs">
                Google Sheet link (viewer access enabled)
              </Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  id="wizard-gsheet-url"
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  value={googleSheetUrl}
                  onChange={(e) => setGoogleSheetUrl(e.target.value)}
                  className="flex-1"
                />
                <Button
                  type="button"
                  variant="secondary"
                  loading={busy}
                  disabled={!googleSheetUrl.trim()}
                  onClick={() => void runPreview({ nextUrl: googleSheetUrl })}
                >
                  Load Sheet
                </Button>
              </div>
            </TabsContent>
          </Tabs>

          {preview && (
            <div className="rounded-xl bg-surface-subdued p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="success-light">
                  {preview.format.toUpperCase()}
                </Badge>
                <span className="font-medium text-foreground">
                  {preview.totalRows} row{preview.totalRows === 1 ? "" : "s"}{" "}
                  detected
                </span>
                <span className="text-muted-foreground">
                  · {preview.headers.length} columns
                </span>
              </div>

              {preview.sheets.length > 1 && (
                <div className="flex items-center gap-2">
                  <Label htmlFor="wizard-sheet-select" className="text-xs">
                    Worksheet
                  </Label>
                  <Select
                    value={selectedSheet}
                    items={preview.sheets.map((s) => ({ value: s, label: s }))}
                    onValueChange={(val) => {
                      if (typeof val === "string") {
                        setSelectedSheet(val);
                        void runPreview({ nextSheet: val });
                      }
                    }}
                  >
                    <SelectTrigger id="wizard-sheet-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {preview.sheets.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            {embedded && onClose ? (
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">
                Company: {companyName}
              </span>
            )}
            <Button
              type="button"
              variant="primary"
              disabled={!preview || busy}
              loading={busy}
              onClick={() => setStep(3)}
              data-testid="import-next-step3"
            >
              <span>Map columns</span>
              <ArrowRightIcon aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {/* Step 1 (Hub Mode): Choose Source, Entity & Download Smart Excel Workbook */}
      {step === 1 && !isEntityLocked && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: "All masters (17)" },
                  {
                    id: "inventory_foundation",
                    label: "1. Inventory Hierarchy",
                  },
                  {
                    id: "accounting_foundation",
                    label: "2. Accounts & Parties",
                  },
                  { id: "catalog_pricing", label: "3. Goods, Services & GST" },
                  { id: "balances_vouchers", label: "4. Balances & Vouchers" },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  type="button"
                  size="sm"
                  variant={catalogFilter === tab.id ? "primary" : "secondary"}
                  onClick={() => setCatalogFilter(tab.id)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>
            <span className="text-xs text-muted-foreground">
              Numbered by recommended import order
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ENTITY_OPTIONS.filter(
              (o) => catalogFilter === "all" || o.category === catalogFilter,
            ).map((opt) => {
              const selected = entityType === opt.id;
              return (
                <div
                  key={opt.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedEntityType(opt.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedEntityType(opt.id);
                    }
                  }}
                  className={`rounded-xl p-3.5 text-left transition-colors cursor-pointer flex flex-col gap-1.5 ${
                    selected
                      ? "bg-card shadow-container ring-1 ring-primary"
                      : "bg-surface-subdued/70 hover:bg-card hover:shadow-container"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Badge
                        variant="outline"
                        className="tabular-nums shrink-0"
                      >
                        #{opt.dependencyOrder}
                      </Badge>
                      <span className="text-sm font-semibold text-foreground truncate">
                        {opt.label}
                      </span>
                    </div>
                    {selected && (
                      <Badge variant="primary-light">Selected</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {opt.description}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl bg-surface-subdued p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <h3 className="text-sm font-semibold text-foreground">
                  Smart Excel Workbook &amp; Template Kit (
                  {activeEntityMeta.label})
                </h3>
                <p className="text-xs text-muted-foreground">
                  4-tab Excel workbook with Field Guide, Reference Lists (UQC,
                  State Codes &amp; workspace dropdowns), and auto-validation
                  formulas.
                </p>
              </div>
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Template depth"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={templateDepth === "basic" ? "primary" : "secondary"}
                  onClick={() => setTemplateDepth("basic")}
                >
                  Basic Mode ({activeCatalogSpec.basicColumns.length} cols)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={
                    templateDepth === "advanced" ? "primary" : "secondary"
                  }
                  onClick={() => setTemplateDepth("advanced")}
                >
                  Advanced Mode ({activeCatalogSpec.advancedColumns.length}{" "}
                  cols)
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={downloading === "blank"}
                  onClick={() => void handleDownloadTemplate("blank")}
                >
                  <SpreadsheetIcon className="size-4" aria-hidden="true" />
                  <span>Download Blank Template (.xlsx)</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={downloading === "prefilled"}
                  onClick={() => void handleDownloadTemplate("prefilled")}
                >
                  <DownloadIcon className="size-4" aria-hidden="true" />
                  <span>Download Prefilled Company Data (.xlsx)</span>
                </Button>
                {canDownloadCsv && (
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    loading={downloading === "csv"}
                    onClick={() => void handleDownloadTemplate("csv")}
                  >
                    <span>CSV sample</span>
                  </Button>
                )}
              </div>
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => setIncludeSampleRows((v) => !v)}
              >
                {includeSampleRows
                  ? "Samples: Included"
                  : "Samples: Blank only"}
              </Button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            {embedded && onClose ? (
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">
                Company: {companyName}
              </span>
            )}
            <Button
              type="button"
              variant="primary"
              onClick={() => setStep(2)}
              data-testid="import-next-step2"
            >
              <span>Continue to upload</span>
              <ArrowRightIcon aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {/* Step 2: Upload & Sheet Selection */}
      {step === 2 && (
        <div className="flex flex-col gap-5">
          <Tabs
            value={sourceMode}
            onValueChange={(v) => {
              if (v === "file" || v === "gsheet") {
                setSourceMode(v);
                setError(null);
              }
            }}
          >
            <TabsList>
              <TabsTrigger value="file">Upload Excel / CSV / XML</TabsTrigger>
              <TabsTrigger value="gsheet">Google Sheets URL</TabsTrigger>
            </TabsList>

            <TabsContent value="file" className="pt-3 flex flex-col gap-3">
              <FileUpload
                accept=".xlsx,.xls,.csv,.tsv,.xml,.txt"
                disabled={busy}
                className="[&>div[role=button]]:rounded-xl [&>div[role=button]]:border [&>div[role=button]]:border-dashed [&>div[role=button]]:border-border-strong [&>div[role=button]]:bg-surface-subdued/60"
                label="Drop your Excel (.xlsx / .xls), CSV, TSV, or XML export"
                helperText="Supports UTF-8/UTF-16 files and Smart Workbooks. Raw binary backups (.900, .tsf, .sav, .bds) are blocked."
                onFilesChange={(files) => {
                  const chosen = files[0] ?? null;
                  setFile(chosen);
                  setFileBase64("");
                  setSelectedSheet("");
                  if (chosen) {
                    void runPreview({ nextFile: chosen, nextBase64: "" });
                  }
                }}
              />
            </TabsContent>

            <TabsContent value="gsheet" className="pt-3 flex flex-col gap-2">
              <Label htmlFor="wizard-gsheet-url" className="text-xs">
                Google Sheet link (viewer access enabled)
              </Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  id="wizard-gsheet-url"
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  value={googleSheetUrl}
                  onChange={(e) => setGoogleSheetUrl(e.target.value)}
                  className="flex-1"
                />
                <Button
                  type="button"
                  variant="secondary"
                  loading={busy}
                  disabled={!googleSheetUrl.trim()}
                  onClick={() => void runPreview({ nextUrl: googleSheetUrl })}
                >
                  Load Sheet
                </Button>
              </div>
            </TabsContent>
          </Tabs>

          {preview && (
            <div className="rounded-xl bg-surface-subdued p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="success-light">
                  {preview.format.toUpperCase()}
                </Badge>
                <span className="font-medium text-foreground">
                  {preview.totalRows} row{preview.totalRows === 1 ? "" : "s"}{" "}
                  detected
                </span>
                <span className="text-muted-foreground">
                  · {preview.headers.length} columns
                </span>
              </div>

              {preview.sheets.length > 1 && (
                <div className="flex items-center gap-2">
                  <Label htmlFor="wizard-sheet-select" className="text-xs">
                    Worksheet
                  </Label>
                  <Select
                    value={selectedSheet}
                    items={preview.sheets.map((s) => ({ value: s, label: s }))}
                    onValueChange={(val) => {
                      if (typeof val === "string") {
                        setSelectedSheet(val);
                        void runPreview({ nextSheet: val });
                      }
                    }}
                  >
                    <SelectTrigger id="wizard-sheet-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {preview.sheets.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStep(1)}
            >
              <ArrowLeftIcon aria-hidden="true" />
              <span>Back</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={!preview || busy}
              loading={busy}
              onClick={() => setStep(3)}
            >
              <span>Map columns</span>
              <ArrowRightIcon aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {/* Step 3: Map Columns & Confidence */}
      {step === 3 && preview && (
        <div className="flex flex-col gap-5">
          {preview.presets.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor="wizard-preset-select" className="text-xs">
                Saved mapping preset
              </Label>
              <Select
                value={selectedPresetId}
                items={preview.presets.map((p) => ({
                  value: p.id,
                  label: p.presetName,
                }))}
                onValueChange={(val) => {
                  if (typeof val === "string") {
                    setSelectedPresetId(val);
                    void runPreview({ nextPresetId: val });
                  }
                }}
              >
                <SelectTrigger id="wizard-preset-select">
                  <SelectValue placeholder="Choose saved preset" />
                </SelectTrigger>
                <SelectContent>
                  {preview.presets.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.presetName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                  #
                </TableHead>
                <TableHead>Coridawn Field</TableHead>
                <TableHead>Source Column</TableHead>
                <TableHead>Confidence &amp; Sample</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview.mapping.targetFields.map((field, fieldIdx) => {
                const mappedIdx = columnMap[field.key];
                const suggestion = preview.mapping.suggestions.find(
                  (s) => s.sourceColumnIndex === mappedIdx,
                );
                const sampleVal =
                  mappedIdx !== undefined && mappedIdx >= 0
                    ? (preview.sampleRows[0]?.[mappedIdx] ?? "")
                    : "";

                const options = [
                  { value: "__none__", label: "— Do not import —" },
                  ...preview.headers.map((h, idx) => ({
                    value: String(idx),
                    label: h || `Column ${idx + 1}`,
                  })),
                ];

                return (
                  <TableRow key={field.key}>
                    <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                      {fieldIdx + 1}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-sm text-foreground">
                          {field.label}
                        </span>
                        {field.required && (
                          <Badge variant="destructive-light">Required</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Select
                        value={
                          mappedIdx !== undefined && mappedIdx >= 0
                            ? String(mappedIdx)
                            : "__none__"
                        }
                        items={options}
                        onValueChange={(val) => {
                          setColumnMap((prev) => {
                            const next = { ...prev };
                            if (val === "__none__" || val === null) {
                              delete next[field.key];
                            } else {
                              next[field.key] = Number(val);
                            }
                            return next;
                          });
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {options.map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={
                            suggestion
                              ? tierBadgeVariant(suggestion.tier)
                              : "outline"
                          }
                        >
                          {suggestion ? suggestion.tier : "manual"}
                        </Badge>
                        {sampleVal && (
                          <span className="text-xs text-muted-foreground">
                            e.g. {sampleVal}
                          </span>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <div className="flex flex-col gap-1.5 max-w-sm">
            <Label htmlFor="wizard-preset-name" className="text-xs">
              Save this mapping for future imports (optional)
            </Label>
            <Input
              id="wizard-preset-name"
              placeholder="e.g. Monthly CA Workbook"
              value={savePresetName}
              onChange={(e) => setSavePresetName(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStep(isEntityLocked ? 1 : 2)}
            >
              <ArrowLeftIcon aria-hidden="true" />
              <span>Back</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={busy}
              onClick={() => void handleGoToReviewStep()}
            >
              <span>Validate &amp; review rows</span>
              <ArrowRightIcon aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {/* Step 4: Interactive Virtualized Inline-Editable Review & Fix Grid */}
      {step === 4 && preview && reviewResult && (
        <div className="flex flex-col gap-4">
          <ImportReviewGrid
            rows={reviewResult.rows}
            counts={reviewResult.counts}
            targetFields={preview.mapping.targetFields}
            columnMap={columnMap}
            resolutions={rowResolutions}
            canOverrideDuplicates={canOverrideDuplicates}
            loading={reviewLoading}
            error={reviewError}
            downloadingIssues={downloading === "error-report"}
            isItemEntity={
              entityType === "items" ||
              entityType === "goods" ||
              entityType === "services"
            }
            isCostCentreEntity={entityType === "cost_centres"}
            availableProfitCentres={preview.availableProfitCentres}
            reconciliationsByRow={reconciliationsByRow}
            orphanAllocations={orphanOpeningAllocations}
            onOpenOpeningEditor={(rowNum) => setEditingOpeningRowNumber(rowNum)}
            onRetryReview={() =>
              void runServerValidation(editedRows, columnMap)
            }
            onCellCommit={(rowIdx, colIdx, val) =>
              void handleCellCommit(rowIdx, colIdx, val)
            }
            onProfitCentreChange={(rowIdx, pcName) =>
              void handleProfitCentreChange(rowIdx, pcName)
            }
            onBulkAssignProfitCentre={(pcName, target) =>
              void handleBulkAssignProfitCentre(pcName, target)
            }
            onResolutionChange={(rowNumber, choice) =>
              setRowResolutions((prev) => ({
                ...prev,
                [rowNumber]: choice,
              }))
            }
            onBulkSkipExact={() =>
              setRowResolutions((prev) => {
                const next = { ...prev };
                for (const r of reviewResult.rows) {
                  if (r.bucket === "exact_duplicate_existing") {
                    next[r.rowNumber] = { action: "skip" };
                  }
                }
                return next;
              })
            }
            onBulkUpdateExact={() =>
              setRowResolutions((prev) => {
                const next = { ...prev };
                for (const r of reviewResult.rows) {
                  if (
                    r.bucket === "exact_duplicate_existing" &&
                    r.matches[0]?.id
                  ) {
                    next[r.rowNumber] = {
                      action: "update_existing",
                      matchedId: r.matches[0].id,
                    };
                  }
                }
                return next;
              })
            }
            onBulkAcceptSimilar={() =>
              setRowResolutions((prev) => {
                const next = { ...prev };
                for (const r of reviewResult.rows) {
                  if (
                    r.overridable &&
                    (r.tier === "LIKELY_DUPLICATE" ||
                      r.tier === "ADVISORY_WARNING" ||
                      r.bucket === "similar_existing")
                  ) {
                    next[r.rowNumber] = {
                      action: "create_anyway",
                      matchedId: r.matches[0]?.id ?? null,
                      acknowledgedMatchIds: r.matches.map((m) => m.id),
                    };
                  }
                }
                return next;
              })
            }
            onDownloadIssues={() => void handleDownloadReviewIssuesXlsx()}
          />

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStep(3)}
            >
              <ArrowLeftIcon aria-hidden="true" />
              <span>Back to mapping</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={!canWrite || commitCount === 0 || busy}
              onClick={() => void handleStartChunkedImport()}
            >
              <UploadIcon aria-hidden="true" />
              <span>Import {commitCount} Valid Rows</span>
            </Button>
          </div>
        </div>
      )}

      {/* Step 5: Chunked Import Progress */}
      {step === 5 && (
        <div className="rounded-2xl bg-card p-8 shadow-container flex flex-col gap-4 text-center">
          <h3 className="text-base font-semibold text-foreground">
            Committing {activeEntityMeta.label} to {companyName}…
          </h3>
          <Progress
            value={
              progressTotal > 0
                ? Math.round((progressCount / progressTotal) * 100)
                : 0
            }
          >
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
          <p className="text-xs text-muted-foreground tabular-nums">
            Processed {progressCount} of {progressTotal} rows in idempotent
            chunks
          </p>
        </div>
      )}

      {/* Step 6: Summary & One-Click Undo */}
      {step === 6 && importResult && (
        <div className="rounded-2xl bg-card p-6 shadow-container flex flex-col gap-5">
          <div className="flex items-start gap-3">
            <CheckCircle2Icon
              className="size-4.5 text-success shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-foreground">
                  {importResult.rolledBack
                    ? "Import batch rolled back"
                    : "Import complete"}
                </h3>
                <Badge
                  variant={
                    importResult.rolledBack ? "warning-light" : "success-light"
                  }
                >
                  {importResult.rolledBack ? "Undone" : "Committed"}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground tabular-nums">
                Batch ID: {importResult.jobId || "Recorded"} · Created{" "}
                {importResult.created} · Updated {importResult.updated} ·
                Skipped {importResult.skipped}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="primary"
              render={<Link href={hrefFor(activeEntityMeta.targetPath)} />}
            >
              <span>View {activeEntityMeta.label}</span>
              <ArrowRightIcon aria-hidden="true" />
            </Button>

            {importResult.jobId && !importResult.rolledBack && (
              <Button
                type="button"
                variant="secondary"
                tone="critical"
                loading={undoBusy}
                onClick={() => void handleUndoImportBatch()}
              >
                <UndoIcon aria-hidden="true" />
                <span>Undo import batch</span>
              </Button>
            )}

            {importResult.errorRows.length > 0 && (
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  void handleDownloadErrorReport(importResult.errorRows)
                }
              >
                <DownloadIcon aria-hidden="true" />
                <span>
                  Download {importResult.errorRows.length} skipped row(s)
                  (.xlsx)
                </span>
              </Button>
            )}

            <Button
              type="button"
              variant="tertiary"
              onClick={handleResetWizard}
            >
              Import another file
            </Button>
          </div>
        </div>
      )}

      {editingOpeningRowNumber !== null &&
        (() => {
          const revRow = reviewResult?.rows.find(
            (r) => r.rowNumber === editingOpeningRowNumber,
          );
          if (!revRow) return null;
          const rowName = (revRow.values["name"] ?? "").trim();
          const rowSku = (revRow.values["sku"] ?? "").trim();
          const isServ =
            entityType === "services" ||
            revRow.values["itemType"] === "service";
          const baseSym = (
            revRow.values["unit"] || (isServ ? "HRS" : "NOS")
          ).trim();
          const nameKey = rowName.toLowerCase();
          const skuKey = rowSku.toLowerCase();
          const itemAllocs = workbookOpeningAllocations.filter((a) => {
            const k = a.itemKey.trim().toLowerCase();
            return (nameKey && k === nameKey) || (skuKey && k === skuKey);
          });
          const itemUnitOptions: Array<{ symbol: string; factor: string }> = [];
          const seenUnitSyms = new Set<string>([baseSym.toUpperCase()]);
          for (const [uKey, fKey] of [
            ["altUnit1", "altFactor1"],
            ["altUnit2", "altFactor2"],
          ] as const) {
            const sym = (revRow.values[uKey] ?? "").trim().toUpperCase();
            const fac = (revRow.values[fKey] ?? "").trim();
            if (sym && fac && !seenUnitSyms.has(sym)) {
              seenUnitSyms.add(sym);
              itemUnitOptions.push({ symbol: sym, factor: fac });
            }
          }
          for (const uc of workbookUnitConversions) {
            const k = uc.itemKey.trim().toLowerCase();
            if ((nameKey && k === nameKey) || (skuKey && k === skuKey)) {
              const sym = uc.altUnitSymbol.trim().toUpperCase();
              if (sym && uc.factor && !seenUnitSyms.has(sym)) {
                seenUnitSyms.add(sym);
                itemUnitOptions.push({ symbol: sym, factor: uc.factor });
              }
            }
          }
          const godownSet = new Set<string>(
            preview?.availableGodownNames ?? [],
          );
          if (revRow.values["godown"]?.trim()) {
            godownSet.add(revRow.values["godown"].trim());
          }
          for (const a of workbookOpeningAllocations) {
            if (a.godownName.trim()) godownSet.add(a.godownName.trim());
          }
          if (godownSet.size === 0) godownSet.add("Main Location");

          return (
            <OpeningAllocationDialog
              open
              onOpenChange={(isOpen) => {
                if (!isOpen) setEditingOpeningRowNumber(null);
              }}
              itemName={rowName || `Row ${editingOpeningRowNumber}`}
              itemSku={rowSku || null}
              isService={isServ}
              baseUnitSymbol={baseSym}
              summaryQty={revRow.values["openingQty"] ?? "0"}
              summaryRate={revRow.values["openingRate"] ?? "0.00"}
              summaryGodown={revRow.values["godown"] ?? null}
              summaryBatch={revRow.values["openingBatch"] ?? null}
              summaryMfgDate={revRow.values["openingMfgDate"] ?? null}
              summaryExpiryDate={revRow.values["openingExpiryDate"] ?? null}
              batchTracking={
                (revRow.values["batchTracking"] ?? "").toLowerCase() ===
                  "yes" ||
                (revRow.values["isBatchWise"] ?? "").toLowerCase() === "yes" ||
                (revRow.values["expiryTracking"] ?? "").toLowerCase() === "yes"
              }
              expiryTracking={
                (revRow.values["expiryTracking"] ?? "").toLowerCase() ===
                  "yes" ||
                (revRow.values["trackExpiry"] ?? "").toLowerCase() === "yes"
              }
              unitOptions={itemUnitOptions}
              godownOptions={Array.from(godownSet)}
              initialAllocations={itemAllocs}
              onApply={(nextAllocs, summaryOverride) =>
                handleSaveOpeningAllocations(
                  editingOpeningRowNumber,
                  nextAllocs,
                  summaryOverride,
                )
              }
            />
          );
        })()}
    </div>
  );
}
