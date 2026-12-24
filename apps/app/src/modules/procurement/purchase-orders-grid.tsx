"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type {
  PurchaseOrderSummary,
  PoStatus,
} from "@coridawn/services/procurement";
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
import { FileTextIcon, PlusIcon } from "@coridawn/ui/components/ui/icons";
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

const PO_STATUS_VARIANT: Record<
  PoStatus,
  | "success-light"
  | "warning-light"
  | "info-light"
  | "destructive-light"
  | "secondary"
> = {
  draft: "secondary",
  pending_approval: "warning-light",
  approved: "info-light",
  partially_received: "warning-light",
  fully_received: "success-light",
  closed: "secondary",
  cancelled: "destructive-light",
};

const PO_STATUS_LABEL: Record<PoStatus, string> = {
  draft: "Draft",
  pending_approval: "Pending approval",
  approved: "Approved",
  partially_received: "Partially received",
  fully_received: "Fully received",
  closed: "Closed",
  cancelled: "Cancelled",
};

export function PurchaseOrdersGrid({
  rows,
  error,
}: {
  rows: PurchaseOrderSummary[];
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
        options: (Object.keys(PO_STATUS_LABEL) as PoStatus[]).map((st) => ({
          value: st,
          label: PO_STATUS_LABEL[st],
        })),
      },
      { id: "poDate", label: "PO Date", type: "date" },
      { id: "totalAmount", label: "Amount", type: "money" },
      { id: "poNumber", label: "PO number", type: "text" },
      { id: "supplierName", label: "Supplier", type: "text" },
      { id: "supplierGstin", label: "Supplier GSTIN", type: "text" },
    ],
    [],
  );

  const tabs: SavedViewTabItem[] = useMemo(
    () => [
      { id: "all", label: "All POs", count: rows.length },
      {
        id: "open",
        label: "Open & pending",
        count: rows.filter((r) =>
          ["pending_approval", "approved", "partially_received"].includes(
            r.status,
          ),
        ).length,
      },
      {
        id: "pending_approval",
        label: "Needs approval",
        count: rows.filter((r) => r.status === "pending_approval").length,
      },
      {
        id: "fully_received",
        label: "Received",
        count: rows.filter((r) => r.status === "fully_received").length,
      },
      {
        id: "draft",
        label: "Drafts",
        count: rows.filter((r) => r.status === "draft").length,
      },
    ],
    [rows],
  );

  const filtered = useMemo(() => {
    const tabRows = rows.filter((r) => {
      if (
        tab === "open" &&
        !["pending_approval", "approved", "partially_received"].includes(
          r.status,
        )
      ) {
        return false;
      }
      if (tab !== "all" && tab !== "open" && r.status !== tab) return false;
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
          case "poDate":
            return row.poDate;
          case "totalAmount":
            return row.totalAmount;
          case "poNumber":
            return row.poNumber;
          case "supplierName":
            return row.supplierName;
          case "supplierGstin":
            return row.supplierGstin;
          default:
            return "";
        }
      },
    );
  }, [activeFilters, filterFields, rows, tab, search]);

  const columns = useMemo<
    ColumnDef<DataGridFeatures, PurchaseOrderSummary, unknown>[]
  >(
    () => [
      {
        accessorKey: "poDate",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="PO Date" />
        ),
        size: 108,
        minSize: 96,
        cell: ({ row }) => <DateText value={row.original.poDate} />,
      },
      {
        accessorKey: "poNumber",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="PO #" />
        ),
        size: 112,
        minSize: 96,
        cell: ({ row }) => (
          <Link
            href={`/purchases/orders/${row.original.id}`}
            className="font-medium text-primary hover:underline"
          >
            {row.original.poNumber}
          </Link>
        ),
      },
      {
        accessorKey: "supplierName",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Supplier" />
        ),
        size: 168,
        minSize: 132,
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
        accessorKey: "expectedDeliveryDate",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Delivery" />
        ),
        size: 108,
        minSize: 96,
        cell: ({ row }) =>
          row.original.expectedDeliveryDate ? (
            <DateText value={row.original.expectedDeliveryDate} />
          ) : (
            <span className="text-muted-foreground">–</span>
          ),
      },
      {
        id: "progress",
        header: "Ord / Recv / Bill",
        size: 132,
        minSize: 116,
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-muted-foreground">
            <Quantity decimals={0} value={row.original.orderedQtyTotal} /> /{" "}
            <Quantity decimals={0} value={row.original.receivedQtyTotal} /> /{" "}
            <Quantity decimals={0} value={row.original.billedQtyTotal} />
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        size: 128,
        minSize: 112,
        cell: ({ row }) => (
          <Badge
            variant={PO_STATUS_VARIANT[row.original.status]}
            className="shrink-0 whitespace-nowrap"
          >
            {PO_STATUS_LABEL[row.original.status]}
          </Badge>
        ),
      },
      {
        accessorKey: "totalAmount",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Amount" />
        ),
        size: 124,
        minSize: 108,
        cell: ({ row }) => (
          <div className="text-right">
            <Money value={row.original.totalAmount} tabular />
          </div>
        ),
        sortFn: compareDecimalValues,
        meta: { headerClassName: "text-right tabular-nums" },
      },
      {
        id: "actions",
        header: "",
        size: 152,
        minSize: 140,
        enableResizing: false,
        cell: ({ row }) => {
          const r = row.original;
          const canReceive =
            r.status === "approved" || r.status === "partially_received";
          return (
            <div className="flex items-center justify-end gap-1 whitespace-nowrap">
              {canReceive && (
                <Button
                  size="sm"
                  variant="secondary"
                  render={<Link href={`/purchases/grn/new?poId=${r.id}`} />}
                >
                  Receive
                </Button>
              )}
              <Button
                size="sm"
                variant="tertiary"
                render={<Link href={`/purchases/orders/${r.id}`} />}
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
        "PO Date",
        "PO Number",
        "Supplier",
        "Status",
        "Ordered Qty",
        "Received Qty",
        "Total Amount",
      ],
      filtered.map((r) => [
        r.poDate,
        r.poNumber,
        r.supplierName,
        PO_STATUS_LABEL[r.status],
        r.orderedQtyTotal,
        r.receivedQtyTotal,
        r.totalAmount,
      ]),
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "purchase-orders.csv";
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
            variant="secondary"
            aria-current="page"
            className="bg-card font-semibold text-foreground shadow-100"
            render={<Link href="/purchases/orders" />}
          >
            Purchase orders
          </Button>
          <Button
            size="sm"
            variant="tertiary"
            render={<Link href="/purchases/grn" />}
          >
            Goods receipts (GRN)
          </Button>
        </nav>
        <Button
          size="sm"
          data-primary-cta=""
          render={<Link href="/purchases/orders/new" />}
        >
          <PlusIcon className="size-4" aria-hidden="true" />
          New purchase order
        </Button>
      </div>

      {error && (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="overflow-hidden rounded-2xl bg-card shadow-container">
        <div className="border-b border-border-subdued px-4 py-2">
          <SavedViewTabs
            value={tab}
            onValueChange={setTab}
            tabs={tabs}
            storageKey="po-list"
          />
        </div>

        <div className="border-b border-border-subdued px-4 py-2.5">
          <DataToolbar
            search={search}
            onSearchChange={setSearch}
            recordCount={filtered.length}
            searchPlaceholder="Search PO number, supplier, GSTIN..."
            filterFields={filterFields}
            activeFilters={activeFilters}
            onFiltersChange={setActiveFilters}
            sortableColumns={[
              { id: "poDate", label: "PO Date" },
              { id: "poNumber", label: "PO #" },
              { id: "supplierName", label: "Supplier" },
              { id: "totalAmount", label: "Amount" },
            ]}
            sorts={sorts}
            onSortsChange={setSorts}
            onExportCsv={exportCsv}
          />
        </div>

        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={FileTextIcon}
              title="No purchase orders yet"
              description="Issue a purchase order to approve quantities, rates, and expected delivery before goods arrive."
              primaryAction={
                <Button size="sm" render={<Link href="/purchases/orders/new" />}>
                  <PlusIcon className="size-4" aria-hidden="true" />
                  Create purchase order
                </Button>
              }
            />
          </div>
        ) : (
          <DataGridContainer className="border-0 bg-transparent shadow-none">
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
    </div>
  );
}
