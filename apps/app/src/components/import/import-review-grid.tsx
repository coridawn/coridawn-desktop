"use client";
"use no memo";

import * as React from "react";
import Link from "next/link";
import { flexRender, useTable, type ColumnDef } from "@tanstack/react-table";
import {
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import type {
  ImportReviewBucket,
  ImportReviewRowItem,
  ImportReviewSummaryCounts,
  ImportRowResolutionAction,
  ImportRowResolutionChoice,
} from "@indisoftpro/services/duplicates";
import type { TargetFieldDefinition } from "@indisoftpro/importers";
import type {
  OpeningReconciliationResult,
  WorkbookOpeningAllocationRow,
} from "@indisoftpro/contracts";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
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
  DownloadIcon,
  ExternalLinkIcon,
  RefreshCwIcon,
  SearchIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useVirtualizer } from "@indisoftpro/ui/hooks/use-virtualizer";
import { cn } from "@indisoftpro/ui/lib/utils";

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

const BUCKET_META: Record<
  ImportReviewBucket,
  {
    label: string;
    variant:
      | "success-light"
      | "destructive-light"
      | "warning-light"
      | "secondary"
      | "outline";
  }
> = {
  ready: { label: "Ready", variant: "success-light" },
  exact_duplicate_existing: {
    label: "Exact duplicate",
    variant: "destructive-light",
  },
  duplicate_in_file: {
    label: "Duplicate in file",
    variant: "destructive-light",
  },
  similar_existing: { label: "Similar", variant: "warning-light" },
  invalid: { label: "Needs fix", variant: "destructive-light" },
};

const RESOLUTION_LABELS: Record<ImportRowResolutionAction, string> = {
  create: "Create",
  skip: "Skip",
  update_existing: "Update existing",
  create_anyway: "Create anyway",
};

interface EditableReviewCellProps {
  rowNumber: number;
  rowIndex: number;
  colIndex: number;
  fieldLabel: string;
  initialValue: string;
  onCommit: (rowIndex: number, colIndex: number, value: string) => void;
  onFocusNextCell: (rowNumber: number, colIndex: number) => void;
}

function EditableReviewCell({
  rowNumber,
  rowIndex,
  colIndex,
  fieldLabel,
  initialValue,
  onCommit,
  onFocusNextCell,
}: EditableReviewCellProps) {
  const [draft, setDraft] = React.useState(initialValue);

  React.useEffect(() => {
    setDraft(initialValue);
  }, [initialValue]);

  const commitIfChanged = () => {
    if (draft !== initialValue) {
      onCommit(rowIndex, colIndex, draft);
    }
  };

  return (
    <Input
      size="sm"
      data-review-cell={`${rowNumber}:${colIndex}`}
      aria-label={`${fieldLabel} row ${rowNumber}`}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commitIfChanged}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commitIfChanged();
        } else if (e.key === "Escape") {
          setDraft(initialValue);
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === "Tab" && !e.shiftKey) {
          commitIfChanged();
          onFocusNextCell(rowNumber, colIndex);
        }
      }}
    />
  );
}

export function ImportReviewGrid({
  rows,
  counts,
  targetFields,
  columnMap,
  resolutions,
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
  const [filterBucket, setFilterBucket] =
    React.useState<ReviewBucketFilter>("all");
  const [attentionOnly, setAttentionOnly] = React.useState(false);
  const [showOptionalColumns, setShowOptionalColumns] = React.useState(false);
  const [bulkProfitCentre, setBulkProfitCentre] =
    React.useState<string>(UNASSIGNED_PC_VALUE);
  const [search, setSearch] = React.useState("");
  const scrollParentRef = React.useRef<HTMLDivElement>(null);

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

  const filteredRows = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (attentionOnly && r.bucket === "ready") return false;
      if (filterBucket !== "all" && r.bucket !== filterBucket) return false;
      if (q) {
        const hay = [
          String(r.rowNumber),
          ...Object.values(r.values),
          ...r.reasons,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, attentionOnly, filterBucket, search]);

  const handleFocusNextCell = React.useCallback(
    (rowNumber: number, currentColIdx: number) => {
      const colIds = visibleFields
        .map((f) => columnMap[f.key])
        .filter((c): c is number => c !== undefined && c >= 0);
      const pos = colIds.indexOf(currentColIdx);
      if (pos >= 0 && pos + 1 < colIds.length) {
        const nextEl = scrollParentRef.current?.querySelector(
          `[data-review-cell="${rowNumber}:${colIds[pos + 1]}"]`,
        ) as HTMLInputElement | null;
        if (nextEl) {
          requestAnimationFrame(() => nextEl.focus());
        }
      }
    },
    [visibleFields, columnMap],
  );

  const columns = React.useMemo<
    ColumnDef<DataGridFeatures, ImportReviewRowItem, unknown>[]
  >(
    () => [
      {
        id: "rowNumber",
        header: "Row",
        size: 64,
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-muted-foreground">
            {row.original.rowNumber}
          </span>
        ),
      },
      {
        id: "status",
        header: "Status & notes",
        size: 260,
        cell: ({ row }) => {
          const item = row.original;
          const meta = BUCKET_META[item.bucket];
          const topMatch = item.matches[0];
          return (
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant={meta.variant}>{meta.label}</Badge>
                {topMatch?.href && (
                  <Link
                    href={topMatch.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-xs font-medium text-primary underline-offset-2 hover:underline"
                  >
                    <span>Existing</span>
                    <ExternalLinkIcon aria-hidden="true" className="size-3" />
                  </Link>
                )}
              </div>
              {item.reasons[0] && (
                <p
                  title={item.reasons.join("; ")}
                  className="truncate text-xs text-muted-foreground"
                >
                  {item.reasons[0]}
                </p>
              )}
              {!item.reasons[0] && item.warnings[0] && (
                <p
                  title={item.warnings.join("; ")}
                  className="truncate text-xs text-warning-foreground"
                >
                  {item.warnings[0]}
                </p>
              )}
            </div>
          );
        },
      },
      ...(isItemEntity
        ? [
            {
              id: "openingReconciliation",
              header: "Opening",
              size: 210,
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
        header: "Action",
        size: 168,
        cell: ({ row }) => {
          const item = row.original;
          const chosen =
            resolutions[item.rowNumber]?.action ?? item.defaultResolution;
          const selectItems = item.allowedResolutions.map((act) => ({
            value: act,
            label: RESOLUTION_LABELS[act],
          }));
          return (
            <Select
              value={chosen}
              items={selectItems}
              disabled={item.allowedResolutions.length <= 1}
              onValueChange={(nextVal) => {
                const act = nextVal as ImportRowResolutionAction;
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
                  <SelectItem key={it.value} value={it.value}>
                    {it.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
        },
      },
      ...(() => {
        const mappedCols: ColumnDef<
          DataGridFeatures,
          ImportReviewRowItem,
          unknown
        >[] = visibleFields.map((field) => {
          const colIdx = columnMap[field.key]!;
          return {
            id: `field:${field.key}`,
            header: field.label,
            size: 185,
            cell: ({ row }) => {
              const item = row.original;
              const currentVal =
                item.rawCells[colIdx] ?? item.values[field.key] ?? "";
              return (
                <EditableReviewCell
                  rowNumber={item.rowNumber}
                  rowIndex={item.rowIndex}
                  colIndex={colIdx}
                  fieldLabel={field.label}
                  initialValue={currentVal}
                  onCommit={onCellCommit}
                  onFocusNextCell={handleFocusNextCell}
                />
              );
            },
          };
        });

        if (isCostCentreEntity) {
          const pcColIdx = columnMap["profitCentreName"];
          const pcCol: ColumnDef<
            DataGridFeatures,
            ImportReviewRowItem,
            unknown
          > = {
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
      visibleFields,
      columnMap,
      resolutions,
      onResolutionChange,
      onCellCommit,
      handleFocusNextCell,
      isItemEntity,
      isCostCentreEntity,
      pcSelectItems,
      pcLookupByNormalized,
      onProfitCentreChange,
      reconciliationsByRow,
      onOpenOpeningEditor,
    ],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: filteredRows,
    columns,
    getRowId: (r) => String(r.rowNumber),
  });

  const tableRows = table.getRowModel().rows;
  const rowVirtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 62,
    overscan: 10,
  });

  const virtualItems = rowVirtualizer.getVirtualItems();
  const totalHeight = rowVirtualizer.getTotalSize();

  const filterChips: Array<{
    key: ReviewBucketFilter;
    label: string;
    count: number;
  }> = [
    { key: "all", label: "All", count: counts.total },
    { key: "ready", label: "Ready", count: counts.ready },
    {
      key: "exact_duplicate_existing",
      label: "Exact duplicate",
      count: counts.exact_duplicate_existing,
    },
    {
      key: "duplicate_in_file",
      label: "Duplicate in file",
      count: counts.duplicate_in_file,
    },
    {
      key: "similar_existing",
      label: "Similar",
      count: counts.similar_existing,
    },
    { key: "invalid", label: "Needs fix", count: counts.invalid },
  ];

  return (
    <div className="flex flex-col gap-4">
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

      {/* Summary & Bucket Filter Chips */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3">
        <div
          role="group"
          aria-label="Filter import rows by review bucket"
          className="flex flex-wrap items-center gap-1.5"
        >
          {filterChips.map((chip) => {
            const active = filterBucket === chip.key;
            return (
              <Button
                key={chip.key}
                type="button"
                size="sm"
                variant={active ? "primary" : "secondary"}
                onClick={() => setFilterBucket(chip.key)}
                className="gap-1.5"
              >
                <span>{chip.label}</span>
                <Badge
                  variant={active ? "neutral" : "outline"}
                  className="tabular-nums"
                >
                  {chip.count}
                </Badge>
              </Button>
            );
          })}
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground select-none">
          <Switch
            checked={attentionOnly}
            onCheckedChange={(checked) => setAttentionOnly(Boolean(checked))}
          />
          <span>
            Show only rows needing attention ({counts.needingAttention})
          </span>
        </label>
      </div>

      {/* Bulk Actions + Search + Issue Report Export */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-48 max-w-xs">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            size="sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter rows by name, SKU, error…"
            className="pl-8"
            aria-label="Search review rows"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {counts.exact_duplicate_existing > 0 && (
            <>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onBulkSkipExact}
              >
                Skip all exact duplicates
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onBulkUpdateExact}
              >
                Update all exact duplicates
              </Button>
            </>
          )}
          {counts.similar_existing > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={onBulkAcceptSimilar}
            >
              Accept all similar
            </Button>
          )}
          {hiddenOptionalCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setShowOptionalColumns((prev) => !prev)}
            >
              {showOptionalColumns
                ? "Show fewer columns"
                : `Show ${hiddenOptionalCount} optional columns`}
            </Button>
          )}
          {counts.needingAttention > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={downloadingIssues}
              onClick={onDownloadIssues}
            >
              <DownloadIcon aria-hidden="true" className="size-3.5" />
              <span>Download issues as .xlsx</span>
            </Button>
          )}
        </div>
      </div>

      {isCostCentreEntity && onBulkAssignProfitCentre && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2">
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

      {/* Virtualized Review DataGrid */}
      {loading ? (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      ) : tableRows.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-border bg-surface p-6">
          <p className="text-sm font-medium text-foreground">
            No matching rows
          </p>
          <p className="text-xs text-muted-foreground">
            Adjust your filter chips or search query to inspect other rows.
          </p>
          {(filterBucket !== "all" || attentionOnly || search.trim()) && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setFilterBucket("all");
                setAttentionOnly(false);
                setSearch("");
              }}
            >
              Reset filters
            </Button>
          )}
        </div>
      ) : (
        <div
          ref={scrollParentRef}
          className="max-h-96 overflow-auto rounded-lg border border-border bg-card"
        >
          <div className="min-w-max">
            {/* Sticky Header */}
            <div className="sticky top-0 z-10 flex items-center border-b border-border bg-surface px-2 py-2 text-xs font-medium text-muted-foreground">
              {table.getFlatHeaders().map((header) => (
                <div
                  key={header.id}
                  style={{
                    width: header.getSize(),
                    minWidth: header.getSize(),
                  }}
                  className="px-2 truncate"
                >
                  {flexRender(
                    header.column.columnDef.header,
                    header.getContext(),
                  )}
                </div>
              ))}
            </div>

            {/* Virtualized Row Body */}
            <div style={{ height: totalHeight, position: "relative" }}>
              {virtualItems.map((vItem) => {
                const row = tableRows[vItem.index]!;
                const item = row.original;
                return (
                  <div
                    key={row.id}
                    data-row-number={item.rowNumber}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: `${vItem.size}px`,
                      transform: `translateY(${vItem.start}px)`,
                    }}
                    className={cn(
                      "flex items-center border-b border-border/60 px-2 transition-colors hover:bg-surface-hover",
                      item.bucket === "invalid" && "bg-destructive/5",
                    )}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <div
                        key={cell.id}
                        style={{
                          width: cell.column.getSize(),
                          minWidth: cell.column.getSize(),
                        }}
                        className="px-2"
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
