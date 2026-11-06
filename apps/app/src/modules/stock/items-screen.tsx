"use client";

import Link from "next/link";
import { useState, useTransition, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import type { IsoDate } from "@indisoftpro/contracts";
import type {
  GodownRow,
  ItemInput,
  StockGroupRow,
  StockItemRow,
  UnitRow,
} from "@indisoftpro/services/stock";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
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
  MoreHorizontalIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Menu,
  MenuTrigger,
  MenuPortal,
  MenuPopup,
  MenuItem,
} from "@indisoftpro/ui/components/ui/menu";
import { cn } from "@indisoftpro/ui/lib/utils";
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
import { PackageIcon } from "@indisoftpro/ui/components/ui/icons";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import {
  DataTable,
  type DataTableColumn,
} from "@indisoftpro/ui/components/patterns/data-table";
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
import { StatusChip } from "@indisoftpro/ui/components/patterns/status-chip";
import { EmptyState } from "@indisoftpro/ui/components/patterns/states";
import { ItemChooserDialog } from "./item-chooser-dialog";
import type { GateResult } from "@/lib/tenant-gate";
import {
  deleteGodownAction,
  deleteItemAction,
  deleteStockGroupAction,
  deleteUnitAction,
  saveGodownAction,
  saveItemAction,
  saveStockGroupAction,
  saveUnitAction,
  setItemActiveAction,
  type DeleteOutcome,
  type MastersBundle,
} from "@/app/(shell)/items/actions";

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
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<StockItemRow | null>(null);
  const [form, setForm] = useState<ItemForm>(EMPTY_ITEM);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [itemOpen, setItemOpen] = useState(false);
  const [mastersOpen, setMastersOpen] = useState(false);
  const [confirm, setConfirm] = useState<StockItemRow | null>(null);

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
    const input = toInput(form);
    startTransition(async () => {
      const result = await saveItemAction(input, editing?.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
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
  const [hiddenColumnIds, setHiddenColumnIds] = useState<string[]>([]);
  const [columnOrder, setColumnOrder] = useState<string[]>([
    "name",
    "type",
    "stock",
    "selling",
    "opening",
    "hsn",
    "status",
    "actions",
  ]);
  const [density, setDensity] = useState<"comfortable" | "compact">(
    "comfortable",
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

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
    () =>
      bundle.items.filter(
        (i) =>
          i.reorderLevel &&
          i.openingQuantity &&
          Number(i.openingQuantity) <= Number(i.reorderLevel) &&
          Number(i.openingQuantity) > 0,
      ).length,
    [bundle.items],
  );

  const outOfStockCount = useMemo(
    () =>
      bundle.items.filter(
        (i) =>
          Number(i.openingQuantity) <= 0 &&
          !i.hsnSac?.startsWith("99") &&
          Boolean(i.unitId),
      ).length,
    [bundle.items],
  );

  const servicesCount = useMemo(
    () =>
      bundle.items.filter((i) => i.hsnSac?.startsWith("99") || !i.unitId)
        .length,
    [bundle.items],
  );

  const tabs: SavedViewTabItem[] = useMemo(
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

  const filteredItems = useMemo(() => {
    let result = bundle.items;
    if (activeTab === "low_stock") {
      result = result.filter(
        (i) =>
          i.reorderLevel &&
          i.openingQuantity &&
          Number(i.openingQuantity) <= Number(i.reorderLevel) &&
          Number(i.openingQuantity) > 0,
      );
    } else if (activeTab === "out_of_stock") {
      result = result.filter(
        (i) =>
          Number(i.openingQuantity) <= 0 &&
          !i.hsnSac?.startsWith("99") &&
          Boolean(i.unitId),
      );
    } else if (activeTab === "services") {
      result = result.filter((i) => i.hsnSac?.startsWith("99") || !i.unitId);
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
          const isService = item.hsnSac?.startsWith("99") || !item.unitId;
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
                      ? (item.openingQuantity ?? "0")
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
      "Opening value",
      "Status",
    ];
    const dataMatrix = targetItems.map((i) => [
      i.name,
      i.stockGroupName ?? "",
      i.unitSymbol ?? i.unitName ?? "",
      i.hsnSac ?? "",
      i.buyingPrice ?? "",
      i.sellingPrice ?? "",
      i.openingValue ?? "",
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

  const columns = useMemo<DataTableColumn<StockItemRow>[]>(
    () => [
      {
        id: "name",
        header: "Item",
        pinned: "left",
        sortType: "text",
        sortAccessor: (item) => item.name,
        cell: (item: StockItemRow) => (
          <div className="flex flex-col">
            <Link
              className="font-semibold text-foreground hover:underline text-sm"
              href={`/items/${item.id}`}
              onClick={(e) => e.stopPropagation()}
            >
              {item.name}
            </Link>
            {item.alias && (
              <span className="text-xs text-text-secondary">{item.alias}</span>
            )}
          </div>
        ),
      },
      {
        id: "type",
        header: "Type",
        width: "100px",
        sortType: "enum",
        sortAccessor: (item) =>
          item.hsnSac?.startsWith("99") || !item.unitId ? "Service" : "Goods",
        cell: (item: StockItemRow) => {
          const isService = item.hsnSac?.startsWith("99") || !item.unitId;
          return (
            <span
              className={cn(
                "inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border",
                isService
                  ? "bg-chart-2/10 text-chart-2 border-chart-2/20"
                  : "bg-surface-secondary text-text-secondary border-border",
              )}
            >
              {isService ? "Service" : "Goods"}
            </span>
          );
        },
      },
      {
        id: "stock",
        header: "In stock",
        sortType: "number",
        sortAccessor: (item) => item.openingQuantity ?? "0",
        cell: (item: StockItemRow) => {
          const isService = item.hsnSac?.startsWith("99") || !item.unitId;
          if (isService) {
            return <span className="text-text-secondary text-xs">—</span>;
          }
          const qty = Number(item.openingQuantity || 0);
          const reorder = Number(item.reorderLevel || 0);
          const isLow = reorder > 0 && qty <= reorder && qty > 0;
          const isOut = qty <= 0;

          return (
            <div className="flex items-center gap-2">
              <span className="tabular-nums text-sm font-medium text-foreground">
                {item.openingQuantity} {item.unitSymbol ?? item.unitName ?? ""}
              </span>
              {isOut ? (
                <span className="rounded-full bg-critical/15 text-critical px-2 py-0.5 text-xs font-semibold">
                  Out of stock
                </span>
              ) : isLow ? (
                <span className="rounded-full bg-warning/15 text-warning px-2 py-0.5 text-xs font-semibold">
                  Low stock
                </span>
              ) : (
                <span className="rounded-full bg-success/15 text-success px-2 py-0.5 text-xs font-semibold">
                  In stock
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "selling",
        header: "Sale price",
        align: "right",
        sortType: "money",
        sortAccessor: (item) => item.sellingPrice ?? null,
        cell: (item: StockItemRow) =>
          item.sellingPrice ? (
            <Money tabular value={item.sellingPrice} />
          ) : (
            <span className="text-text-secondary">—</span>
          ),
      },
      {
        id: "opening",
        header: "Stock value",
        align: "right",
        sortType: "money",
        sortAccessor: (item) => item.openingValue ?? "0",
        totalAccessor: (item) => {
          const val = new Decimal(item.openingValue || "0");
          return val.isNegative() ? "0" : val.toFixed(2);
        },
        cell: (item: StockItemRow) => {
          const val = new Decimal(item.openingValue || "0");
          if (val.isNegative()) {
            return (
              <Badge
                variant="destructive"
                size="sm"
                data-testid="negative-opening-stock-chip"
                className="text-xs font-semibold"
              >
                Negative ({item.openingValue})
              </Badge>
            );
          }
          return <Money tabular value={val.toFixed(2)} zeroAsDash />;
        },
      },
      {
        id: "hsn",
        header: "Tax / HSN",
        sortType: "text",
        sortAccessor: (item) => item.hsnSac ?? "",
        cell: (item: StockItemRow) => (
          <span className="text-xs text-text-secondary tabular-nums">
            {item.hsnSac ? `HSN ${item.hsnSac}` : "18% GST"}
          </span>
        ),
      },
      {
        id: "status",
        header: "Status",
        width: "90px",
        sortType: "status",
        sortAccessor: (item) => (item.isActive ? "Active" : "Inactive"),
        cell: (item: StockItemRow) => (
          <StatusChip
            status={item.isActive ? "Active" : "Inactive"}
            size="sm"
          />
        ),
      },
      {
        id: "actions",
        header: "",
        align: "right",
        width: "60px",
        sortable: false,
        pinned: "right",
        cell: (item: StockItemRow) =>
          canWrite ? (
            <div onClick={(e) => e.stopPropagation()}>
              <Menu>
                <MenuTrigger
                  render={
                    <Button
                      aria-label={`Actions for ${item.name}`}
                      size="icon-xs"
                      variant="ghost"
                      className="size-7 text-text-secondary hover:text-foreground"
                    />
                  }
                >
                  <MoreHorizontalIcon className="size-3.5" />
                </MenuTrigger>
                <MenuPortal>
                  <MenuPopup align="end" className="min-w-36">
                    <MenuItem onClick={() => openEdit(item)}>
                      Edit details
                    </MenuItem>
                    <MenuItem onClick={() => toggleActive(item)}>
                      {item.isActive ? "Deactivate" : "Activate"}
                    </MenuItem>
                    <MenuItem
                      onClick={() => setConfirm(item)}
                      className="text-critical"
                    >
                      Delete
                    </MenuItem>
                  </MenuPopup>
                </MenuPortal>
              </Menu>
            </div>
          ) : null,
      },
    ],
    [canWrite, toggleActive, openEdit],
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
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setMastersOpen(true)}
              >
                <SettingsIcon aria-hidden="true" strokeWidth={2} />
                Units, godowns and groups
              </Button>
              <Button variant="solid" onClick={openNew}>
                <PlusIcon aria-hidden="true" strokeWidth={2} />
                New item
              </Button>
            </div>
          )
        }
      />

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-3">
        <SavedViewTabs
          tabs={tabs}
          value={activeTab}
          onValueChange={setActiveTab}
          storageKey="items"
        />

        <DataToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search by name, group, HSN, or type price:>1000, qty:<5..."
          searchAriaLabel="Search items"
          filterFields={filterFields}
          activeFilters={activeFilters}
          onFiltersChange={setActiveFilters}
          sortableColumns={[
            { id: "name", label: "Item" },
            { id: "type", label: "Type" },
            { id: "stock", label: "In stock" },
            { id: "selling", label: "Sale price" },
            { id: "opening", label: "Stock value" },
            { id: "hsn", label: "Tax / HSN" },
            { id: "status", label: "Status" },
          ]}
          sorts={sorts}
          onSortsChange={setSorts}
          columnOptions={columnOrder
            .filter((id) => id !== "actions")
            .map((id) => ({
              id,
              label:
                id === "name"
                  ? "Item"
                  : id === "type"
                    ? "Type"
                    : id === "stock"
                      ? "In stock"
                      : id === "selling"
                        ? "Sale price"
                        : id === "opening"
                          ? "Stock value"
                          : id === "hsn"
                            ? "Tax / HSN"
                            : "Status",
              visible: !hiddenColumnIds.includes(id),
              pinned: id === "name",
            }))}
          onToggleColumn={(id, visible) => {
            setHiddenColumnIds((prev) =>
              visible ? prev.filter((c) => c !== id) : [...prev, id],
            );
          }}
          onMoveColumn={(id, direction) => {
            setColumnOrder((prev) => {
              const idx = prev.indexOf(id);
              if (idx < 0) return prev;
              const targetIdx = direction === "up" ? idx - 1 : idx + 1;
              if (targetIdx < 0 || targetIdx >= prev.length) return prev;
              const next = [...prev];
              const [moved] = next.splice(idx, 1);
              if (moved) next.splice(targetIdx, 0, moved);
              return next;
            });
          }}
          onResetColumns={() => {
            setHiddenColumnIds([]);
            setColumnOrder([
              "name",
              "type",
              "stock",
              "selling",
              "opening",
              "hsn",
              "status",
              "actions",
            ]);
          }}
          density={density}
          onDensityChange={setDensity}
          onExportCsv={exportCsv}
          onExportExcel={exportCsv}
        />

        <DataTable
          data={filteredItems}
          columns={columns}
          keyExtractor={(item) => item.id}
          density={density}
          sorts={sorts}
          onSortsChange={setSorts}
          hiddenColumnIds={hiddenColumnIds}
          columnOrder={columnOrder}
          selectedIds={selectedIds}
          onSelectedIdsChange={setSelectedIds}
          onRowClick={(item) => router.push(`/items/${item.id}`)}
          hasActiveFilters={
            Boolean(search.trim()) ||
            activeFilters.length > 0 ||
            activeTab !== "all"
          }
          onClearFilters={() => {
            setSearch("");
            setActiveFilters([]);
            setActiveTab("all");
          }}
          bulkActions={
            selectedIds.length > 0 ? (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    exportCsv(
                      filteredItems.filter((item) =>
                        selectedIds.includes(item.id),
                      ),
                    )
                  }
                  className="rounded-full"
                >
                  Export selected ({selectedIds.length})
                </Button>
                <span className="text-xs text-muted-foreground font-medium">
                  {selectedIds.length}{" "}
                  {selectedIds.length === 1 ? "item" : "items"} selected
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelectedIds([])}
                >
                  Clear
                </Button>
              </div>
            ) : undefined
          }
          emptyState={
            <EmptyState
              icon={PackageIcon}
              title="No items found"
              description="Add the goods and services you buy and sell, and their opening stock."
              primaryAction={
                canWrite ? (
                  <Button size="default" variant="secondary" onClick={openNew}>
                    <PlusIcon aria-hidden="true" />
                    New item
                  </Button>
                ) : undefined
              }
            />
          }
        />
      </div>

      <ItemChooserDialog
        open={chooserOpen}
        onOpenChange={setChooserOpen}
        units={bundle.units}
        godowns={bundle.godowns}
        groups={bundle.groups}
        onItemSaved={() => router.refresh()}
      />

      <Dialog open={itemOpen} onOpenChange={setItemOpen}>
        <DialogPopup className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit item" : "New item"}</DialogTitle>
            <DialogDescription>
              Rates and quantities are kept exact, never rounded.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 overflow-y-auto p-6 pt-2">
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
                  onChange={(stockGroupId) =>
                    setForm({ ...form, stockGroupId })
                  }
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
                <Input
                  id="item-hsn-sac"
                  value={form.hsnSac}
                  onChange={(e) => setForm({ ...form, hsnSac: e.target.value })}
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
                  Opening value is worked out as quantity × rate and added to
                  your stock accounts.
                </p>
              </fieldset>
            )}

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
          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setItemOpen(false)}
            >
              Cancel
            </Button>
            <Button disabled={isPending} size="sm" onClick={save}>
              {editing ? "Save item" : "Add item"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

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
              variant="outline"
              onClick={() => setConfirm(null)}
            >
              Keep
            </Button>
            <Button
              disabled={isPending || !confirm}
              size="sm"
              variant="destructive"
              onClick={() => confirm && remove(confirm)}
            >
              Delete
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
  const [godownName, setGodownName] = useState("");
  const [groupName, setGroupName] = useState("");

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
              <MasterRow key={unit.id} label={unit.symbol ?? unit.name}>
                <Button
                  aria-label={`Delete unit ${unit.name}`}
                  disabled={isPending}
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => remove(() => deleteUnitAction(unit.id))}
                >
                  <TrashIcon aria-hidden="true" />
                </Button>
              </MasterRow>
            ))}
            <AddRow
              placeholder="New unit, e.g. Kg"
              value={unitName}
              onValueChange={setUnitName}
              onAdd={() =>
                add(
                  () =>
                    saveUnitAction({ isSimple: true, name: unitName.trim() }),
                  () => setUnitName(""),
                )
              }
            />
          </MasterSection>

          <MasterSection title="Godowns">
            {bundle.godowns.map((godown: GodownRow) => (
              <MasterRow key={godown.id} label={godown.name}>
                <Button
                  aria-label={`Delete godown ${godown.name}`}
                  disabled={isPending}
                  size="icon-xs"
                  variant="ghost"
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
                  aria-label={`Delete group ${group.name}`}
                  disabled={isPending}
                  size="icon-xs"
                  variant="ghost"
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
        </div>
        <DialogFooter>
          <Button
            size="sm"
            variant="outline"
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
        variant="outline"
        onClick={onAdd}
      >
        <PlusIcon aria-hidden="true" />
        Add
      </Button>
    </div>
  );
}
