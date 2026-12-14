"use client";

import * as React from "react";
import { formatINR } from "@coridawn/i18n";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import { DataGridPagination } from "@coridawn/ui/components/reui/data-grid/data-grid-pagination";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@coridawn/ui/components/reui/data-grid/data-grid-table";
import {
  DataToolbar,
  SavedViewTabs,
  StatStrip,
} from "@coridawn/ui/components/patterns";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  CheckCircle2Icon,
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

export function WorkbenchGridsSection() {
  const [activeView, setActiveView] = React.useState("all");
  const [search, setSearch] = React.useState("");
  const [unitRows, setUnitRows] = React.useState<UnitConversionRow[]>(
    INITIAL_UNIT_CONVERSIONS,
  );
  const [importRows, setImportRows] = React.useState<ImportReviewRow[]>(
    INITIAL_IMPORT_REVIEW_ROWS,
  );

  const filteredStock = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return STOCK_WORKBENCH_ROWS.filter((row) => {
      if (activeView === "low" && row.status === "In stock") return false;
      if (activeView === "bhiwandi" && row.godown !== "Bhiwandi Hub")
        return false;
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.sku.toLowerCase().includes(q) ||
        row.hsn.includes(q)
      );
    });
  }, [activeView, search]);

  const columns = React.useMemo<
    ColumnDef<DataGridFeatures, StockWorkbenchRow, unknown>[]
  >(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Stock Item" />
        ),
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
      },
      {
        accessorKey: "godown",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Godown / Batch" />
        ),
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
      },
      {
        accessorKey: "qtyOnHand",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Qty / Reorder" />
        ),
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
      },
      {
        accessorKey: "stockValueInr",
        header: ({ column }) => (
          <DataGridColumnHeader column={column} title="Stock Value" />
        ),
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
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <Badge variant={statusBadgeVariant(row.original.status)}>
            {row.original.status}
          </Badge>
        ),
      },
      {
        id: "actions",
        header: "",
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
      },
    ],
    [],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: filteredStock,
    columns,
    getRowId: (row) => row.id,
    manualPagination: true,
    rowCount: filteredStock.length,
  });

  const unitColumns: InlineTableColumn<UnitConversionRow>[] = [
    {
      key: "altUnit",
      header: "Alternate Unit",
      renderCell: (row, idx) => (
        <Input
          aria-label={`Alternate unit row ${idx + 1}`}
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
      renderCell: (row, idx) => (
        <Input
          aria-label={`Factor row ${idx + 1}`}
          value={row.factor}
          className="tabular-nums"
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

      <Frame>
        <FrameHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <FrameTitle>DataGrid — Stock & Inventory Register</FrameTitle>
              <FrameDescription>
                Real ReUI DataGrid with SavedViewTabs, DataToolbar search,
                sorting, and tabular-nums INR valuation.
              </FrameDescription>
            </div>
            <Badge variant="info-light">{filteredStock.length} items</Badge>
          </div>
        </FrameHeader>
        <FramePanel className="flex flex-col gap-3">
          <SavedViewTabs
            tabs={[
              {
                id: "all",
                label: "All Items",
                count: STOCK_WORKBENCH_ROWS.length,
              },
              { id: "low", label: "Low / Out of Stock", count: 2 },
              { id: "bhiwandi", label: "Bhiwandi Hub", count: 2 },
            ]}
            value={activeView}
            onValueChange={setActiveView}
          />
          <DataToolbar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search by SKU, item name, or HSN…"
          />
          <DataGrid table={table} recordCount={filteredStock.length}>
            <DataGridContainer>
              <DataGridScrollArea>
                <DataGridTable />
              </DataGridScrollArea>
              <DataGridPagination />
            </DataGridContainer>
          </DataGrid>
        </FramePanel>
      </Frame>

      <Frame>
        <FrameHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <FrameTitle>InlineTable — Alternate Unit Conversions</FrameTitle>
              <FrameDescription>
                Editable line-item grid with add/remove rows and empty-state
                recovery.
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

      <Frame>
        <FrameHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <FrameTitle>
                Import Review Grid — Inline Duplicate & HSN Fixing
              </FrameTitle>
              <FrameDescription>
                Dense review table highlighting duplicate SKU conflicts and
                short HSN codes with inline resolution.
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
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Row</TableHead>
                  <TableHead>Item Name</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead>HSN</TableHead>
                  <TableHead className="text-right">Opening Qty</TableHead>
                  <TableHead className="text-right">Rate (INR)</TableHead>
                  <TableHead>Validation</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {importRows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      #{row.rowNo}
                    </TableCell>
                    <TableCell className="font-medium text-foreground">
                      {row.name}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {row.sku}
                    </TableCell>
                    <TableCell>
                      <Input
                        aria-label={`Import HSN row ${row.rowNo}`}
                        value={row.hsn}
                        className="w-28 tabular-nums"
                        aria-invalid={row.issue === "invalid_hsn"}
                        onChange={(e) => {
                          const nextHsn = e.target.value;
                          setImportRows((prev) =>
                            prev.map((r) =>
                              r.id === row.id
                                ? {
                                    ...r,
                                    hsn: nextHsn,
                                    issue:
                                      nextHsn.length >= 6 &&
                                      r.issue === "invalid_hsn"
                                        ? "ok"
                                        : r.issue,
                                    issueText:
                                      nextHsn.length >= 6 &&
                                      r.issue === "invalid_hsn"
                                        ? "Ready to import"
                                        : r.issueText,
                                  }
                                : r,
                            ),
                          );
                        }}
                      />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.openingQty}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.rateInr}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            row.issue === "ok"
                              ? "success-light"
                              : row.issue === "duplicate"
                                ? "warning-light"
                                : "destructive-light"
                          }
                        >
                          {row.issue === "ok"
                            ? "Valid"
                            : row.issue === "duplicate"
                              ? "Duplicate"
                              : "Invalid HSN"}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {row.issueText}
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Tip: Inline HSN edits clear validation errors immediately.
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
    </div>
  );
}
