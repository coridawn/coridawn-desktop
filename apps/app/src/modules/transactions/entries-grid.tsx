"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Menu,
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
  DataTable,
  type DataTableColumn,
} from "@indisoftpro/ui/components/patterns/data-table";
import { DataToolbar } from "@indisoftpro/ui/components/patterns/data-toolbar";
import {
  SavedViewTabs,
  type SavedViewTabItem,
} from "@indisoftpro/ui/components/patterns/saved-view-tabs";
import { StatusChip } from "@indisoftpro/ui/components/patterns/status-chip";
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
import { ENTRY_FLOWS } from "@indisoftpro/services/transactions/flows";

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
};

export interface EntriesGridProps {
  rows: EntryRow[];
  error?: string | null;
}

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

export function EntriesGrid({ rows, error }: EntriesGridProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();
  const initialTypeParam = searchParams?.get("type");
  const initialTab =
    initialTypeParam === "sales"
      ? "sales"
      : initialTypeParam === "purchases" || initialTypeParam === "purchase"
        ? "purchase"
        : "all";

  const [activeTab, setActiveTab] = useState(initialTab);
  const [search, setSearch] = useState(searchParams?.get("q") ?? "");
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [sorts, setSorts] = useState<SortSpec[]>([]);
  const [hiddenColumnIds, setHiddenColumnIds] = useState<string[]>([]);
  const [columnOrder, setColumnOrder] = useState<string[]>([
    "voucherNumber",
    "date",
    "voucherType",
    "partyName",
    "narration",
    "totalAmount",
    "status",
    "actions",
  ]);
  const [density, setDensity] = useState<"comfortable" | "compact">(
    "comfortable",
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const draftCount = useMemo(
    () => rows.filter((r) => r.status === "draft").length,
    [rows],
  );

  const tabs: SavedViewTabItem[] = useMemo(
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

  const filterFields = useMemo<FilterFieldDef[]>(() => {
    const uniqueParties = Array.from(
      new Set(rows.map((r) => r.partyName).filter((p): p is string => Boolean(p))),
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
  }, [rows, activeTab, search, activeFilters, filterFields]);

  const downloadExport = (subset?: EntryRow[], ext: "csv" | "xls" = "csv") => {
    const targetRows = subset ?? filteredRows;
    const headers = ["Number", "Date", "Type", "Party", "Note", "Amount", "Status"];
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

  const columns = useMemo<DataTableColumn<EntryRow>[]>(
    () => [
      {
        id: "voucherNumber",
        header: "Number",
        pinned: "left",
        sortType: "text",
        sortAccessor: (r) => r.voucherNumber,
        cell: (row) => (
          <Link
            href={`/vouchers/${row.id}`}
            className="font-medium text-foreground hover:underline"
          >
            {row.voucherNumber}
          </Link>
        ),
      },
      {
        id: "date",
        header: "Date",
        sortType: "date",
        sortAccessor: (r) => r.date,
        cell: (row) => <DateText value={row.date} />,
      },
      {
        id: "voucherType",
        header: "Type",
        sortType: "enum",
        sortAccessor: (r) => TYPE_LABELS[r.voucherType] ?? r.voucherType,
        cell: (row) => (
          <span className="text-sm">
            {TYPE_LABELS[row.voucherType] ?? row.voucherType}
          </span>
        ),
      },
      {
        id: "partyName",
        header: "Party",
        sortType: "text",
        sortAccessor: (r) => r.partyName ?? "",
        cell: (row) => (
          <span className="truncate max-w-[200px] block">
            {row.partyName ?? "—"}
          </span>
        ),
      },
      {
        id: "narration",
        header: "Note",
        sortType: "text",
        sortAccessor: (r) => r.narration ?? r.referenceNo ?? "",
        cell: (row) => (
          <span className="text-muted-foreground truncate max-w-[240px] block">
            {row.narration ?? row.referenceNo ?? "—"}
          </span>
        ),
      },
      {
        id: "totalAmount",
        header: "Amount",
        align: "right",
        sortType: "money",
        sortAccessor: (r) => r.totalAmount,
        totalAccessor: (r) => r.totalAmount,
        cell: (row) => <Money value={row.totalAmount} />,
      },
      {
        id: "status",
        header: "Status",
        sortType: "status",
        sortAccessor: (r) => r.status,
        cell: (row) => {
          const statusTitle =
            row.status === "posted"
              ? "Posted"
              : row.status === "draft"
                ? "Draft"
                : row.status === "reversed"
                  ? "Cancelled"
                  : "Draft";
          return <StatusChip status={statusTitle} size="sm" />;
        },
      },
      {
        id: "actions",
        header: "",
        align: "right",
        width: "60px",
        sortable: false,
        pinned: "right",
        cell: (row) => (
          <Button
            variant="ghost"
            size="icon-xs"
            render={<Link href={`/vouchers/${row.id}`} />}
            aria-label="View entry"
          >
            <EyeIcon
              className="size-3.5 text-muted-foreground"
              aria-hidden="true"
            />
          </Button>
        ),
      },
    ],
    [],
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

  const columnOptions = useMemo(() => {
    const labels: Record<string, string> = {
      voucherNumber: "Number",
      date: "Date",
      voucherType: "Type",
      partyName: "Party",
      narration: "Note",
      totalAmount: "Amount",
      status: "Status",
    };
    return columnOrder
      .filter((id) => id !== "actions")
      .map((id) => ({
        id,
        label: labels[id] ?? id,
        visible: !hiddenColumnIds.includes(id),
        pinned: id === "voucherNumber",
      }));
  }, [columnOrder, hiddenColumnIds]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    activeFilters.length > 0 ||
    activeTab !== "all";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-title font-semibold tracking-tight text-foreground">
            Entries
          </h1>
          <p className="text-meta text-muted-foreground mt-1">
            Every sale, purchase, receipt, payment and transfer you have
            recorded.
          </p>
        </div>
        <AddEntryMenu />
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
          onValueChange={setActiveTab}
          storageKey="entries"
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
          columnOptions={columnOptions}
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
              "voucherNumber",
              "date",
              "voucherType",
              "partyName",
              "narration",
              "totalAmount",
              "status",
              "actions",
            ]);
          }}
          density={density}
          onDensityChange={setDensity}
          onExportCsv={() => downloadExport(undefined, "csv")}
          onExportExcel={() => downloadExport(undefined, "xls")}
        />

        <DataTable
          ariaLabel="Accounting entries"
          data={filteredRows}
          columns={columns}
          keyExtractor={(row) => row.id}
          density={density}
          sorts={sorts}
          onSortsChange={setSorts}
          hiddenColumnIds={hiddenColumnIds}
          columnOrder={columnOrder}
          selectedIds={selectedIds}
          onSelectedIdsChange={setSelectedIds}
          onRowClick={(row) => router.push(`/vouchers/${row.id}`)}
          hasActiveFilters={hasActiveFilters}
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
                    downloadExport(
                      filteredRows.filter((r) => selectedIds.includes(r.id)),
                      "csv",
                    )
                  }
                  className="rounded-full"
                >
                  <DownloadIcon className="size-3.5" />
                  <span>Export selected ({selectedIds.length})</span>
                </Button>
                <span className="text-xs text-muted-foreground font-medium">
                  {selectedIds.length}{" "}
                  {selectedIds.length === 1 ? "entry" : "entries"} selected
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
          }
        />
      </div>
    </div>
  );
}

/**
 * The Add menu. Commands are the same eight flows the command palette uses.
 */
function AddEntryMenu() {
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
        {ENTRY_FLOWS.map((flow, index) => (
          <React.Fragment key={flow.id}>
            {index === 5 && <MenuSeparator />}
            <MenuItem render={<Link href={`/vouchers/new?flow=${flow.id}`} />}>
              <FileTextIcon
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              {flow.label}
            </MenuItem>
          </React.Fragment>
        ))}
      </MenuPopup>
    </Menu>
  );
}
