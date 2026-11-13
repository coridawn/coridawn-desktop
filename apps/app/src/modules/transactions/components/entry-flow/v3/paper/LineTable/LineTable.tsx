/* eslint-disable indisoftpro/no-raw-design-tokens */
"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { FlowLine } from "@indisoftpro/services/transactions/flows";
import type { InventoryMasters } from "@/app/(shell)/vouchers/actions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@indisoftpro/ui/components/ui/dropdown-menu";
import {
  PlusIcon,
  TrashIcon,
  CopyIcon,
  ChevronDownIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { formatInr } from "../../../indian-states";
import type { TaxRateOption } from "../../../types";
import type { LineExtraMeta } from "../../../sections/items-section";

export interface LineTableProps {
  lines: FlowLine[];
  onLinesChange: (lines: FlowLine[]) => void;
  lineMeta: Record<string, LineExtraMeta>;
  onLineMetaChange: (meta: Record<string, LineExtraMeta>) => void;
  stockItems: InventoryMasters["stockItems"];
  taxRates: TaxRateOption[];
  defaultLedgerId: string;
  defaultTaxRateId?: string | null;
  onOpenCreateItem?: (initialName?: string) => void;
  fieldErrors?: Record<string, string>;
  className?: string;
}

const TABLE_GRID_COLS = "grid-cols-[28px_minmax(180px,1fr)_85px_60px_95px_70px_105px_44px]";

export function LineTable({
  lines,
  onLinesChange,
  lineMeta,
  onLineMetaChange,
  stockItems,
  taxRates,
  defaultLedgerId,
  defaultTaxRateId,
  onOpenCreateItem,
  fieldErrors = {},
  className,
}: LineTableProps) {
  // Calculate line amount: Qty * Rate - Discount
  const computeAmount = (qty: string, rate: string, disc: string) => {
    try {
      const q = new Decimal(qty || "0");
      const r = new Decimal(rate || "0");
      const d = new Decimal(disc || "0");
      return q.times(r).minus(d).toFixed(2);
    } catch {
      return "0.00";
    }
  };

  const handleUpdateLine = (index: number, patch: Partial<FlowLine>) => {
    const updated = lines.map((l, i) => (i === index ? { ...l, ...patch } : l));
    onLinesChange(updated);
  };

  const handleUpdateMeta = (key: string, patch: Partial<LineExtraMeta>) => {
    const existing: LineExtraMeta = lineMeta[key] ?? {
      hsnSac: "",
      unit: "Nos",
      discountMode: "amount",
      discountPercent: "0",
    };
    onLineMetaChange({
      ...lineMeta,
      [key]: {
        ...existing,
        ...patch,
      },
    });
  };

  const handleAddLine = () => {
    const newKey = `line-${Date.now()}`;
    const newLine: FlowLine = {
      key: newKey,
      accountId: defaultLedgerId,
      description: "",
      quantity: "1",
      rate: "0.00",
      discount: "0.00",
      stockItemId: null,
      taxRateId: defaultTaxRateId ?? (taxRates[0]?.id ?? null),
    };
    onLinesChange([...lines, newLine]);
  };

  const handleRemoveLine = (index: number) => {
    if (lines.length <= 1) {
      // Keep at least one empty line
      onLinesChange([
        {
          key: `line-${Date.now()}`,
          accountId: defaultLedgerId,
          description: "",
          quantity: "1",
          rate: "0.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: defaultTaxRateId ?? null,
        },
      ]);
      return;
    }
    const updated = lines.filter((_, i) => i !== index);
    onLinesChange(updated);
  };

  const handleDuplicateLine = (index: number) => {
    const target = lines[index];
    if (!target) return;
    const newKey = `line-${Date.now()}`;
    const copy: FlowLine = {
      ...target,
      key: newKey,
    };
    const updated = [...lines];
    updated.splice(index + 1, 0, copy);
    onLinesChange(updated);

    if (lineMeta[target.key]) {
      onLineMetaChange({
        ...lineMeta,
        [newKey]: { ...lineMeta[target.key]! },
      });
    }
  };

  const handleSelectStockItem = (
    index: number,
    item: InventoryMasters["stockItems"][number],
  ) => {
    const targetLine = lines[index];
    if (!targetLine) return;

    handleUpdateLine(index, {
      stockItemId: item.id,
      description: item.name,
      rate: targetLine.rate || "0.00",
    });

    handleUpdateMeta(targetLine.key, {
      hsnSac: item.hsnSac ?? "",
      unit: item.baseUnit ?? "Nos",
    });
  };

  // Excel multi-row paste handler
  const handlePaste = (e: React.ClipboardEvent, startIndex: number) => {
    const text = e.clipboardData.getData("text/plain");
    if (!text || (!text.includes("\t") && !text.includes("\n"))) return;

    e.preventDefault();
    const rows = text
      .split(/\r?\n/)
      .map((r) => r.split("\t"))
      .filter((cols) => cols.some((c) => c.trim().length > 0));

    if (rows.length === 0) return;

    const newLines = [...lines];
    const newMeta = { ...lineMeta };

    rows.forEach((row, offset) => {
      const targetIdx = startIndex + offset;
      const desc = row[0]?.trim() || "";
      const qty = row[1]?.trim().replace(/[^\d.]/g, "") || "1";
      const rate = row[2]?.trim().replace(/[^\d.]/g, "") || "0.00";
      const hsn = row[3]?.trim();

      const key = `paste-${Date.now()}-${offset}`;
      const lineData: FlowLine = {
        key,
        accountId: defaultLedgerId,
        description: desc,
        quantity: qty,
        rate: Number.isNaN(Number(rate)) ? "0.00" : Number(rate).toFixed(2),
        discount: "0.00",
        stockItemId: null,
        taxRateId: defaultTaxRateId ?? null,
      };

      const defaultMeta: LineExtraMeta = {
        hsnSac: hsn || "",
        unit: "Nos",
        discountMode: "amount",
        discountPercent: "0",
      };

      if (targetIdx < newLines.length) {
        newLines[targetIdx] = { ...lineData, key: newLines[targetIdx]!.key };
        newMeta[newLines[targetIdx]!.key] = defaultMeta;
      } else {
        newLines.push(lineData);
        newMeta[key] = defaultMeta;
      }
    });

    onLinesChange(newLines);
    onLineMetaChange(newMeta);
  };

  // Total units for bottom counter
  const totalQty = lines.reduce((acc, l) => acc + Number(l.quantity || "0"), 0);

  return (
    <div className={cn("flex flex-col gap-1 w-full", className)}>
      {/* Table Header: Shared CSS grid, never wrapping, unit/currency in cells (D9) */}
      <div
        className={cn(
          "grid gap-2 border-b border-paper-border pb-2 text-[11px] font-semibold text-paper-muted uppercase tracking-wider select-none items-center",
          TABLE_GRID_COLS,
        )}
      >
        <div className="text-center">#</div>
        <div className="text-left whitespace-nowrap">Item & Description</div>
        <div className="text-left whitespace-nowrap">HSN/SAC</div>
        <div className="text-right whitespace-nowrap">Qty</div>
        <div className="text-right whitespace-nowrap">Rate</div>
        <div className="text-center whitespace-nowrap">Tax</div>
        <div className="text-right whitespace-nowrap">Amount</div>
        <div className="w-11" />
      </div>

      {/* Line Items Rows */}
      <div className="space-y-1">
        {lines.map((line, idx) => {
          const meta: LineExtraMeta = lineMeta[line.key] ?? {
            hsnSac: "",
            unit: "Nos",
            discountMode: "amount",
            discountPercent: "0",
          };
          const selectedTax = taxRates.find((t) => t.id === line.taxRateId);
          const lineTotal = computeAmount(line.quantity, line.rate, line.discount);

          return (
            <div
              key={line.key}
              className={cn(
                "group relative grid gap-2 items-center rounded-sm py-1 transition-colors hover:bg-paper-accent/60",
                TABLE_GRID_COLS,
              )}
            >
              {/* 1. Row index */}
              <div className="flex items-center justify-center text-xs text-paper-muted">
                <span className="tabular-nums lining-nums text-[11px]">{idx + 1}</span>
              </div>

              {/* 2. Item & Description */}
              <div className="flex flex-col gap-0.5 min-w-0">
                <div className="flex items-center gap-1 min-w-0">
                  <input
                    id={`line-${idx}-item`}
                    type="text"
                    value={line.description}
                    onChange={(e) => handleUpdateLine(idx, { description: e.target.value })}
                    onPaste={(e) => handlePaste(e, idx)}
                    placeholder="Item name or description…"
                    className={cn(
                      "h-8 w-full rounded-sm border-0 bg-transparent px-2 text-xs font-medium text-paper-foreground placeholder:text-paper-muted hover:bg-paper-accent/40 focus:bg-paper focus:ring-1 focus:ring-primary outline-hidden",
                      (fieldErrors[`lines.${idx}.accountId`] || fieldErrors[`lines.${idx}.description`]) &&
                        "border border-rose-500 ring-1 ring-rose-500 bg-rose-50/20 dark:bg-rose-950/20",
                    )}
                    aria-invalid={Boolean(fieldErrors[`lines.${idx}.accountId`] || fieldErrors[`lines.${idx}.description`])}
                  />
                  {stockItems.length > 0 && (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <button
                            type="button"
                            className="p-1 text-paper-muted hover:text-paper-foreground voucher-no-print shrink-0"
                            title="Pick from stock items"
                          />
                        }
                      >
                        <ChevronDownIcon className="size-3" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="w-64 max-h-56 overflow-y-auto">
                        {onOpenCreateItem && (
                          <>
                            <DropdownMenuItem
                              onClick={() => onOpenCreateItem(line.description)}
                              className="font-medium text-primary focus:bg-primary/10"
                            >
                              <PlusIcon className="mr-2 size-3.5" />
                              <span>Create item inline</span>
                            </DropdownMenuItem>
                            <div className="my-1 h-px bg-paper-border" />
                          </>
                        )}
                        {stockItems.map((s) => (
                          <DropdownMenuItem
                            key={s.id}
                            onClick={() => handleSelectStockItem(idx, s)}
                            className="flex items-center justify-between"
                          >
                            <span className="truncate">{s.name}</span>
                            {s.hsnSac && (
                              <span className="tabular-nums lining-nums text-[10px] text-paper-muted">
                                {s.hsnSac}
                              </span>
                            )}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
                {(fieldErrors[`lines.${idx}.accountId`] || fieldErrors[`lines.${idx}.description`]) && (
                  <span className="text-[10px] font-medium text-rose-600 dark:text-rose-400 pl-1">
                    {fieldErrors[`lines.${idx}.accountId`] || fieldErrors[`lines.${idx}.description`] || "Please select an item"}
                  </span>
                )}
              </div>

              {/* 3. HSN/SAC */}
              <div>
                <input
                  type="text"
                  value={meta.hsnSac || ""}
                  onChange={(e) => handleUpdateMeta(line.key, { hsnSac: e.target.value })}
                  placeholder="HSN/SAC"
                  className="h-8 w-full rounded-sm border-0 bg-transparent px-2 tabular-nums lining-nums text-xs text-paper-foreground placeholder:text-paper-muted hover:bg-paper-accent/40 focus:bg-paper focus:ring-1 focus:ring-primary outline-hidden"
                />
              </div>

              {/* 4. Quantity */}
              <div>
                <input
                  id={`line-${idx}-qty`}
                  type="text"
                  value={line.quantity}
                  onChange={(e) => handleUpdateLine(idx, { quantity: e.target.value })}
                  className={cn(
                    "h-8 w-full rounded-sm border-0 bg-transparent px-1.5 text-right tabular-nums lining-nums text-xs text-paper-foreground hover:bg-paper-accent/40 focus:bg-paper focus:ring-1 focus:ring-primary outline-hidden",
                    fieldErrors[`lines.${idx}.quantity`] && "border border-rose-500 ring-1 ring-rose-500 bg-rose-50/20",
                  )}
                  aria-invalid={Boolean(fieldErrors[`lines.${idx}.quantity`])}
                />
              </div>

              {/* 5. Rate (with INR formatting) */}
              <div className="relative flex items-center">
                <span className="pointer-events-none absolute left-1 text-[11px] text-paper-muted">₹</span>
                <input
                  id={`line-${idx}-rate`}
                  type="text"
                  value={line.rate}
                  onChange={(e) => handleUpdateLine(idx, { rate: e.target.value })}
                  className={cn(
                    "h-8 w-full rounded-sm border-0 bg-transparent pl-4 pr-1.5 text-right tabular-nums lining-nums text-xs text-paper-foreground hover:bg-paper-accent/40 focus:bg-paper focus:ring-1 focus:ring-primary outline-hidden",
                    fieldErrors[`lines.${idx}.rate`] && "border border-rose-500 ring-1 ring-rose-500 bg-rose-50/20",
                  )}
                  aria-invalid={Boolean(fieldErrors[`lines.${idx}.rate`])}
                />
              </div>

              {/* 6. Tax Select */}
              <div className="flex justify-center">
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <button
                        id={`line-${idx}-tax`}
                        type="button"
                        className="inline-flex h-8 items-center gap-1 rounded-sm px-1.5 text-xs text-paper-foreground hover:bg-paper-accent/50"
                      />
                    }
                  >
                    <span className="tabular-nums lining-nums text-xs font-medium">
                      {selectedTax ? `${selectedTax.rate}%` : "0%"}
                    </span>
                    <ChevronDownIcon className="size-3 text-paper-muted voucher-no-print" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="center" className="w-36">
                    {taxRates.map((t) => (
                      <DropdownMenuItem
                        key={t.id}
                        onClick={() => handleUpdateLine(idx, { taxRateId: t.id })}
                      >
                        <span className="tabular-nums lining-nums text-xs">{t.label || `${t.rate}%`}</span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* 7. Amount */}
              <div className="flex items-center justify-end pr-1 text-right">
                <span className="tabular-nums lining-nums text-xs font-semibold text-paper-foreground">
                  {formatInr(lineTotal)}
                </span>
              </div>

              {/* 8. Action Tools (in separate 44px column, never displacing amount) */}
              <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity voucher-no-print pr-1">
                <button
                  type="button"
                  onClick={() => handleDuplicateLine(idx)}
                  className="p-1 text-paper-muted hover:text-paper-foreground transition-colors"
                  title="Duplicate row"
                >
                  <CopyIcon className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveLine(idx)}
                  className="p-1 text-paper-muted hover:text-rose-600 transition-colors"
                  title="Delete row"
                >
                  <TrashIcon className="size-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Dashed "+ Add a line" button row with unit counter on left */}
      <div className="pt-2 flex items-center justify-between voucher-no-print">
        <button
          id="add-line-button"
          type="button"
          onClick={handleAddLine}
          className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-dashed border-paper-border bg-paper-accent/40 px-4 text-xs font-medium text-paper-foreground hover:border-paper-border hover:bg-paper-accent hover:text-primary transition-colors"
        >
          <PlusIcon className="size-3.5" />
          <span>Add a line</span>
        </button>

        <span className="text-[11px] text-paper-muted tabular-nums lining-nums">
          {lines.length} line(s) · {totalQty} total units
        </span>
      </div>
    </div>
  );
}
