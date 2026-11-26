"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/patterns";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { HsnSacCombobox } from "@/components/patterns/hsn-sac-combobox";
import { validateItemCandidate } from "@indisoftpro/validation";
import { FormIssue } from "@/components/patterns/form-issue";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Combobox,
  ComboboxActionRow,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from "@indisoftpro/ui/components/ui/combobox";
import {
  DimensionInput,
  type DimensionValue,
} from "@indisoftpro/ui/components/ui/dimension-input";
import {
  HierarchicalCombobox,
  type HierarchicalOption,
} from "@indisoftpro/ui/components/ui/hierarchical-combobox";
import {
  CheckIcon,
  SparklesIcon,
  UndoIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import type { StockGroupRow } from "@indisoftpro/services/stock";
import { DuplicateHint } from "@/components/duplicates/duplicate-hint";
import { useItemEditor, missingMasterKey } from "../context/item-context";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { CurrencyInput } from "@indisoftpro/ui/components/patterns/currency-input";
import { NumericInput } from "@indisoftpro/ui/components/patterns/numeric-input";
import { MasterPickerCombobox } from "./master-picker-combobox";
import {
  saveStockGroupAction,
  saveStockCategoryAction,
  saveUnitAction,
  saveGodownAction,
} from "../../actions";

const STANDARD_GST_RATES = ["0", "5", "12", "18", "28"];
const ITEM_STATUSES = [
  { value: "active", label: "Active", tone: "success" as const },
  { value: "draft", label: "Draft", tone: "warning" as const },
  { value: "archived", label: "Archived", tone: "neutral" as const },
];
const OVERVIEW_GUIDE_STEP_IDS = new Set([
  "basic-details",
  "unit-of-measure",
  "pricing",
  "gst-tax",
]);

function buildStockGroupOptions(
  groups: StockGroupRow[],
): HierarchicalOption<StockGroupRow>[] {
  const groupsById = new Map(groups.map((group) => [group.id, group]));
  const childrenByParentId = new Map<string, StockGroupRow[]>();

  for (const group of groups) {
    if (!group.parentId || !groupsById.has(group.parentId)) continue;
    const siblings = childrenByParentId.get(group.parentId) ?? [];
    siblings.push(group);
    childrenByParentId.set(group.parentId, siblings);
  }

  const visited = new Set<string>();
  const buildOption = (
    group: StockGroupRow,
    ancestors: Set<string>,
  ): HierarchicalOption<StockGroupRow> => {
    visited.add(group.id);
    const nextAncestors = new Set(ancestors).add(group.id);
    const children = (childrenByParentId.get(group.id) ?? [])
      .filter((child) => !nextAncestors.has(child.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((child) => buildOption(child, nextAncestors));

    return {
      id: group.id,
      label: group.name,
      data: group,
      ...(children.length ? { children } : {}),
    };
  };

  const roots = groups.filter(
    (group) =>
      !group.parentId ||
      group.parentId === group.id ||
      !groupsById.has(group.parentId),
  );
  const options = roots.map((group) => buildOption(group, new Set()));

  for (const group of groups) {
    if (!visited.has(group.id)) options.push(buildOption(group, new Set()));
  }

  return options;
}

export function OverviewTab() {
  const {
    state,
    dispatch,
    bundle,
    missingMasters,
    skippedMissingKeys,
    toggleMissingMaster,
    duplicateCheck,
  } = useItemEditor();
  const { data, errors, provenance, activeGuideStepId } = state;
  const [createdGroups, setCreatedGroups] = React.useState<
    typeof bundle.groups
  >([]);
  const [createdCategories, setCreatedCategories] = React.useState<
    typeof bundle.categories
  >([]);
  const [groupCreateError, setGroupCreateError] = React.useState<string | null>(
    null,
  );
  const [categoryCreateError, setCategoryCreateError] = React.useState<
    string | null
  >(null);
  const [categoryQuery, setCategoryQuery] = React.useState("");
  const groups = React.useMemo(
    () => [...bundle.groups, ...createdGroups],
    [bundle.groups, createdGroups],
  );
  const categories = React.useMemo(
    () => [...bundle.categories, ...createdCategories],
    [bundle.categories, createdCategories],
  );
  const stockGroupOptions = React.useMemo(
    () => buildStockGroupOptions(groups),
    [groups],
  );
  const categoryOptions = React.useMemo(
    () => [
      { id: "__none__", name: "(None / General)" },
      ...categories.map(({ id, name }) => ({ id, name })),
    ],
    [categories],
  );
  const selectedCategory =
    categoryOptions.find((option) =>
      data.stockCategoryId
        ? option.id === data.stockCategoryId
        : option.id === "__none__",
    ) ?? null;
  const packedDimensions: DimensionValue = data.packedDimensions ?? {
    length: "",
    width: "",
    height: "",
    unit: "cm",
  };
  const guideStepForCard =
    activeGuideStepId === "opening-balance" ? "pricing" : activeGuideStepId;
  const activeOverviewGuideStepId = OVERVIEW_GUIDE_STEP_IDS.has(
    guideStepForCard,
  )
    ? guideStepForCard
    : "basic-details";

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
      setCreatedGroups((current) => [...current, res.data]);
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
      setCreatedCategories((current) => [...current, res.data]);
      dispatch({
        type: "SET_FIELD",
        field: "stockCategoryId",
        value: res.data.id,
      });
      return res.data.id;
    }
    throw new Error(res.ok ? "Failed to save category" : res.error);
  };

  const createCategoryFromQuery = async () => {
    const name = categoryQuery.trim();
    if (!name) return;
    setCategoryCreateError(null);
    try {
      await handleCreateCategory(name);
      setCategoryQuery("");
    } catch (error) {
      setCategoryCreateError(
        error instanceof Error ? error.message : "Failed to save category",
      );
    }
  };

  const handleCreateUnit = async (
    name: string,
    extra?: Record<string, string | number>,
  ) => {
    const res = await saveUnitAction({
      name,
      symbol: extra?.symbol ? String(extra.symbol) : name,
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
        : ("error" in res && typeof res.error === "string"
            ? res.error
            : undefined) || "Failed to save unit",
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
    <div className="grid grid-cols-1 gap-y-8 gap-x-6 @3xl/main:grid-cols-2">
      {/* ------------------------------------------------------------------ */}
      {/* Card 1: Item Identity                                              */}
      {/* ------------------------------------------------------------------ */}
      <Card id="card-identity" className="border-0 shadow-none">
        <CardHeader className="p-0 pb-1!">
          <CardTitle className="flex items-center text-sm font-semibold text-foreground">
            Item Identity
          </CardTitle>
        </CardHeader>
        <CardContent
          className={cn(
            "@container/card flex flex-col gap-3 rounded-2xl bg-card p-4 shadow",
            activeOverviewGuideStepId === "basic-details"
              ? "ring-2 ring-brand"
              : undefined,
          )}
        >
          {/* Title */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="item-name" className="text-foreground">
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
              aria-invalid={!!errors.name}
              autoFocus
            />
            {errors.name && (
              <span className="text-xs font-medium text-destructive">
                {errors.name}
              </span>
            )}
            <DuplicateHint state={duplicateCheck} />
          </div>

          {/* SKU and lifecycle status */}
          <div className="grid grid-cols-1 gap-3 @[21rem]/card:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <Label htmlFor="item-alias" className="text-foreground">
                  SKU / Alias
                </Label>
                <span className="text-xs text-muted-foreground">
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
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="item-status" className="text-foreground">
                Status
              </Label>
              <Select
                items={ITEM_STATUSES.map(({ value, label }) => ({
                  value,
                  label,
                }))}
                onValueChange={(value) => {
                  if (value) {
                    dispatch({
                      type: "SET_FIELD",
                      field: "status",
                      value,
                    });
                  }
                }}
                value={data.status}
              >
                <SelectTrigger
                  dot={
                    ITEM_STATUSES.find((status) => status.value === data.status)
                      ?.tone
                  }
                  id="item-status"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {ITEM_STATUSES.map((status) => (
                    <SelectItem key={status.value} value={status.value}>
                      {status.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          </div>

          {/* Stock Group & Stock Category Grid */}
          <div className="grid grid-cols-1 gap-3 @[21rem]/card:grid-cols-2">
            {/* Hierarchical stock group picker */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="item-group" className="text-foreground">
                  Stock group <span className="text-destructive">*</span>
                </Label>
              </div>
              <HierarchicalCombobox
                aria-required="true"
                id="item-group"
                invalid={!!errors.stockGroupId}
                ai={
                  provenance.stockGroupId?.source === "ai_suggested" ||
                  provenance.stockGroupId?.source === "verified_reference"
                }
                onCreate={(name) => {
                  setGroupCreateError(null);
                  void handleCreateGroup(name).catch((error: unknown) => {
                    setGroupCreateError(
                      error instanceof Error
                        ? error.message
                        : "Failed to save stock group",
                    );
                  });
                }}
                onValueChange={(id) => {
                  setGroupCreateError(null);
                  dispatch({
                    type: "SET_FIELD",
                    field: "stockGroupId",
                    value: id,
                  });
                }}
                options={stockGroupOptions}
                placeholder="Select group..."
                searchPlaceholder="Search groups..."
                showPathInTrigger
                value={data.stockGroupId}
              />
              {groupCreateError && (
                <span className="text-xs font-medium text-destructive">
                  {groupCreateError}
                </span>
              )}
              {errors.stockGroupId && (
                <span className="text-xs font-medium text-destructive">
                  {errors.stockGroupId}
                </span>
              )}
            </div>

            {/* Searchable category picker */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="item-category" className="text-foreground">
                  Category
                </Label>
              </div>
              <Combobox
                inputValue={categoryQuery}
                items={categoryOptions}
                itemToStringLabel={(option) => option.name}
                onInputValueChange={setCategoryQuery}
                onValueChange={(option) => {
                  setCategoryCreateError(null);
                  dispatch({
                    type: "SET_FIELD",
                    field: "stockCategoryId",
                    value:
                      option && option.id !== "__none__" ? option.id : null,
                  });
                }}
                value={selectedCategory}
              >
                <ComboboxInput
                  aria-label="Category"
                  id="item-category"
                  placeholder="(None / General)"
                  showClear
                />
                <ComboboxPopup>
                  <ComboboxEmpty className="p-0 text-left">
                    {categoryQuery.trim() ? (
                      <ComboboxActionRow
                        onClick={() => void createCategoryFromQuery()}
                      >
                        Add category: {categoryQuery.trim()}
                      </ComboboxActionRow>
                    ) : (
                      "No categories found"
                    )}
                  </ComboboxEmpty>
                  <ComboboxList>
                    {(option) => (
                      <ComboboxItem key={option.id} value={option}>
                        {option.name}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxPopup>
              </Combobox>
              {categoryCreateError && (
                <span className="text-xs font-medium text-destructive">
                  {categoryCreateError}
                </span>
              )}
            </div>
          </div>

          {missingMasters.filter(
            (m) =>
              (m.kind === "unit" && !data.unitId) ||
              (m.kind === "stock_group" && !data.stockGroupId) ||
              m.kind === "godown",
          ).length > 0 && (
            <Alert variant="info">
              <AlertDescription className="flex flex-col gap-2">
                <span className="text-xs font-medium text-foreground">
                  Missing masters queued to create atomically on save:
                </span>
                <div className="flex flex-wrap gap-3">
                  {missingMasters
                    .filter(
                      (m) =>
                        (m.kind === "unit" && !data.unitId) ||
                        (m.kind === "stock_group" && !data.stockGroupId) ||
                        m.kind === "godown",
                    )
                    .map((m) => {
                      const k = missingMasterKey(m);
                      const checked = !skippedMissingKeys.has(k);
                      const labelText =
                        m.kind === "unit"
                          ? `Unit: ${m.name} (${m.symbol})`
                          : m.kind === "stock_group"
                            ? `Stock group: ${m.parentName ? `${m.parentName} › ` : ""}${m.name}`
                            : `Godown: ${m.name}`;
                      return (
                        <label
                          key={k}
                          className="flex cursor-pointer items-center gap-1.5 text-xs"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleMissingMaster(k)}
                          />
                          <span>{labelText}</span>
                        </label>
                      );
                    })}
                </div>
              </AlertDescription>
            </Alert>
          )}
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
        <CardContent
          className={cn(
            "@container/card flex flex-col gap-3 rounded-2xl bg-card p-4 shadow",
            activeOverviewGuideStepId === "unit-of-measure"
              ? "ring-2 ring-brand"
              : undefined,
          )}
        >
          {/* Base Unit with Combobox + Dialog */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="item-unit" className="text-foreground">
              Base unit <span className="text-destructive">*</span>
            </Label>
            <MasterPickerCombobox
              id="item-unit"
              label="Unit"
              value={data.unitId}
              ai={
                provenance.unitId?.source === "ai_suggested" ||
                provenance.unitId?.source === "verified_reference"
              }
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
              <span className="text-xs font-medium text-destructive">
                {errors.unitId}
              </span>
            )}
          </div>

          {/* Alternate Unit & Conversion */}
          <div className="grid grid-cols-1 gap-3 @[21rem]/card:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="item-alt-unit" className="text-foreground">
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
              <Label htmlFor="item-conversion" className="text-foreground">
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
              <CheckIcon className="size-4 text-success" />
              <span>
                1 {altUnitName} ={" "}
                <strong className="text-foreground">
                  {data.altConversion} {baseUnit.symbol || baseUnit.name}
                </strong>
              </span>
            </div>
          )}

          {!isService && (
            <div className="flex flex-col gap-1.5 border-t border-border/50 pt-3">
              <Label className="text-foreground">Packed dimensions</Label>
              <p className="text-xs text-muted-foreground">
                Enter length, width, and height for shipping or storage.
              </p>
              <DimensionInput
                aria-label="Packed dimensions"
                id="packed-dimensions"
                onValueChange={(value) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "packedDimensions",
                    value,
                  })
                }
                value={packedDimensions}
              />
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
        <CardContent
          className={cn(
            "@container/card flex flex-col gap-3 rounded-2xl bg-card p-4 shadow",
            activeOverviewGuideStepId === "pricing"
              ? "ring-2 ring-brand"
              : undefined,
          )}
        >
          <div className="grid grid-cols-1 gap-3 @[20rem]/card:grid-cols-2">
            {/* Selling Price with CurrencyInput matching image 5 */}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="item-selling-price" className="text-foreground">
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
              />
            </div>

            {/* Buying Price with CurrencyInput */}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="item-buying-price" className="text-foreground">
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
              />
            </div>
          </div>

          {/* Progressive Opening Stock (only for stock items) */}
          {!isService && (
            <div className="flex flex-col gap-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <Label htmlFor="item-opening-qty" className="text-foreground">
                  Opening stock quantity
                </Label>
                <span className="text-xs text-muted-foreground">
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
              />

              {/* Reveal Godown, Rate, Value only if Qty > 0 */}
              {hasOpeningStock && (
                <div className="mt-1 grid grid-cols-1 gap-2.5 pt-2 border-t border-border/50 @[22rem]/card:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <Label
                      htmlFor="item-godown"
                      className="text-xs font-medium text-foreground"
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
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label
                      htmlFor="item-opening-rate"
                      className="text-xs font-medium text-foreground"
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
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label className="text-xs font-medium text-muted-foreground">
                      Total value (₹)
                    </Label>
                    <div className="flex h-9 items-center rounded-md bg-muted px-2.5 text-sm font-semibold tabular-nums text-foreground">
                      ₹{openingStockValue}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1 @[22rem]/card:col-span-3">
                    <div className="grid grid-cols-1 gap-2.5 @[20rem]/card:grid-cols-2">
                      <div className="flex flex-col gap-1">
                        <Label
                          htmlFor="item-opening-po"
                          className="text-xs font-medium text-muted-foreground"
                        >
                          Initial Purchase Order (optional)
                        </Label>
                        <MasterPickerCombobox
                          id="item-opening-po"
                          label="Purchase Order"
                          value={data.openingPoId ?? null}
                          options={bundle.purchaseOrders ?? []}
                          placeholder="Search PO..."
                          searchPlaceholder="Search PO number..."
                          onSelect={(id) =>
                            dispatch({
                              type: "SET_FIELD",
                              field: "openingPoId",
                              value: id,
                            })
                          }
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label
                          htmlFor="item-opening-grn"
                          className="text-xs font-medium text-muted-foreground"
                        >
                          Initial GRN reference (optional)
                        </Label>
                        <MasterPickerCombobox
                          id="item-opening-grn"
                          label="GRN"
                          value={data.openingGrnId ?? null}
                          options={bundle.grns ?? []}
                          placeholder="Search GRN..."
                          searchPlaceholder="Search GRN number..."
                          onSelect={(id) =>
                            dispatch({
                              type: "SET_FIELD",
                              field: "openingGrnId",
                              value: id,
                            })
                          }
                        />
                      </div>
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
              <Badge variant="ai-light">
                <SparklesIcon className="size-3" />
                <span>AI Auto-filled</span>
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent
          className={cn(
            "@container/card flex flex-col gap-3 rounded-2xl bg-card p-4 shadow",
            activeOverviewGuideStepId === "gst-tax"
              ? "ring-2 ring-brand"
              : undefined,
          )}
        >
          {/* HSN/SAC Code with AI Surface & Border State */}
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <Label
                htmlFor="item-hsn"
                className="text-foreground flex items-center gap-1.5"
              >
                <span>HSN / SAC code</span>
                {isHsnAi && (
                  <span className="text-xs text-ai font-semibold flex items-center gap-0.5">
                    <SparklesIcon className="size-3" /> AI
                  </span>
                )}
              </Label>
              <span className="text-xs text-muted-foreground">
                6 or 8 digits standard
              </span>
            </div>
            <div className="relative">
              <HsnSacCombobox
                id="item-hsn"
                name="hsnSac"
                ai={
                  isHsnAi ||
                  provenance.hsnSac?.source === "verified_reference"
                }
                placeholder="Search HSN / SAC (e.g. 4802, copier paper)"
                value={data.hsnSac || ""}
                contextHint={{
                  title: data.name,
                  description: data.description,
                  unitHint: baseUnit?.symbol ?? baseUnit?.name ?? undefined,
                  groupHint:
                    bundle.groups.find((g) => g.id === data.stockGroupId)
                      ?.name ?? undefined,
                  categoryHint:
                    bundle.categories.find((c) => c.id === data.stockCategoryId)
                      ?.name ?? undefined,
                  supplyTypeHint:
                    data.itemType === "service" ||
                    data.gstSupplyType === "services"
                      ? "services"
                      : "goods",
                }}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "hsnSac",
                    value: val || null,
                  })
                }
                onSelectEntry={(entry) => {
                  dispatch({
                    type: "SET_FIELD",
                    field: "gstSupplyType",
                    value: entry.isService ? "services" : "goods",
                  });
                  if (!data.gstRate) {
                    dispatch({
                      type: "SET_FIELD",
                      field: "gstRate",
                      value: String(Number(entry.gstRate)),
                    });
                  }
                }}
                className={cn(
                  "font-sans tabular-nums transition-colors",
                  isHsnAi && [
                    "border-ai/60 bg-ai-surface/50 dark:bg-ai-surface/20",
                    "focus-visible:border-ai focus-visible:ring-ai/20",
                  ],
                )}
              />
              {isHsnAi && (
                <Button
                  type="button"
                  variant="tertiary"
                  size="icon"
                  onClick={() =>
                    dispatch({
                      type: "SET_FIELD",
                      field: "hsnSac",
                      value: null,
                    })
                  }
                  title="Undo AI suggestion"
                  className="absolute right-8 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <UndoIcon className="size-3.5" />
                </Button>
              )}
            </div>
            {state.suggestions.length > 0 && (
              <div
                className="flex flex-wrap items-center gap-1.5"
                aria-live="polite"
              >
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <SparklesIcon aria-hidden="true" className="size-3 text-ai" />
                  <span>Suggested:</span>
                </span>
                {state.suggestions.slice(0, 3).map((s) => {
                  const rateStr = String(Number(s.gstRate));
                  const isActive = data.hsnSac?.trim() === s.code;
                  return (
                    <Button
                      key={s.code}
                      type="button"
                      size="sm"
                      variant={isActive ? "primary" : "secondary"}
                      onClick={() =>
                        dispatch({
                          type: "APPLY_SUGGESTION",
                          suggestion: s,
                          appliedFields: {
                            hsnSac: s.code,
                            gstRate: rateStr,
                            gstSupplyType: s.isService ? "services" : "goods",
                          },
                        })
                      }
                      title={`${s.description} — ${s.reason}`}
                      className="tabular-nums"
                    >
                      <span>{s.code}</span>
                      <span className="text-muted-foreground">
                        · {rateStr}% GST
                      </span>
                    </Button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Synchronized Taxability */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="overview-taxability" className="text-foreground">
                Taxability
              </Label>
              <span className="text-xs text-muted-foreground">
                Synced with Tax tab
              </span>
            </div>
            <Select
              value={data.taxability}
              items={[
                { value: "taxable", label: "Taxable (Standard GST applied)" },
                { value: "exempt", label: "Exempt (Sec 11)" },
                { value: "nil_rated", label: "Nil Rated (0%)" },
                { value: "non_gst", label: "Non-GST Supply" },
              ]}
              onValueChange={(next) => {
                if (next) {
                  dispatch({
                    type: "SET_FIELD",
                    field: "taxability",
                    value: next as
                      "taxable" | "exempt" | "nil_rated" | "non_gst",
                  });
                }
              }}
            >
              <SelectTrigger
                id="overview-taxability"
                dot={
                  data.taxability === "taxable"
                    ? "success"
                    : data.taxability === "exempt"
                      ? "info"
                      : "neutral"
                }
              >
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="taxable">
                  Taxable (Standard GST applied)
                </SelectItem>
                <SelectItem value="exempt">Exempt (Sec 11)</SelectItem>
                <SelectItem value="nil_rated">Nil Rated (0%)</SelectItem>
                <SelectItem value="non_gst">Non-GST Supply</SelectItem>
              </SelectPopup>
            </Select>
          </div>

          {/* GST Rate Quick Pills with AI State */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-foreground flex items-center gap-1.5">
                <span>GST Rate (%)</span>
                {isGstAi && (
                  <Badge variant="ai-light">
                    <SparklesIcon className="size-3" />
                    <span>AI</span>
                  </Badge>
                )}
              </Label>
              {data.gstRate ? (
                <Badge variant="info-light">
                  {(() => {
                    try {
                      const rate = new Decimal(data.gstRate);
                      const half = rate.div(2).toDecimalPlaces(2).toString();
                      return `CGST ${half}% + SGST ${half}% (Intra) · IGST ${rate.toString()}%`;
                    } catch {
                      return "CGST + SGST or IGST";
                    }
                  })()}
                </Badge>
              ) : (
                <span className="text-xs text-muted-foreground">
                  CGST + SGST or IGST
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {STANDARD_GST_RATES.map((rate) => {
                const isSelected = data.gstRate === rate;
                return (
                  <Button
                    key={rate}
                    type="button"
                    size="sm"
                    variant={isSelected ? "primary" : "secondary"}
                    onClick={() =>
                      dispatch({
                        type: "SET_FIELD",
                        field: "gstRate",
                        value: rate,
                      })
                    }
                    className={cn(
                      "tabular-nums font-medium",
                      isSelected &&
                        isGstAi &&
                        "bg-ai text-white hover:bg-ai/90",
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
                  "w-24 font-sans tabular-nums",
                  isGstAi &&
                    !STANDARD_GST_RATES.includes(data.gstRate || "") && [
                      "border-ai/60 bg-ai-surface/50",
                    ],
                )}
              />
            </div>
          </div>

          {/* AI Banner or Review Needed Banner */}
          {isHsnAi || isGstAi ? (
            <div className="flex items-start gap-2 rounded-lg bg-ai-surface/40 p-2.5 text-xs text-foreground">
              <SparklesIcon className="mt-0.5 size-4 shrink-0 text-ai" />
              <div>
                <span className="font-semibold text-ai">
                  AI Tariff Suggestion:
                </span>{" "}
                HSN <strong>{data.hsnSac}</strong> and{" "}
                <strong>{data.gstRate}% GST</strong> were automatically matched
                from your item description. Click any rate or edit the code to
                override.
              </div>
            </div>
          ) : !data.gstRate || !data.hsnSac ? (
            <Alert variant="warning">
              <AlertDescription className="text-foreground">
                <div>
                  <span className="font-semibold">Review needed:</span> GST rate
                  or HSN code is not yet specified. Indisoftpro never defaults
                  to 18% automatically to ensure tax compliance.
                </div>
              </AlertDescription>
            </Alert>
          ) : null}
          <FormIssue
            issues={
              validateItemCandidate({
                name: data.name || "Item",
                hsnSac: data.hsnSac,
                itemType: data.itemType === "service" ? "service" : "stock",
                gstRate: data.gstRate,
              }).issues
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
