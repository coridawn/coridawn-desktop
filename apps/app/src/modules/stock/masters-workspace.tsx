"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useTable,
  type ColumnDef,
  type SortingState,
  type Updater,
} from "@tanstack/react-table";
import { formatDate } from "@coridawn/i18n";
import { resolveInheritedGroupDefaults } from "@coridawn/contracts";
import type {
  BatchExpiryRow,
  GodownRow,
  StockCategoryRow,
  StockGroupRow,
  UnitRow,
} from "@coridawn/services/stock";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@coridawn/ui/components/ui/alert-dialog";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  EditIcon,
  ListTreeIcon,
  PlusIcon,
  TableIcon,
  TrashIcon,
  WarehouseIcon,
} from "@coridawn/ui/components/ui/icons";
import { Money } from "@coridawn/ui/components/ui/money";
import { Quantity } from "@coridawn/ui/components/ui/quantity";
import {
  DataToolbar,
  type ToolbarSortableColumn,
} from "@coridawn/ui/components/patterns/data-toolbar";
import { SavedViewTabs } from "@coridawn/ui/components/patterns/saved-view-tabs";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import {
  DataTable,
  type DataTableColumn,
} from "@coridawn/ui/components/ui/data-table";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridPagination } from "@coridawn/ui/components/reui/data-grid/data-grid-pagination";
import { DataGridTable } from "@coridawn/ui/components/reui/data-grid/data-grid-table";
import { SceneHeader } from "@/components/shell/scene-header";
import {
  deleteGodownAction,
  deleteStockCategoryAction,
  deleteStockGroupAction,
  deleteUnitAction,
  saveGodownAction,
  saveStockCategoryAction,
  saveStockGroupAction,
  saveUnitAction,
} from "@/app/(shell)/items/actions";
import { GodownForm } from "@/components/masters/godown-form";
import { UniversalImportDialog } from "@/components/import/universal-import-dialog";
import {
  GodownHierarchyTree,
  StockCategoryHierarchyTree,
  StockGroupHierarchyTree,
  type GodownDirectStockMap,
} from "@/components/masters/hierarchy-tree-view";
import { StockCategoryForm } from "@/components/masters/stock-category-form";
import { StockGroupForm } from "@/components/masters/stock-group-form";
import { StockUnitForm } from "@/components/masters/stock-unit-form";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";
import { useCompanyHref } from "@/lib/company-urls";
import { type InventoryMasterTab } from "./inventory-nav-tabs";
import {
  filterRowsByQuery,
  type FilterFieldDef,
  type SortSpec,
} from "@coridawn/ui/lib/table-query";
import {
  fromSortingState,
  resolveTableUpdater,
  toSortingState,
} from "@/lib/data-grid-state";

export type { InventoryMasterTab };

export interface MastersWorkspaceProps {
  activeTab: Exclude<InventoryMasterTab, "items">;
  canWrite: boolean;
  companyStateCode?: string | null;
  units?: UnitRow[];
  groups?: StockGroupRow[];
  categories?: StockCategoryRow[];
  godowns?: GodownRow[];
  directStockByGodown?: GodownDirectStockMap;
  batches?: BatchExpiryRow[];
  asOf?: string;
}

const MASTER_FILTER_FIELDS: Record<
  Exclude<InventoryMasterTab, "items">,
  FilterFieldDef[]
> = {
  units: [
    { id: "name", label: "Unit name", type: "text" },
    { id: "symbol", label: "Symbol", type: "text" },
    { id: "uqc", label: "GST UQC", type: "text" },
    {
      id: "type",
      label: "Type",
      type: "enum",
      options: [
        { value: "simple", label: "Simple" },
        { value: "compound", label: "Compound" },
      ],
    },
    { id: "dp", label: "Decimals", type: "number" },
    { id: "usage", label: "Used by", type: "number" },
  ],
  groups: [
    { id: "name", label: "Stock group", type: "text" },
    { id: "parent", label: "Hierarchy path", type: "text" },
    { id: "alias", label: "Alias", type: "text" },
    {
      id: "qtyRule",
      label: "Quantity rule",
      type: "enum",
      options: [
        { value: "yes", label: "Added" },
        { value: "no", label: "Separate" },
      ],
    },
    { id: "gstDefault", label: "Default GST / HSN", type: "text" },
    { id: "items", label: "Items", type: "number" },
  ],
  categories: [
    { id: "name", label: "Category", type: "text" },
    { id: "parentName", label: "Hierarchy path", type: "text" },
    { id: "alias", label: "Alias", type: "text" },
    { id: "items", label: "Items", type: "number" },
  ],
  godowns: [
    { id: "name", label: "Godown", type: "text" },
    { id: "parent", label: "Location path", type: "text" },
    { id: "type", label: "Classification", type: "text" },
    { id: "stateCode", label: "State / City", type: "text" },
    { id: "usage", label: "Movements", type: "number" },
  ],
  batches: [
    { id: "item", label: "Item", type: "text" },
    { id: "batch", label: "Batch / Lot", type: "text" },
    { id: "branch", label: "Branch", type: "text" },
    { id: "godown", label: "Godown", type: "text" },
    { id: "mfg", label: "Manufacturing date", type: "date" },
    { id: "expiry", label: "Expiry date", type: "date" },
    {
      id: "status",
      label: "Status",
      type: "status",
      options: [
        { value: "expired", label: "Expired" },
        { value: "expiring_soon", label: "Expiring soon" },
        { value: "active", label: "Active" },
        { value: "no_expiry", label: "No expiry" },
      ],
    },
    { id: "quantity", label: "Quantity", type: "number" },
    { id: "value", label: "Value", type: "money" },
  ],
};

const MASTER_SORTABLE_COLUMNS: Record<
  Exclude<InventoryMasterTab, "items">,
  ToolbarSortableColumn[]
> = {
  units: [
    { id: "name", label: "Unit name" },
    { id: "symbol", label: "Symbol" },
    { id: "uqc", label: "GST UQC" },
    { id: "type", label: "Type" },
    { id: "dp", label: "Decimals" },
    { id: "usage", label: "Used by" },
  ],
  groups: [
    { id: "name", label: "Stock group" },
    { id: "parent", label: "Hierarchy path" },
    { id: "alias", label: "Alias" },
    { id: "qtyRule", label: "Quantity rule" },
    { id: "gstDefault", label: "Default GST / HSN" },
    { id: "items", label: "Items" },
  ],
  categories: [
    { id: "name", label: "Category" },
    { id: "parentName", label: "Hierarchy path" },
    { id: "alias", label: "Alias" },
    { id: "items", label: "Items" },
  ],
  godowns: [
    { id: "name", label: "Godown" },
    { id: "parent", label: "Location path" },
    { id: "type", label: "Classification" },
    { id: "stateCode", label: "State / City" },
    { id: "usage", label: "Movements" },
  ],
  batches: [
    { id: "item", label: "Item" },
    { id: "batch", label: "Batch / Lot" },
    { id: "branch", label: "Branch" },
    { id: "godown", label: "Godown" },
    { id: "mfg", label: "Manufacturing date" },
    { id: "expiry", label: "Expiry date" },
    { id: "status", label: "Status" },
    { id: "quantity", label: "Quantity" },
    { id: "value", label: "Value" },
  ],
};

function getUnitFieldValue(row: UnitRow, fieldId: string): unknown {
  switch (fieldId) {
    case "name":
      return row.name;
    case "symbol":
      return row.symbol ?? "";
    case "uqc":
      return row.uqc ?? "";
    case "type":
      return row.isSimple ? "simple" : "compound";
    case "dp":
      return row.decimalPlaces;
    case "usage":
      return row.usageCount;
    default:
      return "";
  }
}

function getGroupFieldValue(row: StockGroupRow, fieldId: string): unknown {
  switch (fieldId) {
    case "name":
      return row.name;
    case "parent":
      return row.fullPath ?? row.parentName ?? "Primary";
    case "alias":
      return row.alias ?? "";
    case "qtyRule":
      return row.shouldQuantitiesBeAdded ? "yes" : "no";
    case "gstDefault":
      return `${row.defaultGstRate ?? ""} ${row.defaultHsnSac ?? ""}`.trim();
    case "items":
      return row.itemCount;
    default:
      return "";
  }
}

function getCategoryFieldValue(
  row: StockCategoryRow,
  fieldId: string,
): unknown {
  switch (fieldId) {
    case "name":
      return row.name;
    case "parentName":
      return row.fullPath ?? row.parentName ?? "Primary";
    case "alias":
      return row.alias ?? "";
    case "items":
      return row.itemCount;
    default:
      return "";
  }
}

function getGodownFieldValue(row: GodownRow, fieldId: string): unknown {
  switch (fieldId) {
    case "name":
      return row.name;
    case "parent":
      return row.fullPath ?? row.parentName ?? "Primary";
    case "type":
      return row.godownType;
    case "stateCode":
      return `${row.stateCode ?? ""} ${row.city ?? ""}`.trim();
    case "usage":
      return row.usageCount;
    default:
      return "";
  }
}

function getBatchFieldValue(row: BatchExpiryRow, fieldId: string): unknown {
  switch (fieldId) {
    case "item":
      return row.stockItemName;
    case "batch":
      return row.batchName ?? "";
    case "branch":
      return row.branchLabel ?? "";
    case "godown":
      return row.godownName ?? "";
    case "mfg":
      return row.manufacturingDate ?? "";
    case "expiry":
      return row.expiryDate ?? "";
    case "status":
      return row.status;
    case "quantity":
      return row.quantity;
    case "value":
      return row.value;
    default:
      return "";
  }
}

export function MastersWorkspace({
  activeTab,
  canWrite,
  companyStateCode,
  units = [],
  groups = [],
  categories = [],
  godowns = [],
  directStockByGodown = {},
  batches = [],
  asOf,
}: MastersWorkspaceProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"tree" | "table">("tree");
  const [sorts, setSorts] = useState<SortSpec[]>([]);
  const [unitFilter, setUnitFilter] = useState<string>("all");
  const [batchFilter, setBatchFilter] = useState<string>("all");
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 50 });
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<UnitRow | null>(null);
  const [editingGroup, setEditingGroup] = useState<StockGroupRow | null>(null);
  const [editingCategory, setEditingCategory] =
    useState<StockCategoryRow | null>(null);
  const [editingGodown, setEditingGodown] = useState<GodownRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const openCreate = () => {
    setError(null);
    setEditingUnit(null);
    setEditingGroup(null);
    setEditingCategory(null);
    setEditingGodown(null);
    setFormOpen(true);
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    setError(null);
    startTransition(async () => {
      const actionMap = {
        units: () => deleteUnitAction(deleteTarget.id),
        groups: () => deleteStockGroupAction(deleteTarget.id),
        categories: () => deleteStockCategoryAction(deleteTarget.id),
        godowns: () => deleteGodownAction(deleteTarget.id),
      };
      const fn = activeTab === "batches" ? null : actionMap[activeTab];
      if (!fn) return;
      const res = await fn();
      if (!res.ok) {
        setError(res.error);
        setDeleteTarget(null);
        return;
      }
      if (res.data.blocked) {
        setError(res.data.reason ?? "This master is currently in use.");
        setDeleteTarget(null);
        return;
      }
      setDeleteTarget(null);
      router.refresh();
    });
  };

  const query = search.trim().toLowerCase();

  const filteredUnits = useMemo(() => {
    const tabRows = units.filter((u) => {
      if (unitFilter === "simple" && !u.isSimple) return false;
      if (unitFilter === "compound" && u.isSimple) return false;
      return true;
    });
    return filterRowsByQuery(
      tabRows,
      search,
      MASTER_FILTER_FIELDS.units,
      [],
      getUnitFieldValue,
    );
  }, [units, search, unitFilter]);

  const filteredGroups = useMemo(
    () =>
      filterRowsByQuery(
        groups,
        search,
        MASTER_FILTER_FIELDS.groups,
        [],
        getGroupFieldValue,
      ),
    [groups, search],
  );

  const filteredCategories = useMemo(
    () =>
      filterRowsByQuery(
        categories,
        search,
        MASTER_FILTER_FIELDS.categories,
        [],
        getCategoryFieldValue,
      ),
    [categories, search],
  );

  const filteredGodowns = useMemo(
    () =>
      filterRowsByQuery(
        godowns,
        search,
        MASTER_FILTER_FIELDS.godowns,
        [],
        getGodownFieldValue,
      ),
    [godowns, search],
  );

  const filteredBatches = useMemo(() => {
    const tabRows = batches.filter((b) => {
      if (batchFilter === "expired" && b.status !== "expired") return false;
      if (batchFilter === "expiring" && b.status !== "expiring_soon")
        return false;
      return true;
    });
    return filterRowsByQuery(
      tabRows,
      search,
      MASTER_FILTER_FIELDS.batches,
      [],
      getBatchFieldValue,
    );
  }, [batches, batchFilter, search]);

  const unitDtColumns = useMemo<DataTableColumn<UnitRow>[]>(
    () => [
      {
        id: "name",
        header: "Unit name",
        dataType: "text",
        sortable: true,
        sortValue: (u) => u.name,
        cell: (u) => (
          <span className="block min-w-0 truncate font-medium text-foreground" title={u.name}>
            {u.name}
          </span>
        ),
      },
      {
        id: "symbol",
        header: "Symbol",
        dataType: "text",
        sortable: true,
        sortValue: (u) => u.symbol ?? "",
        cell: (u) => <span className="block truncate">{u.symbol ?? "—"}</span>,
      },
      {
        id: "uqc",
        header: "GST UQC",
        dataType: "tax",
        sortable: true,
        sortValue: (u) => u.uqc ?? "",
        cell: (u) => (
          <Badge variant="outline" className="shrink-0 whitespace-nowrap">
            {u.uqc ?? "OTH"}
          </Badge>
        ),
      },
      {
        id: "type",
        header: "Type",
        dataType: "enum",
        sortable: true,
        sortValue: (u) => (u.isSimple ? "Simple" : "Compound"),
        cell: (u) =>
          u.isSimple ? (
            <span className="text-muted-foreground">Simple</span>
          ) : (
            <span className="block truncate text-foreground">
              1 {u.baseUnit} = {u.conversion} {u.additionalUnit}
            </span>
          ),
      },
      {
        id: "dp",
        header: "Decimals",
        dataType: "number",
        align: "right",
        sortable: true,
        sortValue: (u) => u.decimalPlaces,
        cell: (u) => <span>{u.decimalPlaces}</span>,
      },
      {
        id: "usage",
        header: "Used by",
        dataType: "number",
        align: "right",
        sortable: true,
        sortValue: (u) => u.usageCount,
        cell: (u) => <span>{u.usageCount}</span>,
      },
      {
        id: "actions",
        header: "",
        align: "right",
        width: 96,
        cell: (u) =>
          canWrite ? (
            <div className="flex items-center justify-end gap-1">
              <Button
                type="button"
                size="icon"
                shape="control"
                variant="tertiary"
                aria-label={`Edit unit ${u.name}`}
                onClick={() => {
                  setError(null);
                  setEditingUnit(u);
                  setFormOpen(true);
                }}
              >
                <EditIcon aria-hidden="true" className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                shape="control"
                variant="tertiary"
                aria-label={`Delete unit ${u.name}`}
                disabled={pending}
                onClick={() => setDeleteTarget({ id: u.id, name: u.name })}
              >
                <TrashIcon aria-hidden="true" className="size-4" />
              </Button>
            </div>
          ) : null,
      },
    ],
    [canWrite, pending],
  );

  const groupDtColumns = useMemo<DataTableColumn<StockGroupRow>[]>(
    () => [
      {
        id: "name",
        header: "Stock group",
        dataType: "stock",
        sortable: true,
        sortValue: (g) => g.name,
        cell: (g) => (
          <div className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 truncate font-medium text-foreground" title={g.name}>
              {g.name}
            </span>
            {g.isPrimary && (
              <Badge variant="secondary" className="shrink-0 whitespace-nowrap">
                Primary
              </Badge>
            )}
          </div>
        ),
      },
      {
        id: "parent",
        header: "Hierarchy path",
        dataType: "reference",
        sortable: true,
        sortValue: (g) => g.fullPath ?? g.parentName ?? "",
        cell: (g) => (
          <span
            className="block truncate text-muted-foreground"
            title={g.fullPath ?? g.parentName ?? "Primary"}
          >
            {g.fullPath || g.parentName || "Primary"}
          </span>
        ),
      },
      {
        id: "alias",
        header: "Alias",
        dataType: "text",
        sortable: true,
        sortValue: (g) => g.alias ?? "",
        cell: (g) => <span className="block truncate">{g.alias ?? "—"}</span>,
      },
      {
        id: "qtyRule",
        header: "Qty added",
        dataType: "status",
        sortable: true,
        sortValue: (g) => (g.shouldQuantitiesBeAdded ? "Yes" : "No"),
        cell: (g) =>
          g.shouldQuantitiesBeAdded ? (
            <Badge variant="success-light" className="shrink-0 whitespace-nowrap">
              Summed
            </Badge>
          ) : (
            <Badge variant="warning-light" className="shrink-0 whitespace-nowrap">
              Separate
            </Badge>
          ),
      },
      {
        id: "gstDefault",
        header: "Default GST / HSN",
        dataType: "tax",
        sortable: true,
        sortValue: (g) => resolveInheritedGroupDefaults(groups, g.id).gstRate ?? "",
        cell: (g) => {
          const resolved = resolveInheritedGroupDefaults(groups, g.id);
          if (!resolved.gstRate && !resolved.hsnSac) {
            return <span className="text-muted-foreground">—</span>;
          }
          return (
            <div className="flex items-center gap-1.5">
              {resolved.gstRate && (
                <Badge variant="info-light" className="shrink-0 whitespace-nowrap tabular-nums">
                  {resolved.gstRate}%
                </Badge>
              )}
              {resolved.hsnSac && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {resolved.hsnSac}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "items",
        header: "Items",
        dataType: "number",
        align: "right",
        sortable: true,
        sortValue: (g) => g.itemCount,
        cell: (g) => <span>{g.itemCount}</span>,
      },
      {
        id: "actions",
        header: "",
        align: "right",
        width: 96,
        cell: (g) =>
          canWrite ? (
            <div className="flex items-center justify-end gap-1">
              <Button
                type="button"
                size="icon"
                shape="control"
                variant="tertiary"
                aria-label={`Edit stock group ${g.name}`}
                onClick={() => {
                  setError(null);
                  setEditingGroup(g);
                  setFormOpen(true);
                }}
              >
                <EditIcon aria-hidden="true" className="size-4" />
              </Button>
              {!g.isPrimary && (
                <Button
                  type="button"
                  size="icon"
                  shape="control"
                  variant="tertiary"
                  aria-label={`Delete stock group ${g.name}`}
                  disabled={pending}
                  onClick={() => setDeleteTarget({ id: g.id, name: g.name })}
                >
                  <TrashIcon aria-hidden="true" className="size-4" />
                </Button>
              )}
            </div>
          ) : null,
      },
    ],
    [canWrite, groups, pending],
  );

  const categoryDtColumns = useMemo<DataTableColumn<StockCategoryRow>[]>(
    () => [
      {
        id: "name",
        header: "Category",
        dataType: "enum",
        sortable: true,
        sortValue: (c) => c.name,
        cell: (c) => (
          <span className="block min-w-0 truncate font-medium text-foreground" title={c.name}>
            {c.name}
          </span>
        ),
      },
      {
        id: "parentName",
        header: "Hierarchy path",
        dataType: "reference",
        sortable: true,
        sortValue: (c) => c.fullPath ?? c.parentName ?? "",
        cell: (c) => (
          <span
            className="block truncate text-muted-foreground"
            title={c.fullPath ?? c.parentName ?? "Primary"}
          >
            {c.fullPath || c.parentName || "Primary"}
          </span>
        ),
      },
      {
        id: "alias",
        header: "Alias",
        dataType: "text",
        sortable: true,
        sortValue: (c) => c.alias ?? "",
        cell: (c) => <span className="block truncate">{c.alias ?? "—"}</span>,
      },
      {
        id: "items",
        header: "Items",
        dataType: "number",
        align: "right",
        sortable: true,
        sortValue: (c) => c.itemCount,
        cell: (c) => <span>{c.itemCount}</span>,
      },
      {
        id: "actions",
        header: "",
        align: "right",
        width: 96,
        cell: (c) =>
          canWrite ? (
            <div className="flex items-center justify-end gap-1">
              <Button
                type="button"
                size="icon"
                shape="control"
                variant="tertiary"
                aria-label={`Edit category ${c.name}`}
                onClick={() => {
                  setError(null);
                  setEditingCategory(c);
                  setFormOpen(true);
                }}
              >
                <EditIcon aria-hidden="true" className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                shape="control"
                variant="tertiary"
                aria-label={`Delete category ${c.name}`}
                disabled={pending}
                onClick={() => setDeleteTarget({ id: c.id, name: c.name })}
              >
                <TrashIcon aria-hidden="true" className="size-4" />
              </Button>
            </div>
          ) : null,
      },
    ],
    [canWrite, pending],
  );

  const godownDtColumns = useMemo<DataTableColumn<GodownRow>[]>(
    () => [
      {
        id: "name",
        header: "Godown / Warehouse",
        dataType: "stock",
        sortable: true,
        sortValue: (g) => g.name,
        cell: (g) => (
          <div className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 truncate font-medium text-foreground" title={g.name}>
              {g.name}
            </span>
            {g.isDefault && (
              <Badge variant="success-light" className="shrink-0 whitespace-nowrap">
                Default
              </Badge>
            )}
            {!g.allowDirectStock && (
              <Badge variant="info-light" className="shrink-0 whitespace-nowrap">
                Container
              </Badge>
            )}
          </div>
        ),
      },
      {
        id: "parent",
        header: "Location path",
        dataType: "reference",
        sortable: true,
        sortValue: (g) => g.fullPath ?? g.parentName ?? "",
        cell: (g) => (
          <span
            className="block truncate text-muted-foreground"
            title={g.fullPath ?? g.parentName ?? "Primary"}
          >
            {g.fullPath || g.parentName || "Primary"}
          </span>
        ),
      },
      {
        id: "type",
        header: "Classification & Rules",
        dataType: "enum",
        sortable: true,
        sortValue: (g) => g.godownType,
        cell: (g) => (
          <div className="flex flex-wrap items-center gap-1">
            <Badge variant="outline" className="shrink-0 whitespace-nowrap">
              {g.godownType.replaceAll("_", " ")}
            </Badge>
            {!g.includeInStockReports && (
              <Badge variant="warning-light" className="shrink-0 whitespace-nowrap">
                Excluded
              </Badge>
            )}
            {!g.includeInAvailableStock && (
              <Badge variant="warning-light" className="shrink-0 whitespace-nowrap">
                Not sellable
              </Badge>
            )}
          </div>
        ),
      },
      {
        id: "stateCode",
        header: "State / City",
        dataType: "text",
        sortable: true,
        sortValue: (g) => g.stateCode ?? "",
        cell: (g) => (
          <div className="flex items-center gap-1.5">
            {g.stateCode ? (
              <Badge variant="outline" className="shrink-0 whitespace-nowrap">
                {g.stateCode}
              </Badge>
            ) : null}
            <span className="truncate text-muted-foreground">
              {g.city ?? (g.stateCode ? "" : "—")}
            </span>
          </div>
        ),
      },
      {
        id: "usage",
        header: "Movements",
        dataType: "number",
        align: "right",
        sortable: true,
        sortValue: (g) => g.usageCount,
        cell: (g) => <span>{g.usageCount}</span>,
      },
      {
        id: "actions",
        header: "",
        align: "right",
        width: 96,
        cell: (g) =>
          canWrite ? (
            <div className="flex items-center justify-end gap-1">
              <Button
                type="button"
                size="icon"
                shape="control"
                variant="tertiary"
                aria-label={`Edit godown ${g.name}`}
                onClick={() => {
                  setError(null);
                  setEditingGodown(g);
                  setFormOpen(true);
                }}
              >
                <EditIcon aria-hidden="true" className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                shape="control"
                variant="tertiary"
                aria-label={`Delete godown ${g.name}`}
                disabled={pending}
                onClick={() => setDeleteTarget({ id: g.id, name: g.name })}
              >
                <TrashIcon aria-hidden="true" className="size-4" />
              </Button>
            </div>
          ) : null,
      },
    ],
    [canWrite, pending],
  );

  const unitColumns = useMemo<ColumnDef<DataGridFeatures, UnitRow, unknown>[]>(
    () => [
      {
        id: "name",
        accessorFn: (u) => u.name,
        header: "Unit name",
        size: 200,
        minSize: 150,
        cell: ({ row }) => (
          <span
            className="block min-w-0 truncate font-medium text-foreground"
            title={row.original.name}
          >
            {row.original.name}
          </span>
        ),
      },
      {
        id: "symbol",
        accessorFn: (u) => u.symbol ?? "",
        header: "Symbol",
        size: 110,
        minSize: 80,
        cell: ({ row }) => (
          <span className="block truncate">{row.original.symbol ?? "—"}</span>
        ),
      },
      {
        id: "uqc",
        accessorFn: (u) => u.uqc ?? "",
        header: "GST UQC",
        size: 120,
        minSize: 96,
        cell: ({ row }) => (
          <Badge variant="outline" className="shrink-0 whitespace-nowrap">
            {row.original.uqc ?? "OTH"}
          </Badge>
        ),
      },
      {
        id: "type",
        accessorFn: (u) => (u.isSimple ? "Simple" : "Compound"),
        header: "Type",
        size: 200,
        minSize: 130,
        cell: ({ row }) =>
          row.original.isSimple ? (
            <span className="text-muted-foreground">Simple</span>
          ) : (
            <span className="block truncate text-foreground">
              1 {row.original.baseUnit} = {row.original.conversion}{" "}
              {row.original.additionalUnit}
            </span>
          ),
      },
      {
        id: "dp",
        accessorFn: (u) => u.decimalPlaces,
        header: "Decimals",
        size: 96,
        minSize: 80,
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        cell: ({ row }) => <span>{row.original.decimalPlaces}</span>,
      },
      {
        id: "usage",
        accessorFn: (u) => u.usageCount,
        header: "Used by",
        size: 96,
        minSize: 80,
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        cell: ({ row }) => <span>{row.original.usageCount}</span>,
      },
      {
        id: "actions",
        header: "",
        size: 96,
        minSize: 92,
        enableResizing: false,
        meta: { headerClassName: "text-right", cellClassName: "text-right" },
        cell: ({ row }) =>
          canWrite ? (
            <div className="flex items-center justify-end gap-1">
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label={`Edit unit ${row.original.name}`}
                onClick={() => {
                  setError(null);
                  setEditingUnit(row.original);
                  setFormOpen(true);
                }}
              >
                <EditIcon aria-hidden="true" className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label={`Delete unit ${row.original.name}`}
                disabled={pending}
                onClick={() =>
                  setDeleteTarget({
                    id: row.original.id,
                    name: row.original.name,
                  })
                }
              >
                <TrashIcon aria-hidden="true" className="size-4" />
              </Button>
            </div>
          ) : null,
      },
    ],
    [canWrite, pending],
  );

  const groupColumns = useMemo<
    ColumnDef<DataGridFeatures, StockGroupRow, unknown>[]
  >(
    () => [
      {
        id: "name",
        accessorFn: (g) => g.name,
        header: "Stock group",
        size: 240,
        minSize: 180,
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="min-w-0 truncate font-medium text-foreground"
              title={row.original.name}
            >
              {row.original.name}
            </span>
            {row.original.isPrimary && (
              <Badge variant="secondary" className="shrink-0 whitespace-nowrap">
                Primary
              </Badge>
            )}
          </div>
        ),
      },
      {
        id: "parent",
        accessorFn: (g) => g.fullPath ?? g.parentName ?? "",
        header: "Hierarchy path",
        size: 220,
        minSize: 150,
        cell: ({ row }) => (
          <span
            className="block truncate text-muted-foreground"
            title={
              row.original.fullPath ?? row.original.parentName ?? "Primary"
            }
          >
            {row.original.fullPath || row.original.parentName || "Primary"}
          </span>
        ),
      },
      {
        id: "alias",
        accessorFn: (g) => g.alias ?? "",
        header: "Alias",
        size: 120,
        minSize: 90,
        cell: ({ row }) => (
          <span className="block truncate">{row.original.alias ?? "—"}</span>
        ),
      },
      {
        id: "qtyRule",
        accessorFn: (g) => (g.shouldQuantitiesBeAdded ? "Yes" : "No"),
        header: "Qty added",
        size: 110,
        minSize: 95,
        cell: ({ row }) =>
          row.original.shouldQuantitiesBeAdded ? (
            <Badge
              variant="success-light"
              className="shrink-0 whitespace-nowrap"
            >
              Summed
            </Badge>
          ) : (
            <Badge
              variant="warning-light"
              className="shrink-0 whitespace-nowrap"
            >
              Separate
            </Badge>
          ),
      },
      {
        id: "gstDefault",
        accessorFn: (g) =>
          resolveInheritedGroupDefaults(groups, g.id).gstRate ?? "",
        header: "Default GST / HSN",
        size: 165,
        minSize: 130,
        cell: ({ row }) => {
          const resolved = resolveInheritedGroupDefaults(
            groups,
            row.original.id,
          );
          if (!resolved.gstRate && !resolved.hsnSac) {
            return <span className="text-muted-foreground">—</span>;
          }
          return (
            <div className="flex items-center gap-1.5">
              {resolved.gstRate && (
                <Badge
                  variant="info-light"
                  className="shrink-0 whitespace-nowrap tabular-nums"
                >
                  {resolved.gstRate}%
                </Badge>
              )}
              {resolved.hsnSac && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {resolved.hsnSac}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "items",
        accessorFn: (g) => g.itemCount,
        header: "Items",
        size: 96,
        minSize: 80,
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        cell: ({ row }) => <span>{row.original.itemCount}</span>,
      },
      {
        id: "actions",
        header: "",
        size: 96,
        minSize: 92,
        enableResizing: false,
        meta: { headerClassName: "text-right", cellClassName: "text-right" },
        cell: ({ row }) =>
          canWrite ? (
            <div className="flex items-center justify-end gap-1">
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label={`Edit stock group ${row.original.name}`}
                onClick={() => {
                  setError(null);
                  setEditingGroup(row.original);
                  setFormOpen(true);
                }}
              >
                <EditIcon aria-hidden="true" className="size-4" />
              </Button>
              {!row.original.isPrimary && (
                <Button
                  type="button"
                  size="icon"
                  variant="tertiary"
                  aria-label={`Delete stock group ${row.original.name}`}
                  disabled={pending}
                  onClick={() =>
                    setDeleteTarget({
                      id: row.original.id,
                      name: row.original.name,
                    })
                  }
                >
                  <TrashIcon aria-hidden="true" className="size-4" />
                </Button>
              )}
            </div>
          ) : null,
      },
    ],
    [canWrite, groups, pending],
  );

  const categoryColumns = useMemo<
    ColumnDef<DataGridFeatures, StockCategoryRow, unknown>[]
  >(
    () => [
      {
        id: "name",
        accessorFn: (c) => c.name,
        header: "Category",
        size: 220,
        minSize: 160,
        cell: ({ row }) => (
          <span
            className="block min-w-0 truncate font-medium text-foreground"
            title={row.original.name}
          >
            {row.original.name}
          </span>
        ),
      },
      {
        id: "parentName",
        accessorFn: (c) => c.fullPath ?? c.parentName ?? "",
        header: "Hierarchy path",
        size: 220,
        minSize: 150,
        cell: ({ row }) => (
          <span
            className="block truncate text-muted-foreground"
            title={
              row.original.fullPath ?? row.original.parentName ?? "Primary"
            }
          >
            {row.original.fullPath || row.original.parentName || "Primary"}
          </span>
        ),
      },
      {
        id: "alias",
        accessorFn: (c) => c.alias ?? "",
        header: "Alias",
        size: 140,
        minSize: 100,
        cell: ({ row }) => (
          <span className="block truncate">{row.original.alias ?? "—"}</span>
        ),
      },
      {
        id: "items",
        accessorFn: (c) => c.itemCount,
        header: "Items",
        size: 96,
        minSize: 80,
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        cell: ({ row }) => <span>{row.original.itemCount}</span>,
      },
      {
        id: "actions",
        header: "",
        size: 96,
        minSize: 92,
        enableResizing: false,
        meta: { headerClassName: "text-right", cellClassName: "text-right" },
        cell: ({ row }) =>
          canWrite ? (
            <div className="flex items-center justify-end gap-1">
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label={`Edit category ${row.original.name}`}
                onClick={() => {
                  setError(null);
                  setEditingCategory(row.original);
                  setFormOpen(true);
                }}
              >
                <EditIcon aria-hidden="true" className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label={`Delete category ${row.original.name}`}
                disabled={pending}
                onClick={() =>
                  setDeleteTarget({
                    id: row.original.id,
                    name: row.original.name,
                  })
                }
              >
                <TrashIcon aria-hidden="true" className="size-4" />
              </Button>
            </div>
          ) : null,
      },
    ],
    [canWrite, pending],
  );

  const godownColumns = useMemo<
    ColumnDef<DataGridFeatures, GodownRow, unknown>[]
  >(
    () => [
      {
        id: "name",
        accessorFn: (g) => g.name,
        header: "Godown / Warehouse",
        size: 240,
        minSize: 170,
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="min-w-0 truncate font-medium text-foreground"
              title={row.original.name}
            >
              {row.original.name}
            </span>
            {row.original.isDefault && (
              <Badge
                variant="success-light"
                className="shrink-0 whitespace-nowrap"
              >
                Default
              </Badge>
            )}
            {!row.original.allowDirectStock && (
              <Badge
                variant="info-light"
                className="shrink-0 whitespace-nowrap"
              >
                Container
              </Badge>
            )}
          </div>
        ),
      },
      {
        id: "parent",
        accessorFn: (g) => g.fullPath ?? g.parentName ?? "",
        header: "Location path",
        size: 190,
        minSize: 130,
        cell: ({ row }) => (
          <span
            className="block truncate text-muted-foreground"
            title={
              row.original.fullPath ?? row.original.parentName ?? "Primary"
            }
          >
            {row.original.fullPath || row.original.parentName || "Primary"}
          </span>
        ),
      },
      {
        id: "type",
        accessorFn: (g) => g.godownType,
        header: "Classification & Rules",
        size: 210,
        minSize: 160,
        cell: ({ row }) => {
          const g = row.original;
          return (
            <div className="flex flex-wrap items-center gap-1">
              <Badge variant="outline" className="shrink-0 whitespace-nowrap">
                {g.godownType.replaceAll("_", " ")}
              </Badge>
              {!g.includeInStockReports && (
                <Badge
                  variant="warning-light"
                  className="shrink-0 whitespace-nowrap"
                >
                  Excluded
                </Badge>
              )}
              {!g.includeInAvailableStock && (
                <Badge
                  variant="warning-light"
                  className="shrink-0 whitespace-nowrap"
                >
                  Not sellable
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        id: "stateCode",
        accessorFn: (g) => g.stateCode ?? "",
        header: "State / City",
        size: 140,
        minSize: 100,
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            {row.original.stateCode ? (
              <Badge variant="outline" className="shrink-0 whitespace-nowrap">
                {row.original.stateCode}
              </Badge>
            ) : null}
            <span className="truncate text-muted-foreground">
              {row.original.city ?? (row.original.stateCode ? "" : "—")}
            </span>
          </div>
        ),
      },
      {
        id: "usage",
        accessorFn: (g) => g.usageCount,
        header: "Movements",
        size: 110,
        minSize: 90,
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        cell: ({ row }) => <span>{row.original.usageCount}</span>,
      },
      {
        id: "actions",
        header: "",
        size: 96,
        minSize: 92,
        enableResizing: false,
        meta: { headerClassName: "text-right", cellClassName: "text-right" },
        cell: ({ row }) =>
          canWrite ? (
            <div className="flex items-center justify-end gap-1">
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label={`Edit godown ${row.original.name}`}
                onClick={() => {
                  setError(null);
                  setEditingGodown(row.original);
                  setFormOpen(true);
                }}
              >
                <EditIcon aria-hidden="true" className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="tertiary"
                aria-label={`Delete godown ${row.original.name}`}
                disabled={pending}
                onClick={() =>
                  setDeleteTarget({
                    id: row.original.id,
                    name: row.original.name,
                  })
                }
              >
                <TrashIcon aria-hidden="true" className="size-4" />
              </Button>
            </div>
          ) : null,
      },
    ],
    [canWrite, pending],
  );

  const batchColumns = useMemo<
    ColumnDef<DataGridFeatures, BatchExpiryRow, unknown>[]
  >(
    () => [
      {
        id: "item",
        accessorFn: (b) => b.stockItemName,
        header: "Item",
        size: 260,
        minSize: 200,
        cell: ({ row }) => (
          <Link
            href={hrefFor(`/items/${row.original.stockItemId}`)}
            title={row.original.stockItemName}
            className="block min-w-0 truncate font-medium text-foreground hover:underline"
          >
            {row.original.stockItemName}
          </Link>
        ),
      },
      {
        id: "batch",
        accessorFn: (b) => b.batchName ?? "",
        header: "Batch / Lot",
        size: 145,
        minSize: 110,
        cell: ({ row }) => (
          <span
            className="block min-w-0 truncate tabular-nums"
            title={row.original.batchName ?? "Unassigned"}
          >
            {row.original.batchName ?? "Unassigned"}
          </span>
        ),
      },
      {
        id: "branch",
        accessorFn: (b) => b.branchLabel ?? "Main Branch",
        header: "Branch",
        size: 140,
        minSize: 110,
        cell: ({ row }) => (
          <span
            className="block min-w-0 truncate"
            title={row.original.branchLabel ?? "Main Branch"}
          >
            {row.original.branchLabel ?? "Main Branch"}
          </span>
        ),
      },
      {
        id: "godown",
        accessorFn: (b) => b.godownName ?? "Main Location",
        header: "Godown",
        size: 160,
        minSize: 120,
        cell: ({ row }) => (
          <span
            className="block min-w-0 truncate"
            title={row.original.godownName ?? "Main Location"}
          >
            {row.original.godownName ?? "Main Location"}
          </span>
        ),
      },
      {
        id: "mfg",
        accessorFn: (b) => b.manufacturingDate ?? "",
        header: "Mfg date",
        size: 120,
        minSize: 105,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.manufacturingDate
              ? formatDate(row.original.manufacturingDate)
              : "—"}
          </span>
        ),
      },
      {
        id: "expiry",
        accessorFn: (b) => b.expiryDate ?? "",
        header: "Expiry date (FEFO)",
        size: 135,
        minSize: 115,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.expiryDate
              ? formatDate(row.original.expiryDate)
              : "—"}
          </span>
        ),
      },
      {
        id: "status",
        accessorFn: (b) => b.status,
        header: "Status",
        size: 152,
        minSize: 128,
        cell: ({ row }) => {
          const s = row.original.status;
          if (s === "expired") {
            return (
              <Badge
                variant="destructive-light"
                className="shrink-0 whitespace-nowrap"
              >
                Expired
              </Badge>
            );
          }
          if (s === "expiring_soon") {
            return (
              <Badge
                variant="warning-light"
                className="shrink-0 whitespace-nowrap"
              >
                Expiring in {row.original.daysToExpiry}d
              </Badge>
            );
          }
          if (s === "active") {
            return (
              <Badge
                variant="success-light"
                className="shrink-0 whitespace-nowrap"
              >
                Healthy
              </Badge>
            );
          }
          return (
            <Badge variant="secondary" className="shrink-0 whitespace-nowrap">
              No expiry
            </Badge>
          );
        },
      },
      {
        id: "quantity",
        accessorFn: (b) => b.quantity,
        header: "Quantity",
        size: 130,
        minSize: 110,
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        cell: ({ row }) => (
          <Quantity
            decimals={4}
            showUnit
            unit={row.original.unitSymbol ?? undefined}
            value={row.original.quantity}
          />
        ),
      },
      {
        id: "value",
        accessorFn: (b) => b.value,
        header: "Value",
        size: 130,
        minSize: 110,
        meta: {
          headerClassName: "text-right",
          cellClassName: "text-right tabular-nums",
        },
        cell: ({ row }) => <Money value={row.original.value} tabular />,
      },
    ],
    [hrefFor],
  );

  const activeRowCount =
    activeTab === "units"
      ? filteredUnits.length
      : activeTab === "groups"
        ? filteredGroups.length
        : activeTab === "categories"
          ? filteredCategories.length
          : activeTab === "godowns"
            ? filteredGodowns.length
            : filteredBatches.length;

  const effectivePagination = {
    ...pagination,
    pageIndex: Math.min(
      pagination.pageIndex,
      Math.max(Math.ceil(activeRowCount / pagination.pageSize) - 1, 0),
    ),
  };

  const handlePaginationChange = (
    updater:
      | { pageIndex: number; pageSize: number }
      | ((prev: { pageIndex: number; pageSize: number }) => {
          pageIndex: number;
          pageSize: number;
        }),
  ) => {
    setPagination(() =>
      typeof updater === "function" ? updater(effectivePagination) : updater,
    );
  };

  const sorting = toSortingState(sorts);
  const handleSortingChange = (updater: Updater<SortingState>) => {
    setSorts(fromSortingState(resolveTableUpdater(updater, sorting)));
  };

  const unitTable = useTable({
    features: dataGridFeatures,
    data: filteredUnits,
    columns: unitColumns,
    getRowId: (r) => r.id,
    autoResetPageIndex: false,
    enableMultiSort: true,
    maxMultiSortColCount: 3,
    state: { pagination: effectivePagination, sorting },
    onPaginationChange: handlePaginationChange,
    onSortingChange: handleSortingChange,
  });
  const groupTable = useTable({
    features: dataGridFeatures,
    data: filteredGroups,
    columns: groupColumns,
    getRowId: (r) => r.id,
    autoResetPageIndex: false,
    enableMultiSort: true,
    maxMultiSortColCount: 3,
    state: { pagination: effectivePagination, sorting },
    onPaginationChange: handlePaginationChange,
    onSortingChange: handleSortingChange,
  });
  const categoryTable = useTable({
    features: dataGridFeatures,
    data: filteredCategories,
    columns: categoryColumns,
    getRowId: (r) => r.id,
    autoResetPageIndex: false,
    enableMultiSort: true,
    maxMultiSortColCount: 3,
    state: { pagination: effectivePagination, sorting },
    onPaginationChange: handlePaginationChange,
    onSortingChange: handleSortingChange,
  });
  const godownTable = useTable({
    features: dataGridFeatures,
    data: filteredGodowns,
    columns: godownColumns,
    getRowId: (r) => r.id,
    autoResetPageIndex: false,
    enableMultiSort: true,
    maxMultiSortColCount: 3,
    state: { pagination: effectivePagination, sorting },
    onPaginationChange: handlePaginationChange,
    onSortingChange: handleSortingChange,
  });
  const batchTable = useTable({
    features: dataGridFeatures,
    data: filteredBatches,
    columns: batchColumns,
    getRowId: (b, idx) =>
      `${b.stockItemId}-${b.batchName ?? "none"}-${b.godownId ?? "none"}-${idx}`,
    autoResetPageIndex: false,
    enableMultiSort: true,
    maxMultiSortColCount: 3,
    state: { pagination: effectivePagination, sorting },
    onPaginationChange: handlePaginationChange,
    onSortingChange: handleSortingChange,
  });

  const metaByTab = {
    units: {
      title: "Units of measure",
      description:
        "Manage measurement units, decimal precision, and GST UQC codes.",
      cta: "Add unit",
      empty: "No measurement units match your filter.",
    },
    groups: {
      title: "Stock groups",
      description:
        "Organize items into nested inventory groups with default centres.",
      cta: "Add stock group",
      empty: "No stock groups found.",
    },
    categories: {
      title: "Stock categories",
      description:
        "Classify products across parallel categories or brands independently of groups.",
      cta: "Add category",
      empty: "No stock categories defined yet.",
    },
    godowns: {
      title: "Godowns & warehouses",
      description:
        "Configure physical warehouse locations, GST state codes, and addresses.",
      cta: "Add godown",
      empty: "No godowns defined yet.",
    },
    batches: {
      title: "Batch & expiry tracking",
      description: `Active lot balances and expiry readiness${asOf ? ` as of ${formatDate(asOf)}` : ""}.`,
      cta: "",
      empty: "No batch-tracked stock movements found.",
    },
  }[activeTab];

  return (
    <div className="flex flex-col gap-6">
      <SceneHeader
        title={metaByTab.title}
        description={metaByTab.description}
        icon={
          <WarehouseIcon aria-hidden="true" className="size-5 text-chart-1" />
        }
        actions={
          canWrite && activeTab !== "batches" ? (
            <div className="flex flex-wrap items-center gap-2">
              <UniversalImportDialog
                entityType={
                  activeTab === "units"
                    ? "units"
                    : activeTab === "groups"
                      ? "stock_groups"
                      : activeTab === "categories"
                        ? "stock_categories"
                        : "godowns"
                }
                triggerLabel="Import"
                onSuccess={() => router.refresh()}
              />
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={openCreate}
              >
                <PlusIcon aria-hidden="true" className="size-4" />
                {metaByTab.cta}
              </Button>
            </div>
          ) : activeTab === "batches" ? (
            <Button
              variant="secondary"
              size="md"
              render={<Link href={hrefFor("/reports/batch-expiry")} />}
            >
              Open batch report
            </Button>
          ) : undefined
        }
      />

      {error && (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {activeTab === "batches" && (
        <SavedViewTabs
          value={batchFilter}
          onValueChange={(next) => {
            setBatchFilter(next);
            setPagination((p) => ({ ...p, pageIndex: 0 }));
          }}
          storageKey="inventory-batches"
          tabs={[
            { id: "all", label: "All batches", count: batches.length },
            {
              id: "expired",
              label: "Expired",
              count: batches.filter((b) => b.status === "expired").length,
            },
            {
              id: "expiring",
              label: "Expiring <= 30d",
              count: batches.filter((b) => b.status === "expiring_soon").length,
            },
          ]}
        />
      )}

      {activeTab === "units" && (
        <SavedViewTabs
          value={unitFilter}
          onValueChange={(next) => {
            setUnitFilter(next);
            setPagination((p) => ({ ...p, pageIndex: 0 }));
          }}
          storageKey="inventory-units"
          tabs={[
            { id: "all", label: "All units", count: units.length },
            {
              id: "simple",
              label: "Simple units",
              count: units.filter((u) => u.isSimple).length,
            },
            {
              id: "compound",
              label: "Compound units",
              count: units.filter((u) => !u.isSimple).length,
            },
          ]}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <DataToolbar
            search={search}
            onSearchChange={(next) => {
              setSearch(next);
              setPagination((p) => ({ ...p, pageIndex: 0 }));
            }}
            recordCount={
              activeTab === "units"
                ? filteredUnits.length
                : activeTab === "groups"
                  ? filteredGroups.length
                  : activeTab === "categories"
                    ? filteredCategories.length
                    : activeTab === "godowns"
                      ? filteredGodowns.length
                      : filteredBatches.length
            }
            searchPlaceholder={`Search ${metaByTab.title.toLowerCase()}...`}
            filterFields={
              viewMode === "tree" &&
              (activeTab === "groups" ||
                activeTab === "categories" ||
                activeTab === "godowns")
                ? undefined
                : MASTER_FILTER_FIELDS[activeTab]
            }
            sortableColumns={
              viewMode === "tree" &&
              (activeTab === "groups" ||
                activeTab === "categories" ||
                activeTab === "godowns")
                ? undefined
                : MASTER_SORTABLE_COLUMNS[activeTab]
            }
            sorts={sorts}
            onSortsChange={setSorts}
          />
        </div>
        {(activeTab === "godowns" ||
          activeTab === "groups" ||
          activeTab === "categories") && (
          <div
            className="flex items-center gap-1"
            role="group"
            aria-label="View mode"
          >
            <Button
              type="button"
              size="sm"
              variant={viewMode === "tree" ? "secondary" : "tertiary"}
              onClick={() => setViewMode("tree")}
            >
              <ListTreeIcon aria-hidden="true" className="size-4" />
              Tree
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewMode === "table" ? "secondary" : "tertiary"}
              onClick={() => setViewMode("table")}
            >
              <TableIcon aria-hidden="true" className="size-4" />
              Table
            </Button>
          </div>
        )}
      </div>

      {activeTab === "units" &&
        (filteredUnits.length === 0 ? (
          <EmptyState
            icon={WarehouseIcon}
            title="No units found"
            description={metaByTab.empty}
            primaryAction={
              query ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setSearch("")}
                >
                  Clear search
                </Button>
              ) : canWrite ? (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={openCreate}
                >
                  <PlusIcon aria-hidden="true" className="size-4" />
                  {metaByTab.cta}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <DataTable
            density="comfortable"
            data={filteredUnits}
            columns={unitDtColumns}
            getRowId={(u) => u.id}
            emptyTitle="No units found"
            emptyDescription={metaByTab.empty}
          />
        ))}

      {activeTab === "groups" &&
        (viewMode === "tree" ? (
          <StockGroupHierarchyTree
            groups={groups}
            canWrite={canWrite}
            pending={pending}
            query={search}
            createLabel={metaByTab.cta}
            onCreate={openCreate}
            onEdit={(g) => {
              setError(null);
              setEditingGroup(g);
              setFormOpen(true);
            }}
            onDelete={(g) => setDeleteTarget({ id: g.id, name: g.name })}
          />
        ) : filteredGroups.length === 0 ? (
          <EmptyState
            icon={WarehouseIcon}
            title="No stock groups found"
            description={metaByTab.empty}
            primaryAction={
              query ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setSearch("")}
                >
                  Clear search
                </Button>
              ) : canWrite ? (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={openCreate}
                >
                  <PlusIcon aria-hidden="true" className="size-4" />
                  {metaByTab.cta}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <DataTable
            density="comfortable"
            data={filteredGroups}
            columns={groupDtColumns}
            getRowId={(g) => g.id}
            emptyTitle="No stock groups found"
            emptyDescription={metaByTab.empty}
          />
        ))}

      {activeTab === "categories" &&
        (viewMode === "tree" ? (
          <StockCategoryHierarchyTree
            categories={categories}
            canWrite={canWrite}
            pending={pending}
            query={search}
            createLabel={metaByTab.cta}
            onCreate={openCreate}
            onEdit={(c) => {
              setError(null);
              setEditingCategory(c);
              setFormOpen(true);
            }}
            onDelete={(c) => setDeleteTarget({ id: c.id, name: c.name })}
          />
        ) : filteredCategories.length === 0 ? (
          <EmptyState
            icon={WarehouseIcon}
            title="No categories found"
            description={metaByTab.empty}
            primaryAction={
              query ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setSearch("")}
                >
                  Clear search
                </Button>
              ) : canWrite ? (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={openCreate}
                >
                  <PlusIcon aria-hidden="true" className="size-4" />
                  {metaByTab.cta}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <DataTable
            density="comfortable"
            data={filteredCategories}
            columns={categoryDtColumns}
            getRowId={(c) => c.id}
            emptyTitle="No categories found"
            emptyDescription={metaByTab.empty}
          />
        ))}

      {activeTab === "godowns" &&
        (viewMode === "tree" ? (
          <GodownHierarchyTree
            godowns={godowns}
            directStockByGodown={directStockByGodown}
            canWrite={canWrite}
            pending={pending}
            query={search}
            createLabel={metaByTab.cta}
            onCreate={openCreate}
            onEdit={(g) => {
              setError(null);
              setEditingGodown(g);
              setFormOpen(true);
            }}
            onDelete={(g) => setDeleteTarget({ id: g.id, name: g.name })}
          />
        ) : filteredGodowns.length === 0 ? (
          <EmptyState
            icon={WarehouseIcon}
            title="No godowns found"
            description={metaByTab.empty}
            primaryAction={
              query ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setSearch("")}
                >
                  Clear search
                </Button>
              ) : canWrite ? (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={openCreate}
                >
                  <PlusIcon aria-hidden="true" className="size-4" />
                  {metaByTab.cta}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <DataTable
            density="comfortable"
            data={filteredGodowns}
            columns={godownDtColumns}
            getRowId={(g) => g.id}
            emptyTitle="No godowns found"
            emptyDescription={metaByTab.empty}
          />
        ))}

      {activeTab === "batches" &&
        (filteredBatches.length === 0 ? (
          <EmptyState
            icon={WarehouseIcon}
            title="No batch stock recorded"
            description={metaByTab.empty}
            primaryAction={
              <Button
                variant="primary"
                size="md"
                render={<Link href={hrefFor("/items")} />}
              >
                Configure batch items
              </Button>
            }
          />
        ) : (
          <DataGridContainer className="overflow-hidden rounded-2xl border-0 bg-card shadow-container">
            <DataGrid
              table={batchTable}
              recordCount={filteredBatches.length}
              tableLayout={RECORD_TABLE_LAYOUT}
            >
              <DataGridScrollArea>
                <DataGridTable />
              </DataGridScrollArea>
              <div className="border-t border-border px-3.5">
                <DataGridPagination sizes={[25, 50, 100, 250]} />
              </div>
            </DataGrid>
          </DataGridContainer>
        ))}

      {/* Create / Edit Dialog */}
      <Dialog
        open={formOpen}
        onOpenChange={(next) => {
          if (!pending && !next) setFormOpen(false);
        }}
      >
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingUnit || editingGroup || editingCategory || editingGodown
                ? `Edit ${activeTab === "units" ? "unit" : activeTab === "groups" ? "stock group" : activeTab === "categories" ? "category" : "godown"}`
                : metaByTab.cta}
            </DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-6 pt-2">
            {activeTab === "units" && (
              <StockUnitForm
                initial={editingUnit}
                units={units}
                saving={pending}
                serverError={error}
                onCancel={() => setFormOpen(false)}
                onSubmit={async (vals, dupAck) => {
                  setError(null);
                  startTransition(async () => {
                    const res = await saveUnitAction(
                      {
                        name: vals.name,
                        symbol: vals.symbol,
                        uqc: vals.uqc,
                        isSimple: vals.isSimple,
                        decimalPlaces: vals.decimalPlaces,
                        baseUnitId: vals.baseUnitId,
                        secondaryUnitId: vals.secondaryUnitId,
                        baseUnit: vals.baseUnit,
                        additionalUnit: vals.additionalUnit,
                        conversion: vals.conversion,
                        isActive: vals.isActive,
                        ...dupAck,
                      },
                      editingUnit?.id,
                    );
                    if (!res.ok) {
                      setError(res.error);
                      return;
                    }
                    setFormOpen(false);
                    router.refresh();
                  });
                }}
              />
            )}

            {activeTab === "groups" && (
              <StockGroupForm
                initial={editingGroup}
                groups={groups}
                godowns={godowns}
                saving={pending}
                serverError={error}
                onCancel={() => setFormOpen(false)}
                onSubmit={async (vals, dupAck) => {
                  setError(null);
                  startTransition(async () => {
                    const res = await saveStockGroupAction(
                      {
                        name: vals.name,
                        parentId: vals.parentId,
                        alias: vals.alias,
                        shouldQuantitiesBeAdded: vals.shouldQuantitiesBeAdded,
                        defaultHsnSac: vals.defaultHsnSac,
                        defaultGstTaxability: vals.defaultGstTaxability,
                        defaultGstRate: vals.defaultGstRate,
                        defaultValuationMethod: vals.defaultValuationMethod,
                        isActive: vals.isActive,
                        defaultCostCentreId: vals.defaultCostCentreId,
                        defaultProfitCentreId: vals.defaultProfitCentreId,
                        defaultGodownId: vals.defaultGodownId,
                        ...dupAck,
                      },
                      editingGroup?.id,
                    );
                    if (!res.ok) {
                      setError(res.error);
                      return;
                    }
                    setFormOpen(false);
                    router.refresh();
                  });
                }}
              />
            )}

            {activeTab === "categories" && (
              <StockCategoryForm
                initial={editingCategory}
                categories={categories}
                saving={pending}
                serverError={error}
                onCancel={() => setFormOpen(false)}
                onSubmit={async (vals, dupAck) => {
                  setError(null);
                  startTransition(async () => {
                    const res = await saveStockCategoryAction(
                      {
                        name: vals.name,
                        parentId: vals.parentId,
                        parentName: vals.parentName,
                        alias: vals.alias,
                        description: vals.description,
                        isActive: vals.isActive,
                        ...dupAck,
                      },
                      editingCategory?.id,
                    );
                    if (!res.ok) {
                      setError(res.error);
                      return;
                    }
                    setFormOpen(false);
                    router.refresh();
                  });
                }}
              />
            )}

            {activeTab === "godowns" && (
              <GodownForm
                initial={editingGodown}
                godowns={godowns}
                companyStateCode={companyStateCode}
                saving={pending}
                serverError={error}
                onCancel={() => setFormOpen(false)}
                onSubmit={async (vals, dupAck) => {
                  setError(null);
                  startTransition(async () => {
                    const res = await saveGodownAction(
                      {
                        name: vals.name,
                        code: vals.code,
                        alias: vals.alias,
                        parentId: vals.parentId,
                        parentName: vals.parentName,
                        isDefault: vals.isDefault,
                        godownType: vals.godownType,
                        allowDirectStock: vals.allowDirectStock,
                        includeInStockReports: vals.includeInStockReports,
                        includeInAvailableStock: vals.includeInAvailableStock,
                        rollupToParentReports: vals.rollupToParentReports,
                        branchGstinId: vals.branchGstinId,
                        branchGstin: vals.branchGstin,
                        address: vals.address,
                        city: vals.city,
                        stateCode: vals.stateCode,
                        pincode: vals.pincode,
                        placeId: vals.placeId,
                        latitude: vals.latitude,
                        longitude: vals.longitude,
                        geoRefreshedAt: vals.geoRefreshedAt,
                        managerName: vals.managerName,
                        contactPhone: vals.contactPhone,
                        isActive: vals.isActive,
                        defaultCostCentreId: vals.defaultCostCentreId,
                        defaultProfitCentreId: vals.defaultProfitCentreId,
                        ...dupAck,
                      },
                      editingGodown?.id,
                    );
                    if (!res.ok) {
                      setError(res.error);
                      return;
                    }
                    setFormOpen(false);
                    router.refresh();
                  });
                }}
              />
            )}
          </div>
        </DialogPopup>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => {
          if (!pending && !next) setDeleteTarget(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the record if no items, entries, or stock
              movements depend on it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={pending}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              tone="critical"
              size="sm"
              disabled={pending}
              loading={pending}
              onClick={confirmDelete}
            >
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </div>
  );
}
