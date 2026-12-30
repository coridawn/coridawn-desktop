"use client";
"use no memo";

import Link from "next/link";
import Decimal from "decimal.js";
import type { StockItemRow } from "@coridawn/services/stock";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Money } from "@coridawn/ui/components/ui/money";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { MoreHorizontalIcon } from "@coridawn/ui/components/ui/icons";
import {
  Menu,
  MenuTrigger,
  MenuPortal,
  MenuPopup,
  MenuItem,
} from "@coridawn/ui/components/ui/menu";
import { ItemUnitDisplay } from "@/components/stock/item-unit-display";
import {
  resolveItemUnitHierarchy,
  resolveUnitRate,
} from "@coridawn/services/inventory/unit-conversion";
import type { DataGridColumnDef } from "@coridawn/ui/components/data-grid";
import {
  isLowStock,
  isNonStockItem,
  isOutOfStock,
  isServiceItem,
  tracksInventory,
} from "./item-predicates";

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
    size: 210,
    minSize: 168,
    sortable: true,
    hideable: false,
    fillWidth: true,
  },
  {
    id: "type",
    label: "Type",
    size: 92,
    minSize: 88,
    maxSize: 112,
    sortable: true,
    hideable: true,
  },
  {
    id: "units",
    label: "Units & Conversion",
    size: 168,
    minSize: 140,
    sortable: true,
    hideable: true,
  },
  {
    id: "stock",
    label: "In stock",
    size: 212,
    minSize: 184,
    maxSize: 280,
    sortable: true,
    hideable: true,
  },
  {
    id: "selling",
    label: "Sale price",
    size: 136,
    minSize: 116,
    maxSize: 165,
    align: "right",
    sortable: true,
    hideable: true,
  },
  {
    id: "buying",
    label: "Purchase price",
    size: 136,
    minSize: 116,
    maxSize: 165,
    align: "right",
    sortable: true,
    hideable: true,
  },
  {
    id: "opening",
    label: "Stock value",
    size: 132,
    minSize: 112,
    maxSize: 160,
    align: "right",
    sortable: true,
    hideable: true,
  },
  {
    id: "hsn",
    label: "Tax / HSN",
    size: 132,
    minSize: 118,
    maxSize: 150,
    sortable: true,
    hideable: true,
  },
  {
    id: "status",
    label: "Status",
    size: 116,
    minSize: 104,
    maxSize: 132,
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
  hrefFor = (p) => p,
  stockDisplayMode = "base",
  warehouseNamesById = {},
  ledgerNamesById = {},
  costCentreNamesById = {},
  profitCentreNamesById = {},
}: {
  canWrite: boolean;
  openEdit: (item: StockItemRow) => void;
  toggleActive: (item: StockItemRow) => void;
  setConfirm: (item: StockItemRow) => void;
  hrefFor?: (path: string) => string;
  stockDisplayMode?: "base" | "pack";
  warehouseNamesById?: Record<string, string>;
  ledgerNamesById?: Record<string, string>;
  costCentreNamesById?: Record<string, string>;
  profitCentreNamesById?: Record<string, string>;
}): DataGridColumnDef<StockItemRow>[] {
  return [
    {
      id: "name",
      accessorFn: (item) => item.name,
      label: "Item",
      header: "Item",
      pin: "left",
      reference: {
        entity: "stock_item",
        getId: (item) => item.id,
        cellLabel: (item) => `Open item ${item.name}`,
      },
      cell: ({ row }) => {
        const item = row.original;
        return (
          <div className="flex flex-col min-w-0 py-0.5">
            <Link
              className="font-medium text-foreground hover:underline text-sm truncate"
              href={hrefFor(`/items/${item.id}`)}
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
      size: 210,
      minSize: 168,
      meta: {
        fillWidth: true,
        headerTitle: "Item",
        dataType: "text",
        stickyOnMobile: true,
        skeleton: (
          <div className="space-y-1">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-20" />
          </div>
        ),
      },
    },
    {
      id: "stockGroupName",
      accessorFn: (item) => item.stockGroupName ?? "Ungrouped",
      label: "Category / Group",
      header: "Category / Group",
      hiddenByDefault: true,
      cell: ({ row }) => (
        <span className="truncate text-xs text-muted-foreground">
          {row.original.stockGroupName ?? "Ungrouped"}
        </span>
      ),
      size: 148,
      minSize: 110,
      meta: { headerTitle: "Category / Group", dataType: "enum" },
    },
    {
      id: "warehouseName",
      accessorFn: (item) =>
        item.defaultGodownId
          ? (warehouseNamesById[item.defaultGodownId] ?? "Warehouse")
          : "",
      label: "Warehouse",
      header: "Warehouse",
      hiddenByDefault: true,
      reference: {
        entity: "warehouse",
        getId: (item) => item.defaultGodownId,
        cellLabel: () => "Open warehouse",
        columnLabel: "Open Warehouses register",
      },
      cell: ({ row }) => {
        const gId = row.original.defaultGodownId;
        return (
          <span className="truncate text-xs text-muted-foreground">
            {gId ? (warehouseNamesById[gId] ?? "Warehouse") : "—"}
          </span>
        );
      },
      size: 148,
      minSize: 110,
      meta: { headerTitle: "Warehouse", dataType: "stock" },
    },
    {
      id: "salesLedger",
      accessorFn: (item) => {
        const ledgerId = item.incomeAccountId ?? item.expenseAccountId;
        return ledgerId ? (ledgerNamesById[ledgerId] ?? "Ledger") : "";
      },
      label: "Sales / Expense ledger",
      header: "Ledger",
      hiddenByDefault: true,
      reference: {
        entity: "ledger",
        getId: (item) => item.incomeAccountId ?? item.expenseAccountId,
        cellLabel: () => "Open linked ledger",
        columnLabel: "Open Ledgers register",
      },
      cell: ({ row }) => {
        const ledgerId =
          row.original.incomeAccountId ?? row.original.expenseAccountId;
        return (
          <span className="truncate text-xs text-muted-foreground">
            {ledgerId ? (ledgerNamesById[ledgerId] ?? "Linked ledger") : "—"}
          </span>
        );
      },
      size: 156,
      minSize: 120,
      meta: { headerTitle: "Ledger", dataType: "reference" },
    },
    {
      id: "units",
      accessorFn: (item) => item.unitSymbol ?? item.unitName ?? "Nos",
      label: "Units",
      header: "Units",
      cell: ({ row }) => {
        const item = row.original;
        return (
          <ItemUnitDisplay
            baseUnitSymbol={item.unitSymbol}
            baseUnitName={item.unitName}
            conversions={item.unitConversions}
            defaultPurchaseUnit={item.defaultPurchaseUnit}
            defaultSalesUnit={item.defaultSalesUnit}
            compact={false}
          />
        );
      },
      size: 168,
      minSize: 132,
      meta: { headerTitle: "Units", dataType: "enum" },
    },
    {
      id: "costCentre",
      accessorFn: (item) => {
        const id = item.defaultCostCentreId ?? item.resolvedGroupCostCentreId;
        return id ? (costCentreNamesById[id] ?? "") : "";
      },
      label: "Cost Centre",
      header: "Cost Centre",
      hiddenByDefault: true,
      cell: ({ row }) => {
        const item = row.original;
        const id = item.defaultCostCentreId ?? item.resolvedGroupCostCentreId;
        const label = id
          ? (costCentreNamesById[id] ?? item.resolvedGroupCostCentreName ?? "—")
          : "—";
        return (
          <span className="truncate text-xs text-muted-foreground">
            {label}
          </span>
        );
      },
      size: 148,
      minSize: 112,
      meta: { headerTitle: "Cost Centre", dataType: "reference" },
    },
    {
      id: "profitCentre",
      accessorFn: (item) => {
        const id =
          item.defaultProfitCentreId ?? item.resolvedGroupProfitCentreId;
        return id ? (profitCentreNamesById[id] ?? "") : "";
      },
      label: "Profit Centre",
      header: "Profit Centre",
      hiddenByDefault: true,
      cell: ({ row }) => {
        const item = row.original;
        const id =
          item.defaultProfitCentreId ?? item.resolvedGroupProfitCentreId;
        const label = id
          ? (profitCentreNamesById[id] ??
            item.resolvedGroupProfitCentreName ??
            "—")
          : "—";
        return (
          <span className="truncate text-xs text-muted-foreground">
            {label}
          </span>
        );
      },
      size: 148,
      minSize: 112,
      meta: { headerTitle: "Profit Centre", dataType: "reference" },
    },
    {
      id: "type",
      accessorFn: (item) =>
        isServiceItem(item)
          ? "Service"
          : isNonStockItem(item)
            ? "Non-stock"
            : "Stock",
      label: "Type",
      header: "Type",
      cell: ({ row }) => {
        const item = row.original;
        const isService = isServiceItem(item);
        const isNonStock = isNonStockItem(item);
        return (
          <Badge
            variant={
              isService
                ? "secondary"
                : isNonStock
                  ? "warning-light"
                  : "info-light"
            }
            className="shrink-0 whitespace-nowrap"
          >
            {isService ? "Service" : isNonStock ? "Non-stock" : "Stock"}
          </Badge>
        );
      },
      size: 108,
      minSize: 96,
      maxSize: 132,
      meta: {
        headerTitle: "Type",
        dataType: "enum",
        enumValues: [
          { value: "Stock", label: "Stock" },
          { value: "Service", label: "Service" },
          { value: "Non-stock", label: "Non-stock" },
        ],
        skeleton: <Skeleton className="h-5 w-16 rounded-full" />,
      },
    },
    {
      id: "stock",
      accessorFn: (item) => item.currentStock ?? item.openingQuantity ?? "0",
      label: "In stock",
      header: "In stock",
      cell: ({ row }) => {
        const item = row.original;
        if (!tracksInventory(item)) {
          return <span className="text-text-secondary text-xs">—</span>;
        }
        if (!item.isActive) {
          return <span className="text-xs text-text-secondary">Inactive</span>;
        }
        const isLow = isLowStock(item);
        const isOut = isOutOfStock(item);
        const displayQty = item.currentStock ?? item.openingQuantity ?? "0";
        const conversions = item.unitConversions?.length
          ? item.unitConversions
          : item.altUnit && item.altConversion
            ? [
                {
                  altUnitId: item.alternateUnitId ?? "alt",
                  altUnitSymbol: item.altUnit,
                  factor: item.altConversion,
                },
              ]
            : [];

        return (
          <div className="flex min-w-0 items-center justify-between gap-2">
            <ItemUnitDisplay
              className="min-w-0"
              baseQuantity={displayQty}
              baseUnitSymbol={
                item.unitSymbol ?? item.unitName ?? item.baseUnit ?? "Nos"
              }
              baseDecimalPlaces={item.decimalPlaces}
              conversions={conversions}
              displayMode={stockDisplayMode}
              interactiveBreakdown
            />
            {isOut ? (
              <Badge
                variant="destructive-light"
                className="shrink-0 whitespace-nowrap"
              >
                Out of stock
              </Badge>
            ) : isLow ? (
              <Badge
                variant="warning-light"
                className="shrink-0 whitespace-nowrap"
              >
                Low stock
              </Badge>
            ) : (
              <Badge
                variant="success-light"
                className="shrink-0 whitespace-nowrap"
              >
                In stock
              </Badge>
            )}
          </div>
        );
      },
      size: 212,
      minSize: 184,
      maxSize: 280,
      meta: {
        headerTitle: "In stock",
        dataType: "stock",
        tabularNums: true,
        skeleton: (
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
        ),
      },
    },
    {
      id: "reorderLevel",
      accessorFn: (item) => item.reorderLevel ?? "",
      label: "Reorder level",
      header: "Reorder",
      hiddenByDefault: true,
      editable: canWrite,
      cellType: "quantity",
      validateEdit: (value) => {
        const raw = String(value ?? "").trim();
        if (!raw) return null;
        try {
          if (new Decimal(raw).isNegative()) return "Must be >= 0";
          return null;
        } catch {
          return "Enter a valid quantity";
        }
      },
      cell: ({ row }) =>
        row.original.reorderLevel ? (
          <span className="tabular-nums text-xs text-muted-foreground">
            {row.original.reorderLevel}
          </span>
        ) : (
          <span className="text-xs text-text-secondary">—</span>
        ),
      size: 100,
      minSize: 88,
      meta: {
        headerTitle: "Reorder level",
        dataType: "quantity",
        rightAlign: true,
        tabularNums: true,
        editable: canWrite,
      },
    },
    {
      id: "selling",
      accessorFn: (item) => item.sellingPrice ?? undefined,
      label: "Sale price",
      header: "Sale price",
      editable: canWrite,
      cellType: "money",
      validateEdit: (value) => {
        const raw = String(value ?? "").trim();
        if (!raw) return null;
        try {
          if (new Decimal(raw).isNegative()) return "Rate cannot be negative";
          return null;
        } catch {
          return "Enter a valid rate";
        }
      },
      cell: ({ row }) => {
        const item = row.original;
        const h = resolveItemUnitHierarchy({
          unitId: item.unitId,
          unitSymbol: item.unitSymbol ?? item.baseUnit,
          unitName: item.unitName,
          defaultSalesUnitId: item.defaultSalesUnitId,
          sellingPrice: item.sellingPrice,
          unitConversions: item.unitConversions,
        });
        const resolved = resolveUnitRate({
          targetUnitId: h.defaultSalesUnitId,
          targetUnitSymbol: item.defaultSalesUnit,
          transactionKind: "sale",
          item: {
            unitId: item.unitId,
            unitSymbol: item.unitSymbol ?? item.baseUnit,
            unitName: item.unitName,
            sellingPrice: item.sellingPrice,
            unitConversions: item.unitConversions,
          },
        });
        const hasPrice =
          Boolean(item.sellingPrice) ||
          (resolved.ratePerEnteredUnit !== "0.00" && resolved.usedExplicitRate);
        if (!hasPrice) {
          return (
            <div className="text-right">
              <span className="text-text-secondary">—</span>
            </div>
          );
        }
        return (
          <div className="flex flex-col items-end gap-0.5 text-right tabular-nums">
            <div className="inline-flex items-baseline gap-1">
              <Money tabular value={resolved.ratePerEnteredUnit} />
              <span className="text-xs text-muted-foreground">
                / {resolved.unitSymbol}
              </span>
            </div>
            {resolved.unitSymbol !== h.baseUnitSymbol && item.sellingPrice && (
              <span className="text-xs text-muted-foreground">
                ₹
                {new Decimal(resolved.equivalentBaseRate)
                  .toDecimalPlaces(2)
                  .toFixed(2)}{" "}
                / {h.baseUnitSymbol}
              </span>
            )}
          </div>
        );
      },
      size: 136,
      minSize: 116,
      maxSize: 165,
      meta: {
        headerTitle: "Sale price",
        dataType: "currency",
        rightAlign: true,
        tabularNums: true,
        editable: canWrite,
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
      id: "buying",
      accessorFn: (item) => item.buyingPrice ?? undefined,
      label: "Purchase price",
      header: "Purchase price",
      cell: ({ row }) => {
        const item = row.original;
        const h = resolveItemUnitHierarchy({
          unitId: item.unitId,
          unitSymbol: item.unitSymbol ?? item.baseUnit,
          unitName: item.unitName,
          defaultPurchaseUnitId: item.defaultPurchaseUnitId,
          buyingPrice: item.buyingPrice,
          unitConversions: item.unitConversions,
        });
        const resolved = resolveUnitRate({
          targetUnitId: h.defaultPurchaseUnitId,
          targetUnitSymbol: item.defaultPurchaseUnit,
          transactionKind: "purchase",
          item: {
            unitId: item.unitId,
            unitSymbol: item.unitSymbol ?? item.baseUnit,
            unitName: item.unitName,
            buyingPrice: item.buyingPrice,
            unitConversions: item.unitConversions,
          },
        });
        const hasPrice =
          Boolean(item.buyingPrice) ||
          (resolved.ratePerEnteredUnit !== "0.00" && resolved.usedExplicitRate);
        if (!hasPrice) {
          return (
            <div className="text-right">
              <span className="text-text-secondary">—</span>
            </div>
          );
        }
        return (
          <div className="flex flex-col items-end gap-0.5 text-right tabular-nums">
            <div className="inline-flex items-baseline gap-1">
              <Money tabular value={resolved.ratePerEnteredUnit} />
              <span className="text-xs text-muted-foreground">
                / {resolved.unitSymbol}
              </span>
            </div>
            {resolved.unitSymbol !== h.baseUnitSymbol && item.buyingPrice && (
              <span className="text-xs text-muted-foreground">
                ₹
                {new Decimal(resolved.equivalentBaseRate)
                  .toDecimalPlaces(2)
                  .toFixed(2)}{" "}
                / {h.baseUnitSymbol}
              </span>
            )}
          </div>
        );
      },
      size: 136,
      minSize: 116,
      maxSize: 165,
      meta: {
        headerTitle: "Purchase price",
        dataType: "currency",
        rightAlign: true,
        tabularNums: true,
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
      label: "Stock value",
      header: "Stock value",
      aggregate: "sum",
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
                className="shrink-0 whitespace-nowrap font-semibold tabular-nums"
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
      size: 136,
      minSize: 112,
      maxSize: 165,
      meta: {
        headerTitle: "Stock value",
        dataType: "currency",
        rightAlign: true,
        tabularNums: true,
        aggregate: "sum",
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
      label: "Tax / HSN",
      header: "Tax / HSN",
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
      size: 132,
      minSize: 118,
      maxSize: 150,
      meta: {
        headerTitle: "Tax / HSN",
        dataType: "tax",
        skeleton: <Skeleton className="h-4 w-16" />,
      },
    },
    {
      id: "status",
      accessorFn: (item) => (item.isActive ? "Active" : "Inactive"),
      label: "Status",
      header: "Status",
      cell: ({ row }) => (
        <Badge
          variant={row.original.isActive ? "success-light" : "outline"}
          className="shrink-0 whitespace-nowrap"
        >
          {row.original.isActive ? "Active" : "Inactive"}
        </Badge>
      ),
      size: 116,
      minSize: 104,
      maxSize: 132,
      meta: {
        headerTitle: "Status",
        dataType: "status",
        skeleton: <Skeleton className="h-5 w-14 rounded-full" />,
      },
    },
    {
      id: "actions",
      accessorFn: () => "",
      label: "Actions",
      header: () => null,
      pin: "right",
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
                <MoreHorizontalIcon className="size-4" />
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
      enableHiding: false,
      enableResizing: false,
      size: 48,
      minSize: 48,
      maxSize: 48,
      meta: {
        headerTitle: "Actions",
        resizable: false,
        rightAlign: true,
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
