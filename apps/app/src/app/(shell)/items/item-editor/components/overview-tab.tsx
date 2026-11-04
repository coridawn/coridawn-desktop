"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/ui/card";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CheckIcon,
  PlusIcon,
  SparklesIcon,
  TriangleAlertIcon,
  UndoIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useItemEditor } from "../context/item-context";
import { CurrencyInput } from "./currency-input";
import { NumericInput } from "./numeric-input";
import { MasterPickerCombobox } from "./master-picker-combobox";
import {
  saveStockGroupAction,
  saveStockCategoryAction,
  saveUnitAction,
  saveGodownAction,
} from "../../actions";

const STANDARD_GST_RATES = ["0", "5", "12", "18", "28"];

export function OverviewTab() {
  const { state, dispatch, bundle } = useItemEditor();
  const { data, errors, provenance } = state;

  const isService = data.itemType === "service";

  // Check if HSN or GST was auto-filled by AI
  const isHsnAi = provenance.hsnSac?.source === "ai_suggested";
  const isGstAi = provenance.gstRate?.source === "ai_suggested";

  // Calculate opening stock value
  const openingStockValue = React.useMemo(() => {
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

  const hasOpeningStock = React.useMemo(() => {
    try {
      return new Decimal(data.openingQuantity || "0").gt(0);
    } catch {
      return false;
    }
  }, [data.openingQuantity]);

  // Selected base and alt unit names
  const baseUnit = bundle.units.find((u) => u.id === data.unitId);
  const altUnitName = data.altUnit?.trim();

  // Create handlers for quick-add dialogs
  const handleCreateGroup = async (name: string) => {
    const res = await saveStockGroupAction({ name });
    if (res.ok && res.data) {
      bundle.groups.push(res.data);
      dispatch({
        type: "SET_FIELD",
        field: "stockGroupId",
        value: res.data.id,
      });
      return res.data.id;
    }
    throw new Error(res.ok ? "Failed to save group" : res.error);
  };

  const handleCreateCategory = async (name: string) => {
    const res = await saveStockCategoryAction({ name });
    if (res.ok && res.data) {
      bundle.categories.push(res.data);
      dispatch({
        type: "SET_FIELD",
        field: "stockCategoryId",
        value: res.data.id,
      });
      return res.data.id;
    }
    throw new Error(res.ok ? "Failed to save category" : res.error);
  };

  const handleCreateUnit = async (
    name: string,
    extra?: Record<string, any>,
  ) => {
    const res = await saveUnitAction({
      name,
      symbol: extra?.symbol || name,
      isSimple: true,
      decimalPlaces: extra?.decimalPlaces ? Number(extra.decimalPlaces) : 0,
    });
    if (res.ok && res.data) {
      bundle.units.push(res.data);
      dispatch({ type: "SET_FIELD", field: "unitId", value: res.data.id });
      return res.data.id;
    }
    throw new Error(
      res.ok
        ? "Failed to save unit"
        : (res as any).error || "Failed to save unit",
    );
  };

  const handleCreateGodown = async (name: string) => {
    const res = await saveGodownAction({ name });
    if (res.ok && res.data) {
      bundle.godowns.push(res.data);
      dispatch({ type: "SET_FIELD", field: "godownId", value: res.data.id });
      return res.data.id;
    }
    throw new Error(res.ok ? "Failed to save godown" : res.error);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* ------------------------------------------------------------------ */}
      {/* Card 1: Item Identity                                              */}
      {/* ------------------------------------------------------------------ */}
      <Card id="card-identity" className="border-0 shadow-none">
        <CardHeader className="p-0 pb-1!">
          <CardTitle className="flex items-center text-sm font-semibold text-foreground">
            Item Identity
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-xs">
          {/* Title */}
          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="item-name"
              className="text-xs font-medium text-foreground"
            >
              Item title <span className="text-destructive">*</span>
            </Label>
            <Input
              id="item-name"
              name="name"
              placeholder="e.g. Chrome Steel Ball Bearing 6204ZZ"
              value={data.name}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "name",
                  value: e.target.value,
                })
              }
              className={cn(
                "h-9 text-xs sm:text-sm",
                errors.name &&
                  "border-destructive focus-visible:ring-destructive",
              )}
              autoFocus
            />
            {errors.name && (
              <span className="text-[11px] font-medium text-destructive">
                {errors.name}
              </span>
            )}
          </div>

          {/* Alias / SKU */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="item-alias"
                className="text-xs font-medium text-foreground"
              >
                SKU / Alias
              </Label>
              <span className="text-[10px] text-muted-foreground">
                Unique identifier
              </span>
            </div>
            <Input
              id="item-alias"
              name="alias"
              placeholder="e.g. BRG-6204"
              value={data.alias || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "alias",
                  value: e.target.value,
                })
              }
              className="h-9 text-xs sm:text-sm"
            />
          </div>

          {/* Stock Group & Stock Category Grid */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Stock Group with Combobox + Dialog */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="item-group"
                  className="text-xs font-medium text-foreground"
                >
                  Stock group <span className="text-destructive">*</span>
                </Label>
              </div>
              <MasterPickerCombobox
                id="item-group"
                label="Stock group"
                value={data.stockGroupId}
                options={bundle.groups}
                placeholder="Select group..."
                searchPlaceholder="Search groups..."
                onSelect={(id) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "stockGroupId",
                    value: id,
                  })
                }
                createTitle="Add Stock Group"
                onCreate={handleCreateGroup}
                required
                error={errors.stockGroupId}
              />
              {errors.stockGroupId && (
                <span className="text-[11px] font-medium text-destructive">
                  {errors.stockGroupId}
                </span>
              )}
            </div>

            {/* Stock Category with Combobox + Dialog */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="item-category"
                  className="text-xs font-medium text-foreground"
                >
                  Category
                </Label>
              </div>
              <MasterPickerCombobox
                id="item-category"
                label="Category"
                value={data.stockCategoryId}
                options={bundle.categories}
                placeholder="(None / General)"
                searchPlaceholder="Search categories..."
                onSelect={(id) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "stockCategoryId",
                    value: id,
                  })
                }
                createTitle="Add Stock Category"
                onCreate={handleCreateCategory}
              />
            </div>
          </div>

          {/* Description */}
          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="item-description"
              className="text-xs font-medium text-foreground"
            >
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
              className="resize-none text-xs sm:text-sm"
            />
          </div>
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------ */}
      {/* Card 2: Units of Measure                                           */}
      {/* ------------------------------------------------------------------ */}
      <Card id="card-units" className="border-0 shadow-none">
        <CardHeader className="p-0 pb-1!">
          <CardTitle className="flex items-center text-sm font-semibold text-foreground">
            Units of Measure
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-xs">
          {/* Base Unit with Combobox + Dialog */}
          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="item-unit"
              className="text-xs font-medium text-foreground"
            >
              Base unit <span className="text-destructive">*</span>
            </Label>
            <MasterPickerCombobox
              id="item-unit"
              label="Unit"
              value={data.unitId}
              options={bundle.units.map((u) => ({
                id: u.id,
                name: u.name,
                symbol: u.symbol,
              }))}
              placeholder="Select base unit..."
              searchPlaceholder="Search units..."
              onSelect={(id) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "unitId",
                  value: id,
                })
              }
              createTitle="Add Custom Unit"
              onCreate={handleCreateUnit}
              createExtraFields={[
                {
                  key: "symbol",
                  label: "Unit Symbol (e.g. Nos, kg, ltr)",
                  type: "text",
                  placeholder: "e.g. Nos",
                },
                {
                  key: "decimalPlaces",
                  label: "Decimal Places",
                  type: "number",
                  defaultValue: 0,
                  placeholder: "0 to 4",
                },
              ]}
              required
              error={errors.unitId}
            />
            {errors.unitId && (
              <span className="text-[11px] font-medium text-destructive">
                {errors.unitId}
              </span>
            )}
          </div>

          {/* Alternate Unit & Conversion */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="item-alt-unit"
                className="text-xs font-medium text-foreground"
              >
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
                className="h-9 text-xs sm:text-sm"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="item-conversion"
                className="text-xs font-medium text-foreground"
              >
                Conversion factor
              </Label>
              <NumericInput
                id="item-conversion"
                name="altConversion"
                placeholder="e.g. 10.000000"
                value={data.altConversion || ""}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "altConversion",
                    value: val,
                  })
                }
                suffix={baseUnit ? baseUnit.symbol || baseUnit.name : undefined}
                className="h-9 text-xs sm:text-sm"
              />
            </div>
          </div>

          {/* Unit Equality Preview */}
          {altUnitName && data.altConversion && baseUnit && (
            <div className="flex items-center gap-2 rounded-lg bg-muted/60 p-2.5 text-xs text-muted-foreground">
              <CheckIcon className="size-4 text-emerald-600 dark:text-emerald-400" />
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
      <Card id="card-pricing" className="border-0 shadow-none">
        <CardHeader className="p-0 pb-1!">
          <CardTitle className="flex items-center text-sm font-semibold text-foreground">
            Pricing & Valuation
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-xs">
          <div className="grid grid-cols-2 gap-3">
            {/* Selling Price with CurrencyInput matching image 5 */}
            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="item-selling-price"
                className="text-xs font-medium text-foreground"
              >
                Selling price (₹)
              </Label>
              <CurrencyInput
                id="item-selling-price"
                name="sellingPrice"
                placeholder="0.00"
                value={data.sellingPrice || ""}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "sellingPrice",
                    value: val,
                  })
                }
                className="h-9"
              />
            </div>

            {/* Buying Price with CurrencyInput */}
            <div className="flex flex-col gap-1.5">
              <Label
                htmlFor="item-buying-price"
                className="text-xs font-medium text-foreground"
              >
                Buying price (₹)
              </Label>
              <CurrencyInput
                id="item-buying-price"
                name="buyingPrice"
                placeholder="0.00"
                value={data.buyingPrice || ""}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "buyingPrice",
                    value: val,
                  })
                }
                className="h-9"
              />
            </div>
          </div>

          {/* Progressive Opening Stock (only for stock items) */}
          {!isService && (
            <div className="flex flex-col gap-2 pt-1">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="item-opening-qty"
                  className="text-xs font-medium text-foreground"
                >
                  Opening stock quantity
                </Label>
                <span className="text-[10px] text-muted-foreground">
                  Perpetual inventory baseline
                </span>
              </div>
              <NumericInput
                id="item-opening-qty"
                name="openingQuantity"
                placeholder="0.0000"
                value={data.openingQuantity}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "openingQuantity",
                    value: val || "0.0000",
                  })
                }
                suffix={baseUnit?.symbol || baseUnit?.name || undefined}
                className="h-9 text-xs sm:text-sm"
              />

              {/* Reveal Godown, Rate, Value only if Qty > 0 */}
              {hasOpeningStock && (
                <div className="mt-1 grid grid-cols-1 gap-2.5 pt-2 border-t border-border/50 sm:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <Label
                      htmlFor="item-godown"
                      className="text-[11px] font-medium text-foreground"
                    >
                      Location / Godown
                    </Label>
                    <MasterPickerCombobox
                      id="item-godown"
                      label="Godown"
                      value={data.godownId}
                      options={bundle.godowns}
                      placeholder="Select location..."
                      searchPlaceholder="Search godowns..."
                      onSelect={(id) =>
                        dispatch({
                          type: "SET_FIELD",
                          field: "godownId",
                          value: id,
                        })
                      }
                      createTitle="Add Godown Location"
                      onCreate={handleCreateGodown}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label
                      htmlFor="item-opening-rate"
                      className="text-[11px] font-medium text-foreground"
                    >
                      Opening rate (₹)
                    </Label>
                    <CurrencyInput
                      id="item-opening-rate"
                      name="openingRate"
                      placeholder={data.buyingPrice || "0.00"}
                      value={data.openingRate}
                      onChange={(val) =>
                        dispatch({
                          type: "SET_FIELD",
                          field: "openingRate",
                          value: val || "0.00",
                        })
                      }
                      size="sm"
                      className="h-8"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label className="text-[11px] font-medium text-muted-foreground">
                      Total value (₹)
                    </Label>
                    <div className="flex h-8 items-center rounded-md bg-muted px-2.5 text-xs font-semibold tabular-nums text-foreground">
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
      <Card id="card-gst" className="border-0 shadow-none">
        <CardHeader className="p-0 pb-1!">
          <CardTitle className="flex items-center justify-between text-sm font-semibold text-foreground">
            <span>Indian GST Intelligence</span>
            {(isHsnAi || isGstAi) && (
              <span className="flex items-center gap-1 rounded-full bg-[var(--ai)]/15 px-2 py-0.5 text-2xs font-semibold text-[var(--ai)]">
                <SparklesIcon className="size-2.5" />
                <span>AI Auto-filled</span>
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-xs">
          {/* HSN/SAC Code with AI Surface & Border State */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="item-hsn"
                className="text-xs font-medium text-foreground flex items-center gap-1.5"
              >
                <span>HSN / SAC code</span>
                {isHsnAi && (
                  <span className="text-[10px] text-[var(--ai)] font-semibold flex items-center gap-0.5">
                    <SparklesIcon className="size-2.5" /> AI
                  </span>
                )}
              </Label>
              <span className="text-[10px] text-muted-foreground">
                6 or 8 digits standard
              </span>
            </div>
            <div className="relative">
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
                className={cn(
                  "h-9 text-xs sm:text-sm font-sans tabular-nums transition-all",
                  isHsnAi && [
                    "border-[var(--ai)]/60 bg-[var(--ai-surface)]/50 dark:bg-[var(--ai-surface)]/20",
                    "focus-visible:border-[var(--ai)] focus-visible:ring-[var(--ai)]/20",
                  ],
                )}
              />
              {isHsnAi && (
                <button
                  type="button"
                  onClick={() =>
                    dispatch({
                      type: "SET_FIELD",
                      field: "hsnSac",
                      value: null,
                    })
                  }
                  title="Undo AI suggestion"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <UndoIcon className="size-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* GST Rate Quick Pills with AI State */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                <span>GST Rate (%)</span>
                {isGstAi && (
                  <span className="text-[10px] text-[var(--ai)] font-semibold flex items-center gap-0.5">
                    <SparklesIcon className="size-2.5" /> AI
                  </span>
                )}
              </Label>
              <span className="text-[10px] text-muted-foreground">
                CGST + SGST or IGST
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {STANDARD_GST_RATES.map((rate) => {
                const isSelected = data.gstRate === rate;
                return (
                  <Button
                    key={rate}
                    size="sm"
                    variant={isSelected ? "solid" : "outline"}
                    onClick={() =>
                      dispatch({
                        type: "SET_FIELD",
                        field: "gstRate",
                        value: rate,
                      })
                    }
                    className={cn(
                      "rounded-lg h-8 px-3 font-medium text-xs",
                      isSelected &&
                        isGstAi &&
                        "bg-[var(--ai)] text-white hover:bg-[var(--ai)]/90",
                    )}
                  >
                    {rate}%
                  </Button>
                );
              })}
              <Input
                type="text"
                inputMode="decimal"
                placeholder="Custom %"
                value={
                  STANDARD_GST_RATES.includes(data.gstRate || "")
                    ? ""
                    : data.gstRate || ""
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "" || /^\d*\.?\d*$/.test(val)) {
                    dispatch({
                      type: "SET_FIELD",
                      field: "gstRate",
                      value: val || null,
                    });
                  }
                }}
                className={cn(
                  "h-8 w-24 text-xs font-sans tabular-nums",
                  isGstAi &&
                    !STANDARD_GST_RATES.includes(data.gstRate || "") && [
                      "border-[var(--ai)]/60 bg-[var(--ai-surface)]/50",
                    ],
                )}
              />
            </div>
          </div>

          {/* AI Banner or Review Needed Banner */}
          {isHsnAi || isGstAi ? (
            <div className="flex items-start gap-2 rounded-lg border border-[var(--ai)]/30 bg-[var(--ai-surface)]/40 p-2.5 text-xs text-foreground dark:bg-[var(--ai-surface)]/20">
              <SparklesIcon className="mt-0.5 size-4 shrink-0 text-[var(--ai)]" />
              <div>
                <span className="font-semibold text-[var(--ai)]">
                  AI Tariff Suggestion:
                </span>{" "}
                HSN <strong>{data.hsnSac}</strong> and{" "}
                <strong>{data.gstRate}% GST</strong> were automatically matched
                from your item description. Click any rate or edit the code to
                override.
              </div>
            </div>
          ) : !data.gstRate || !data.hsnSac ? (
            <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-300 border border-amber-500/20">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <span className="font-semibold">Review needed:</span> GST rate
                or HSN code is not yet specified. Indisoftpro never defaults to
                18% automatically to ensure tax compliance.
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
