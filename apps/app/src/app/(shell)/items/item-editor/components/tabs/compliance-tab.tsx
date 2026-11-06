"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@indisoftpro/ui/components/ui/card";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { useItemEditor } from "../../context/item-context";

export function ComplianceTab() {
  const { state, dispatch } = useItemEditor();
  const { data } = state;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Product Identifiers */}
      <Card className="border-border/80 shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Product Identifiers & Barcodes
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          <div className="flex flex-col gap-1">
            <Label htmlFor="item-barcode" className="text-xs font-medium">
              Barcode / EAN-13 / UPC
            </Label>
            <Input
              id="item-barcode"
              placeholder="e.g. 8901234567890"
              value={data.barcode || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "barcode",
                  value: e.target.value || null,
                })
              }
              className="h-8 text-xs tabular-nums"
            />
            <span className="text-[10px] text-muted-foreground">
              Scannable with POS optical laser and camera barcode readers
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="item-mpn" className="text-xs font-medium">
              Manufacturer Part Number (MPN)
            </Label>
            <Input
              id="item-mpn"
              placeholder="e.g. SKF-6204-ZZ/C3"
              value={data.mpn || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "mpn",
                  value: e.target.value || null,
                })
              }
              className="h-8 text-xs"
            />
          </div>
        </CardContent>
      </Card>

      {/* Brand & Origin */}
      <Card className="border-border/80 shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Brand & Trade Origin
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          <div className="flex flex-col gap-1">
            <Label htmlFor="item-brand" className="text-xs font-medium">
              Brand / Manufacturer
            </Label>
            <Input
              id="item-brand"
              placeholder="e.g. Havells, Polycab, SKF"
              value={data.brand || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "brand",
                  value: e.target.value || null,
                })
              }
              className="h-8 text-xs"
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="item-country-origin" className="text-xs font-medium">
              Country of origin (ISO 3166-1)
            </Label>
            <select
              id="item-country-origin"
              value={data.countryOfOrigin || "IN"}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "countryOfOrigin",
                  value: e.target.value || null,
                })
              }
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="IN">India (IN)</option>
              <option value="US">United States (US)</option>
              <option value="DE">Germany (DE)</option>
              <option value="JP">Japan (JP)</option>
              <option value="CN">China (CN)</option>
              <option value="KR">South Korea (KR)</option>
              <option value="GB">United Kingdom (GB)</option>
            </select>
            <span className="text-[10px] text-muted-foreground">
              Mandatory for e-way bill foreign exports and customs declaration
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
