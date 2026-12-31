"use client";

import Decimal from "decimal.js";
import { type VoucherStockLineInput } from "@coridawn/kernel";
import {
  resolveItemUnitHierarchy,
  resolveUnitRate,
  type UnitConversionInputRow,
} from "@coridawn/services/inventory/unit-conversion";
import {
  ItemUnitSelect,
  LineMultiUnitHint,
} from "@/components/stock/item-unit-select";
import { Button } from "@coridawn/ui/components/ui/button";
import { PlusIcon, XIcon } from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";

interface InventoryLinesTableProps {
  lines: VoucherStockLineInput[];
  onChange: (lines: VoucherStockLineInput[]) => void;
  stockItems: Array<{
    id: string;
    name: string;
    unitId?: string | null;
    baseUnit: string | null;
    defaultPurchaseUnitId?: string | null;
    defaultPurchaseUnit?: string | null;
    defaultSalesUnitId?: string | null;
    defaultSalesUnit?: string | null;
    standardCost?: string | null;
    standardSellingPrice?: string | null;
    currentStock?: string | null;
    unitConversions?: UnitConversionInputRow[];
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
  const firstItem = stockItems[0];
  const firstGodown = godowns.length === 1 ? godowns[0] : undefined;

  const total = lines.reduce(
    (sum, line) => sum.plus(new Decimal(line.amount || 0)),
    new Decimal(0),
  );

  function update(index: number, patch: Partial<VoucherStockLineInput>): void {
    const current = lines[index];
    if (!current) return;
    let line: VoucherStockLineInput = { ...current, ...patch };

    if (patch.quantity !== undefined || patch.rate !== undefined) {
      const quantity = new Decimal(line.quantity || 0);
      const rate = new Decimal(line.rate || 0);
      line = {
        ...line,
        enteredQty: line.quantity,
        ratePerEnteredUnit: line.rate,
        amount: quantity.times(rate).toFixed(2),
      };
    }

    if (patch.stockItemId !== undefined) {
      const item = stockItems.find((row) => row.id === patch.stockItemId);
      if (item) {
        const hierarchy = resolveItemUnitHierarchy({
          unitId: item.unitId,
          baseUnit: item.baseUnit,
          standardCost: item.standardCost,
          standardSellingPrice: item.standardSellingPrice,
          defaultPurchaseUnitId: item.defaultPurchaseUnitId,
          unitConversions: item.unitConversions,
        });
        const resolved = resolveUnitRate({
          targetUnitId: hierarchy.defaultPurchaseUnitId ?? hierarchy.baseUnitId,
          targetUnitSymbol: hierarchy.baseUnitSymbol,
          transactionKind: "purchase",
          item: {
            unitId: item.unitId,
            baseUnit: item.baseUnit,
            standardCost: item.standardCost,
            standardSellingPrice: item.standardSellingPrice,
            unitConversions: item.unitConversions,
          },
          fallbackBaseRate: line.rate || item.standardCost || "0.00",
        });
        const nextQty = new Decimal(line.quantity || 0);
        const nextRate = new Decimal(
          resolved.ratePerEnteredUnit || line.rate || 0,
        );
        line = {
          ...line,
          stockItemName: item.name,
          unitSymbol: resolved.unitSymbol || item.baseUnit,
          enteredUnitId: resolved.unitId,
          enteredUnitSymbol: resolved.unitSymbol || item.baseUnit,
          conversionFactor: resolved.conversionFactorToBase,
          rate: nextRate.toFixed(2),
          ratePerEnteredUnit: nextRate.toFixed(2),
          amount: nextQty.times(nextRate).toFixed(2),
          hsnSac: item.hsnSac,
        };
      }
    }

    if (patch.godownId !== undefined) {
      const godown = godowns.find((row) => row.id === patch.godownId);
      if (godown) line = { ...line, godownName: godown.name };
    }

    onChange(lines.map((row, i) => (i === index ? line : row)));
  }

  return (
    <div className="flex flex-col gap-3 rounded-card border-0 bg-card p-card-pad shadow-container">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h4 className="text-sm font-semibold text-foreground">
            Items in this entry
          </h4>
          <p className="text-xs text-muted-foreground">
            Pick the item and the godown it moves from.
          </p>
        </div>
        <span className="text-sm font-medium">
          <Money value={total.toFixed(2)} tabular />
        </span>
      </div>

      <Table variant="card">
        <TableHeader>
          <TableRow>
            <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
              #
            </TableHead>
            <TableHead className="w-44">Item</TableHead>
            <TableHead className="w-36">Godown</TableHead>
            <TableHead className="w-32">Batch or serial</TableHead>
            <TableHead className="w-24 text-end">Quantity</TableHead>
            <TableHead className="w-16">Unit</TableHead>
            <TableHead className="w-28 text-end">Rate</TableHead>
            <TableHead className="w-32 text-end">Value</TableHead>
            <TableHead className="w-10" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.length === 0 && (
            <TableRow>
              <TableCell className="text-muted-foreground" colSpan={9}>
                No items yet. Add a line to track stock for this entry.
              </TableCell>
            </TableRow>
          )}
          {lines.map((line, index) => {
            const matchedItem = stockItems.find(
              (row) => row.id === line.stockItemId,
            );
            return (
              <TableRow key={line.id ?? index}>
                <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                  {index + 1}
                </TableCell>
                <TableCell>
                  <Select
                    items={stockItems.map((item) => ({
                      value: item.id,
                      label: item.name,
                    }))}
                    onValueChange={(value) =>
                      update(index, { stockItemId: value ?? null })
                    }
                    value={line.stockItemId ?? ""}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose an item" />
                    </SelectTrigger>
                    <SelectPopup>
                      {stockItems.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </TableCell>
                <TableCell>
                  <Select
                    items={godowns.map((godown) => ({
                      value: godown.id,
                      label: godown.name,
                    }))}
                    onValueChange={(value) =>
                      update(index, { godownId: value ?? null })
                    }
                    value={line.godownId ?? ""}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Main godown" />
                    </SelectTrigger>
                    <SelectPopup>
                      {godowns.map((godown) => (
                        <SelectItem key={godown.id} value={godown.id}>
                          {godown.name}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </TableCell>
                <TableCell>
                  <Input
                    aria-label="Batch or serial"
                    onChange={(event) =>
                      update(index, { batchName: event.target.value })
                    }
                    placeholder="Batch or serial"
                    value={line.batchName ?? line.serialNumber ?? ""}
                  />
                </TableCell>
                <TableCell className="text-end">
                  <div className="flex flex-col items-end gap-1">
                    <Input
                      aria-label="Quantity"
                      className="text-end"
                      inputMode="decimal"
                      onChange={(event) =>
                        update(index, { quantity: event.target.value })
                      }
                      value={line.quantity}
                    />
                    {matchedItem && (
                      <LineMultiUnitHint
                        item={matchedItem}
                        enteredQty={line.quantity}
                        enteredUnitId={line.enteredUnitId}
                        enteredUnitSymbol={
                          line.enteredUnitSymbol ?? line.unitSymbol
                        }
                        conversionFactor={line.conversionFactor}
                      />
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  <ItemUnitSelect
                    item={matchedItem}
                    transactionKind="purchase"
                    valueUnitId={line.enteredUnitId}
                    valueUnitSymbol={line.enteredUnitSymbol ?? line.unitSymbol}
                    ariaLabel={`Row ${index + 1} unit`}
                    onUnitChange={(sel) => {
                      const nextQty = new Decimal(line.quantity || 0);
                      const nextRate = new Decimal(
                        sel.resolvedRate || line.rate || 0,
                      );
                      onChange(
                        lines.map((row, rIdx) =>
                          rIdx === index
                            ? {
                                ...row,
                                enteredUnitId: sel.unitId,
                                enteredUnitSymbol: sel.unitSymbol,
                                unitSymbol: sel.unitSymbol,
                                conversionFactor: sel.conversionFactorToBase,
                                rate: nextRate.toFixed(2),
                                ratePerEnteredUnit: nextRate.toFixed(2),
                                amount: nextQty.times(nextRate).toFixed(2),
                              }
                            : row,
                        ),
                      );
                    }}
                  />
                </TableCell>
                <TableCell className="text-end">
                  <Input
                    aria-label="Rate"
                    className="text-end"
                    inputMode="decimal"
                    onChange={(event) =>
                      update(index, { rate: event.target.value })
                    }
                    value={line.rate}
                  />
                </TableCell>
                <TableCell className="text-end">
                  <Money value={line.amount} tabular />
                </TableCell>
                <TableCell>
                  <Button
                    aria-label="Remove this item"
                    onClick={() =>
                      onChange(lines.filter((_, i) => i !== index))
                    }
                    size="icon"
                    variant="tertiary"
                  >
                    <XIcon aria-hidden="true" />
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Button
        className="self-start"
        onClick={() =>
          onChange([
            ...lines,
            {
              stockItemId: firstItem?.id ?? null,
              stockItemName: firstItem?.name ?? "",
              godownId: firstGodown?.id ?? null,
              godownName: firstGodown?.name ?? null,
              quantity: "1.0000",
              rate: "0.00",
              amount: "0.00",
              unitSymbol: firstItem?.baseUnit ?? "Nos",
              hsnSac: firstItem?.hsnSac ?? null,
            },
          ])
        }
        size="sm"
        variant="secondary"
      >
        <PlusIcon aria-hidden="true" />
        Add an item
      </Button>
    </div>
  );
}
