"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type { GrnStatus, GrnSummary } from "@coridawn/services/procurement";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import { Money } from "@coridawn/ui/components/ui/money";
import { Quantity } from "@coridawn/ui/components/ui/quantity";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import { DataGridTable } from "@coridawn/ui/components/reui/data-grid/data-grid-table";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridPagination } from "@coridawn/ui/components/reui/data-grid/data-grid-pagination";
import { DataToolbar } from "@coridawn/ui/components/patterns/data-toolbar";
import {
  SavedViewTabs,
  type SavedViewTabItem,
} from "@coridawn/ui/components/patterns/saved-view-tabs";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { PackageIcon, PlusIcon } from "@coridawn/ui/components/ui/icons";
import {
  filterRowsByQuery,
  serializeFormulaSafeCsv,
  type ActiveFilter,
  type FilterFieldDef,
  type SortSpec,
} from "@coridawn/ui/lib/table-query";
import {
  compareDecimalValues,
  fromSortingState,
  toSortingState,
} from "@/lib/data-grid-state";
import { RECORD_TABLE_LAYOUT } from "@/lib/record-table-layout";

const GRN_STATUS_VARIANT: Record<
  GrnStatus,
  | "success-light"
  | "warning-light"
  | "info-light"
  | "destructive-light"
  | "secondary"
> = {
  draft: "secondary",
  posted: "info-light",
  partially_billed: "warning-light",
  fully_billed: "success-light",
  cancelled: "destructive-light",
};

const GRN_STATUS_LABEL: Record<GrnStatus, string> = {
  draft: "Draft",
  posted: "Received (unbilled)",
  partially_billed: "Partially billed",
  fully_billed: "Billed",
  cancelled: "Cancelled",
};

export function GrnsGrid({
  rows,
  error,
}: {
  rows: GrnSummary[];
  error?: string | null;
}) {
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);
  const [sorts, setSorts] = useState<SortSpec[]>([]);

  const filterFields = useMemo<FilterFieldDef[]>(
    () => [
      {
        id: "status",
        label: "Status",
        type: "status",
        options: (Object.keys(GRN_STATUS_LABEL) as GrnStatus[]).map((st) => ({
          value: st,
          label: GRN_STATUS_LABEL[st],
        })),
      },
      { id: "grnDate", label: "GRN Date", type: "date" },
      { id: "subtotal", label: "Value", type: "money" },
      { id: "grnNumber", label: "GRN number", type: "text" },
      { id: "poNumber", label: "PO number", type: "text" },
      { id: "supplierName", label: "Supplier", type: "text" },
      { id: "supplierChallanNo", label: "Supplier challan", type: "text" },
    ],
    [],
  );

  const tabs: SavedViewTabItem[] = useMemo(
    () => [
      { id: "all", label: "All GRNs", count: rows.length },
      {
        id: "unbilled",
        label: "Pending billing",
        count: rows.filter(
          (r) => r.status === "posted" || r.status === "partially_billed",
        ).length,
      },
      {
        id: "fully_billed",
        label: "Billed",
        count: rows.filter((r) => r.status === "fully_billed").length,
      },
      {
        id: "cancelled",
        label: "Cancelled",
        count: rows.filter((r) => r.status === "cancelled").length,
      },
    ],
    [rows],
  );

  const filtered = useMemo(() => {
    const tabRows = rows.filter((r) => {
      if (
        tab === "unbilled" &&
        r.status !== "posted" &&
        r.status !== "partially_billed"
      )
        return false;
      if (tab !== "all" && tab !== "unbilled" && r.status !== tab) return false;
      return true;
    });
    return filterRowsByQuery(
      tabRows,
      search,
      filterFields,
      activeFilters,
      (row, fieldId) => {
        switch (fieldId) {
          case "status":
            return row.status;
          case "grnDate":
            return row.grnDate;
          case "subtotal":
            return row.subtotal;
          case "grnNumber":
            return row.grnNumber;
          case "poNumber":
            return row.poNumber;
          case "supplierName":
            return row.supplierName;
          case "supplierChallanNo":
            return row.supplierChallanNo;
          default:
            return "";
        }
      },
    );
  }, [activeFilters, filterFields, rows, tab, search]);

  const columns = useMemo<ColumnDef<DataGridFeatures, GrnSummary, unknown>[]>(
    () => [
      {
        accessorKey: "grnDate",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Date" />
        ),
        cell: ({ row }) => <DateText value={row.original.grnDate} />,
      },
      {
        accessorKey: "grnNumber",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="GRN #" />
        ),
        cell: ({ row }) => (
          <Link
            href={`/purchases/grn/${row.original.id}`}
            className="font-medium text-primary hover:underline"
          >
            {row.original.grnNumber}
          </Link>
        ),
      },
      {
        accessorKey: "supplierName",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Supplier" />
        ),
        size: 210,
        minSize: 150,
        cell: ({ row }) => (
          <span
            className="block min-w-0 truncate font-medium text-foreground"
            title={row.original.supplierName}
          >
            {row.original.supplierName}
          </span>
        ),
      },
      {
        accessorKey: "poNumber",
        header: "PO #",
        cell: ({ row }) =>
          row.original.purchaseOrderId && row.original.poNumber ? (
            <Link
              href={`/purchases/orders/${row.original.purchaseOrderId}`}
              className="text-xs font-medium text-primary hover:underline"
            >
              {row.original.poNumber}
            </Link>
          ) : (
            <span className="text-xs text-muted-foreground">Standalone</span>
          ),
      },
      {
        accessorKey: "supplierChallanNo",
        header: "Challan #",
        cell: ({ row }) =>
          row.original.supplierChallanNo ?? (
            <span className="text-muted-foreground">–</span>
          ),
      },
      {
        id: "qty",
        header: "Accepted / Rejected / Billed",
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-muted-foreground">
            <Quantity decimals={2} value={row.original.acceptedQtyTotal} /> /{" "}
            <Quantity decimals={2} value={row.original.rejectedQtyTotal} /> /{" "}
            <Quantity decimals={2} value={row.original.billedQtyTotal} />
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        size: 164,
        minSize: 144,
        cell: ({ row }) => (
          <Badge
            variant={GRN_STATUS_VARIANT[row.original.status]}
            className="shrink-0 whitespace-nowrap"
          >
            {GRN_STATUS_LABEL[row.original.status]}
          </Badge>
        ),
      },
      {
        accessorKey: "subtotal",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Value" />
        ),
        cell: ({ row }) => (
          <div className="text-right">
            <Money value={row.original.subtotal} tabular />
          </div>
        ),
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        id: "actions",
        header: "",
        size: 190,
        minSize: 175,
        enableResizing: false,
        cell: ({ row }) => {
          const r = row.original;
          const canBill =
            r.status === "posted" || r.status === "partially_billed";
          return (
            <div className="flex items-center justify-end gap-1">
              {canBill && (
                <Button
                  size="sm"
                  variant="secondary"
                  render={
                    <Link href={`/vouchers/new?flow=purchase&grnId=${r.id}`} />
                  }
                >
                  Create bill
                </Button>
              )}
              <Button
                size="sm"
                variant="tertiary"
                render={<Link href={`/purchases/grn/${r.id}`} />}
              >
                Open
              </Button>
            </div>
          );
        },
      },
    ],
    [],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: filtered,
    columns,
    getRowId: (row) => row.id,
    initialState: { pagination: { pageIndex: 0, pageSize: 25 } },
    state: { sorting: toSortingState(sorts) },
    onSortingChange: (updater) => {
      const next =
        typeof updater === "function"
          ? updater(toSortingState(sorts))
          : updater;
      setSorts(fromSortingState(next));
    },
  });

  const exportCsv = () => {
    const csv = serializeFormulaSafeCsv(
      [
        "Date",
        "GRN Number",
        "Supplier",
        "PO #",
        "Challan #",
        "Status",
        "Accepted Qty",
        "Rejected Qty",
        "Value",
      ],
      filtered.map((r) => [
        r.grnDate,
        r.grnNumber,
        r.supplierName,
        r.poNumber ?? "",
        r.supplierChallanNo ?? "",
        GRN_STATUS_LABEL[r.status],
        r.acceptedQtyTotal,
        r.rejectedQtyTotal,
        r.subtotal,
      ]),
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "goods-receipt-notes.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Purchases sections"
          className="inline-flex flex-wrap items-center gap-1 rounded-control bg-surface-secondary p-1"
        >
          <Button
            size="sm"
            variant="tertiary"
            render={<Link href="/vouchers?type=purchases" />}
          >
            Purchase bills
          </Button>
          <Button
            size="sm"
            variant="tertiary"
            render={<Link href="/purchases/orders" />}
          >
            Purchase orders
          </Button>
          <Button
            size="sm"
            variant="secondary"
            aria-current="page"
            className="bg-card font-semibold text-foreground shadow-100"
            render={<Link href="/purchases/grn" />}
          >
            Goods receipts (GRN)
          </Button>
        </nav>
        <Button
          size="sm"
          data-primary-cta=""
          render={<Link href="/purchases/grn/new" />}
        >
          <PlusIcon className="size-4" aria-hidden="true" />
          New GRN
        </Button>
      </div>

      {error && (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <SavedViewTabs
        value={tab}
        onValueChange={setTab}
        tabs={tabs}
        storageKey="grn-list"
      />

      <DataToolbar
        search={search}
        onSearchChange={setSearch}
        recordCount={filtered.length}
        searchPlaceholder="Search GRN #, PO #, supplier, challan #..."
        filterFields={filterFields}
        activeFilters={activeFilters}
        onFiltersChange={setActiveFilters}
        sortableColumns={[
          { id: "grnDate", label: "Date" },
          { id: "grnNumber", label: "GRN #" },
          { id: "supplierName", label: "Supplier" },
          { id: "subtotal", label: "Value" },
        ]}
        sorts={sorts}
        onSortsChange={setSorts}
        onExportCsv={exportCsv}
      />

      {filtered.length === 0 ? (
        <EmptyState
          icon={PackageIcon}
          title="No goods receipt notes yet"
          description="Record physical delivery against an approved purchase order or standalone supplier challan to update stock cleanly."
          primaryAction={
            <Button size="sm" render={<Link href="/purchases/grn/new" />}>
              <PlusIcon className="size-4" aria-hidden="true" />
              Record GRN
            </Button>
          }
        />
      ) : (
        <DataGridContainer className="overflow-hidden rounded-2xl border-0 bg-card shadow-container">
          <DataGrid
            table={table}
            recordCount={filtered.length}
            tableLayout={RECORD_TABLE_LAYOUT}
          >
            <DataGridScrollArea>
              <DataGridTable />
            </DataGridScrollArea>
            <DataGridPagination />
          </DataGrid>
        </DataGridContainer>
      )}
    </div>
  );
}
