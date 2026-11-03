"use client";

import * as React from "react";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { QuantityInput } from "@indisoftpro/ui/components/ui/quantity";
import { Switch } from "@indisoftpro/ui/components/ui/switch";

interface StockControlTabProps {
  hasBatchTracking: boolean;
  onHasBatchTrackingChange: (val: boolean) => void;
  hasSerialTracking: boolean;
  onHasSerialTrackingChange: (val: boolean) => void;
  trackExpiry: boolean;
  onTrackExpiryChange: (val: boolean) => void;
  shelfLifeDays: string;
  onShelfLifeDaysChange: (val: string) => void;
  safetyStock: string;
  onSafetyStockChange: (val: string) => void;
  reorderQuantity: string;
  onReorderQuantityChange: (val: string) => void;
  baseUnitSymbol: string;
}

export function StockControlTab({
  hasBatchTracking,
  onHasBatchTrackingChange,
  hasSerialTracking,
  onHasSerialTrackingChange,
  trackExpiry,
  onTrackExpiryChange,
  shelfLifeDays,
  onShelfLifeDaysChange,
  safetyStock,
  onSafetyStockChange,
  reorderQuantity,
  onReorderQuantityChange,
  baseUnitSymbol,
}: StockControlTabProps) {
  return (
    <div className="space-y-6">
      {/* Tracking Options */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Traceability & Serial Tracking</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Enable individual unit serialization or batch-level traceability for this item.
          </p>
        </div>

        <div className="space-y-4 divide-y divide-border">
          <div className="flex items-center justify-between pt-2">
            <div>
              <Label htmlFor="batch-track" className="text-xs font-medium text-foreground cursor-pointer">
                Batch Tracking (Lot Numbers)
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Track manufacturing lots, batch codes, and supplier lot certificates.
              </p>
            </div>
            <Switch
              id="batch-track"
              checked={hasBatchTracking}
              onCheckedChange={onHasBatchTrackingChange}
            />
          </div>

          <div className="flex items-center justify-between pt-3">
            <div>
              <Label htmlFor="serial-track" className="text-xs font-medium text-foreground cursor-pointer">
                Serial Number Tracking
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Assign unique serial numbers to each physical piece (ideal for electronics and warranty items).
              </p>
            </div>
            <Switch
              id="serial-track"
              checked={hasSerialTracking}
              onCheckedChange={onHasSerialTrackingChange}
            />
          </div>

          <div className="flex items-center justify-between pt-3">
            <div>
              <Label htmlFor="expiry-track" className="text-xs font-medium text-foreground cursor-pointer">
                Expiry Date & Shelf Life
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Mandatory manufacturing and expiry dates on receipts and dispatches.
              </p>
            </div>
            <Switch
              id="expiry-track"
              checked={trackExpiry}
              onCheckedChange={onTrackExpiryChange}
            />
          </div>
        </div>

        {trackExpiry && (
          <div className="pt-3 border-t border-border">
            <div className="space-y-1.5 max-w-xs">
              <Label htmlFor="shelf-life" className="text-xs font-medium text-foreground">
                Shelf Life (in Days)
              </Label>
              <Input
                id="shelf-life"
                type="number"
                value={shelfLifeDays}
                onChange={(e) => onShelfLifeDaysChange(e.target.value)}
                placeholder="e.g. 365"
                className="text-xs"
              />
            </div>
          </div>
        )}
      </div>

      {/* Advanced Reorder Rules */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Advanced Reorder Rules</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Automate stock replenishment thresholds to prevent stockouts.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="safety-stock" className="text-xs font-medium text-foreground">
              Safety / Buffer Stock ({baseUnitSymbol})
            </Label>
            <QuantityInput
              id="safety-stock"
              value={safetyStock}
              onChange={(val) => onSafetyStockChange(val || "")}
              unit={baseUnitSymbol}
              placeholder="e.g. 20"
              className="text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reorder-qty" className="text-xs font-medium text-foreground">
              Economic Reorder Quantity (EOQ)
            </Label>
            <QuantityInput
              id="reorder-qty"
              value={reorderQuantity}
              onChange={(val) => onReorderQuantityChange(val || "")}
              unit={baseUnitSymbol}
              placeholder="e.g. 100"
              className="text-xs"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
