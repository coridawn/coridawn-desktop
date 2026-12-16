"use client";

import type { ReactNode } from "react";
import { useMemo } from "react";
import type { RowData } from "@tanstack/react-table";
import {
  DataGrid,
  type DataGridColumnDef,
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
}

/**
 * Shared operational index DataGrid wrapper backed by the unified
 * `@coridawn/ui` DataGrid engine.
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
        showToolbar={false}
        showPagination={paginate && data.length > 0}
        density="comfortable"
        features={{
          sorting: true,
          multiSort: true,
          columnResizing: true,
          columnPinning: false,
          columnReordering: false,
          columnVisibility: false,
          globalSearch: false,
          columnFilters: false,
          densityControl: false,
          pagination: paginate,
          contextMenu: true,
          export: false,
          virtualize: "auto",
          mobileCardView: true,
        }}
      />
    </div>
  );
}
