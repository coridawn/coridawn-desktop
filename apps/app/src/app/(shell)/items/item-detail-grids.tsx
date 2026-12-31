"use client";

import { useMemo } from "react";
import Decimal from "decimal.js";
import type { StockLevel } from "@coridawn/contracts";
import type { BatchExpiryRow, ItemMovementRow } from "@coridawn/services/stock";
import {
  ItemUnitDisplay,
  type ItemUnitConversionView,
} from "@/components/stock/item-unit-display";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import { Money } from "@coridawn/ui/components/ui/money";
import { Quantity } from "@coridawn/ui/components/ui/quantity";
import {
  DataTable,
  type DataTableColumn,
} from "@coridawn/ui/components/ui/data-table";
import { ReferenceCell } from "@coridawn/ui/components/ui/reference-cell";
import {
  MiddleTruncate,
  SurfaceTable,
} from "@coridawn/ui/components/patterns/surface";

export const KIND_LABEL: Record<string, string> = {
  document: "Entry",
  opening: "Opening stock",
  transfer: "Transfer",
  count: "Stock count",
};

export function GodownStockGrid({
  levels,
  decimalPlaces,
  unitSymbol,
  conversions = [],
  displayMode = "base",
}: {
  levels: StockLevel[];
  decimalPlaces?: number;
  unitSymbol?: string;
  conversions?: ReadonlyArray<ItemUnitConversionView>;
  displayMode?: "base" | "pack";
}) {
  const columns = useMemo<DataTableColumn<StockLevel>[]>(
    () => [
      {
        id: "godown",
        header: "Godown",
        dataType: "stock",
        sortable: true,
        sortValue: (row) => row.godownName ?? "Primary",
        cell: (row) => <MiddleTruncate text={row.godownName ?? "Primary"} />,
        reference: {
          entity: "warehouse",
          getId: (row) => row.godownId ?? null,
          variant: "chip",
          cellLabel: (row) => `Open godown ${row.godownName ?? "Primary"}`,
        },
      },
      {
        id: "quantity",
        header: "Quantity",
        dataType: "number",
        align: "right",
        sortable: true,
        sortValue: (row) => row.quantity,
        cell: (row) =>
          conversions.length > 0 || displayMode === "pack" ? (
            <div className="flex w-full justify-end text-right">
              <ItemUnitDisplay
                align="right"
                baseQuantity={row.quantity}
                baseUnitSymbol={unitSymbol ?? row.unitSymbol}
                baseDecimalPlaces={decimalPlaces}
                conversions={conversions}
                displayMode={displayMode}
              />
            </div>
          ) : (
            <Quantity
              decimals={decimalPlaces}
              showUnit
              unit={unitSymbol}
              value={row.quantity}
            />
          ),
      },
      {
        id: "valuationRate",
        header: "Average rate",
        dataType: "currency",
        align: "right",
        sortable: true,
        sortValue: (row) => row.valuationRate,
        cell: (row) => <Money tabular value={row.valuationRate} />,
      },
      {
        id: "value",
        header: "Value",
        dataType: "currency",
        align: "right",
        sortable: true,
        sortValue: (row) => row.value,
        cell: (row) => <Money tabular value={row.value} />,
      },
    ],
    [decimalPlaces, unitSymbol, conversions, displayMode],
  );

  return (
    <SurfaceTable>
      <DataTable
        embedded
        density="comfortable"
        data={levels}
        columns={columns}
        getRowId={(row) => row.godownId ?? "primary"}
        emptyTitle="Nothing in stock"
        emptyDescription="Nothing in stock for this item."
        emptyIllustration="inventory-items-empty"
        emptyIllustrationSize="sm"
      />
    </SurfaceTable>
  );
}

export function ItemMovementGrid({
  movements,
  decimalPlaces,
  unitSymbol,
}: {
  movements: ItemMovementRow[];
  decimalPlaces?: number;
  unitSymbol?: string;
}) {
  const columns = useMemo<DataTableColumn<ItemMovementRow>[]>(
    () => [
      {
        id: "occurredOn",
        header: "Date",
        dataType: "date",
        sortable: true,
        sortValue: (row) => row.occurredOn,
        cell: (row) => (
          <span className="whitespace-nowrap tabular-nums">
            <DateText value={row.occurredOn} />
          </span>
        ),
      },
      {
        id: "source",
        header: "Source",
        dataType: "reference",
        sortable: true,
        sortValue: (row) =>
          row.displayLabel ||
          row.grnNumber ||
          row.voucherNumber ||
          row.poNumber ||
          KIND_LABEL[row.kind] ||
          row.kind,
        cell: (r) => {
          const primaryLabel =
            r.displayLabel ||
            r.grnNumber ||
            r.voucherNumber ||
            r.poNumber ||
            KIND_LABEL[r.kind] ||
            r.kind;
          const targetHref = r.grnId
            ? `/purchases/grn/${r.grnId}`
            : r.voucherId
              ? `/vouchers/${r.voucherId}`
              : null;

          return (
            <div className="flex flex-col gap-0.5 text-xs">
              <ReferenceCell
                href={targetHref}
                variant="inline"
                label={`Open ${primaryLabel}`}
              >
                {primaryLabel}
              </ReferenceCell>
              {(r.purchaseOrderId && r.poNumber) || r.referenceNote ? (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {r.purchaseOrderId && r.poNumber ? (
                    <ReferenceCell
                      href={`/purchases/orders/${r.purchaseOrderId}`}
                      variant="chip"
                      label={`Open PO ${r.poNumber}`}
                    >
                      PO {r.poNumber}
                    </ReferenceCell>
                  ) : null}
                  {r.referenceNote ? (
                    <span className="text-muted-foreground">
                      {r.referenceNote}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: "godown",
        header: "Godown",
        dataType: "stock",
        sortable: true,
        sortValue: (row) => row.godownName ?? "Primary",
        cell: (row) => <MiddleTruncate text={row.godownName ?? "Primary"} />,
        reference: {
          entity: "warehouse",
          getId: (row) => row.godownId ?? null,
          variant: "chip",
          cellLabel: (row) => `Open godown ${row.godownName ?? "Primary"}`,
        },
      },
      {
        id: "in",
        header: "In",
        dataType: "number",
        align: "right",
        sortable: true,
        sortValue: (row) => (row.direction === "in" ? row.quantity : "0"),
        cell: (row) => {
          if (row.direction !== "in") {
            return <span className="text-muted-foreground">—</span>;
          }
          const factorDec = new Decimal(row.conversionFactor || "1");
          const hasAlt = !factorDec.eq(1) && Boolean(row.enteredUnitSymbol);
          return (
            <div className="flex flex-col items-end gap-0.5 tabular-nums">
              <Quantity
                decimals={decimalPlaces}
                showUnit
                unit={unitSymbol}
                value={row.quantity}
              />
              {hasAlt && row.enteredQty && (
                <span className="text-xs text-muted-foreground">
                  ({new Decimal(row.enteredQty).toDecimalPlaces(4).toString()}{" "}
                  {row.enteredUnitSymbol})
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "out",
        header: "Out",
        dataType: "number",
        align: "right",
        sortable: true,
        sortValue: (row) => (row.direction === "out" ? row.quantity : "0"),
        cell: (row) => {
          if (row.direction !== "out") {
            return <span className="text-muted-foreground">—</span>;
          }
          const factorDec = new Decimal(row.conversionFactor || "1");
          const hasAlt = !factorDec.eq(1) && Boolean(row.enteredUnitSymbol);
          return (
            <div className="flex flex-col items-end gap-0.5 tabular-nums">
              <Quantity
                decimals={decimalPlaces}
                showUnit
                unit={unitSymbol}
                value={row.quantity}
              />
              {hasAlt && row.enteredQty && (
                <span className="text-xs text-muted-foreground">
                  ({new Decimal(row.enteredQty).toDecimalPlaces(4).toString()}{" "}
                  {row.enteredUnitSymbol})
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "rate",
        header: "Rate",
        dataType: "currency",
        align: "right",
        sortable: true,
        sortValue: (row) => row.rate,
        cell: (row) => <Money decimals={4} tabular value={row.rate} />,
      },
      {
        id: "runningQuantity",
        header: "Balance",
        dataType: "number",
        align: "right",
        sortable: true,
        sortValue: (row) => row.runningQuantity,
        cell: (row) => (
          <Quantity
            decimals={decimalPlaces}
            showUnit={false}
            unit={unitSymbol}
            value={row.runningQuantity}
          />
        ),
      },
      {
        id: "runningValue",
        header: "Value",
        dataType: "currency",
        align: "right",
        sortable: true,
        sortValue: (row) => row.runningValue,
        cell: (row) => <Money tabular value={row.runningValue} />,
      },
    ],
    [decimalPlaces, unitSymbol],
  );

  return (
    <SurfaceTable>
      <DataTable
        embedded
        density="comfortable"
        data={movements}
        columns={columns}
        getRowId={(row) => row.id}
        emptyTitle="No movements yet"
        emptyDescription="Stock appears here once an entry, a count or a transfer touches this item."
        emptyIllustration="inventory-items-empty"
        emptyIllustrationSize="sm"
      />
    </SurfaceTable>
  );
}

export function ItemBatchGrid({
  batches,
  decimalPlaces,
}: {
  batches: BatchExpiryRow[];
  decimalPlaces?: number;
}) {
  const columns = useMemo<DataTableColumn<BatchExpiryRow>[]>(
    () => [
      {
        id: "branch",
        header: "Branch",
        dataType: "text",
        sortable: true,
        sortValue: (row) => row.branchLabel ?? "Main Branch",
        cell: (row) => (
          <MiddleTruncate text={row.branchLabel ?? "Main Branch"} />
        ),
      },
      {
        id: "godown",
        header: "Godown",
        dataType: "stock",
        sortable: true,
        sortValue: (row) => row.godownName ?? "Primary",
        cell: (row) => <MiddleTruncate text={row.godownName ?? "Primary"} />,
        reference: {
          entity: "warehouse",
          getId: (row) => row.godownId ?? null,
          variant: "chip",
          cellLabel: (row) => `Open godown ${row.godownName ?? "Primary"}`,
        },
      },
      {
        id: "batch",
        header: "Batch",
        dataType: "text",
        sortable: true,
        sortValue: (row) => row.batchName ?? "Unassigned",
        cell: (row) => (
          <span className="whitespace-nowrap font-medium tabular-nums">
            {row.batchName ?? "Unassigned"}
          </span>
        ),
      },
      {
        id: "manufacturingDate",
        header: "Mfg date",
        dataType: "date",
        sortable: true,
        sortValue: (row) => row.manufacturingDate ?? "",
        cell: (row) =>
          row.manufacturingDate ? (
            <span className="whitespace-nowrap tabular-nums">
              <DateText value={row.manufacturingDate} />
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
      {
        id: "expiryDate",
        header: "Expiry date",
        dataType: "date",
        sortable: true,
        sortValue: (row) => row.expiryDate ?? "",
        cell: (row) =>
          row.expiryDate ? (
            <span className="whitespace-nowrap tabular-nums">
              <DateText value={row.expiryDate} />
            </span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
      {
        id: "quantity",
        header: "Remaining qty",
        dataType: "number",
        align: "right",
        sortable: true,
        sortValue: (row) => row.quantity,
        cell: (row) => (
          <Quantity
            decimals={decimalPlaces}
            showUnit
            unit={row.unitSymbol ?? undefined}
            value={row.quantity}
          />
        ),
      },
      {
        id: "value",
        header: "Value",
        dataType: "currency",
        align: "right",
        sortable: true,
        sortValue: (row) => row.value,
        cell: (row) => <Money tabular value={row.value} />,
      },
      {
        id: "status",
        header: "Status",
        dataType: "status",
        sortable: true,
        sortValue: (row) => row.status,
        cell: (row) => {
          const s = row.status;
          if (s === "expired") {
            return <Badge variant="destructive-light">Expired</Badge>;
          }
          if (s === "expiring_soon") {
            return (
              <Badge variant="warning-light">
                Expiring in {row.daysToExpiry}d
              </Badge>
            );
          }
          if (s === "active") {
            return <Badge variant="success-light">Healthy</Badge>;
          }
          return <Badge variant="secondary">No expiry</Badge>;
        },
      },
    ],
    [decimalPlaces],
  );

  return (
    <SurfaceTable>
      <DataTable
        embedded
        density="comfortable"
        data={batches}
        columns={columns}
        getRowId={(row, idx) =>
          `${row.stockItemId}-${row.godownId ?? "none"}-${row.batchName ?? "none"}-${idx}`
        }
        emptyTitle="No batch balances"
        emptyDescription="No batch balances recorded for this item."
        emptyIllustration="inventory-items-empty"
        emptyIllustrationSize="sm"
      />
    </SurfaceTable>
  );
}
