"use client";
"use no memo";

import {
  useEffect,
  useState,
  useTransition,
  useMemo,
  useCallback,
} from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { companyHref } from "@coridawn/config/handles";
import Decimal from "decimal.js";
import type { IsoDate } from "@coridawn/contracts";
import type { StockItemDefaultsSuggestion } from "@coridawn/services/cpc";
import type { ItemInput, StockItemRow } from "@coridawn/services/stock";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  DownloadIcon,
  PlusIcon,
  PackageIcon,
  SparklesIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { SceneHeader } from "@/components/shell/scene-header";
import { DashboardDrawer } from "@/components/shell/dashboard-drawer";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import {
  DataGrid,
  invalidateGridResource,
  type DataGridCacheConfig,
  type GridResult,
} from "@coridawn/ui/components/data-grid";
import {
  SavedViewTabs,
  type SavedViewTabItem,
} from "@coridawn/ui/components/patterns/saved-view-tabs";
import { serializeFormulaSafeCsv } from "@coridawn/ui/lib/table-query";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { HsnSacCombobox } from "@/components/patterns/hsn-sac-combobox";
import { CpcAnalysisDefaultsSection } from "@/components/patterns/cpc-defaults-fields";
import { resolveStockGroupControllingInheritance } from "@/app/(shell)/items/item-editor/components/item-controlling-card";
import { UniversalImportDialog } from "@/components/import/universal-import-dialog";
import { ExportDialog } from "@/components/export/export-dialog";
import { QuickItemServiceDialog } from "@/components/masters/quick-item-service-dialog";
import { ItemChooserDialog } from "./item-chooser-dialog";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";
import { useCompanyHandle } from "@/lib/company-urls";
import {
  bulkDeleteItemsAction,
  bulkUpdateHsnGstAction,
  deleteItemAction,
  getMastersAction,
  saveItemAction,
  setItemActiveAction,
  type MastersBundle,
} from "@/app/(shell)/items/actions";
import { downloadCatalogWorkbookAction } from "@/app/(shell)/import/actions";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import {
  isLowStock,
  isNonStockItem,
  isOutOfStock,
  isServiceItem,
  tracksInventory,
} from "./item-predicates";
import {
  usePersistedTableColumns,
  type ManagedColumnMeta,
} from "@/components/patterns/column-manager";
import { buildItemColumns, ITEM_COLUMN_CONFIG } from "./item-columns";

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
    defaultWidth: 56,
    minWidth: 56,
  },
];

/** Blank master. Amounts and dates stay strings so nothing becomes a float. */
const EMPTY_ITEM: ItemForm = {
  itemType: "stock",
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
  itemType: "stock" | "service" | "non-stock";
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

const blank = (value: string) => (value.trim() === "" ? null : value.trim());

function toInput(form: ItemForm): ItemInput {
  const isStock = form.itemType === "stock";
  return {
    itemType: form.itemType,
    name: form.name.trim(),
    alias: blank(form.alias),
    description: blank(form.description),
    stockGroupId: form.stockGroupId || null,
    unitId: form.unitId || null,
    hsnSac: blank(form.hsnSac),
    sellingPrice: blank(form.sellingPrice),
    buyingPrice: blank(form.buyingPrice),
    mrp: blank(form.mrp),
    reorderLevel: isStock ? blank(form.reorderLevel) : null,
    openingQuantity: isStock ? (blank(form.openingQuantity) ?? "0") : "0",
    openingRate: isStock ? (blank(form.openingRate) ?? "0") : "0",
    openingDate:
      isStock && form.openingDate ? (form.openingDate as IsoDate) : undefined,
    godownId: isStock ? form.godownId || null : null,
    defaultGodownId: isStock ? form.godownId || null : null,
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
  const companyHandle = useCompanyHandle() ?? "default";
  const hrefFor = useCallback(
    (path: string) =>
      companyHref(companyHandle === "default" ? null : companyHandle, path),
    [companyHandle],
  );
  const [isPending, startTransition] = useTransition();
  useAssistantPageContext({
    pathname: "/items",
    pageTitle: "Items",
    module: "items",
    visibleSummary: {
      totalItems: bundle.items.length,
      lowStockItems: bundle.items.filter(isLowStock).length,
      outOfStockItems: bundle.items.filter(isOutOfStock).length,
    },
  });
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<StockItemRow | null>(null);
  const [form, setForm] = useState<ItemForm>(EMPTY_ITEM);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [itemOpen, setItemOpen] = useState(false);
  const [confirm, setConfirm] = useState<StockItemRow | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState<string | null>(null);
  const [isBulkDeleting, startBulkDeleteTransition] = useTransition();
  const [bulkTaxOpen, setBulkTaxOpen] = useState(false);
  const [bulkHsn, setBulkHsn] = useState("");
  const [bulkGstRate, setBulkGstRate] = useState("");
  const [bulkTaxError, setBulkTaxError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [itemDefaultsSug, setItemDefaultsSug] =
    useState<StockItemDefaultsSuggestion | null>(null);
  const [dismissedItemSug, setDismissedItemSug] = useState(false);

  useEffect(() => {
    if (editing || !itemOpen) {
      setItemDefaultsSug(null);
      return;
    }
    const cleanName = form.name.trim();
    if (cleanName.length < 3) {
      setItemDefaultsSug(null);
      return;
    }
    setDismissedItemSug(false);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch("/api/cpc/intelligence", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              mode: "stock_item_defaults",
              itemName: cleanName,
            }),
          });
          if (!res.ok) return;
          const json = (await res.json()) as {
            ok?: boolean;
            data?: StockItemDefaultsSuggestion;
          };
          if (json.ok && json.data) {
            setItemDefaultsSug(json.data);
          }
        } catch {
          // Graceful no-op on abort or network failure
        }
      })();
    }, 500);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [editing, form.name, itemOpen]);

  const openNew = useCallback(() => {
    setEditing(null);
    setForm(EMPTY_ITEM);
    setError(null);
    setItemOpen(true);
  }, []);

  const openEdit = useCallback(
    (item: StockItemRow) => {
      router.push(hrefFor(`/items/${item.id}?edit=true`));
    },
    [router, hrefFor],
  );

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
      invalidateGridResource("items");
      router.refresh();
    });
  }

  const toggleActive = useCallback(
    (item: StockItemRow) => {
      startTransition(async () => {
        const result = await setItemActiveAction(item.id, !item.isActive);
        if (!result.ok) setError(result.error);
        else {
          invalidateGridResource("items");
          router.refresh();
        }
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
        else {
          invalidateGridResource("items");
          router.refresh();
        }
      });
    },
    [router],
  );

  const [activeTab, setActiveTab] = useState("all");
  const colMgr = usePersistedTableColumns({
    tableKey: "items",
    columns: ITEMS_TABLE_COLUMNS,
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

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

  const stockItemsCount = useMemo(
    () => bundle.items.filter(tracksInventory).length,
    [bundle.items],
  );

  const servicesCount = useMemo(
    () => bundle.items.filter(isServiceItem).length,
    [bundle.items],
  );

  const nonStockCount = useMemo(
    () => bundle.items.filter(isNonStockItem).length,
    [bundle.items],
  );

  const builtInTabs: SavedViewTabItem[] = useMemo(
    () => [
      { id: "all", label: "All", count: bundle.items.length },
      { id: "stock", label: "Stock Items", count: stockItemsCount },
      { id: "services", label: "Services", count: servicesCount },
      { id: "non_stock", label: "Non-Stock", count: nonStockCount },
      { id: "low_stock", label: "Low stock", count: lowStockCount },
      { id: "out_of_stock", label: "Out of stock", count: outOfStockCount },
      { id: "inactive", label: "Inactive", count: inactiveCount },
    ],
    [
      bundle.items.length,
      stockItemsCount,
      servicesCount,
      nonStockCount,
      lowStockCount,
      outOfStockCount,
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

  const rowFilter = useCallback(
    (item: StockItemRow) => {
      if (activeTab === "stock") return tracksInventory(item);
      if (activeTab === "services") return isServiceItem(item);
      if (activeTab === "non_stock") return isNonStockItem(item);
      if (activeTab === "low_stock") return isLowStock(item);
      if (activeTab === "out_of_stock") return isOutOfStock(item);
      if (activeTab === "inactive") return !item.isActive;
      return true;
    },
    [activeTab],
  );

  const viewItems = useMemo(
    () => bundle.items.filter(rowFilter),
    [bundle.items, rowFilter],
  );

  const exportCsv = useCallback((targetItems: StockItemRow[]) => {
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
  }, []);

  const selectedItems = useMemo(() => {
    const idSet = new Set(selectedIds);
    return bundle.items.filter((item) => idSet.has(item.id));
  }, [selectedIds, bundle.items]);
  const activeSelectedIds = selectedIds;

  function handleBulkDelete() {
    const targetIds = selectedItems.map((item) => item.id);
    if (targetIds.length === 0) return;
    setBulkDeleteError(null);
    startBulkDeleteTransition(async () => {
      const res = await bulkDeleteItemsAction(targetIds);
      if (!res.ok) {
        setBulkDeleteError(res.error);
        toastManager.add({
          type: "error",
          title: "Could not delete selected items",
          description: res.error,
        });
        return;
      }
      const { deletedIds, skipped } = res.data;
      setBulkDeleteOpen(false);
      setSelectedIds([]);
      const deletedCount = deletedIds.length;
      const skippedCount = skipped.length;
      if (deletedCount > 0 && skippedCount === 0) {
        toastManager.add({
          type: "success",
          title: `Deleted ${deletedCount} ${deletedCount === 1 ? "item" : "items"}`,
        });
      } else if (deletedCount > 0 && skippedCount > 0) {
        toastManager.add({
          type: "warning",
          title: `Deleted ${deletedCount} ${deletedCount === 1 ? "item" : "items"}; ${skippedCount} skipped`,
          description: skipped[0]
            ? `${skipped[0].name}: ${skipped[0].reason}`
            : undefined,
        });
      } else if (skippedCount > 0) {
        toastManager.add({
          type: "error",
          title: `Could not delete ${skippedCount} ${skippedCount === 1 ? "item" : "items"}`,
          description: skipped[0]
            ? `${skipped[0].name}: ${skipped[0].reason}`
            : "Selected items are referenced by existing transactions.",
        });
      }
      invalidateGridResource("items");
      router.refresh();
    });
  }

  const warehouseNamesById = useMemo(
    () => Object.fromEntries(bundle.godowns.map((g) => [g.id, g.name])),
    [bundle.godowns],
  );
  const ledgerNamesById = useMemo(
    () =>
      Object.fromEntries(
        [...bundle.ledgers.income, ...bundle.ledgers.expense].map((l) => [
          l.id,
          l.name,
        ]),
      ),
    [bundle.ledgers.income, bundle.ledgers.expense],
  );

  const costCentreNamesById = useMemo(
    () =>
      Object.fromEntries(
        (bundle.cpc?.costCentres ?? []).map((cc) => [cc.id, cc.name]),
      ),
    [bundle.cpc?.costCentres],
  );
  const profitCentreNamesById = useMemo(
    () =>
      Object.fromEntries(
        (bundle.cpc?.profitCentres ?? []).map((pc) => [pc.id, pc.name]),
      ),
    [bundle.cpc?.profitCentres],
  );

  const [stockDisplayMode, setStockDisplayMode] = useState<"base" | "pack">(
    "base",
  );
  const columns = useMemo(
    () =>
      buildItemColumns({
        canWrite,
        openEdit,
        toggleActive,
        setConfirm,
        hrefFor,
        stockDisplayMode,
        warehouseNamesById,
        ledgerNamesById,
        costCentreNamesById,
        profitCentreNamesById,
      }),
    [
      canWrite,
      openEdit,
      toggleActive,
      hrefFor,
      stockDisplayMode,
      warehouseNamesById,
      ledgerNamesById,
      costCentreNamesById,
      profitCentreNamesById,
    ],
  );

  const initialGridResult = useMemo<GridResult<StockItemRow>>(
    () => ({
      rows: bundle.items,
      nextCursor: null,
      total: bundle.items.length,
      totalEstimated: false,
      aggregates: {},
      groups: [],
    }),
    [bundle.items],
  );

  const cacheConfig = useMemo<DataGridCacheConfig<StockItemRow>>(
    () => ({
      resourceKey: "items",
      tenantKey: companyHandle,
      staleTimeMs: 15_000,
      refetchIntervalMs: 30_000,
      refetchOnWindowFocus: true,
      initialData: initialGridResult,
      fetcher: async () => {
        const res = await getMastersAction();
        if (!res.ok) {
          throw new Error(res.error ?? "Failed to refresh items");
        }
        return {
          rows: res.data.items,
          nextCursor: null,
          total: res.data.items.length,
          totalEstimated: false,
          aggregates: {},
          groups: [],
        };
      },
    }),
    [companyHandle, initialGridResult],
  );

  const handleCellEdit = useCallback(
    async (rowId: string, columnId: string, rawValue: unknown) => {
      const target = bundle.items.find((i) => i.id === rowId);
      if (!target) {
        return { success: false, error: "Item not found" };
      }

      if (columnId === "status") {
        const nextActive = String(rawValue ?? "").toLowerCase() === "active";
        if (nextActive === target.isActive) return { success: true };
        const res = await setItemActiveAction(target.id, nextActive);
        if (!res.ok) return { success: false, error: res.error };
        invalidateGridResource("items");
        router.refresh();
        return { success: true };
      }

      const str = String(rawValue ?? "").trim();
      let nextName = target.name;
      let nextHsn = target.hsnSac;
      let nextSelling = target.sellingPrice;
      let nextReorder = target.reorderLevel;
      let nextGodown = target.defaultGodownId;
      let nextType: "stock" | "service" | "non-stock" =
        isServiceItem(target)
          ? "service"
          : isNonStockItem(target)
            ? "non-stock"
            : "stock";

      if (columnId === "name") {
        if (!str) return { success: false, error: "Item name is required" };
        nextName = str;
      } else if (columnId === "hsn") {
        nextHsn = str || null;
      } else if (columnId === "warehouseName") {
        nextGodown = str || null;
      } else if (columnId === "type") {
        const normalizedType = str.toLowerCase();
        if (normalizedType === "service") nextType = "service";
        else if (normalizedType === "non-stock") nextType = "non-stock";
        else nextType = "stock";
      } else if (columnId === "selling" || columnId === "reorderLevel") {
        let normalized: string | null = null;
        if (str) {
          try {
            const dec = new Decimal(str.replace(/,/g, "").replace(/[₹\s]/g, ""));
            if (dec.isNegative()) {
              return { success: false, error: "Value cannot be negative" };
            }
            normalized = dec.toFixed(2);
          } catch {
            return { success: false, error: "Enter a valid number" };
          }
        }
        if (columnId === "selling") nextSelling = normalized;
        else nextReorder = normalized;
      } else {
        return { success: false, error: "Field is read-only inline" };
      }

      const input: ItemInput = {
        itemType: nextType,
        name: nextName,
        alias: target.alias,
        description: target.description,
        stockGroupId: target.stockGroupId,
        unitId: target.unitId,
        hsnSac: nextHsn,
        sellingPrice: nextSelling,
        buyingPrice: target.buyingPrice,
        mrp: target.mrp,
        reorderLevel: nextReorder,
        openingQuantity: target.openingQuantity ?? "0",
        openingRate: target.openingRate ?? "0",
        openingDate: target.openingDate ?? undefined,
        godownId: nextGodown,
        defaultGodownId: nextGodown,
        defaultCostCentreId: target.defaultCostCentreId ?? null,
        defaultProfitCentreId: target.defaultProfitCentreId ?? null,
      };
      const res = await saveItemAction(input, target.id);
      if (!res.ok) {
        return { success: false, error: res.error };
      }
      invalidateGridResource("items");
      router.refresh();
      return { success: true };
    },
    [bundle.items, router],
  );

  const hasActiveFilters = activeTab !== "all";
  const emptyMessage = hasActiveFilters ? (
    <EmptyState
      illustration="system-search-empty"
      illustrationSize="sm"
      title="No matching results"
      description="No records match your active view."
      primaryAction={
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => {
            setActiveTab("all");
          }}
        >
          Clear filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      illustration="inventory-items-empty"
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
      secondaryAction={
        canWrite ? (
          <UniversalImportDialog
            entityType="items"
            triggerLabel="Import items"
            onSuccess={() => {
              invalidateGridResource("items");
              router.refresh();
            }}
          />
        ) : undefined
      }
    />
  );

  return (
    <div className="flex flex-col gap-6 cd-scroll-pb">
      <SceneHeader
        description="Goods and services you buy and sell, with their units, groups and godowns."
        icon={
          <PackageIcon aria-hidden="true" className="size-5 text-chart-1" />
        }
        title="Items"
        actions={
          canWrite && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setExportOpen(true)}
              >
                <DownloadIcon className="size-4" aria-hidden="true" />
                Export
              </Button>
              <UniversalImportDialog
                entityType="items"
                triggerLabel="Import"
                onSuccess={() => {
                  invalidateGridResource("items");
                  router.refresh();
                }}
              />
              <Button
                variant="primary"
                size="md"
                render={<Link href={hrefFor("/items/new?type=stock")} />}
              >
                <PlusIcon className="size-4" aria-hidden="true" />
                New Stock Item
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

      <DataGrid
        headerTabs={
          <SavedViewTabs
            tabs={tabs}
            value={activeTab}
            onValueChange={(nextId) => {
              setActiveTab(nextId);
              colMgr.applyView(nextId);
            }}
            onSaveView={(name) => {
              const created = colMgr.saveView(name, {});
              setActiveTab(created.id);
            }}
            onRenameView={(id, newName) => colMgr.renameView(id, newName)}
            onDeleteView={(id) => colMgr.deleteView(id)}
          />
        }
        toolbarExtra={
          <div className="inline-flex h-8 shrink-0 items-center gap-1.5">
            <span className="hidden text-xs text-muted-foreground sm:inline">
              Stock:
            </span>
            <div
              role="group"
              aria-label="Stock display unit"
              className="inline-flex h-8 items-center rounded-control border border-grid-border bg-surface-secondary p-0.5"
            >
              <Button
                type="button"
                size="sm"
                shape="control"
                variant="tertiary"
                aria-pressed={stockDisplayMode === "base"}
                onClick={() => setStockDisplayMode("base")}
                className={
                  stockDisplayMode === "base"
                    ? "h-7 rounded-sm bg-card px-2.5 text-xs font-medium text-foreground shadow-100 hover:bg-card"
                    : "h-7 rounded-sm px-2.5 text-xs font-medium text-muted-foreground hover:bg-transparent hover:text-foreground"
                }
              >
                Base unit
              </Button>
              <Button
                type="button"
                size="sm"
                shape="control"
                variant="tertiary"
                aria-pressed={stockDisplayMode === "pack"}
                onClick={() => setStockDisplayMode("pack")}
                className={
                  stockDisplayMode === "pack"
                    ? "h-7 rounded-sm bg-card px-2.5 text-xs font-medium text-foreground shadow-100 hover:bg-card"
                    : "h-7 rounded-sm px-2.5 text-xs font-medium text-muted-foreground hover:bg-transparent hover:text-foreground"
                }
              >
                Pack view
              </Button>
            </div>
          </div>
        }
        cache={cacheConfig}
        columns={columns}
        rowFilter={rowFilter}
        getRowId={(item) => item.id}
        viewStorageKey="items"
        exportFileName={`items-${new Date().toISOString().slice(0, 10)}`}
        density="comfortable"
        ariaLabel="Items table"
        entityLabel="item"
        entityPluralLabel="items"
        getRowHref={(item) => hrefFor(`/items/${item.id}`)}
        onCellEdit={canWrite ? handleCellEdit : undefined}
        onArchiveRow={canWrite ? (item) => toggleActive(item) : undefined}
        onDeleteRow={canWrite ? (item) => setConfirm(item) : undefined}
        emptyContent={emptyMessage}
        features={{
          sorting: true,
          multiSort: true,
          columnResizing: true,
          columnPinning: true,
          columnReordering: true,
          columnVisibility: true,
          stickyHeader: true,
          densityControl: true,
          fullscreen: false,
          shortcutsOverlay: false,
          savedViews: false,
          filterBuilder: true,
          grouping: true,
          rowSelection: true,
          bulkActions: true,
          inlineEdit: canWrite,
          spreadsheetNav: true,
          footerAggregates: true,
          export: true,
          pagination: true,
          virtualize: "auto",
          contextMenu: true,
          mobileCardView: true,
        }}
        bulkActions={[
          ...(canWrite
            ? [
                {
                  id: "set-hsn-gst",
                  label: "Set HSN & GST",
                  onAction: (rowsSelected: StockItemRow[]) => {
                    setSelectedIds(rowsSelected.map((r) => r.id));
                    setBulkHsn("");
                    setBulkGstRate("");
                    setBulkTaxError(null);
                    setBulkTaxOpen(true);
                  },
                },
              ]
            : []),
          {
            id: "export-selected",
            label: "Export selected",
            icon: <DownloadIcon className="size-3.5" aria-hidden="true" />,
            onAction: (rowsSelected: StockItemRow[]) => exportCsv(rowsSelected),
          },
          ...(canWrite
            ? [
                {
                  id: "delete-selected",
                  label: "Delete",
                  tone: "critical" as const,
                  icon: <TrashIcon className="size-3.5" aria-hidden="true" />,
                  onAction: (rowsSelected: StockItemRow[]) => {
                    setSelectedIds(rowsSelected.map((r) => r.id));
                    setBulkDeleteError(null);
                    setBulkDeleteOpen(true);
                  },
                },
              ]
            : []),
        ]}
      />

      <ItemChooserDialog
        open={chooserOpen}
        onOpenChange={setChooserOpen}
        units={bundle.units}
        godowns={bundle.godowns}
        groups={bundle.groups}
        onItemSaved={() => {
          invalidateGridResource("items");
          router.refresh();
        }}
      />

      <QuickItemServiceDialog
        open={quickCreateOpen}
        onOpenChange={setQuickCreateOpen}
        godowns={bundle.godowns}
        units={bundle.units}
        groups={bundle.groups}
        categories={bundle.categories}
        incomeLedgers={bundle.ledgers.income}
        expenseLedgers={bundle.ledgers.expense}
        enableSaveAndAnother
        onItemCreated={() => {
          invalidateGridResource("items");
          router.refresh();
        }}
      />

      <DashboardDrawer
        open={itemOpen}
        onOpenChange={setItemOpen}
        title={editing ? "Edit item" : "New item"}
        description="Rates and quantities are kept exact, never rounded."
        fullPageHref={hrefFor(
          editing ? `/items/${editing.id}?edit=true` : "/items/new",
        )}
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
          {!editing &&
            !dismissedItemSug &&
            itemDefaultsSug &&
            (itemDefaultsSug.stockGroup ||
              itemDefaultsSug.defaultProfitCentre ||
              itemDefaultsSug.uom ||
              itemDefaultsSug.hsnSac) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 p-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <SparklesIcon
                    className="size-3.5 text-primary"
                    aria-hidden="true"
                  />
                  <span className="font-medium text-foreground">
                    Smart defaults:
                  </span>
                  {itemDefaultsSug.stockGroup && (
                    <Badge variant="secondary">
                      Group: {itemDefaultsSug.stockGroup.name}
                    </Badge>
                  )}
                  {itemDefaultsSug.defaultProfitCentre && (
                    <Badge variant="secondary">
                      PC: {itemDefaultsSug.defaultProfitCentre.name}
                    </Badge>
                  )}
                  {itemDefaultsSug.uom && (
                    <Badge variant="secondary">
                      UOM:{" "}
                      {itemDefaultsSug.uom.symbol ?? itemDefaultsSug.uom.name}
                    </Badge>
                  )}
                  {itemDefaultsSug.hsnSac && (
                    <Badge variant="info-light">
                      Group HSN: {itemDefaultsSug.hsnSac}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setForm((prev) => ({
                        ...prev,
                        stockGroupId:
                          prev.stockGroupId ||
                          itemDefaultsSug.stockGroup?.id ||
                          "",
                        defaultProfitCentreId:
                          prev.defaultProfitCentreId ||
                          itemDefaultsSug.defaultProfitCentre?.id ||
                          null,
                        unitId:
                          prev.unitId || itemDefaultsSug.uom?.unitId || "",
                        hsnSac: prev.hsnSac || itemDefaultsSug.hsnSac || "",
                      }));
                      setDismissedItemSug(true);
                    }}
                  >
                    Apply suggestions
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => setDismissedItemSug(true)}
                  >
                    Dismiss
                  </Button>
                </div>
              </div>
            )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="item-type" label="Item type">
              <Picker
                id="item-type"
                items={[
                  { value: "stock", label: "Stock item (tracked inventory)" },
                  { value: "service", label: "Service (SAC / no stock)" },
                  { value: "non-stock", label: "Non-stock (consumable)" },
                ]}
                placeholder="Stock item"
                value={form.itemType}
                onChange={(val) => {
                  const nextType =
                    val === "service" || val === "non-stock" ? val : "stock";
                  setForm({
                    ...form,
                    itemType: nextType,
                    ...(nextType !== "stock"
                      ? {
                          openingQuantity: "",
                          openingRate: "",
                          openingDate: "",
                          godownId: "",
                          reorderLevel: "",
                        }
                      : {}),
                  });
                }}
              />
            </Field>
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

          {(() => {
            const inheritedGroup = form.stockGroupId
              ? resolveStockGroupControllingInheritance(
                  bundle.groups,
                  form.stockGroupId,
                )
              : null;
            const inheritedPcName = inheritedGroup?.profitCentreId
              ? (bundle.cpc?.profitCentres.find(
                  (p) => p.id === inheritedGroup.profitCentreId,
                )?.name ??
                inheritedGroup.profitCentreName ??
                "Group Profit Centre")
              : null;
            return (
              <div className="flex flex-col gap-2">
                {!form.defaultProfitCentreId &&
                  inheritedPcName &&
                  inheritedGroup?.profitCentreSourceGroup && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="info-light">
                        Inheriting: {inheritedPcName} (from{" "}
                        {inheritedGroup.profitCentreSourceGroup})
                      </Badge>
                    </div>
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
                  helperText="Goods/resale items usually leave Default Cost Centre blank (derived per invoice from Sales Team/Dept). Profit Centre inherits from the selected Stock Group when blank."
                />
              </div>
            );
          })()}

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
              variant="primary"
              tone="critical"
              onClick={() => confirm && remove(confirm)}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        title="Export items"
        description="Choose which records and file format to export."
        scopeOptions={[
          { value: "all", label: `All items (${bundle.items.length})` },
          { value: "current", label: `Current view (${viewItems.length})` },
          ...(activeSelectedIds.length > 0
            ? [
                {
                  value: "selected" as const,
                  label: `Selected items (${activeSelectedIds.length})`,
                },
              ]
            : []),
        ]}
        onExport={async ({ scope, format }) => {
          const selectedItems = activeSelectedIds
            .map((id) => bundle.items.find((item) => item.id === id))
            .filter((item): item is StockItemRow => Boolean(item));
          const targets =
            scope === "selected"
              ? selectedItems
              : scope === "current"
                ? viewItems
                : bundle.items;

          if (format === "csv") {
            exportCsv(targets);
            return;
          }

          const res = await downloadCatalogWorkbookAction({
            mode: "advanced",
            populated: true,
          });
          if (!res.ok) {
            setError(res.error);
            return;
          }
          const bin = atob(res.data.base64);
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) {
            arr[i] = bin.charCodeAt(i);
          }
          const blob = new Blob([arr], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          });
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement("a");
          anchor.href = url;
          anchor.download = res.data.filename;
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          URL.revokeObjectURL(url);
          toastManager.add({
            type: "success",
            title: "Items exported",
            description: `Downloaded ${targets.length} item${targets.length === 1 ? "" : "s"}.`,
          });
        }}
      />

      <Dialog
        open={bulkDeleteOpen}
        onOpenChange={(open) => {
          if (!open && !isBulkDeleting) setBulkDeleteOpen(false);
        }}
      >
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {selectedItems.length === 1
                ? "Delete 1 item?"
                : `Delete ${selectedItems.length} items?`}
            </DialogTitle>
            <DialogDescription>
              Items or services already used on entries, orders, or Bills of
              Materials cannot be deleted and will be skipped safely — make them
              inactive instead so past documents keep their names.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 px-6 py-2">
            {bulkDeleteError && (
              <p role="alert" className="text-xs text-destructive">
                {bulkDeleteError}
              </p>
            )}
            {selectedItems.length > 0 && (
              <div className="flex flex-col gap-1">
                {selectedItems.slice(0, 5).map((item) => (
                  <span
                    key={item.id}
                    className="truncate text-sm text-foreground"
                  >
                    {item.name}
                  </span>
                ))}
                {selectedItems.length > 5 && (
                  <span className="text-xs text-muted-foreground">
                    and {selectedItems.length - 5} more
                  </span>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              tone="neutral"
              disabled={isBulkDeleting}
              onClick={() => setBulkDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="primary"
              tone="critical"
              loading={isBulkDeleting}
              disabled={selectedItems.length === 0}
              onClick={handleBulkDelete}
            >
              Delete{" "}
              {selectedItems.length === 1
                ? "item"
                : `${selectedItems.length} items`}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog open={bulkTaxOpen} onOpenChange={setBulkTaxOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Set HSN &amp; GST ({activeSelectedIds.length} items)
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
                    itemIds: activeSelectedIds,
                    ...(bulkHsn.trim() ? { hsnSac: bulkHsn.trim() } : {}),
                    ...(bulkGstRate ? { gstRate: bulkGstRate } : {}),
                  });
                  if (!res.ok) {
                    setBulkTaxError(res.error);
                    return;
                  }
                  setBulkTaxOpen(false);
                  setSelectedIds([]);
                  invalidateGridResource("items");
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
