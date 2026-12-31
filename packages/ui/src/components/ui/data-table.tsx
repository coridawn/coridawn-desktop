"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import { ColumnTypeIcon } from "@coridawn/ui/components/ui/column-type-icon";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  ReferenceCell,
  type ReferenceCellVariant,
} from "@coridawn/ui/components/ui/reference-cell";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
  type TableDensity,
} from "@coridawn/ui/components/ui/table";
import {
  AlertTriangleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  SearchIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  Illustration,
  type IllustrationName,
  type IllustrationSize,
} from "@coridawn/ui/components/ui/illustration";
import { useEntityRouteResolver } from "@coridawn/ui/components/data-grid/components/EntityRouteContext";
import type {
  ColumnDataType,
  ColumnReferenceConfig,
} from "@coridawn/ui/components/data-grid/types";

export interface DataTableColumn<TData> {
  id: string;
  header: React.ReactNode;
  dataType?: ColumnDataType | string;
  align?: "left" | "right" | "center";
  sortable?: boolean;
  sortValue?: (row: TData) => string | number | boolean | null | undefined;
  accessor?: (row: TData, index: number) => React.ReactNode;
  cell?: (row: TData, index: number) => React.ReactNode;
  footer?: React.ReactNode;
  width?: string | number;
  headerClassName?: string;
  cellClassName?: string;
  /** Optional linked-record reference configuration resolved via EntityRouteProvider. */
  reference?: ColumnReferenceConfig<TData>;
  /** Direct href shortcut for linked-record redirect cells. */
  href?: (row: TData) => string | null | undefined;
  referenceVariant?: ReferenceCellVariant;
  referenceLabel?: (row: TData) => string;
  /** Mark numeric/money columns as tabular-nums (auto-enabled for number/currency/qty/percent). */
  tabularNums?: boolean;
}

export interface DataTableProps<TData> {
  data: readonly TData[];
  columns: readonly DataTableColumn<TData>[];
  getRowId: (row: TData, index: number) => string;
  /** Render borderless inside a Card, Surface, Dialog, or Sheet (no outer shadow/radius). */
  embedded?: boolean;
  density?: TableDensity;
  /** Render subtle Airtable-style vertical cell hairlines (default: true). */
  borderedCells?: boolean;
  stickyHeader?: boolean;
  /** Optional compact client-side search input rendered above the table. */
  searchable?: boolean;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPredicate?: (row: TData, query: string) => boolean;
  /** Optional compact header slot rendered above the table (e.g. title or action). */
  headerSlot?: React.ReactNode;
  /** Optional row click handler. When omitted, reference columns act as direct primary links. */
  onRowClick?: (row: TData) => void;
  /** Render a `#` serial-number / index column (default: true). */
  rowNumbers?: boolean;
  /** Base offset added to row numbers when displaying paginated slices (default: 0). */
  rowNumberOffset?: number;
  /** Custom header label for the serial-number column (default: "#"). */
  rowNumberLabel?: React.ReactNode;
  /** Enable reference link rendering across columns (default: true). */
  enableReferenceLinks?: boolean;
  /** Optional summary row rendered inside TableFooter. */
  footerRow?: React.ReactNode;
  /** Loading / Error / Empty states. */
  loading?: boolean;
  loadingRows?: number;
  error?: string | null;
  onRetry?: () => void;
  emptyContent?: React.ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIllustration?: IllustrationName;
  emptyIllustrationSize?: IllustrationSize;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  /** Optional initial sort state. */
  initialSort?: { id: string; desc?: boolean } | null;
  ariaLabel?: string;
  className?: string;
  tableClassName?: string;
  rowClassName?: (row: TData, index: number) => string | undefined;
  /** Optional max-height scroll wrapper class (e.g. "max-h-96"). */
  scrollClassName?: string;
}

const NUMERIC_DATA_TYPES = new Set([
  "number",
  "qty",
  "quantity",
  "currency",
  "money",
  "percent",
  "tax",
  "gstRate",
  "drCrBalance",
  "stock",
  "inventory",
  "stockLevel",
]);

function compareSortValues(
  a: string | number | boolean | null | undefined,
  b: string | number | boolean | null | undefined,
  isNumericCol = false,
): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (isNumericCol) {
    try {
      const left = new Decimal(
        String(a).replace(/,/g, "").replace(/[₹\s]/g, "") || "0",
      );
      const right = new Decimal(
        String(b).replace(/,/g, "").replace(/[₹\s]/g, "") || "0",
      );
      if (left.isFinite() && right.isFinite()) return left.comparedTo(right);
    } catch {
      // fall through to localeCompare
    }
  }
  if (typeof a === "boolean" && typeof b === "boolean") {
    return a === b ? 0 : a ? 1 : -1;
  }
  return String(a).localeCompare(String(b), "en-IN", { numeric: true });
}

/**
 * Lightweight Airtable-styled `DataTable` for detail sub-tables, modals, sheets,
 * financial statements, small master lists, settings tables, and Scout AI previews.
 *
 * Shares `DataGrid`'s exact Chalkhill contrast tokens, typed column header icons,
 * crisp cell hairlines, tabular numerals, and smart `<ReferenceCell>` redirects —
 * with ZERO localStorage persistence, column drag-reorder, Saved Views, fullscreen
 * modal state, or bulk selection chrome.
 */
export function DataTable<TData>({
  data,
  columns,
  getRowId,
  embedded = false,
  density = "comfortable",
  borderedCells = true,
  stickyHeader = false,
  searchable = false,
  searchPlaceholder = "Filter rows...",
  searchValue,
  onSearchChange,
  searchPredicate,
  headerSlot,
  onRowClick,
  rowNumbers = true,
  rowNumberOffset = 0,
  rowNumberLabel = "#",
  enableReferenceLinks = true,
  footerRow,
  loading = false,
  loadingRows = 5,
  error = null,
  onRetry,
  emptyContent,
  emptyTitle = "No records found",
  emptyDescription = "Records will appear here once added.",
  emptyIllustration,
  emptyIllustrationSize = "sm",
  emptyActionLabel,
  onEmptyAction,
  initialSort = null,
  ariaLabel,
  className,
  tableClassName,
  rowClassName,
  scrollClassName,
}: DataTableProps<TData>): React.ReactElement {
  const entityRoutes = useEntityRouteResolver();
  const [internalSearch, setInternalSearch] = React.useState("");
  const [sortState, setSortState] = React.useState<{
    id: string;
    desc: boolean;
  } | null>(
    initialSort
      ? { id: initialSort.id, desc: Boolean(initialSort.desc) }
      : null,
  );

  const activeSearch = searchValue !== undefined ? searchValue : internalSearch;
  const setSearch = React.useCallback(
    (next: string) => {
      if (searchValue === undefined) setInternalSearch(next);
      onSearchChange?.(next);
    },
    [searchValue, onSearchChange],
  );

  const filteredRows = React.useMemo(() => {
    const q = activeSearch.trim().toLowerCase();
    if (!q) return data;
    if (searchPredicate) {
      return data.filter((row) => searchPredicate(row, q));
    }
    return data.filter((row, idx) =>
      columns.some((col) => {
        if (col.sortValue) {
          const val = col.sortValue(row);
          if (val != null && String(val).toLowerCase().includes(q)) return true;
        }
        if (col.accessor) {
          const val = col.accessor(row, idx);
          if (
            (typeof val === "string" || typeof val === "number") &&
            String(val).toLowerCase().includes(q)
          ) {
            return true;
          }
        }
        return false;
      }),
    );
  }, [data, activeSearch, searchPredicate, columns]);

  const sortedRows = React.useMemo(() => {
    if (!sortState) return filteredRows;
    const col = columns.find((c) => c.id === sortState.id);
    if (!col || !col.sortable) return filteredRows;
    const getVal = (row: TData, idx: number) => {
      if (col.sortValue) return col.sortValue(row);
      const raw = col.accessor?.(row, idx);
      if (
        typeof raw === "string" ||
        typeof raw === "number" ||
        typeof raw === "boolean"
      ) {
        return raw;
      }
      return null;
    };
    const isNumericCol =
      col.align === "right" ||
      (col.dataType ? NUMERIC_DATA_TYPES.has(col.dataType) : false);
    return [...filteredRows].sort((a, b) => {
      const cmp = compareSortValues(getVal(a, 0), getVal(b, 1), isNumericCol);
      return sortState.desc ? -cmp : cmp;
    });
  }, [filteredRows, sortState, columns]);

  const toggleSort = (colId: string) => {
    setSortState((prev) => {
      if (!prev || prev.id !== colId) return { id: colId, desc: false };
      if (!prev.desc) return { id: colId, desc: true };
      return null;
    });
  };

  const hasColumnFooters = columns.some((c) => c.footer !== undefined);
  const showHeaderStrip = searchable || Boolean(headerSlot);
  const isFilteredEmpty = activeSearch.trim().length > 0;
  const isEmpty = !loading && !error && sortedRows.length === 0;

  const renderCell = (
    col: DataTableColumn<TData>,
    row: TData,
    index: number,
  ) => {
    const content = col.cell
      ? col.cell(row, index)
      : col.accessor
        ? col.accessor(row, index)
        : null;

    if (!enableReferenceLinks) return content;

    const refCfg = col.reference;
    const refId = refCfg?.getId?.(row);
    const resolvedHref =
      col.href?.(row) ??
      refCfg?.getHref?.(row, content) ??
      (refCfg && refId
        ? entityRoutes.resolveRecordHref(refCfg.entity, refId)
        : null);

    if (!resolvedHref || refCfg?.redirectEnabled === false) {
      return content;
    }

    const label =
      col.referenceLabel?.(row) ??
      refCfg?.cellLabel?.(row, content) ??
      "Open referenced record";
    const variant: ReferenceCellVariant =
      col.referenceVariant ?? refCfg?.variant ?? "chip";

    return (
      <ReferenceCell
        href={resolvedHref}
        label={label}
        variant={variant}
        isRowClickable={Boolean(onRowClick)}
        alwaysShowArrow={refCfg?.alwaysShowArrow}
        onNavigate={entityRoutes.onNavigate}
        onPrefetch={entityRoutes.onPrefetch}
        onPeek={
          refCfg?.onPeek && refId ? () => refCfg.onPeek!(row, refId) : undefined
        }
      >
        {content}
      </ReferenceCell>
    );
  };

  return (
    <div
      data-slot="data-table"
      data-embedded={embedded ? "true" : undefined}
      className={cn(
        "flex w-full min-w-0 flex-col overflow-hidden",
        !embedded && "rounded-frame bg-card shadow-container",
        className,
      )}
    >
      {showHeaderStrip && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-grid-border bg-card px-3 py-2">
          {searchable ? (
            <div className="relative min-w-44 max-w-xs flex-1">
              <SearchIcon
                className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                size="sm"
                value={activeSearch}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="ps-8"
              />
            </div>
          ) : (
            <div />
          )}
          {headerSlot && (
            <div className="flex flex-wrap items-center gap-1.5">
              {headerSlot}
            </div>
          )}
        </div>
      )}

      {error ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-2.5 px-6 py-10 text-center"
        >
          <AlertTriangleIcon
            className="size-6 text-destructive"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-0.5">
            <p className="text-sm font-medium text-foreground">
              Could not load rows
            </p>
            <p className="text-xs text-muted-foreground">{error}</p>
          </div>
          {onRetry && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              shape="control"
              onClick={onRetry}
            >
              Retry
            </Button>
          )}
        </div>
      ) : isEmpty ? (
        <div
          data-slot="data-table-empty"
          className="flex w-full min-w-0 flex-col items-center justify-center overflow-hidden px-4 py-12 text-center"
        >
          {isFilteredEmpty ? (
            <div className="flex w-full min-w-0 max-w-md flex-col items-center justify-center gap-3">
              <Illustration name="system-search-empty" size="sm" />
              <div className="flex w-full min-w-0 flex-col gap-1">
                <p className="w-full min-w-0 break-words text-sm font-semibold text-foreground">
                  No matching results
                </p>
                <p className="mx-auto w-full min-w-0 max-w-sm break-words text-xs text-muted-foreground">
                  No records matching &ldquo;{activeSearch.trim()}&rdquo;.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                shape="control"
                onClick={() => setSearch("")}
              >
                Clear filters
              </Button>
            </div>
          ) : (
            (emptyContent ?? (
              <div className="flex w-full min-w-0 max-w-md flex-col items-center justify-center gap-2.5">
                {emptyIllustration && (
                  <Illustration
                    name={emptyIllustration}
                    size={emptyIllustrationSize}
                  />
                )}
                <div className="flex w-full min-w-0 flex-col gap-0.5">
                  <p className="w-full min-w-0 break-words text-sm font-medium text-foreground">
                    {emptyTitle}
                  </p>
                  <p className="mx-auto w-full min-w-0 max-w-sm break-words text-xs text-muted-foreground">
                    {emptyDescription}
                  </p>
                </div>
                {emptyActionLabel && onEmptyAction && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    shape="control"
                    onClick={onEmptyAction}
                  >
                    {emptyActionLabel}
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className={cn("w-full overflow-x-auto", scrollClassName)}>
          <Table
            borderless
            density={density}
            borderedCells={borderedCells}
            stickyHeader={stickyHeader}
            aria-label={ariaLabel}
            className={tableClassName}
          >
            <TableHeader className={cn(stickyHeader && "sticky top-0 z-10")}>
              <TableRow className="hover:bg-transparent">
                {rowNumbers && (
                  <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                    {rowNumberLabel}
                  </TableHead>
                )}
                {columns.map((col) => {
                  const isNumeric =
                    col.align === "right" ||
                    (col.dataType
                      ? NUMERIC_DATA_TYPES.has(col.dataType)
                      : false);
                  const isCenter = col.align === "center";
                  const isSorted = sortState?.id === col.id;
                  const sortDesc = isSorted ? sortState.desc : false;
                  const headerStyle =
                    col.width !== undefined ? { width: col.width } : undefined;

                  return (
                    <TableHead
                      key={col.id}
                      style={headerStyle}
                      aria-sort={
                        col.sortable
                          ? isSorted
                            ? sortDesc
                              ? "descending"
                              : "ascending"
                            : "none"
                          : undefined
                      }
                      className={cn(
                        "group/th",
                        isNumeric && "text-right",
                        isCenter && "text-center",
                        col.headerClassName,
                      )}
                    >
                      {col.sortable ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(col.id)}
                          className={cn(
                            "inline-flex min-w-0 w-full cursor-pointer items-center gap-1.5 rounded-md text-xs font-medium text-foreground/85 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            isNumeric && "justify-end text-right",
                            isCenter && "justify-center text-center",
                          )}
                        >
                          <ColumnTypeIcon dataType={col.dataType} />
                          <span className="truncate">{col.header}</span>
                          {isSorted &&
                            (sortDesc ? (
                              <ChevronDownIcon
                                className="size-3.5 shrink-0 text-primary"
                                aria-hidden="true"
                              />
                            ) : (
                              <ChevronUpIcon
                                className="size-3.5 shrink-0 text-primary"
                                aria-hidden="true"
                              />
                            ))}
                        </button>
                      ) : (
                        <span
                          className={cn(
                            "inline-flex min-w-0 w-full items-center gap-1.5",
                            isNumeric && "justify-end",
                            isCenter && "justify-center",
                          )}
                        >
                          <ColumnTypeIcon dataType={col.dataType} />
                          <span className="truncate">{col.header}</span>
                        </span>
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            </TableHeader>

            <TableBody>
              {loading
                ? Array.from({ length: loadingRows }).map((_, rowIdx) => (
                    <TableRow
                      key={`sk-${rowIdx}`}
                      className="hover:bg-transparent"
                    >
                      {rowNumbers && (
                        <TableCell className="w-11">
                          <Skeleton className="h-4 w-5" />
                        </TableCell>
                      )}
                      {columns.map((col) => (
                        <TableCell key={col.id}>
                          <Skeleton className="h-4 w-3/4 max-w-40" />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                : sortedRows.map((row, rowIdx) => {
                    const id = getRowId(row, rowIdx);
                    return (
                      <TableRow
                        key={id}
                        onClick={onRowClick ? () => onRowClick(row) : undefined}
                        className={cn(
                          "group/row",
                          onRowClick && "cursor-pointer",
                          rowClassName?.(row, rowIdx),
                        )}
                      >
                        {rowNumbers && (
                          <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                            {rowNumberOffset + rowIdx + 1}
                          </TableCell>
                        )}
                        {columns.map((col) => {
                          const isNumeric =
                            col.align === "right" ||
                            (col.dataType
                              ? NUMERIC_DATA_TYPES.has(col.dataType)
                              : false);
                          const isCenter = col.align === "center";
                          const useTabular = col.tabularNums ?? isNumeric;

                          return (
                            <TableCell
                              key={col.id}
                              className={cn(
                                isNumeric && "text-right",
                                isCenter && "text-center",
                                useTabular && "tabular-nums",
                                col.cellClassName,
                              )}
                            >
                              {renderCell(col, row, rowIdx)}
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    );
                  })}
            </TableBody>

            {!loading &&
              sortedRows.length > 0 &&
              (hasColumnFooters || footerRow) && (
                <TableFooter>
                  {footerRow ?? (
                    <TableRow className="hover:bg-transparent">
                      {rowNumbers && <TableCell className="w-11" />}
                      {columns.map((col) => {
                        const isNumeric =
                          col.align === "right" ||
                          (col.dataType
                            ? NUMERIC_DATA_TYPES.has(col.dataType)
                            : false);
                        return (
                          <TableCell
                            key={col.id}
                            className={cn(
                              "text-xs font-semibold text-foreground",
                              isNumeric && "text-right tabular-nums",
                            )}
                          >
                            {col.footer ?? null}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  )}
                </TableFooter>
              )}
          </Table>
        </div>
      )}
    </div>
  );
}
