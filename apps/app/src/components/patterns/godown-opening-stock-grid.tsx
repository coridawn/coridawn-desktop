"use client";

import React, { useMemo } from "react";
import Decimal from "decimal.js";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { GodownPicker } from "@/components/patterns/godown-picker";
import { PlusIcon, TrashIcon } from "@indisoftpro/ui/components/ui/icons";

export interface GodownOpeningRow {
  key: string;
  godownId: string;
  quantity: string;
  rate: string;
}

export interface GodownOpeningStockGridProps {
  godowns: ReadonlyArray<{ id: string; name: string }>;
  rows: GodownOpeningRow[];
  onChange: (rows: GodownOpeningRow[]) => void;
  defaultRate?: string;
  unitLabel?: string;
  compact?: boolean;
  disabled?: boolean;
}

function safeDec(v: string | undefined): Decimal {
  try {
    return new Decimal((v ?? "").trim() || "0");
  } catch {
    return new Decimal(0);
  }
}

export function createEmptyOpeningRow(
  godownId = "",
  rate = "",
): GodownOpeningRow {
  return {
    key: `open-${crypto.randomUUID()}`,
    godownId,
    quantity: "",
    rate,
  };
}

export function GodownOpeningStockGrid({
  godowns,
  rows,
  onChange,
  defaultRate = "",
  unitLabel = "Nos",
  compact = false,
  disabled = false,
}: GodownOpeningStockGridProps) {
  const isMultiGodown = godowns.length > 1;
  const effectiveRows = useMemo(
    () =>
      rows.length > 0
        ? rows
        : [
            createEmptyOpeningRow(
              isMultiGodown ? "" : (godowns[0]?.id ?? ""),
              defaultRate,
            ),
          ],
    [rows, isMultiGodown, godowns, defaultRate],
  );

  const totals = useMemo(() => {
    let qty = new Decimal(0);
    let val = new Decimal(0);
    for (const r of effectiveRows) {
      const q = safeDec(r.quantity);
      const rate = safeDec(r.rate || defaultRate);
      if (q.gt(0)) {
        qty = qty.plus(q);
        val = val.plus(q.times(rate));
      }
    }
    return {
      quantity: qty.toFixed(4),
      value: val.toFixed(2),
    };
  }, [effectiveRows, defaultRate]);

  const updateRow = (idx: number, patch: Partial<GodownOpeningRow>) => {
    const next = effectiveRows.map((r, i) =>
      i === idx ? { ...r, ...patch } : r,
    );
    onChange(next);
  };

  const addRow = () => {
    onChange([...effectiveRows, createEmptyOpeningRow("", defaultRate)]);
  };

  const removeRow = (idx: number) => {
    const next = effectiveRows.filter((_, i) => i !== idx);
    onChange(
      next.length > 0
        ? next
        : [
            createEmptyOpeningRow(
              isMultiGodown ? "" : (godowns[0]?.id ?? ""),
              defaultRate,
            ),
          ],
    );
  };

  if (!isMultiGodown) {
    const row = effectiveRows[0]!;
    const q = safeDec(row.quantity);
    const rate = safeDec(row.rate || defaultRate);
    const val = q.times(rate).toFixed(2);
    return (
      <div className="grid grid-cols-3 gap-2">
        <div className="flex flex-col gap-1">
          <Label
            htmlFor="opening-qty-single"
            className="text-xs text-muted-foreground"
          >
            Opening qty ({unitLabel})
          </Label>
          <Input
            id="opening-qty-single"
            size="sm"
            inputMode="decimal"
            className="text-right tabular-nums"
            placeholder="0"
            value={row.quantity}
            disabled={disabled}
            onChange={(e) =>
              updateRow(0, {
                godownId: godowns[0]?.id ?? "",
                quantity: e.target.value,
              })
            }
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label
            htmlFor="opening-rate-single"
            className="text-xs text-muted-foreground"
          >
            Rate (₹)
          </Label>
          <Input
            id="opening-rate-single"
            size="sm"
            inputMode="decimal"
            className="text-right tabular-nums"
            placeholder={defaultRate || "0.00"}
            value={row.rate}
            disabled={disabled}
            onChange={(e) =>
              updateRow(0, {
                godownId: godowns[0]?.id ?? "",
                rate: e.target.value,
              })
            }
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs text-muted-foreground">Value</Label>
          <div className="flex h-8 items-center justify-end rounded-md border border-border/60 bg-background px-2 text-xs font-medium tabular-nums">
            <Money value={val} tabular />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground">
          Opening stock by godown
        </span>
        {!disabled && effectiveRows.length < godowns.length && (
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={addRow}
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            Add godown
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        {effectiveRows.map((row, idx) => {
          const usedOtherIds = new Set(
            effectiveRows
              .filter((_, i) => i !== idx)
              .map((r) => r.godownId)
              .filter(Boolean),
          );
          const availableGodowns = godowns.filter(
            (g) => !usedOtherIds.has(g.id),
          );
          const lineValue = safeDec(row.quantity)
            .times(safeDec(row.rate || defaultRate))
            .toFixed(2);

          return (
            <div
              key={row.key}
              className="grid grid-cols-12 items-center gap-1.5"
            >
              <div className={compact ? "col-span-5" : "col-span-5"}>
                <GodownPicker
                  id={`opening-godown-${idx}`}
                  godowns={availableGodowns}
                  value={row.godownId}
                  onValueChange={(id) => updateRow(idx, { godownId: id })}
                  placeholder="Select godown"
                  allowClear={false}
                  disabled={disabled}
                />
              </div>
              <div className="col-span-2">
                <Input
                  aria-label={`Opening row ${idx + 1} quantity`}
                  size="sm"
                  inputMode="decimal"
                  className="text-right tabular-nums"
                  placeholder="Qty"
                  value={row.quantity}
                  disabled={disabled}
                  onChange={(e) =>
                    updateRow(idx, { quantity: e.target.value })
                  }
                />
              </div>
              <div className="col-span-2">
                <Input
                  aria-label={`Opening row ${idx + 1} rate`}
                  size="sm"
                  inputMode="decimal"
                  className="text-right tabular-nums"
                  placeholder={defaultRate || "Rate"}
                  value={row.rate}
                  disabled={disabled}
                  onChange={(e) => updateRow(idx, { rate: e.target.value })}
                />
              </div>
              <div className="col-span-2 text-right text-xs font-medium tabular-nums text-foreground">
                <Money value={lineValue} tabular />
              </div>
              <div className="col-span-1 flex justify-end">
                {!disabled && effectiveRows.length > 1 && (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    aria-label={`Remove opening row ${idx + 1}`}
                    onClick={() => removeRow(idx)}
                  >
                    <TrashIcon className="size-3.5" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between border-t border-border/60 pt-1.5 text-xs text-muted-foreground">
        <span>
          Total: <strong className="tabular-nums text-foreground">{totals.quantity} {unitLabel}</strong>
        </span>
        <span>
          Value: <strong className="tabular-nums text-foreground"><Money value={totals.value} tabular /></strong>
        </span>
      </div>
    </div>
  );
}
