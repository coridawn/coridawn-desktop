"use client";

import { useMemo } from "react";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type { ActivityRow } from "@indisoftpro/services/automation";
import { formatDate } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { DataGridPagination } from "@indisoftpro/ui/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";

function actionVariant(
  action: string,
): "success-light" | "info-light" | "warning-light" | "outline" {
  if (action === "create") return "success-light";
  if (action === "update") return "info-light";
  if (action === "delete") return "warning-light";
  return "outline";
}

export function ActivityGrid({ rows }: { rows: ActivityRow[] }) {
  const columns = useMemo<ColumnDef<DataGridFeatures, ActivityRow, unknown>[]>(
    () => [
      {
        accessorKey: "createdAt",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="When" />
        ),
        cell: ({ row }) => formatDate(row.original.createdAt),
      },
      {
        accessorKey: "action",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Action" />
        ),
        cell: ({ row }) => (
          <Badge variant={actionVariant(row.original.action)}>
            {row.original.action}
          </Badge>
        ),
      },
      {
        accessorKey: "entityType",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="What" />
        ),
      },
      {
        accessorKey: "entityId",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Reference" />
        ),
        cell: ({ row }) => (
          <span className="tabular-nums text-xs text-muted-foreground">
            {row.original.entityId.slice(0, 8)}
          </span>
        ),
      },
      {
        id: "changes",
        header: "Details",
        enableSorting: false,
        cell: ({ row }) => (
          <details>
            <summary className="cursor-pointer text-xs text-muted-foreground">
              Show
            </summary>
            <pre className="mt-1 whitespace-pre-wrap break-words rounded-sm bg-muted/50 p-2 text-xs">
              {JSON.stringify(row.original.changes, null, 2)}
            </pre>
          </details>
        ),
      },
    ],
    [],
  );
  const table = useTable({
    features: dataGridFeatures,
    data: rows,
    columns,
    getRowId: (row) => row.id,
  });

  return (
    <DataGrid
      table={table}
      recordCount={rows.length}
      emptyMessage="No changes match these filters. Clear them to see everything."
      tableLayout={{
        ...RECORD_TABLE_LAYOUT,
        columnsResizable: true,
        columnsVisibility: false,
      }}
    >
      <DataGridContainer>
        <DataGridScrollArea>
          <DataGridTable />
        </DataGridScrollArea>
      </DataGridContainer>
      <div className="border-t border-border px-3.5">
        <DataGridPagination />
      </div>
    </DataGrid>
  );
}
