"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  listOrderedMasterCatalog,
  MASTER_IMPORT_CATALOG,
  type TemplateDepth,
} from "@indisoftpro/importers/catalog";
import type {
  MappableEntityType,
  MappingConfidenceTier,
  TransformRowsResult,
} from "@indisoftpro/importers";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { FileUpload } from "@indisoftpro/ui/components/ui/file-upload";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from "@indisoftpro/ui/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@indisoftpro/ui/components/ui/tabs";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  DownloadIcon,
  RefreshCwIcon,
  SpreadsheetIcon,
  UndoIcon,
  UploadIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  commitUniversalImportAction,
  downloadImportErrorReportAction,
  downloadImportTemplateAction,
  downloadSmartXlsxTemplateAction,
  previewUniversalImportAction,
  rollbackImportJobAction,
  validateImportRowsAction,
  type UniversalImportPreviewData,
} from "@/app/(shell)/import/actions";
import { useCompanyHref } from "@/lib/company-urls";

type WizardStep = 1 | 2 | 3 | 4 | 5 | 6;
type ReviewFilter = "all" | "valid" | "errors" | "duplicates";

const HUB_STEP_LABELS: Array<{ step: WizardStep; num: number; title: string }> = [
  { step: 1, num: 1, title: "Source & template" },
  { step: 2, num: 2, title: "Upload & sheet" },
  { step: 3, num: 3, title: "Map columns" },
  { step: 4, num: 4, title: "Review & fix" },
  { step: 5, num: 5, title: "Import" },
  { step: 6, num: 6, title: "Summary" },
];

const LOCKED_STEP_LABELS: Array<{ step: WizardStep; num: number; title: string }> = [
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

function downloadBase64File(filename: string, base64: string, mimeType: string) {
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
  const [duplicateMode, setDuplicateMode] = React.useState<
    "update" | "skip" | "create"
  >("update");

  const [preview, setPreview] =
    React.useState<UniversalImportPreviewData | null>(null);
  const [editedRows, setEditedRows] = React.useState<string[][]>([]);
  const [columnMap, setColumnMap] = React.useState<Record<string, number>>({});
  const [validation, setValidation] =
    React.useState<TransformRowsResult | null>(null);
  const [reviewFilter, setReviewFilter] = React.useState<ReviewFilter>("all");
  const [reviewPage, setReviewPage] = React.useState(0);

  const [templateDepth, setTemplateDepth] =
    React.useState<TemplateDepth>("basic");
  const [includeSampleRows, setIncludeSampleRows] = React.useState(true);
  const [catalogFilter, setCatalogFilter] = React.useState<
    "all" | "inventory_foundation" | "accounting_foundation" | "catalog_pricing" | "balances_vouchers"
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
    entityType === "opening_balances";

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
          entityType as "parties" | "items" | "opening_balances",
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
      setReviewPage(0);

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

  async function runServerValidation(
    nextRows: string[][] = editedRows,
    nextMap: Record<string, number> = columnMap,
  ): Promise<TransformRowsResult | null> {
    setBusy(true);
    setError(null);
    try {
      const res = await validateImportRowsAction({
        entityType,
        rows: nextRows,
        columnMap: nextMap,
      });
      if (!res.ok) {
        setError(res.error);
        return null;
      }
      setValidation(res.data);
      return res.data;
    } finally {
      setBusy(false);
    }
  }

  async function handleGoToReviewStep() {
    const res = await runServerValidation(editedRows, columnMap);
    if (res) {
      setReviewFilter(res.invalidRows.length > 0 ? "errors" : "all");
      setReviewPage(0);
      setStep(4);
    }
  }

  function handleCellChange(rowIndex: number, colIndex: number, value: string) {
    setEditedRows((prev) => {
      const next = [...prev];
      const clonedRow = [...(next[rowIndex] ?? [])];
      while (clonedRow.length <= colIndex) clonedRow.push("");
      clonedRow[colIndex] = value;
      next[rowIndex] = clonedRow;
      return next;
    });
  }

  async function handleDownloadErrorReport(
    overrideRows?: Array<{ rowNumber: number; values: string[]; errors: string[] }>,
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
    const latestValidation =
      (await runServerValidation(editedRows, columnMap)) ?? validation;
    if (!latestValidation || latestValidation.validRows.length === 0) {
      setError("Fix at least one valid row before starting import.");
      return;
    }

    setStep(5);
    setError(null);
    const totalValid = editedRows.length;
    setProgressTotal(totalValid);
    setProgressCount(0);

    const chunkSize = 100;
    const batchKey = `${entityType}:${file?.name ?? googleSheetUrl}:${Date.now()}`;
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
      for (let start = 0; start < editedRows.length; start += chunkSize) {
        const end = Math.min(editedRows.length, start + chunkSize);
        const chunkRows = editedRows.slice(start, end);
        const isFinalChunk = end >= editedRows.length;

        const chunkValidation = FieldMappingEngineHintCheck(
          latestValidation,
          start,
          end,
        );
        if (chunkValidation.validInSlice === 0 && !isFinalChunk) {
          setProgressCount(end);
          continue;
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
          savePresetName:
            start === 0 && savePresetName.trim()
              ? savePresetName.trim()
              : undefined,
          batchKey: start === 0 ? batchKey : undefined,
          existingJobId: activeJobId,
          finalizeJob: isFinalChunk,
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
    setImportResult(null);
    setError(null);
  }

  // Derived review table sets
  const existingSet = React.useMemo(
    () => new Set(preview?.existingNames ?? []),
    [preview?.existingNames],
  );
  const nameColIdx =
    columnMap["name"] ?? columnMap["accountName"] ?? columnMap["partyName"];

  const invalidByRowNumber = React.useMemo(() => {
    const map = new Map<number, string[]>();
    for (const inv of validation?.invalidRows ?? []) {
      map.set(inv.rowNumber, inv.errors);
    }
    return map;
  }, [validation?.invalidRows]);

  const filteredRowIndices = React.useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i < editedRows.length; i += 1) {
      const rowNum = i + 2;
      const hasError = invalidByRowNumber.has(rowNum);
      const keyVal =
        nameColIdx !== undefined
          ? (editedRows[i]?.[nameColIdx] ?? "").trim().toLowerCase()
          : "";
      const isDup = Boolean(keyVal && existingSet.has(keyVal));
      if (reviewFilter === "errors" && !hasError) continue;
      if (reviewFilter === "valid" && hasError) continue;
      if (reviewFilter === "duplicates" && !isDup) continue;
      out.push(i);
    }
    return out;
  }, [editedRows, invalidByRowNumber, nameColIdx, existingSet, reviewFilter]);

  const PAGE_SIZE = 25;
  const pageCount = Math.max(1, Math.ceil(filteredRowIndices.length / PAGE_SIZE));
  const safePage = Math.min(reviewPage, pageCount - 1);
  const pageRowIndices = filteredRowIndices.slice(
    safePage * PAGE_SIZE,
    (safePage + 1) * PAGE_SIZE,
  );

  const validCount = validation?.validRows.length ?? 0;
  const invalidCount = validation?.invalidRows.length ?? 0;
  const duplicateCount = React.useMemo(() => {
    if (nameColIdx === undefined) return 0;
    let count = 0;
    for (const r of editedRows) {
      const v = (r[nameColIdx] ?? "").trim().toLowerCase();
      if (v && existingSet.has(v)) count += 1;
    }
    return count;
  }, [editedRows, nameColIdx, existingSet]);

  return (
    <div className="flex flex-col gap-6">
      {/* 5-Step (contextual) or 6-Step (hub) Progress Header */}
      <nav
        aria-label="Import progress"
        className="rounded-card bg-card p-3 shadow-container overflow-x-auto"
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
                      <CheckIcon className="size-3" aria-hidden="true" />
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
          <AlertTriangleIcon className="size-4" aria-hidden="true" />
          <AlertTitle>Import check failed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Step 1 (Locked Mode): Direct Template + Upload & Sheet Selection */}
      {step === 1 && isEntityLocked && (
        <div className="flex flex-col gap-5">
          <div className="rounded-card bg-surface-subdued p-4 flex flex-col gap-3 border border-border/60">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <h3 className="text-sm font-semibold text-foreground">
                  Bulk import {activeEntityMeta.label} via spreadsheet
                </h3>
                <p className="text-xs text-muted-foreground">
                  Choose Basic ({activeCatalogSpec.basicColumns.length} fields) or Advanced ({activeCatalogSpec.advancedColumns.length} fields) workbook with Field Guide, Reference Lists, and dropdowns.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Template depth">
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
                  variant={templateDepth === "advanced" ? "primary" : "secondary"}
                  onClick={() => setTemplateDepth("advanced")}
                >
                  Advanced ({activeCatalogSpec.advancedColumns.length} cols)
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/50">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={downloading === "blank"}
                  onClick={() => void handleDownloadTemplate("blank")}
                >
                  <SpreadsheetIcon className="size-3.5" aria-hidden="true" />
                  <span>Blank template (.xlsx)</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={downloading === "prefilled"}
                  onClick={() => void handleDownloadTemplate("prefilled")}
                >
                  <DownloadIcon className="size-3.5" aria-hidden="true" />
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
            <div className="rounded-card bg-surface-subdued p-4 flex flex-wrap items-center justify-between gap-3 border border-border/60">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="success-light">
                  {preview.format.toUpperCase()}
                </Badge>
                <span className="font-medium text-foreground">
                  {preview.totalRows} row{preview.totalRows === 1 ? "" : "s"} detected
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
              <ArrowRightIcon className="size-4" aria-hidden="true" />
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
                  { id: "inventory_foundation", label: "1. Inventory Hierarchy" },
                  { id: "accounting_foundation", label: "2. Accounts & Parties" },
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
                  className={`rounded-card p-3.5 text-left transition-colors cursor-pointer flex flex-col gap-1.5 border ${
                    selected
                      ? "bg-surface border-primary shadow-container"
                      : "bg-surface-subdued border-border/60 hover:bg-surface"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Badge variant="outline" className="tabular-nums shrink-0">
                        #{opt.dependencyOrder}
                      </Badge>
                      <span className="text-sm font-semibold text-foreground truncate">
                        {opt.label}
                      </span>
                    </div>
                    {selected && <Badge variant="primary-light">Selected</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {opt.description}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="rounded-card bg-surface-subdued p-4 flex flex-col gap-3 border border-border/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <h3 className="text-sm font-semibold text-foreground">
                  Smart Excel Workbook &amp; Template Kit ({activeEntityMeta.label})
                </h3>
                <p className="text-xs text-muted-foreground">
                  4-tab Excel workbook with Field Guide, Reference Lists (UQC, State Codes &amp; workspace dropdowns), and auto-validation formulas.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Template depth">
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
                  variant={templateDepth === "advanced" ? "primary" : "secondary"}
                  onClick={() => setTemplateDepth("advanced")}
                >
                  Advanced Mode ({activeCatalogSpec.advancedColumns.length} cols)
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
                  <SpreadsheetIcon className="size-3.5" aria-hidden="true" />
                  <span>Download Blank Template (.xlsx)</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={downloading === "prefilled"}
                  onClick={() => void handleDownloadTemplate("prefilled")}
                >
                  <DownloadIcon className="size-3.5" aria-hidden="true" />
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
                {includeSampleRows ? "Samples: Included" : "Samples: Blank only"}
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
              <ArrowRightIcon className="size-4" aria-hidden="true" />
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
            <div className="rounded-card bg-surface-subdued p-4 flex flex-wrap items-center justify-between gap-3 border border-border/60">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="success-light">
                  {preview.format.toUpperCase()}
                </Badge>
                <span className="font-medium text-foreground">
                  {preview.totalRows} row{preview.totalRows === 1 ? "" : "s"} detected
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
              <ArrowLeftIcon className="size-4" aria-hidden="true" />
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
              <ArrowRightIcon className="size-4" aria-hidden="true" />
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
                <TableHead>Indisoftpro Field</TableHead>
                <TableHead>Source Column</TableHead>
                <TableHead>Confidence &amp; Sample</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview.mapping.targetFields.map((field) => {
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
              <ArrowLeftIcon className="size-4" aria-hidden="true" />
              <span>Back</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={busy}
              onClick={() => void handleGoToReviewStep()}
            >
              <span>Validate &amp; review rows</span>
              <ArrowRightIcon className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {/* Step 4: Interactive Inline-Editable Review & Fix Grid */}
      {step === 4 && preview && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs
              value={reviewFilter}
              onValueChange={(v) => {
                if (
                  v === "all" ||
                  v === "valid" ||
                  v === "errors" ||
                  v === "duplicates"
                ) {
                  setReviewFilter(v);
                  setReviewPage(0);
                }
              }}
            >
              <TabsList>
                <TabsTrigger value="all">All ({editedRows.length})</TabsTrigger>
                <TabsTrigger value="valid">Valid ({validCount})</TabsTrigger>
                <TabsTrigger value="errors">
                  Needs fix ({invalidCount})
                </TabsTrigger>
                <TabsTrigger value="duplicates">
                  Duplicates ({duplicateCount})
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy}
                onClick={() => void runServerValidation(editedRows, columnMap)}
              >
                <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                <span>Re-validate edits</span>
              </Button>
              {invalidCount > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={downloading === "error-report"}
                  onClick={() => void handleDownloadErrorReport()}
                >
                  <DownloadIcon className="size-3.5" aria-hidden="true" />
                  <span>Error report (.xlsx)</span>
                </Button>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wizard-dup-mode" className="text-xs">
                Duplicate resolution policy
              </Label>
              <Select
                value={duplicateMode}
                items={[
                  { value: "update", label: "Update existing records" },
                  { value: "skip", label: "Skip duplicates" },
                  { value: "create", label: "Create new with row suffix" },
                ]}
                onValueChange={(v) => {
                  if (v === "update" || v === "skip" || v === "create") {
                    setDuplicateMode(v);
                  }
                }}
              >
                <SelectTrigger id="wizard-dup-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="update">Update existing records</SelectItem>
                  <SelectItem value="skip">Skip duplicates</SelectItem>
                  <SelectItem value="create">Create new with row suffix</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Row</TableHead>
                <TableHead>Status</TableHead>
                {preview.mapping.targetFields.slice(0, 6).map((f) => (
                  <TableHead key={f.key}>{f.label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageRowIndices.map((rowIdx) => {
                const rowNum = rowIdx + 2;
                const rowErrors = invalidByRowNumber.get(rowNum) ?? [];
                const keyVal =
                  nameColIdx !== undefined
                    ? (editedRows[rowIdx]?.[nameColIdx] ?? "").trim().toLowerCase()
                    : "";
                const isDup = Boolean(keyVal && existingSet.has(keyVal));

                return (
                  <TableRow key={rowNum}>
                    <TableCell className="tabular-nums text-xs text-muted-foreground">
                      {rowNum}
                    </TableCell>
                    <TableCell>
                      {rowErrors.length > 0 ? (
                        <div className="flex flex-col gap-1">
                          <Badge variant="destructive-light">Needs fix</Badge>
                          <p className="text-xs text-destructive">
                            {rowErrors[0]}
                          </p>
                        </div>
                      ) : isDup ? (
                        <Badge variant="warning-light">Duplicate</Badge>
                      ) : (
                        <Badge variant="success-light">Valid</Badge>
                      )}
                    </TableCell>
                    {preview.mapping.targetFields.slice(0, 6).map((f) => {
                      const colIdx = columnMap[f.key];
                      const cellVal =
                        colIdx !== undefined && colIdx >= 0
                          ? (editedRows[rowIdx]?.[colIdx] ?? "")
                          : "";
                      return (
                        <TableCell key={f.key}>
                          {colIdx !== undefined && colIdx >= 0 ? (
                            <Input
                              aria-label={`${f.label} row ${rowNum}`}
                              value={cellVal}
                              onChange={(e) =>
                                handleCellChange(rowIdx, colIdx, e.target.value)
                              }
                              size="sm"
                            />
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          {pageCount > 1 && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Page {safePage + 1} of {pageCount} ({filteredRowIndices.length}{" "}
                rows)
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={safePage === 0}
                  onClick={() => setReviewPage((p) => Math.max(0, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={safePage >= pageCount - 1}
                  onClick={() =>
                    setReviewPage((p) => Math.min(pageCount - 1, p + 1))
                  }
                >
                  Next
                </Button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStep(3)}
            >
              <ArrowLeftIcon className="size-4" aria-hidden="true" />
              <span>Back to mapping</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={!canWrite || validCount === 0 || busy}
              onClick={() => void handleStartChunkedImport()}
            >
              <UploadIcon className="size-4" aria-hidden="true" />
              <span>Import {validCount} Valid Rows</span>
            </Button>
          </div>
        </div>
      )}

      {/* Step 5: Chunked Import Progress */}
      {step === 5 && (
        <div className="rounded-card bg-surface p-8 shadow-container flex flex-col gap-4 text-center">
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
            Processed {progressCount} of {progressTotal} rows in idempotent chunks
          </p>
        </div>
      )}

      {/* Step 6: Summary & One-Click Undo */}
      {step === 6 && importResult && (
        <div className="rounded-card bg-surface p-6 shadow-container flex flex-col gap-5">
          <div className="flex items-start gap-3">
            <CheckCircle2Icon
              className="size-6 text-success shrink-0 mt-0.5"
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
                {importResult.created} · Updated {importResult.updated} · Skipped{" "}
                {importResult.skipped}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="primary"
              render={<Link href={hrefFor(activeEntityMeta.targetPath)} />}
            >
              <span>View {activeEntityMeta.label}</span>
              <ArrowRightIcon className="size-4" aria-hidden="true" />
            </Button>

            {importResult.jobId && !importResult.rolledBack && (
              <Button
                type="button"
                variant="secondary"
                tone="critical"
                loading={undoBusy}
                onClick={() => void handleUndoImportBatch()}
              >
                <UndoIcon className="size-4" aria-hidden="true" />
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
                <DownloadIcon className="size-4" aria-hidden="true" />
                <span>
                  Download {importResult.errorRows.length} skipped row(s) (.xlsx)
                </span>
              </Button>
            )}

            <Button type="button" variant="tertiary" onClick={handleResetWizard}>
              Import another file
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function FieldMappingEngineHintCheck(
  validation: TransformRowsResult,
  sliceStartZeroBased: number,
  sliceEndZeroBased: number,
) {
  const minRowNum = sliceStartZeroBased + 2;
  const maxRowNum = sliceEndZeroBased + 1;
  const validInSlice = validation.validRows.filter(
    (r) => r.rowNumber >= minRowNum && r.rowNumber <= maxRowNum,
  ).length;
  return { validInSlice };
}
