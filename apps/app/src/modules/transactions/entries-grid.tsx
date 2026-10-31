"use client";

import React, { useMemo, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDate, formatINR } from "@indisoftpro/i18n";
import {
  DataGrid,
  type DataGridColumnDef,
} from "@indisoftpro/ui/components/data-grid";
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
  SearchIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { EmptyScene } from "@/components/patterns/empty-scene";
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

const TYPE_LABELS = [
  { value: "sales", label: "Sales" },
  { value: "purchase", label: "Purchase" },
  { value: "receipt", label: "Receipt" },
  { value: "payment", label: "Payment" },
  { value: "journal", label: "Journal" },
  { value: "contra", label: "Contra" },
  { value: "credit_note", label: "Credit note" },
  { value: "debit_note", label: "Debit note" },
];

export function EntriesGrid({ rows, error }: EntriesGridProps) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();

  const columns = useMemo<DataGridColumnDef<EntryRow>[]>(
    () => [
      {
        id: "voucherNumber",
        accessorKey: "voucherNumber",
        header: "Voucher",
        label: "Voucher",
        dataType: "documentNumber",
        pinnable: true,
      },
      {
        id: "date",
        accessorKey: "date",
        header: "Date",
        label: "Date",
        dataType: "date",
        cell: ({ row }) => formatDate(row.original.date),
      },
      {
        id: "voucherType",
        accessorKey: "voucherType",
        header: "Type",
        label: "Type",
        dataType: "enum",
        enumValues: TYPE_LABELS,
        cell: ({ row }) =>
          TYPE_LABELS.find((t) => t.value === row.original.voucherType)
            ?.label ?? row.original.voucherType,
      },
      {
        id: "partyName",
        accessorKey: "partyName",
        header: "Party",
        label: "Party",
        dataType: "text",
        cell: ({ row }) => row.original.partyName ?? "—",
      },
      {
        id: "narration",
        accessorKey: "narration",
        header: "Narration",
        label: "Narration",
        dataType: "text",
        cell: ({ row }) =>
          row.original.narration ?? row.original.referenceNo ?? "—",
      },
      {
        id: "totalAmount",
        accessorKey: "totalAmount",
        header: "Amount",
        label: "Amount",
        dataType: "currency",
        cellType: "money",
        rightAlign: true,
        tabularNums: true,
        aggregate: "sum",
        cell: ({ row }) => formatINR(row.original.totalAmount),
      },
      {
        id: "status",
        accessorKey: "status",
        header: "Status",
        label: "Status",
        dataType: "status",
        cellType: "status",
        statusVariants: {
          posted: "success",
          draft: "warning",
          reversed: "destructive",
          amended: "secondary",
        },
      },
    ],
    [],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Entries
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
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

      <DataGrid
        data={rows}
        columns={columns}
        loading={busy}
        ariaLabel="Accounting entries"
        enableGlobalSearch
        enableColumnFilters
        enableColumnVisibility
        enableExport
        exportFileName="entries"
        showFilterBar
        showToolbar
        showPagination
        enablePagination
        initialSorting={[
          { id: "date", desc: true },
          { id: "voucherNumber", desc: true },
        ]}
        showTotalCount
        totalCountLoading={busy}
        emptyContent={
          <EmptyScene
            icon={SearchIcon}
            title="Nothing recorded yet"
            description="Add a sale or a payment and it appears here, posted through the accounting kernel."
            action="Add sale"
            actionHref="/vouchers/new?flow=sale"
          />
        }
        renderRowActions={(row) => (
          <Button
            variant="ghost"
            size="sm"
            render={<Link href={`/vouchers/${row.id}`} />}
          >
            {row.status === "draft" ? "Continue" : "View"}
          </Button>
        )}
      />
    </div>
  );
}

/**
 * The Add menu. Commands are the same eight flows the command palette uses, so
 * there is only one place that knows what an entry can be.
 */
function AddEntryMenu() {
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button size="sm" className="gap-1.5">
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
