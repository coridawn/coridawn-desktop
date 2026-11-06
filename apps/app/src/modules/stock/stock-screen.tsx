"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import type { IsoDate } from "@indisoftpro/contracts";
import type { NegativeStockPolicy } from "@indisoftpro/services/stock";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { Quantity } from "@indisoftpro/ui/components/ui/quantity";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  CheckCircle2Icon,
  AlertTriangleIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  StatStrip,
  type StatItem,
} from "@indisoftpro/ui/components/patterns/stat-strip";
import { SavedViewTabs } from "@indisoftpro/ui/components/patterns/saved-view-tabs";
import { DataToolbar } from "@indisoftpro/ui/components/patterns/data-toolbar";
import {
  DataTable,
  type DataTableColumn,
} from "@indisoftpro/ui/components/patterns/data-table";
import {
  matchesFilterValue,
  parseSearchQuery,
  serializeFormulaSafeCsv,
  tokenToActiveFilter,
  type ActiveFilter,
  type FilterFieldDef,
  type SortSpec,
} from "@indisoftpro/ui/lib/table-query";
import {
  countStockAction,
  setNegativeStockAction,
  transferStockAction,
  type StockView,
} from "@/app/(shell)/stock/actions";

const POLICIES: { value: NegativeStockPolicy; label: string }[] = [
  { value: "warn", label: "Warn me" },
  { value: "block", label: "Never allow" },
  { value: "allow", label: "Always allow" },
];

export function StockScreen({
  view,
  canWrite,
  splitByGodown,
}: {
  view: StockView;
  canWrite: boolean;
  splitByGodown: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [countOpen, setCountOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>(splitByGodown ? "godowns" : "overview");
  const [search, setSearch] = useState("");
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [sorts, setSorts] = useState<SortSpec[]>([]);
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");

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
    ];
  }, [view.levels]);

  const filteredLevels = useMemo(() => {
    let result = view.levels;
    const parsed = parseSearchQuery(search);
    const allFilters: ActiveFilter[] = [
      ...activeFilters,
      ...parsed.tokens.map(tokenToActiveFilter),
    ];
    if (allFilters.length > 0) {
      result = result.filter((l) =>
        allFilters.every((f) => {
          const val =
            f.fieldId === "godown"
              ? l.godownName ?? "Primary"
              : f.fieldId === "qty"
                ? l.quantity
                : f.fieldId === "amount" || f.fieldId === "total"
                  ? l.value
                  : l.stockItemName;
          const def = filterFields.find((d) => d.id === f.fieldId);
          return matchesFilterValue(val, f, def?.type ?? "text");
        }),
      );
    }
    if (parsed.freeText) {
      const q = parsed.freeText.toLowerCase();
      result = result.filter(
        (l) =>
          l.stockItemName.toLowerCase().includes(q) ||
          (l.godownName ?? "Primary").toLowerCase().includes(q),
      );
    }
    return result;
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

  const levelColumns = useMemo<DataTableColumn<StockView["levels"][number]>[]>(() => {
    const cols: DataTableColumn<StockView["levels"][number]>[] = [
      {
        id: "item",
        header: "Item",
        pinned: "left",
        sortType: "text",
        sortAccessor: (l) => l.stockItemName,
        cell: (level) => (
          <Link
            className="font-medium text-foreground hover:underline"
            href={`/items/${level.stockItemId}`}
          >
            {level.stockItemName}
          </Link>
        ),
      },
    ];
    if (splitByGodown) {
      cols.push({
        id: "godown",
        header: "Godown",
        sortType: "text",
        sortAccessor: (l) => l.godownName ?? "Primary",
        cell: (level) => (
          <span className="text-muted-foreground">
            {level.godownName ?? "Primary"}
          </span>
        ),
      });
    }
    cols.push(
      {
        id: "quantity",
        header: "Quantity",
        align: "right",
        sortType: "number",
        sortAccessor: (l) => l.quantity,
        cell: (level) => (
          <Quantity
            decimals={4}
            showUnit
            unit={level.unitSymbol ?? undefined}
            value={level.quantity}
          />
        ),
      },
      {
        id: "valuationRate",
        header: "Average rate",
        align: "right",
        sortType: "money",
        sortAccessor: (l) => l.valuationRate,
        cell: (level) => <Money value={level.valuationRate} tabular />,
      },
      {
        id: "value",
        header: "Value",
        align: "right",
        sortType: "money",
        sortAccessor: (l) => l.value,
        totalAccessor: (l) => {
          const v = new Decimal(l.value || "0");
          return v.isNegative() ? "0" : v.toFixed(2);
        },
        cell: (level) => {
          const v = new Decimal(level.value || "0");
          if (v.isNegative()) {
            return (
              <Badge
                variant="destructive"
                size="sm"
                data-testid="negative-stock-value-chip"
                className="text-xs font-semibold"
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
      },
    );
    return cols;
  }, [splitByGodown]);

  const totalValue = view.levels.reduce(
    (sum, level) => sum.plus(level.value),
    new Decimal(0),
  );

  const stockItems = view.items.filter((item) => item.isActive);
  const inStockCount = view.levels.filter((l) =>
    new Decimal(l.quantity).greaterThan(0),
  ).length;
  const lowStockCount = view.lowStock.length;
  const outOfStockCount = Math.max(0, view.items.length - inStockCount);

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
    if (id === "godowns") {
      router.push("/stock?split=1");
    } else if (id === "overview") {
      router.push("/stock?split=0");
    }
  }

  function savePolicy(policy: NegativeStockPolicy) {
    startTransition(async () => {
      const result = await setNegativeStockAction(policy);
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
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
            Stock valued at <Money value={totalValue.toFixed(2)} tabular />{" "}
            across {view.levels.length}{" "}
            {view.levels.length === 1 ? "line" : "lines"}. Books balance{" "}
            <Money value={view.reconcile.ledgerBalance} tabular />
            {view.reconcile.isBalanced
              ? "."
              : ` (difference: ${view.reconcile.difference}).`}
          </span>
        </div>

        {canWrite && (
          <div className="flex items-center gap-2">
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
              variant="outline"
              className="h-9"
              disabled={stockItems.length === 0}
              onClick={() => setTransferOpen(true)}
            >
              Transfer
            </Button>
          </div>
        )}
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
                className="font-normal"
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
                  />
                  )
                </span>
              </Badge>
            ))}
          </div>
        </section>
      )}

      {/* Tabs */}
      <SavedViewTabs
        value={activeTab}
        tabs={tabs}
        onValueChange={handleTabChange}
        storageKey="stock"
      />

      <DataToolbar
        search={search}
        onSearchChange={setSearch}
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

      {/* Tab contents */}
      {activeTab === "low_stock" ? (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="text-th">Item</TableHead>
                <TableHead className="text-th text-end">In stock</TableHead>
                <TableHead className="text-th text-end">
                  Reorder level
                </TableHead>
                <TableHead className="text-th text-end">
                  Suggested order
                </TableHead>
                <TableHead className="text-th text-end">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {view.lowStock.map((row) => {
                const inStock = new Decimal(row.quantity);
                const reorder = row.reorderLevel
                  ? new Decimal(row.reorderLevel)
                  : null;
                const suggested = reorder
                  ? Decimal.max(0, reorder.minus(inStock))
                  : new Decimal(0);
                return (
                  <TableRow
                    key={row.stockItemId}
                    className="h-10 hover:bg-muted/30"
                  >
                    <TableCell className="text-table font-medium">
                      <Link
                        className="hover:underline"
                        href={`/items/${row.stockItemId}`}
                      >
                        {row.stockItemName}
                      </Link>
                    </TableCell>
                    <TableCell className="text-end text-table tabular-nums">
                      <Quantity
                        decimals={4}
                        showUnit
                        unit={row.unitSymbol ?? undefined}
                        value={row.quantity}
                      />
                    </TableCell>
                    <TableCell className="text-end text-table tabular-nums">
                      {row.reorderLevel ? (
                        <Quantity
                          decimals={4}
                          showUnit
                          unit={row.unitSymbol ?? undefined}
                          value={row.reorderLevel}
                        />
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-end text-table tabular-nums">
                      {suggested.greaterThan(0) ? (
                        <Quantity
                          decimals={4}
                          showUnit
                          unit={row.unitSymbol ?? undefined}
                          value={suggested.toString()}
                        />
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-end">
                      <Button
                        size="xs"
                        variant="outline"
                        render={<Link href={`/vouchers/new?type=purchases&item=${row.stockItemId}`} />}
                        className="h-8 text-xs"
                      >
                        Record purchase
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {view.lowStock.length === 0 && (
                <TableRow>
                  <TableCell
                    className="text-table text-muted-foreground py-8 text-center"
                    colSpan={5}
                  >
                    No items below reorder level. All inventory levels are
                    adequate.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      ) : (
        <DataTable
          data={filteredLevels}
          columns={levelColumns}
          keyExtractor={(level) =>
            `${level.stockItemId}:${level.godownId ?? "primary"}`
          }
          density={density}
          sorts={sorts}
          onSortsChange={setSorts}
          hasActiveFilters={
            Boolean(search.trim()) || activeFilters.length > 0
          }
          onClearFilters={() => {
            setSearch("");
            setActiveFilters([]);
          }}
          emptyState="Nothing in stock. Record a purchase or set opening stock on an item to see levels here."
        />
      )}

      {/* Negative stock setting */}
      {canWrite && (
        <div className="flex items-center gap-3 text-xs text-muted-foreground pt-2">
          <Label
            htmlFor="negative-stock"
            className="text-xs text-muted-foreground"
          >
            Negative stock
          </Label>
          <Select
            items={POLICIES}
            value={view.config.negativeStock}
            onValueChange={(value) =>
              value && savePolicy(value as NegativeStockPolicy)
            }
          >
            <SelectTrigger className="h-7 w-auto text-xs" id="negative-stock">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {POLICIES.map((policy) => (
                <SelectItem
                  key={policy.value}
                  value={policy.value}
                  className="text-xs"
                >
                  {policy.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
      )}

      {/* Movement Dialogs */}
      <MovementDialog
        godowns={view.godowns}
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
      <MovementDialog
        godowns={view.godowns}
        isPending={isPending}
        items={stockItems}
        open={transferOpen}
        onError={setError}
        onOpenChange={setTransferOpen}
        startTransition={startTransition}
        title="Transfer stock"
        description="Stock moves at the source godown’s average rate, so total inventory value does not change."
      />
    </div>
  );
}

/** One dialog for both stock operations: item, godown(s), quantity, date. */
function MovementDialog({
  askCount = false,
  description,
  godowns,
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
          })
        : await transferStockAction({
            date: date as IsoDate,
            fromGodownId: fromGodown,
            quantity,
            stockItemId: itemId,
            toGodownId: toGodown,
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
          </div>
        </div>
        <DialogFooter>
          <Button
            size="sm"
            variant="outline"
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
