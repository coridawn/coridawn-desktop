"use client";

import * as React from "react";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { MoneyInput } from "@indisoftpro/ui/components/ui/money";
import { QuantityInput } from "@indisoftpro/ui/components/ui/quantity";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { PlusIcon, TrashIcon } from "@indisoftpro/ui/components/ui/icons";

interface VendorRow {
  vendorName: string;
  partNumber: string;
  leadTimeDays: string;
  cost: string;
}

interface PurchasingTabProps {
  buyingPrice: string;
  onBuyingPriceChange: (val: string) => void;
  preferredVendor: string;
  onPreferredVendorChange: (val: string) => void;
  vendorLeadTimeDays: string;
  onVendorLeadTimeDaysChange: (val: string) => void;
  minOrderQty: string;
  onMinOrderQtyChange: (val: string) => void;
  purchaseDescription: string;
  onPurchaseDescriptionChange: (val: string) => void;
  supplierPartNumber: string;
  onSupplierPartNumberChange: (val: string) => void;
  baseUnitSymbol: string;
}

export function PurchasingTab({
  buyingPrice,
  onBuyingPriceChange,
  preferredVendor,
  onPreferredVendorChange,
  vendorLeadTimeDays,
  onVendorLeadTimeDaysChange,
  minOrderQty,
  onMinOrderQtyChange,
  purchaseDescription,
  onPurchaseDescriptionChange,
  supplierPartNumber,
  onSupplierPartNumberChange,
  baseUnitSymbol,
}: PurchasingTabProps) {
  const [vendors, setVendors] = React.useState<VendorRow[]>([
    {
      vendorName: preferredVendor || "Primary Supplier",
      partNumber: supplierPartNumber || "",
      leadTimeDays: vendorLeadTimeDays || "7",
      cost: buyingPrice || "",
    },
  ]);

  const addVendor = () => {
    setVendors((prev) => [
      ...prev,
      { vendorName: "", partNumber: "", leadTimeDays: "7", cost: "" },
    ]);
  };

  const removeVendor = (index: number) => {
    setVendors((prev) => prev.filter((_, i) => i !== index));
  };

  const updateVendor = (index: number, field: keyof VendorRow, value: string) => {
    setVendors((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index]!, [field]: value };
      return copy;
    });
  };

  return (
    <div className="space-y-6">
      {/* Primary Purchasing Settings */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Procurement Settings</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Default buy rates, vendor lead times, and purchase order descriptions.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="purchase-cost" className="text-xs font-medium text-foreground">
              Default Purchase Cost (₹)
            </Label>
            <MoneyInput
              id="purchase-cost"
              value={buyingPrice}
              onChange={(val) => onBuyingPriceChange(val || "")}
              placeholder="0.00"
              className="text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lead-time" className="text-xs font-medium text-foreground">
              Lead Time (Days)
            </Label>
            <Input
              id="lead-time"
              type="number"
              value={vendorLeadTimeDays}
              onChange={(e) => onVendorLeadTimeDaysChange(e.target.value)}
              placeholder="e.g. 7"
              className="text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="moq" className="text-xs font-medium text-foreground">
              Minimum Order Qty (MOQ)
            </Label>
            <QuantityInput
              id="moq"
              value={minOrderQty}
              onChange={(val) => onMinOrderQtyChange(val || "")}
              unit={baseUnitSymbol}
              placeholder="e.g. 50"
              className="text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div className="space-y-1.5">
            <Label htmlFor="pref-vendor" className="text-xs font-medium text-foreground">
              Preferred Vendor Name
            </Label>
            <Input
              id="pref-vendor"
              value={preferredVendor}
              onChange={(e) => onPreferredVendorChange(e.target.value)}
              placeholder="e.g. Havells India Ltd"
              className="text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="vendor-part-no" className="text-xs font-medium text-foreground">
              Supplier Part Number / Catalog ID
            </Label>
            <Input
              id="vendor-part-no"
              value={supplierPartNumber}
              onChange={(e) => onSupplierPartNumberChange(e.target.value)}
              placeholder="e.g. HVL-CAB-001"
              className="text-xs font-mono"
            />
          </div>
        </div>

        <div className="space-y-1.5 pt-1">
          <Label htmlFor="purchase-desc" className="text-xs font-medium text-foreground">
            Purchase Description (Printed on Purchase Orders)
          </Label>
          <Textarea
            id="purchase-desc"
            value={purchaseDescription}
            onChange={(e) => onPurchaseDescriptionChange(e.target.value)}
            placeholder="Specifications or terms for procurement orders"
            rows={3}
            className="text-xs"
          />
        </div>
      </div>

      {/* Alternate Vendors Table */}
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Approved Vendors & Sourcing</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Compare lead times and costs across qualified suppliers.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={addVendor} className="h-8 text-xs gap-1.5">
            <PlusIcon className="size-3.5" />
            Add Vendor
          </Button>
        </div>

        <div className="space-y-2">
          {vendors.map((v, idx) => (
            <div key={idx} className="flex items-center gap-3">
              <Input
                value={v.vendorName}
                onChange={(e) => updateVendor(idx, "vendorName", e.target.value)}
                placeholder="Vendor Name"
                className="flex-1 text-xs"
              />
              <Input
                value={v.partNumber}
                onChange={(e) => updateVendor(idx, "partNumber", e.target.value)}
                placeholder="Part #"
                className="w-32 text-xs font-mono"
              />
              <div className="w-24">
                <Input
                  value={v.leadTimeDays}
                  onChange={(e) => updateVendor(idx, "leadTimeDays", e.target.value)}
                  placeholder="Days"
                  className="text-xs"
                />
              </div>
              <div className="w-36">
                <MoneyInput
                  value={v.cost}
                  onChange={(val) => updateVendor(idx, "cost", val || "")}
                  placeholder="Cost"
                  className="text-xs"
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => removeVendor(idx)}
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
