"use client";

import * as React from "react";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { MoneyInput } from "@indisoftpro/ui/components/ui/money";
import { QuantityInput } from "@indisoftpro/ui/components/ui/quantity";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { PlusIcon, TrashIcon } from "@indisoftpro/ui/components/ui/icons";

export interface SalesPriceList {
  name: string;
  price: string;
  currency: string;
}

export interface VolumeDiscount {
  minQty: string;
  discountPercent: string;
}

interface SalesTabProps {
  salesDescription: string;
  onSalesDescriptionChange: (val: string) => void;
  minSaleQty: string;
  onMinSaleQtyChange: (val: string) => void;
  maxSaleQty: string;
  onMaxSaleQtyChange: (val: string) => void;
  baseUnitSymbol: string;
  sellingPrice: string;
}

export function SalesTab({
  salesDescription,
  onSalesDescriptionChange,
  minSaleQty,
  onMinSaleQtyChange,
  maxSaleQty,
  onMaxSaleQtyChange,
  baseUnitSymbol,
  sellingPrice,
}: SalesTabProps) {
  const [priceLists, setPriceLists] = React.useState<SalesPriceList[]>([
    { name: "Wholesale Tier 1", price: "", currency: "INR" },
    { name: "Retail / Counter Sale", price: sellingPrice || "", currency: "INR" },
  ]);

  const [discounts, setDiscounts] = React.useState<VolumeDiscount[]>([
    { minQty: "10", discountPercent: "5" },
    { minQty: "50", discountPercent: "10" },
  ]);

  const addPriceList = () => {
    setPriceLists((prev) => [...prev, { name: "Custom Tier", price: "", currency: "INR" }]);
  };

  const removePriceList = (index: number) => {
    setPriceLists((prev) => prev.filter((_, i) => i !== index));
  };

  const updatePriceList = (index: number, field: keyof SalesPriceList, value: string) => {
    setPriceLists((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index]!, [field]: value };
      return copy;
    });
  };

  const addDiscount = () => {
    setDiscounts((prev) => [...prev, { minQty: "", discountPercent: "" }]);
  };

  const removeDiscount = (index: number) => {
    setDiscounts((prev) => prev.filter((_, i) => i !== index));
  };

  const updateDiscount = (index: number, field: keyof VolumeDiscount, value: string) => {
    setDiscounts((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index]!, [field]: value };
      return copy;
    });
  };

  return (
    <div className="space-y-6">
      {/* Sales Description */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Sales Description & Quantities</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Configure invoice line details and transaction quantity boundaries.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sales-desc" className="text-xs font-medium text-foreground">
            Sales Description (Printed on Tax Invoices)
          </Label>
          <Textarea
            id="sales-desc"
            value={salesDescription}
            onChange={(e) => onSalesDescriptionChange(e.target.value)}
            placeholder="Detailed description to print on sales quotes and tax invoices"
            rows={3}
            className="text-xs"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div className="space-y-1.5">
            <Label htmlFor="min-sale-qty" className="text-xs font-medium text-foreground">
              Minimum Sale Quantity ({baseUnitSymbol})
            </Label>
            <QuantityInput
              id="min-sale-qty"
              value={minSaleQty}
              onChange={(val) => onMinSaleQtyChange(val || "")}
              unit={baseUnitSymbol}
              placeholder="e.g. 1"
              className="text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="max-sale-qty" className="text-xs font-medium text-foreground">
              Maximum Sale Quantity per Invoice
            </Label>
            <QuantityInput
              id="max-sale-qty"
              value={maxSaleQty}
              onChange={(val) => onMaxSaleQtyChange(val || "")}
              unit={baseUnitSymbol}
              placeholder="No limit"
              className="text-xs"
            />
          </div>
        </div>
      </div>

      {/* Price Lists & Tiers */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Sales Price Lists & Customer Tiers</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Differential pricing based on customer group or distribution channel.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={addPriceList} className="h-8 text-xs gap-1.5">
            <PlusIcon className="size-3.5" />
            Add Price List
          </Button>
        </div>

        <div className="space-y-2">
          {priceLists.map((pl, idx) => (
            <div key={idx} className="flex items-center gap-3">
              <Input
                value={pl.name}
                onChange={(e) => updatePriceList(idx, "name", e.target.value)}
                placeholder="Tier / List Name"
                className="flex-1 text-xs"
              />
              <div className="w-44">
                <MoneyInput
                  value={pl.price}
                  onChange={(val) => updatePriceList(idx, "price", val || "")}
                  placeholder="Selling price"
                  className="text-xs"
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => removePriceList(idx)}
                className="size-8 text-muted-foreground hover:text-destructive"
              >
                <TrashIcon className="size-4" />
              </Button>
            </div>
          ))}
        </div>
      </div>

      {/* Volume Discounts */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Volume Discounts</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Automatic percentage discount triggered by invoice quantity thresholds.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={addDiscount} className="h-8 text-xs gap-1.5">
            <PlusIcon className="size-3.5" />
            Add Quantity Slab
          </Button>
        </div>

        <div className="space-y-2">
          {discounts.map((d, idx) => (
            <div key={idx} className="flex items-center gap-3">
              <div className="flex-1 flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Order ≥</span>
                <QuantityInput
                  value={d.minQty}
                  onChange={(val) => updateDiscount(idx, "minQty", val || "")}
                  unit={baseUnitSymbol}
                  className="text-xs"
                />
              </div>
              <div className="w-40 flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Discount</span>
                <Input
                  value={d.discountPercent}
                  onChange={(e) => updateDiscount(idx, "discountPercent", e.target.value)}
                  placeholder="%"
                  className="text-xs text-right font-mono"
                />
                <span className="text-xs font-semibold text-muted-foreground">%</span>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => removeDiscount(idx)}
                className="size-8 text-muted-foreground hover:text-destructive"
              >
                <TrashIcon className="size-4" />
              </Button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
