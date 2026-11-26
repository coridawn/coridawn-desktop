"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { cn } from "@indisoftpro/ui/lib/utils";
import { getMessages, isLocale } from "@indisoftpro/i18n";
import {
  FormCard,
  FormCardBody,
  FormCardCollapsible,
  FormCardHeader,
} from "@indisoftpro/ui/components/ui/form-card";
import { InlineTable } from "@indisoftpro/ui/components/ui/inline-table";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { HsnSacCombobox } from "@/components/patterns/hsn-sac-combobox";
import { validateItemCandidate } from "@indisoftpro/validation";
import { FormIssue } from "@/components/patterns/form-issue";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  DimensionInput,
  type DimensionValue,
} from "@indisoftpro/ui/components/ui/dimension-input";
import {
  HierarchicalCombobox,
  buildHierarchicalOptions,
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
import { DuplicateHint } from "@/components/duplicates/duplicate-hint";
import { useItemEditor, missingMasterKey } from "../context/item-context";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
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

export function OverviewTab() {
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale);
  const {
    state,
    dispatch,
    bundle,
    missingMasters,
    skippedMissingKeys,
    toggleMissingMaster,
    duplicateCheck,
  } = useItemEditor();
  const { data, errors, provenance } = state;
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
  const groups = React.useMemo(
    () => [...bundle.groups, ...createdGroups],
    [bundle.groups, createdGroups],
  );
  const categories = React.useMemo(
    () => [...bundle.categories, ...createdCategories],
    [bundle.categories, createdCategories],
  );
  const stockGroupOptions = React.useMemo(
    () => buildHierarchicalOptions(groups),
    [groups],
  );
  const stockCategoryOptions = React.useMemo(
    () => buildHierarchicalOptions(categories),
    [categories],
  );
  const altUnitChoices = React.useMemo(
    () =>
      bundle.units.filter(
        (u) => u.isActive && u.id !== (data.unitId ?? ""),
      ),
    [bundle.units, data.unitId],
  );
  const packedDimensions: DimensionValue = data.packedDimensions ?? {
    length: "",
    width: "",
    height: "",
    unit: "cm",
  };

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

  // Selected base unit
  const baseUnit = bundle.units.find((u) => u.id === data.unitId);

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

  const updateConversionRow = (
    idx: number,
    patch: Partial<(typeof data.unitConversions)[number]>,
  ) => {
    const next = data.unitConversions.map((row, i) =>
      i === idx ? { ...row, ...patch } : row,
    );
    dispatch({
      type: "SET_FIELD",
      field: "unitConversions",
      value: next,
    });
  };

  const addConversionRow = () => {
    const usedIds = new Set(data.unitConversions.map((c) => c.altUnitId));
    const candidate = altUnitChoices.find((u) => !usedIds.has(u.id));
    if (!candidate) return;
    const next = [
      ...data.unitConversions,
      {
        altUnitId: candidate.id,
        factor: "1.000000",
        sortOrder: data.unitConversions.length,
      },
    ];
    dispatch({
      type: "SET_FIELD",
      field: "unitConversions",
      value: next,
    });
  };

  const removeConversionRow = (idx: number) => {
    const next = data.unitConversions
      .filter((_, i) => i !== idx)
      .map((row, i) => ({ ...row, sortOrder: i }));
    dispatch({
      type: "SET_FIELD",
      field: "unitConversions",
      value: next,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* ------------------------------------------------------------------ */}
      {/* Card 1: Item Identity                                              */}
      {/* ------------------------------------------------------------------ */}
      <FormCard id="card-identity">
        <FormCardHeader
          title="Item identity & classification"
          description="Core name, SKU, stock group hierarchy, and category."
        />
        <FormCardBody className="@container/card">
          {/* Title */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="item-name" className="text-foreground">
              Item title <span className="text-destructive">*</span>
            </Label>
            <Input
              id="item-name"
              name="name"
              data-assist-field="item.name"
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

            {/* Hierarchical category picker */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="item-category" className="text-foreground">
                  Category
                </Label>
              </div>
              <HierarchicalCombobox
                id="item-category"
                onCreate={(name) => {
                  setCategoryCreateError(null);
                  void handleCreateCategory(name).catch((error: unknown) => {
                    setCategoryCreateError(
                      error instanceof Error
                        ? error.message
                        : "Failed to save category",
                    );
                  });
                }}
                onValueChange={(id) => {
                  setCategoryCreateError(null);
                  dispatch({
                    type: "SET_FIELD",
                    field: "stockCategoryId",
                    value: id,
                  });
                }}
                options={stockCategoryOptions}
                placeholder="(None / General)"
                searchPlaceholder="Search categories..."
                showPathInTrigger
                value={data.stockCategoryId}
              />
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
        </FormCardBody>
      </FormCard>

      {/* ------------------------------------------------------------------ */}
      {/* Card 2: Units of Measure & Alternate Unit Conversions              */}
      {/* ------------------------------------------------------------------ */}
      <FormCard id="card-units">
        <FormCardHeader
          title="Units & alternate conversions"
          description="Primary UQC unit plus optional alternate unit ratios (1 alt = factor × base)."
        />
        <FormCardBody className="@container/card">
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

          {/* Alternate Unit Conversions InlineTable (M3 Normalized Conversions) */}
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-foreground">Alternate unit conversions</Label>
              <span className="text-xs text-muted-foreground">
                Up to 6 decimal places
              </span>
            </div>
            <InlineTable
              rows={data.unitConversions}
              getRowKey={(row, idx) => `${row.altUnitId || "row"}-${idx}`}
              onAddRow={
                altUnitChoices.length > data.unitConversions.length
                  ? addConversionRow
                  : undefined
              }
              addRowLabel={m.formSystem.addRow}
              onRemoveRow={removeConversionRow}
              removeRowLabel={m.formSystem.removeRow}
              emptyTitle="No alternate units configured"
              emptyDescription="Map secondary packaging units (e.g. 1 Box = 12 Nos) for catalog & Excel round-trip."
              emptyActionLabel="Add alternate unit"
              disabled={!data.unitId || altUnitChoices.length === 0}
              columns={[
                {
                  key: "altUnitId",
                  header: "Alternate unit",
                  renderCell: (row, idx) => {
                    const takenByOthers = new Set(
                      data.unitConversions
                        .filter((_, i) => i !== idx)
                        .map((c) => c.altUnitId),
                    );
                    const rowChoices = altUnitChoices.filter(
                      (u) => u.id === row.altUnitId || !takenByOthers.has(u.id),
                    );
                    return (
                      <Select
                        items={rowChoices.map((u) => ({
                          value: u.id,
                          label: u.symbol ? `${u.name} (${u.symbol})` : u.name,
                        }))}
                        value={row.altUnitId}
                        onValueChange={(val) => {
                          if (val) updateConversionRow(idx, { altUnitId: val });
                        }}
                      >
                        <SelectTrigger
                          aria-label={`Alternate unit row ${idx + 1}`}
                          size="sm"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectPopup>
                          {rowChoices.map((u) => (
                            <SelectItem key={u.id} value={u.id}>
                              {u.symbol ? `${u.name} (${u.symbol})` : u.name}
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                    );
                  },
                },
                {
                  key: "factor",
                  header: `Factor (× ${baseUnit?.symbol || baseUnit?.name || "Base"})`,
                  renderCell: (row, idx) => (
                    <NumericInput
                      aria-label={`Conversion factor row ${idx + 1}`}
                      placeholder="e.g. 12.000000"
                      value={row.factor}
                      onChange={(val) =>
                        updateConversionRow(idx, { factor: val || "" })
                      }
                      suffix={
                        baseUnit ? baseUnit.symbol || baseUnit.name : undefined
                      }
                      className="h-8 text-xs tabular-nums"
                    />
                  ),
                },
                {
                  key: "preview",
                  header: "Equation",
                  renderCell: (row) => {
                    const alt = bundle.units.find((u) => u.id === row.altUnitId);
                    return (
                      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                        <CheckIcon
                          aria-hidden="true"
                          className="size-3.5 text-success"
                        />
                        <span>
                          1 {alt?.symbol || alt?.name || "Alt"} ={" "}
                          <strong className="text-foreground">
                            {row.factor || "—"}
                          </strong>{" "}
                          {baseUnit?.symbol || baseUnit?.name || "Base"}
                        </span>
                      </span>
                    );
                  },
                },
              ]}
            />
          </div>

          {!isService && (
            <FormCardCollapsible
              title="Packed dimensions (optional)"
              description="Length, width, and height for shipping or storage."
              defaultOpen={Boolean(
                packedDimensions.length ||
                  packedDimensions.width ||
                  packedDimensions.height,
              )}
            >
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
            </FormCardCollapsible>
          )}
        </FormCardBody>
      </FormCard>

      {/* ------------------------------------------------------------------ */}
      {/* Card 3: Pricing & Opening Stock                                    */}
      {/* ------------------------------------------------------------------ */}
      <FormCard id="card-pricing">
        <FormCardHeader
          title="Pricing & opening stock"
          description="Selling price, purchase cost, and optional opening stock balance."
        />
        <FormCardBody className="@container/card">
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
        </FormCardBody>
      </FormCard>

      {/* ------------------------------------------------------------------ */}
      {/* Card 4: Indian GST Intelligence                                    */}
      {/* ------------------------------------------------------------------ */}
      <FormCard id="card-gst">
        <FormCardHeader
          title="Indian GST intelligence"
          description="HSN/SAC classification, taxability, CGST/SGST/IGST rate, and statutory flags."
          badge={
            isHsnAi || isGstAi ? (
              <Badge variant="ai-light">
                <SparklesIcon className="size-3" />
                <span>AI Auto-filled</span>
              </Badge>
            ) : undefined
          }
        />
        <FormCardBody className="@container/card">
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
            <div
              className="relative"
              data-assist-field="item.hsnSac"
              data-assist-context={JSON.stringify({ itemName: data.name ?? "" })}
            >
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
                    "border-ai/60 bg-ai-surface/50",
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
                    className="tabular-nums font-medium"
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
                className="w-24 font-sans tabular-nums"
              />
            </div>
          </div>

          <FormCardCollapsible
            title="Additional GST & compliance options"
            description="Tax-inclusive pricing, compensation cess %, reverse charge, and ITC eligibility."
            defaultOpen={Boolean(
              data.taxInclusive ||
                data.reverseCharge ||
                (data.cessRate && Number(data.cessRate) > 0) ||
                data.itcEligibility !== "eligible",
            )}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
                <div className="flex flex-col gap-0.5">
                  <Label htmlFor="overview-tax-inclusive" className="text-sm">
                    Tax-inclusive selling price
                  </Label>
                  <span className="text-xs text-muted-foreground">
                    Rate already includes GST
                  </span>
                </div>
                <Switch
                  id="overview-tax-inclusive"
                  checked={data.taxInclusive}
                  onCheckedChange={(checked) =>
                    dispatch({
                      type: "SET_FIELD",
                      field: "taxInclusive",
                      value: checked,
                    })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
                <div className="flex flex-col gap-0.5">
                  <Label htmlFor="overview-rcm" className="text-sm">
                    Reverse charge (RCM)
                  </Label>
                  <span className="text-xs text-muted-foreground">
                    Tax paid by recipient under RCM
                  </span>
                </div>
                <Switch
                  id="overview-rcm"
                  checked={data.reverseCharge}
                  onCheckedChange={(checked) =>
                    dispatch({
                      type: "SET_FIELD",
                      field: "reverseCharge",
                      value: checked,
                    })
                  }
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="overview-cess-rate">GST Cess (%)</Label>
                <NumericInput
                  id="overview-cess-rate"
                  placeholder="0.00"
                  value={data.cessRate || "0.00"}
                  onChange={(val) =>
                    dispatch({
                      type: "SET_FIELD",
                      field: "cessRate",
                      value: val || "0.00",
                    })
                  }
                  suffix="%"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="overview-itc">ITC eligibility</Label>
                <Select
                  value={data.itcEligibility}
                  items={[
                    { value: "eligible", label: "Eligible for ITC" },
                    { value: "ineligible", label: "Ineligible (Sec 17(5))" },
                    { value: "blocked", label: "Blocked credit" },
                  ]}
                  onValueChange={(next) => {
                    if (next) {
                      dispatch({
                        type: "SET_FIELD",
                        field: "itcEligibility",
                        value: next as "eligible" | "ineligible" | "blocked",
                      });
                    }
                  }}
                >
                  <SelectTrigger id="overview-itc">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    <SelectItem value="eligible">Eligible for ITC</SelectItem>
                    <SelectItem value="ineligible">
                      Ineligible (Sec 17(5))
                    </SelectItem>
                    <SelectItem value="blocked">Blocked credit</SelectItem>
                  </SelectPopup>
                </Select>
              </div>
            </div>
          </FormCardCollapsible>

          {/* AI Banner or Review Needed Banner */}
          {isHsnAi || isGstAi ? (
            <Alert variant="info">
              <AlertDescription className="text-xs text-foreground">
                <span className="font-semibold text-foreground">
                  AI Tariff Suggestion:
                </span>{" "}
                HSN <strong>{data.hsnSac}</strong> and{" "}
                <strong>{data.gstRate}% GST</strong> were automatically matched
                from your item description. Click any rate or edit the code to
                override.
              </AlertDescription>
            </Alert>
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
        </FormCardBody>
      </FormCard>
    </div>
  );
}
