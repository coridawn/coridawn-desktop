"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { Column } from "@tanstack/react-table";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import type { UnifiedTableFeatures } from "../features";
import type { AggregateFunction, DataGridColumnDef } from "../types";

const AGGREGATE_OPTIONS: Array<{ fn: AggregateFunction; label: string }> = [
  { fn: "none", label: "None" },
  { fn: "count", label: "Count" },
  { fn: "sum", label: "Sum" },
  { fn: "average", label: "Average" },
  { fn: "min", label: "Min" },
  { fn: "max", label: "Max" },
  { fn: "empty", label: "Empty" },
  { fn: "filled", label: "Filled" },
  { fn: "unique", label: "Unique" },
];

const AGGREGATE_SHORT_LABEL: Record<AggregateFunction, string> = {
  sum: "Sum",
  average: "Avg",
  count: "Count",
  min: "Min",
  max: "Max",
  distinct: "Unique",
  unique: "Unique",
  empty: "Empty",
  filled: "Filled",
  none: "Calc",
};

function parseDecimal(raw: unknown): Decimal | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (raw instanceof Decimal) return raw.isFinite() ? raw : null;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    return new Decimal(raw);
  }
  const cleaned = String(raw).replace(/,/g, "").replace(/[₹\s]/g, "").trim();
  if (!cleaned) return null;
  try {
    const d = new Decimal(cleaned);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

export function formatIndianDecimal(
  value: Decimal,
  decimals = 2,
  currencySymbol?: string,
): string {
  const fixed = value.toFixed(decimals);
  const [intPart = "0", fracPart] = fixed.split(".");
  const isNeg = intPart.startsWith("-");
  const digits = isNeg ? intPart.slice(1) : intPart;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const grouped = rest
    ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${lastThree}`
    : lastThree;
  const formatted = fracPart !== undefined ? `${grouped}.${fracPart}` : grouped;
  const signed = isNeg ? `-${formatted}` : formatted;
  return currencySymbol ? `${currencySymbol}${signed}` : signed;
}

export function computeColumnAggregateRaw(
  fn: AggregateFunction,
  values: unknown[],
): Decimal | null {
  if (
    fn === "none" ||
    fn === "count" ||
    fn === "distinct" ||
    fn === "unique" ||
    fn === "empty" ||
    fn === "filled"
  ) {
    return null;
  }
  const decimals = values
    .map(parseDecimal)
    .filter((d): d is Decimal => d !== null);
  if (decimals.length === 0) return null;
  if (fn === "sum") {
    return decimals.reduce((acc, d) => acc.plus(d), new Decimal(0));
  }
  if (fn === "average") {
    return decimals
      .reduce((acc, d) => acc.plus(d), new Decimal(0))
      .div(decimals.length);
  }
  if (fn === "min") {
    let minVal = decimals[0]!;
    for (const d of decimals) if (d.lt(minVal)) minVal = d;
    return minVal;
  }
  if (fn === "max") {
    let maxVal = decimals[0]!;
    for (const d of decimals) if (d.gt(maxVal)) maxVal = d;
    return maxVal;
  }
  return null;
}

export function computeColumnAggregate(
  fn: AggregateFunction,
  values: unknown[],
  currencySymbol?: string,
): string {
  if (fn === "none") return "";
  if (fn === "count") {
    const nonEmpty = values.filter(
      (v) => v !== null && v !== undefined && v !== "",
    ).length;
    return `${nonEmpty.toLocaleString("en-IN")}`;
  }
  if (fn === "distinct" || fn === "unique") {
    const unique = new Set(
      values
        .filter((v) => v !== null && v !== undefined && v !== "")
        .map(String),
    ).size;
    return `${unique.toLocaleString("en-IN")}`;
  }
  if (fn === "empty") {
    const emptyCount = values.filter(
      (v) => v === null || v === undefined || String(v).trim() === "",
    ).length;
    return `${emptyCount.toLocaleString("en-IN")}`;
  }
  if (fn === "filled") {
    if (values.length === 0) return "0%";
    const filledCount = values.filter(
      (v) => v !== null && v !== undefined && String(v).trim() !== "",
    ).length;
    const pct = new Decimal(filledCount)
      .div(values.length)
      .mul(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    return `${pct.toString()}%`;
  }

  const decimals = values
    .map(parseDecimal)
    .filter((d): d is Decimal => d !== null);
  if (decimals.length === 0) return "—";

  if (fn === "sum") {
    const total = decimals.reduce((acc, d) => acc.plus(d), new Decimal(0));
    return formatIndianDecimal(total, 2, currencySymbol);
  }
  if (fn === "average") {
    const total = decimals.reduce((acc, d) => acc.plus(d), new Decimal(0));
    return formatIndianDecimal(total.div(decimals.length), 2, currencySymbol);
  }
  if (fn === "min") {
    let minVal = decimals[0]!;
    for (const d of decimals) {
      if (d.lt(minVal)) minVal = d;
    }
    return formatIndianDecimal(minVal, 2, currencySymbol);
  }
  if (fn === "max") {
    let maxVal = decimals[0]!;
    for (const d of decimals) {
      if (d.gt(maxVal)) maxVal = d;
    }
    return formatIndianDecimal(maxVal, 2, currencySymbol);
  }
  return "";
}

export interface AggregateFooterProps<TData extends object> {
  visibleColumns: Column<UnifiedTableFeatures, TData, unknown>[];
  rows: TData[];
  overrides: Record<string, AggregateFunction>;
  onOverrideChange: (colId: string, fn: AggregateFunction) => void;
  showGridlines: boolean;
  getPinnedStyle: (column: Column<UnifiedTableFeatures, TData, unknown>) => {
    style: React.CSSProperties;
    edgeClass?: string;
    pinnedSide?: "left" | "right";
  };
  getRowValue: (row: TData, colId: string) => unknown;
  getRowValueAt?: (rowIndex: number, colId: string) => unknown;
  /** Hide duplicate row count in cell 0 when pagination footer already shows "Showing X–Y of Z" */
  showRowCount?: boolean;
  /** Total filtered row count across all pages (when > rows.length, labels sum as Page subtotal) */
  totalCount?: number;
}

export function AggregateFooter<TData extends object>({
  visibleColumns,
  rows,
  overrides,
  onOverrideChange,
  showGridlines,
  getPinnedStyle,
  getRowValue,
  getRowValueAt,
  showRowCount = true,
  totalCount,
}: AggregateFooterProps<TData>): React.ReactElement | null {
  if (visibleColumns.length === 0 || rows.length === 0) return null;
  const isPaginatedSubset =
    typeof totalCount === "number" && totalCount > rows.length;

  const firstDataColIdx = visibleColumns.findIndex(
    (col) =>
      col.id !== "__select" &&
      col.id !== "__gutter" &&
      col.id !== "__row_number" &&
      col.id !== "__expand" &&
      col.id !== "actions",
  );

  return (
    <tfoot
      data-slot="table-footer"
      className="sticky bottom-0 z-20 border-t border-grid-border-strong bg-grid-header-bg font-medium"
    >
      <tr className="h-10 border-b-0">
        {visibleColumns.map((column, colIdx) => {
          const def = column.columnDef as unknown as DataGridColumnDef<TData>;
          const meta = def.meta;
          const activeFn: AggregateFunction =
            overrides[column.id] ?? meta?.aggregate ?? def.aggregate ?? "none";
          const isNumeric =
            meta?.dataType === "currency" ||
            meta?.dataType === "number" ||
            meta?.dataType === "quantity" ||
            meta?.dataType === "percent" ||
            meta?.rightAlign;
          const currencySymbol =
            meta?.currencySymbol ??
            def.currencySymbol ??
            (meta?.dataType === "currency" ? "₹" : undefined);

          const pinned = getPinnedStyle(column);
          const isUtilityCol =
            column.id === "__select" ||
            column.id === "__gutter" ||
            column.id === "__row_number" ||
            column.id === "__expand" ||
            column.id === "actions";
          const isPrimaryDataCol = colIdx === firstDataColIdx;

          const rawColValues =
            activeFn !== "none"
              ? rows.map((r, rowIdx) =>
                  getRowValueAt
                    ? getRowValueAt(rowIdx, column.id)
                    : getRowValue(r, column.id),
                )
              : [];

          const formatSummaryFn = meta?.formatSummary ?? def.formatSummary;
          const rawDecimal =
            activeFn !== "none" && formatSummaryFn
              ? computeColumnAggregateRaw(activeFn, rawColValues)
              : null;

          const computedText =
            activeFn !== "none"
              ? rawDecimal !== null && formatSummaryFn
                ? formatSummaryFn(rawDecimal, activeFn, rows)
                : computeColumnAggregate(
                    activeFn,
                    rawColValues,
                    currencySymbol,
                  )
              : null;

          return (
            <td
              key={column.id}
              data-pinned={pinned.pinnedSide || undefined}
              style={{
                ...pinned.style,
                ...(pinned.pinnedSide ? { zIndex: 25 } : {}),
              }}
              className={cn(
                "group/calc h-10 overflow-hidden bg-grid-header-bg px-3.5 py-2 text-xs font-medium align-middle whitespace-nowrap",
                (meta?.rightAlign || isNumeric) && "text-right",
                "tabular-nums",
                isPrimaryDataCol
                  ? "border-e border-grid-border-strong"
                  : !isUtilityCol &&
                      "border-e border-grid-cell-divider last:border-e-0",
                showGridlines && "border-e border-grid-border last:border-e-0",
                pinned.edgeClass,
              )}
            >
              {showRowCount &&
              colIdx === firstDataColIdx &&
              activeFn === "none" ? (
                <span className="font-medium text-muted-foreground whitespace-nowrap">
                  {isPaginatedSubset
                    ? `Showing ${rows.length.toLocaleString("en-IN")} of ${totalCount!.toLocaleString("en-IN")}`
                    : `${rows.length.toLocaleString("en-IN")} ${rows.length === 1 ? "record" : "records"}`}
                </span>
              ) : isUtilityCol ? null : (
                <Popover>
                  <PopoverTrigger
                    render={
                      <button
                        type="button"
                        className={cn(
                          "inline-flex max-w-full items-center gap-1 overflow-hidden rounded-control px-1.5 py-0.5 text-xs hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          activeFn === "none"
                            ? "text-muted-foreground/70 opacity-0 group-hover/calc:opacity-100 group-focus-within/calc:opacity-100 focus-visible:opacity-100"
                            : "font-semibold text-foreground",
                        )}
                        title={
                          activeFn !== "none" && computedText
                            ? `${AGGREGATE_SHORT_LABEL[activeFn]} ${computedText} — click to change`
                            : "Change footer aggregate"
                        }
                      >
                        {activeFn !== "none" ? (
                          <>
                            <span className="shrink-0 text-muted-foreground font-normal">
                              {isPaginatedSubset && activeFn === "sum"
                                ? "Page subtotal"
                                : AGGREGATE_SHORT_LABEL[activeFn]}
                            </span>
                            <span className="truncate">{computedText}</span>
                          </>
                        ) : isNumeric ? (
                          <span>Calc</span>
                        ) : (
                          <span>—</span>
                        )}
                      </button>
                    }
                  />
                  <PopoverPopup
                    align={isNumeric ? "end" : "start"}
                    className="w-36 p-1 flex flex-col gap-0.5"
                  >
                    {AGGREGATE_OPTIONS.map((opt) => (
                      <Button
                        key={opt.fn}
                        type="button"
                        size="sm"
                        variant={activeFn === opt.fn ? "secondary" : "tertiary"}
                        className="w-full justify-start"
                        onClick={() => onOverrideChange(column.id, opt.fn)}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </PopoverPopup>
                </Popover>
              )}
            </td>
          );
        })}
      </tr>
    </tfoot>
  );
}
