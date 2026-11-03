"use client";

import * as React from "react";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { MoneyInput } from "@indisoftpro/ui/components/ui/money";
import { QuantityInput } from "@indisoftpro/ui/components/ui/quantity";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { PlusIcon, TrashIcon, XIcon } from "@indisoftpro/ui/components/ui/icons";

export interface VariantOption {
  name: string;
  values: string[];
}

export interface ItemVariantRow {
  id: string;
  title: string;
  sku: string;
  barcode: string;
  price: string;
  quantity: string;
}

interface VariantsTabProps {
  basePrice: string;
  baseSku: string;
  baseUnitSymbol: string;
  variants: ItemVariantRow[];
  onVariantsChange: (variants: ItemVariantRow[]) => void;
}

export function VariantsTab({
  basePrice,
  baseSku,
  baseUnitSymbol,
  variants,
  onVariantsChange,
}: VariantsTabProps) {
  const [options, setOptions] = React.useState<VariantOption[]>([
    { name: "Size", values: ["Small", "Medium", "Large"] },
  ]);
  const [newValueInput, setNewValueInput] = React.useState<Record<number, string>>({});

  const addOption = () => {
    setOptions((prev) => [...prev, { name: "Color", values: [] }]);
  };

  const removeOption = (index: number) => {
    setOptions((prev) => prev.filter((_, i) => i !== index));
  };

  const updateOptionName = (index: number, name: string) => {
    setOptions((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index]!, name };
      return copy;
    });
  };

  const addOptionValue = (index: number) => {
    const val = (newValueInput[index] || "").trim();
    if (!val) return;
    setOptions((prev) => {
      const copy = [...prev];
      const existing = copy[index]!.values;
      if (!existing.includes(val)) {
        copy[index] = { ...copy[index]!, values: [...existing, val] };
      }
      return copy;
    });
    setNewValueInput((prev) => ({ ...prev, [index]: "" }));
  };

  const removeOptionValue = (optionIdx: number, valIdx: number) => {
    setOptions((prev) => {
      const copy = [...prev];
      copy[optionIdx] = {
        ...copy[optionIdx]!,
        values: copy[optionIdx]!.values.filter((_, i) => i !== valIdx),
      };
      return copy;
    });
  };

  // Generate combinations
  const regenerateMatrix = () => {
    const validOptions = options.filter((o) => o.name.trim() && o.values.length > 0);
    if (validOptions.length === 0) {
      onVariantsChange([]);
      return;
    }

    const cartesian = (arrays: string[][]): string[][] => {
      return arrays.reduce<string[][]>(
        (a, b) => a.flatMap((x) => b.map((y) => [...x, y])),
        [[]],
      );
    };

    const valueArrays = validOptions.map((o) => o.values);
    const combos = cartesian(valueArrays);

    const newVariants: ItemVariantRow[] = combos.map((combo, idx) => {
      const title = combo.join(" / ");
      const slug = combo.map((s) => s.toLowerCase().replace(/[^a-z0-9]/g, "")).join("-");
      const sku = baseSku ? `${baseSku}-${slug}` : `SKU-${idx + 1}`;
      return {
        id: `var-${idx}-${Date.now()}`,
        title,
        sku,
        barcode: "",
        price: basePrice || "0.00",
        quantity: "0",
      };
    });

    onVariantsChange(newVariants);
  };

  const updateVariant = (id: string, field: keyof ItemVariantRow, val: string) => {
    onVariantsChange(
      variants.map((v) => (v.id === id ? { ...v, [field]: val } : v)),
    );
  };

  return (
    <div className="space-y-6">
      {/* Options Definition Card */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Variant Options</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Add options like Size, Color, or Material to generate item variations.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={addOption} className="h-8 text-xs gap-1.5">
            <PlusIcon className="size-3.5" />
            Add Option
          </Button>
        </div>

        <div className="space-y-4">
          {options.map((opt, optIdx) => (
            <div key={optIdx} className="rounded-lg border border-border bg-surface-secondary/30 p-3.5 space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-48">
                  <Input
                    value={opt.name}
                    onChange={(e) => updateOptionName(optIdx, e.target.value)}
                    placeholder="Option name (e.g. Size)"
                    className="text-xs font-medium"
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => removeOption(optIdx)}
                  className="size-8 text-muted-foreground hover:text-destructive ml-auto"
                >
                  <TrashIcon className="size-4" />
                </Button>
              </div>

              {/* Value chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                {opt.values.map((val, valIdx) => (
                  <span
                    key={valIdx}
                    className="inline-flex items-center gap-1 rounded-full bg-card border border-border px-2.5 py-1 text-xs text-foreground font-medium shadow-2xs"
                  >
                    <span>{val}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeOptionValue(optIdx, valIdx)}
                      className="size-4 p-0 text-muted-foreground hover:text-foreground"
                    >
                      <XIcon className="size-3" />
                    </Button>
                  </span>
                ))}

                <div className="flex items-center gap-1.5">
                  <Input
                    value={newValueInput[optIdx] || ""}
                    onChange={(e) =>
                      setNewValueInput((prev) => ({ ...prev, [optIdx]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addOptionValue(optIdx);
                      }
                    }}
                    placeholder="Add value (press Enter)"
                    className="h-7 w-44 text-xs"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => addOptionValue(optIdx)}
                    className="h-7 px-2 text-xs"
                  >
                    Add
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="pt-2">
          <Button size="sm" onClick={regenerateMatrix} className="text-xs gap-1.5">
            Generate Variant Combinations
          </Button>
        </div>
      </div>

      {/* Generated Variants Table using @indisoftpro/ui table */}
      {variants.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">
              Variant Matrix ({variants.length} combinations)
            </h3>
          </div>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Variant</TableHead>
                  <TableHead className="text-xs">Price (₹)</TableHead>
                  <TableHead className="text-xs">SKU</TableHead>
                  <TableHead className="text-xs">Barcode</TableHead>
                  <TableHead className="text-xs">Qty ({baseUnitSymbol})</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {variants.map((v) => (
                  <TableRow key={v.id}>
                    <TableCell className="font-medium text-xs whitespace-nowrap">{v.title}</TableCell>
                    <TableCell className="w-32">
                      <MoneyInput
                        value={v.price}
                        onChange={(val) => updateVariant(v.id, "price", val || "")}
                        className="text-xs h-8"
                      />
                    </TableCell>
                    <TableCell className="w-36">
                      <Input
                        value={v.sku}
                        onChange={(e) => updateVariant(v.id, "sku", e.target.value)}
                        className="text-xs h-8 font-mono"
                      />
                    </TableCell>
                    <TableCell className="w-36">
                      <Input
                        value={v.barcode}
                        onChange={(e) => updateVariant(v.id, "barcode", e.target.value)}
                        placeholder="Barcode"
                        className="text-xs h-8 font-mono"
                      />
                    </TableCell>
                    <TableCell className="w-28">
                      <QuantityInput
                        value={v.quantity}
                        onChange={(val) => updateVariant(v.id, "quantity", val || "")}
                        unit={baseUnitSymbol}
                        className="text-xs h-8"
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}
