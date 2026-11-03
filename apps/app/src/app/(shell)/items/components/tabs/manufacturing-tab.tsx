"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { MoneyInput } from "@indisoftpro/ui/components/ui/money";
import { QuantityInput } from "@indisoftpro/ui/components/ui/quantity";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { PlusIcon, TrashIcon } from "@indisoftpro/ui/components/ui/icons";

export interface BomComponentRow {
  id: string;
  componentName: string;
  quantity: string;
  unit: string;
  scrapPercent: string;
  cost: string;
}

interface ManufacturingTabProps {
  isBomActive: boolean;
  onIsBomActiveChange: (val: boolean) => void;
  productionUnit: string;
  onProductionUnitChange: (val: string) => void;
  byProducts: string;
  onByProductsChange: (val: string) => void;
  bomComponents: BomComponentRow[];
  onBomComponentsChange: (rows: BomComponentRow[]) => void;
}

export function ManufacturingTab({
  isBomActive,
  onIsBomActiveChange,
  productionUnit,
  onProductionUnitChange,
  byProducts,
  onByProductsChange,
  bomComponents,
  onBomComponentsChange,
}: ManufacturingTabProps) {
  const addComponent = () => {
    onBomComponentsChange([
      ...bomComponents,
      {
        id: `bom-${Date.now()}`,
        componentName: "",
        quantity: "1",
        unit: "Pcs",
        scrapPercent: "0",
        cost: "0.00",
      },
    ]);
  };

  const removeComponent = (id: string) => {
    onBomComponentsChange(bomComponents.filter((c) => c.id !== id));
  };

  const updateComponent = (id: string, field: keyof BomComponentRow, value: string) => {
    onBomComponentsChange(
      bomComponents.map((c) => (c.id === id ? { ...c, [field]: value } : c)),
    );
  };

  const totalEstimatedCost = React.useMemo(() => {
    return bomComponents
      .reduce((acc, c) => {
        try {
          const q = new Decimal(c.quantity || "0");
          const cost = new Decimal(c.cost || "0");
          const scrap = new Decimal(c.scrapPercent || "0").div(100);
          const effectiveQty = q.times(new Decimal(1).plus(scrap));
          return acc.plus(effectiveQty.times(cost));
        } catch {
          return acc;
        }
      }, new Decimal(0))
      .toFixed(2);
  }, [bomComponents]);

  return (
    <div className="space-y-6">
      {/* BOM Toggle Card */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Bill of Materials (BOM)</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Specify raw materials, sub-assemblies, and scrap percentages required to produce 1 unit.
            </p>
          </div>
          <Switch
            checked={isBomActive}
            onCheckedChange={onIsBomActiveChange}
            aria-label="Enable Bill of Materials"
          />
        </div>

        {isBomActive && (
          <div className="space-y-4 pt-3 border-t border-border">
            <div className="space-y-1.5 max-w-xs">
              <Label htmlFor="production-unit" className="text-xs font-medium text-foreground">
                Production Finished Unit
              </Label>
              <Input
                id="production-unit"
                value={productionUnit}
                onChange={(e) => onProductionUnitChange(e.target.value)}
                placeholder="e.g. Batch of 100 Pcs or 1 Unit"
                className="text-xs"
              />
            </div>
          </div>
        )}
      </div>

      {/* Components List */}
      {isBomActive && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Raw Materials & Components
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Estimated Material Cost: <strong className="text-foreground">₹{totalEstimatedCost}</strong>
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={addComponent} className="h-8 text-xs gap-1.5">
              <PlusIcon className="size-3.5" />
              Add Component
            </Button>
          </div>

          <div className="space-y-2">
            {bomComponents.map((c) => (
              <div key={c.id} className="flex items-center gap-3">
                <Input
                  value={c.componentName}
                  onChange={(e) => updateComponent(c.id, "componentName", e.target.value)}
                  placeholder="Raw material name or SKU"
                  className="flex-1 text-xs"
                />
                <div className="w-24">
                  <QuantityInput
                    value={c.quantity}
                    onChange={(val) => updateComponent(c.id, "quantity", val || "")}
                    placeholder="Qty"
                    className="text-xs"
                  />
                </div>
                <Input
                  value={c.unit}
                  onChange={(e) => updateComponent(c.id, "unit", e.target.value)}
                  placeholder="Unit"
                  className="w-20 text-xs"
                />
                <div className="w-24 flex items-center gap-1">
                  <Input
                    value={c.scrapPercent}
                    onChange={(e) => updateComponent(c.id, "scrapPercent", e.target.value)}
                    placeholder="Scrap"
                    className="text-xs text-right font-mono"
                  />
                  <span className="text-xs text-muted-foreground">%</span>
                </div>
                <div className="w-28">
                  <MoneyInput
                    value={c.cost}
                    onChange={(val) => updateComponent(c.id, "cost", val || "")}
                    placeholder="Rate"
                    className="text-xs"
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => removeComponent(c.id)}
                  className="size-8 text-muted-foreground hover:text-destructive"
                >
                  <TrashIcon className="size-4" />
                </Button>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-border space-y-1.5">
            <Label htmlFor="by-products" className="text-xs font-medium text-foreground">
              By-Products & Scrap Recovery Notes
            </Label>
            <Textarea
              id="by-products"
              value={byProducts}
              onChange={(e) => onByProductsChange(e.target.value)}
              placeholder="e.g. Metal shavings or packaging trimmings recycled or sold"
              rows={2}
              className="text-xs"
            />
          </div>
        </div>
      )}
    </div>
  );
}
