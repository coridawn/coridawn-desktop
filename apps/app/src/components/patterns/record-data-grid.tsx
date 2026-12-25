"use client";

import type { ReactNode } from "react";
import { useMemo } from "react";
import type { RowData } from "@tanstack/react-table";
import {
  DataGrid,
  type DataGridColumnDef,
  type DataGridFeatures,
} from "@coridawn/ui/components/data-grid";

export interface RecordDataGridProps<TData extends RowData> {
  data: TData[];
  columns: DataGridColumnDef<TData>[];
  getRowId: (row: TData, index: number) => string;
  emptyMessage?: ReactNode;
  isLoading?: boolean;
  onRowClick?: (row: TData) => void;
  paginate?: boolean;
  className?: string;
  /** Toolbar defaults ON so every RecordDataGrid exposes search, filters, columns, density, and export. */
  showToolbar?: boolean;
  features?: DataGridFeatures;
  viewStorageKey?: string;
  exportFileName?: string;
}

/**
 * Shared operational index DataGrid wrapper backed by the unified
 * `@coridawn/ui` DataGrid engine with full search, filtering, column chooser,
 * density control, and CSV/Excel export enabled by default.
 */
export function RecordDataGrid<TData extends RowData>({
  data,
  columns,
  getRowId,
  emptyMessage,
  isLoading = false,
  onRowClick,
  paginate = false,
  className,
  showToolbar = true,
  features,
  viewStorageKey,
  exportFileName,
}: RecordDataGridProps<TData>) {
  const unifiedColumns = useMemo<DataGridColumnDef<TData>[]>(
    () =>
      columns.map((col, idx) => {
        const id =
          typeof col.id === "string"
            ? col.id
            : typeof col.accessorKey === "string"
              ? col.accessorKey
              : `col_${idx}`;
        const headerClass = col.meta?.headerClassName ?? "";
        const rightAlign = Boolean(
          col.rightAlign ||
            col.meta?.rightAlign ||
            /\btext-right\b/.test(headerClass),
        );
        const label =
          col.label ??
          col.meta?.label ??
          col.meta?.headerTitle ??
          (typeof col.header === "string" ? col.header : id);
        return {
          ...col,
          id,
          label,
          rightAlign: rightAlign || undefined,
          meta: {
            ...col.meta,
            label,
            rightAlign: rightAlign || undefined,
          },
        };
      }),
    [columns],
  );

  return (
    <div className="flex flex-col gap-2">
      {!isLoading && (
        <p
          data-slot="record-data-grid-count"
          aria-live="polite"
          aria-atomic="true"
          className="text-xs text-muted-foreground"
        >
          <span className="font-medium tabular-nums text-foreground">
            {data.length.toLocaleString()}
          </span>{" "}
          {data.length === 1 ? "record" : "records"}
        </p>
      )}
      <DataGrid
        data={data}
        columns={unifiedColumns}
        getRowId={getRowId}
        loading={isLoading}
        emptyContent={emptyMessage}
        onRowClick={onRowClick}
        className={className}
        showToolbar={showToolbar}
        viewStorageKey={viewStorageKey}
        exportFileName={exportFileName}
        showPagination={paginate && data.length > 0}
        density="comfortable"
        features={{
          sorting: true,
          multiSort: true,
          columnResizing: true,
          columnPinning: true,
          columnReordering: false,
          columnVisibility: true,
          globalSearch: true,
          columnFilters: true,
          filterBuilder: true,
          densityControl: true,
          pagination: paginate,
          contextMenu: true,
          export: true,
          virtualize: "auto",
          mobileCardView: true,
          ...features,
        }}
      />
    </div>
  );
}
