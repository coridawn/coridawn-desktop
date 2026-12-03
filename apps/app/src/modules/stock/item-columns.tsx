"use client";
"use no memo";

import Link from "next/link";
import Decimal from "decimal.js";
import type { ColumnDef } from "@tanstack/react-table";
import type { StockItemRow } from "@indisoftpro/services/stock";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { Quantity } from "@indisoftpro/ui/components/ui/quantity";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import { MoreHorizontalIcon } from "@indisoftpro/ui/components/ui/icons";
import {
  Menu,
  MenuTrigger,
  MenuPortal,
  MenuPopup,
  MenuItem,
} from "@indisoftpro/ui/components/ui/menu";
import type { DataGridFeatures } from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import {
  DataGridTableRowSelect,
  DataGridTableRowSelectAll,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { isServiceItem, isLowStock, isOutOfStock } from "./item-predicates";

export interface ItemColumnConfig {
  id: string;
  label: string;
  size: number;
  minSize?: number;
  maxSize?: number;
  align?: "left" | "right";
  sortable: boolean;
  hideable: boolean;
  fillWidth?: boolean;
}

export const ITEM_COLUMN_CONFIG: readonly ItemColumnConfig[] = [
  {
    id: "name",
    label: "Item",
    size: 220,
    minSize: 180,
    sortable: true,
    hideable: false,
    fillWidth: true,
  },
  {
    id: "type",
    label: "Type",
    size: 82,
    minSize: 76,
    maxSize: 110,
    sortable: true,
    hideable: true,
  },
  {
    id: "stock",
    label: "In stock",
    size: 158,
    minSize: 145,
    maxSize: 200,
    sortable: true,
    hideable: true,
  },
  {
    id: "selling",
    label: "Sale price",
    size: 108,
    minSize: 96,
    maxSize: 130,
    align: "right",
    sortable: true,
    hideable: true,
  },
  {
    id: "opening",
    label: "Stock value",
    size: 118,
    minSize: 104,
    maxSize: 140,
    align: "right",
    sortable: true,
    hideable: true,
  },
  {
    id: "hsn",
    label: "Tax / HSN",
    size: 112,
    minSize: 96,
    maxSize: 140,
    sortable: true,
    hideable: true,
  },
  {
    id: "status",
    label: "Status",
    size: 88,
    minSize: 80,
    maxSize: 110,
    sortable: true,
    hideable: true,
  },
] as const;

export const DEFAULT_COLUMN_ORDER: string[] = [
  ...ITEM_COLUMN_CONFIG.map((c) => c.id),
  "actions",
];

export const SORTABLE_COLUMNS = ITEM_COLUMN_CONFIG.filter(
  (c) => c.sortable,
).map((c) => ({ id: c.id, label: c.label }));

export const COLUMN_LABELS: Record<string, string> = Object.fromEntries(
  ITEM_COLUMN_CONFIG.map((c) => [c.id, c.label]),
);

export function buildItemColumns({
  canWrite,
  openEdit,
  toggleActive,
  setConfirm,
}: {
  canWrite: boolean;
  openEdit: (item: StockItemRow) => void;
  toggleActive: (item: StockItemRow) => void;
  setConfirm: (item: StockItemRow) => void;
}): ColumnDef<DataGridFeatures, StockItemRow, unknown>[] {
  return [
    {
      id: "__select",
      header: () => <DataGridTableRowSelectAll />,
      cell: ({ row }) => <DataGridTableRowSelect row={row} />,
      enableSorting: false,
      enableHiding: false,
      enableResizing: false,
      enablePinning: true,
      size: 44,
      minSize: 44,
      maxSize: 44,
      meta: {
        skeleton: <Skeleton className="size-4 rounded" />,
      },
    },
    {
      id: "name",
      accessorFn: (item) => item.name,
      header: ({ column }) => (
        <DataGridColumnHeader column={column} title="Item" />
      ),
      cell: ({ row }) => {
        const item = row.original;
        return (
          <div className="flex flex-col min-w-0 py-0.5">
            <Link
              className="font-medium text-foreground hover:underline text-sm truncate"
              href={`/items/${item.id}`}
              title={item.name}
              onClick={(e) => e.stopPropagation()}
            >
              {item.name}
            </Link>
            {item.alias ? (
              <span
                className="text-xs text-text-secondary truncate"
                title={item.alias}
              >
                {item.alias}
              </span>
            ) : null}
          </div>
        );
      },
      sortFn: "alphanumeric",
      sortUndefined: "last",
      enablePinning: true,
      size: 220,
      minSize: 180,
      meta: {
        fillWidth: true,
        headerTitle: "Item",
        skeleton: (
          <div className="space-y-1">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-20" />
          </div>
        ),
      },
    },
    {
      id: "type",
      accessorFn: (item) => (isServiceItem(item) ? "Service" : "Goods"),
      header: ({ column }) => (
        <DataGridColumnHeader column={column} title="Type" />
      ),
      cell: ({ row }) => {
        const isService = isServiceItem(row.original);
        return (
          <Badge variant="outline">{isService ? "Service" : "Goods"}</Badge>
        );
      },
      sortFn: "alphanumeric",
      sortUndefined: "last",
      enablePinning: true,
      size: 82,
      minSize: 76,
      maxSize: 110,
      meta: {
        headerTitle: "Type",
        skeleton: <Skeleton className="h-5 w-14 rounded-full" />,
      },
    },
    {
      id: "stock",
      accessorFn: (item) => item.currentStock ?? item.openingQuantity ?? "0",
      header: ({ column }) => (
        <DataGridColumnHeader column={column} title="In stock" />
      ),
      cell: ({ row }) => {
        const item = row.original;
        if (isServiceItem(item)) {
          return <span className="text-text-secondary text-xs">—</span>;
        }
        if (!item.isActive) {
          return <span className="text-xs text-text-secondary">Inactive</span>;
        }
        const isLow = isLowStock(item);
        const isOut = isOutOfStock(item);
        const displayQty = item.currentStock ?? item.openingQuantity ?? "0";
        const factor = Number(item.altConversion ?? 0);
        const altQtyStr =
          item.altUnit && factor > 0
            ? new Decimal(displayQty || "0").div(factor).toFixed(2)
            : null;

        return (
          <div className="flex min-w-0 items-center gap-2 overflow-hidden">
            <Quantity
              className="min-w-0 truncate text-sm font-medium text-foreground tabular-nums"
              decimals={item.decimalPlaces}
              showUnit
              unit={
                item.unitSymbol ?? item.unitName ?? item.baseUnit ?? undefined
              }
              value={displayQty}
              alignRight={false}
            />
            {altQtyStr && (
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                ({altQtyStr} {item.altUnit})
              </span>
            )}
            {isOut ? (
              <Badge variant="destructive-light" className="shrink-0">
                Out of stock
              </Badge>
            ) : isLow ? (
              <Badge variant="warning-light" className="shrink-0">
                Low stock
              </Badge>
            ) : (
              <Badge variant="success-light" className="shrink-0">
                In stock
              </Badge>
            )}
          </div>
        );
      },
      sortFn: (rowA, rowB, columnId) => {
        const left = rowA.getValue<string>(columnId);
        const right = rowB.getValue<string>(columnId);
        return new Decimal(left || "0").comparedTo(new Decimal(right || "0"));
      },
      sortUndefined: "last",
      enablePinning: true,
      size: 158,
      minSize: 145,
      maxSize: 200,
      meta: {
        headerTitle: "In stock",
        skeleton: (
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
        ),
      },
    },
    {
      id: "selling",
      accessorFn: (item) => item.sellingPrice ?? undefined,
      header: ({ column }) => (
        <DataGridColumnHeader
          column={column}
          title="Sale price"
          className="justify-end text-right tabular-nums"
        />
      ),
      cell: ({ row }) =>
        row.original.sellingPrice ? (
          <div className="text-right">
            <Money tabular value={row.original.sellingPrice} />
          </div>
        ) : (
          <div className="text-right">
            <span className="text-text-secondary">—</span>
          </div>
        ),
      sortFn: (rowA, rowB, columnId) => {
        const left = rowA.getValue<string | undefined>(columnId);
        const right = rowB.getValue<string | undefined>(columnId);
        if (left === undefined && right === undefined) return 0;
        if (left === undefined) return 1;
        if (right === undefined) return -1;
        return new Decimal(left).comparedTo(new Decimal(right));
      },
      sortUndefined: "last",
      enablePinning: true,
      size: 108,
      minSize: 96,
      maxSize: 130,
      meta: {
        headerTitle: "Sale price",
        headerClassName: "justify-end text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
        skeleton: (
          <div className="flex justify-end">
            <Skeleton className="h-4 w-16" />
          </div>
        ),
      },
    },
    {
      id: "opening",
      accessorFn: (item) =>
        isServiceItem(item)
          ? "0.00"
          : (item.stockValue ?? item.openingValue ?? "0"),
      header: ({ column }) => (
        <DataGridColumnHeader
          column={column}
          title="Stock value"
          className="justify-end text-right tabular-nums"
        />
      ),
      cell: ({ row }) => {
        const item = row.original;
        if (isServiceItem(item)) {
          return (
            <div className="text-right">
              <span className="text-text-secondary">—</span>
            </div>
          );
        }
        const rawValue = item.stockValue ?? item.openingValue ?? "0";
        const val = new Decimal(rawValue || "0");
        if (val.isNegative()) {
          return (
            <div className="flex justify-end">
              <Badge
                variant="destructive-light"
                data-testid="negative-opening-stock-chip"
                className="font-semibold tabular-nums"
              >
                Negative ({val.toFixed(2)})
              </Badge>
            </div>
          );
        }
        return (
          <div className="text-right">
            <Money tabular value={val.toFixed(2)} zeroAsDash />
          </div>
        );
      },
      sortFn: (rowA, rowB, columnId) =>
        new Decimal(rowA.getValue<string>(columnId) || "0").comparedTo(
          new Decimal(rowB.getValue<string>(columnId) || "0"),
        ),
      sortUndefined: "last",
      enablePinning: true,
      size: 118,
      minSize: 104,
      maxSize: 140,
      meta: {
        headerTitle: "Stock value",
        headerClassName: "justify-end text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
        skeleton: (
          <div className="flex justify-end">
            <Skeleton className="h-4 w-20" />
          </div>
        ),
      },
    },
    {
      id: "hsn",
      accessorFn: (item) => item.hsnSac ?? "",
      header: ({ column }) => (
        <DataGridColumnHeader column={column} title="Tax / HSN" />
      ),
      cell: ({ row }) => {
        const hsn = row.original.hsnSac?.trim();
        return (
          <span
            className="block min-w-0 truncate text-xs text-text-secondary tabular-nums"
            title={hsn ? `HSN ${hsn}` : undefined}
          >
            {hsn ? `HSN ${hsn}` : "—"}
          </span>
        );
      },
      sortFn: "alphanumeric",
      sortUndefined: "last",
      enablePinning: true,
      size: 112,
      minSize: 96,
      maxSize: 140,
      meta: {
        headerTitle: "Tax / HSN",
        skeleton: <Skeleton className="h-4 w-16" />,
      },
    },
    {
      id: "status",
      accessorFn: (item) => (item.isActive ? "Active" : "Inactive"),
      header: ({ column }) => (
        <DataGridColumnHeader column={column} title="Status" />
      ),
      cell: ({ row }) => (
        <Badge variant={row.original.isActive ? "success-light" : "outline"}>
          {row.original.isActive ? "Active" : "Inactive"}
        </Badge>
      ),
      sortFn: "alphanumeric",
      sortUndefined: "last",
      enablePinning: true,
      size: 82,
      minSize: 76,
      maxSize: 110,
      meta: {
        headerTitle: "Status",
        skeleton: <Skeleton className="h-5 w-14 rounded-full" />,
      },
    },
    {
      id: "actions",
      accessorFn: () => "",
      header: () => "",
      cell: ({ row }) => {
        const item = row.original;
        if (!canWrite) return null;
        return (
          <div
            className="flex justify-end"
            onClick={(e) => e.stopPropagation()}
          >
            <Menu>
              <MenuTrigger
                render={
                  <Button
                    aria-label={`Actions for ${item.name}`}
                    size="icon"
                    variant="tertiary"
                    className="size-7 opacity-70 hover:opacity-100 group-hover/row:opacity-100 focus-visible:opacity-100 text-text-secondary hover:text-foreground"
                  />
                }
              >
                <MoreHorizontalIcon className="size-3.5" />
              </MenuTrigger>
              <MenuPortal>
                <MenuPopup align="end" className="min-w-36">
                  <MenuItem tone="neutral" onClick={() => openEdit(item)}>
                    Edit details
                  </MenuItem>
                  <MenuItem tone="neutral" onClick={() => toggleActive(item)}>
                    {item.isActive ? "Deactivate" : "Activate"}
                  </MenuItem>
                  <MenuItem tone="critical" onClick={() => setConfirm(item)}>
                    Delete
                  </MenuItem>
                </MenuPopup>
              </MenuPortal>
            </Menu>
          </div>
        );
      },
      enableSorting: false,
      enableResizing: false,
      enablePinning: true,
      size: 56,
      minSize: 56,
      maxSize: 56,
      meta: {
        headerTitle: "Actions",
        headerClassName: "text-right",
        cellClassName: "text-right",
        skeleton: (
          <div className="flex justify-end">
            <Skeleton className="size-7 rounded-full" />
          </div>
        ),
      },
    },
  ];
}
