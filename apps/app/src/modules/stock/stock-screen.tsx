"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import type { IsoDate } from "@coridawn/contracts";
import type { NegativeStockPolicy } from "@coridawn/services/stock";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import { NumericInput } from "@coridawn/ui/components/patterns/numeric-input";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { updateItemReorderPolicyAction } from "@/app/(shell)/items/actions";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Money } from "@coridawn/ui/components/ui/money";
import { Quantity } from "@coridawn/ui/components/ui/quantity";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  CheckCircle2Icon,
  AlertTriangleIcon,
  PrinterIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  StatStrip,
  type StatItem,
} from "@coridawn/ui/components/patterns/stat-strip";
import { SavedViewTabs } from "@coridawn/ui/components/patterns/saved-view-tabs";
import { DataToolbar } from "@coridawn/ui/components/patterns/data-toolbar";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import {
  DataGridTable,
  DataGridTableFootRow,
  DataGridTableFootRowCell,
} from "@coridawn/ui/components/reui/data-grid/data-grid-table";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import {
  filterRowsByQuery,
  serializeFormulaSafeCsv,
  type ActiveFilter,
  type FilterFieldDef,
  type SortSpec,
} from "@coridawn/ui/lib/table-query";
import {
  countStockAction,
  transferStockAction,
  type StockView,
} from "@/app/(shell)/stock/actions";
import {
  compareDecimalValues,
  fromSortingState,
  resolveTableUpdater,
  toSortingState,
} from "@/lib/data-grid-state";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";
import { UniversalImportDialog } from "@/components/import/universal-import-dialog";
import { ScanStockCountSheet } from "@/modules/capture/scan-stock-count-sheet";

const POLICIES: { value: NegativeStockPolicy; label: string }[] = [
  { value: "warn", label: "Warn me" },
  { value: "block", label: "Never allow" },
  { value: "allow", label: "Always allow" },
];

export function StockScreen({
  view,
  canWrite,
  splitByGodown,
  includeExcludedGodowns = false,
}: {
  view: StockView;
  canWrite: boolean;
  splitByGodown: boolean;
  includeExcludedGodowns?: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [countOpen, setCountOpen] = useState(false);
  const [scanCountOpen, setScanCountOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [reorderEditing, setReorderEditing] = useState<
    StockView["lowStock"][number] | null
  >(null);
  const [reorderLvlDraft, setReorderLvlDraft] = useState("");
  const [reorderMinDraft, setReorderMinDraft] = useState("");
  const [reorderMaxDraft, setReorderMaxDraft] = useState("");
  const [reorderErr, setReorderErr] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>(
    splitByGodown ? "godowns" : "overview",
  );
  const [search, setSearch] = useState("");
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [sorts, setSorts] = useState<SortSpec[]>([]);
  const [density, setDensity] = useState<"comfortable" | "compact">("compact");

  const filterFields = useMemo<FilterFieldDef[]>(() => {
    const uniqueGodowns = Array.from(
      new Set(view.levels.map((l) => l.godownName ?? "Primary")),
    ).sort();
    return [
      {
        id: "godown",
        label: "Godown",
        type: "enum",
        options: uniqueGodowns.map((g) => ({ value: g, label: g })),
      },
      {
        id: "qty",
        label: "Quantity",
        type: "number",
      },
      {
        id: "amount",
        label: "Stock value",
        type: "money",
      },
      { id: "item", label: "Item", type: "text" },
      { id: "unit", label: "Unit", type: "text" },
      { id: "valuationRate", label: "Average rate", type: "money" },
    ];
  }, [view.levels]);

  const filteredLevels = useMemo(() => {
    return filterRowsByQuery(
      view.levels,
      search,
      filterFields,
      activeFilters,
      (row, fieldId) => {
        switch (fieldId) {
          case "godown":
            return row.godownName ?? "Primary";
          case "qty":
            return row.quantity;
          case "amount":
          case "total":
            return row.value;
          case "item":
            return row.stockItemName;
          case "unit":
            return row.unitSymbol ?? "";
          case "valuationRate":
            return row.valuationRate;
          default:
            return "";
        }
      },
    );
  }, [view.levels, search, activeFilters, filterFields]);

  const exportStockCsv = () => {
    const headers = splitByGodown
      ? ["Item", "Godown", "Quantity", "Unit", "Average rate", "Value"]
      : ["Item", "Quantity", "Unit", "Average rate", "Value"];
    const dataMatrix = filteredLevels.map((l) =>
      splitByGodown
        ? [
            l.stockItemName,
            l.godownName ?? "Primary",
            l.quantity,
            l.unitSymbol ?? "",
            l.valuationRate,
            l.value,
          ]
        : [
            l.stockItemName,
            l.quantity,
            l.unitSymbol ?? "",
            l.valuationRate,
            l.value,
          ],
    );
    const csvContent = serializeFormulaSafeCsv(headers, dataMatrix);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `stock-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const itemById = useMemo(
    () => new Map(view.items.map((item) => [item.id, item])),
    [view.items],
  );

  const levelColumns = useMemo<
    ColumnDef<DataGridFeatures, StockView["levels"][number], unknown>[]
  >(() => {
    const cols: ColumnDef<
      DataGridFeatures,
      StockView["levels"][number],
      unknown
    >[] = [
      {
        id: "item",
        accessorFn: (level) => level.stockItemName,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Item" visibility />
        ),
        cell: ({ row }) => (
          <Link
            className="block min-w-0 truncate font-medium text-foreground hover:underline"
            href={`/items/${row.original.stockItemId}`}
            title={row.original.stockItemName}
          >
            {row.original.stockItemName}
          </Link>
        ),
        sortFn: "alphanumeric",
        enablePinning: true,
        size: 260,
        minSize: 180,
        meta: { headerTitle: "Item" },
      },
    ];
    if (splitByGodown) {
      cols.push({
        id: "godown",
        accessorFn: (level) => level.godownName ?? "Primary",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Godown" visibility />
        ),
        cell: ({ row }) => (
          <span
            className="block min-w-0 truncate text-muted-foreground"
            title={row.original.godownName ?? "Primary"}
          >
            {row.original.godownName ?? "Primary"}
          </span>
        ),
        sortFn: "alphanumeric",
        size: 160,
        minSize: 120,
        meta: { headerTitle: "Godown" },
      });
    }
    cols.push(
      {
        id: "quantity",
        accessorFn: (level) => level.quantity,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Quantity" visibility />
        ),
        cell: ({ row }) => {
          const item = itemById.get(row.original.stockItemId);
          const factor = Number(item?.altConversion ?? 0);
          const altQtyStr =
            item?.altUnit && factor > 0
              ? new Decimal(row.original.quantity || "0")
                  .div(factor)
                  .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
                  .toFixed(2)
              : null;
          return (
            <div className="inline-flex items-baseline justify-end gap-1.5 tabular-nums">
              <Quantity
                decimals={4}
                showUnit
                unit={row.original.unitSymbol ?? undefined}
                value={row.original.quantity}
              />
              {altQtyStr && item?.altUnit && (
                <span className="text-xs text-muted-foreground">
                  ({altQtyStr} {item.altUnit})
                </span>
              )}
            </div>
          );
        },
        sortFn: compareDecimalValues,
        meta: {
          headerTitle: "Quantity",
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
      },
      {
        id: "valuationRate",
        accessorFn: (level) => level.valuationRate,
        header: ({ column }) => (
          <DataGridColumnHeader
            column={column}
            title="Average rate"
            visibility
          />
        ),
        cell: ({ row }) => {
          const qtyDec = new Decimal(row.original.quantity || "0");
          const shownRateDec = new Decimal(
            row.original.valuationRate || "0",
          ).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
          const valDec = new Decimal(row.original.value || "0");
          const rateDiffers =
            qtyDec.gt(0) &&
            qtyDec.times(shownRateDec).minus(valDec).abs().gt("0.005");
          return (
            <span
              title={rateDiffers ? "value = quantity × exact cost" : undefined}
              className="inline-flex items-center justify-end"
            >
              <Money value={row.original.valuationRate} decimals={4} tabular />
            </span>
          );
        },
        sortFn: compareDecimalValues,
        meta: {
          headerTitle: "Average rate",
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
      },
      {
        id: "value",
        accessorFn: (level) => level.value,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Value" visibility />
        ),
        cell: ({ row }) => {
          const level = row.original;
          const v = new Decimal(level.value || "0");
          if (v.isNegative()) {
            return (
              <Badge
                variant="destructive-light"
                data-testid="negative-stock-value-chip"
                className="shrink-0 whitespace-nowrap text-xs font-semibold"
              >
                Negative ({level.value})
              </Badge>
            );
          }
          return (
            <span className="font-medium">
              <Money value={level.value} tabular />
            </span>
          );
        },
        sortFn: compareDecimalValues,
        size: 140,
        minSize: 124,
        meta: {
          headerTitle: "Value",
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
      },
    );
    return cols;
  }, [itemById, splitByGodown]);

  const stockSorting = toSortingState(sorts);
  const levelsTable = useTable({
    features: dataGridFeatures,
    data: filteredLevels,
    columns: levelColumns,
    getRowId: (level) => `${level.stockItemId}:${level.godownId ?? "primary"}`,
    enableMultiSort: true,
    maxMultiSortColCount: 3,
    state: {
      sorting: stockSorting,
      columnPinning: { start: ["item"], end: [] },
    },
    onSortingChange: (updater) =>
      setSorts(fromSortingState(resolveTableUpdater(updater, stockSorting))),
  });
  const visibleLevels = levelsTable
    .getRowModel()
    .rows.map((row) => row.original);
  const visibleStockValue = visibleLevels.reduce((sum, level) => {
    const value = new Decimal(level.value || "0");
    return value.isNegative() ? sum : sum.plus(value);
  }, new Decimal(0));

  const lowStockColumns = useMemo<
    ColumnDef<DataGridFeatures, StockView["lowStock"][number], unknown>[]
  >(
    () => [
      {
        id: "item",
        accessorFn: (row) => row.stockItemName,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Item" visibility />
        ),
        cell: ({ row }) => (
          <Link
            className="font-medium text-foreground hover:underline"
            href={`/items/${row.original.stockItemId}`}
          >
            {row.original.stockItemName}
          </Link>
        ),
        sortFn: "alphanumeric",
        meta: { headerTitle: "Item" },
      },
      {
        id: "quantity",
        accessorFn: (row) => row.quantity,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="In stock" visibility />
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
        meta: {
          headerTitle: "In stock",
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
      },
      {
        id: "reorderLevel",
        accessorFn: (row) => row.reorderLevel ?? "0",
        header: ({ column }) => (
          <DataGridColumnHeader
            column={column}
            title="Reorder level"
            visibility
          />
        ),
        cell: ({ row }) =>
          row.original.reorderLevel ? (
            <Quantity
              decimals={4}
              showUnit
              unit={row.original.unitSymbol ?? undefined}
              value={row.original.reorderLevel}
            />
          ) : (
            "—"
          ),
        sortFn: compareDecimalValues,
        meta: {
          headerTitle: "Reorder level",
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
      },
      {
        id: "orderBounds",
        accessorFn: (row) =>
          row.reorderMinOrderQty ?? row.reorderMaxOrderQty ?? "",
        header: ({ column }) => (
          <DataGridColumnHeader
            column={column}
            title="Min / Max order"
            visibility
          />
        ),
        cell: ({ row }) => {
          const min = row.original.reorderMinOrderQty;
          const max = row.original.reorderMaxOrderQty;
          if (!min && !max) return "—";
          return (
            <span className="tabular-nums text-xs text-muted-foreground">
              {min ?? "—"} / {max ?? "—"}
            </span>
          );
        },
        meta: {
          headerTitle: "Min / Max order",
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
      },
      {
        id: "suggested",
        accessorFn: (row) => row.suggestedOrderQty ?? "0",
        header: ({ column }) => (
          <DataGridColumnHeader
            column={column}
            title="Suggested order"
            visibility
          />
        ),
        cell: ({ row }) => {
          const suggested = new Decimal(row.original.suggestedOrderQty || "0");
          if (!suggested.greaterThan(0)) return "—";
          return (
            <div className="flex flex-col items-end gap-0.5">
              <div className="flex items-center justify-end gap-1.5">
                {row.original.capExceeded && (
                  <Badge
                    variant="warning-light"
                    className="shrink-0 whitespace-nowrap"
                  >
                    Cap exceeded
                  </Badge>
                )}
                <Quantity
                  decimals={4}
                  showUnit
                  unit={row.original.unitSymbol ?? undefined}
                  value={row.original.suggestedOrderQty}
                />
              </div>
              {row.original.altUnitHint && (
                <span className="text-xs text-muted-foreground">
                  {row.original.altUnitHint}
                </span>
              )}
            </div>
          );
        },
        sortFn: compareDecimalValues,
        size: 180,
        minSize: 156,
        meta: {
          headerTitle: "Suggested order",
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
      },
      {
        id: "actions",
        header: () => null,
        enableSorting: false,
        enableHiding: false,
        size: 250,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-2">
            {canWrite && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setReorderEditing(row.original);
                  setReorderLvlDraft(row.original.reorderLevel ?? "");
                  setReorderMinDraft(row.original.reorderMinOrderQty ?? "");
                  setReorderMaxDraft(row.original.reorderMaxOrderQty ?? "");
                  setReorderErr(null);
                }}
              >
                Adjust reorder
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              render={
                <Link
                  href={`/vouchers/new?type=purchases&item=${row.original.stockItemId}&qty=${row.original.suggestedOrderQty}`}
                />
              }
            >
              Create PO
            </Button>
          </div>
        ),
        meta: { headerTitle: "Action" },
      },
    ],
    [canWrite],
  );
  const lowStockTable = useTable({
    features: dataGridFeatures,
    data: view.lowStock,
    columns: lowStockColumns,
    getRowId: (row) => row.stockItemId,
  });

  const totalValue = view.levels.reduce(
    (sum, level) => sum.plus(level.value),
    new Decimal(0),
  );

  const stockItems = view.items.filter(
    (item) => item.isActive && item.itemType !== "service",
  );
  const qtyByItem = new Map<string, Decimal>();
  for (const level of view.levels) {
    qtyByItem.set(
      level.stockItemId,
      (qtyByItem.get(level.stockItemId) ?? new Decimal(0)).plus(
        level.quantity || "0",
      ),
    );
  }
  const inStockCount = stockItems.filter((item) =>
    (qtyByItem.get(item.id) ?? new Decimal(0)).greaterThan(0),
  ).length;
  const lowStockCount = view.lowStock.length;
  const outOfStockCount = stockItems.filter((item) =>
    (qtyByItem.get(item.id) ?? new Decimal(0)).lessThanOrEqualTo(0),
  ).length;

  const stats: StatItem[] = [
    {
      id: "total_value",
      label: "Total stock value",
      value: <Money value={totalValue.toFixed(2)} tabular />,
      sub: `${view.levels.length} item lines`,
    },
    {
      id: "in_stock",
      label: "Items in stock",
      value: inStockCount.toString(),
      sub: "Available to sell",
    },
    {
      id: "low_stock",
      label: "Low stock",
      value: lowStockCount.toString(),
      sub: lowStockCount > 0 ? "Needs reorder" : "Adequate",
    },
    {
      id: "out_of_stock",
      label: "Out of stock",
      value: outOfStockCount.toString(),
      sub: "Zero inventory",
    },
  ];

  const tabs = [
    { id: "overview", label: "Overview", count: view.levels.length },
    { id: "godowns", label: "By godown" },
    { id: "low_stock", label: "Low stock", count: view.lowStock.length },
  ];

  function handleTabChange(id: string) {
    setActiveTab(id);
    const suffix = includeExcludedGodowns ? "&excluded=1" : "";
    if (id === "godowns") {
      router.push(`/stock?split=1${suffix}`);
    } else if (id === "overview") {
      router.push(`/stock?split=0${suffix}`);
    }
  }

  function handleExcludedToggle(checked: boolean) {
    const params = new URLSearchParams();
    params.set("split", splitByGodown || activeTab === "godowns" ? "1" : "0");
    if (checked) params.set("excluded", "1");
    router.push(`/stock?${params.toString()}`);
  }

  return (
    <div
      data-print-root
      data-print-paper="a4-landscape"
      className="flex flex-col gap-6"
    >
      {/* 4-metric StatStrip */}
      <StatStrip items={stats} />

      {/* Reconciliation strip + action buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
        <div className="flex items-center gap-3">
          {view.reconcile.isBalanced ? (
            <div className="flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium border border-success/30 bg-success/10 text-success">
              <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
              <span>Stock matches books</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium border border-warning/30 bg-warning/10 text-warning-foreground">
              <AlertTriangleIcon className="size-3.5" aria-hidden="true" />
              <span>Stock differs from books</span>
            </div>
          )}
          <span className="text-xs text-muted-foreground">
            As of {view.asOf} · Stock valued at{" "}
            <Money value={view.reconcile.stockValue} tabular /> across{" "}
            {view.levels.length} {view.levels.length === 1 ? "line" : "lines"}.
            Books balance <Money value={view.reconcile.ledgerBalance} tabular />
            {view.reconcile.isBalanced ? (
              "."
            ) : (
              <>
                {" "}
                (difference: <Money value={view.reconcile.difference} tabular />
                {view.reconcile.perLedger && view.reconcile.perLedger.length > 1
                  ? ` across ${view.reconcile.perLedger
                      .filter((l) => !l.isBalanced)
                      .map((l) => l.accountName)
                      .join(", ")}`
                  : ""}
                ).
              </>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <label className="flex cursor-pointer items-center gap-2 px-2 text-xs text-muted-foreground">
            <Switch
              aria-label="Include excluded or quarantine godowns"
              checked={includeExcludedGodowns}
              onCheckedChange={handleExcludedToggle}
            />
            <span>Include quarantine / third-party</span>
          </label>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-9"
            onClick={() => window.print()}
          >
            <PrinterIcon className="size-4" aria-hidden="true" />
            Print
          </Button>
          {canWrite && (
            <>
              <UniversalImportDialog
                entityType="items"
                triggerLabel="Import items"
                onSuccess={() => router.refresh()}
              />
              <UniversalImportDialog
                entityType="opening_stock"
                triggerLabel="Import opening stock"
                onSuccess={() => router.refresh()}
              />
              <Button
                size="sm"
                data-primary-cta=""
                className="h-9"
                disabled={stockItems.length === 0}
                onClick={() => setCountOpen(true)}
              >
                Count stock
              </Button>
              <Button
                size="sm"
                variant="secondary"
                className="h-9"
                disabled={stockItems.length === 0}
                onClick={() => setScanCountOpen(true)}
              >
                Scan count
              </Button>
              <Button
                size="sm"
                variant="secondary"
                className="h-9"
                disabled={stockItems.length === 0}
                onClick={() => setTransferOpen(true)}
              >
                Transfer
              </Button>
            </>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {view.lowStock.length > 0 && (
        <section className="flex flex-col gap-2 rounded-lg border border-warning/30 bg-warning/5 p-3">
          <h2 className="text-xs font-semibold text-warning-foreground">
            Below reorder level ({view.lowStock.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            {view.lowStock.map((row) => (
              <Badge
                key={row.stockItemId}
                className="shrink-0 whitespace-nowrap font-normal"
                variant="warning"
              >
                <Link
                  className="hover:underline"
                  href={`/items/${row.stockItemId}`}
                >
                  {row.stockItemName}
                </Link>
                <span className="ms-1.5 text-xs text-muted-foreground">
                  (
                  <Quantity
                    decimals={4}
                    unit={row.unitSymbol ?? undefined}
                    value={row.quantity}
                  />{" "}
                  /{" "}
                  <Quantity
                    decimals={4}
                    unit={row.unitSymbol ?? undefined}
                    value={row.reorderLevel ?? "0"}
                  />{" "}
                  · Order:{" "}
                  <Quantity
                    decimals={4}
                    unit={row.unitSymbol ?? undefined}
                    value={row.suggestedOrderQty}
                  />
                  )
                </span>
              </Badge>
            ))}
          </div>
        </section>
      )}

      <div className="overflow-hidden rounded-2xl bg-card shadow-container">
        <div className="border-b border-border-subdued px-4 py-2">
          <SavedViewTabs
            value={activeTab}
            tabs={tabs}
            onValueChange={handleTabChange}
            storageKey="stock"
          />
        </div>

        <div className="border-b border-border-subdued px-4 py-2.5">
          <DataToolbar
            search={search}
            onSearchChange={setSearch}
            recordCount={
              activeTab === "low_stock"
                ? view.lowStock.length
                : filteredLevels.length
            }
            searchPlaceholder="Search items or godowns, or type qty:<5, amount:>10000..."
            filterFields={filterFields}
            activeFilters={activeFilters}
            onFiltersChange={setActiveFilters}
            sortableColumns={[
              { id: "item", label: "Item" },
              ...(splitByGodown ? [{ id: "godown", label: "Godown" }] : []),
              { id: "quantity", label: "Quantity" },
              { id: "valuationRate", label: "Average rate" },
              { id: "value", label: "Value" },
            ]}
            sorts={sorts}
            onSortsChange={setSorts}
            density={density}
            onDensityChange={setDensity}
            onExportCsv={exportStockCsv}
            onExportExcel={exportStockCsv}
          />
        </div>

        {/* Tab contents */}
        {activeTab === "low_stock" ? (
          <DataGridContainer className="border-0 bg-transparent shadow-none">
            <DataGrid
              table={lowStockTable}
              recordCount={view.lowStock.length}
              emptyMessage={
                <EmptyState
                  illustration="inventory-stock-adequate"
                  title="All stock levels are adequate"
                  description="No items below reorder level."
                />
              }
              tableLayout={{
                ...RECORD_TABLE_LAYOUT,
                dense: true,
                columnsVisibility: true,
                columnsResizable: true,
              }}
            >
              <DataGridScrollArea>
                <DataGridTable />
              </DataGridScrollArea>
            </DataGrid>
          </DataGridContainer>
        ) : (
          <DataGridContainer className="border-0 bg-transparent shadow-none">
            <DataGrid
              table={levelsTable}
              recordCount={filteredLevels.length}
              emptyMessage={
                Boolean(search.trim()) || activeFilters.length > 0 ? (
                  <EmptyState
                    illustration="system-search-empty"
                    illustrationSize="sm"
                    title="No matching stock levels"
                    description="No stock levels match your active filters or search."
                    primaryAction={
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSearch("");
                          setActiveFilters([]);
                        }}
                      >
                        Clear filters
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    illustration="inventory-items-empty"
                    title="Nothing in stock"
                    description="Record a purchase or set opening stock on an item to see levels here."
                  />
                )
              }
              tableLayout={{
                ...RECORD_TABLE_LAYOUT,
                dense: density === "compact",
                columnsVisibility: true,
                columnsResizable: true,
                columnsPinnable: true,
                columnsMovable: true,
                cellSelection: true,
              }}
            >
              <DataGridScrollArea>
                <DataGridTable
                  footerContent={
                    visibleLevels.length > 0 ? (
                      <DataGridTableFootRow>
                        {levelsTable
                          .getVisibleLeafColumns()
                          .map((column, index) => (
                            <DataGridTableFootRowCell
                              key={column.id}
                              className={
                                column.id === "value"
                                  ? "text-right tabular-nums"
                                  : undefined
                              }
                            >
                              {column.id === "value" ? (
                                <Money value={visibleStockValue.toFixed(2)} />
                              ) : index === 0 ? (
                                `Total (${visibleLevels.length} ${
                                  visibleLevels.length === 1 ? "row" : "rows"
                                })`
                              ) : null}
                            </DataGridTableFootRowCell>
                          ))}
                      </DataGridTableFootRow>
                    ) : undefined
                  }
                />
              </DataGridScrollArea>
            </DataGrid>
          </DataGridContainer>
        )}
      </div>

      {/* Negative stock policy notice (managed centrally in Settings -> Books & periods, D-07) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-surface-secondary/40 px-3 py-2 text-xs text-muted-foreground">
        <span>
          Negative stock rule:{" "}
          <strong className="font-medium text-foreground">
            {POLICIES.find((p) => p.value === view.config.negativeStock)
              ?.label ?? view.config.negativeStock}
          </strong>
        </span>
        <Link
          href="/settings/books"
          className="font-medium text-primary hover:underline"
        >
          Manage inventory rules in Settings
        </Link>
      </div>

      {/* Movement Dialogs */}
      <MovementDialog
        godowns={view.godowns}
        purchaseOrders={view.purchaseOrders ?? []}
        grns={view.grns ?? []}
        isPending={isPending}
        items={stockItems}
        open={countOpen}
        onError={setError}
        onOpenChange={setCountOpen}
        startTransition={startTransition}
        title="Count stock"
        description="Enter what you physically counted. The difference is posted against the stock difference account."
        askCount
      />
      <ScanStockCountSheet
        open={scanCountOpen}
        onOpenChange={setScanCountOpen}
        godowns={view.godowns}
        items={stockItems}
      />
      <MovementDialog
        godowns={view.godowns}
        purchaseOrders={view.purchaseOrders ?? []}
        grns={view.grns ?? []}
        isPending={isPending}
        items={stockItems}
        open={transferOpen}
        onError={setError}
        onOpenChange={setTransferOpen}
        startTransition={startTransition}
        title="Transfer stock"
        description="Stock moves at the source godown’s average rate, so total inventory value does not change."
      />
      <Dialog
        open={Boolean(reorderEditing)}
        onOpenChange={(open) => {
          if (!open) {
            setReorderEditing(null);
            setReorderErr(null);
          }
        }}
      >
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Adjust reorder policy — {reorderEditing?.stockItemName}
            </DialogTitle>
            <DialogDescription>
              Update reorder threshold, minimum order quantity (MOQ), and
              maximum order cap.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 p-6 pt-2">
            {reorderErr && (
              <p className="text-xs font-medium text-destructive">
                {reorderErr}
              </p>
            )}
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="adjust-reorder-level"
                className="text-xs font-medium"
              >
                Reorder level
              </Label>
              <NumericInput
                id="adjust-reorder-level"
                value={reorderLvlDraft}
                placeholder="e.g. 50"
                onChange={(v) => setReorderLvlDraft(v ?? "")}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <Label
                  htmlFor="adjust-reorder-min"
                  className="text-xs font-medium"
                >
                  Min order qty (MOQ)
                </Label>
                <NumericInput
                  id="adjust-reorder-min"
                  value={reorderMinDraft}
                  placeholder="e.g. 10"
                  onChange={(v) => setReorderMinDraft(v ?? "")}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label
                  htmlFor="adjust-reorder-max"
                  className="text-xs font-medium"
                >
                  Max order cap
                </Label>
                <NumericInput
                  id="adjust-reorder-max"
                  value={reorderMaxDraft}
                  placeholder="e.g. 200"
                  onChange={(v) => setReorderMaxDraft(v ?? "")}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setReorderEditing(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              primaryCta
              disabled={isPending}
              onClick={() => {
                if (!reorderEditing) return;
                setReorderErr(null);
                startTransition(async () => {
                  const res = await updateItemReorderPolicyAction(
                    reorderEditing.stockItemId,
                    {
                      reorderLevel: reorderLvlDraft.trim() || null,
                      reorderMinOrderQty: reorderMinDraft.trim() || null,
                      reorderMaxOrderQty: reorderMaxDraft.trim() || null,
                    },
                  );
                  if (!res.ok) {
                    setReorderErr(res.error);
                    return;
                  }
                  setReorderEditing(null);
                  router.refresh();
                });
              }}
            >
              Save policy
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}

/** One dialog for both stock operations: item, godown(s), quantity, date. */
function MovementDialog({
  askCount = false,
  description,
  godowns,
  purchaseOrders = [],
  grns = [],
  isPending,
  items,
  onOpenChange,
  onError,
  open,
  startTransition,
  title,
}: {
  askCount?: boolean;
  description: string;
  godowns: { id: string; name: string }[];
  purchaseOrders?: { id: string; label: string }[];
  grns?: { id: string; label: string }[];
  isPending: boolean;
  items: { id: string; name: string }[];
  onOpenChange: (open: boolean) => void;
  onError: (message: string | null) => void;
  open: boolean;
  startTransition: (fn: () => void) => void;
  title: string;
}) {
  const router = useRouter();
  const [itemId, setItemId] = useState(items[0]?.id ?? "");
  const [fromGodown, setFromGodown] = useState("");
  const [toGodown, setToGodown] = useState("");
  const [quantity, setQuantity] = useState("");
  const [date, setDate] = useState("");
  const [poId, setPoId] = useState("");
  const [grnId, setGrnId] = useState("");
  const [referenceNote, setReferenceNote] = useState("");

  const ready =
    Boolean(itemId) && /^\d+(\.\d+)?$/.test(quantity) && Boolean(date);

  function submit() {
    if (!ready) {
      onError("Pick the item, enter the quantity you counted and the date.");
      return;
    }
    startTransition(async () => {
      const result = askCount
        ? await countStockAction({
            countedQuantity: quantity,
            date: date as IsoDate,
            godownId: fromGodown || null,
            stockItemId: itemId,
            purchaseOrderId: poId || null,
            grnId: grnId || null,
            referenceNote: referenceNote || null,
          })
        : await transferStockAction({
            date: date as IsoDate,
            fromGodownId: fromGodown,
            quantity,
            stockItemId: itemId,
            toGodownId: toGodown,
            purchaseOrderId: poId || null,
            grnId: grnId || null,
            referenceNote: referenceNote || null,
          });
      if (!result.ok) {
        onError(result.error);
        return;
      }
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          <div className="flex flex-col gap-1.5">
            <Label
              className="text-xs text-muted-foreground"
              htmlFor={`${askCount ? "count" : "transfer"}-item`}
            >
              Item
            </Label>
            <Select
              items={items.map((item) => ({
                value: item.id,
                label: item.name,
              }))}
              value={itemId}
              onValueChange={(value) => setItemId(value ?? "")}
            >
              <SelectTrigger
                className="w-full"
                id={`${askCount ? "count" : "transfer"}-item`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {items.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label
                className="text-xs text-muted-foreground"
                htmlFor={`${askCount ? "count" : "transfer"}-from-godown`}
              >
                {askCount ? "Godown" : "From godown"}
              </Label>
              <Select
                items={godowns.map((g) => ({ value: g.id, label: g.name }))}
                value={fromGodown}
                onValueChange={(value) => setFromGodown(value ?? "")}
              >
                <SelectTrigger
                  className="w-full"
                  id={`${askCount ? "count" : "transfer"}-from-godown`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {godowns.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
            {!askCount && (
              <div className="flex flex-col gap-1.5">
                <Label
                  className="text-xs text-muted-foreground"
                  htmlFor="transfer-to-godown"
                >
                  To godown
                </Label>
                <Select
                  items={godowns.map((g) => ({ value: g.id, label: g.name }))}
                  value={toGodown}
                  onValueChange={(value) => setToGodown(value ?? "")}
                >
                  <SelectTrigger className="w-full" id="transfer-to-godown">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {godowns.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label
                className="text-xs text-muted-foreground"
                htmlFor={`${askCount ? "count" : "transfer"}-quantity`}
              >
                {askCount ? "Counted quantity" : "Quantity"}
              </Label>
              <Input
                id={`${askCount ? "count" : "transfer"}-quantity`}
                inputMode="decimal"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label
                className="text-xs text-muted-foreground"
                htmlFor={`${askCount ? "count" : "transfer"}-date`}
              >
                Date
              </Label>
              <DateField
                id={`${askCount ? "count" : "transfer"}-date`}
                value={date}
                onChange={(val) => setDate(val)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label
                className="text-xs text-muted-foreground"
                htmlFor={`${askCount ? "count" : "transfer"}-po`}
              >
                PO reference (optional)
              </Label>
              <Select
                items={[
                  { value: "", label: "None" },
                  ...purchaseOrders.map((p) => ({
                    value: p.id,
                    label: p.label,
                  })),
                ]}
                value={poId}
                onValueChange={(v) => setPoId(v ?? "")}
              >
                <SelectTrigger
                  id={`${askCount ? "count" : "transfer"}-po`}
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="">None</SelectItem>
                  {purchaseOrders.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label
                className="text-xs text-muted-foreground"
                htmlFor={`${askCount ? "count" : "transfer"}-grn`}
              >
                GRN reference (optional)
              </Label>
              <Select
                items={[
                  { value: "", label: "None" },
                  ...grns.map((g) => ({ value: g.id, label: g.label })),
                ]}
                value={grnId}
                onValueChange={(v) => setGrnId(v ?? "")}
              >
                <SelectTrigger
                  id={`${askCount ? "count" : "transfer"}-grn`}
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="">None</SelectItem>
                  {grns.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label
                className="text-xs text-muted-foreground"
                htmlFor={`${askCount ? "count" : "transfer"}-note`}
              >
                Reference / audit note (optional)
              </Label>
              <Input
                id={`${askCount ? "count" : "transfer"}-note`}
                placeholder="e.g. Verified against gate inward register"
                value={referenceNote}
                onChange={(e) => setReferenceNote(e.target.value)}
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button disabled={isPending} size="sm" onClick={submit}>
            {askCount ? "Post count" : "Transfer"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
