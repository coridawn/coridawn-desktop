"use client";

import React from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/patterns";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { useItemEditor } from "../../context/item-context";

const COUNTRY_ORIGIN_OPTIONS = [
  { value: "IN", label: "India (IN)" },
  { value: "US", label: "United States (US)" },
  { value: "DE", label: "Germany (DE)" },
  { value: "JP", label: "Japan (JP)" },
  { value: "CN", label: "China (CN)" },
  { value: "KR", label: "South Korea (KR)" },
  { value: "GB", label: "United Kingdom (GB)" },
];

export function ComplianceTab() {
  const { state, dispatch } = useItemEditor();
  const { data } = state;

  return (
    <div className="grid grid-cols-1 gap-4 @3xl/main:grid-cols-2">
      {/* Product Identifiers */}
      <Card className="shadow-(--p-shadow-100)">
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
            <span className="text-xs text-muted-foreground">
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
      <Card className="shadow-(--p-shadow-100)">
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
            <Label
              htmlFor="item-country-origin"
              className="text-xs font-medium"
            >
              Country of origin (ISO 3166-1)
            </Label>
            <Select
              value={data.countryOfOrigin || "IN"}
              items={COUNTRY_ORIGIN_OPTIONS}
              onValueChange={(next) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "countryOfOrigin",
                  value: next ? String(next) : null,
                })
              }
            >
              <SelectTrigger id="item-country-origin" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {COUNTRY_ORIGIN_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <span className="text-xs text-muted-foreground">
              Mandatory for e-way bill foreign exports and customs declaration
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
