"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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

export function EntriesGrid({ rows, error }: EntriesGridProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState("all");
  const [search, setSearch] = useState("");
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
      { id: "all", label: "All entries" },
      { id: "sales", label: "Sales" },
      { id: "purchase", label: "Purchases" },
      { id: "receipt", label: "Money in" },
      { id: "payment", label: "Money out" },
      { id: "journal", label: "Adjustments" },
      { id: "draft", label: "Drafts", count: draftCount },
    ],
    [draftCount],
  );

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

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (r) =>
          r.voucherNumber.toLowerCase().includes(q) ||
          (r.partyName && r.partyName.toLowerCase().includes(q)) ||
          (r.narration && r.narration.toLowerCase().includes(q)) ||
          (r.referenceNo && r.referenceNo.toLowerCase().includes(q)),
      );
    }
    return result;
  }, [rows, activeTab, search]);

  const exportCsv = () => {
    const headers = ["Number", "Date", "Type", "Party", "Amount", "Status"];
    const csvRows = filteredRows.map((r) => [
      r.voucherNumber,
      r.date,
      TYPE_LABELS[r.voucherType] ?? r.voucherType,
      `"${(r.partyName ?? "").replace(/"/g, '""')}"`,
      r.totalAmount,
      r.status,
    ]);
    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...csvRows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `entries-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const columns = useMemo<DataTableColumn<EntryRow>[]>(
    () => [
      {
        id: "voucherNumber",
        header: "Number",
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
        cell: (row) => <DateText value={row.date} />,
      },
      {
        id: "voucherType",
        header: "Type",
        cell: (row) => (
          <span className="text-sm">
            {TYPE_LABELS[row.voucherType] ?? row.voucherType}
          </span>
        ),
      },
      {
        id: "partyName",
        header: "Party",
        cell: (row) => (
          <span className="truncate max-w-[200px] block">
            {row.partyName ?? "—"}
          </span>
        ),
      },
      {
        id: "narration",
        header: "Note",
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
        cell: (row) => <Money value={row.totalAmount} />,
      },
      {
        id: "status",
        header: "Status",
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

      <div className="flex flex-col gap-4">
        <SavedViewTabs
          tabs={tabs}
          value={activeTab}
          onValueChange={setActiveTab}
        />

        <DataToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search by number, party, or note..."
          density={density}
          onDensityChange={setDensity}
          onExportCsv={exportCsv}
        />

        <DataTable
          ariaLabel="Accounting entries"
          data={filteredRows}
          columns={columns}
          keyExtractor={(row) => row.id}
          density={density}
          selectedIds={selectedIds}
          onSelectedIdsChange={setSelectedIds}
          bulkActions={
            selectedIds.length > 0 ? (
              <div className="flex items-center gap-2">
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
                  primaryCta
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
