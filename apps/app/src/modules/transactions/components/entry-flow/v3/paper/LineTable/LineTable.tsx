/* eslint-disable indisoftpro/no-raw-design-tokens */
"use client";

import * as React from "react";
import Decimal from "decimal.js";
import type { FlowLine } from "@indisoftpro/services/transactions/flows";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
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
  SearchIcon,
  PackageIcon,
  FileTextIcon,
  XIcon,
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
  stockItems: StockItemOption[];
  taxRates: TaxRateOption[];
  defaultLedgerId: string;
  defaultTaxRateId?: string | null;
  onOpenCreateItem?: (initialName?: string, lineIndex?: number) => void;
  fieldErrors?: Record<string, string>;
  className?: string;
}

const TABLE_GRID_COLS = "grid-cols-[28px_minmax(210px,1fr)_90px_65px_100px_75px_110px_44px]";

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
  const [activeDropdownIndex, setActiveDropdownIndex] = React.useState<number | null>(null);
  const [rowSearchFilter, setRowSearchFilter] = React.useState<Record<number, string>>({});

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

  const handleSelectStockItem = (index: number, item: StockItemOption) => {
    const targetLine = lines[index];
    if (!targetLine) return;

    // Match tax rate slab if available
    let matchedTaxRateId = targetLine.taxRateId;
    if (item.gstRate && taxRates.length > 0) {
      const parsedGst = Number(item.gstRate);
      const found = taxRates.find((t) => Number(t.rate) === parsedGst);
      if (found) {
        matchedTaxRateId = found.id;
      }
    }

    const defaultRate = item.standardSellingPrice || targetLine.rate || "0.00";
    const lineAccountId = item.incomeAccountId || defaultLedgerId;

    handleUpdateLine(index, {
      stockItemId: item.id,
      description: item.name,
      rate: defaultRate,
      accountId: lineAccountId,
      taxRateId: matchedTaxRateId,
    });

    handleUpdateMeta(targetLine.key, {
      hsnSac: item.hsnSac ?? "",
      unit: item.baseUnit ?? (item.itemType === "service" ? "Hrs" : "Nos"),
    });

    setActiveDropdownIndex(null);
  };

  const handleClearSelectedItem = (index: number) => {
    const targetLine = lines[index];
    if (!targetLine) return;
    handleUpdateLine(index, {
      stockItemId: null,
      description: "",
      rate: "0.00",
    });
    handleUpdateMeta(targetLine.key, {
      hsnSac: "",
      unit: "Nos",
    });
  };

  // Excel multi-row paste handler
  const _handlePaste = (e: React.ClipboardEvent, startIndex: number) => {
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

      // Attempt matching pasted name to catalog
      const matched = stockItems.find(
        (s) => s.name.toLowerCase() === desc.toLowerCase(),
      );

      const key = `paste-${Date.now()}-${offset}`;
      const lineData: FlowLine = {
        key,
        accountId: matched?.incomeAccountId || defaultLedgerId,
        description: matched?.name || desc,
        quantity: qty,
        rate: matched?.standardSellingPrice || (Number.isNaN(Number(rate)) ? "0.00" : Number(rate).toFixed(2)),
        discount: "0.00",
        stockItemId: matched?.id || null,
        taxRateId: defaultTaxRateId ?? null,
      };

      const defaultMeta: LineExtraMeta = {
        hsnSac: matched?.hsnSac || hsn || "",
        unit: matched?.baseUnit || "Nos",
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
    <div data-testid="line-items-table" className={cn("flex flex-col gap-1 w-full", className)}>
      <table className="w-full border-collapse" data-testid="line-items-table-element">
        <thead>
          <tr
            className={cn(
              "grid gap-2 border-b border-paper-border pb-2 text-[11px] font-semibold text-paper-muted uppercase tracking-wider select-none items-center",
              TABLE_GRID_COLS,
            )}
          >
            <th className="text-center font-semibold">#</th>
            <th className="text-left whitespace-nowrap font-semibold">Item &amp; Description</th>
            <th className="text-left whitespace-nowrap font-semibold">HSN Code</th>
            <th className="text-right whitespace-nowrap font-semibold">Qty</th>
            <th className="text-right whitespace-nowrap font-semibold">Rate</th>
            <th className="text-center whitespace-nowrap font-semibold">Tax %</th>
            <th className="text-right whitespace-nowrap font-semibold">Amount</th>
            <th className="w-11" />
          </tr>
        </thead>

        {/* Line Items Rows */}
        <tbody className="space-y-1.5 block">
          {lines.map((line, idx) => {
            const meta: LineExtraMeta = lineMeta[line.key] ?? {
              hsnSac: "",
              unit: "Nos",
              discountMode: "amount",
              discountPercent: "0",
            };
            const selectedTax = taxRates.find((t) => t.id === line.taxRateId);
            const lineTotal = computeAmount(line.quantity, line.rate, line.discount);
            const selectedStockItem = stockItems.find((s) => s.id === line.stockItemId);

            const hasItemError = Boolean(
              fieldErrors[`lines.${idx}.stockItemId`] ||
              fieldErrors[`lines.${idx}.accountId`] ||
              fieldErrors[`lines.${idx}.description`] ||
              (!line.stockItemId && line.description.trim().length > 0)
            );

            const searchFilter = (rowSearchFilter[idx] || "").toLowerCase().trim();
            const filteredItems = stockItems.filter((s) => {
              if (!searchFilter) return true;
              return (
                s.name.toLowerCase().includes(searchFilter) ||
                (s.hsnSac && s.hsnSac.toLowerCase().includes(searchFilter))
              );
            });

            return (
              <tr
                key={line.key}
                data-testid="line-row"
                className={cn(
                  "group relative grid gap-2 items-center rounded-sm py-1.5 transition-colors hover:bg-paper-accent/60",
                  TABLE_GRID_COLS,
                )}
              >
                {/* 1. Row index */}
                <td className="flex items-center justify-center text-xs text-paper-muted">
                  <span className="tabular-nums lining-nums text-[11px]">{idx + 1}</span>
                </td>

                {/* 2. Item & Description Combobox Cell */}
                <td className="flex flex-col gap-0.5 min-w-0">
                {selectedStockItem ? (
                  /* Item Already Selected State */
                  <div className="flex items-center justify-between gap-1.5 rounded-md border border-paper-border/80 bg-paper px-2 py-1 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {selectedStockItem.itemType === "stock" ? (
                        <PackageIcon className="size-3.5 shrink-0 text-emerald-600" />
                      ) : (
                        <FileTextIcon className="size-3.5 shrink-0 text-sky-600" />
                      )}
                      <div className="flex flex-col min-w-0">
                        <span className="truncate text-xs font-semibold text-paper-foreground">
                          {selectedStockItem.name}
                        </span>
                        <div className="flex items-center gap-1.5 text-[10px]">
                          {selectedStockItem.itemType === "stock" ? (
                            Number(selectedStockItem.currentStock || 0) <= 0 ? (
                              <span className="font-semibold text-rose-600 dark:text-rose-400">
                                ⚠️ Low stock (0)
                              </span>
                            ) : (
                              <span className="text-paper-muted">
                                {selectedStockItem.currentStock} {selectedStockItem.baseUnit || "Nos"} available
                              </span>
                            )
                          ) : (
                            <span className="font-medium text-sky-600 dark:text-sky-400">
                              Service
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleClearSelectedItem(idx)}
                      className="p-1 text-paper-muted hover:text-paper-foreground transition-colors shrink-0 voucher-no-print"
                      title="Change item"
                    >
                      <XIcon className="size-3" />
                    </button>
                  </div>
                ) : (
                  /* Item Combobox Trigger State */
                  <div className="relative">
                    <DropdownMenu
                      open={activeDropdownIndex === idx}
                      onOpenChange={(isOpen) => {
                        setActiveDropdownIndex(isOpen ? idx : null);
                        if (!isOpen) {
                          setRowSearchFilter((prev) => ({ ...prev, [idx]: "" }));
                        }
                      }}
                    >
                      <DropdownMenuTrigger
                        render={
                          <button
                            id={`line-${idx}-item`}
                            type="button"
                            className={cn(
                              "flex h-8 w-full items-center justify-between rounded-md border px-2 text-left text-xs transition-colors",
                              hasItemError
                                ? "border-rose-500 bg-rose-50/20 text-rose-900 ring-1 ring-rose-500 dark:bg-rose-950/20 dark:text-rose-200"
                                : "border-paper-border bg-paper hover:bg-paper-accent/40 text-paper-muted",
                            )}
                            aria-invalid={hasItemError}
                          />
                        }
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <SearchIcon className="size-3 shrink-0 text-paper-muted" />
                          <span className="truncate text-xs">
                            {line.description.trim() || "Select or add item/service…"}
                          </span>
                        </div>
                        <ChevronDownIcon className="size-3 text-paper-muted shrink-0" />
                      </DropdownMenuTrigger>

                      <DropdownMenuContent
                        align="start"
                        className="w-80 max-h-80 overflow-y-auto p-1 z-50 bg-popover"
                      >
                        {/* Search Input */}
                        <div className="p-1 pb-1.5 border-b border-border/60">
                          <input
                            type="text"
                            value={rowSearchFilter[idx] || ""}
                            onChange={(e) =>
                              setRowSearchFilter((prev) => ({
                                ...prev,
                                [idx]: e.target.value,
                              }))
                            }
                            placeholder="Type item name, HSN, or add new…"
                            className="h-8 w-full rounded-md border border-border/80 bg-background px-2.5 text-xs outline-hidden focus:border-primary"
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                            autoFocus
                          />
                        </div>

                        {/* Quick-add option */}
                        {onOpenCreateItem && (
                          <DropdownMenuItem
                            onClick={() =>
                              onOpenCreateItem(rowSearchFilter[idx] || line.description, idx)
                            }
                            className="flex items-center gap-2 font-medium text-primary focus:bg-primary/10 my-1"
                          >
                            <PlusIcon className="size-3.5" />
                            <span>
                              {rowSearchFilter[idx]?.trim()
                                ? `＋ Add "${rowSearchFilter[idx].trim()}" as new item/service`
                                : "＋ Add new item or service"}
                            </span>
                          </DropdownMenuItem>
                        )}

                        <div className="my-1 h-px bg-border/60" />

                        {/* Item list */}
                        {filteredItems.length === 0 ? (
                          <div className="p-3 text-center text-xs text-muted-foreground">
                            No matching items found.
                          </div>
                        ) : (
                          filteredItems.map((item) => {
                            const isGoods = item.itemType === "stock";
                            const isOutOfStock = isGoods && Number(item.currentStock || 0) <= 0;

                            return (
                              <DropdownMenuItem
                                key={item.id}
                                onClick={() => handleSelectStockItem(idx, item)}
                                className="flex flex-col items-start gap-1 p-2 rounded-md cursor-pointer hover:bg-accent focus:bg-accent"
                              >
                                <div className="flex items-center justify-between w-full">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    {isGoods ? (
                                      <PackageIcon className="size-3 text-emerald-600 shrink-0" />
                                    ) : (
                                      <FileTextIcon className="size-3 text-sky-600 shrink-0" />
                                    )}
                                    <span className="font-semibold text-xs text-foreground truncate">
                                      {item.name}
                                    </span>
                                  </div>
                                  <span
                                    className={cn(
                                      "px-1.5 py-0.2 rounded text-[10px] font-medium shrink-0",
                                      isGoods
                                        ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                                        : "bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300",
                                    )}
                                  >
                                    {isGoods ? "Goods" : "Service"}
                                  </span>
                                </div>

                                <div className="flex items-center justify-between w-full text-[11px] text-muted-foreground">
                                  <div className="flex items-center gap-2">
                                    {item.hsnSac && <span>HSN: {item.hsnSac}</span>}
                                    {item.gstRate && <span>{item.gstRate}% GST</span>}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {item.standardSellingPrice && (
                                      <span className="font-medium text-foreground">
                                        ₹{item.standardSellingPrice}
                                      </span>
                                    )}
                                    {isGoods && (
                                      <span
                                        className={cn(
                                          "tabular-nums lining-nums",
                                          isOutOfStock
                                            ? "text-rose-600 dark:text-rose-400 font-semibold"
                                            : "text-muted-foreground",
                                        )}
                                      >
                                        {isOutOfStock
                                          ? "⚠️ 0 stock"
                                          : `${item.currentStock} ${item.baseUnit || ""}`}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </DropdownMenuItem>
                            );
                          })
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )}

                {hasItemError && (
                  <span className="text-[10px] font-medium text-rose-600 dark:text-rose-400 pl-1">
                    {fieldErrors[`lines.${idx}.stockItemId`] ||
                      fieldErrors[`lines.${idx}.accountId`] ||
                      "Choose an item from your catalog or add a new one."}
                  </span>
                )}
              </td>

                {/* 3. HSN/SAC */}
                <td>
                  <input
                    type="text"
                    value={meta.hsnSac || ""}
                    onChange={(e) => handleUpdateMeta(line.key, { hsnSac: e.target.value })}
                    placeholder="HSN/SAC"
                    className="h-8 w-full rounded-sm border-0 bg-transparent px-2 tabular-nums lining-nums text-xs text-paper-foreground placeholder:text-paper-muted hover:bg-paper-accent/40 focus:bg-paper focus:ring-1 focus:ring-primary outline-hidden"
                  />
                </td>

                {/* 4. Quantity */}
                <td>
                  <input
                    id={`line-${idx}-qty`}
                    type="text"
                    placeholder="Qty"
                    aria-label="Quantity"
                    value={line.quantity}
                    onChange={(e) => handleUpdateLine(idx, { quantity: e.target.value })}
                    className={cn(
                      "h-8 w-full rounded-sm border-0 bg-transparent px-1.5 text-right tabular-nums lining-nums text-xs text-paper-foreground hover:bg-paper-accent/40 focus:bg-paper focus:ring-1 focus:ring-primary outline-hidden",
                      fieldErrors[`lines.${idx}.quantity`] && "border border-rose-500 ring-1 ring-rose-500 bg-rose-50/20",
                    )}
                    aria-invalid={Boolean(fieldErrors[`lines.${idx}.quantity`])}
                  />
                </td>

                {/* 5. Rate (with INR formatting) */}
                <td className="relative flex items-center">
                  <span className="pointer-events-none absolute left-1 text-[11px] text-paper-muted">₹</span>
                  <input
                    id={`line-${idx}-rate`}
                    type="text"
                    placeholder="Rate"
                    aria-label="Rate"
                    value={line.rate}
                    onChange={(e) => handleUpdateLine(idx, { rate: e.target.value })}
                    className={cn(
                      "h-8 w-full rounded-sm border-0 bg-transparent pl-4 pr-1.5 text-right tabular-nums lining-nums text-xs text-paper-foreground hover:bg-paper-accent/40 focus:bg-paper focus:ring-1 focus:ring-primary outline-hidden",
                      fieldErrors[`lines.${idx}.rate`] && "border border-rose-500 ring-1 ring-rose-500 bg-rose-50/20",
                    )}
                    aria-invalid={Boolean(fieldErrors[`lines.${idx}.rate`])}
                  />
                </td>

                {/* 6. Tax Select */}
                <td className="flex justify-center">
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
                </td>

                {/* 7. Amount */}
                <td className="flex items-center justify-end pr-1 text-right">
                  <span className="tabular-nums lining-nums text-xs font-semibold text-paper-foreground">
                    {formatInr(lineTotal)}
                  </span>
                </td>

                {/* 8. Action Tools (in separate 44px column, never displacing amount) */}
                <td className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity voucher-no-print pr-1">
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
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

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
