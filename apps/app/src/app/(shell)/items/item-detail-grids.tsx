"use client";

import { useMemo } from "react";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type { StockLevel } from "@indisoftpro/contracts";
import type {
  BatchExpiryRow,
  ItemMovementRow,
} from "@indisoftpro/services/stock";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { Quantity } from "@indisoftpro/ui/components/ui/quantity";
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
import { ArrowRightIcon } from "@indisoftpro/ui/components/ui/icons";
import Link from "next/link";
import { compareDecimalValues } from "@/lib/data-grid-state";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";

export const KIND_LABEL: Record<string, string> = {
  document: "Entry",
  opening: "Opening stock",
  transfer: "Transfer",
  count: "Stock count",
};

export function GodownStockGrid({ levels }: { levels: StockLevel[] }) {
  const columns = useMemo<ColumnDef<DataGridFeatures, StockLevel, unknown>[]>(
    () => [
      {
        id: "godown",
        accessorFn: (row) => row.godownName ?? "Primary",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Godown" />
        ),
      },
      {
        accessorKey: "quantity",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Quantity" />
        ),
        cell: ({ row }) => (
          <Quantity decimals={4} showUnit value={row.original.quantity} />
        ),
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        accessorKey: "valuationRate",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Average rate" />
        ),
        cell: ({ row }) => <Money tabular value={row.original.valuationRate} />,
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        accessorKey: "value",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Value" />
        ),
        cell: ({ row }) => <Money tabular value={row.original.value} />,
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
    ],
    [],
  );
  const table = useTable({
    features: dataGridFeatures,
    data: levels,
    columns,
    getRowId: (row) => row.godownId ?? "primary",
  });

  return (
    <DataGrid
      table={table}
      recordCount={levels.length}
      emptyMessage="Nothing in stock for this item."
      tableLayout={{
        ...RECORD_TABLE_LAYOUT,
        columnsVisibility: false,
        columnsResizable: true,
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

export function ItemMovementGrid({
  movements,
}: {
  movements: ItemMovementRow[];
}) {
  const columns = useMemo<
    ColumnDef<DataGridFeatures, ItemMovementRow, unknown>[]
  >(
    () => [
      {
        accessorKey: "occurredOn",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Date" />
        ),
        cell: ({ row }) => <DateText value={row.original.occurredOn} />,
      },
      {
        id: "source",
        accessorFn: (row) => KIND_LABEL[row.kind] ?? row.kind,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Source" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const primaryLabel =
            r.displayLabel ||
            r.grnNumber ||
            r.voucherNumber ||
            r.poNumber ||
            KIND_LABEL[r.kind] ||
            r.kind;
          return (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {r.grnId ? (
                <Link
                  className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
                  href={`/purchases/grn/${r.grnId}`}
                >
                  {primaryLabel}
                  <ArrowRightIcon aria-hidden="true" className="size-3.5" />
                </Link>
              ) : r.voucherId ? (
                <Link
                  className="inline-flex items-center gap-1 font-medium text-foreground hover:underline"
                  href={`/vouchers/${r.voucherId}`}
                >
                  {primaryLabel}
                  <ArrowRightIcon aria-hidden="true" className="size-3.5" />
                </Link>
              ) : (
                <span className="font-medium text-foreground">
                  {primaryLabel}
                </span>
              )}
              {r.purchaseOrderId && r.poNumber && (
                <Link
                  className="font-medium text-primary hover:underline"
                  href={`/purchases/orders/${r.purchaseOrderId}`}
                >
                  [{r.poNumber}]
                </Link>
              )}
              {r.referenceNote && (
                <span className="text-muted-foreground">
                  · {r.referenceNote}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "godown",
        accessorFn: (row) => row.godownName ?? "Primary",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Godown" />
        ),
      },
      {
        id: "in",
        accessorFn: (row) =>
          row.direction === "in" ? row.quantity : undefined,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="In" />
        ),
        cell: ({ row }) =>
          row.original.direction === "in" ? (
            <Quantity decimals={4} value={row.original.quantity} />
          ) : (
            "—"
          ),
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        id: "out",
        accessorFn: (row) =>
          row.direction === "out" ? row.quantity : undefined,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Out" />
        ),
        cell: ({ row }) =>
          row.original.direction === "out" ? (
            <Quantity decimals={4} value={row.original.quantity} />
          ) : (
            "—"
          ),
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        accessorKey: "rate",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Rate" />
        ),
        cell: ({ row }) => (
          <Money decimals={4} tabular value={row.original.rate} />
        ),
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        accessorKey: "runningQuantity",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Balance" />
        ),
        cell: ({ row }) => (
          <Quantity decimals={4} value={row.original.runningQuantity} />
        ),
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        accessorKey: "runningValue",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Value" />
        ),
        cell: ({ row }) => <Money tabular value={row.original.runningValue} />,
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
    ],
    [],
  );
  const table = useTable({
    features: dataGridFeatures,
    data: movements,
    columns,
    getRowId: (row) => row.id,
  });

  return (
    <DataGrid
      table={table}
      recordCount={movements.length}
      emptyMessage="No movements yet. Stock appears here once an entry, a count or a transfer touches this item."
      tableLayout={{
        ...RECORD_TABLE_LAYOUT,
        columnsVisibility: false,
        columnsResizable: true,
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

export function ItemBatchGrid({ batches }: { batches: BatchExpiryRow[] }) {
  const columns = useMemo<
    ColumnDef<DataGridFeatures, BatchExpiryRow, unknown>[]
  >(
    () => [
      {
        id: "branch",
        accessorFn: (row) => row.branchLabel ?? "Main Branch",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Branch" />
        ),
      },
      {
        id: "godown",
        accessorFn: (row) => row.godownName ?? "Primary",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Godown" />
        ),
      },
      {
        id: "batch",
        accessorFn: (row) => row.batchName ?? "Unassigned",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Batch" />
        ),
        cell: ({ row }) => (
          <span className="tabular-nums font-medium">
            {row.original.batchName ?? "Unassigned"}
          </span>
        ),
      },
      {
        id: "manufacturingDate",
        accessorFn: (row) => row.manufacturingDate ?? "",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Mfg date" />
        ),
        cell: ({ row }) =>
          row.original.manufacturingDate ? (
            <DateText value={row.original.manufacturingDate} />
          ) : (
            "—"
          ),
      },
      {
        id: "expiryDate",
        accessorFn: (row) => row.expiryDate ?? "",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Expiry date" />
        ),
        cell: ({ row }) =>
          row.original.expiryDate ? (
            <DateText value={row.original.expiryDate} />
          ) : (
            "—"
          ),
      },
      {
        accessorKey: "quantity",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Remaining qty" />
        ),
        cell: ({ row }) => (
          <Quantity
            decimals={4}
            showUnit
            unit={row.original.unitSymbol ?? undefined}
            value={row.original.quantity}
          />
        ),
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        accessorKey: "value",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Value" />
        ),
        cell: ({ row }) => <Money tabular value={row.original.value} />,
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        id: "status",
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Status" />
        ),
        cell: ({ row }) => {
          const s = row.original.status;
          if (s === "expired") {
            return <Badge variant="destructive-light">Expired</Badge>;
          }
          if (s === "expiring_soon") {
            return (
              <Badge variant="warning-light">
                Expiring in {row.original.daysToExpiry}d
              </Badge>
            );
          }
          if (s === "active") {
            return <Badge variant="success-light">Healthy</Badge>;
          }
          return <Badge variant="secondary">No expiry</Badge>;
        },
      },
    ],
    [],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: batches,
    columns,
    getRowId: (row, idx) =>
      `${row.stockItemId}-${row.godownId ?? "none"}-${row.batchName ?? "none"}-${idx}`,
  });

  return (
    <DataGrid
      table={table}
      recordCount={batches.length}
      emptyMessage="No active batch or expiry balances for this item."
      tableLayout={{
        ...RECORD_TABLE_LAYOUT,
        columnsVisibility: false,
        columnsResizable: true,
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
