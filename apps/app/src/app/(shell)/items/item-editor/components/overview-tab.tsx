"use client";

import React, { useMemo } from "react";
import Decimal from "decimal.js";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@indisoftpro/ui/components/ui/card";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import {
  CheckIcon,
  IndianRupeeIcon,
  PackageIcon,
  SparklesIcon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useItemEditor } from "../context/item-context";
import { CategoryQuickAdd } from "./quick-add/category-quick-add";
import { GroupQuickAdd } from "./quick-add/group-quick-add";
import { UnitQuickAdd } from "./quick-add/unit-quick-add";

const STANDARD_GST_RATES = ["0", "5", "12", "18", "28"];

export function OverviewTab() {
  const { state, dispatch, bundle } = useItemEditor();
  const { data, errors, provenance } = state;

  const isService = data.itemType === "service";

  // Calculate opening stock value on the fly
  const openingStockValue = useMemo(() => {
    try {
      const q = new Decimal(data.openingQuantity || "0");
      const r = new Decimal(data.openingRate || data.buyingPrice || "0");
      if (q.gt(0) && r.gt(0)) {
        return q.times(r).toFixed(2);
      }
    } catch {
      // Fallback
    }
    return "0.00";
  }, [data.openingQuantity, data.openingRate, data.buyingPrice]);

  const hasOpeningStock = useMemo(() => {
    try {
      return new Decimal(data.openingQuantity || "0").gt(0);
    } catch {
      return false;
    }
  }, [data.openingQuantity]);

  // Selected base and alt unit names
  const baseUnit = bundle.units.find((u) => u.id === data.unitId);
  const altUnitName = data.altUnit?.trim();

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* ------------------------------------------------------------------ */}
      {/* Card 1: Item Identity                                              */}
      {/* ------------------------------------------------------------------ */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <span>Item Identity</span>
            <span className="text-[11px] font-normal normal-case text-muted-foreground">
              Core classification
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          {/* Title */}
          <div className="flex flex-col gap-1">
            <Label htmlFor="item-name" className="text-xs font-medium">
              Item title <span className="text-destructive">*</span>
            </Label>
            <Input
              id="item-name"
              name="name"
              placeholder="e.g. Chrome Steel Ball Bearing 6204ZZ"
              value={data.name}
              onChange={(e) =>
                dispatch({ type: "SET_FIELD", field: "name", value: e.target.value })
              }
              className={`h-8 text-xs ${errors.name ? "border-destructive focus-visible:ring-destructive" : ""}`}
              autoFocus
            />
            {errors.name && (
              <span className="text-[11px] text-destructive">{errors.name}</span>
            )}
          </div>

          {/* Alias / SKU */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <Label htmlFor="item-alias" className="text-xs font-medium">
                SKU / Alias
              </Label>
              <span className="text-[10px] text-muted-foreground">Unique identifier</span>
            </div>
            <Input
              id="item-alias"
              name="alias"
              placeholder="e.g. BRG-6204"
              value={data.alias || ""}
              onChange={(e) =>
                dispatch({ type: "SET_FIELD", field: "alias", value: e.target.value })
              }
              className="h-8 font-mono text-xs"
            />
          </div>

          {/* Stock Group & Stock Category Grid */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {/* Stock Group */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="item-group" className="text-xs font-medium">
                  Stock group <span className="text-destructive">*</span>
                </Label>
                <GroupQuickAdd />
              </div>
              <select
                id="item-group"
                name="stockGroupId"
                value={data.stockGroupId || ""}
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "stockGroupId",
                    value: e.target.value,
                  })
                }
                className={`h-8 w-full rounded-md border bg-background px-2 text-xs shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ${
                  errors.stockGroupId ? "border-destructive" : "border-input"
                }`}
              >
                <option value="" disabled>
                  Select group...
                </option>
                {bundle.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Stock Category */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="item-category" className="text-xs font-medium">
                  Category
                </Label>
                <CategoryQuickAdd />
              </div>
              <select
                id="item-category"
                name="stockCategoryId"
                value={data.stockCategoryId || ""}
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "stockCategoryId",
                    value: e.target.value || null,
                  })
                }
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">(None / General)</option>
                {bundle.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Description */}
          <div className="flex flex-col gap-1">
            <Label htmlFor="item-description" className="text-xs font-medium">
              Description
            </Label>
            <Textarea
              id="item-description"
              name="description"
              placeholder="Technical specifications, dimensions, finish..."
              value={data.description || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "description",
                  value: e.target.value,
                })
              }
              rows={2}
              className="resize-none text-xs"
            />
          </div>
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------ */}
      {/* Card 2: Units of Measure                                           */}
      {/* ------------------------------------------------------------------ */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <span>Units of Measure</span>
            <span className="text-[11px] font-normal normal-case text-muted-foreground">
              Quantities & conversions
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          {/* Base Unit */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <Label htmlFor="item-unit" className="text-xs font-medium">
                Base unit <span className="text-destructive">*</span>
              </Label>
              <UnitQuickAdd />
            </div>
            <select
              id="item-unit"
              name="unitId"
              value={data.unitId || ""}
              onChange={(e) =>
                dispatch({ type: "SET_FIELD", field: "unitId", value: e.target.value })
              }
              className={`h-8 w-full rounded-md border bg-background px-2 text-xs shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring ${
                errors.unitId ? "border-destructive" : "border-input"
              }`}
            >
              <option value="" disabled>
                Select base unit...
              </option>
              {bundle.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} {u.symbol ? `(${u.symbol})` : ""}
                </option>
              ))}
            </select>
            {errors.unitId && (
              <span className="text-[11px] text-destructive">{errors.unitId}</span>
            )}
          </div>

          {/* Alternate Unit & Conversion */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="item-alt-unit" className="text-xs font-medium">
                Alternate unit
              </Label>
              <Input
                id="item-alt-unit"
                name="altUnit"
                placeholder="e.g. Box, Carton"
                value={data.altUnit || ""}
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "altUnit",
                    value: e.target.value || null,
                  })
                }
                className="h-8 text-xs"
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="item-conversion" className="text-xs font-medium">
                Conversion factor
              </Label>
              <Input
                id="item-conversion"
                name="altConversion"
                type="number"
                step="any"
                placeholder="e.g. 10.000000"
                value={data.altConversion || ""}
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "altConversion",
                    value: e.target.value || null,
                  })
                }
                className="h-8 text-xs"
              />
            </div>
          </div>

          {/* Unit Equality Preview */}
          {altUnitName && data.altConversion && baseUnit && (
            <div className="flex items-center gap-2 rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">
              <CheckIcon className="size-3.5 text-chart-2" />
              <span>
                1 {altUnitName} ={" "}
                <strong className="text-foreground">
                  {data.altConversion} {baseUnit.symbol || baseUnit.name}
                </strong>
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------ */}
      {/* Card 3: Pricing & Opening Stock                                    */}
      {/* ------------------------------------------------------------------ */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <span>Pricing & Valuation</span>
            <span className="text-[11px] font-normal normal-case text-muted-foreground">
              Standard rates & opening stock
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          <div className="grid grid-cols-2 gap-2.5">
            {/* Selling Price */}
            <div className="flex flex-col gap-1">
              <Label htmlFor="item-selling-price" className="text-xs font-medium">
                Selling price (₹)
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-muted-foreground text-xs">
                  ₹
                </span>
                <Input
                  id="item-selling-price"
                  name="sellingPrice"
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={data.sellingPrice || ""}
                  onChange={(e) =>
                    dispatch({
                      type: "SET_FIELD",
                      field: "sellingPrice",
                      value: e.target.value || null,
                    })
                  }
                  className="h-8 pl-6 text-xs"
                />
              </div>
            </div>

            {/* Buying Price */}
            <div className="flex flex-col gap-1">
              <Label htmlFor="item-buying-price" className="text-xs font-medium">
                Buying price (₹)
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-muted-foreground text-xs">
                  ₹
                </span>
                <Input
                  id="item-buying-price"
                  name="buyingPrice"
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={data.buyingPrice || ""}
                  onChange={(e) =>
                    dispatch({
                      type: "SET_FIELD",
                      field: "buyingPrice",
                      value: e.target.value || null,
                    })
                  }
                  className="h-8 pl-6 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Progressive Opening Stock (only for stock items) */}
          {!isService && (
            <div className="flex flex-col gap-2 rounded-md border border-border/60 bg-muted/20 p-2.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="item-opening-qty" className="text-xs font-medium">
                  Opening stock quantity
                </Label>
                <span className="text-[10px] text-muted-foreground">
                  Perpetual inventory baseline
                </span>
              </div>
              <Input
                id="item-opening-qty"
                name="openingQuantity"
                type="number"
                step="any"
                placeholder="0.0000"
                value={data.openingQuantity}
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "openingQuantity",
                    value: e.target.value || "0.0000",
                  })
                }
                className="h-8 text-xs font-mono"
              />

              {/* Reveal Godown, Rate, Value only if Qty > 0 */}
              {hasOpeningStock && (
                <div className="mt-1 grid grid-cols-1 gap-2 pt-1 border-t border-border/40 sm:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="item-godown" className="text-[11px] font-medium">
                      Location / Godown
                    </Label>
                    <select
                      id="item-godown"
                      name="godownId"
                      value={data.godownId || ""}
                      onChange={(e) =>
                        dispatch({
                          type: "SET_FIELD",
                          field: "godownId",
                          value: e.target.value || null,
                        })
                      }
                      className="h-7 w-full rounded-md border border-input bg-background px-2 text-[11px]"
                    >
                      {bundle.godowns.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label htmlFor="item-opening-rate" className="text-[11px] font-medium">
                      Opening rate (₹)
                    </Label>
                    <Input
                      id="item-opening-rate"
                      name="openingRate"
                      type="number"
                      step="0.01"
                      placeholder={data.buyingPrice || "0.00"}
                      value={data.openingRate}
                      onChange={(e) =>
                        dispatch({
                          type: "SET_FIELD",
                          field: "openingRate",
                          value: e.target.value || "0.00",
                        })
                      }
                      className="h-7 text-[11px]"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label className="text-[11px] font-medium text-muted-foreground">
                      Total value (₹)
                    </Label>
                    <div className="flex h-7 items-center rounded-md bg-muted px-2 font-mono text-[11px] font-semibold text-foreground">
                      ₹{openingStockValue}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------ */}
      {/* Card 4: Indian GST Intelligence                                    */}
      {/* ------------------------------------------------------------------ */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <span>Indian GST Intelligence</span>
            <span className="flex items-center gap-1 text-[11px] font-normal normal-case text-muted-foreground">
              {provenance.gstRate?.source === "verified_reference" ? (
                <Badge variant="outline" className="border-chart-2 text-chart-2 text-[10px]">
                  Verified Reference
                </Badge>
              ) : provenance.gstRate?.source === "ai_suggested" ? (
                <Badge variant="outline" className="border-ai text-ai text-[10px]">
                  AI Suggested
                </Badge>
              ) : null}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          {/* HSN/SAC Code */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <Label htmlFor="item-hsn" className="text-xs font-medium">
                HSN / SAC code
              </Label>
              <span className="text-[10px] text-muted-foreground">
                6 or 8 digits standard
              </span>
            </div>
            <Input
              id="item-hsn"
              name="hsnSac"
              placeholder="e.g. 84821010"
              value={data.hsnSac || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "hsnSac",
                  value: e.target.value || null,
                })
              }
              className="h-8 font-mono text-xs"
            />
          </div>

          {/* GST Rate Quick Pills */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">GST Rate (%)</Label>
              <span className="text-[10px] text-muted-foreground">
                CGST + SGST or IGST
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {STANDARD_GST_RATES.map((rate) => {
                const isSelected = data.gstRate === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() =>
                      dispatch({
                        type: "SET_FIELD",
                        field: "gstRate",
                        value: rate,
                      })
                    }
                    className={`h-7 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground font-semibold"
                        : "border-border bg-background text-foreground hover:bg-muted"
                    }`}
                  >
                    {rate}%
                  </button>
                );
              })}
              <Input
                type="number"
                step="0.01"
                placeholder="Custom %"
                value={
                  STANDARD_GST_RATES.includes(data.gstRate || "")
                    ? ""
                    : data.gstRate || ""
                }
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "gstRate",
                    value: e.target.value || null,
                  })
                }
                className="h-7 w-20 text-xs"
              />
            </div>
          </div>

          {/* Review needed banner if rate or HSN is absent */}
          {(!data.gstRate || !data.hsnSac) && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-400">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
              <div>
                <span className="font-semibold">Review needed:</span> GST rate or HSN code is
                not yet specified. Indisoftpro never defaults to 18% automatically to ensure tax compliance.
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
