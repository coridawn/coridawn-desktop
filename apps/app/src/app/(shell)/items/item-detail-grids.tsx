"use client";

import { useMemo, useRef } from "react";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type { StockLevel } from "@coridawn/contracts";
import type { BatchExpiryRow, ItemMovementRow } from "@coridawn/services/stock";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import { Money } from "@coridawn/ui/components/ui/money";
import { Quantity } from "@coridawn/ui/components/ui/quantity";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import { DataGridPagination } from "@coridawn/ui/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@coridawn/ui/components/reui/data-grid/data-grid-table";
import {
  MiddleTruncate,
  SurfaceTable,
  useResponsiveColumnVisibility,
  type ColumnPriority,
} from "@coridawn/ui/components/patterns/surface";
import { ArrowRightIcon } from "@coridawn/ui/components/ui/icons";
import Link from "next/link";
import { compareDecimalValues } from "@/lib/data-grid-state";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";

export const KIND_LABEL: Record<string, string> = {
  document: "Entry",
  opening: "Opening stock",
  transfer: "Transfer",
  count: "Stock count",
};

const GODOWN_PRIORITIES: Record<string, ColumnPriority> = {
  godown: "high",
  quantity: "high",
  valuationRate: "medium",
  value: "high",
};

export function GodownStockGrid({
  levels,
  decimalPlaces,
  unitSymbol,
}: {
  levels: StockLevel[];
  decimalPlaces?: number;
  unitSymbol?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const columnVisibility = useResponsiveColumnVisibility(
    containerRef,
    GODOWN_PRIORITIES,
    { hideLowBelowPx: 560, hideMediumBelowPx: 420 },
  );

  const columns = useMemo<ColumnDef<DataGridFeatures, StockLevel, unknown>[]>(
    () => [
      {
        id: "godown",
        accessorFn: (row) => row.godownName ?? "Primary",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Godown" />
        ),
        cell: ({ row }) => (
          <MiddleTruncate text={row.original.godownName ?? "Primary"} />
        ),
      },
      {
        accessorKey: "quantity",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Quantity" />
        ),
        cell: ({ row }) => (
          <Quantity
            decimals={decimalPlaces}
            showUnit
            unit={unitSymbol}
            value={row.original.quantity}
          />
        ),
        sortFn: compareDecimalValues,
        meta: {
          headerClassName: "text-right tabular-nums whitespace-nowrap",
          cellClassName: "text-right tabular-nums whitespace-nowrap",
        },
      },
      {
        accessorKey: "valuationRate",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Average rate" />
        ),
        cell: ({ row }) => <Money tabular value={row.original.valuationRate} />,
        sortFn: compareDecimalValues,
        meta: {
          headerClassName: "text-right tabular-nums whitespace-nowrap",
          cellClassName: "text-right tabular-nums whitespace-nowrap",
        },
      },
      {
        accessorKey: "value",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Value" />
        ),
        cell: ({ row }) => <Money tabular value={row.original.value} />,
        sortFn: compareDecimalValues,
        meta: {
          headerClassName: "text-right tabular-nums whitespace-nowrap",
          cellClassName: "text-right tabular-nums whitespace-nowrap",
        },
      },
    ],
    [decimalPlaces, unitSymbol],
  );
  const table = useTable({
    features: dataGridFeatures,
    data: levels,
    columns,
    getRowId: (row) => row.godownId ?? "primary",
    state: { columnVisibility },
  });

  return (
    <SurfaceTable ref={containerRef}>
      <DataGrid
        table={table}
        recordCount={levels.length}
        emptyMessage="Nothing in stock for this item."
        tableLayout={{
          ...RECORD_TABLE_LAYOUT,
          width: "auto",
          cellBorder: false,
          headerSticky: false,
          columnsVisibility: false,
          columnsResizable: false,
        }}
      >
        <DataGridContainer>
          <DataGridScrollArea>
            <DataGridTable />
          </DataGridScrollArea>
        </DataGridContainer>
        <DataGridPagination className="border-t border-border px-3.5" />
      </DataGrid>
    </SurfaceTable>
  );
}

const MOVEMENT_PRIORITIES: Record<string, ColumnPriority> = {
  occurredOn: "high",
  source: "high",
  godown: "medium",
  in: "high",
  out: "high",
  rate: "low",
  runningQuantity: "low",
  runningValue: "high",
};

export function ItemMovementGrid({
  movements,
  decimalPlaces,
  unitSymbol,
}: {
  movements: ItemMovementRow[];
  decimalPlaces?: number;
  unitSymbol?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const columnVisibility = useResponsiveColumnVisibility(
    containerRef,
    MOVEMENT_PRIORITIES,
    { hideLowBelowPx: 740, hideMediumBelowPx: 560 },
  );

  const columns = useMemo<
    ColumnDef<DataGridFeatures, ItemMovementRow, unknown>[]
  >(
    () => [
      {
        accessorKey: "occurredOn",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Date" />
        ),
        cell: ({ row }) => (
          <span className="whitespace-nowrap tabular-nums">
            <DateText value={row.original.occurredOn} />
          </span>
        ),
      },
      {
        id: "source",
        accessorFn: (row) =>
          row.displayLabel ||
          row.grnNumber ||
          row.voucherNumber ||
          row.poNumber ||
          KIND_LABEL[row.kind] ||
          row.kind,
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
          const secondaryParts: string[] = [];
          if (r.referenceNote) secondaryParts.push(r.referenceNote);

          return (
            <div className="flex flex-col gap-0.5 text-xs">
              <div className="flex items-center gap-1.5">
                {r.grnId ? (
                  <Link
                    className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-foreground hover:underline"
                    href={`/purchases/grn/${r.grnId}`}
                  >
                    {primaryLabel}
                    <ArrowRightIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0"
                    />
                  </Link>
                ) : r.voucherId ? (
                  <Link
                    className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-foreground hover:underline"
                    href={`/vouchers/${r.voucherId}`}
                  >
                    {primaryLabel}
                    <ArrowRightIcon
                      aria-hidden="true"
                      className="size-3.5 shrink-0"
                    />
                  </Link>
                ) : (
                  <span className="whitespace-nowrap font-medium text-foreground">
                    {primaryLabel}
                  </span>
                )}
              </div>
              {(r.purchaseOrderId && r.poNumber) ||
              secondaryParts.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {r.purchaseOrderId && r.poNumber ? (
                    <Link
                      className="whitespace-nowrap font-medium text-primary hover:underline"
                      href={`/purchases/orders/${r.purchaseOrderId}`}
                    >
                      PO {r.poNumber}
                    </Link>
                  ) : null}
                  {secondaryParts.length > 0 ? (
                    <span className="text-muted-foreground">
                      {secondaryParts.join(" · ")}
                    </span>
                  ) : null}
                </div>
              ) : null}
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
        cell: ({ row }) => (
          <MiddleTruncate text={row.original.godownName ?? "Primary"} />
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
            <Quantity
              decimals={decimalPlaces}
              showUnit={false}
              unit={unitSymbol}
              value={row.original.quantity}
            />
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
        sortFn: compareDecimalValues,
        meta: {
          headerClassName: "text-right tabular-nums whitespace-nowrap",
          cellClassName: "text-right tabular-nums whitespace-nowrap",
        },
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
            <Quantity
              decimals={decimalPlaces}
              showUnit={false}
              unit={unitSymbol}
              value={row.original.quantity}
            />
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
        sortFn: compareDecimalValues,
        meta: {
          headerClassName: "text-right tabular-nums whitespace-nowrap",
          cellClassName: "text-right tabular-nums whitespace-nowrap",
        },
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
        meta: {
          headerClassName: "text-right tabular-nums whitespace-nowrap",
          cellClassName: "text-right tabular-nums whitespace-nowrap",
        },
      },
      {
        accessorKey: "runningQuantity",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Balance" />
        ),
        cell: ({ row }) => (
          <Quantity
            decimals={decimalPlaces}
            showUnit={false}
            unit={unitSymbol}
            value={row.original.runningQuantity}
          />
        ),
        sortFn: compareDecimalValues,
        meta: {
          headerClassName: "text-right tabular-nums whitespace-nowrap",
          cellClassName: "text-right tabular-nums whitespace-nowrap",
        },
      },
      {
        accessorKey: "runningValue",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Value" />
        ),
        cell: ({ row }) => <Money tabular value={row.original.runningValue} />,
        sortFn: compareDecimalValues,
        meta: {
          headerClassName: "text-right tabular-nums whitespace-nowrap",
          cellClassName: "text-right tabular-nums whitespace-nowrap",
        },
      },
    ],
    [decimalPlaces, unitSymbol],
  );
  const table = useTable({
    features: dataGridFeatures,
    data: movements,
    columns,
    getRowId: (row) => row.id,
    state: { columnVisibility },
  });

  return (
    <SurfaceTable ref={containerRef}>
      <DataGrid
        table={table}
        recordCount={movements.length}
        emptyMessage="No movements yet. Stock appears here once an entry, a count or a transfer touches this item."
        tableLayout={{
          ...RECORD_TABLE_LAYOUT,
          width: "auto",
          cellBorder: false,
          headerSticky: false,
          columnsVisibility: false,
          columnsResizable: false,
        }}
      >
        <DataGridContainer>
          <DataGridScrollArea>
            <DataGridTable />
          </DataGridScrollArea>
        </DataGridContainer>
        <DataGridPagination className="border-t border-border px-3.5" />
      </DataGrid>
    </SurfaceTable>
  );
}

const BATCH_PRIORITIES: Record<string, ColumnPriority> = {
  branch: "low",
  godown: "medium",
  batch: "high",
  manufacturingDate: "low",
  expiryDate: "medium",
  quantity: "high",
  value: "high",
  status: "high",
};

export function ItemBatchGrid({
  batches,
  decimalPlaces,
}: {
  batches: BatchExpiryRow[];
  decimalPlaces?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const columnVisibility = useResponsiveColumnVisibility(
    containerRef,
    BATCH_PRIORITIES,
    { hideLowBelowPx: 700, hideMediumBelowPx: 500 },
  );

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
        cell: ({ row }) => (
          <MiddleTruncate text={row.original.branchLabel ?? "Main Branch"} />
        ),
      },
      {
        id: "godown",
        accessorFn: (row) => row.godownName ?? "Primary",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Godown" />
        ),
        cell: ({ row }) => (
          <MiddleTruncate text={row.original.godownName ?? "Primary"} />
        ),
      },
      {
        id: "batch",
        accessorFn: (row) => row.batchName ?? "Unassigned",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Batch" />
        ),
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-medium tabular-nums">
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
            <span className="whitespace-nowrap tabular-nums">
              <DateText value={row.original.manufacturingDate} />
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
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
            <span className="whitespace-nowrap tabular-nums">
              <DateText value={row.original.expiryDate} />
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
      {
        accessorKey: "quantity",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Remaining qty" />
        ),
        cell: ({ row }) => (
          <Quantity
            decimals={decimalPlaces}
            showUnit
            unit={row.original.unitSymbol ?? undefined}
            value={row.original.quantity}
          />
        ),
        sortFn: compareDecimalValues,
        meta: {
          headerClassName: "text-right tabular-nums whitespace-nowrap",
          cellClassName: "text-right tabular-nums whitespace-nowrap",
        },
      },
      {
        accessorKey: "value",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Value" />
        ),
        cell: ({ row }) => <Money tabular value={row.original.value} />,
        sortFn: compareDecimalValues,
        meta: {
          headerClassName: "text-right tabular-nums whitespace-nowrap",
          cellClassName: "text-right tabular-nums whitespace-nowrap",
        },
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
    [decimalPlaces],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: batches,
    columns,
    getRowId: (row, idx) =>
      `${row.stockItemId}-${row.godownId ?? "none"}-${row.batchName ?? "none"}-${idx}`,
    state: { columnVisibility },
  });

  return (
    <SurfaceTable ref={containerRef}>
      <DataGrid
        table={table}
        recordCount={batches.length}
        emptyMessage="No batch balances recorded for this item."
        tableLayout={{
          ...RECORD_TABLE_LAYOUT,
          width: "auto",
          cellBorder: false,
          headerSticky: false,
          columnsVisibility: false,
          columnsResizable: false,
        }}
      >
        <DataGridContainer>
          <DataGridScrollArea>
            <DataGridTable />
          </DataGridScrollArea>
        </DataGridContainer>
        <DataGridPagination className="border-t border-border px-3.5" />
      </DataGrid>
    </SurfaceTable>
  );
}
