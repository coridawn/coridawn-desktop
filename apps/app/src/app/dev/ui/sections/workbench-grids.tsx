"use client";

import * as React from "react";
import { formatINR } from "@coridawn/i18n";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  DataGrid,
  type DataGridColumnDef,
  type SavedGridView,
} from "@coridawn/ui/components/data-grid";
import { StatStrip } from "@coridawn/ui/components/patterns";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import {
  InlineTable,
  type InlineTableColumn,
} from "@coridawn/ui/components/ui/inline-table";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  CheckCircle2Icon,
  DownloadIcon,
  EditIcon,
  PlusIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  INITIAL_IMPORT_REVIEW_ROWS,
  INITIAL_UNIT_CONVERSIONS,
  STOCK_WORKBENCH_ROWS,
  type ImportReviewRow,
  type StockWorkbenchRow,
  type UnitConversionRow,
} from "./workbench-data";

function statusBadgeVariant(status: StockWorkbenchRow["status"]) {
  if (status === "In stock") return "success-light" as const;
  if (status === "Low stock") return "warning-light" as const;
  return "destructive-light" as const;
}

type RefSampleRow = {
  id: string;
  voucherNo: string;
  voucherId: string;
  partyName: string;
  partyId: string;
  itemName: string;
  itemId: string;
  warehouseName: string;
  warehouseId: string;
  ledgerName: string;
  ledgerId: string;
  amount: string;
};

const REFERENCE_SAMPLE_ROWS: RefSampleRow[] = [
  {
    id: "ref-1",
    voucherNo: "INV-2026-0142",
    voucherId: "v-142",
    partyName: "Shree Ganesh Traders",
    partyId: "p-shree-ganesh",
    itemName: "Brass Diya Gift Box",
    itemId: "item-diya-box",
    warehouseName: "Bhiwandi Hub",
    warehouseId: "wh-bhiwandi",
    ledgerName: "Domestic Sales @ 18%",
    ledgerId: "led-sales-18",
    amount: "48500.00",
  },
  {
    id: "ref-2",
    voucherNo: "INV-2026-0143",
    voucherId: "v-143",
    partyName: "Vardhman Packaging LLP",
    partyId: "p-vardhman",
    itemName: "Corrugated Master Carton",
    itemId: "item-carton-xl",
    warehouseName: "Pune Chakan Depot",
    warehouseId: "wh-chakan",
    ledgerName: "Packaging Material Income",
    ledgerId: "led-pkg",
    amount: "21900.00",
  },
  {
    id: "ref-3",
    voucherNo: "PUR-2026-0089",
    voucherId: "v-089",
    partyName: "Hindalco Sheets & Co",
    partyId: "p-hindalco",
    itemName: "Copper Sheet 1.2mm",
    itemId: "item-copper-12",
    warehouseName: "Bhiwandi Hub",
    warehouseId: "wh-bhiwandi",
    ledgerName: "Raw Material Purchases",
    ledgerId: "led-raw-mat",
    amount: "112400.00",
  },
];

const STOCK_SAVED_VIEWS: SavedGridView[] = [
  { id: "all", name: "All Items", filters: [], sorting: [] },
  {
    id: "low",
    name: "Low / Out of Stock",
    filters: [],
    sorting: [],
    predicate: (row) =>
      (row as Partial<StockWorkbenchRow>).status !== "In stock",
  },
  {
    id: "bhiwandi",
    name: "Bhiwandi Hub",
    filters: [],
    sorting: [],
    predicate: (row) =>
      (row as Partial<StockWorkbenchRow>).godown === "Bhiwandi Hub",
  },
];

export function WorkbenchGridsSection() {
  const [unitRows, setUnitRows] = React.useState<UnitConversionRow[]>(
    INITIAL_UNIT_CONVERSIONS,
  );
  const [importRows, setImportRows] = React.useState<ImportReviewRow[]>(
    INITIAL_IMPORT_REVIEW_ROWS,
  );
  const [lastBulkNote, setLastBulkNote] = React.useState<string | null>(null);

  const stockColumns = React.useMemo<DataGridColumnDef<StockWorkbenchRow>[]>(
    () => [
      {
        id: "name",
        accessorKey: "name",
        label: "Stock Item",
        header: "Stock Item",
        pin: "left",
        size: 280,
        minSize: 230,
        reference: {
          entity: "stock_item",
          getId: (row) => row.id,
          cellLabel: (row) => `Open ${row.name}`,
        },
        cell: ({ row }) => (
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-medium text-foreground">
              {row.original.name}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {row.original.sku} · HSN {row.original.hsn} · GST{" "}
              {row.original.gstRate}
            </span>
          </div>
        ),
        meta: {
          headerTitle: "Stock Item",
          dataType: "text",
          stickyOnMobile: true,
        },
      },
      {
        id: "godown",
        accessorKey: "godown",
        label: "Godown",
        header: "Godown / Batch",
        size: 215,
        minSize: 170,
        cell: ({ row }) => (
          <div className="flex flex-col">
            <span className="text-sm text-foreground">
              {row.original.godown}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {row.original.batchNo} · Exp {row.original.expiryDate}
            </span>
          </div>
        ),
        meta: { headerTitle: "Godown / Batch", dataType: "enum" },
      },
      {
        id: "qtyOnHand",
        accessorKey: "qtyOnHand",
        label: "Qty / Reorder",
        header: "Qty / Reorder",
        size: 165,
        minSize: 135,
        aggregate: "sum",
        cell: ({ row }) => (
          <div className="flex flex-col tabular-nums">
            <span className="font-medium text-foreground">
              {row.original.qtyOnHand} {row.original.unit}
            </span>
            <span className="text-xs text-muted-foreground">
              {row.original.altUnit}
            </span>
          </div>
        ),
        meta: {
          headerTitle: "Qty / Reorder",
          dataType: "quantity",
          tabularNums: true,
          aggregate: "sum",
        },
      },
      {
        id: "stockValueInr",
        accessorKey: "stockValueInr",
        label: "Stock Value",
        header: "Stock Value",
        pin: "right",
        size: 165,
        minSize: 140,
        aggregate: "sum",
        cell: ({ row }) => (
          <div className="flex flex-col items-end tabular-nums">
            <span className="font-medium text-foreground">
              {formatINR(String(row.original.stockValueInr))}
            </span>
            <span className="text-xs text-muted-foreground">
              @ {formatINR(String(row.original.rateInr))}
            </span>
          </div>
        ),
        meta: {
          headerTitle: "Stock Value",
          dataType: "currency",
          rightAlign: true,
          tabularNums: true,
          aggregate: "sum",
        },
      },
      {
        id: "status",
        accessorKey: "status",
        label: "Status",
        header: "Status",
        size: 120,
        cell: ({ row }) => (
          <Badge variant={statusBadgeVariant(row.original.status)}>
            {row.original.status}
          </Badge>
        ),
        meta: { headerTitle: "Status", dataType: "status" },
      },
      {
        id: "actions",
        label: "Actions",
        header: () => null,
        size: 96,
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            size="sm"
            variant="tertiary"
            aria-label={`Edit ${row.original.name}`}
          >
            <EditIcon className="size-3.5" />
            <span>Edit</span>
          </Button>
        ),
        meta: { resizable: false },
      },
    ],
    [],
  );

  const referenceColumns = React.useMemo<DataGridColumnDef<RefSampleRow>[]>(
    () => [
      {
        id: "voucherNo",
        accessorKey: "voucherNo",
        label: "Voucher #",
        header: "Voucher #",
        size: 185,
        pin: "left",
        reference: {
          entity: "voucher",
          getId: (row) => row.voucherId,
          cellLabel: (row) => `Open voucher ${row.voucherNo}`,
          alwaysShowArrow: true,
        },
        meta: { headerTitle: "Voucher #", dataType: "text", tabularNums: true },
      },
      {
        id: "partyName",
        accessorKey: "partyName",
        label: "Party",
        header: "Party",
        size: 230,
        reference: {
          entity: "party",
          getId: (row) => row.partyId,
          cellLabel: (row) => `Open party ${row.partyName}`,
        },
        meta: { headerTitle: "Party", dataType: "party" },
      },
      {
        id: "itemName",
        accessorKey: "itemName",
        label: "Stock Item",
        header: "Stock Item",
        size: 230,
        reference: {
          entity: "stock_item",
          getId: (row) => row.itemId,
          cellLabel: (row) => `Open item ${row.itemName}`,
        },
        meta: { headerTitle: "Stock Item", dataType: "text" },
      },
      {
        id: "warehouseName",
        accessorKey: "warehouseName",
        label: "Warehouse",
        header: "Warehouse",
        size: 185,
        reference: {
          entity: "warehouse",
          getId: (row) => row.warehouseId,
          cellLabel: (row) => `Open warehouse ${row.warehouseName}`,
        },
        meta: { headerTitle: "Warehouse", dataType: "enum" },
      },
      {
        id: "ledgerName",
        accessorKey: "ledgerName",
        label: "Ledger",
        header: "Ledger",
        size: 230,
        reference: {
          entity: "ledger",
          getId: (row) => row.ledgerId,
          cellLabel: (row) => `Open ledger ${row.ledgerName}`,
        },
        meta: { headerTitle: "Ledger", dataType: "text" },
      },
      {
        id: "amount",
        accessorKey: "amount",
        label: "Amount",
        header: "Amount",
        size: 140,
        aggregate: "sum",
        cell: ({ row }) => (
          <span className="block text-right font-medium tabular-nums">
            {formatINR(row.original.amount)}
          </span>
        ),
        meta: {
          headerTitle: "Amount",
          dataType: "currency",
          rightAlign: true,
          tabularNums: true,
          aggregate: "sum",
        },
      },
    ],
    [],
  );

  const importColumns = React.useMemo<DataGridColumnDef<ImportReviewRow>[]>(
    () => [
      {
        id: "rowNo",
        accessorKey: "rowNo",
        label: "Row",
        header: "Row",
        size: 76,
        minSize: 64,
        pin: "left",
        editable: false,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground tabular-nums">
            #{row.original.rowNo}
          </span>
        ),
        meta: {
          headerTitle: "Row",
          dataType: "number",
          tabularNums: true,
          editable: false,
        },
      },
      {
        id: "name",
        accessorKey: "name",
        label: "Item Name",
        header: "Item Name",
        size: 260,
        minSize: 200,
        editable: true,
        meta: { headerTitle: "Item Name", dataType: "text", editable: true },
      },
      {
        id: "sku",
        accessorKey: "sku",
        label: "SKU",
        header: "SKU",
        size: 140,
        minSize: 120,
        editable: true,
        meta: {
          headerTitle: "SKU",
          dataType: "text",
          tabularNums: true,
          editable: true,
        },
      },
      {
        id: "hsn",
        accessorKey: "hsn",
        label: "HSN",
        header: "HSN",
        size: 135,
        minSize: 115,
        editable: true,
        validateEdit: (value) =>
          String(value ?? "").trim().length >= 4
            ? null
            : "HSN must be >= 4 digits",
        meta: {
          headerTitle: "HSN",
          dataType: "text",
          tabularNums: true,
          editable: true,
        },
      },
      {
        id: "openingQty",
        accessorKey: "openingQty",
        label: "Opening Qty",
        header: "Opening Qty",
        size: 170,
        minSize: 145,
        editable: true,
        aggregate: "sum",
        meta: {
          headerTitle: "Opening Qty",
          dataType: "quantity",
          rightAlign: true,
          tabularNums: true,
          editable: true,
          aggregate: "sum",
        },
      },
      {
        id: "rateInr",
        accessorKey: "rateInr",
        label: "Rate (INR)",
        header: "Rate (INR)",
        size: 170,
        minSize: 145,
        editable: true,
        meta: {
          headerTitle: "Rate (INR)",
          dataType: "currency",
          rightAlign: true,
          tabularNums: true,
          editable: true,
        },
      },
      {
        id: "issue",
        accessorKey: "issue",
        label: "Validation",
        header: "Validation",
        size: 320,
        minSize: 270,
        editable: false,
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-2">
            <Badge
              variant={
                row.original.issue === "ok"
                  ? "success-light"
                  : row.original.issue === "duplicate"
                    ? "warning-light"
                    : "destructive-light"
              }
              className="shrink-0"
            >
              {row.original.issue === "ok"
                ? "Valid"
                : row.original.issue === "duplicate"
                  ? "Duplicate"
                  : "Invalid HSN"}
            </Badge>
            <span
              className="truncate text-xs text-muted-foreground"
              title={row.original.issueText}
            >
              {row.original.issueText}
            </span>
          </div>
        ),
        meta: {
          headerTitle: "Validation",
          dataType: "status",
          editable: false,
        },
      },
      {
        id: "actions",
        label: "Add",
        header: () => null,
        size: 92,
        minSize: 84,
        pin: "right",
        enableSorting: false,
        enableResizing: false,
        editable: false,
        cell: () => null,
        meta: { resizable: false, editable: false },
      },
    ],
    [],
  );

  const unitColumns: InlineTableColumn<UnitConversionRow>[] = [
    {
      key: "altUnit",
      header: "Alt Unit",
      renderCell: (row, idx) => (
        <Input
          aria-label={`Alt unit row ${idx + 1}`}
          value={row.altUnit}
          onChange={(e) =>
            setUnitRows((prev) =>
              prev.map((item, i) =>
                i === idx ? { ...item, altUnit: e.target.value } : item,
              ),
            )
          }
        />
      ),
    },
    {
      key: "factor",
      header: "Conversion Factor",
      align: "right",
      renderCell: (row, idx) => (
        <Input
          aria-label={`Factor row ${idx + 1}`}
          value={row.factor}
          className="text-right tabular-nums"
          onChange={(e) =>
            setUnitRows((prev) =>
              prev.map((item, i) =>
                i === idx ? { ...item, factor: e.target.value } : item,
              ),
            )
          }
        />
      ),
    },
    {
      key: "baseUnit",
      header: "Base Unit",
      renderCell: (row) => (
        <span className="text-sm font-medium text-muted-foreground">
          {row.baseUnit}
        </span>
      ),
    },
    {
      key: "barcode",
      header: "EAN / Barcode",
      renderCell: (row, idx) => (
        <Input
          aria-label={`Barcode row ${idx + 1}`}
          value={row.barcode}
          className="tabular-nums"
          onChange={(e) =>
            setUnitRows((prev) =>
              prev.map((item, i) =>
                i === idx ? { ...item, barcode: e.target.value } : item,
              ),
            )
          }
        />
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <StatStrip
        items={[
          {
            id: "skus",
            label: "Active SKUs",
            value: "5",
            sub: "3 godowns tracked",
          },
          {
            id: "stock-val",
            label: "Closing Stock Value",
            value: formatINR("191480"),
            delta: {
              value: "+4.2%",
              isPositive: true,
              period: "vs last month",
            },
          },
          {
            id: "low-stock",
            label: "Below Reorder",
            value: "2",
            sub: "1 out of stock",
          },
          {
            id: "gst-verified",
            label: "HSN Coverage",
            value: "100%",
            sub: "8-digit GST mapped",
          },
        ]}
      />

      {/* Mode 1: Standard Register */}
      <Frame>
        <FrameHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <FrameTitle>1. Unified DataGrid — Standard Register</FrameTitle>
              <FrameDescription>
                Default register mode with global search, column sorting,
                resizing, density control, and pagination.
              </FrameDescription>
            </div>
            <Badge variant="info-light">
              {STOCK_WORKBENCH_ROWS.length} items
            </Badge>
          </div>
        </FrameHeader>
        <FramePanel>
          <DataGrid
            data={STOCK_WORKBENCH_ROWS}
            columns={stockColumns.map((col) => ({ ...col, pin: undefined }))}
            getRowId={(row) => row.id}
            features={{
              sorting: true,
              columnResizing: true,
              columnPinning: false,
              columnReordering: false,
              columnVisibility: true,
              globalSearch: true,
              densityControl: true,
              pagination: true,
            }}
          />
        </FramePanel>
      </Frame>

      {/* Mode 2: Grouped / Filtered / Multi-Pinned Register */}
      <Frame>
        <FrameHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <FrameTitle>
                2. Unified DataGrid — Grouped, Filtered &amp; Multi-Pinned
                Register
              </FrameTitle>
              <FrameDescription>
                Saved views, Filter Builder, Group by Godown, sticky left/right
                columns, drag-reorder headers, bulk actions bar, footer sums,
                and CSV/XLSX/TSV export.
              </FrameDescription>
            </div>
            {lastBulkNote && <Badge variant="secondary">{lastBulkNote}</Badge>}
          </div>
        </FrameHeader>
        <FramePanel>
          <DataGrid
            data={STOCK_WORKBENCH_ROWS}
            columns={stockColumns}
            getRowId={(row) => row.id}
            viewStorageKey="workbench:grouped-stock"
            exportFileName="workbench-stock-register"
            savedViews={STOCK_SAVED_VIEWS}
            bulkActions={[
              {
                id: "export-picked",
                label: "Export selected",
                icon: <DownloadIcon className="size-3.5" aria-hidden="true" />,
                onAction: (rowsPicked) =>
                  setLastBulkNote(
                    `Queued ${rowsPicked.length} items for export`,
                  ),
              },
            ]}
            features={{
              sorting: true,
              multiSort: true,
              columnResizing: true,
              columnPinning: true,
              columnReordering: true,
              columnVisibility: true,
              savedViews: true,
              filterBuilder: true,
              grouping: true,
              rowSelection: true,
              bulkActions: true,
              footerAggregates: true,
              export: true,
              fullscreen: true,
              densityControl: true,
              gridlinesToggle: true,
              zebraToggle: true,
              pagination: true,
            }}
          />
        </FramePanel>
      </Frame>

      {/* Mode 3: Reference-Linked Register */}
      <Frame>
        <FrameHeader>
          <div>
            <FrameTitle>
              3. Unified DataGrid — Entity Reference Jump Links
            </FrameTitle>
            <FrameDescription>
              Columns declaring `reference` show calm hover-reveal jump arrows
              (↗) on cells and master register jump icons on column headers with
              route prefetching and Cmd/Ctrl+Click new-tab support.
            </FrameDescription>
          </div>
        </FrameHeader>
        <FramePanel>
          <DataGrid
            data={REFERENCE_SAMPLE_ROWS}
            columns={referenceColumns}
            getRowId={(row) => row.id}
            features={{
              sorting: true,
              columnResizing: true,
              columnPinning: true,
              footerAggregates: true,
              pagination: false,
              globalSearch: false,
            }}
          />
        </FramePanel>
      </Frame>

      {/* Mode 4: Editable Spreadsheet + Ghost Add Row */}
      <Frame>
        <FrameHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <FrameTitle>
                4. Unified DataGrid — Editable Spreadsheet &amp; Ghost Add Row
              </FrameTitle>
              <FrameDescription>
                Opt-in `inlineEdit`, `spreadsheetNav` (Arrows, Enter, Escape,
                Cmd+C/V TSV, Cmd+D fill down), `undoRedo` (Cmd+Z),
                `ghostAddRow`, and `shortcutsOverlay`.
              </FrameDescription>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                setImportRows((prev) =>
                  prev.map((row) =>
                    row.issue === "invalid_hsn"
                      ? {
                          ...row,
                          hsn: "74181022",
                          issue: "ok",
                          issueText: "Ready to import",
                        }
                      : row,
                  ),
                )
              }
            >
              <CheckCircle2Icon className="size-3.5" />
              <span>Auto-fix validatable HSN</span>
            </Button>
          </div>
        </FrameHeader>
        <FramePanel>
          <DataGrid
            data={importRows}
            columns={importColumns}
            getRowId={(row) => row.id}
            requiredFields={["name", "sku", "hsn"]}
            onCellEdit={async (rowId, colId, value) => {
              const nextVal = String(value ?? "");
              setImportRows((prev) =>
                prev.map((r) => {
                  if (r.id !== rowId) return r;
                  const updated = { ...r, [colId]: nextVal };
                  if (colId === "hsn" && nextVal.trim().length >= 6) {
                    updated.issue = "ok";
                    updated.issueText = "Ready to import";
                  }
                  return updated;
                }),
              );
              return { success: true };
            }}
            onAddRow={(values) => {
              setImportRows((prev) => [
                ...prev,
                {
                  id: `imp-${Date.now()}`,
                  rowNo: prev.length + 1,
                  name: String(values.name ?? "New SKU"),
                  sku: String(values.sku ?? `SKU-${prev.length + 1}`),
                  hsn: String(values.hsn ?? "74181022"),
                  gstRate: "18%",
                  openingQty: String(values.openingQty ?? "10"),
                  rateInr: String(values.rateInr ?? "450"),
                  issue: "ok",
                  issueText: "Ready to import",
                },
              ]);
            }}
            features={{
              sorting: true,
              columnResizing: true,
              columnPinning: true,
              rowNumbers: false,
              inlineEdit: true,
              spreadsheetNav: true,
              undoRedo: true,
              ghostAddRow: true,
              footerAggregates: true,
              shortcutsOverlay: true,
              pagination: false,
              globalSearch: false,
            }}
          />
          <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Tip: Double-click or press Enter on Name, SKU, HSN, Qty, or Rate;
              use Ctrl/Cmd+D to fill down or Ctrl/Cmd+Z to undo.
            </span>
            <Button
              size="sm"
              variant="tertiary"
              onClick={() => setImportRows(INITIAL_IMPORT_REVIEW_ROWS)}
            >
              <PlusIcon className="size-3.5" />
              <span>Reset sample rows</span>
            </Button>
          </div>
        </FramePanel>
      </Frame>

      {/* Consolidated InlineTable powered by Unified DataGrid */}
      <Frame>
        <FrameHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <FrameTitle>InlineTable — Alternate Unit Conversions</FrameTitle>
              <FrameDescription>
                Editable line-item grid backed by the unified DataGrid engine
                with add/remove rows and empty-state recovery.
              </FrameDescription>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setUnitRows([])}
            >
              Clear to preview empty state
            </Button>
          </div>
        </FrameHeader>
        <FramePanel>
          <InlineTable
            rows={unitRows}
            columns={unitColumns}
            getRowKey={(r) => r.id}
            addRowLabel="Add alternate unit"
            emptyTitle="No alternate units configured"
            emptyDescription="Add box, carton, or case conversions for this item."
            emptyActionLabel="Add first conversion"
            onAddRow={() =>
              setUnitRows((prev) => [
                ...prev,
                {
                  id: `uc-${crypto.randomUUID()}`,
                  altUnit: "CASE",
                  factor: "24",
                  baseUnit: "PCS",
                  barcode: "",
                },
              ])
            }
            onRemoveRow={(idx) =>
              setUnitRows((prev) => prev.filter((_, i) => i !== idx))
            }
          />
        </FramePanel>
      </Frame>
    </div>
  );
}
