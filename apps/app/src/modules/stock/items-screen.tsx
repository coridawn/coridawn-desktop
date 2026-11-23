"use client";
"use no memo";

import Link from "next/link";
import { useState, useTransition, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import {
  useTable,
  type ColumnDef,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table";
import type { IsoDate } from "@indisoftpro/contracts";
import type {
  GodownRow,
  ItemInput,
  StockCategoryRow,
  StockGroupRow,
  StockItemRow,
  UnitRow,
} from "@indisoftpro/services/stock";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  PlusIcon,
  SettingsIcon,
  TrashIcon,
  PackageIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { SceneHeader } from "@/components/shell/scene-header";
import { DashboardDrawer } from "@/components/shell/dashboard-drawer";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import {
  DataGridTable,
  DataGridTableFootRow,
  DataGridTableFootRowCell,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { DataGridPagination } from "@indisoftpro/ui/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataToolbar } from "@indisoftpro/ui/components/patterns/data-toolbar";
import {
  SavedViewTabs,
  type SavedViewTabItem,
} from "@indisoftpro/ui/components/patterns/saved-view-tabs";
import {
  matchesFilterValue,
  parseSearchQuery,
  serializeFormulaSafeCsv,
  tokenToActiveFilter,
  type ActiveFilter,
  type FilterFieldDef,
  type SortSpec,
} from "@indisoftpro/ui/lib/table-query";
import { EmptyState } from "@indisoftpro/ui/components/patterns/states";
import { HsnSacCombobox } from "@/components/patterns/hsn-sac-combobox";
import { CpcAnalysisDefaultsSection } from "@/components/patterns/cpc-defaults-fields";
import { UniversalImportDialog } from "@/components/import/universal-import-dialog";
import { ItemChooserDialog } from "./item-chooser-dialog";
import type { GateResult } from "@/lib/tenant-gate";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";
import {
  bulkUpdateHsnGstAction,
  deleteGodownAction,
  deleteItemAction,
  deleteStockCategoryAction,
  deleteStockGroupAction,
  deleteUnitAction,
  saveGodownAction,
  saveItemAction,
  saveStockCategoryAction,
  saveStockGroupAction,
  saveUnitAction,
  setItemActiveAction,
  type DeleteOutcome,
  type MastersBundle,
} from "@/app/(shell)/items/actions";
import { isServiceItem, isLowStock, isOutOfStock } from "./item-predicates";
import {
  ColumnManager,
  usePersistedTableColumns,
  type ManagedColumnMeta,
} from "@/components/patterns/column-manager";
import {
  buildItemColumns,
  ITEM_COLUMN_CONFIG,
  SORTABLE_COLUMNS,
} from "./item-columns";

const ITEMS_TABLE_COLUMNS: ManagedColumnMeta[] = [
  ...ITEM_COLUMN_CONFIG.map((c) => ({
    id: c.id,
    label: c.label,
    defaultVisible: true,
    canHide: c.hideable,
    defaultWidth: c.size,
  })),
  {
    id: "actions",
    label: "Actions",
    defaultVisible: true,
    canHide: false,
    defaultWidth: 72,
  },
];

/** Blank master. Amounts and dates stay strings so nothing becomes a float. */
const EMPTY_ITEM: ItemForm = {
  name: "",
  alias: "",
  description: "",
  stockGroupId: "",
  unitId: "",
  hsnSac: "",
  buyingPrice: "",
  sellingPrice: "",
  mrp: "",
  reorderLevel: "",
  openingQuantity: "",
  openingRate: "",
  openingDate: "",
  godownId: "",
  defaultCostCentreId: null,
  defaultProfitCentreId: null,
};

type ItemForm = {
  name: string;
  alias: string;
  description: string;
  stockGroupId: string;
  unitId: string;
  hsnSac: string;
  buyingPrice: string;
  sellingPrice: string;
  mrp: string;
  reorderLevel: string;
  openingQuantity: string;
  openingRate: string;
  openingDate: string;
  godownId: string;
  defaultCostCentreId: string | null;
  defaultProfitCentreId: string | null;
};

function formOf(item: StockItemRow): ItemForm {
  return {
    name: item.name,
    alias: item.alias ?? "",
    description: item.description ?? "",
    stockGroupId: item.stockGroupId ?? "",
    unitId: item.unitId ?? "",
    hsnSac: item.hsnSac ?? "",
    buyingPrice: item.buyingPrice ?? "",
    sellingPrice: item.sellingPrice ?? "",
    mrp: item.mrp ?? "",
    reorderLevel: item.reorderLevel ?? "",
    openingQuantity: item.openingQuantity ?? "",
    openingRate: item.openingRate ?? "",
    openingDate: "",
    godownId: "",
    defaultCostCentreId: item.defaultCostCentreId ?? null,
    defaultProfitCentreId: item.defaultProfitCentreId ?? null,
  };
}

const blank = (value: string) => (value.trim() === "" ? null : value.trim());

function toInput(form: ItemForm): ItemInput {
  return {
    name: form.name.trim(),
    alias: blank(form.alias),
    description: blank(form.description),
    stockGroupId: form.stockGroupId || null,
    unitId: form.unitId || null,
    hsnSac: blank(form.hsnSac),
    sellingPrice: blank(form.sellingPrice),
    buyingPrice: blank(form.buyingPrice),
    mrp: blank(form.mrp),
    reorderLevel: blank(form.reorderLevel),
    openingQuantity: blank(form.openingQuantity) ?? "0",
    openingRate: blank(form.openingRate) ?? "0",
    openingDate: form.openingDate ? (form.openingDate as IsoDate) : undefined,
    godownId: form.godownId || null,
    defaultCostCentreId: form.defaultCostCentreId ?? null,
    defaultProfitCentreId: form.defaultProfitCentreId ?? null,
  };
}

export function ItemsScreen({
  bundle,
  canWrite,
}: {
  bundle: MastersBundle;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  useAssistantPageContext({
    pathname: "/items",
    pageTitle: "Items",
    module: "items",
    visibleSummary: {
      totalItems: bundle.items.length,
      lowStockItems: bundle.items.filter(isLowStock).length,
      outOfStockItems: bundle.items.filter(isOutOfStock).length,
      ...(search ? { searchQuery: search } : {}),
    },
  });
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<StockItemRow | null>(null);
  const [form, setForm] = useState<ItemForm>(EMPTY_ITEM);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [itemOpen, setItemOpen] = useState(false);
  const [mastersOpen, setMastersOpen] = useState(false);
  const [confirm, setConfirm] = useState<StockItemRow | null>(null);
  const [bulkTaxOpen, setBulkTaxOpen] = useState(false);
  const [bulkHsn, setBulkHsn] = useState("");
  const [bulkGstRate, setBulkGstRate] = useState("");
  const [bulkTaxError, setBulkTaxError] = useState<string | null>(null);

  const openNew = useCallback(() => {
    setEditing(null);
    setForm(EMPTY_ITEM);
    setError(null);
    setItemOpen(true);
  }, []);

  const openEdit = useCallback((item: StockItemRow) => {
    setEditing(item);
    setForm(formOf(item));
    setError(null);
    setItemOpen(true);
  }, []);

  function save() {
    if (!form.name.trim()) {
      setError("Give the item a name.");
      return;
    }
    setError(null);
    const input = toInput(form);
    startTransition(async () => {
      const result = await saveItemAction(input, editing?.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setItemOpen(false);
      router.refresh();
    });
  }

  const toggleActive = useCallback(
    (item: StockItemRow) => {
      startTransition(async () => {
        const result = await setItemActiveAction(item.id, !item.isActive);
        if (!result.ok) setError(result.error);
        else router.refresh();
      });
    },
    [router],
  );

  const remove = useCallback(
    (item: StockItemRow) => {
      startTransition(async () => {
        const result = await deleteItemAction(item.id);
        setConfirm(null);
        if (!result.ok) setError(result.error);
        else if (result.data.blocked)
          setError(result.data.reason ?? "Blocked.");
        else router.refresh();
      });
    },
    [router],
  );

  const [activeTab, setActiveTab] = useState("all");
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [sorts, setSorts] = useState<SortSpec[]>([]);
  const colMgr = usePersistedTableColumns({
    tableKey: "items",
    columns: ITEMS_TABLE_COLUMNS,
  });
  const [density, setDensity] = useState<"comfortable" | "compact">("compact");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });

  const filterFields = useMemo<FilterFieldDef[]>(() => {
    const uniqueGroups = Array.from(
      new Set(
        bundle.items
          .map((i) => i.stockGroupName)
          .filter((g): g is string => Boolean(g)),
      ),
    ).sort();
    return [
      {
        id: "type",
        label: "Type",
        type: "enum",
        options: [
          { value: "goods", label: "Goods" },
          { value: "service", label: "Service" },
        ],
      },
      {
        id: "status",
        label: "Status",
        type: "status",
        options: [
          { value: "active", label: "Active" },
          { value: "inactive", label: "Inactive" },
        ],
      },
      {
        id: "group",
        label: "Group",
        type: "enum",
        options: uniqueGroups.map((g) => ({ value: g, label: g })),
      },
      {
        id: "price",
        label: "Sale price",
        type: "money",
      },
      {
        id: "qty",
        label: "Stock quantity",
        type: "number",
      },
      {
        id: "hsn",
        label: "HSN / SAC",
        type: "text",
      },
    ];
  }, [bundle.items]);

  const inactiveCount = useMemo(
    () => bundle.items.filter((i) => !i.isActive).length,
    [bundle.items],
  );

  const lowStockCount = useMemo(
    () => bundle.items.filter(isLowStock).length,
    [bundle.items],
  );

  const outOfStockCount = useMemo(
    () => bundle.items.filter(isOutOfStock).length,
    [bundle.items],
  );

  const servicesCount = useMemo(
    () => bundle.items.filter(isServiceItem).length,
    [bundle.items],
  );

  const builtInTabs: SavedViewTabItem[] = useMemo(
    () => [
      { id: "all", label: "All items", count: bundle.items.length },
      { id: "low_stock", label: "Low stock", count: lowStockCount },
      { id: "out_of_stock", label: "Out of stock", count: outOfStockCount },
      { id: "services", label: "Services", count: servicesCount },
      { id: "inactive", label: "Inactive", count: inactiveCount },
    ],
    [
      bundle.items.length,
      lowStockCount,
      outOfStockCount,
      servicesCount,
      inactiveCount,
    ],
  );
  const tabs: SavedViewTabItem[] = useMemo(
    () => [
      ...builtInTabs,
      ...colMgr.savedViews.map((v) => ({
        id: v.id,
        label: v.label,
        isCustom: true,
      })),
    ],
    [builtInTabs, colMgr.savedViews],
  );

  const filteredItems = useMemo(() => {
    let result = bundle.items;
    if (activeTab === "low_stock") {
      result = result.filter(isLowStock);
    } else if (activeTab === "out_of_stock") {
      result = result.filter(isOutOfStock);
    } else if (activeTab === "services") {
      result = result.filter(isServiceItem);
    } else if (activeTab === "inactive") {
      result = result.filter((i) => !i.isActive);
    }

    const parsed = parseSearchQuery(search);
    const allFilters: ActiveFilter[] = [
      ...activeFilters,
      ...parsed.tokens.map(tokenToActiveFilter),
    ];

    if (allFilters.length > 0) {
      result = result.filter((item) =>
        allFilters.every((f) => {
          const isService = isServiceItem(item);
          const val =
            f.fieldId === "type"
              ? isService
                ? "service"
                : "goods"
              : f.fieldId === "status"
                ? item.isActive
                  ? "active"
                  : "inactive"
                : f.fieldId === "group"
                  ? (item.stockGroupName ?? "")
                  : f.fieldId === "price" || f.fieldId === "amount"
                    ? (item.sellingPrice ?? "0")
                    : f.fieldId === "qty"
                      ? (item.currentStock ?? item.openingQuantity ?? "0")
                      : f.fieldId === "hsn"
                        ? (item.hsnSac ?? "")
                        : item.name;
          const def = filterFields.find((d) => d.id === f.fieldId);
          return matchesFilterValue(val, f, def?.type ?? "text");
        }),
      );
    }

    if (parsed.freeText) {
      const q = parsed.freeText.toLowerCase();
      result = result.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          (item.alias ?? "").toLowerCase().includes(q) ||
          (item.stockGroupName ?? "").toLowerCase().includes(q) ||
          (item.hsnSac ?? "").toLowerCase().includes(q),
      );
    }
    return result;
  }, [bundle.items, activeTab, search, activeFilters, filterFields]);

  const exportCsv = (targetItems = filteredItems) => {
    const headers = [
      "Name",
      "Group",
      "Unit",
      "HSN/SAC",
      "Buying",
      "Selling",
      "Stock value",
      "Status",
    ];
    const dataMatrix = targetItems.map((i) => [
      i.name,
      i.stockGroupName ?? "",
      i.unitSymbol ?? i.unitName ?? "",
      i.hsnSac ?? "",
      i.buyingPrice ?? "",
      i.sellingPrice ?? "",
      isServiceItem(i) ? "0.00" : (i.stockValue ?? i.openingValue ?? "0.00"),
      i.isActive ? "Active" : "Inactive",
    ]);
    const csvContent = serializeFormulaSafeCsv(headers, dataMatrix);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `items-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const columns = useMemo<ColumnDef<DataGridFeatures, StockItemRow, unknown>[]>(
    () =>
      buildItemColumns({
        canWrite,
        openEdit,
        toggleActive,
        setConfirm,
      }),
    [canWrite, openEdit, toggleActive],
  );

  const sorting: SortingState = sorts.map(({ columnId, direction }) => ({
    id: columnId,
    desc: direction === "desc",
  }));
  const rowSelection: RowSelectionState = Object.fromEntries(
    selectedIds.map((id) => [id, true]),
  );
  const effectivePagination = {
    ...pagination,
    pageIndex: Math.min(
      pagination.pageIndex,
      Math.max(Math.ceil(filteredItems.length / pagination.pageSize) - 1, 0),
    ),
  };
  const table = useTable({
    features: dataGridFeatures,
    data: filteredItems,
    columns,
    getRowId: (item) => item.id,
    autoResetPageIndex: false,
    enableMultiSort: true,
    maxMultiSortColCount: 3,
    enableRowSelection: true,
    state: {
      sorting,
      rowSelection,
      columnVisibility: colMgr.columnVisibility,
      columnOrder: ["__select", ...colMgr.columnOrder],
      columnSizing: colMgr.columnSizing,
      columnPinning: {
        start: colMgr.state.pinFirstColumn
          ? ["__select", ...(colMgr.columnPinning.start ?? [])]
          : [],
        end: ["actions"],
      },
      pagination: effectivePagination,
    },
    onPaginationChange: (updater) =>
      setPagination(() =>
        typeof updater === "function" ? updater(effectivePagination) : updater,
      ),
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(sorting) : updater;
      setSorts(
        next.map(({ id, desc }) => ({
          columnId: id,
          direction: desc ? "desc" : "asc",
        })),
      );
    },
    onRowSelectionChange: (updater) => {
      const next =
        typeof updater === "function" ? updater(rowSelection) : updater;
      const visibleIds = new Set(filteredItems.map((item) => item.id));
      const retainedIds = selectedIds.filter((id) => !visibleIds.has(id));
      const newlySelectedIds = Object.keys(next).filter((id) => next[id]);
      setSelectedIds([...retainedIds, ...newlySelectedIds]);
    },
    onColumnOrderChange: (updater) => {
      const previousOrder = ["__select", ...colMgr.columnOrder];
      const next =
        typeof updater === "function" ? updater(previousOrder) : updater;
      colMgr.setState({
        ...colMgr.state,
        columnOrder: next.filter((id) => id !== "__select"),
      });
    },
    onColumnSizingChange: (updater) => {
      const next =
        typeof updater === "function" ? updater(colMgr.columnSizing) : updater;
      colMgr.setState({ ...colMgr.state, columnWidths: next });
    },
  });

  const displayedRows = filteredItems;
  const stockValueTotal = useMemo(() => {
    return displayedRows.reduce((sum, item) => {
      if (isServiceItem(item)) return sum;
      const qty = new Decimal(item.currentStock ?? item.openingQuantity ?? "0");
      if (qty.lte(0)) return sum;
      const computedValue =
        item.stockValue !== undefined
          ? new Decimal(item.stockValue || "0")
          : qty.times(new Decimal(item.buyingPrice ?? item.openingRate ?? "0"));
      return computedValue.isNegative() ? sum : sum.plus(computedValue);
    }, new Decimal(0));
  }, [displayedRows]);

  const visibleColumns = table.getVisibleLeafColumns();
  const labelColumnId =
    visibleColumns.find((c) => c.id === "name")?.id ??
    visibleColumns[0]?.id ??
    "__select";

  const footerContent =
    displayedRows.length > 0 ? (
      <DataGridTableFootRow>
        {visibleColumns.map((column) => {
          if (column.id === labelColumnId) {
            return (
              <DataGridTableFootRowCell
                key={column.id}
                className="whitespace-nowrap font-medium text-foreground text-xs"
              >
                Total · {displayedRows.length}{" "}
                {displayedRows.length === 1 ? "item" : "items"}
              </DataGridTableFootRowCell>
            );
          }
          if (column.id === "opening") {
            return (
              <DataGridTableFootRowCell
                key={column.id}
                className="text-right tabular-nums font-semibold text-foreground text-xs"
              >
                <Money tabular value={stockValueTotal.toFixed(2)} />
              </DataGridTableFootRowCell>
            );
          }
          return <DataGridTableFootRowCell key={column.id} />;
        })}
      </DataGridTableFootRow>
    ) : undefined;

  const hasActiveFilters =
    Boolean(search.trim()) || activeFilters.length > 0 || activeTab !== "all";
  const emptyMessage = hasActiveFilters ? (
    <div className="flex flex-col items-center justify-center gap-2">
      <p className="text-sm font-medium text-foreground">
        No records match your active filters or search.
      </p>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={() => {
          setSearch("");
          setActiveFilters([]);
          setActiveTab("all");
        }}
        className="rounded-md px-3"
      >
        Clear filters
      </Button>
    </div>
  ) : (
    <EmptyState
      icon={PackageIcon}
      title="No items found"
      description="Add the goods and services you buy and sell, and their opening stock."
      primaryAction={
        canWrite ? (
          <Button size="md" variant="secondary" onClick={openNew}>
            <PlusIcon aria-hidden="true" />
            New item
          </Button>
        ) : undefined
      }
    />
  );

  return (
    <div className="flex flex-col gap-6">
      <SceneHeader
        description="Goods and services you buy and sell, with their units, groups and godowns."
        icon={
          <PackageIcon aria-hidden="true" className="size-5 text-chart-1" />
        }
        title="Items"
        actions={
          canWrite && (
            <div className="flex flex-wrap items-center gap-2">
              <UniversalImportDialog
                entityType="items"
                triggerLabel="Import"
                onSuccess={() => router.refresh()}
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setMastersOpen(true)}
              >
                <SettingsIcon aria-hidden="true" />
                Units, godowns and groups
              </Button>
              <Button variant="primary" onClick={openNew}>
                <PlusIcon aria-hidden="true" />
                New item
              </Button>
            </div>
          )
        }
      />

      {error && !itemOpen && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-3">
        <SavedViewTabs
          tabs={tabs}
          value={activeTab}
          onValueChange={(nextId) => {
            setActiveTab(nextId);
            const applied = colMgr.applyView(nextId);
            if (applied?.search !== undefined) {
              setSearch(applied.search);
            }
          }}
          onSaveView={(name) => {
            const created = colMgr.saveView(name, { search });
            setActiveTab(created.id);
          }}
          onRenameView={(id, newName) => colMgr.renameView(id, newName)}
          onDeleteView={(id) => colMgr.deleteView(id)}
        />

        <DataToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search by name, group, HSN, or type price:>1000, qty:<5..."
          searchAriaLabel="Search items"
          filterFields={filterFields}
          activeFilters={activeFilters}
          onFiltersChange={setActiveFilters}
          sortableColumns={SORTABLE_COLUMNS}
          sorts={sorts}
          onSortsChange={setSorts}
          density={density}
          onDensityChange={setDensity}
          onExportCsv={exportCsv}
          onExportExcel={exportCsv}
        >
          <ColumnManager
            columns={ITEMS_TABLE_COLUMNS}
            state={colMgr.state}
            onChange={colMgr.setState}
            onReset={colMgr.resetToDefault}
            isSaving={colMgr.isSaving}
          />
        </DataToolbar>

        <div
          role="region"
          aria-label="Items table"
          className="space-y-0 overflow-hidden rounded-xl border border-border bg-card"
        >
          {selectedIds.length > 0 && (
            <div
              data-slot="bulk-action-bar"
              className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/40 px-4 py-2"
            >
              <span className="text-xs font-medium text-foreground">
                <span className="font-semibold tabular-nums">
                  {selectedIds.length}
                </span>{" "}
                selected
              </span>
              <div className="flex items-center gap-1.5">
                {canWrite && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setBulkHsn("");
                      setBulkGstRate("");
                      setBulkTaxError(null);
                      setBulkTaxOpen(true);
                    }}
                  >
                    Set HSN &amp; GST
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    exportCsv(
                      filteredItems.filter((item) =>
                        selectedIds.includes(item.id),
                      ),
                    )
                  }
                >
                  Export selected ({selectedIds.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="tertiary"
                  onClick={() => setSelectedIds([])}
                >
                  Clear
                </Button>
              </div>
            </div>
          )}
          <DataGrid
            table={table}
            recordCount={filteredItems.length}
            emptyMessage={emptyMessage}
            onRowClick={(item) => router.push(`/items/${item.id}`)}
            tableLayout={{
              ...RECORD_TABLE_LAYOUT,
              dense: density === "compact",
              width: "fixed",
              columnsResizable: true,
              columnsMovable: false,
              columnsPinnable: false,
              columnsVisibility: false,
              cellSelection: false,
            }}
          >
            <DataGridContainer>
              <DataGridScrollArea>
                <DataGridTable footerContent={footerContent} />
              </DataGridScrollArea>
            </DataGridContainer>

            <div className="border-t border-border px-3.5">
              <DataGridPagination />
            </div>
          </DataGrid>
        </div>
      </div>

      <ItemChooserDialog
        open={chooserOpen}
        onOpenChange={setChooserOpen}
        units={bundle.units}
        godowns={bundle.godowns}
        groups={bundle.groups}
        onItemSaved={() => router.refresh()}
      />

      <DashboardDrawer
        open={itemOpen}
        onOpenChange={setItemOpen}
        title={editing ? "Edit item" : "New item"}
        description="Rates and quantities are kept exact, never rounded."
        fullPageHref={editing ? `/items/${editing.id}?edit=true` : "/items/new"}
        footer={
          <>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setItemOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              aria-live="polite"
              variant="primary"
              loading={isPending}
              size="sm"
              onClick={save}
            >
              {editing ? "Save item" : "Add item"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="item-name" label="Item name" required>
              <Input
                id="item-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field id="item-alias" label="Alias">
              <Input
                id="item-alias"
                value={form.alias}
                onChange={(e) => setForm({ ...form, alias: e.target.value })}
              />
            </Field>
            <Field id="item-group" label="Group">
              <Picker
                id="item-group"
                items={bundle.groups.map((g) => ({
                  value: g.id,
                  label: g.name,
                }))}
                placeholder="No group"
                value={form.stockGroupId}
                onChange={(stockGroupId) => setForm({ ...form, stockGroupId })}
              />
            </Field>
            <Field id="item-unit" label="Unit">
              <Picker
                id="item-unit"
                items={bundle.units.map((u) => ({
                  value: u.id,
                  label: u.symbol ?? u.name,
                }))}
                placeholder="No unit"
                value={form.unitId}
                onChange={(unitId) => setForm({ ...form, unitId })}
              />
            </Field>
            <Field id="item-hsn-sac" label="HSN / SAC">
              <HsnSacCombobox
                id="item-hsn-sac"
                size="sm"
                value={form.hsnSac}
                contextHint={{
                  title: form.name,
                  description: form.description,
                  groupHint:
                    bundle.groups.find((g) => g.id === form.stockGroupId)
                      ?.name ?? undefined,
                  unitHint:
                    bundle.units.find((u) => u.id === form.unitId)?.symbol ??
                    bundle.units.find((u) => u.id === form.unitId)?.name ??
                    undefined,
                }}
                onChange={(val) => setForm({ ...form, hsnSac: val })}
              />
            </Field>
            <Field id="item-reorder-level" label="Reorder level">
              <Input
                id="item-reorder-level"
                inputMode="decimal"
                value={form.reorderLevel}
                onChange={(e) =>
                  setForm({ ...form, reorderLevel: e.target.value })
                }
              />
            </Field>
            <Field id="item-buying-price" label="Buying price">
              <Input
                id="item-buying-price"
                inputMode="decimal"
                value={form.buyingPrice}
                onChange={(e) =>
                  setForm({ ...form, buyingPrice: e.target.value })
                }
              />
            </Field>
            <Field id="item-selling-price" label="Selling price">
              <Input
                id="item-selling-price"
                inputMode="decimal"
                value={form.sellingPrice}
                onChange={(e) =>
                  setForm({ ...form, sellingPrice: e.target.value })
                }
              />
            </Field>
          </div>

          {!editing && (
            <fieldset className="grid gap-4 rounded-md border border-solid p-4 sm:grid-cols-4">
              <legend className="px-1 text-sm font-medium">
                Opening stock
              </legend>
              <Field id="opening-stock-quantity" label="Quantity">
                <Input
                  id="opening-stock-quantity"
                  inputMode="decimal"
                  value={form.openingQuantity}
                  onChange={(e) =>
                    setForm({ ...form, openingQuantity: e.target.value })
                  }
                />
              </Field>
              <Field id="opening-stock-rate" label="Rate">
                <Input
                  id="opening-stock-rate"
                  inputMode="decimal"
                  value={form.openingRate}
                  onChange={(e) =>
                    setForm({ ...form, openingRate: e.target.value })
                  }
                />
              </Field>
              <Field id="opening-stock-date" label="As at date">
                <DateField
                  id="opening-stock-date"
                  value={form.openingDate}
                  onChange={(val) => setForm({ ...form, openingDate: val })}
                  className="w-full"
                />
              </Field>
              <Field id="opening-stock-godown" label="Godown">
                <Picker
                  id="opening-stock-godown"
                  items={bundle.godowns.map((g) => ({
                    value: g.id,
                    label: g.name,
                  }))}
                  placeholder="Primary"
                  value={form.godownId}
                  onChange={(godownId) => setForm({ ...form, godownId })}
                />
              </Field>
              <p className="text-xs text-muted-foreground sm:col-span-3">
                Opening value is worked out as quantity × rate and added to your
                stock accounts.
              </p>
            </fieldset>
          )}

          <CpcAnalysisDefaultsSection
            defaultCostCentreId={form.defaultCostCentreId}
            defaultProfitCentreId={form.defaultProfitCentreId}
            onDefaultCostCentreChange={(id) =>
              setForm({ ...form, defaultCostCentreId: id })
            }
            onDefaultProfitCentreChange={(id) =>
              setForm({ ...form, defaultProfitCentreId: id })
            }
            helperText="Pre-fills item line analysis in sales and purchase bills when explicit line selection is left blank."
          />

          <Field id="item-description" label="Description">
            <Input
              id="item-description"
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
            />
          </Field>
        </div>
      </DashboardDrawer>

      <Dialog
        open={Boolean(confirm)}
        onOpenChange={(open) => !open && setConfirm(null)}
      >
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {confirm?.name}</DialogTitle>
            <DialogDescription>
              Items already on an entry cannot be deleted — make them inactive
              instead so past documents keep their names.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setConfirm(null)}
            >
              Keep
            </Button>
            <Button
              disabled={isPending || !confirm}
              size="sm"
              variant="primary" tone="critical"
              onClick={() => confirm && remove(confirm)}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog open={bulkTaxOpen} onOpenChange={setBulkTaxOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Set HSN &amp; GST ({selectedIds.length} items)
            </DialogTitle>
            <DialogDescription>
              Apply an HSN/SAC code and GST slab to all selected items. Leave a
              field blank to keep existing values on those items.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 px-6 py-2">
            {bulkTaxError && (
              <p role="alert" className="text-xs text-destructive">
                {bulkTaxError}
              </p>
            )}
            <Field id="bulk-hsn" label="HSN / SAC code">
              <Input
                id="bulk-hsn"
                inputMode="numeric"
                placeholder="e.g. 8471 or 998314"
                value={bulkHsn}
                onChange={(e) => setBulkHsn(e.target.value)}
              />
            </Field>
            <Field id="bulk-gst-rate" label="GST rate (%)">
              <Select
                value={bulkGstRate}
                onValueChange={(value) => setBulkGstRate(value ?? "")}
              >
                <SelectTrigger id="bulk-gst-rate" size="sm">
                  <SelectValue placeholder="Keep existing GST rate" />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="">Keep existing rate</SelectItem>
                  <SelectItem value="0">0% (Exempt / Nil)</SelectItem>
                  <SelectItem value="5">5% GST</SelectItem>
                  <SelectItem value="12">12% GST</SelectItem>
                  <SelectItem value="18">18% GST</SelectItem>
                  <SelectItem value="28">28% GST</SelectItem>
                </SelectPopup>
              </Select>
            </Field>
          </div>
          <DialogFooter>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setBulkTaxOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isPending || (!bulkHsn.trim() && !bulkGstRate)}
              onClick={() => {
                setBulkTaxError(null);
                startTransition(async () => {
                  const res = await bulkUpdateHsnGstAction({
                    itemIds: selectedIds,
                    ...(bulkHsn.trim() ? { hsnSac: bulkHsn.trim() } : {}),
                    ...(bulkGstRate ? { gstRate: bulkGstRate } : {}),
                  });
                  if (!res.ok) {
                    setBulkTaxError(res.error);
                    return;
                  }
                  setBulkTaxOpen(false);
                  setSelectedIds([]);
                  router.refresh();
                });
              }}
              loading={isPending}
            >
              Apply to selected
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <MastersDialog
        bundle={bundle}
        isPending={isPending}
        open={mastersOpen}
        onOpenChange={setMastersOpen}
        startTransition={startTransition}
        onError={setError}
      />
    </div>
  );
}

function Field({
  id,
  label,
  required,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground" htmlFor={id}>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </Label>
      {children}
    </div>
  );
}

function Picker({
  id,
  items,
  placeholder,
  value,
  onChange,
}: {
  id: string;
  items: { value: string; label: string }[];
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => onChange(next ?? "")}
    >
      <SelectTrigger className="w-full" id={id}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectPopup>
        <SelectItem value="">Clear</SelectItem>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

/** Units, godowns and groups: three small masters in one dialog. */
function MastersDialog({
  bundle,
  isPending,
  open,
  onOpenChange,
  startTransition,
  onError,
}: {
  bundle: MastersBundle;
  isPending: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  startTransition: (fn: () => void) => void;
  onError: (message: string | null) => void;
}) {
  const router = useRouter();
  const [unitName, setUnitName] = useState("");
  const [unitUqc, setUnitUqc] = useState("NOS");
  const [godownName, setGodownName] = useState("");
  const [groupName, setGroupName] = useState("");
  const [categoryName, setCategoryName] = useState("");

  /** Creates or updates a master; the screen re-reads everything after it. */
  function add(call: () => Promise<GateResult<unknown>>, onSaved: () => void) {
    startTransition(async () => {
      const result = await call();
      if (!result.ok) onError(result.error);
      else {
        onSaved();
        router.refresh();
      }
    });
  }

  /** Deletes a master, surfacing the reason when the books refuse it. */
  function remove(call: () => Promise<GateResult<DeleteOutcome>>) {
    startTransition(async () => {
      const result = await call();
      if (!result.ok) onError(result.error);
      else if (result.data.blocked) onError(result.data.reason ?? "Blocked.");
      else router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Item masters</DialogTitle>
          <DialogDescription>
            A unit already used by an item or an entry cannot be renamed or
            deleted.
          </DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[60vh] flex-col gap-6 overflow-y-auto p-6 pt-2">
          <MasterSection title="Units">
            {bundle.units.map((unit: UnitRow) => (
              <MasterRow
                key={unit.id}
                label={`${unit.symbol ?? unit.name}${unit.uqc ? ` (${unit.uqc})` : ""}`}
              >
                <Button
                  type="button"
                  aria-label={`Delete unit ${unit.name}`}
                  disabled={isPending}
                  size="icon"
                  variant="tertiary"
                  onClick={() => remove(() => deleteUnitAction(unit.id))}
                >
                  <TrashIcon aria-hidden="true" />
                </Button>
              </MasterRow>
            ))}
            <div className="flex items-center gap-2">
              <Input
                aria-label="New unit name"
                className="grow"
                placeholder="New unit, e.g. Kg"
                value={unitName}
                onChange={(event) => setUnitName(event.target.value)}
              />
              <Input
                aria-label="GST UQC code"
                className="w-20 uppercase tabular-nums"
                maxLength={3}
                placeholder="NOS"
                value={unitUqc}
                onChange={(event) =>
                  setUnitUqc(event.target.value.toUpperCase())
                }
              />
              <Button
                type="button"
                disabled={!unitName.trim()}
                size="sm"
                variant="secondary"
                onClick={() =>
                  add(
                    () =>
                      saveUnitAction({
                        isSimple: true,
                        name: unitName.trim(),
                        uqc: unitUqc.trim() || "OTH",
                      }),
                    () => setUnitName(""),
                  )
                }
              >
                <PlusIcon aria-hidden="true" />
                Add
              </Button>
            </div>
          </MasterSection>

          <MasterSection title="Godowns">
            {bundle.godowns.map((godown: GodownRow) => (
              <MasterRow key={godown.id} label={godown.name}>
                <Button
                  type="button"
                  aria-label={`Delete godown ${godown.name}`}
                  disabled={isPending}
                  size="icon"
                  variant="tertiary"
                  onClick={() => remove(() => deleteGodownAction(godown.id))}
                >
                  <TrashIcon aria-hidden="true" />
                </Button>
              </MasterRow>
            ))}
            <AddRow
              placeholder="New godown, e.g. Warehouse 2"
              value={godownName}
              onValueChange={setGodownName}
              onAdd={() =>
                add(
                  () => saveGodownAction({ name: godownName.trim() }),
                  () => setGodownName(""),
                )
              }
            />
          </MasterSection>

          <MasterSection title="Item groups">
            {bundle.groups.map((group: StockGroupRow) => (
              <MasterRow key={group.id} label={group.name}>
                <Button
                  type="button"
                  aria-label={`Delete group ${group.name}`}
                  disabled={isPending}
                  size="icon"
                  variant="tertiary"
                  onClick={() => remove(() => deleteStockGroupAction(group.id))}
                >
                  <TrashIcon aria-hidden="true" />
                </Button>
              </MasterRow>
            ))}
            <AddRow
              placeholder="New group, e.g. Fast-moving"
              value={groupName}
              onValueChange={setGroupName}
              onAdd={() =>
                add(
                  () => saveStockGroupAction({ name: groupName.trim() }),
                  () => setGroupName(""),
                )
              }
            />
          </MasterSection>

          <MasterSection title="Categories">
            {bundle.categories.map((category: StockCategoryRow) => (
              <MasterRow key={category.id} label={category.name}>
                <Button
                  type="button"
                  aria-label={`Delete category ${category.name}`}
                  disabled={isPending}
                  size="icon"
                  variant="tertiary"
                  onClick={() =>
                    remove(() => deleteStockCategoryAction(category.id))
                  }
                >
                  <TrashIcon aria-hidden="true" />
                </Button>
              </MasterRow>
            ))}
            <AddRow
              placeholder="New category, e.g. Electronics"
              value={categoryName}
              onValueChange={setCategoryName}
              onAdd={() =>
                add(
                  () => saveStockCategoryAction({ name: categoryName.trim() }),
                  () => setCategoryName(""),
                )
              }
            />
          </MasterSection>
        </div>
        <DialogFooter className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="tertiary" render={<Link href="/inventory/units" />}>
              Full Units
            </Button>
            <Button size="sm" variant="tertiary" render={<Link href="/inventory/groups" />}>
              Groups
            </Button>
            <Button size="sm" variant="tertiary" render={<Link href="/inventory/categories" />}>
              Categories
            </Button>
            <Button size="sm" variant="tertiary" render={<Link href="/inventory/godowns" />}>
              Godowns
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function MasterSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </section>
  );
}

function MasterRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="grow text-sm">{label}</span>
      {children}
    </div>
  );
}

function AddRow({
  onAdd,
  placeholder,
  value,
  onValueChange,
}: {
  onAdd: () => void;
  placeholder: string;
  value: string;
  onValueChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Input
        aria-label={placeholder}
        className="grow"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
      />
      <Button
        disabled={!value.trim()}
        size="sm"
        variant="secondary"
        onClick={onAdd}
      >
        <PlusIcon aria-hidden="true" />
        Add
      </Button>
    </div>
  );
}
