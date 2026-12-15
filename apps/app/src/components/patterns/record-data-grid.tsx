"use client";

import type { ReactNode } from "react";
import { useMemo } from "react";
import type { ColumnDef, RowData } from "@tanstack/react-table";
import type { DataGridFeatures as ReuiDataGridFeatures } from "@coridawn/ui/components/reui/data-grid/data-grid";
import {
  DataGrid,
  type DataGridColumnDef,
} from "@coridawn/ui/components/data-grid";

export interface RecordDataGridProps<TData extends RowData> {
  data: TData[];
  columns: ColumnDef<ReuiDataGridFeatures, TData, unknown>[];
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
        const anyCol = col as unknown as Record<string, unknown>;
        const id =
          typeof anyCol.id === "string"
            ? anyCol.id
            : typeof anyCol.accessorKey === "string"
              ? anyCol.accessorKey
              : `col_${idx}`;
        return {
          ...(col as unknown as DataGridColumnDef<TData>),
          id,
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
