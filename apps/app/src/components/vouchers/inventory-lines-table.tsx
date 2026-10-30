"use client";

import React from "react";
import Decimal from "decimal.js";
import { type VoucherStockLineInput } from "@indisoftpro/kernel";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { PlusIcon, XIcon } from "@indisoftpro/ui/components/ui/icons";

interface InventoryLinesTableProps {
  lines: VoucherStockLineInput[];
  onChange: (lines: VoucherStockLineInput[]) => void;
  stockItems: Array<{
    id: string;
    name: string;
    baseUnit: string | null;
    hsnSac: string | null;
  }>;
  godowns: Array<{ id: string; name: string }>;
}

export function InventoryLinesTable({
  lines,
  onChange,
  stockItems,
  godowns,
}: InventoryLinesTableProps) {
  const addLine = () => {
    onChange([
      ...lines,
      {
        stockItemId: stockItems[0]?.id || null,
        stockItemName: stockItems[0]?.name || "",
        godownId: godowns[0]?.id || null,
        godownName: godowns[0]?.name || null,
        quantity: "1.0000",
        rate: "0.00",
        amount: "0.00",
        unitSymbol: stockItems[0]?.baseUnit || "Nos",
        hsnSac: stockItems[0]?.hsnSac || null,
      },
    ]);
  };

  const removeLine = (index: number) => {
    onChange(lines.filter((_, i) => i !== index));
  };

  const updateLine = (
    index: number,
    field: keyof VoucherStockLineInput,
    value: any,
  ) => {
    const updated = [...lines];
    const current = updated[index];
    if (!current) return;
    const line = { ...current, [field]: value };

    // Auto-recalculate amount when quantity or rate changes
    if (field === "quantity" || field === "rate") {
      try {
        const qty = new Decimal(
          field === "quantity" ? value || 0 : line.quantity || 0,
        );
        const rate = new Decimal(
          field === "rate" ? value || 0 : line.rate || 0,
        );
        line.amount = qty.times(rate).toFixed(2);
      } catch {
        // keep old amount
      }
    }

    if (field === "stockItemId") {
      const it = stockItems.find((s) => s.id === value);
      if (it) {
        line.stockItemName = it.name;
        line.unitSymbol = it.baseUnit;
        line.hsnSac = it.hsnSac;
      }
    }

    if (field === "godownId") {
      const gd = godowns.find((g) => g.id === value);
      if (gd) {
        line.godownName = gd.name;
      }
    }

    updated[index] = line;
    onChange(updated);
  };

  const totalInventoryAmount = lines.reduce((sum, l) => {
    try {
      return sum.plus(new Decimal(l.amount || 0));
    } catch {
      return sum;
    }
  }, new Decimal(0));

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">
            Item Allocations & Inventory
          </h4>
          <p className="text-[11px] text-muted-foreground">
            Track godown movements, batches, serials and itemized quantities
          </p>
        </div>
        <div className="text-right">
          <span className="text-xs text-muted-foreground mr-2">
            Total Items Value:
          </span>
          <span className="text-sm font-bold font-mono text-foreground">
            ₹{totalInventoryAmount.toFixed(2)}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b text-muted-foreground text-left">
              <th className="pb-2 font-medium">Stock Item</th>
              <th className="pb-2 font-medium w-36">Godown / Location</th>
              <th className="pb-2 font-medium w-28">Batch / Serial</th>
              <th className="pb-2 font-medium w-24 text-right">Qty</th>
              <th className="pb-2 font-medium w-16">Unit</th>
              <th className="pb-2 font-medium w-24 text-right">Rate (₹)</th>
              <th className="pb-2 font-medium w-28 text-right">Amount (₹)</th>
              <th className="pb-2 w-8"></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {lines.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  className="py-6 text-center text-xs text-muted-foreground"
                >
                  No inventory lines added. Click "Add Item Line" below to
                  attach stock movement.
                </td>
              </tr>
            ) : (
              lines.map((line, idx) => (
                <tr key={idx} className="hover:bg-muted/40 transition-colors">
                  <td className="py-2 pr-2">
                    <select
                      value={line.stockItemId || ""}
                      onChange={(e) =>
                        updateLine(idx, "stockItemId", e.target.value)
                      }
                      className="w-full rounded border bg-background px-2 py-1 text-xs"
                    >
                      <option value="">Select Item...</option>
                      {stockItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2 pr-2">
                    <select
                      value={line.godownId || ""}
                      onChange={(e) =>
                        updateLine(idx, "godownId", e.target.value)
                      }
                      className="w-full rounded border bg-background px-2 py-1 text-xs"
                    >
                      <option value="">Main Location</option>
                      {godowns.map((gd) => (
                        <option key={gd.id} value={gd.id}>
                          {gd.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2 pr-2">
                    <Input
                      value={line.batchName || line.serialNumber || ""}
                      onChange={(e) =>
                        updateLine(idx, "batchName", e.target.value)
                      }
                      placeholder="Batch/SN"
                      className="h-7 text-xs"
                    />
                  </td>
                  <td className="py-2 pr-2">
                    <Input
                      type="number"
                      step="0.0001"
                      value={line.quantity}
                      onChange={(e) =>
                        updateLine(idx, "quantity", e.target.value)
                      }
                      className="h-7 text-xs text-right font-mono"
                    />
                  </td>
                  <td className="py-2 pr-2 text-muted-foreground font-mono">
                    {line.unitSymbol || "Nos"}
                  </td>
                  <td className="py-2 pr-2">
                    <Input
                      type="number"
                      step="0.01"
                      value={line.rate}
                      onChange={(e) => updateLine(idx, "rate", e.target.value)}
                      className="h-7 text-xs text-right font-mono"
                    />
                  </td>
                  <td className="py-2 pr-2 text-right font-mono font-medium text-foreground">
                    ₹{line.amount}
                  </td>
                  <td className="py-2 text-center">
                    <button
                      type="button"
                      onClick={() => removeLine(idx)}
                      className="text-muted-foreground hover:text-destructive p-1 rounded"
                    >
                      <XIcon className="size-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={addLine}
        className="text-xs h-7 gap-1"
      >
        <PlusIcon className="size-3.5" />
        <span>Add Item Line</span>
      </Button>
    </div>
  );
}
