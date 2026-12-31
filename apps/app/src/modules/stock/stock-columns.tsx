"use client";

import Link from "next/link";
import Decimal from "decimal.js";
import type { StockLevel } from "@coridawn/contracts";
import type { StockItemRow, StockValueRow } from "@coridawn/services/stock";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  formatIndianDecimal,
  type DataGridColumnDef,
} from "@coridawn/ui/components/data-grid";
import { MoreHorizontalIcon } from "@coridawn/ui/components/ui/icons";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuPortal,
  MenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import { Money } from "@coridawn/ui/components/ui/money";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import {
  ItemUnitDisplay,
  type ItemUnitConversionView,
} from "@/components/stock/item-unit-display";

export interface StockSummaryRow {
  id: string;
  stockItemId: string;
  stockItemName: string;
  stockGroupName: string | null;
  hsnSac: string | null;
  godownId: string | null;
  godownName: string | null;
  godownBreakdown: StockLevel[];
  unitSymbol: string;
  decimalPlaces: number;
  conversions: ItemUnitConversionView[];
  openingQuantity: string;
  openingValue: string;
  inwardQuantity: string;
  inwardValue: string;
  outwardQuantity: string;
  outwardValue: string;
  quantity: string;
  valuationRate: string;
  value: string;
  reorderLevel: string | null;
  reorderMinOrderQty: string | null;
  reorderMaxOrderQty: string | null;
  suggestedOrderQty: string;
  shortfallQty: string;
  capExceeded: boolean;
  stockStatus: "In stock" | "Low stock" | "Out of stock";
}

function resolveConversions(item?: StockItemRow): ItemUnitConversionView[] {
  if (!item) return [];
  if (item.unitConversions?.length) {
    return item.unitConversions;
  }
  if (item.altUnit && item.altConversion) {
    return [
      {
        altUnitId: item.alternateUnitId ?? "alt",
        altUnitSymbol: item.altUnit,
        factor: item.altConversion,
      },
    ];
  }
  return [];
}

function formatQtyDecimal(dec: Decimal): string {
  return dec.isInteger()
    ? formatIndianDecimal(dec, 0)
    : formatIndianDecimal(dec, 2);
}

function sumField(list: StockLevel[], key: keyof StockLevel): string {
  let acc = new Decimal(0);
  for (const entry of list) {
    const raw = entry[key];
    if (raw !== null && raw !== undefined && raw !== "") {
      acc = acc.plus(String(raw));
    }
  }
  return acc.toString();
}

export function buildStockSummaryRows({
  levels,
  godownLevels,
  items,
  lowStock,
  splitByGodown,
}: {
  levels: StockLevel[];
  godownLevels: StockLevel[];
  items: StockItemRow[];
  lowStock: StockValueRow[];
  splitByGodown: boolean;
}): {
  overviewRows: StockSummaryRow[];
  inStockRows: StockSummaryRow[];
  godownRows: StockSummaryRow[];
  lowStockRows: StockSummaryRow[];
  outOfStockRows: StockSummaryRow[];
  movementRows: StockSummaryRow[];
  highValueRows: StockSummaryRow[];
  totalValue: Decimal;
  inStockCount: number;
  outOfStockCount: number;
} {
  const itemById = new Map(items.map((item) => [item.id, item]));
  const lowByItemId = new Map(lowStock.map((row) => [row.stockItemId, row]));
  const breakdownByItemId = new Map<string, StockLevel[]>();

  for (const row of godownLevels) {
    const existing = breakdownByItemId.get(row.stockItemId) ?? [];
    existing.push(row);
    breakdownByItemId.set(row.stockItemId, existing);
  }

  const mapLevelToRow = (
    level: StockLevel,
    idx: number,
    isGodownView: boolean,
  ): StockSummaryRow => {
    const item = itemById.get(level.stockItemId);
    const low = lowByItemId.get(level.stockItemId);
    const qtyDec = new Decimal(level.quantity || "0");
    const isOut = qtyDec.lessThanOrEqualTo(0);
    const isLow = !isOut && Boolean(low);
    const breakdown = breakdownByItemId.get(level.stockItemId) ?? [];
    const singleGodown =
      isGodownView || breakdown.length <= 1
        ? (level.godownName ?? breakdown[0]?.godownName ?? "Primary")
        : null;

    return {
      id: isGodownView
        ? `${level.stockItemId}:${level.godownId ?? idx}`
        : level.stockItemId,
      stockItemId: level.stockItemId,
      stockItemName: level.stockItemName,
      stockGroupName: item?.stockGroupName ?? null,
      hsnSac: item?.hsnSac ?? null,
      godownId: level.godownId ?? breakdown[0]?.godownId ?? null,
      godownName: singleGodown,
      godownBreakdown: isGodownView ? [] : breakdown,
      unitSymbol:
        level.unitSymbol ?? item?.unitSymbol ?? item?.baseUnit ?? "Nos",
      decimalPlaces: item?.decimalPlaces ?? 2,
      conversions: resolveConversions(item),
      openingQuantity: level.openingQuantity ?? "0",
      openingValue: level.openingValue ?? "0.00",
      inwardQuantity: level.inwardQuantity ?? "0",
      inwardValue: level.inwardValue ?? "0.00",
      outwardQuantity: level.outwardQuantity ?? "0",
      outwardValue: level.outwardValue ?? "0.00",
      quantity: level.quantity || "0",
      valuationRate: level.valuationRate || "0",
      value: level.value || "0",
      reorderLevel: level.reorderLevel ?? item?.reorderLevel ?? null,
      reorderMinOrderQty: low?.reorderMinOrderQty ?? null,
      reorderMaxOrderQty: low?.reorderMaxOrderQty ?? null,
      suggestedOrderQty: low?.suggestedOrderQty ?? "0",
      shortfallQty: low?.shortfallQty ?? "0",
      capExceeded: Boolean(low?.capExceeded),
      stockStatus: isOut ? "Out of stock" : isLow ? "Low stock" : "In stock",
    };
  };

  const foldedLevels = splitByGodown
    ? Array.from(breakdownByItemId.entries()).map(([stockItemId, list]) => {
        if (list.length === 1) return list[0]!;
        const qtySum = new Decimal(sumField(list, "quantity"));
        const valSum = new Decimal(sumField(list, "value"));
        const rate = qtySum.gt(0)
          ? valSum.div(qtySum).toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
          : new Decimal(list[0]?.valuationRate || "0");
        return {
          ...list[0]!,
          stockItemId,
          godownId: null,
          godownName: null,
          quantity: qtySum.toString() as StockLevel["quantity"],
          valuationRate: rate.toString() as StockLevel["valuationRate"],
          value: valSum
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
            .toString() as StockLevel["value"],
          openingQuantity: sumField(
            list,
            "openingQuantity",
          ) as StockLevel["quantity"],
          openingValue: sumField(list, "openingValue") as StockLevel["value"],
          inwardQuantity: sumField(
            list,
            "inwardQuantity",
          ) as StockLevel["quantity"],
          inwardValue: sumField(list, "inwardValue") as StockLevel["value"],
          outwardQuantity: sumField(
            list,
            "outwardQuantity",
          ) as StockLevel["quantity"],
          outwardValue: sumField(list, "outwardValue") as StockLevel["value"],
        };
      })
    : levels;

  const overviewRows = foldedLevels.map((lvl, idx) =>
    mapLevelToRow(lvl, idx, false),
  );
  const inStockRows = overviewRows.filter((row) =>
    new Decimal(row.quantity || "0").greaterThan(0),
  );
  const godownRows = godownLevels.map((lvl, idx) =>
    mapLevelToRow(lvl, idx, true),
  );

  const overviewByItemId = new Map(
    overviewRows.map((row) => [row.stockItemId, row]),
  );

  const lowStockRows: StockSummaryRow[] = lowStock.map((low) => {
    const existing = overviewByItemId.get(low.stockItemId);
    const item = itemById.get(low.stockItemId);
    const breakdown = breakdownByItemId.get(low.stockItemId) ?? [];
    const qtyDec = new Decimal(low.quantity || "0");
    return {
      id: low.stockItemId,
      stockItemId: low.stockItemId,
      stockItemName: low.stockItemName,
      stockGroupName: item?.stockGroupName ?? null,
      hsnSac: item?.hsnSac ?? null,
      godownId: existing?.godownId ?? breakdown[0]?.godownId ?? null,
      godownName:
        breakdown.length <= 1
          ? (breakdown[0]?.godownName ?? existing?.godownName ?? "Primary")
          : null,
      godownBreakdown: breakdown,
      unitSymbol: low.unitSymbol ?? item?.unitSymbol ?? "Nos",
      decimalPlaces: item?.decimalPlaces ?? 2,
      conversions: resolveConversions(item),
      openingQuantity: existing?.openingQuantity ?? "0",
      openingValue: existing?.openingValue ?? "0.00",
      inwardQuantity: existing?.inwardQuantity ?? "0",
      inwardValue: existing?.inwardValue ?? "0.00",
      outwardQuantity: existing?.outwardQuantity ?? "0",
      outwardValue: existing?.outwardValue ?? "0.00",
      quantity: low.quantity || "0",
      valuationRate: low.valuationRate || "0",
      value: low.value || "0",
      reorderLevel: low.reorderLevel ?? null,
      reorderMinOrderQty: low.reorderMinOrderQty ?? null,
      reorderMaxOrderQty: low.reorderMaxOrderQty ?? null,
      suggestedOrderQty: low.suggestedOrderQty || "0",
      shortfallQty: low.shortfallQty || "0",
      capExceeded: low.capExceeded,
      stockStatus: qtyDec.lessThanOrEqualTo(0) ? "Out of stock" : "Low stock",
    };
  });

  const trackedItems = items.filter(
    (item) => item.isActive && item.itemType !== "service",
  );
  const qtyByItem = new Map<string, Decimal>();
  for (const level of foldedLevels) {
    qtyByItem.set(
      level.stockItemId,
      (qtyByItem.get(level.stockItemId) ?? new Decimal(0)).plus(
        level.quantity || "0",
      ),
    );
  }

  const outOfStockRows: StockSummaryRow[] = trackedItems
    .filter((item) =>
      (qtyByItem.get(item.id) ?? new Decimal(0)).lessThanOrEqualTo(0),
    )
    .map((item) => {
      const existing = overviewByItemId.get(item.id);
      if (existing) {
        return { ...existing, stockStatus: "Out of stock" as const };
      }
      const low = lowByItemId.get(item.id);
      return {
        id: item.id,
        stockItemId: item.id,
        stockItemName: item.name,
        stockGroupName: item.stockGroupName ?? null,
        hsnSac: item.hsnSac ?? null,
        godownId: item.defaultGodownId ?? null,
        godownName: "Primary",
        godownBreakdown: [],
        unitSymbol: item.unitSymbol ?? item.baseUnit ?? "Nos",
        decimalPlaces: item.decimalPlaces ?? 2,
        conversions: resolveConversions(item),
        openingQuantity: "0",
        openingValue: "0.00",
        inwardQuantity: "0",
        inwardValue: "0.00",
        outwardQuantity: "0",
        outwardValue: "0.00",
        quantity: "0",
        valuationRate: item.buyingPrice ?? "0",
        value: "0.00",
        reorderLevel: item.reorderLevel ?? null,
        reorderMinOrderQty: low?.reorderMinOrderQty ?? null,
        reorderMaxOrderQty: low?.reorderMaxOrderQty ?? null,
        suggestedOrderQty: low?.suggestedOrderQty ?? "0",
        shortfallQty: low?.shortfallQty ?? "0",
        capExceeded: Boolean(low?.capExceeded),
        stockStatus: "Out of stock" as const,
      };
    });

  const movementRows = overviewRows.filter(
    (row) =>
      !new Decimal(row.inwardQuantity || "0").isZero() ||
      !new Decimal(row.outwardQuantity || "0").isZero(),
  );

  const highValueRows = [...overviewRows]
    .filter((row) => new Decimal(row.value || "0").gte(10000))
    .sort((a, b) => new Decimal(b.value || "0").comparedTo(a.value || "0"));

  const totalValue = overviewRows.reduce((sum, row) => {
    const val = new Decimal(row.value || "0");
    return val.isNegative() ? sum : sum.plus(val);
  }, new Decimal(0));

  const inStockCount = trackedItems.filter((item) =>
    (qtyByItem.get(item.id) ?? new Decimal(0)).greaterThan(0),
  ).length;
  const outOfStockCount = outOfStockRows.length;

  return {
    overviewRows,
    inStockRows,
    godownRows,
    lowStockRows,
    outOfStockRows,
    movementRows,
    highValueRows,
    totalValue,
    inStockCount,
    outOfStockCount,
  };
}

function makeQtySummaryFormatter(
  rowsUnitCheck = true,
): NonNullable<DataGridColumnDef<StockSummaryRow>["formatSummary"]> {
  return (rawValue, fn, rows) => {
    if (!(rawValue instanceof Decimal)) return String(rawValue ?? "0");
    const formattedQty = formatQtyDecimal(rawValue);
    if (fn === "count" || !rowsUnitCheck) return formattedQty;
    const unitSet = new Set(rows.map((r) => r.unitSymbol).filter(Boolean));
    const unitSuffix = unitSet.size === 1 ? Array.from(unitSet)[0]! : "units";
    return `${formattedQty} ${unitSuffix}`;
  };
}

function MovementQtyCell({
  quantity,
  unitSymbol,
  prefix,
  tone = "neutral",
}: {
  quantity: string;
  unitSymbol: string;
  prefix?: "+" | "-";
  tone?: "neutral" | "inward" | "outward";
}) {
  const dec = new Decimal(quantity || "0");
  if (dec.isZero()) {
    return (
      <span className="block text-right text-xs text-muted-foreground tabular-nums">
        —
      </span>
    );
  }
  const sign = dec.isNegative() ? "-" : (prefix ?? "");
  const absFormatted = formatQtyDecimal(dec.abs());
  return (
    <span
      className={
        tone === "inward"
          ? "block text-right text-sm font-medium text-success tabular-nums"
          : tone === "outward"
            ? "block text-right text-sm font-medium text-foreground tabular-nums"
            : "block text-right text-sm text-foreground tabular-nums"
      }
    >
      {sign}
      {absFormatted}{" "}
      <span className="text-xs font-normal text-muted-foreground">
        {unitSymbol}
      </span>
    </span>
  );
}

export function buildStockSummaryColumns({
  canWrite,
  stockDisplayMode,
  isByGodownView,
  hrefFor,
  onCountItem,
  onTransferItem,
  onAdjustReorder,
  onCreatePo,
}: {
  canWrite: boolean;
  stockDisplayMode: "base" | "pack";
  isByGodownView: boolean;
  hrefFor: (path: string) => string;
  onCountItem: (row: StockSummaryRow) => void;
  onTransferItem: (row: StockSummaryRow) => void;
  onAdjustReorder: (row: StockSummaryRow) => void;
  onCreatePo: (row: StockSummaryRow) => void;
}): DataGridColumnDef<StockSummaryRow>[] {
  const qtyFormatSummary = makeQtySummaryFormatter(true);

  return [
    {
      id: "name",
      accessorFn: (row) => row.stockItemName,
      label: "Item",
      header: "Item",
      pin: "left",
      editable: false,
      cell: ({ row }) => (
        <span
          className="block min-w-0 truncate font-medium text-foreground text-sm"
          title={row.original.stockItemName}
        >
          {row.original.stockItemName}
        </span>
      ),
      size: 204,
      minSize: 168,
      meta: {
        fillWidth: true,
        headerTitle: "Item",
        dataType: "text",
        stickyOnMobile: true,
        editable: false,
        skeleton: <Skeleton className="h-4 w-36" />,
      },
    },
    {
      id: "godown",
      accessorFn: (row) =>
        row.godownName ??
        (row.godownBreakdown.length > 1
          ? `${row.godownBreakdown.length} godowns`
          : "Primary"),
      label: isByGodownView ? "Godown" : "Godown / Warehouse",
      header: "Godown",
      editable: false,
      groupable: true,
      reference: {
        entity: "warehouse",
        getId: (row) =>
          row.godownBreakdown.length <= 1 ? row.godownId : undefined,
        cellLabel: () => "Open godown register",
        columnLabel: "Open Godowns register",
      },
      cell: ({ row }) => {
        const r = row.original;
        if (!isByGodownView && r.godownBreakdown.length > 1) {
          return (
            <Badge variant="outline" className="shrink-0 whitespace-nowrap">
              {r.godownBreakdown.length} godowns
            </Badge>
          );
        }
        return (
          <span
            className="block min-w-0 truncate text-sm text-foreground"
            title={r.godownName ?? "Primary"}
          >
            {r.godownName ?? "Primary"}
          </span>
        );
      },
      size: 136,
      minSize: 120,
      maxSize: 200,
      meta: {
        headerTitle: "Godown",
        dataType: "stock",
        editable: false,
        helperText:
          "Storage godown or warehouse holding this stock (expand rows to inspect godown & flow details)",
        skeleton: <Skeleton className="h-4 w-24" />,
      },
    },
    {
      id: "stockStatus",
      accessorFn: (row) => row.stockStatus,
      label: "Status",
      header: "Status",
      editable: false,
      groupable: true,
      cell: ({ row }) => {
        const r = row.original;
        if (r.stockStatus === "Out of stock") {
          return (
            <Badge
              variant="destructive-light"
              className="shrink-0 whitespace-nowrap"
            >
              Out of stock
            </Badge>
          );
        }
        if (r.stockStatus === "Low stock") {
          const shortfallDec = new Decimal(r.shortfallQty || "0");
          const showShortfall = shortfallDec.gt(0);
          return (
            <div className="flex flex-col items-start gap-0.5">
              <Badge
                variant="warning-light"
                className="shrink-0 whitespace-nowrap"
              >
                Low stock
              </Badge>
              {showShortfall && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  -{formatQtyDecimal(shortfallDec)} {r.unitSymbol}
                </span>
              )}
            </div>
          );
        }
        return (
          <Badge variant="success-light" className="shrink-0 whitespace-nowrap">
            In stock
          </Badge>
        );
      },
      size: 118,
      minSize: 104,
      maxSize: 156,
      meta: {
        headerTitle: "Status",
        dataType: "status",
        editable: false,
        helperText:
          "Compares closing balance against zero and item reorder level",
        skeleton: <Skeleton className="h-5 w-20 rounded-full" />,
      },
    },
    {
      id: "openingQuantity",
      accessorFn: (row) => row.openingQuantity,
      label: "Opening",
      header: "Opening",
      editable: false,
      rightAlign: true,
      cell: ({ row }) => (
        <MovementQtyCell
          quantity={row.original.openingQuantity}
          unitSymbol={row.original.unitSymbol}
        />
      ),
      size: 116,
      minSize: 100,
      maxSize: 156,
      aggregate: "sum",
      formatSummary: qtyFormatSummary,
      meta: {
        headerTitle: "Opening",
        dataType: "number",
        rightAlign: true,
        tabularNums: true,
        editable: false,
        headerClassName: "justify-end text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
        aggregate: "sum",
        formatSummary: qtyFormatSummary,
        helperText: "Opening stock balance at the start of the period",
        skeleton: (
          <div className="flex justify-end">
            <Skeleton className="h-4 w-16" />
          </div>
        ),
      },
    },
    {
      id: "inwardQuantity",
      accessorFn: (row) => row.inwardQuantity,
      label: "Inward",
      header: "Inward",
      editable: false,
      rightAlign: true,
      cell: ({ row }) => (
        <MovementQtyCell
          quantity={row.original.inwardQuantity}
          unitSymbol={row.original.unitSymbol}
          prefix="+"
          tone="inward"
        />
      ),
      size: 116,
      minSize: 100,
      maxSize: 156,
      aggregate: "sum",
      formatSummary: qtyFormatSummary,
      meta: {
        headerTitle: "Inward",
        dataType: "number",
        rightAlign: true,
        tabularNums: true,
        editable: false,
        headerClassName: "justify-end text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
        aggregate: "sum",
        formatSummary: qtyFormatSummary,
        helperText:
          "Purchases, stock receipts, and positive adjustments in period",
        skeleton: (
          <div className="flex justify-end">
            <Skeleton className="h-4 w-16" />
          </div>
        ),
      },
    },
    {
      id: "outwardQuantity",
      accessorFn: (row) => row.outwardQuantity,
      label: "Outward",
      header: "Outward",
      editable: false,
      rightAlign: true,
      cell: ({ row }) => (
        <MovementQtyCell
          quantity={row.original.outwardQuantity}
          unitSymbol={row.original.unitSymbol}
          tone="outward"
        />
      ),
      size: 116,
      minSize: 100,
      maxSize: 156,
      aggregate: "sum",
      formatSummary: qtyFormatSummary,
      meta: {
        headerTitle: "Outward",
        dataType: "number",
        rightAlign: true,
        tabularNums: true,
        editable: false,
        headerClassName: "justify-end text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
        aggregate: "sum",
        formatSummary: qtyFormatSummary,
        helperText: "Sales dispatches, issues, and write-offs in period",
        skeleton: (
          <div className="flex justify-end">
            <Skeleton className="h-4 w-16" />
          </div>
        ),
      },
    },
    {
      id: "quantity",
      accessorFn: (row) => row.quantity,
      label: "Closing qty",
      header: "Closing qty",
      editable: false,
      rightAlign: true,
      cell: ({ row }) => {
        const r = row.original;
        return (
          <ItemUnitDisplay
            className="min-w-0"
            align="right"
            baseQuantity={r.quantity}
            baseUnitSymbol={r.unitSymbol}
            baseDecimalPlaces={r.decimalPlaces}
            conversions={r.conversions}
            displayMode={stockDisplayMode}
            interactiveBreakdown
          />
        );
      },
      size: 148,
      minSize: 124,
      maxSize: 210,
      aggregate: "sum",
      formatSummary: qtyFormatSummary,
      meta: {
        headerTitle: "Closing qty",
        dataType: "number",
        rightAlign: true,
        tabularNums: true,
        editable: false,
        headerClassName: "justify-end text-right tabular-nums",
        cellClassName: "text-right tabular-nums py-1.5",
        aggregate: "sum",
        formatSummary: qtyFormatSummary,
        helperText: "Closing balance = Opening + Inward − Outward",
        skeleton: (
          <div className="flex justify-end">
            <Skeleton className="h-4 w-20" />
          </div>
        ),
      },
    },
    {
      id: "valuationRate",
      accessorFn: (row) => row.valuationRate,
      label: "Avg. rate",
      header: "Avg. rate",
      editable: false,
      rightAlign: true,
      cell: ({ row }) => {
        const r = row.original;
        return (
          <div className="inline-flex w-full items-baseline justify-end gap-1 text-right tabular-nums">
            <Money value={r.valuationRate} decimals={2} tabular />
            <span className="text-xs text-muted-foreground">
              / {r.unitSymbol}
            </span>
          </div>
        );
      },
      size: 132,
      minSize: 112,
      maxSize: 176,
      aggregate: "average",
      meta: {
        headerTitle: "Avg. rate",
        dataType: "currency",
        rightAlign: true,
        tabularNums: true,
        editable: false,
        aggregate: "average",
        headerClassName: "justify-end text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
        helperText: "Weighted average / FIFO cost per base unit",
        skeleton: (
          <div className="flex justify-end">
            <Skeleton className="h-4 w-20" />
          </div>
        ),
      },
    },
    {
      id: "value",
      accessorFn: (row) => row.value,
      label: "Closing value",
      header: "Closing value",
      editable: false,
      rightAlign: true,
      cell: ({ row }) => {
        const r = row.original;
        const v = new Decimal(r.value || "0");
        if (v.isNegative()) {
          return (
            <div className="flex justify-end">
              <Badge
                variant="destructive-light"
                data-testid="negative-stock-value-chip"
                className="shrink-0 whitespace-nowrap font-semibold"
              >
                Negative ({r.value})
              </Badge>
            </div>
          );
        }
        return (
          <span className="block text-right font-semibold tabular-nums text-foreground">
            <Money value={r.value} tabular />
          </span>
        );
      },
      size: 144,
      minSize: 120,
      maxSize: 192,
      aggregate: "sum",
      meta: {
        headerTitle: "Closing value",
        dataType: "currency",
        rightAlign: true,
        tabularNums: true,
        editable: false,
        aggregate: "sum",
        headerClassName: "justify-end text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
        helperText: "Closing quantity multiplied by weighted-average cost",
        skeleton: (
          <div className="flex justify-end">
            <Skeleton className="h-4 w-24" />
          </div>
        ),
      },
    },
    {
      id: "openingValue",
      accessorFn: (row) => row.openingValue,
      label: "Opening value",
      header: "Opening value",
      hiddenByDefault: true,
      editable: false,
      rightAlign: true,
      aggregate: "sum",
      cell: ({ row }) => (
        <span className="block text-right tabular-nums text-sm text-foreground">
          <Money value={row.original.openingValue} tabular />
        </span>
      ),
      size: 136,
      minSize: 116,
      meta: {
        headerTitle: "Opening value",
        dataType: "currency",
        rightAlign: true,
        tabularNums: true,
        editable: false,
        aggregate: "sum",
        headerClassName: "justify-end text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
      },
    },
    {
      id: "inwardValue",
      accessorFn: (row) => row.inwardValue,
      label: "Inward value",
      header: "Inward value",
      hiddenByDefault: true,
      editable: false,
      rightAlign: true,
      aggregate: "sum",
      cell: ({ row }) => (
        <span className="block text-right tabular-nums text-sm text-foreground">
          <Money value={row.original.inwardValue} tabular />
        </span>
      ),
      size: 136,
      minSize: 116,
      meta: {
        headerTitle: "Inward value",
        dataType: "currency",
        rightAlign: true,
        tabularNums: true,
        editable: false,
        aggregate: "sum",
        headerClassName: "justify-end text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
      },
    },
    {
      id: "outwardValue",
      accessorFn: (row) => row.outwardValue,
      label: "Outward value",
      header: "Outward value",
      hiddenByDefault: true,
      editable: false,
      rightAlign: true,
      aggregate: "sum",
      cell: ({ row }) => (
        <span className="block text-right tabular-nums text-sm text-foreground">
          <Money value={row.original.outwardValue} tabular />
        </span>
      ),
      size: 136,
      minSize: 116,
      meta: {
        headerTitle: "Outward value",
        dataType: "currency",
        rightAlign: true,
        tabularNums: true,
        editable: false,
        aggregate: "sum",
        headerClassName: "justify-end text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
      },
    },
    {
      id: "reorderLevel",
      accessorFn: (row) => row.reorderLevel ?? "",
      label: "Reorder level",
      header: "Reorder level",
      hiddenByDefault: true,
      editable: canWrite,
      cellType: "quantity",
      rightAlign: true,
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
          <span className="block text-right tabular-nums text-xs text-muted-foreground">
            {row.original.reorderLevel} {row.original.unitSymbol}
          </span>
        ) : (
          <span className="block text-right text-xs text-muted-foreground">
            —
          </span>
        ),
      size: 128,
      minSize: 112,
      meta: {
        headerTitle: "Reorder level",
        dataType: "quantity",
        rightAlign: true,
        tabularNums: true,
        editable: canWrite,
        headerClassName: "justify-end text-right tabular-nums",
        cellClassName: "text-right tabular-nums",
        helperText: "Minimum threshold before item flags as Low stock",
      },
    },
    {
      id: "stockGroup",
      accessorFn: (row) => row.stockGroupName ?? "Ungrouped",
      label: "Stock group",
      header: "Stock group",
      hiddenByDefault: true,
      editable: false,
      groupable: true,
      cell: ({ row }) => (
        <span className="block min-w-0 truncate text-sm text-foreground">
          {row.original.stockGroupName ?? (
            <span className="text-muted-foreground">Ungrouped</span>
          )}
        </span>
      ),
      size: 152,
      minSize: 124,
      meta: {
        headerTitle: "Stock group",
        dataType: "enum",
        editable: false,
      },
    },
    {
      id: "hsnSac",
      accessorFn: (row) => row.hsnSac ?? "",
      label: "HSN / SAC",
      header: "HSN / SAC",
      hiddenByDefault: true,
      editable: false,
      cell: ({ row }) => (
        <span className="block min-w-0 truncate text-xs tabular-nums text-muted-foreground">
          {row.original.hsnSac ? `HSN ${row.original.hsnSac}` : "—"}
        </span>
      ),
      size: 132,
      minSize: 112,
      meta: {
        headerTitle: "HSN / SAC",
        dataType: "tax",
        editable: false,
      },
    },
    {
      id: "actions",
      accessorFn: () => "",
      label: "Actions",
      header: () => null,
      pin: "right",
      editable: false,
      enableSorting: false,
      enableHiding: false,
      enableResizing: false,
      size: 48,
      minSize: 48,
      maxSize: 48,
      cell: ({ row }) => {
        const r = row.original;
        return (
          <div
            className="flex justify-end"
            onClick={(e) => e.stopPropagation()}
          >
            <Menu>
              <MenuTrigger
                render={
                  <Button
                    aria-label={`Actions for ${r.stockItemName}`}
                    size="icon"
                    variant="tertiary"
                    className="size-7 opacity-70 hover:opacity-100 group-hover/row:opacity-100 focus-visible:opacity-100 text-text-secondary hover:text-foreground"
                  />
                }
              >
                <MoreHorizontalIcon className="size-4" aria-hidden="true" />
              </MenuTrigger>
              <MenuPortal>
                <MenuPopup align="end" className="min-w-44">
                  <MenuItem
                    render={<Link href={hrefFor(`/items/${r.stockItemId}`)} />}
                  >
                    Open item
                  </MenuItem>
                  <MenuItem
                    render={
                      <Link
                        href={hrefFor(`/items/${r.stockItemId}#movements`)}
                      />
                    }
                  >
                    View stock ledger
                  </MenuItem>
                  {canWrite && (
                    <>
                      <MenuItem onClick={() => onCountItem(r)}>
                        Adjust / Count stock
                      </MenuItem>
                      <MenuItem onClick={() => onTransferItem(r)}>
                        Transfer godown
                      </MenuItem>
                      <MenuItem onClick={() => onAdjustReorder(r)}>
                        Adjust reorder level
                      </MenuItem>
                      <MenuItem onClick={() => onCreatePo(r)}>
                        Create Purchase Order
                      </MenuItem>
                    </>
                  )}
                </MenuPopup>
              </MenuPortal>
            </Menu>
          </div>
        );
      },
      meta: {
        headerTitle: "Actions",
        resizable: false,
        rightAlign: true,
        editable: false,
        headerClassName: "text-right",
        cellClassName: "text-right",
      },
    },
  ];
}

export function buildStockExportPayload(rows: StockSummaryRow[]): {
  headers: string[];
  records: Record<string, unknown>[];
} {
  const headers = [
    "Item",
    "Godown",
    "Status",
    "Opening qty",
    "Opening value",
    "Inward qty",
    "Inward value",
    "Outward qty",
    "Outward value",
    "Closing qty",
    "Unit",
    "Avg. rate",
    "Closing value",
    "Reorder level",
    "Stock group",
    "HSN / SAC",
  ];
  const records = rows.map((r) => ({
    Item: r.stockItemName,
    Godown:
      r.godownBreakdown.length > 1
        ? `${r.godownBreakdown.length} godowns`
        : (r.godownName ?? "Primary"),
    Status: r.stockStatus,
    "Opening qty": r.openingQuantity,
    "Opening value": r.openingValue,
    "Inward qty": r.inwardQuantity,
    "Inward value": r.inwardValue,
    "Outward qty": r.outwardQuantity,
    "Outward value": r.outwardValue,
    "Closing qty": r.quantity,
    Unit: r.unitSymbol,
    "Avg. rate": r.valuationRate,
    "Closing value": r.value,
    "Reorder level": r.reorderLevel ?? "",
    "Stock group": r.stockGroupName ?? "",
    "HSN / SAC": r.hsnSac ?? "",
  }));
  return { headers, records };
}
