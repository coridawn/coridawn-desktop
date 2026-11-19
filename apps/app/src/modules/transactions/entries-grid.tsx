"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Decimal from "decimal.js";
import {
  useTable,
  type ColumnDef,
  type RowSelectionState,
} from "@tanstack/react-table";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuTrigger,
  MenuPopup,
  MenuItem,
  MenuSeparator,
} from "@indisoftpro/ui/components/ui/menu";
import {
  PlusIcon,
  FileTextIcon,
  ReceiptIcon,
  EyeIcon,
  DownloadIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  getAddEntryMenuItems,
  resolveRouteContext,
  type RouteContext,
} from "@/config/navigation";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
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
  DataGridTableRowSelect,
  DataGridTableRowSelectAll,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { DataGridPagination } from "@indisoftpro/ui/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { DataToolbar } from "@indisoftpro/ui/components/patterns/data-toolbar";
import {
  SavedViewTabs,
  type SavedViewTabItem,
} from "@indisoftpro/ui/components/patterns/saved-view-tabs";
import { EmptyState } from "@indisoftpro/ui/components/patterns/states";
import {
  matchesFilterValue,
  parseSearchQuery,
  serializeFormulaSafeCsv,
  tokenToActiveFilter,
  type ActiveFilter,
  type FilterFieldDef,
  type SortSpec,
} from "@indisoftpro/ui/lib/table-query";
import type { AccountGroupRow } from "@indisoftpro/services/accounts";
import { AccountGroupPicker } from "@/components/patterns/account-group-picker";
import {
  ColumnManager,
  usePersistedTableColumns,
  type ManagedColumnMeta,
} from "@/components/patterns/column-manager";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  compareDecimalValues,
  fromSortingState,
  resolveTableUpdater,
  toSortingState,
  updateSelectedIds,
} from "@/lib/data-grid-state";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";

/** One row of the day book. Money stays a decimal string all the way to the cell. */
export type EntryRow = {
  id: string;
  voucherNumber: string;
  date: string;
  voucherType: string;
  partyName: string | null;
  narration: string | null;
  referenceNo: string | null;
  status: string;
  totalAmount: string;
  groupIds?: string[];
};

export interface EntriesGridProps {
  rows: EntryRow[];
  accountGroups?: AccountGroupRow[];
  error?: string | null;
}

const ENTRIES_TABLE_COLUMNS: ManagedColumnMeta[] = [
  {
    id: "voucherNumber",
    label: "Number",
    defaultVisible: true,
    canHide: false,
    defaultWidth: 140,
  },
  { id: "date", label: "Date", defaultVisible: true, defaultWidth: 120 },
  { id: "voucherType", label: "Type", defaultVisible: true, defaultWidth: 120 },
  { id: "partyName", label: "Party", defaultVisible: true, defaultWidth: 200 },
  {
    id: "referenceNo",
    label: "Reference",
    defaultVisible: false,
    defaultWidth: 140,
  },
  { id: "narration", label: "Note", defaultVisible: true, defaultWidth: 220 },
  {
    id: "totalAmount",
    label: "Amount",
    defaultVisible: true,
    defaultWidth: 140,
  },
  { id: "status", label: "Status", defaultVisible: true, defaultWidth: 110 },
  {
    id: "actions",
    label: "Actions",
    defaultVisible: true,
    canHide: false,
    defaultWidth: 64,
  },
];

const TYPE_LABELS: Record<string, string> = {
  sales: "Sale",
  purchase: "Purchase",
  purchases: "Purchase",
  receipt: "Money in",
  payment: "Money out",
  journal: "Adjustment",
  contra: "Bank transfer",
  credit_note: "Sale return",
  debit_note: "Purchase return",
};

function getEntryFieldValue(row: EntryRow, fieldId: string): unknown {
  switch (fieldId) {
    case "type":
    case "voucherType":
      return row.voucherType;
    case "status":
      return row.status;
    case "party":
    case "partyName":
      return row.partyName ?? "";
    case "amount":
    case "total":
    case "totalAmount":
      return row.totalAmount;
    case "date":
      return row.date;
    case "no":
    case "voucherNumber":
      return row.voucherNumber;
    case "note":
    case "narration":
      return `${row.narration ?? ""} ${row.referenceNo ?? ""}`.trim();
    default:
      return (row as Record<string, unknown>)[fieldId] ?? "";
  }
}

export function EntriesGrid({
  rows,
  accountGroups = [],
  error,
}: EntriesGridProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();
  const initialTypeParam = searchParams?.get("type");
  const tabFromType = (raw: string | null): string => {
    if (raw === "sales") return "sales";
    if (raw === "purchases" || raw === "purchase") return "purchase";
    if (
      raw === "receipt" ||
      raw === "payment" ||
      raw === "journal" ||
      raw === "credit_note" ||
      raw === "debit_note"
    ) {
      return raw;
    }
    return "all";
  };

  const [activeTab, setActiveTab] = useState(() =>
    tabFromType(initialTypeParam),
  );
  useEffect(() => {
    setActiveTab(tabFromType(initialTypeParam));
  }, [initialTypeParam]);

  const routeContext: RouteContext = useMemo(() => {
    const contextType =
      initialTypeParam ??
      (activeTab === "sales"
        ? "sales"
        : activeTab === "purchase"
          ? "purchases"
          : activeTab !== "all" && activeTab !== "draft"
            ? activeTab
            : null);
    return resolveRouteContext("/vouchers", contextType, null);
  }, [initialTypeParam, activeTab]);
  const [search, setSearch] = useState(searchParams?.get("q") ?? "");
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [sorts, setSorts] = useState<SortSpec[]>([]);
  const [groupFilterId, setGroupFilterId] = useState("");
  const [includeSubgroups, setIncludeSubgroups] = useState(true);
  const colMgr = usePersistedTableColumns({
    tableKey: "entries",
    columns: ENTRIES_TABLE_COLUMNS,
  });
  const [density, setDensity] = useState<"comfortable" | "compact">("compact");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useAssistantPageContext({
    pathname: "/vouchers",
    pageTitle:
      activeTab === "sales"
        ? "Sales"
        : activeTab === "purchase"
          ? "Purchases"
          : "All Entries",
    module: "vouchers",
    visibleSummary: {
      viewTab: activeTab,
      visibleEntries: rows.length,
      draftCount: rows.filter((r) => r.status === "draft").length,
      ...(search ? { searchQuery: search } : {}),
    },
  });

  const draftCount = useMemo(
    () => rows.filter((r) => r.status === "draft").length,
    [rows],
  );

  const builtInTabs: SavedViewTabItem[] = useMemo(
    () => [
      { id: "all", label: "All entries", count: rows.length },
      { id: "sales", label: "Sales" },
      { id: "purchase", label: "Purchases" },
      { id: "receipt", label: "Money in" },
      { id: "payment", label: "Money out" },
      { id: "journal", label: "Adjustments" },
      { id: "draft", label: "Drafts", count: draftCount },
    ],
    [rows.length, draftCount],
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

  const groupFilterIds = useMemo(() => {
    if (!groupFilterId) return null;
    if (!includeSubgroups) return new Set([groupFilterId]);
    const allowed = new Set<string>([groupFilterId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const g of accountGroups) {
        if (g.parentId && allowed.has(g.parentId) && !allowed.has(g.id)) {
          allowed.add(g.id);
          grew = true;
        }
      }
    }
    return allowed;
  }, [accountGroups, groupFilterId, includeSubgroups]);

  const filterFields = useMemo<FilterFieldDef[]>(() => {
    const uniqueParties = Array.from(
      new Set(
        rows.map((r) => r.partyName).filter((p): p is string => Boolean(p)),
      ),
    ).sort();

    return [
      {
        id: "type",
        label: "Type",
        type: "enum",
        options: [
          { value: "sales", label: "Sale" },
          { value: "purchase", label: "Purchase" },
          { value: "receipt", label: "Money in" },
          { value: "payment", label: "Money out" },
          { value: "journal", label: "Adjustment" },
          { value: "contra", label: "Bank transfer" },
          { value: "credit_note", label: "Sale return" },
          { value: "debit_note", label: "Purchase return" },
        ],
      },
      {
        id: "status",
        label: "Status",
        type: "status",
        options: [
          { value: "posted", label: "Posted" },
          { value: "draft", label: "Draft" },
          { value: "reversed", label: "Cancelled" },
        ],
      },
      {
        id: "party",
        label: "Party",
        type: "party",
        options: uniqueParties.map((p) => ({ value: p, label: p })),
      },
      {
        id: "amount",
        label: "Amount",
        type: "money",
      },
      {
        id: "date",
        label: "Date",
        type: "date",
      },
      {
        id: "no",
        label: "Number",
        type: "text",
      },
      {
        id: "note",
        label: "Note / Reference",
        type: "text",
      },
    ];
  }, [rows]);

  const filteredRows = useMemo(() => {
    let result = rows;
    if (groupFilterIds) {
      result = result.filter((r) =>
        (r.groupIds ?? []).some((gid) => groupFilterIds.has(gid)),
      );
    }
    if (activeTab === "draft") {
      result = result.filter((r) => r.status === "draft");
    } else if (activeTab === "sales") {
      result = result.filter((r) => r.voucherType === "sales");
    } else if (activeTab === "purchase") {
      result = result.filter(
        (r) => r.voucherType === "purchase" || r.voucherType === "purchases",
      );
    } else if (activeTab === "receipt") {
      result = result.filter((r) => r.voucherType === "receipt");
    } else if (activeTab === "payment") {
      result = result.filter((r) => r.voucherType === "payment");
    } else if (activeTab === "journal") {
      result = result.filter((r) => r.voucherType === "journal");
    } else if (activeTab === "credit_note") {
      result = result.filter((r) => r.voucherType === "credit_note");
    } else if (activeTab === "debit_note") {
      result = result.filter((r) => r.voucherType === "debit_note");
    }

    const parsed = parseSearchQuery(search);
    const allFilters: ActiveFilter[] = [
      ...activeFilters,
      ...parsed.tokens.map(tokenToActiveFilter),
    ];

    if (allFilters.length > 0) {
      result = result.filter((row) =>
        allFilters.every((f) => {
          const def = filterFields.find((d) => d.id === f.fieldId);
          const val = getEntryFieldValue(row, f.fieldId);
          return matchesFilterValue(val, f, def?.type ?? "text");
        }),
      );
    }

    if (parsed.freeText) {
      const q = parsed.freeText.toLowerCase();
      result = result.filter(
        (r) =>
          r.voucherNumber.toLowerCase().includes(q) ||
          (r.partyName && r.partyName.toLowerCase().includes(q)) ||
          (r.narration && r.narration.toLowerCase().includes(q)) ||
          (r.referenceNo && r.referenceNo.toLowerCase().includes(q)) ||
          (TYPE_LABELS[r.voucherType] ?? r.voucherType)
            .toLowerCase()
            .includes(q),
      );
    }
    return result;
  }, [rows, groupFilterIds, activeTab, search, activeFilters, filterFields]);

  const downloadExport = (subset?: EntryRow[], ext: "csv" | "xls" = "csv") => {
    const targetRows = subset ?? filteredRows;
    const headers = [
      "Number",
      "Date",
      "Type",
      "Party",
      "Note",
      "Amount",
      "Status",
    ];
    const dataMatrix = targetRows.map((r) => [
      r.voucherNumber,
      r.date,
      TYPE_LABELS[r.voucherType] ?? r.voucherType,
      r.partyName ?? "",
      r.narration ?? r.referenceNo ?? "",
      r.totalAmount,
      r.status,
    ]);
    const csvContent = serializeFormulaSafeCsv(headers, dataMatrix);
    const blob = new Blob([csvContent], {
      type:
        ext === "xls"
          ? "application/vnd.ms-excel;charset=utf-8"
          : "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `entries-${new Date().toISOString().slice(0, 10)}.${ext === "xls" ? "csv" : "csv"}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const columns = useMemo<ColumnDef<DataGridFeatures, EntryRow, unknown>[]>(
    () => [
      {
        id: "__select",
        header: () => <DataGridTableRowSelectAll />,
        cell: ({ row }) => <DataGridTableRowSelect row={row} />,
        enableSorting: false,
        enableHiding: false,
        enablePinning: false,
        size: 40,
      },
      {
        id: "voucherNumber",
        accessorFn: (row) => row.voucherNumber,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Number" visibility />
        ),
        cell: ({ row }) => (
          <Link
            href={`/vouchers/${row.original.id}`}
            className="font-medium text-foreground hover:underline"
          >
            {row.original.voucherNumber}
          </Link>
        ),
        sortFn: "alphanumeric",
        enablePinning: true,
        meta: { headerTitle: "Number" },
      },
      {
        id: "date",
        accessorFn: (row) => row.date,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Date" visibility />
        ),
        cell: ({ row }) => <DateText value={row.original.date} />,
        sortFn: "datetime",
        meta: { headerTitle: "Date" },
      },
      {
        id: "voucherType",
        accessorFn: (row) => TYPE_LABELS[row.voucherType] ?? row.voucherType,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Type" visibility />
        ),
        cell: ({ row }) => (
          <span className="text-sm">
            {TYPE_LABELS[row.original.voucherType] ?? row.original.voucherType}
          </span>
        ),
        sortFn: "alphanumeric",
        meta: { headerTitle: "Type" },
      },
      {
        id: "partyName",
        accessorFn: (row) => row.partyName ?? "",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Party" visibility />
        ),
        cell: ({ row }) => (
          <span className="truncate max-w-50 block">
            {row.original.partyName ?? "—"}
          </span>
        ),
        sortFn: "alphanumeric",
        meta: { headerTitle: "Party" },
      },
      {
        id: "referenceNo",
        accessorFn: (row) => row.referenceNo ?? "",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Reference" visibility />
        ),
        cell: ({ row }) => (
          <span className="text-muted-foreground truncate max-w-40 block">
            {row.original.referenceNo || "-"}
          </span>
        ),
        size: colMgr.columnSizing.referenceNo ?? 140,
        sortFn: "alphanumeric",
        meta: { headerTitle: "Reference" },
      },
      {
        id: "narration",
        accessorFn: (row) => row.narration ?? row.referenceNo ?? "",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Note" visibility />
        ),
        cell: ({ row }) => (
          <span className="text-muted-foreground truncate max-w-60 block">
            {row.original.narration ?? row.original.referenceNo ?? "—"}
          </span>
        ),
        sortFn: "alphanumeric",
        meta: { headerTitle: "Note" },
      },
      {
        id: "totalAmount",
        accessorFn: (row) => row.totalAmount,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Amount" visibility />
        ),
        cell: ({ row }) => <Money value={row.original.totalAmount} />,
        sortFn: compareDecimalValues,
        meta: {
          headerTitle: "Amount",
          headerClassName: "text-right tabular-nums",
          cellClassName: "text-right tabular-nums",
        },
      },
      {
        id: "status",
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Status" visibility />
        ),
        cell: ({ row }) => {
          const statusTitle =
            row.original.status === "posted"
              ? "Posted"
              : row.original.status === "draft"
                ? "Draft"
                : row.original.status === "reversed"
                  ? "Cancelled"
                  : "Draft";
          return (
            <Badge
              variant={
                statusTitle === "Posted"
                  ? "success-light"
                  : statusTitle === "Cancelled"
                    ? "destructive-light"
                    : "secondary"
              }
            >
              {statusTitle}
            </Badge>
          );
        },
        sortFn: "alphanumeric",
        meta: { headerTitle: "Status" },
      },
      {
        id: "actions",
        header: () => null,
        enableSorting: false,
        enableHiding: false,
        enablePinning: true,
        size: 60,
        cell: ({ row }) => (
          <Button
            variant="ghost"
            size="icon-xs"
            render={<Link href={`/vouchers/${row.original.id}`} />}
            aria-label="View entry"
          >
            <EyeIcon
              className="size-3.5 text-muted-foreground"
              aria-hidden="true"
            />
          </Button>
        ),
        meta: { headerTitle: "Actions" },
      },
    ],
    [colMgr.columnSizing],
  );

  const sorting = toSortingState(sorts);
  const rowSelection: RowSelectionState = Object.fromEntries(
    selectedIds.map((id) => [id, true]),
  );
  const table = useTable({
    features: dataGridFeatures,
    data: filteredRows,
    columns,
    getRowId: (row) => row.id,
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
    },
    onSortingChange: (updater) =>
      setSorts(fromSortingState(resolveTableUpdater(updater, sorting))),
    onRowSelectionChange: (updater) =>
      setSelectedIds(
        updateSelectedIds(
          updater,
          selectedIds,
          new Set(filteredRows.map((row) => row.id)),
        ),
      ),
    onColumnOrderChange: (updater) => {
      const next = resolveTableUpdater(updater, [
        "__select",
        ...colMgr.columnOrder,
      ]);
      colMgr.setState({
        ...colMgr.state,
        columnOrder: next.filter((id) => id !== "__select"),
      });
    },
    onColumnSizingChange: (updater) => {
      const next = resolveTableUpdater(updater, colMgr.columnSizing);
      colMgr.setState({ ...colMgr.state, columnWidths: next });
    },
  });
  const visibleRows = table.getRowModel().rows.map((row) => row.original);
  // D-02: Only aggregate amount column when viewing a homogeneous single voucher type
  const distinctTypes = new Set(visibleRows.map((r) => r.voucherType));
  const canAggregateAmount =
    (activeTab !== "all" && activeTab !== "drafts") || distinctTypes.size <= 1;
  const totalAmount = visibleRows.reduce(
    (total, row) => total.plus(row.totalAmount),
    new Decimal(0),
  );

  const sortableColumns = useMemo(
    () => [
      { id: "voucherNumber", label: "Number" },
      { id: "date", label: "Date" },
      { id: "voucherType", label: "Type" },
      { id: "partyName", label: "Party" },
      { id: "totalAmount", label: "Amount" },
      { id: "status", label: "Status" },
    ],
    [],
  );

  const hasActiveFilters =
    Boolean(search.trim()) ||
    activeFilters.length > 0 ||
    activeTab !== "all" ||
    Boolean(groupFilterId);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-title font-semibold tracking-tight text-foreground">
            {routeContext === "sales"
              ? initialTypeParam === "credit_note"
                ? "Credit notes"
                : initialTypeParam === "receipt"
                  ? "Payment receipts"
                  : "Sales"
              : routeContext === "purchases"
                ? initialTypeParam === "debit_note"
                  ? "Debit notes"
                  : initialTypeParam === "payment"
                    ? "Supplier payments"
                    : "Purchases"
                : "All entries"}
          </h1>
          <p className="text-meta text-muted-foreground mt-1">
            {routeContext === "sales"
              ? "Sales invoices, credit notes and customer payment receipts."
              : routeContext === "purchases"
                ? "Supplier bills, debit notes, purchase orders and goods receipts."
                : "Every sale, purchase, receipt, payment and transfer you have recorded."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {routeContext !== "sales" && (
            <>
              <Button
                size="sm"
                variant="outline"
                render={<Link href="/purchases/orders" />}
              >
                Purchase orders
              </Button>
              <Button
                size="sm"
                variant="outline"
                render={<Link href="/purchases/grn" />}
              >
                GRNs
              </Button>
            </>
          )}
          <AddEntryMenu context={routeContext} />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
          <Button
            className="ms-2"
            onClick={() => startTransition(() => router.refresh())}
            size="xs"
            variant="ghost"
          >
            Try again
          </Button>
        </p>
      )}

      <div className="flex flex-col gap-3">
        <SavedViewTabs
          tabs={tabs}
          value={activeTab}
          onValueChange={(nextId) => {
            setActiveTab(nextId);
            const applied = colMgr.applyView(nextId);
            if (applied) {
              if (applied.groupId !== undefined) {
                setGroupFilterId(applied.groupId ?? "");
              }
              if (applied.includeSubgroups !== undefined) {
                setIncludeSubgroups(applied.includeSubgroups);
              }
              if (applied.search !== undefined) {
                setSearch(applied.search);
              }
            }
          }}
          onSaveView={(name) => {
            const created = colMgr.saveView(name, {
              groupId: groupFilterId || null,
              includeSubgroups,
              search,
            });
            setActiveTab(created.id);
          }}
          onRenameView={(id, newName) => colMgr.renameView(id, newName)}
          onDeleteView={(id) => colMgr.deleteView(id)}
        />

        <DataToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search or type party:, amount:>10000, date:this-month, is:draft..."
          filterFields={filterFields}
          activeFilters={activeFilters}
          onFiltersChange={setActiveFilters}
          sortableColumns={sortableColumns}
          sorts={sorts}
          onSortsChange={setSorts}
          density={density}
          onDensityChange={setDensity}
          onExportCsv={() => downloadExport(undefined, "csv")}
          onExportExcel={() => downloadExport(undefined, "xls")}
        >
          <div className="flex flex-wrap items-center gap-2">
            {accountGroups.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-56">
                  <AccountGroupPicker
                    groups={accountGroups}
                    value={groupFilterId}
                    allowAllOption
                    allOptionLabel="All account groups"
                    allowCreateGroup={false}
                    ariaLabel="Filter entries by account group"
                    onValueChange={(id) => setGroupFilterId(id)}
                  />
                </div>
                {groupFilterId && (
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                    <Switch
                      aria-label="Include sub-groups"
                      checked={includeSubgroups}
                      onCheckedChange={(checked) =>
                        setIncludeSubgroups(Boolean(checked))
                      }
                    />
                    <span>Include sub-groups</span>
                  </label>
                )}
              </div>
            )}
            <ColumnManager
              columns={ENTRIES_TABLE_COLUMNS}
              state={colMgr.state}
              onChange={colMgr.setState}
              onReset={colMgr.resetToDefault}
              isSaving={colMgr.isSaving}
            />
          </div>
        </DataToolbar>

        <div
          role="region"
          aria-label="Accounting entries"
          className="space-y-0 overflow-hidden rounded-xl border border-border bg-card"
        >
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/40 px-4 py-2">
              <span className="text-xs font-medium text-foreground">
                {selectedIds.length}{" "}
                {selectedIds.length === 1 ? "entry" : "entries"} selected
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    downloadExport(
                      filteredRows.filter((row) =>
                        selectedIds.includes(row.id),
                      ),
                      "csv",
                    )
                  }
                >
                  <DownloadIcon className="size-3.5" />
                  <span>Export selected ({selectedIds.length})</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelectedIds([])}
                >
                  Clear
                </Button>
              </div>
            </div>
          )}
          <DataGrid
            table={table}
            recordCount={filteredRows.length}
            onRowClick={(row) => router.push(`/vouchers/${row.id}`)}
            emptyMessage={
              hasActiveFilters ? (
                <div className="flex flex-col items-center justify-center gap-2">
                  <p className="text-sm font-medium text-foreground">
                    No entries match your active filters or search.
                  </p>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      setSearch("");
                      setActiveFilters([]);
                      setActiveTab("all");
                      setGroupFilterId("");
                    }}
                  >
                    Clear filters
                  </Button>
                </div>
              ) : (
                <EmptyState
                  icon={ReceiptIcon}
                  title="Nothing recorded yet"
                  description="Add a sale or a payment and it appears here, posted through the accounting kernel."
                  primaryAction={
                    <Button
                      render={<Link href="/vouchers/new?type=sales" />}
                      size="default"
                      variant="secondary"
                    >
                      Add sale
                    </Button>
                  }
                />
              )
            }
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
                <DataGridTable
                  footerContent={
                    visibleRows.length > 0 ? (
                      <DataGridTableFootRow>
                        {table.getVisibleLeafColumns().map((column, index) => (
                          <DataGridTableFootRowCell
                            key={column.id}
                            className={
                              column.id === "totalAmount"
                                ? "text-right tabular-nums"
                                : undefined
                            }
                          >
                            {column.id === "totalAmount" ? (
                              canAggregateAmount ? (
                                <Money value={totalAmount.toFixed(2)} tabular />
                              ) : (
                                <span className="text-xs font-normal text-muted-foreground">
                                  Mixed types
                                </span>
                              )
                            ) : column.id === "voucherNumber" ||
                              (index === 0 && column.id !== "__select") ? (
                              `Total (${visibleRows.length} ${
                                visibleRows.length === 1 ? "row" : "rows"
                              })`
                            ) : null}
                          </DataGridTableFootRowCell>
                        ))}
                      </DataGridTableFootRow>
                    ) : undefined
                  }
                />
              </DataGridScrollArea>
            </DataGridContainer>

            <div className="border-t border-border px-3.5">
              <DataGridPagination />
            </div>
          </DataGrid>
        </div>
      </div>
    </div>
  );
}

/**
 * The contextual Add menu driven from src/config/navigation.ts.
 */
function AddEntryMenu({ context }: { context: RouteContext }) {
  const items = getAddEntryMenuItems(context);
  const salesItems = items.filter((i) => i.group === "sales");
  const purchaseItems = items.filter((i) => i.group === "purchases");
  const accountingItems = items.filter((i) => i.group === "accounting");

  return (
    <Menu>
      <MenuTrigger
        render={
          <Button primaryCta size="default" className="gap-1.5">
            <PlusIcon className="size-4" aria-hidden="true" />
            Add entry
          </Button>
        }
      />
      <MenuPopup align="end" className="w-64">
        {context !== "all" ? (
          items.map((item) => (
            <MenuItem key={item.id} render={<Link href={item.href} />}>
              <FileTextIcon
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              {item.label}
            </MenuItem>
          ))
        ) : (
          <>
            <MenuGroup>
              <MenuGroupLabel>Sales</MenuGroupLabel>
              {salesItems.map((item) => (
                <MenuItem key={item.id} render={<Link href={item.href} />}>
                  <FileTextIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {item.label}
                </MenuItem>
              ))}
            </MenuGroup>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>Purchases</MenuGroupLabel>
              {purchaseItems.map((item) => (
                <MenuItem key={item.id} render={<Link href={item.href} />}>
                  <FileTextIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {item.label}
                </MenuItem>
              ))}
            </MenuGroup>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>Accounting</MenuGroupLabel>
              {accountingItems.map((item) => (
                <MenuItem key={item.id} render={<Link href={item.href} />}>
                  <FileTextIcon
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {item.label}
                </MenuItem>
              ))}
            </MenuGroup>
          </>
        )}
      </MenuPopup>
    </Menu>
  );
}
