"use client";

import type { ReactNode } from "react";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridPagination } from "@indisoftpro/ui/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";

export interface RecordDataGridProps<TData extends object> {
  data: TData[];
  columns: ColumnDef<DataGridFeatures, TData, unknown>[];
  getRowId: (row: TData, index: number) => string;
  emptyMessage?: ReactNode;
  isLoading?: boolean;
  onRowClick?: (row: TData) => void;
  paginate?: boolean;
  className?: string;
}

/**
 * Shared ReUI DataGrid wrapper for operational index tables, compliance
 * registers, and summary lists across the application.
 */
export function RecordDataGrid<TData extends object>({
  data,
  columns,
  getRowId,
  emptyMessage,
  isLoading = false,
  onRowClick,
  paginate = false,
  className,
}: RecordDataGridProps<TData>) {
  const table = useTable({
    features: dataGridFeatures,
    data,
    columns,
    getRowId: (row, index) => getRowId(row, index),
    manualPagination: !paginate,
  });

  return (
    <DataGrid
      table={table}
      recordCount={data.length}
      isLoading={isLoading}
      emptyMessage={emptyMessage}
      onRowClick={onRowClick}
      className={className}
      tableLayout={{
        ...RECORD_TABLE_LAYOUT,
        columnsResizable: false,
        columnsVisibility: false,
      }}
    >
      <DataGridContainer>
        <DataGridScrollArea>
          <DataGridTable />
        </DataGridScrollArea>
        {paginate && data.length > 0 && <DataGridPagination />}
      </DataGridContainer>
    </DataGrid>
  );
}
