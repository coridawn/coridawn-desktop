"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableRow,
  TableHead,
  TableCell,
} from "@indisoftpro/ui/components/ui/table";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  ArrowUpIcon,
  ArrowDownIcon,
  ArrowUpDownIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  sortRowsMulti,
  sumDecimalColumn,
  type FilterFieldType,
  type SortSpec,
} from "@indisoftpro/ui/lib/table-query";

export interface DataTableColumn<TData> {
  id: string;
  header: React.ReactNode;
  cell: (row: TData) => React.ReactNode;
  align?: "left" | "center" | "right";
  width?: string;
  className?: string;
  /** Sort support (B4) */
  sortable?: boolean;
  sortType?: FilterFieldType;
  sortAccessor?: (row: TData) => unknown;
  /** Column totals footer support (B5) */
  totalAccessor?: (row: TData) => string | number | null | undefined;
  footer?: React.ReactNode;
  /** Pinning (B5) */
  pinned?: "left" | "right";
}

export interface DataTableProps<TData> {
  data: TData[];
  columns: DataTableColumn<TData>[];
  keyExtractor: (row: TData) => string;
  density?: "comfortable" | "compact";
  selectedIds?: string[];
  onSelectedIdsChange?: (ids: string[]) => void;
  onRowClick?: (row: TData) => void;
  bulkActions?: React.ReactNode;
  emptyState?: React.ReactNode;
  /** B7: When filters/search are active and return 0 rows, shows Clear filters action */
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
  /** B7: Error state with retry */
  error?: string | null;
  onRetry?: () => void;
  isLoading?: boolean;
  /** B4: Controlled or uncontrolled multi-sort */
  sorts?: SortSpec[];
  onSortsChange?: (sorts: SortSpec[]) => void;
  /** B5: Hidden column IDs and custom order */
  hiddenColumnIds?: string[];
  columnOrder?: string[];
  /** B5: Total count across unpaginated/unfiltered dataset for footer summary */
  totalUnfilteredCount?: number;
  className?: string;
  ariaLabel?: string;
}

/**
 * Universal DataTable per Workstream B (B1–B7):
 * - Click header to cycle asc -> desc -> none; Shift+Click for multi-sort (B4)
 * - Money columns sort by Decimal value, nulls last, stable ties (B4)
 * - Column visibility, ordering, pinning, and footer totals row (B5)
 * - Keyboard navigation: ArrowUp/ArrowDown, Enter opens, Space selects (B5)
 * - Loading skeleton, Empty vs No-results ("Clear filters"), Error with retry (B7)
 */
export function DataTable<TData>({
  data,
  columns,
  keyExtractor,
  density = "comfortable",
  selectedIds = [],
  onSelectedIdsChange,
  onRowClick,
  bulkActions,
  emptyState,
  hasActiveFilters = false,
  onClearFilters,
  error,
  onRetry,
  isLoading,
  sorts: controlledSorts,
  onSortsChange,
  hiddenColumnIds = [],
  columnOrder,
  className,
  ariaLabel,
}: DataTableProps<TData>): React.ReactElement {
  const [internalSorts, setInternalSorts] = React.useState<SortSpec[]>([]);
  const [focusedRowIdx, setFocusedRowIdx] = React.useState<number>(-1);

  const activeSorts = controlledSorts ?? internalSorts;
  const setSorts = onSortsChange ?? setInternalSorts;

  // Compute visible & ordered columns (B5)
  const visibleColumns = React.useMemo(() => {
    const hiddenSet = new Set(hiddenColumnIds);
    const filtered = columns.filter((c) => !hiddenSet.has(c.id));
    if (!columnOrder || columnOrder.length === 0) return filtered;
    const orderMap = new Map(columnOrder.map((id, i) => [id, i]));
    return [...filtered].sort((a, b) => {
      const ia = orderMap.get(a.id) ?? 999;
      const ib = orderMap.get(b.id) ?? 999;
      return ia - ib;
    });
  }, [columns, hiddenColumnIds, columnOrder]);

  // Apply multi-sort (B4)
  const sortedData = React.useMemo(() => {
    if (!activeSorts.length) return data;
    return sortRowsMulti(data, activeSorts, (colId) => {
      const col = columns.find((c) => c.id === colId);
      if (!col) return null;
      const accessor =
        col.sortAccessor ??
        col.totalAccessor ??
        ((row: TData) => (row as Record<string, unknown>)[col.id]);
      const inferredType: FilterFieldType =
        col.sortType ??
        (col.totalAccessor || col.align === "right"
          ? "money"
          : col.id.toLowerCase().includes("date")
            ? "date"
            : "text");
      return { accessor, type: inferredType };
    });
  }, [data, activeSorts, columns]);

  const isSelectable = Boolean(onSelectedIdsChange);
  const allSelected =
    sortedData.length > 0 && selectedIds.length === sortedData.length;
  const someSelected =
    selectedIds.length > 0 && selectedIds.length < sortedData.length;

  const handleSelectAll = (checked: boolean) => {
    if (!onSelectedIdsChange) return;
    if (checked) {
      onSelectedIdsChange(sortedData.map(keyExtractor));
    } else {
      onSelectedIdsChange([]);
    }
  };

  const handleSelectRow = (id: string, e?: React.SyntheticEvent) => {
    e?.stopPropagation();
    if (!onSelectedIdsChange) return;
    if (selectedIds.includes(id)) {
      onSelectedIdsChange(selectedIds.filter((item) => item !== id));
    } else {
      onSelectedIdsChange([...selectedIds, id]);
    }
  };

  const handleHeaderClick = (col: DataTableColumn<TData>, shiftKey: boolean) => {
    if (col.sortable === false) return;
    const existingIdx = activeSorts.findIndex((s) => s.columnId === col.id);
    const existing = existingIdx >= 0 ? activeSorts[existingIdx] : undefined;

    if (shiftKey) {
      // Multi-sort cycle: add asc -> flip desc -> remove
      if (!existing) {
        setSorts([...activeSorts, { columnId: col.id, direction: "asc" }]);
      } else if (existing.direction === "asc") {
        const next = [...activeSorts];
        next[existingIdx] = { columnId: col.id, direction: "desc" };
        setSorts(next);
      } else {
        setSorts(activeSorts.filter((s) => s.columnId !== col.id));
      }
    } else {
      // Single-sort cycle: asc -> desc -> none
      if (!existing) {
        setSorts([{ columnId: col.id, direction: "asc" }]);
      } else if (existing.direction === "asc") {
        setSorts([{ columnId: col.id, direction: "desc" }]);
      } else {
        setSorts([]);
      }
    }
  };

  // Compute totals footer if any column has totalAccessor or footer (B5)
  const hasFooterTotals = React.useMemo(
    () =>
      sortedData.length > 0 &&
      visibleColumns.some((c) => Boolean(c.totalAccessor || c.footer)),
    [sortedData.length, visibleColumns],
  );

  const rowHeightClass = density === "compact" ? "h-8 sm:h-8" : "h-10 sm:h-10";

  const handleTableKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (sortedData.length === 0) return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "BUTTON" ||
        target.tagName === "A")
    ) {
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocusedRowIdx((prev) =>
        Math.min(sortedData.length - 1, prev < 0 ? 0 : prev + 1),
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setFocusedRowIdx((prev) => Math.max(0, prev <= 0 ? 0 : prev - 1));
    } else if (e.key === "Enter" && focusedRowIdx >= 0) {
      const row = sortedData[focusedRowIdx];
      if (row && onRowClick) {
        e.preventDefault();
        onRowClick(row);
      }
    } else if (e.key === " " && focusedRowIdx >= 0 && isSelectable) {
      const row = sortedData[focusedRowIdx];
      if (row) {
        e.preventDefault();
        handleSelectRow(keyExtractor(row));
      }
    }
  };

  return (
    <div
      data-grid=""
      data-slot="data-table-container"
      tabIndex={0}
      onKeyDown={handleTableKeyDown}
      className={cn(
        "relative overflow-hidden rounded-xl border border-border bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      {/* Floating bulk action bar */}
      {selectedIds.length > 0 && (
        <div
          data-slot="bulk-action-bar"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-tint px-4 py-2"
        >
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-foreground">
              <span data-qty="" className="font-semibold tabular-nums">
                {selectedIds.length}
              </span>{" "}
              selected
            </span>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => onSelectedIdsChange?.([])}
              className="text-xs text-muted-foreground"
            >
              Clear selection
            </Button>
          </div>
          {bulkActions && (
            <div className="flex items-center gap-1.5">{bulkActions}</div>
          )}
        </div>
      )}

      <div className="overflow-x-auto">
        <Table
          aria-label={ariaLabel}
          className="w-full text-table border-collapse"
        >
          <TableHeader className="sticky top-0 z-10 bg-tint">
            <TableRow className="border-b border-border bg-tint hover:bg-tint">
              {isSelectable && (
                <TableHead className="w-10 px-3">
                  <Checkbox
                    checked={allSelected}
                    indeterminate={someSelected}
                    onCheckedChange={(val) => handleSelectAll(Boolean(val))}
                    aria-label="Select all rows"
                  />
                </TableHead>
              )}
              {visibleColumns.map((col) => {
                const sortIdx = activeSorts.findIndex(
                  (s) => s.columnId === col.id,
                );
                const sortEntry =
                  sortIdx >= 0 ? activeSorts[sortIdx] : undefined;
                const isSortable =
                  col.sortable !== false &&
                  typeof col.header === "string" &&
                  col.header.trim().length > 0;

                return (
                  <TableHead
                    key={col.id}
                    aria-sort={
                      sortEntry
                        ? sortEntry.direction === "asc"
                          ? "ascending"
                          : "descending"
                        : isSortable
                          ? "none"
                          : undefined
                    }
                    className={cn(
                      "px-3 text-th whitespace-nowrap select-none",
                      col.align === "right" && "text-right",
                      col.align === "center" && "text-center",
                      col.pinned === "left" && "sticky left-0 z-10 bg-tint",
                      col.pinned === "right" && "sticky right-0 z-10 bg-tint",
                      isSortable &&
                        "cursor-pointer hover:text-foreground transition-colors",
                      col.width,
                      col.className,
                    )}
                    onClick={
                      isSortable
                        ? (e) => handleHeaderClick(col, e.shiftKey)
                        : undefined
                    }
                  >
                    <span
                      className={cn(
                        "inline-flex items-center gap-1",
                        col.align === "right" && "justify-end",
                        col.align === "center" && "justify-center",
                      )}
                    >
                      <span>{col.header}</span>
                      {isSortable && (
                        <span className="inline-flex items-center text-muted-foreground">
                          {sortEntry?.direction === "asc" ? (
                            <ArrowUpIcon className="size-3.5 text-foreground" />
                          ) : sortEntry?.direction === "desc" ? (
                            <ArrowDownIcon className="size-3.5 text-foreground" />
                          ) : (
                            <ArrowUpDownIcon className="size-3 opacity-40" />
                          )}
                          {activeSorts.length > 1 && sortEntry && (
                            <span className="ml-0.5 text-xs font-semibold text-foreground">
                              {sortIdx + 1}
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>

          <TableBody>
            {isLoading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <TableRow
                  key={i}
                  className={cn("border-b border-border/60", rowHeightClass)}
                >
                  {isSelectable && (
                    <TableCell className="px-3">
                      <div className="size-4 rounded-md bg-muted animate-pulse" />
                    </TableCell>
                  )}
                  {visibleColumns.map((col) => (
                    <TableCell key={col.id} className="px-3">
                      <div className="h-4 w-24 rounded-md bg-muted animate-pulse" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : error ? (
              <TableRow>
                <TableCell
                  colSpan={visibleColumns.length + (isSelectable ? 1 : 0)}
                  className="py-12 text-center"
                >
                  <div className="flex flex-col items-center justify-center gap-2">
                    <p className="text-sm font-medium text-destructive-foreground">
                      {error}
                    </p>
                    {onRetry && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={onRetry}
                      >
                        Retry
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ) : sortedData.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={visibleColumns.length + (isSelectable ? 1 : 0)}
                  className="py-12 text-center text-muted-foreground"
                >
                  {hasActiveFilters && onClearFilters ? (
                    <div className="flex flex-col items-center justify-center gap-2">
                      <p className="text-sm font-medium text-foreground">
                        No records match your active filters or search.
                      </p>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={onClearFilters}
                        className="rounded-full px-3"
                      >
                        Clear filters
                      </Button>
                    </div>
                  ) : (
                    (emptyState ?? "No records found.")
                  )}
                </TableCell>
              </TableRow>
            ) : (
              sortedData.map((row, rowIdx) => {
                const id = keyExtractor(row);
                const isSelected = selectedIds.includes(id);
                const isFocused = focusedRowIdx === rowIdx;

                return (
                  <TableRow
                    key={id}
                    data-state={isSelected ? "selected" : undefined}
                    data-focused={isFocused ? "true" : undefined}
                    onClick={() => onRowClick?.(row)}
                    className={cn(
                      "border-b border-border/60 transition-colors hover:bg-tint/50",
                      isSelected && "bg-tint/70",
                      isFocused && "bg-tint/60 ring-1 ring-inset ring-ring",
                      onRowClick && "cursor-pointer",
                      rowHeightClass,
                    )}
                  >
                    {isSelectable && (
                      <TableCell
                        className="w-10 px-3"
                        onClick={(e) => handleSelectRow(id, e)}
                      >
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => {}}
                          aria-label={`Select row ${id}`}
                        />
                      </TableCell>
                    )}
                    {visibleColumns.map((col) => (
                      <TableCell
                        key={col.id}
                        className={cn(
                          "px-3 whitespace-nowrap",
                          col.align === "right" && "text-right tabular-nums",
                          col.align === "center" && "text-center",
                          col.pinned === "left" && "sticky left-0 z-10 bg-card",
                          col.pinned === "right" &&
                            "sticky right-0 z-10 bg-card",
                          col.className,
                        )}
                      >
                        {col.cell(row)}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })
            )}
          </TableBody>

          {hasFooterTotals && (
            <TableFooter>
              <TableRow className="border-t border-border bg-tint/60 font-semibold">
                {isSelectable && <TableCell className="w-10 px-3" />}
                {visibleColumns.map((col, idx) => {
                  if (col.footer !== undefined) {
                    return (
                      <TableCell
                        key={col.id}
                        className={cn(
                          "px-3 py-2 whitespace-nowrap",
                          col.align === "right" && "text-right tabular-nums",
                          col.align === "center" && "text-center",
                        )}
                      >
                        {col.footer}
                      </TableCell>
                    );
                  }
                  if (col.totalAccessor) {
                    const totalStr = sumDecimalColumn(
                      sortedData,
                      col.totalAccessor,
                    );
                    return (
                      <TableCell
                        key={col.id}
                        className="px-3 py-2 text-right whitespace-nowrap tabular-nums"
                      >
                        <Money value={totalStr} />
                      </TableCell>
                    );
                  }
                  if (idx === 0) {
                    return (
                      <TableCell
                        key={col.id}
                        className="px-3 py-2 text-xs font-semibold text-muted-foreground whitespace-nowrap"
                      >
                        Total ({sortedData.length}{" "}
                        {sortedData.length === 1 ? "row" : "rows"})
                      </TableCell>
                    );
                  }
                  return <TableCell key={col.id} className="px-3 py-2" />;
                })}
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </div>
  );
}
