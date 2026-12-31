"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import type { IsoDate } from "@coridawn/contracts";
import type { NegativeStockPolicy } from "@coridawn/services/stock";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ButtonGroup,
  ButtonGroupSeparator,
} from "@coridawn/ui/components/ui/group";
import {
  DataGrid,
  exportToCsv,
  exportToXlsx,
  formatIndianDecimal,
} from "@coridawn/ui/components/data-grid";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  ArrowRightIcon,
  ChevronDownIcon,
  CsvIcon,
  DownloadIcon,
  PlusIcon,
  PrinterIcon,
  QrCodeIcon,
  ShieldCheckIcon,
  SpreadsheetIcon,
  UploadIcon,
  WarehouseIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuPortal,
  MenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import { Money } from "@coridawn/ui/components/ui/money";
import { NumericInput } from "@coridawn/ui/components/patterns/numeric-input";
import {
  SavedViewTabs,
  type SavedViewTabItem,
} from "@coridawn/ui/components/patterns/saved-view-tabs";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  StatStrip,
  type StatItem,
} from "@coridawn/ui/components/patterns/stat-strip";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { cn } from "@coridawn/ui/lib/utils";
import { updateItemReorderPolicyAction } from "@/app/(shell)/items/actions";
import {
  countStockAction,
  transferStockAction,
  type StockView,
} from "@/app/(shell)/stock/actions";
import { UniversalImportDialog } from "@/components/import/universal-import-dialog";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";
import { SceneHeader } from "@/components/shell/scene-header";
import { ItemUnitDisplay } from "@/components/stock/item-unit-display";
import { useCompanyHref } from "@/lib/company-urls";
import { ScanStockCountSheet } from "@/modules/capture/scan-stock-count-sheet";
import {
  buildStockExportPayload,
  buildStockSummaryColumns,
  buildStockSummaryRows,
  type StockSummaryRow,
} from "./stock-columns";

const POLICIES: { value: NegativeStockPolicy; label: string }[] = [
  { value: "warn", label: "Warn me" },
  { value: "block", label: "Never allow" },
  { value: "allow", label: "Always allow" },
];

type StockViewTabId =
  | "overview"
  | "in_stock"
  | "godowns"
  | "low_stock"
  | "out_of_stock"
  | "movements"
  | "high_value";

interface CustomStockView {
  id: string;
  label: string;
  baseTab: StockViewTabId;
  displayMode: "base" | "pack";
}

const CUSTOM_STOCK_VIEWS_KEY = "hisab.savedViews.stock.meta.v1";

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
  const hrefFor = useCompanyHref();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [reconcileDismissed, setReconcileDismissed] = useState(false);

  const [countOpen, setCountOpen] = useState(false);
  const [scanCountOpen, setScanCountOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [dialogItemId, setDialogItemId] = useState<string | null>(null);
  const [dialogGodownId, setDialogGodownId] = useState<string | null>(null);

  const [importItemsOpen, setImportItemsOpen] = useState(false);
  const [importOpeningOpen, setImportOpeningOpen] = useState(false);

  const [reorderEditing, setReorderEditing] = useState<StockSummaryRow | null>(
    null,
  );
  const [reorderLvlDraft, setReorderLvlDraft] = useState("");
  const [reorderMinDraft, setReorderMinDraft] = useState("");
  const [reorderMaxDraft, setReorderMaxDraft] = useState("");
  const [reorderErr, setReorderErr] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<string>(
    splitByGodown ? "godowns" : "overview",
  );
  const [stockDisplayMode, setStockDisplayMode] = useState<"base" | "pack">(
    "base",
  );
  const [customViews, setCustomViews] = useState<CustomStockView[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(CUSTOM_STOCK_VIEWS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setCustomViews(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const persistCustomViews = useCallback((next: CustomStockView[]) => {
    setCustomViews(next);
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(CUSTOM_STOCK_VIEWS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const godownLevels = view.godownLevels ?? view.levels;
  const {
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
  } = useMemo(
    () =>
      buildStockSummaryRows({
        levels: view.levels,
        godownLevels,
        items: view.items,
        lowStock: view.lowStock,
        splitByGodown,
      }),
    [view.levels, godownLevels, view.items, view.lowStock, splitByGodown],
  );

  useAssistantPageContext({
    pathname: "/stock",
    pageTitle: "Stock summary",
    module: "inventory",
    visibleSummary: {
      totalItems: overviewRows.length,
      lowStockItems: lowStockRows.length,
      outOfStockItems: outOfStockCount,
      stockValue: totalValue.toString(),
    },
  });

  const stockItems = useMemo(
    () =>
      view.items.filter((item) => item.isActive && item.itemType !== "service"),
    [view.items],
  );

  const itemById = useMemo(
    () => new Map(view.items.map((it) => [it.id, it])),
    [view.items],
  );

  const resolvedTab: StockViewTabId = useMemo(() => {
    const custom = customViews.find((v) => v.id === activeTab);
    if (custom) return custom.baseTab;
    return activeTab as StockViewTabId;
  }, [activeTab, customViews]);

  const activeData = useMemo(() => {
    switch (resolvedTab) {
      case "in_stock":
        return inStockRows;
      case "godowns":
        return godownRows;
      case "low_stock":
        return lowStockRows;
      case "out_of_stock":
        return outOfStockRows;
      case "movements":
        return movementRows;
      case "high_value":
        return highValueRows;
      case "overview":
      default:
        return overviewRows;
    }
  }, [
    resolvedTab,
    inStockRows,
    godownRows,
    lowStockRows,
    outOfStockRows,
    movementRows,
    highValueRows,
    overviewRows,
  ]);

  const openCountForRow = useCallback((row?: StockSummaryRow) => {
    setDialogItemId(row?.stockItemId ?? null);
    setDialogGodownId(row?.godownId ?? null);
    setCountOpen(true);
  }, []);

  const openTransferForRow = useCallback((row?: StockSummaryRow) => {
    setDialogItemId(row?.stockItemId ?? null);
    setDialogGodownId(row?.godownId ?? null);
    setTransferOpen(true);
  }, []);

  const openReorderEditor = useCallback((row: StockSummaryRow) => {
    setReorderEditing(row);
    setReorderLvlDraft(row.reorderLevel ?? "");
    setReorderMinDraft(row.reorderMinOrderQty ?? "");
    setReorderMaxDraft(row.reorderMaxOrderQty ?? "");
    setReorderErr(null);
  }, []);

  const openPoForRows = useCallback(
    (rows: StockSummaryRow[]) => {
      const target = rows[0];
      if (!target) return;
      const qty = new Decimal(target.suggestedOrderQty || "0").gt(0)
        ? target.suggestedOrderQty
        : "1";
      router.push(
        hrefFor(
          `/vouchers/new?type=purchases&item=${target.stockItemId}&qty=${qty}`,
        ),
      );
    },
    [hrefFor, router],
  );

  const handleCellEdit = useCallback(
    async (
      rowId: string,
      columnId: string,
      value: unknown,
    ): Promise<{ success: boolean; error?: string }> => {
      if (columnId !== "reorderLevel") {
        return { success: false, error: "Field is read-only inline" };
      }
      const row = activeData.find((r) => r.id === rowId);
      if (!row) return { success: false, error: "Item not found" };
      const raw = String(value ?? "").trim();
      const res = await updateItemReorderPolicyAction(row.stockItemId, {
        reorderLevel: raw || null,
        reorderMinOrderQty: row.reorderMinOrderQty ?? null,
        reorderMaxOrderQty: row.reorderMaxOrderQty ?? null,
      });
      if (!res.ok) {
        return { success: false, error: res.error };
      }
      router.refresh();
      return { success: true };
    },
    [activeData, router],
  );

  const columns = useMemo(
    () =>
      buildStockSummaryColumns({
        canWrite,
        stockDisplayMode,
        isByGodownView: resolvedTab === "godowns",
        hrefFor,
        onCountItem: openCountForRow,
        onTransferItem: openTransferForRow,
        onAdjustReorder: openReorderEditor,
        onCreatePo: (row) => openPoForRows([row]),
      }),
    [
      canWrite,
      stockDisplayMode,
      resolvedTab,
      hrefFor,
      openCountForRow,
      openTransferForRow,
      openReorderEditor,
      openPoForRows,
    ],
  );

  const stats: StatItem[] = [
    {
      id: "total_value",
      label: "Total stock value",
      dotClassName: "bg-primary",
      value: (
        <Money
          value={totalValue
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
            .toString()}
          tabular
        />
      ),
      sub: `${overviewRows.length} tracked item lines`,
      onClick: () => setActiveTab("overview"),
      active: resolvedTab === "overview",
    },
    {
      id: "in_stock",
      label: "Items in stock",
      dotClassName: "bg-success",
      value: inStockCount.toString(),
      sub: "Available to sell",
      onClick: () => setActiveTab("in_stock"),
      active: resolvedTab === "in_stock",
    },
    {
      id: "low_stock",
      label: "Low stock",
      dotClassName: "bg-warning",
      value: lowStockRows.length.toString(),
      sub: lowStockRows.length > 0 ? "Needs reorder" : "Adequate",
      onClick: () => setActiveTab("low_stock"),
      active: resolvedTab === "low_stock",
    },
    {
      id: "out_of_stock",
      label: "Out of stock",
      dotClassName: "bg-destructive",
      value: outOfStockCount.toString(),
      sub: "Zero inventory",
      onClick: () => setActiveTab("out_of_stock"),
      active: resolvedTab === "out_of_stock",
    },
  ];

  const builtInTabs: SavedViewTabItem[] = [
    { id: "overview", label: "Overview", count: overviewRows.length },
    {
      id: "in_stock",
      label: "In stock",
      count: inStockRows.length,
      countTone: inStockRows.length > 0 ? "success" : "default",
    },
    {
      id: "low_stock",
      label: "Low stock",
      count: lowStockRows.length,
      countTone: lowStockRows.length > 0 ? "warning" : "default",
    },
    { id: "out_of_stock", label: "Out of stock", count: outOfStockRows.length },
    { id: "godowns", label: "By godown", count: godownRows.length },
    { id: "movements", label: "Movements", count: movementRows.length },
    { id: "high_value", label: "High value", count: highValueRows.length },
  ];

  const tabs: SavedViewTabItem[] = [
    ...builtInTabs,
    ...customViews.map((cv) => ({
      id: cv.id,
      label: cv.label,
      isCustom: true,
    })),
  ];

  function handleTabChange(nextId: string) {
    setActiveTab(nextId);
    const custom = customViews.find((v) => v.id === nextId);
    if (custom) {
      setStockDisplayMode(custom.displayMode);
    }
  }

  function handleSaveView(name: string) {
    const id = `custom-stock-${Date.now()}`;
    const created: CustomStockView = {
      id,
      label: name,
      baseTab: resolvedTab,
      displayMode: stockDisplayMode,
    };
    persistCustomViews([...customViews, created]);
    setActiveTab(id);
  }

  function handleRenameView(id: string, newName: string) {
    persistCustomViews(
      customViews.map((v) => (v.id === id ? { ...v, label: newName } : v)),
    );
  }

  function handleDeleteView(id: string) {
    persistCustomViews(customViews.filter((v) => v.id !== id));
    if (activeTab === id) setActiveTab("overview");
  }

  function handleExcludedToggle() {
    const next = !includeExcludedGodowns;
    const params = new URLSearchParams();
    params.set("split", activeTab === "godowns" ? "1" : "0");
    if (next) params.set("excluded", "1");
    router.push(hrefFor(`/stock?${params.toString()}`));
  }

  const handleExportCsv = () => {
    const { headers, records } = buildStockExportPayload(activeData);
    exportToCsv(headers, records, {
      fileName: `stock-summary-${new Date().toISOString().slice(0, 10)}`,
    });
  };

  const handleExportXlsx = () => {
    const { headers, records } = buildStockExportPayload(activeData);
    exportToXlsx(headers, records, {
      fileName: `stock-summary-${new Date().toISOString().slice(0, 10)}`,
      sheetName: "Stock Summary",
    });
  };

  return (
    <div
      data-print-root
      data-print-paper="a4-landscape"
      className="flex flex-col gap-4 cd-scroll-pb"
    >
      {/* Part 1: Clean Items-parity Page Header with 4 consolidated controls */}
      <SceneHeader
        module="inventory"
        title="Stock summary"
        description="Live stock quantities, godown balances, valuation, and book reconciliation."
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {canWrite && (
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={stockItems.length === 0}
                onClick={() => openTransferForRow()}
              >
                Transfer
              </Button>
            )}

            {canWrite && (
              <Menu>
                <MenuTrigger
                  render={
                    <Button type="button" variant="secondary" size="md" />
                  }
                >
                  <UploadIcon className="size-4" aria-hidden="true" />
                  <span>Import</span>
                  <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                </MenuTrigger>
                <MenuPortal>
                  <MenuPopup align="end" className="min-w-48">
                    <MenuItem onClick={() => setImportItemsOpen(true)}>
                      <UploadIcon className="size-4" aria-hidden="true" />
                      <span>Import items</span>
                    </MenuItem>
                    <MenuItem onClick={() => setImportOpeningOpen(true)}>
                      <WarehouseIcon className="size-4" aria-hidden="true" />
                      <span>Import opening stock</span>
                    </MenuItem>
                  </MenuPopup>
                </MenuPortal>
              </Menu>
            )}

            <Menu>
              <MenuTrigger
                render={<Button type="button" variant="secondary" size="md" />}
              >
                <DownloadIcon className="size-4" aria-hidden="true" />
                <span>Export / Print</span>
                <ChevronDownIcon className="size-3.5" aria-hidden="true" />
              </MenuTrigger>
              <MenuPortal>
                <MenuPopup align="end" className="min-w-48">
                  <MenuItem onClick={() => window.print()}>
                    <PrinterIcon className="size-4" aria-hidden="true" />
                    <span>Print stock summary</span>
                  </MenuItem>
                  <MenuItem onClick={handleExportCsv}>
                    <CsvIcon className="size-4" aria-hidden="true" />
                    <span>Export CSV</span>
                  </MenuItem>
                  <MenuItem onClick={handleExportXlsx}>
                    <SpreadsheetIcon className="size-4" aria-hidden="true" />
                    <span>Export Excel (.xlsx)</span>
                  </MenuItem>
                </MenuPopup>
              </MenuPortal>
            </Menu>

            {canWrite && (
              <Menu>
                <ButtonGroup>
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    primaryCta
                    disabled={stockItems.length === 0}
                    onClick={() => openCountForRow()}
                  >
                    Count stock
                  </Button>
                  <ButtonGroupSeparator className="bg-primary-foreground/25" />
                  <MenuTrigger
                    render={
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        aria-label="More stock count options"
                        disabled={stockItems.length === 0}
                        className="px-2"
                      />
                    }
                  >
                    <ChevronDownIcon className="size-4" aria-hidden="true" />
                  </MenuTrigger>
                </ButtonGroup>
                <MenuPortal>
                  <MenuPopup align="end" className="min-w-44">
                    <MenuItem onClick={() => openCountForRow()}>
                      <PlusIcon className="size-4" aria-hidden="true" />
                      <span>Count stock</span>
                    </MenuItem>
                    <MenuItem onClick={() => setScanCountOpen(true)}>
                      <QrCodeIcon className="size-4" aria-hidden="true" />
                      <span>Scan count</span>
                    </MenuItem>
                  </MenuPopup>
                </MenuPortal>
              </Menu>
            )}
          </div>
        }
      />

      {/* Part 2: Compact 4-Column Interactive Financial KPI Strip */}
      <StatStrip
        density="sm"
        items={stats}
        aria-label="Stock summary metrics"
      />

      {/* Part 2: Calm Single-Row Books Reconciliation Alert (when mismatched) */}
      {!view.reconcile.isBalanced && !reconcileDismissed && (
        <Alert
          variant="warning"
          dismissible
          onDismiss={() => setReconcileDismissed(true)}
          className="rounded-xl px-3 py-2 print:hidden"
        >
          <AlertDescription>
            <strong>Stock differs from books:</strong> Stock{" "}
            <Money value={view.reconcile.stockValue} tabular /> vs Books{" "}
            <Money value={view.reconcile.ledgerBalance} tabular /> (Diff{" "}
            <Money value={view.reconcile.difference} tabular /> as of{" "}
            {view.asOf})
          </AlertDescription>
          <AlertAction>
            <Button
              size="sm"
              variant="tertiary"
              render={<Link href={hrefFor("/reports/ledger")} />}
            >
              <span>View stock ledger</span>
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            </Button>
            {canWrite && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setImportOpeningOpen(true)}
              >
                Post opening
              </Button>
            )}
          </AlertAction>
        </Alert>
      )}

      {/* Low-stock bulk PO action strip shown only when Low stock tab is active */}
      {resolvedTab === "low_stock" && lowStockRows.length > 0 && canWrite && (
        <Alert variant="warning" className="rounded-xl px-3 py-2 print:hidden">
          <AlertDescription>
            <strong>
              {lowStockRows.length}{" "}
              {lowStockRows.length === 1 ? "item is" : "items are"} below
              reorder level.
            </strong>{" "}
            Review suggested replenishment quantities or create a purchase
            order.
          </AlertDescription>
          <AlertAction>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => openPoForRows(lowStockRows)}
            >
              <span>
                Create Purchase Order for {lowStockRows.length} low-stock{" "}
                {lowStockRows.length === 1 ? "item" : "items"}
              </span>
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            </Button>
          </AlertAction>
        </Alert>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {/* Part 3: Unified DataGrid with 100% Items Parity */}
      <DataGrid
        headerTabs={
          <SavedViewTabs
            tabs={tabs}
            value={activeTab}
            onValueChange={handleTabChange}
            onSaveView={handleSaveView}
            onRenameView={handleRenameView}
            onDeleteView={handleDeleteView}
          />
        }
        toolbarExtra={
          <div className="inline-flex h-8 shrink-0 flex-wrap items-center gap-2">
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
                  className={cn(
                    "h-7 rounded-sm px-2.5 text-xs font-medium",
                    stockDisplayMode === "base"
                      ? "bg-card text-foreground shadow-100 hover:bg-card"
                      : "text-muted-foreground hover:bg-transparent hover:text-foreground",
                  )}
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
                  className={cn(
                    "h-7 rounded-sm px-2.5 text-xs font-medium",
                    stockDisplayMode === "pack"
                      ? "bg-card text-foreground shadow-100 hover:bg-card"
                      : "text-muted-foreground hover:bg-transparent hover:text-foreground",
                  )}
                >
                  Pack view
                </Button>
              </div>
            </div>

            <Button
              type="button"
              size="sm"
              shape="control"
              variant="tertiary"
              aria-pressed={includeExcludedGodowns}
              onClick={handleExcludedToggle}
              className={cn(
                "h-8 gap-1.5 border px-2.5 text-xs font-medium",
                includeExcludedGodowns
                  ? "border-primary/35 bg-primary/10 text-primary hover:bg-primary/15"
                  : "border-grid-border bg-card text-muted-foreground hover:bg-surface-hover hover:text-foreground",
              )}
            >
              <ShieldCheckIcon className="size-3.5" aria-hidden="true" />
              <span>Quarantine</span>
            </Button>
          </div>
        }
        data={activeData}
        columns={columns}
        getRowId={(row) => row.id}
        viewStorageKey={`stock-summary-${activeTab}`}
        exportFileName={`stock-summary-${new Date().toISOString().slice(0, 10)}`}
        density="comfortable"
        ariaLabel="Stock summary table"
        entityLabel="item"
        entityPluralLabel="items"
        getRowHref={(row) => hrefFor(`/items/${row.stockItemId}`)}
        onCellEdit={canWrite ? handleCellEdit : undefined}
        onRefresh={() => router.refresh()}
        getSubRowCount={(row) => Math.max(1, row.godownBreakdown.length)}
        renderRowExpansion={(row) => {
          const formatSubQty = (
            raw: string | undefined | null,
            unit: string,
            prefix = "",
          ) => {
            const d = new Decimal(raw || "0");
            if (d.isZero()) return "—";
            const num = d.isInteger()
              ? formatIndianDecimal(d.abs(), 0)
              : formatIndianDecimal(d.abs(), 2);
            const sign = d.isNegative() ? "-" : prefix;
            return `${sign}${num} ${unit}`;
          };

          const breakdownRows =
            row.godownBreakdown.length > 0
              ? row.godownBreakdown
              : [
                  {
                    stockItemId: row.stockItemId,
                    stockItemName: row.stockItemName,
                    godownId: row.godownId,
                    godownName: row.godownName ?? "Primary",
                    unitSymbol: row.unitSymbol,
                    quantity: row.quantity,
                    valuationRate: row.valuationRate,
                    value: row.value,
                    reorderLevel: row.reorderLevel,
                    openingQuantity: row.openingQuantity,
                    openingValue: row.openingValue,
                    inwardQuantity: row.inwardQuantity,
                    inwardValue: row.inwardValue,
                    outwardQuantity: row.outwardQuantity,
                    outwardValue: row.outwardValue,
                  },
                ];

          return (
            <div className="cd-grid-subtable">
              <Table borderless density="compact" borderedCells>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="text-left">
                      Godown / Warehouse
                    </TableHead>
                    <TableHead className="text-right">Opening</TableHead>
                    <TableHead className="text-right">Inward</TableHead>
                    <TableHead className="text-right">Outward</TableHead>
                    <TableHead className="text-right">Closing qty</TableHead>
                    <TableHead className="text-right">Avg. rate</TableHead>
                    <TableHead className="text-right">Closing value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {breakdownRows.map((g, gIdx) => {
                    const item = itemById.get(g.stockItemId);
                    const unit =
                      g.unitSymbol ?? item?.unitSymbol ?? row.unitSymbol;
                    const inwardDec = new Decimal(g.inwardQuantity || "0");
                    return (
                      <TableRow key={`${g.stockItemId}-${g.godownId ?? gIdx}`}>
                        <TableCell className="font-medium text-foreground">
                          {g.godownName ?? "Primary"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {formatSubQty(g.openingQuantity, unit)}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "text-right tabular-nums",
                            inwardDec.gt(0)
                              ? "font-medium text-success"
                              : "text-muted-foreground",
                          )}
                        >
                          {formatSubQty(g.inwardQuantity, unit, "+")}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {formatSubQty(g.outwardQuantity, unit)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <ItemUnitDisplay
                            align="right"
                            baseQuantity={g.quantity}
                            baseUnitSymbol={unit}
                            baseDecimalPlaces={row.decimalPlaces}
                            conversions={row.conversions}
                            displayMode={stockDisplayMode}
                            interactiveBreakdown={false}
                          />
                        </TableCell>
                        <TableCell className="text-right tabular-nums whitespace-nowrap">
                          <Money value={g.valuationRate} decimals={2} tabular />{" "}
                          <span className="text-xs text-muted-foreground">
                            / {unit}
                          </span>
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums whitespace-nowrap text-foreground">
                          <Money value={g.value} tabular />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <div className="cd-grid-subtable-footer">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={hrefFor(`/items/${row.stockItemId}#movements`)}
                    className="inline-flex h-6 items-center gap-1 px-1.5 font-medium text-muted-foreground transition-colors hover:text-primary"
                  >
                    <span>View stock ledger</span>
                    <ArrowRightIcon className="size-3" aria-hidden="true" />
                  </Link>
                  {canWrite && (
                    <>
                      <span aria-hidden="true" className="h-3 w-px bg-border" />
                      <Button
                        type="button"
                        size="sm"
                        variant="tertiary"
                        onClick={() => openCountForRow(row)}
                        className="h-6 px-1.5 text-xs font-medium text-muted-foreground hover:text-primary"
                      >
                        <PlusIcon className="size-3" aria-hidden="true" />
                        <span>Count stock</span>
                      </Button>
                      <span aria-hidden="true" className="h-3 w-px bg-border" />
                      <Button
                        type="button"
                        size="sm"
                        variant="tertiary"
                        onClick={() => openTransferForRow(row)}
                        className="h-6 px-1.5 text-xs font-medium text-muted-foreground hover:text-primary"
                      >
                        <span>Transfer godown</span>
                      </Button>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2 tabular-nums">
                  <span>
                    Closing:{" "}
                    <strong className="font-semibold text-foreground">
                      {formatSubQty(row.quantity, row.unitSymbol)}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <strong className="font-semibold text-foreground">
                    <Money value={row.value} tabular />
                  </strong>
                </div>
              </div>
            </div>
          );
        }}
        emptyContent={
          resolvedTab === "low_stock" ? (
            <EmptyState
              illustration="inventory-stock-adequate"
              title="All stock levels are adequate"
              description="No items are currently below their reorder level."
            />
          ) : resolvedTab === "out_of_stock" ? (
            <EmptyState
              illustration="inventory-stock-adequate"
              title="No out-of-stock items"
              description="All active stock items have positive on-hand quantities."
            />
          ) : resolvedTab === "movements" ? (
            <EmptyState
              illustration="inventory-items-empty"
              title="No stock movements in this period"
              description="Items with purchases, sales, or adjustments in the current financial year appear here."
            />
          ) : resolvedTab === "high_value" ? (
            <EmptyState
              illustration="inventory-items-empty"
              title="No high-value items"
              description="Items with closing stock value of ₹10,000 or more appear here."
            />
          ) : (
            <EmptyState
              illustration="inventory-items-empty"
              title="Nothing in stock"
              description="Record a purchase or set opening stock on an item to see levels here."
            />
          )
        }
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
          rowNumbers: true,
          rowExpansion: true,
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
                  id: "create-po",
                  label: "Create PO",
                  onAction: (rowsSelected: StockSummaryRow[]) => {
                    openPoForRows(rowsSelected);
                  },
                },
                {
                  id: "transfer-stock",
                  label: "Transfer stock",
                  onAction: (rowsSelected: StockSummaryRow[]) => {
                    openTransferForRow(rowsSelected[0]);
                  },
                },
                {
                  id: "count-stock",
                  label: "Adjust / Count",
                  onAction: (rowsSelected: StockSummaryRow[]) => {
                    openCountForRow(rowsSelected[0]);
                  },
                },
              ]
            : []),
          {
            id: "export-selected",
            label: "Export",
            onAction: (
              rowsSelected: StockSummaryRow[],
              clearSelection: () => void,
            ) => {
              const { headers, records } =
                buildStockExportPayload(rowsSelected);
              exportToCsv(headers, records, {
                fileName: `stock-selected-${new Date().toISOString().slice(0, 10)}`,
              });
              toastManager.add({
                title: `Exported ${rowsSelected.length} ${rowsSelected.length === 1 ? "item" : "items"}`,
                type: "success",
              });
              clearSelection();
            },
          },
        ]}
      />

      {/* Compact bottom rule strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-surface-secondary/40 px-3 py-2 text-xs text-muted-foreground print:hidden">
        <span>
          Negative stock rule:{" "}
          <strong className="font-medium text-foreground">
            {POLICIES.find((p) => p.value === view.config.negativeStock)
              ?.label ?? view.config.negativeStock}
          </strong>
        </span>
        <Link
          href={hrefFor("/settings/books")}
          className="font-medium text-primary hover:underline"
        >
          Manage inventory rules in Settings
        </Link>
      </div>

      {/* Hidden controlled import dialogs wired cleanly from header Import ▾ menu */}
      <UniversalImportDialog
        entityType="items"
        open={importItemsOpen}
        onOpenChange={setImportItemsOpen}
        hideTrigger
        onSuccess={() => router.refresh()}
      />
      <UniversalImportDialog
        entityType="opening_stock"
        open={importOpeningOpen}
        onOpenChange={setImportOpeningOpen}
        hideTrigger
        onSuccess={() => router.refresh()}
      />

      {/* Movement Dialogs */}
      <MovementDialog
        godowns={view.godowns}
        purchaseOrders={view.purchaseOrders ?? []}
        grns={view.grns ?? []}
        initialItemId={dialogItemId}
        initialGodownId={dialogGodownId}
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
        initialItemId={dialogItemId}
        initialGodownId={dialogGodownId}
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
  initialItemId,
  initialGodownId,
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
  initialItemId?: string | null;
  initialGodownId?: string | null;
  isPending: boolean;
  items: { id: string; name: string }[];
  onOpenChange: (open: boolean) => void;
  onError: (message: string | null) => void;
  open: boolean;
  startTransition: (fn: () => void) => void;
  title: string;
}) {
  const router = useRouter();
  const [itemId, setItemId] = useState(initialItemId ?? items[0]?.id ?? "");
  const [fromGodown, setFromGodown] = useState(initialGodownId ?? "");
  const [toGodown, setToGodown] = useState("");
  const [quantity, setQuantity] = useState("");
  const [date, setDate] = useState("");
  const [poId, setPoId] = useState("");
  const [grnId, setGrnId] = useState("");
  const [referenceNote, setReferenceNote] = useState("");

  useEffect(() => {
    if (!open) return;
    setItemId(initialItemId ?? items[0]?.id ?? "");
    setFromGodown(initialGodownId ?? "");
    setToGodown("");
    setQuantity("");
    setReferenceNote("");
  }, [open, initialItemId, initialGodownId, items]);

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
