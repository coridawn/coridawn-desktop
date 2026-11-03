"use client";

import * as React from "react";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Input } from "@indisoftpro/ui/components/ui/input";

interface IdentifiersTabProps {
  barcode: string;
  onBarcodeChange: (val: string) => void;
  eanUpc: string;
  onEanUpcChange: (val: string) => void;
  mpn: string;
  onMpnChange: (val: string) => void;
  brand: string;
  onBrandChange: (val: string) => void;
  asin: string;
  onAsinChange: (val: string) => void;
}

export function IdentifiersTab({
  barcode,
  onBarcodeChange,
  eanUpc,
  onEanUpcChange,
  mpn,
  onMpnChange,
  brand,
  onBrandChange,
  asin,
  onAsinChange,
}: IdentifiersTabProps) {
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Standard Trade Identifiers</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Global Trade Item Numbers (GTIN), barcode symbologies, and manufacturer part numbers.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="id-barcode" className="text-xs font-medium text-foreground">
              Primary Barcode (Code 128 / Internal)
            </Label>
            <Input
              id="id-barcode"
              value={barcode}
              onChange={(e) => onBarcodeChange(e.target.value)}
              placeholder="e.g. 8901030999912"
              className="text-xs font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="id-ean" className="text-xs font-medium text-foreground">
              EAN-13 / UPC-A / GTIN
            </Label>
            <Input
              id="id-ean"
              value={eanUpc}
              onChange={(e) => onEanUpcChange(e.target.value)}
              placeholder="13-digit standard GTIN barcode"
              className="text-xs font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="id-mpn" className="text-xs font-medium text-foreground">
              Manufacturer Part Number (MPN)
            </Label>
            <Input
              id="id-mpn"
              value={mpn}
              onChange={(e) => onMpnChange(e.target.value)}
              placeholder="e.g. HVL-MCB-16A"
              className="text-xs font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="id-brand" className="text-xs font-medium text-foreground">
              Brand / Make
            </Label>
            <Input
              id="id-brand"
              value={brand}
              onChange={(e) => onBrandChange(e.target.value)}
              placeholder="e.g. Havells / Polycab"
              className="text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="id-asin" className="text-xs font-medium text-foreground">
              ASIN (Amazon Standard Identification Number)
            </Label>
            <Input
              id="id-asin"
              value={asin}
              onChange={(e) => onAsinChange(e.target.value)}
              placeholder="e.g. B08N5WRWNW"
              className="text-xs font-mono"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
