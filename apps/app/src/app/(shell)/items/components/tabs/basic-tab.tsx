"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { MoneyInput } from "@indisoftpro/ui/components/ui/money";
import { QuantityInput } from "@indisoftpro/ui/components/ui/quantity";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { PlusIcon, SparklesIcon } from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";

interface BasicTabProps {
  sellingPrice: string;
  onSellingPriceChange: (val: string) => void;
  buyingPrice: string;
  onBuyingPriceChange: (val: string) => void;
  mrp: string;
  onMrpChange: (val: string) => void;
  chargeTax: boolean;
  onChargeTaxChange: (val: boolean) => void;
  openingQuantity: string;
  onOpeningQuantityChange: (val: string) => void;
  openingRate: string;
  onOpeningRateChange: (val: string) => void;
  sku: string;
  onSkuChange: (val: string) => void;
  barcode: string;
  onBarcodeChange: (val: string) => void;
  trackInventory: boolean;
  onTrackInventoryChange: (val: boolean) => void;
  sellWhenOutOfStock: boolean;
  onSellWhenOutOfStockChange: (val: boolean) => void;
  hasAltUnit: boolean;
  onToggleAltUnit: () => void;
  altUnit: string;
  altConversion: string;
  baseUnitSymbol: string;
  locationName: string;
  fieldProvenance?: Record<string, "user" | "suggested" | "default">;
}

export function BasicTab({
  sellingPrice,
  onSellingPriceChange,
  buyingPrice,
  onBuyingPriceChange,
  mrp,
  onMrpChange,
  chargeTax,
  onChargeTaxChange,
  openingQuantity,
  onOpeningQuantityChange,
  openingRate,
  onOpeningRateChange,
  sku,
  onSkuChange,
  barcode,
  onBarcodeChange,
  trackInventory,
  onTrackInventoryChange,
  sellWhenOutOfStock,
  onSellWhenOutOfStockChange,
  hasAltUnit,
  onToggleAltUnit,
  altUnit,
  altConversion,
  baseUnitSymbol,
  locationName,
  fieldProvenance,
}: BasicTabProps) {
  const [showCompareAt, setShowCompareAt] = React.useState(Boolean(mrp));
  const [showCost, setShowCost] = React.useState(Boolean(buyingPrice));
  const [showSku, setShowSku] = React.useState(Boolean(sku));
  const [showBarcode, setShowBarcode] = React.useState(Boolean(barcode));

  const marginInfo = React.useMemo(() => {
    try {
      const sp = new Decimal(sellingPrice || "0");
      const bp = new Decimal(buyingPrice || "0");
      if (sp.gt(0) && bp.gt(0) && sp.gte(bp)) {
        const profit = sp.minus(bp);
        const marginPct = profit.div(sp).times(100).toFixed(1);
        return {
          profit: profit.toFixed(2),
          percent: marginPct,
        };
      }
    } catch {}
    return null;
  }, [sellingPrice, buyingPrice]);

  return (
    <div className="space-y-4">
      {/* Options Header Strip + Pricing & Inventory Card (Shopify Rhythm) */}
      <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-2xs">
        {/* Gray options strip docked above card */}
        <div className="px-4 py-2.5 flex items-center justify-between border-b border-border bg-surface-secondary/40">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onToggleAltUnit}
            className="h-7 px-2 text-xs font-medium text-foreground hover:bg-card"
          >
            <PlusIcon className="size-3.5 text-text-secondary mr-1" />
            <span>Add options like alternate unit or pack size</span>
          </Button>
          {hasAltUnit && (
            <span className="text-2xs font-medium text-text-secondary">
              1 {baseUnitSymbol} = {altConversion} {altUnit}
            </span>
          )}
        </div>

        {/* Section 1: Price */}
        <div className="p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-foreground">Pricing</h3>
            {marginInfo && (
              <span className="rounded-full bg-surface-secondary border border-border px-2.5 py-0.5 text-2xs font-semibold text-foreground">
                Margin {marginInfo.percent}% (₹{marginInfo.profit})
              </span>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="selling-price" className="text-xs font-medium text-text-secondary">
                  Selling Price (₹)
                </Label>
                {fieldProvenance?.["sellingPrice"] === "suggested" && (
                  <span className="flex items-center gap-0.5 text-3xs font-semibold text-primary">
                    <SparklesIcon className="size-2.5" /> Suggested
                  </span>
                )}
              </div>
              <MoneyInput
                id="selling-price"
                value={sellingPrice}
                onChange={onSellingPriceChange}
                placeholder="0.00"
              />
            </div>

            {showCompareAt && (
              <div className="space-y-1">
                <Label htmlFor="compare-at-price" className="text-xs font-medium text-text-secondary">
                  Compare-at / MRP (₹)
                </Label>
                <MoneyInput
                  id="compare-at-price"
                  value={mrp}
                  onChange={onMrpChange}
                  placeholder="0.00"
                />
              </div>
            )}
          </div>

          {/* Optional Price Pill Buttons Row */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {!showCompareAt && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setShowCompareAt(true)}
                className="h-7 text-xs font-medium rounded-full cursor-pointer hover:bg-surface-secondary"
              >
                <PlusIcon className="size-3 mr-1" />
                <span>Compare-at price</span>
              </Button>
            )}

            {!showCost && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setShowCost(true)}
                className="h-7 text-xs font-medium rounded-full cursor-pointer hover:bg-surface-secondary"
              >
                <PlusIcon className="size-3 mr-1" />
                <span>Cost per item</span>
              </Button>
            )}

            <div className="ml-auto flex items-center gap-2.5">
              <Label htmlFor="charge-tax-toggle" className="text-xs font-medium text-foreground cursor-pointer">
                Charge tax on this item
              </Label>
              <Switch
                id="charge-tax-toggle"
                checked={chargeTax}
                onCheckedChange={onChargeTaxChange}
              />
            </div>
          </div>

          {showCost && (
            <div className="max-w-xs pt-1 space-y-1">
              <Label htmlFor="cost-per-item" className="text-xs font-medium text-text-secondary">
                Cost per item / Buying price (₹)
              </Label>
              <MoneyInput
                id="cost-per-item"
                value={buyingPrice}
                onChange={onBuyingPriceChange}
                placeholder="0.00"
              />
            </div>
          )}
        </div>

        {/* Hairline Divider */}
        <div className="h-px bg-border/80" />

        {/* Section 2: Inventory */}
        <div className="p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-foreground">
                Inventory in {locationName || "Main Godown"}
              </h3>
              <p className="text-2xs text-text-secondary">
                Track quantity and opening valuation.
              </p>
            </div>
            <Switch
              checked={trackInventory}
              onCheckedChange={onTrackInventoryChange}
            />
          </div>

          {trackInventory && (
            <div className="grid gap-3 sm:grid-cols-2 pt-1">
              <div className="space-y-1">
                <Label htmlFor="opening-qty" className="text-xs font-medium text-text-secondary">
                  Opening Quantity ({baseUnitSymbol || "Nos"})
                </Label>
                <QuantityInput
                  id="opening-qty"
                  value={openingQuantity}
                  onChange={onOpeningQuantityChange}
                  placeholder="0"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="opening-rate" className="text-xs font-medium text-text-secondary">
                  Opening Rate / Valuation (₹)
                </Label>
                <MoneyInput
                  id="opening-rate"
                  value={openingRate}
                  onChange={onOpeningRateChange}
                  placeholder="0.00"
                />
              </div>
            </div>
          )}

          {/* Sku & Barcode Pills */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {!showSku && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setShowSku(true)}
                className="h-7 text-xs font-medium rounded-full cursor-pointer hover:bg-surface-secondary"
              >
                <PlusIcon className="size-3 mr-1" />
                <span>SKU</span>
              </Button>
            )}

            {!showBarcode && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setShowBarcode(true)}
                className="h-7 text-xs font-medium rounded-full cursor-pointer hover:bg-surface-secondary"
              >
                <PlusIcon className="size-3 mr-1" />
                <span>Barcode</span>
              </Button>
            )}

            <div className="ml-auto flex items-center gap-2.5">
              <Label htmlFor="sell-out-of-stock-toggle" className="text-xs font-medium text-foreground cursor-pointer">
                Continue selling when out of stock
              </Label>
              <Switch
                id="sell-out-of-stock-toggle"
                checked={sellWhenOutOfStock}
                onCheckedChange={onSellWhenOutOfStockChange}
              />
            </div>
          </div>

          {(showSku || showBarcode) && (
            <div className="grid gap-3 sm:grid-cols-2 pt-1">
              {showSku && (
                <div className="space-y-1">
                  <Label htmlFor="item-sku" className="text-xs font-medium text-text-secondary">
                    SKU (Stock Keeping Unit)
                  </Label>
                  <Input
                    id="item-sku"
                    value={sku}
                    onChange={(e) => onSkuChange(e.target.value)}
                    placeholder="e.g. ELEC-WIRE-25"
                    className="h-8 text-xs"
                  />
                </div>
              )}
              {showBarcode && (
                <div className="space-y-1">
                  <Label htmlFor="item-barcode" className="text-xs font-medium text-text-secondary">
                    Barcode (ISBN, UPC, GTIN)
                  </Label>
                  <Input
                    id="item-barcode"
                    value={barcode}
                    onChange={(e) => onBarcodeChange(e.target.value)}
                    placeholder="e.g. 8901234567890"
                    className="h-8 text-xs"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
