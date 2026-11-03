"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { MoneyInput } from "@indisoftpro/ui/components/ui/money";
import { QuantityInput } from "@indisoftpro/ui/components/ui/quantity";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { WarehouseIcon } from "@indisoftpro/ui/components/ui/icons";

interface InventoryTabProps {
  trackInventory: boolean;
  onTrackInventoryChange: (val: boolean) => void;
  godownId: string;
  onGodownChange: (val: string) => void;
  godowns: Array<{ id: string; name: string }>;
  openingQuantity: string;
  onOpeningQuantityChange: (val: string) => void;
  openingRate: string;
  onOpeningRateChange: (val: string) => void;
  openingDate: string;
  onOpeningDateChange: (val: string) => void;
  reorderLevel: string;
  onReorderLevelChange: (val: string) => void;
  sellWhenOutOfStock: boolean;
  onSellWhenOutOfStockChange: (val: boolean) => void;
  barcode: string;
  onBarcodeChange: (val: string) => void;
  baseUnitSymbol: string;
}

export function InventoryTab({
  trackInventory,
  onTrackInventoryChange,
  godownId,
  onGodownChange,
  godowns,
  openingQuantity,
  onOpeningQuantityChange,
  openingRate,
  onOpeningRateChange,
  openingDate,
  onOpeningDateChange,
  reorderLevel,
  onReorderLevelChange,
  sellWhenOutOfStock,
  onSellWhenOutOfStockChange,
  barcode,
  onBarcodeChange,
  baseUnitSymbol,
}: InventoryTabProps) {
  const openingValue = React.useMemo(() => {
    try {
      const q = new Decimal(openingQuantity || "0");
      const r = new Decimal(openingRate || "0");
      return q.times(r).toFixed(2);
    } catch {
      return "0.00";
    }
  }, [openingQuantity, openingRate]);

  return (
    <div className="space-y-6">
      {/* Tracking Toggle */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Track Inventory</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Keep track of stock on hand, transfers between godowns, and low stock warnings.
            </p>
          </div>
          <Switch
            checked={trackInventory}
            onCheckedChange={onTrackInventoryChange}
            aria-label="Track inventory"
          />
        </div>

        {trackInventory && (
          <div className="space-y-5 pt-3 border-t border-border">
            {/* Primary Godown / Warehouse */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-foreground">Primary Location / Godown</Label>
              <Select value={godownId} onValueChange={(val) => onGodownChange(val || "")}>
                <SelectTrigger className="w-full text-xs">
                  <SelectValue placeholder="Select warehouse / godown" />
                </SelectTrigger>
                <SelectPopup>
                  {godowns.map((g) => (
                    <SelectItem key={g.id} value={g.id} className="text-xs">
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>

            {/* Opening Stock Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              <div className="space-y-1.5">
                <Label htmlFor="opening-qty" className="text-xs font-medium text-foreground">
                  Opening Quantity ({baseUnitSymbol})
                </Label>
                <QuantityInput
                  id="opening-qty"
                  value={openingQuantity}
                  onChange={(val) => onOpeningQuantityChange(val || "0")}
                  unit={baseUnitSymbol}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opening-rate" className="text-xs font-medium text-foreground">
                  Opening Rate / Cost per Unit
                </Label>
                <MoneyInput
                  id="opening-rate"
                  value={openingRate}
                  onChange={(val) => onOpeningRateChange(val || "0.00")}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Opening Stock Value</Label>
                <div className="h-9 px-3 rounded-md border border-border bg-muted/40 flex items-center font-mono text-xs font-semibold text-foreground">
                  ₹{openingValue}
                </div>
              </div>
            </div>

            {/* Opening Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="opening-date" className="text-xs font-medium text-foreground">
                  Opening Date (Books Beginning From)
                </Label>
                <Input
                  id="opening-date"
                  type="date"
                  value={openingDate}
                  onChange={(e) => onOpeningDateChange(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reorder-level" className="text-xs font-medium text-foreground">
                  Reorder Level / Minimum Quantity
                </Label>
                <QuantityInput
                  id="reorder-level"
                  value={reorderLevel}
                  onChange={(val) => onReorderLevelChange(val || "")}
                  unit={baseUnitSymbol}
                  placeholder="e.g. 10"
                  className="text-xs"
                />
              </div>
            </div>

            {/* Barcode / UPC & Negative Stock */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="space-y-1.5">
                <Label htmlFor="inv-barcode" className="text-xs font-medium text-foreground">
                  Barcode / EAN / GTIN
                </Label>
                <Input
                  id="inv-barcode"
                  value={barcode}
                  onChange={(e) => onBarcodeChange(e.target.value)}
                  placeholder="Scan or enter item barcode"
                  className="text-xs font-mono"
                />
              </div>

              <div className="flex items-center justify-between pt-5">
                <div>
                  <Label htmlFor="allow-neg-stock" className="text-xs font-medium text-foreground cursor-pointer">
                    Allow Negative Stock
                  </Label>
                  <p className="text-[11px] text-muted-foreground">Continue selling when stock level reaches zero</p>
                </div>
                <Switch
                  id="allow-neg-stock"
                  checked={sellWhenOutOfStock}
                  onCheckedChange={onSellWhenOutOfStockChange}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
