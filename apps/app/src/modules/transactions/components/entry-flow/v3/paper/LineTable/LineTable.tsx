"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { FlowLine } from "@indisoftpro/services/transactions/flows";
import type { InventoryMasters } from "@/app/(shell)/vouchers/actions";
import { Button } from "@indisoftpro/ui/components/ui/button";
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
  MoreHorizontalIcon,
  SparklesIcon,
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
  className?: string;
}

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
      const newKey = `line-${Date.now()}`;
      onLinesChange([
        {
          key: newKey,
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
    onLinesChange(lines.filter((_, i) => i !== index));
  };

  const handleDuplicateLine = (index: number) => {
    const target = lines[index];
    if (!target) return;
    const newKey = `line-${Date.now()}`;
    const copy: FlowLine = {
      ...target,
      key: newKey,
    };
    const nextLines = [...lines];
    nextLines.splice(index + 1, 0, copy);
    if (lineMeta[target.key]) {
      onLineMetaChange({
        ...lineMeta,
        [newKey]: { ...lineMeta[target.key]! },
      });
    }
    onLinesChange(nextLines);
  };

  const handleSelectStockItem = (index: number, item: InventoryMasters["stockItems"][number]) => {
    const current = lines[index];
    if (!current) return;

    handleUpdateLine(index, {
      stockItemId: item.id,
      description: item.name,
    });

    handleUpdateMeta(current.key, {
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

  // Totals calculations for summary row
  const totalQty = lines.reduce((acc, l) => acc + Number(l.quantity || "0"), 0);
  const subtotal = lines.reduce(
    (acc, l) => acc.plus(computeAmount(l.quantity, l.rate, l.discount)),
    new Decimal(0),
  );

  return (
    <div className={cn("flex flex-col gap-1 w-full", className)}>
      {/* Table Header: Sentence case, 8pt, muted, perfectly aligned */}
      <div className="grid grid-cols-12 gap-2 border-b border-slate-200/90 pb-2 text-[11px] font-medium text-zinc-500 uppercase tracking-wider select-none">
        <div className="col-span-1 text-center">#</div>
        <div className="col-span-4 text-left">Item & Description</div>
        <div className="col-span-2 text-left">HSN/SAC</div>
        <div className="col-span-1 text-right">Qty</div>
        <div className="col-span-2 text-right">Rate (₹)</div>
        <div className="col-span-1 text-center">Tax</div>
        <div className="col-span-1 text-right">Amount (₹)</div>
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
              className="group relative grid grid-cols-12 gap-2 items-center rounded-md py-1.5 transition-colors hover:bg-slate-50/70"
            >
              {/* Row index + Drag tool */}
              <div className="col-span-1 flex items-center justify-center gap-0.5 text-xs text-zinc-400">
                <MoreHorizontalIcon className="size-3 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer voucher-no-print" />
                <span className="tabular-nums text-[11px]">{idx + 1}</span>
              </div>

              {/* Item & Description with auto-growing input and stock lookup */}
              <div className="col-span-4 flex flex-col gap-1">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={line.description}
                    onChange={(e) => handleUpdateLine(idx, { description: e.target.value })}
                    onPaste={(e) => handlePaste(e, idx)}
                    placeholder="Search or enter item name..."
                    className="h-8 w-full rounded border-0 bg-transparent px-2 text-xs font-medium text-zinc-900 placeholder:text-zinc-400 hover:bg-slate-100/60 focus:bg-white focus:ring-1 focus:ring-blue-500 outline-hidden"
                  />
                  {stockItems.length > 0 && (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <button
                            type="button"
                            className="p-1 text-zinc-400 hover:text-zinc-700 voucher-no-print"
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
                              className="font-medium text-blue-600 focus:bg-blue-50"
                            >
                              <PlusIcon className="mr-2 size-3.5" />
                              <span>Create item inline</span>
                            </DropdownMenuItem>
                            <div className="my-1 h-px bg-slate-100" />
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
                              <span className="tabular-nums text-[10px] text-zinc-400">
                                {s.hsnSac}
                              </span>
                            )}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              </div>

              {/* HSN/SAC */}
              <div className="col-span-2">
                <input
                  type="text"
                  value={meta.hsnSac || ""}
                  onChange={(e) => handleUpdateMeta(line.key, { hsnSac: e.target.value })}
                  placeholder="HSN/SAC"
                  className="h-8 w-full rounded border-0 bg-transparent px-2 tabular-nums text-xs text-zinc-700 placeholder:text-zinc-400 hover:bg-slate-100/60 focus:bg-white focus:ring-1 focus:ring-blue-500 outline-hidden"
                />
              </div>

              {/* Quantity */}
              <div className="col-span-1">
                <input
                  type="text"
                  value={line.quantity}
                  onChange={(e) => handleUpdateLine(idx, { quantity: e.target.value })}
                  className="h-8 w-full rounded border-0 bg-transparent px-1.5 text-right tabular-nums text-xs text-zinc-900 hover:bg-slate-100/60 focus:bg-white focus:ring-1 focus:ring-blue-500 outline-hidden"
                />
              </div>

              {/* Rate */}
              <div className="col-span-2">
                <input
                  type="text"
                  value={line.rate}
                  onChange={(e) => handleUpdateLine(idx, { rate: e.target.value })}
                  className="h-8 w-full rounded border-0 bg-transparent px-2 text-right tabular-nums text-xs text-zinc-900 hover:bg-slate-100/60 focus:bg-white focus:ring-1 focus:ring-blue-500 outline-hidden"
                />
              </div>

              {/* Tax Select */}
              <div className="col-span-1 flex justify-center">
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <button
                        type="button"
                        className="inline-flex h-8 items-center gap-1 rounded px-1.5 text-xs text-zinc-700 hover:bg-slate-100/60"
                      />
                    }
                  >
                    <span className="tabular-nums text-xs">
                      {selectedTax ? `${selectedTax.rate}%` : "0%"}
                    </span>
                    <ChevronDownIcon className="size-3 text-zinc-400 voucher-no-print" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="center" className="w-36">
                    {taxRates.map((t) => (
                      <DropdownMenuItem
                        key={t.id}
                        onClick={() => handleUpdateLine(idx, { taxRateId: t.id })}
                      >
                        <span className="tabular-nums text-xs">{t.label || `${t.rate}%`}</span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Amount Due Column + Row Action Menu */}
              <div className="col-span-1 flex items-center justify-end gap-1.5 pr-1">
                <span className="tabular-nums text-xs font-semibold text-zinc-900">
                  {formatInr(lineTotal)}
                </span>

                {/* Row Hover Tools: Duplicate & Delete */}
                <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity voucher-no-print">
                  <button
                    type="button"
                    onClick={() => handleDuplicateLine(idx)}
                    className="p-1 text-zinc-400 hover:text-zinc-700"
                    title="Duplicate row"
                  >
                    <CopyIcon className="size-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveLine(idx)}
                    className="p-1 text-zinc-400 hover:text-rose-600"
                    title="Delete row"
                  >
                    <TrashIcon className="size-3" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Dashed "+ Add a line" button row */}
      <div className="pt-2 voucher-no-print">
        <button
          type="button"
          onClick={handleAddLine}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50/50 text-xs font-medium text-zinc-600 hover:border-slate-400 hover:bg-slate-100 hover:text-zinc-900 transition-colors"
        >
          <PlusIcon className="size-3.5" />
          <span>Add a line</span>
        </button>
      </div>

      {/* Summary Row */}
      <div className="mt-2 grid grid-cols-12 gap-2 border-t border-slate-200/90 pt-2 text-xs font-semibold text-zinc-900">
        <div className="col-span-5 text-right font-medium text-zinc-500">Total Units:</div>
        <div className="col-span-2 tabular-nums text-left">{totalQty}</div>
        <div className="col-span-3 text-right font-medium text-zinc-500">Subtotal:</div>
        <div className="col-span-2 text-right tabular-nums">{formatInr(subtotal.toFixed(2))}</div>
      </div>
    </div>
  );
}
