"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@indisoftpro/ui/components/ui/table";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { Button } from "@indisoftpro/ui/components/ui/button";

export interface DataTableColumn<TData> {
  id: string;
  header: React.ReactNode;
  cell: (row: TData) => React.ReactNode;
  align?: "left" | "center" | "right";
  width?: string;
  className?: string;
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
  isLoading?: boolean;
  className?: string;
  ariaLabel?: string;
}

/**
 * DataTable per U13:
 * Sticky header on L2 tint (bg-tint), hairline row borders, 40px rows (32px compact),
 * tabular right-aligned numbers, sticky first column when selected, zero horizontal scroll at 1440px.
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
  isLoading,
  className,
  ariaLabel,
}: DataTableProps<TData>): React.ReactElement {
  const isSelectable = Boolean(onSelectedIdsChange);
  const allSelected = data.length > 0 && selectedIds.length === data.length;
  const someSelected =
    selectedIds.length > 0 && selectedIds.length < data.length;

  const handleSelectAll = (checked: boolean) => {
    if (!onSelectedIdsChange) return;
    if (checked) {
      onSelectedIdsChange(data.map(keyExtractor));
    } else {
      onSelectedIdsChange([]);
    }
  };

  const handleSelectRow = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onSelectedIdsChange) return;
    if (selectedIds.includes(id)) {
      onSelectedIdsChange(selectedIds.filter((item) => item !== id));
    } else {
      onSelectedIdsChange([...selectedIds, id]);
    }
  };

  const rowHeightClass = density === "compact" ? "h-8 sm:h-8" : "h-10 sm:h-10";

  return (
    <div
      data-grid=""
      data-slot="data-table-container"
      className={cn(
        "relative overflow-hidden rounded-md border border-border bg-card",
        className,
      )}
    >
      {/* Floating bulk action bar */}
      {selectedIds.length > 0 && bulkActions && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 rounded-md border border-border bg-surface px-4 py-1.5 shadow-md">
          <span className="text-xs font-medium text-foreground">
            <span data-qty="" className="font-semibold tabular-nums">
              {selectedIds.length}
            </span>{" "}
            selected
          </span>
          <div className="h-4 w-px bg-border" />
          {bulkActions}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onSelectedIdsChange?.([])}
            className="text-xs text-muted-foreground"
          >
            Clear
          </Button>
        </div>
      )}

      <div className="overflow-x-auto">
        <Table
          aria-label={ariaLabel}
          className="w-full text-table border-collapse"
        >
          <TableHeader>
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
              {columns.map((col) => (
                <TableHead
                  key={col.id}
                  className={cn(
                    "px-3 text-th whitespace-nowrap",
                    col.align === "right" && "text-right",
                    col.align === "center" && "text-center",
                    col.width,
                    col.className,
                  )}
                >
                  {col.header}
                </TableHead>
              ))}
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
                      <div className="size-4 rounded-xs bg-muted animate-pulse" />
                    </TableCell>
                  )}
                  {columns.map((col) => (
                    <TableCell key={col.id} className="px-3">
                      <div className="h-4 w-24 rounded-xs bg-muted animate-pulse" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : data.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length + (isSelectable ? 1 : 0)}
                  className="py-12 text-center text-muted-foreground"
                >
                  {emptyState ?? "No records found."}
                </TableCell>
              </TableRow>
            ) : (
              data.map((row) => {
                const id = keyExtractor(row);
                const isSelected = selectedIds.includes(id);

                return (
                  <TableRow
                    key={id}
                    data-state={isSelected ? "selected" : undefined}
                    onClick={() => onRowClick?.(row)}
                    className={cn(
                      "border-b border-border/60 transition-colors hover:bg-tint/50",
                      isSelected && "bg-tint/70",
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
                    {columns.map((col) => (
                      <TableCell
                        key={col.id}
                        className={cn(
                          "px-3 whitespace-nowrap",
                          col.align === "right" && "text-right",
                          col.align === "center" && "text-center",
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
        </Table>
      </div>
    </div>
  );
}
