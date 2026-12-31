"use client";
"use no memo";

import * as React from "react";
import Link from "next/link";
import {
  DataGrid,
  type DataGridColumnDef,
} from "@coridawn/ui/components/data-grid";
import { SavedViewTabs } from "@coridawn/ui/components/patterns/saved-view-tabs";
import type {
  ImportReviewBucket,
  ImportReviewRowItem,
  ImportReviewSummaryCounts,
  ImportRowResolutionAction,
  ImportRowResolutionChoice,
} from "@coridawn/services/duplicates";
import type { TargetFieldDefinition } from "@coridawn/importers";
import type {
  OpeningReconciliationResult,
  WorkbookOpeningAllocationRow,
} from "@coridawn/contracts";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import {
  DownloadIcon,
  ExternalLinkIcon,
  EyeIcon,
  LockIcon,
  RefreshCwIcon,
} from "@coridawn/ui/components/ui/icons";

export type ReviewTierFilter =
  "all" | "ready" | "likely_duplicates" | "warnings" | "blocked";

export type ReviewBucketFilter = "all" | ImportReviewBucket;

export interface ImportProfitCentreOption {
  id: string;
  name: string;
  code: string;
  status: string;
}

const UNASSIGNED_PC_VALUE = "__unassigned__";

export interface ImportReviewGridProps {
  rows: ImportReviewRowItem[];
  counts: ImportReviewSummaryCounts;
  targetFields: TargetFieldDefinition[];
  columnMap: Record<string, number>;
  resolutions: Record<number, ImportRowResolutionChoice>;
  canOverrideDuplicates?: boolean;
  loading?: boolean;
  error?: string | null;
  downloadingIssues?: boolean;
  isItemEntity?: boolean;
  isCostCentreEntity?: boolean;
  availableProfitCentres?: ImportProfitCentreOption[];
  reconciliationsByRow?: Record<number, OpeningReconciliationResult>;
  orphanAllocations?: WorkbookOpeningAllocationRow[];
  onOpenOpeningEditor?: (rowNumber: number) => void;
  onRetryReview?: () => void;
  onCellCommit: (rowIndex: number, colIndex: number, value: string) => void;
  onProfitCentreChange?: (rowIndex: number, profitCentreName: string) => void;
  onBulkAssignProfitCentre?: (
    profitCentreName: string,
    target: "unassigned" | "all",
  ) => void;
  onResolutionChange: (
    rowNumber: number,
    choice: ImportRowResolutionChoice,
  ) => void;
  onBulkSkipExact: () => void;
  onBulkUpdateExact: () => void;
  onBulkAcceptSimilar: () => void;
  onDownloadIssues: () => void;
}

const RESOLUTION_LABELS: Record<ImportRowResolutionAction, string> = {
  create: "Create",
  skip: "Skip",
  update_existing: "Update existing",
  create_anyway: "Create anyway (Override)",
};

function rowBadgeMeta(item: ImportReviewRowItem): {
  label: string;
  variant:
    | "success-light"
    | "destructive-light"
    | "warning-light"
    | "info-light"
    | "secondary";
} {
  if (item.tier === "HARD_BLOCK") {
    return {
      label:
        item.bucket === "invalid"
          ? "Blocked · Fix needed"
          : item.bucket === "duplicate_in_file"
            ? "Blocked · In file"
            : "Blocked · System key",
      variant: "destructive-light",
    };
  }
  if (item.tier === "LIKELY_DUPLICATE") {
    return {
      label:
        item.bucket === "duplicate_in_file"
          ? "Duplicate in file"
          : "Likely duplicate",
      variant: "warning-light",
    };
  }
  if (item.tier === "ADVISORY_WARNING") {
    if (item.matches[0]?.isMultiBranch) {
      return { label: "Multi-branch GST", variant: "info-light" };
    }
    return { label: "Warning / anomaly", variant: "warning-light" };
  }
  return { label: "Ready", variant: "success-light" };
}

function escapeCsvCell(val: string): string {
  if (/[",\n\r]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

function CompareSideBySidePopover({
  item,
  mappedFields,
}: {
  item: ImportReviewRowItem;
  mappedFields: TargetFieldDefinition[];
}) {
  const topMatch = item.matches[0];
  const hasContent =
    Boolean(topMatch) ||
    item.anomalies.length > 0 ||
    (item.matchedFields?.length ?? 0) > 0 ||
    (item.differingFields?.length ?? 0) > 0;

  if (!hasContent) return null;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button type="button" size="sm" variant="tertiary" className="gap-1">
            <EyeIcon aria-hidden="true" className="size-3" />
            <span>Compare</span>
          </Button>
        }
      />
      <PopoverPopup className="w-96 p-3" align="start">
        <div className="flex flex-col gap-3">
          {topMatch && (
            <div className="flex items-start justify-between gap-2 border-b border-border pb-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground">
                  Matches: {topMatch.label}
                </p>
                {topMatch.secondaryLabel && (
                  <p className="text-xs text-muted-foreground">
                    {topMatch.secondaryLabel}
                  </p>
                )}
              </div>
              <Link
                href={topMatch.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                <span>Open</span>
                <ExternalLinkIcon aria-hidden="true" className="size-3" />
              </Link>
            </div>
          )}

          {((item.matchedFields && item.matchedFields.length > 0) ||
            (item.differingFields && item.differingFields.length > 0)) && (
            <div className="flex flex-col gap-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                Field comparison
              </p>
              <div className="flex flex-wrap gap-1.5">
                {item.matchedFields?.map((f) => (
                  <Badge key={`mf:${f}`} variant="success-light" size="sm">
                    Same · {f}
                  </Badge>
                ))}
                {item.differingFields?.map((f) => (
                  <Badge key={`df:${f}`} variant="warning-light" size="sm">
                    Differs · {f}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <p className="text-xs font-medium text-muted-foreground">
              Incoming row #{item.rowNumber} values
            </p>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-md bg-surface-secondary p-2 text-xs">
              {mappedFields.slice(0, 6).map((f) => (
                <React.Fragment key={f.key}>
                  <span className="truncate text-muted-foreground">
                    {f.label}
                  </span>
                  <span className="truncate font-medium text-foreground">
                    {item.values[f.key] || "—"}
                  </span>
                </React.Fragment>
              ))}
            </div>
          </div>

          {item.anomalies.length > 0 && (
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium text-muted-foreground">
                Detected anomalies
              </p>
              <ul className="flex flex-col gap-1">
                {item.anomalies.map((anom) => (
                  <li
                    key={anom.code}
                    className="flex items-start gap-1.5 text-xs text-foreground"
                  >
                    <Badge
                      variant={
                        anom.tier === "HARD_BLOCK"
                          ? "destructive-light"
                          : "warning-light"
                      }
                      size="sm"
                      className="shrink-0"
                    >
                      {anom.tier === "HARD_BLOCK" ? "Block" : "Warn"}
                    </Badge>
                    <span>{anom.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

export function ImportReviewGrid({
  rows,
  counts,
  targetFields,
  columnMap,
  resolutions,
  canOverrideDuplicates = true,
  loading = false,
  error = null,
  downloadingIssues = false,
  isItemEntity = false,
  isCostCentreEntity = false,
  availableProfitCentres,
  reconciliationsByRow,
  orphanAllocations,
  onOpenOpeningEditor,
  onRetryReview,
  onCellCommit,
  onProfitCentreChange,
  onBulkAssignProfitCentre,
  onResolutionChange,
  onBulkSkipExact,
  onBulkUpdateExact,
  onBulkAcceptSimilar,
  onDownloadIssues,
}: ImportReviewGridProps) {
  const [tierFilter, setTierFilter] = React.useState<ReviewTierFilter>("all");
  const [showOptionalColumns, setShowOptionalColumns] = React.useState(false);
  const [bulkProfitCentre, setBulkProfitCentre] =
    React.useState<string>(UNASSIGNED_PC_VALUE);
  const [overrideConfirmOpen, setOverrideConfirmOpen] = React.useState(false);

  const mappedFields = React.useMemo(
    () =>
      targetFields.filter(
        (f) =>
          columnMap[f.key] !== undefined &&
          columnMap[f.key]! >= 0 &&
          (!isCostCentreEntity || f.key !== "profitCentreName"),
      ),
    [targetFields, columnMap, isCostCentreEntity],
  );

  const hiddenOptionalCount = Math.max(0, mappedFields.length - 6);
  const visibleFields = React.useMemo(
    () => (showOptionalColumns ? mappedFields : mappedFields.slice(0, 6)),
    [mappedFields, showOptionalColumns],
  );

  const pcSelectItems = React.useMemo(() => {
    const items: Array<{ value: string; label: string }> = [
      { value: UNASSIGNED_PC_VALUE, label: "Unassigned (None)" },
    ];
    for (const pc of availableProfitCentres ?? []) {
      items.push({
        value: pc.name,
        label: pc.code ? `${pc.name} (${pc.code})` : pc.name,
      });
    }
    return items;
  }, [availableProfitCentres]);

  const pcLookupByNormalized = React.useMemo(() => {
    const map = new Map<string, ImportProfitCentreOption>();
    for (const pc of availableProfitCentres ?? []) {
      map.set(pc.name.trim().toLowerCase(), pc);
      if (pc.code.trim()) {
        map.set(pc.code.trim().toLowerCase(), pc);
        map.set(`${pc.name.trim()} (${pc.code.trim()})`.toLowerCase(), pc);
      }
    }
    return map;
  }, [availableProfitCentres]);

  const unassignedPcCount = React.useMemo(() => {
    if (!isCostCentreEntity) return 0;
    const pcColIdx = columnMap["profitCentreName"];
    return rows.filter((r) => {
      const val =
        (pcColIdx !== undefined && pcColIdx >= 0
          ? r.rawCells[pcColIdx]
          : undefined) ??
        r.values["profitCentreName"] ??
        "";
      return val.trim() === "";
    }).length;
  }, [isCostCentreEntity, rows, columnMap]);

  // Deterministic dry-run counts & tier bucket counts
  const tierStats = React.useMemo(() => {
    let ready = 0;
    let likelyDuplicates = 0;
    let warnings = 0;
    let blocked = 0;
    let willCreateNew = 0;
    let willUpdate = 0;
    let willSkip = 0;
    let willOverride = 0;

    for (const r of rows) {
      if (r.tier === "READY") ready += 1;
      else if (r.tier === "LIKELY_DUPLICATE") likelyDuplicates += 1;
      else if (r.tier === "ADVISORY_WARNING") warnings += 1;
      else if (r.tier === "HARD_BLOCK") blocked += 1;

      const action = resolutions[r.rowNumber]?.action ?? r.defaultResolution;
      if (action === "create") willCreateNew += 1;
      else if (action === "update_existing") willUpdate += 1;
      else if (action === "create_anyway") willOverride += 1;
      else willSkip += 1;
    }

    return {
      total: rows.length,
      ready,
      likelyDuplicates,
      warnings,
      blocked,
      overridableAlerts: likelyDuplicates + warnings,
      willCreateNew,
      willUpdate,
      willSkip,
      willOverride,
    };
  }, [rows, resolutions]);

  const filteredRows = React.useMemo(() => {
    if (tierFilter === "all") return rows;
    if (tierFilter === "ready") return rows.filter((r) => r.tier === "READY");
    if (tierFilter === "likely_duplicates")
      return rows.filter((r) => r.tier === "LIKELY_DUPLICATE");
    if (tierFilter === "warnings")
      return rows.filter((r) => r.tier === "ADVISORY_WARNING");
    return rows.filter((r) => r.tier === "HARD_BLOCK");
  }, [rows, tierFilter]);

  const viewTabs = React.useMemo(
    () => [
      { id: "all", label: "All", count: tierStats.total },
      { id: "ready", label: "Ready", count: tierStats.ready },
      {
        id: "likely_duplicates",
        label: "Likely duplicates",
        count: tierStats.likelyDuplicates,
      },
      {
        id: "warnings",
        label: "Warnings & anomalies",
        count: tierStats.warnings,
      },
      { id: "blocked", label: "Blocked", count: tierStats.blocked },
    ],
    [tierStats],
  );

  const handleDownloadSkippedCsv = React.useCallback(() => {
    const flagged = rows.filter((r) => {
      const action = resolutions[r.rowNumber]?.action ?? r.defaultResolution;
      return action === "skip" || r.tier !== "READY";
    });
    if (flagged.length === 0) return;

    const headers = [
      "Row #",
      "Status",
      "Resolution",
      "Reasons",
      ...mappedFields.map((f) => f.label),
    ];
    const csvLines = [headers.map(escapeCsvCell).join(",")];
    for (const r of flagged) {
      const action = resolutions[r.rowNumber]?.action ?? r.defaultResolution;
      const line = [
        String(r.rowNumber),
        rowBadgeMeta(r).label,
        RESOLUTION_LABELS[action],
        r.reasons.join(" | "),
        ...mappedFields.map((f) => r.values[f.key] ?? ""),
      ];
      csvLines.push(line.map(escapeCsvCell).join(","));
    }

    const blob = new Blob([csvLines.join("\r\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "import-skipped-and-blocked.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [rows, resolutions, mappedFields]);

  const handleInlineCellEdit = React.useCallback(
    async (
      rowId: string,
      columnId: string,
      value: unknown,
    ): Promise<{ success: boolean; error?: string }> => {
      if (!columnId.startsWith("field:")) return { success: true };
      const fieldKey = columnId.slice("field:".length);
      const colIdx = columnMap[fieldKey];
      if (colIdx === undefined || colIdx < 0) return { success: true };
      const rowNum = Number(rowId);
      const targetRow = rows.find((r) => r.rowNumber === rowNum);
      if (!targetRow) return { success: false, error: "Row not found." };
      onCellCommit(targetRow.rowIndex, colIdx, String(value ?? ""));
      return { success: true };
    },
    [columnMap, rows, onCellCommit],
  );

  const columns = React.useMemo<DataGridColumnDef<ImportReviewRowItem>[]>(
    () => [
      {
        id: "status",
        label: "Status & notes",
        header: "Status & notes",
        size: 280,
        pin: "left",
        accessorFn: (r) => r.reasons.join(" ") || rowBadgeMeta(r).label,
        cell: ({ row }) => {
          const item = row.original;
          const meta = rowBadgeMeta(item);
          const summaryText =
            item.reasons[0] ?? item.warnings[0] ?? "Ready for import";
          return (
            <div className="flex flex-col gap-1 min-w-0 py-0.5">
              <div className="flex items-center justify-between gap-1.5">
                <Badge variant={meta.variant}>{meta.label}</Badge>
                <CompareSideBySidePopover
                  item={item}
                  mappedFields={mappedFields}
                />
              </div>
              <p
                title={item.reasons.join("; ") || item.warnings.join("; ")}
                className="truncate text-xs text-muted-foreground"
              >
                {summaryText}
              </p>
            </div>
          );
        },
      },
      ...(isItemEntity
        ? [
            {
              id: "openingReconciliation",
              header: "Opening",
              size: 190,
              cell: ({ row }: { row: { original: ImportReviewRowItem } }) => {
                const item = row.original;
                const rec = reconciliationsByRow?.[item.rowNumber];
                const isServ = item.values["itemType"] === "service";
                if (isServ) {
                  return (
                    <span className="text-xs text-muted-foreground">
                      Service
                    </span>
                  );
                }
                const summaryLabel = rec
                  ? rec.allocationsCount > 0
                    ? `${rec.allocationsCount} split${rec.allocationsCount === 1 ? "" : "s"} · ${rec.effectiveQty}`
                    : "None"
                  : "None";
                const variant =
                  rec?.status === "mismatch" || rec?.status === "invalid"
                    ? "destructive-light"
                    : rec?.status === "rolled_up" || rec?.status === "matched"
                      ? "success-light"
                      : rec?.status === "summary_only"
                        ? "info-light"
                        : "outline";
                return (
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={variant} className="tabular-nums">
                      {rec?.status === "mismatch"
                        ? "Qty mismatch"
                        : rec?.status === "rolled_up"
                          ? `Summed · ${rec.allocationsCount}`
                          : summaryLabel}
                    </Badge>
                    {onOpenOpeningEditor && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => onOpenOpeningEditor(item.rowNumber)}
                      >
                        Splits
                      </Button>
                    )}
                  </div>
                );
              },
            },
          ]
        : []),
      {
        id: "action",
        header: "Resolution",
        size: 195,
        cell: ({ row }) => {
          const item = row.original;
          const chosen =
            resolutions[item.rowNumber]?.action ?? item.defaultResolution;
          const selectItems = item.allowedResolutions.map((act) => {
            const locked =
              act === "create_anyway" &&
              !canOverrideDuplicates &&
              item.tier === "LIKELY_DUPLICATE";
            return {
              value: act,
              label: locked
                ? "Create anyway (Admin only)"
                : RESOLUTION_LABELS[act],
              disabled: locked,
            };
          });
          return (
            <Select
              value={chosen}
              items={selectItems}
              disabled={item.allowedResolutions.length <= 1}
              onValueChange={(nextVal) => {
                const act = nextVal as ImportRowResolutionAction;
                if (
                  act === "create_anyway" &&
                  !canOverrideDuplicates &&
                  item.tier === "LIKELY_DUPLICATE"
                ) {
                  return;
                }
                onResolutionChange(item.rowNumber, {
                  action: act,
                  matchedId: item.matches[0]?.id ?? null,
                  acknowledgedMatchIds:
                    act === "create_anyway"
                      ? item.matches.map((m) => m.id)
                      : undefined,
                });
              }}
            >
              <SelectTrigger
                aria-label={`Resolution row ${item.rowNumber}`}
                size="sm"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {selectItems.map((it) => (
                  <SelectItem
                    key={it.value}
                    value={it.value}
                    disabled={it.disabled}
                  >
                    {it.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
        },
      },
      ...(() => {
        const mappedCols: DataGridColumnDef<ImportReviewRowItem>[] =
          visibleFields.map((field) => {
            const colIdx = columnMap[field.key]!;
            return {
              id: `field:${field.key}`,
              label: field.label,
              header: field.label,
              size: 185,
              accessorFn: (r) =>
                r.rawCells[colIdx] ?? r.values[field.key] ?? "",
              editable: true,
              meta: {
                headerTitle: field.label,
                editable: true,
                dataType: "text",
                helperText: "Double-click or press Enter to edit cell inline",
              },
            };
          });

        if (isCostCentreEntity) {
          const pcColIdx = columnMap["profitCentreName"];
          const pcCol: DataGridColumnDef<ImportReviewRowItem> = {
            id: "field:profitCentreName",
            header: "Profit Centre",
            size: 220,
            cell: ({ row }) => {
              const item = row.original;
              const rawVal =
                (pcColIdx !== undefined && pcColIdx >= 0
                  ? item.rawCells[pcColIdx]
                  : undefined) ??
                item.values["profitCentreName"] ??
                "";
              const trimmed = rawVal.trim();
              const matchedPc = trimmed
                ? pcLookupByNormalized.get(trimmed.toLowerCase())
                : undefined;
              const selectedVal = !trimmed
                ? UNASSIGNED_PC_VALUE
                : matchedPc
                  ? matchedPc.name
                  : trimmed;
              const rowItems =
                trimmed && !matchedPc
                  ? [
                      ...pcSelectItems,
                      {
                        value: trimmed,
                        label: `${trimmed} (Not found)`,
                      },
                    ]
                  : pcSelectItems;

              return (
                <Select
                  value={selectedVal}
                  items={rowItems}
                  onValueChange={(nextVal) => {
                    onProfitCentreChange?.(
                      item.rowIndex,
                      nextVal === UNASSIGNED_PC_VALUE ? "" : (nextVal ?? ""),
                    );
                  }}
                >
                  <SelectTrigger
                    aria-label={`Profit centre row ${item.rowNumber}`}
                    size="sm"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {rowItems.map((it) => (
                      <SelectItem key={it.value} value={it.value}>
                        {it.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              );
            },
          };
          const namePos = mappedCols.findIndex((c) => c.id === "field:name");
          if (namePos >= 0) {
            mappedCols.splice(namePos + 1, 0, pcCol);
          } else {
            mappedCols.unshift(pcCol);
          }
        }
        return mappedCols;
      })(),
    ],
    [
      mappedFields,
      visibleFields,
      columnMap,
      resolutions,
      canOverrideDuplicates,
      onResolutionChange,
      isItemEntity,
      isCostCentreEntity,
      pcSelectItems,
      pcLookupByNormalized,
      onProfitCentreChange,
      reconciliationsByRow,
      onOpenOpeningEditor,
    ],
  );

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <Alert variant="error" role="alert">
          <AlertTitle>Review check encountered an error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
          {onRetryReview && (
            <AlertAction>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onRetryReview}
              >
                <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                <span>Retry</span>
              </Button>
            </AlertAction>
          )}
        </Alert>
      )}

      {orphanAllocations && orphanAllocations.length > 0 && (
        <Alert variant="warning">
          <AlertTitle>
            {orphanAllocations.length} Opening Stock row(s) do not match an item
          </AlertTitle>
          <AlertDescription>
            Orphan Item Name / SKU values on the &apos;Opening Stock&apos;
            sheet:{" "}
            {orphanAllocations
              .slice(0, 5)
              .map((o) => o.itemKey)
              .join(", ")}
            . Fix the item name/SKU or those rows will be skipped during import.
          </AlertDescription>
        </Alert>
      )}

      {/* Deterministic Dry-Run Summary Strip + Bulk Resolution Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-secondary px-3 py-2">
        <div
          aria-live="polite"
          className="flex flex-wrap items-center gap-2 text-xs font-medium text-foreground tabular-nums"
        >
          <span>{tierStats.willCreateNew} new</span>
          <span className="text-muted-foreground">·</span>
          <span>{tierStats.willUpdate} updated</span>
          <span className="text-muted-foreground">·</span>
          <span>{tierStats.willSkip} skipped</span>
          <span className="text-muted-foreground">·</span>
          <span>{tierStats.willOverride} overridden</span>
          <span className="text-muted-foreground">·</span>
          <span
            className={tierStats.blocked > 0 ? "text-destructive" : undefined}
          >
            {tierStats.blocked} blocked
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {counts.exact_duplicate_existing > 0 && (
            <>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onBulkSkipExact}
              >
                Skip all duplicates
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onBulkUpdateExact}
              >
                Update existing exact matches
              </Button>
            </>
          )}
          {tierStats.overridableAlerts > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!canOverrideDuplicates}
              title={
                canOverrideDuplicates
                  ? `Override all ${tierStats.overridableAlerts} overridable duplicate & warning alerts`
                  : "Requires Duplicate Override permission"
              }
              onClick={() => setOverrideConfirmOpen(true)}
            >
              {!canOverrideDuplicates && (
                <LockIcon aria-hidden="true" className="size-3.5" />
              )}
              <span>
                Override all overridable alerts ({tierStats.overridableAlerts})
              </span>
            </Button>
          )}
          {hiddenOptionalCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() => setShowOptionalColumns((prev) => !prev)}
            >
              {showOptionalColumns
                ? "Show fewer columns"
                : `+${hiddenOptionalCount} columns`}
            </Button>
          )}
          {counts.needingAttention > 0 && (
            <>
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                onClick={handleDownloadSkippedCsv}
              >
                <DownloadIcon aria-hidden="true" className="size-3.5" />
                <span>Download skipped/blocked (.csv)</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                loading={downloadingIssues}
                onClick={onDownloadIssues}
              >
                <DownloadIcon aria-hidden="true" className="size-3.5" />
                <span>Issues (.xlsx)</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {isCostCentreEntity && onBulkAssignProfitCentre && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-secondary px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Bulk assign Profit Centre
            </span>
            <Select
              value={bulkProfitCentre}
              items={pcSelectItems}
              onValueChange={(val) =>
                setBulkProfitCentre(val ?? UNASSIGNED_PC_VALUE)
              }
            >
              <SelectTrigger
                aria-label="Bulk assign profit centre value"
                size="sm"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pcSelectItems.map((it) => (
                  <SelectItem key={it.value} value={it.value}>
                    {it.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {unassignedPcCount > 0 && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  onBulkAssignProfitCentre(
                    bulkProfitCentre === UNASSIGNED_PC_VALUE
                      ? ""
                      : bulkProfitCentre,
                    "unassigned",
                  )
                }
              >
                Assign unassigned ({unassignedPcCount})
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                onBulkAssignProfitCentre(
                  bulkProfitCentre === UNASSIGNED_PC_VALUE
                    ? ""
                    : bulkProfitCentre,
                  "all",
                )
              }
            >
              Apply to all rows
            </Button>
          </div>
        </div>
      )}

      {/* Virtualized Flush Edge-to-Edge Inline-Editable DataGrid */}
      {loading ? (
        <div className="flex flex-col gap-2 rounded-lg bg-card p-4 shadow-container">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      ) : (
        <DataGrid
          data={filteredRows}
          columns={columns}
          getRowId={(r) => String(r.rowNumber)}
          density="comfortable"
          headerTabs={
            <SavedViewTabs
              tabs={viewTabs}
              value={tierFilter}
              onValueChange={(next) => setTierFilter(next as ReviewTierFilter)}
            />
          }
          editable
          onCellEdit={handleInlineCellEdit}
          showToolbar
          showPagination={false}
          virtualized
          rowHeight={60}
          emptyTitle="No rows in this filter"
          emptyDescription="Switch tabs or clear your search query to inspect other imported rows."
          emptyActionLabel="Show all rows"
          onEmptyAction={() => setTierFilter("all")}
          features={{
            sorting: false,
            columnResizing: true,
            columnPinning: true,
            inlineEdit: true,
            spreadsheetNav: true,
            virtualize: true,
            pagination: false,
            globalSearch: true,
            columnFilters: false,
            densityControl: false,
            contextMenu: true,
            mobileCardView: false,
          }}
        />
      )}

      <Dialog open={overrideConfirmOpen} onOpenChange={setOverrideConfirmOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Override all overridable alerts?</DialogTitle>
            <DialogDescription>
              Create {tierStats.likelyDuplicates} likely duplicate
              {tierStats.likelyDuplicates === 1 ? "" : "s"} and{" "}
              {tierStats.warnings} flagged warning row
              {tierStats.warnings === 1 ? "" : "s"} anyway.
              {tierStats.blocked > 0
                ? ` ${tierStats.blocked} hard-blocked row${tierStats.blocked === 1 ? "" : "s"} still require fixes or skipping.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setOverrideConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                onBulkAcceptSimilar();
                setOverrideConfirmOpen(false);
              }}
            >
              Confirm override ({tierStats.overridableAlerts})
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
