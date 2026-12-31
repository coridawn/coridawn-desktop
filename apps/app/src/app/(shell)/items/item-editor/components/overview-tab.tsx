"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { cn } from "@coridawn/ui/lib/utils";
import { FormField } from "@coridawn/ui/components/ui/field";
import { ProgressiveChip } from "@coridawn/ui/components/ui/progressive-well";
import { useOptionalShell } from "@/components/shell/shell-context";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { HsnSacCombobox } from "@/components/patterns/hsn-sac-combobox";
import { validateItemCandidate } from "@coridawn/validation";
import { FormIssue } from "@/components/patterns/form-issue";
import { RecommendedFieldsNudge } from "@/components/patterns/recommended-fields-nudge";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Button } from "@coridawn/ui/components/ui/button";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import {
  DimensionInput,
  type DimensionValue,
} from "@coridawn/ui/components/ui/dimension-input";
import {
  SparklesIcon,
  UndoIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { DuplicateHint } from "@/components/duplicates/duplicate-hint";
import { useItemEditor, missingMasterKey } from "../context/item-context";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { CurrencyInput } from "@coridawn/ui/components/patterns/currency-input";
import { NumericInput } from "@coridawn/ui/components/patterns/numeric-input";
import { MasterPickerCombobox } from "./master-picker-combobox";
import { ItemControllingCard } from "./item-controlling-card";
import { OpeningStockDistributionCard } from "./opening-stock-distribution-card";
import { PackSizesSection } from "./pack-sizes-section";
import { saveUnitAction } from "../../actions";

const STANDARD_GST_RATE_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
  description: string;
}> = [
  {
    value: "0",
    label: "0% GST",
    description: "Exempt or nil-rated supply",
  },
  {
    value: "5",
    label: "5% GST",
    description: "Essential goods & household staples",
  },
  {
    value: "12",
    label: "12% GST",
    description: "Processed food & standard apparel",
  },
  {
    value: "18",
    label: "18% GST",
    description: "Standard rate for most goods & services",
  },
  {
    value: "28",
    label: "28% GST",
    description: "Luxury goods, automobiles & appliances",
  },
];

const CUSTOM_GST_RATE_VALUE = "__custom__";

function isPositiveDecimal(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    return new Decimal(value).gt(0);
  } catch {
    return false;
  }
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
    openingLocked,
  } = useItemEditor();
  const { data, errors, provenance } = state;

  const [createdUnits, setCreatedUnits] = React.useState<typeof bundle.units>(
    [],
  );
  const allUnits = React.useMemo(() => {
    const seen = new Set(bundle.units.map((u) => u.id));
    return [...bundle.units, ...createdUnits.filter((u) => !seen.has(u.id))];
  }, [bundle.units, createdUnits]);

  const packedDimensions: DimensionValue = data.packedDimensions ?? {
    length: "",
    width: "",
    height: "",
    unit: "cm",
  };

  const isService = data.itemType === "service";
  const shell = useOptionalShell();
  const isCaPro = shell?.workspaceMode === "ca_pro";

  const isPresetGstRate = STANDARD_GST_RATE_OPTIONS.some(
    (opt) => opt.value === (data.gstRate ?? ""),
  );
  const [isCustomGstOpen, setIsCustomGstOpen] = React.useState(
    () =>
      Boolean(data.gstRate?.trim()) &&
      !STANDARD_GST_RATE_OPTIONS.some((opt) => opt.value === data.gstRate),
  );
  const customGstActive =
    isCustomGstOpen || (Boolean(data.gstRate?.trim()) && !isPresetGstRate);
  const selectGstValue = customGstActive
    ? CUSTOM_GST_RATE_VALUE
    : data.gstRate || "";

  // Pricing & GST progressive state
  const [showPurchasePrice, setShowPurchasePrice] = React.useState(() =>
    isPositiveDecimal(data.buyingPrice),
  );
  const [showMrp, setShowMrp] = React.useState(() =>
    isPositiveDecimal(data.mrp),
  );
  const [showHsn, setShowHsn] = React.useState(
    () =>
      Boolean(data.hsnSac?.trim()) ||
      Boolean(errors.hsnSac) ||
      provenance.hsnSac?.source === "ai_suggested" ||
      state.suggestions.length > 0,
  );
  const [showCessTaxability, setShowCessTaxability] = React.useState(() =>
    Boolean(
      isPositiveDecimal(data.cessRate) ||
      data.reverseCharge ||
      data.taxability !== "taxable",
    ),
  );

  // Units & Inventory progressive state
  const [showPackSizes, setShowPackSizes] = React.useState(
    () => (data.unitConversions?.length ?? 0) > 0,
  );
  const [showSku, setShowSku] = React.useState(() => Boolean(data.sku?.trim()));
  const [showAlias, setShowAlias] = React.useState(() =>
    Boolean(data.alias?.trim()),
  );
  const [showBarcode, setShowBarcode] = React.useState(() =>
    Boolean(data.barcode?.trim()),
  );
  const [showOpeningStock, setShowOpeningStock] = React.useState(
    () =>
      isPositiveDecimal(data.openingQuantity) ||
      (data.openingBalances?.length ?? 0) > 0,
  );
  const [showReorder, setShowReorder] = React.useState(() =>
    Boolean(
      isPositiveDecimal(data.reorderLevel) ||
      isPositiveDecimal(data.reorderMinOrderQty),
    ),
  );
  const [showDimensions, setShowDimensions] = React.useState(() =>
    Boolean(
      packedDimensions.length ||
      packedDimensions.width ||
      packedDimensions.height,
    ),
  );
  const [showBatchExpiry, setShowBatchExpiry] = React.useState(() =>
    Boolean(data.isBatchWise || data.trackExpiry || data.shelfLifeDays),
  );

  // Accounting & Controlling progressive state
  const [showControlling, setShowControlling] = React.useState(() =>
    Boolean(
      data.incomeAccountId ||
      data.expenseAccountId ||
      data.cogsAccountId ||
      data.defaultProfitCentreId ||
      data.defaultCostCentreId,
    ),
  );

  // Auto-expand progressive fields when populated (edit load, AI/barcode autofill, or validation error)
  React.useEffect(() => {
    if (isPositiveDecimal(data.buyingPrice)) setShowPurchasePrice(true);
  }, [data.buyingPrice]);
  React.useEffect(() => {
    if (isPositiveDecimal(data.mrp)) setShowMrp(true);
  }, [data.mrp]);
  React.useEffect(() => {
    if (
      data.hsnSac?.trim() ||
      errors.hsnSac ||
      provenance.hsnSac?.source === "ai_suggested" ||
      state.suggestions.length > 0
    ) {
      setShowHsn(true);
    }
  }, [
    data.hsnSac,
    errors.hsnSac,
    provenance.hsnSac?.source,
    state.suggestions.length,
  ]);
  React.useEffect(() => {
    if (
      isPositiveDecimal(data.cessRate) ||
      data.reverseCharge ||
      data.taxability !== "taxable"
    ) {
      setShowCessTaxability(true);
    }
  }, [data.cessRate, data.reverseCharge, data.taxability]);
  React.useEffect(() => {
    if ((data.unitConversions?.length ?? 0) > 0) setShowPackSizes(true);
  }, [data.unitConversions?.length]);
  React.useEffect(() => {
    if (data.sku?.trim()) setShowSku(true);
  }, [data.sku]);
  React.useEffect(() => {
    if (data.alias?.trim()) setShowAlias(true);
  }, [data.alias]);
  React.useEffect(() => {
    if (data.barcode?.trim()) setShowBarcode(true);
  }, [data.barcode]);
  React.useEffect(() => {
    if (
      isPositiveDecimal(data.openingQuantity) ||
      (data.openingBalances?.length ?? 0) > 0
    ) {
      setShowOpeningStock(true);
    }
  }, [data.openingQuantity, data.openingBalances?.length]);
  React.useEffect(() => {
    if (
      isPositiveDecimal(data.reorderLevel) ||
      isPositiveDecimal(data.reorderMinOrderQty)
    ) {
      setShowReorder(true);
    }
  }, [data.reorderLevel, data.reorderMinOrderQty]);
  React.useEffect(() => {
    if (
      packedDimensions.length ||
      packedDimensions.width ||
      packedDimensions.height
    ) {
      setShowDimensions(true);
    }
  }, [
    packedDimensions.length,
    packedDimensions.width,
    packedDimensions.height,
  ]);
  React.useEffect(() => {
    if (data.isBatchWise || data.trackExpiry || data.shelfLifeDays) {
      setShowBatchExpiry(true);
    }
  }, [data.isBatchWise, data.trackExpiry, data.shelfLifeDays]);
  React.useEffect(() => {
    if (
      data.incomeAccountId ||
      data.expenseAccountId ||
      data.cogsAccountId ||
      data.defaultProfitCentreId ||
      data.defaultCostCentreId
    ) {
      setShowControlling(true);
    }
  }, [
    data.incomeAccountId,
    data.expenseAccountId,
    data.cogsAccountId,
    data.defaultProfitCentreId,
    data.defaultCostCentreId,
  ]);

  const purchaseVisible = isCaPro || showPurchasePrice;
  const mrpVisible = isCaPro || showMrp;
  const hsnVisible = isCaPro || showHsn;
  const cessVisible = isCaPro || showCessTaxability;

  const packSizesVisible = isCaPro || showPackSizes;
  const skuVisible = isCaPro || showSku;
  const aliasVisible = isCaPro || showAlias;
  const barcodeVisible = isCaPro || showBarcode;
  const openingStockVisible = !isService && (isCaPro || showOpeningStock);
  const reorderVisible = !isService && (isCaPro || showReorder);
  const dimensionsVisible = !isService && (isCaPro || showDimensions);
  const batchExpiryVisible = !isService && (isCaPro || showBatchExpiry);

  const controllingVisible = isCaPro || showControlling;

  // Check if HSN or GST was auto-filled by AI
  const isHsnAi = provenance.hsnSac?.source === "ai_suggested";
  const isGstAi = provenance.gstRate?.source === "ai_suggested";

  // Queued unit auto-create (when tenant lacks matched UQC unit)
  const queuedUnitMaster = missingMasters.find((m) => m.kind === "unit");
  const queuedUnitKey = queuedUnitMaster
    ? missingMasterKey(queuedUnitMaster)
    : null;
  const unitAutoCreateActive = Boolean(
    !data.unitId &&
    queuedUnitMaster &&
    queuedUnitKey &&
    !skippedMissingKeys.has(queuedUnitKey),
  );

  // Selected base unit
  const baseUnit = allUnits.find((u) => u.id === data.unitId);

  const handleCreateUnit = async (
    name: string,
    extra?: Record<string, string | number>,
  ) => {
    const res = await saveUnitAction({
      name,
      symbol: extra?.symbol ? String(extra.symbol) : name,
      isSimple: true,
      decimalPlaces: extra?.decimalPlaces
        ? new Decimal(extra.decimalPlaces)
            .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
            .toNumber()
        : 0,
    });
    if (res.ok && res.data) {
      const createdUnit = res.data;
      setCreatedUnits((prev) =>
        prev.some((u) => u.id === createdUnit.id)
          ? prev
          : [...prev, createdUnit],
      );
      dispatch({ type: "SET_FIELD", field: "unitId", value: createdUnit.id });
      return createdUnit.id;
    }
    throw new Error(
      res.ok
        ? "Failed to save unit"
        : ("error" in res && typeof res.error === "string"
            ? res.error
            : undefined) || "Failed to save unit",
    );
  };

  const gstBreakdownLabel = React.useMemo(() => {
    if (!data.gstRate) return null;
    try {
      const rate = new Decimal(data.gstRate);
      const half = rate.div(2).toDecimalPlaces(2).toString();
      return `CGST ${half}% + SGST ${half}% · IGST ${rate.toString()}%`;
    } catch {
      return null;
    }
  }, [data.gstRate]);

  return (
    <div className="flex flex-col gap-5">
      {/* ------------------------------------------------------------------ */}
      {/* 1. Calm Title + Description Card (Shopify Add product focus)       */}
      {/* ------------------------------------------------------------------ */}
      <section
        id="card-identity"
        className="@container/card flex flex-col gap-4 rounded-2xl bg-card p-card-pad shadow-100"
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="item-name" className="text-foreground">
            Title <span className="text-destructive">*</span>
          </Label>
          <Input
            id="item-name"
            name="name"
            size="lg"
            data-assist-field="item.name"
            placeholder="e.g. Macbook Pro 13'' Laptop"
            value={data.name}
            onChange={(e) =>
              dispatch({
                type: "SET_FIELD",
                field: "name",
                value: e.target.value,
              })
            }
            aria-invalid={!!errors.name}
            className="text-heading-sm font-medium"
            autoFocus
          />
          {errors.name && (
            <span className="text-xs font-medium text-destructive">
              {errors.name}
            </span>
          )}
          <DuplicateHint state={duplicateCheck} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="item-description" className="text-foreground">
            Description
          </Label>
          <Textarea
            id="item-description"
            name="description"
            placeholder="Specification, packaging notes, or invoice print description"
            value={data.description || ""}
            onChange={(e) =>
              dispatch({
                type: "SET_FIELD",
                field: "description",
                value: e.target.value || null,
              })
            }
            className="min-h-20"
          />
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* 2. Shopify-Style Unified Commerce Stack                            */}
      {/*    (Price & GST -> Units & Inventory -> Packaging & Shipping)       */}
      {/* ------------------------------------------------------------------ */}
      <div className="flex flex-col divide-y divide-border-subdued rounded-2xl bg-card shadow-100">
        {/* Pane A: Price & GST */}
        <section
          id="card-pricing"
          className="@container/card flex flex-col gap-4 p-card-pad"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-heading text-heading-sm font-semibold text-foreground">
              Pricing &amp; GST
            </h2>
            {isHsnAi || isGstAi ? (
              <Badge variant="ai-light">
                <SparklesIcon className="size-3.5" aria-hidden="true" />
                <span>AI Matched</span>
              </Badge>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-3 @[22rem]/card:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="item-selling-price" className="text-foreground">
                Selling price (₹
                {baseUnit ? ` / ${baseUnit.symbol || baseUnit.name}` : ""})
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

            {purchaseVisible && (
              <div className="flex flex-col gap-1.5 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor="item-buying-price"
                    className="text-foreground"
                  >
                    Buying price (₹
                    {baseUnit ? ` / ${baseUnit.symbol || baseUnit.name}` : ""})
                  </Label>
                  {!isCaPro && !isPositiveDecimal(data.buyingPrice) && (
                    <Button
                      type="button"
                      variant="tertiary"
                      size="icon"
                      aria-label="Hide buying price"
                      onClick={() => setShowPurchasePrice(false)}
                      className="size-5 rounded-full text-muted-foreground hover:text-foreground"
                    >
                      <XIcon className="size-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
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
            )}

            {mrpVisible && (
              <div className="flex flex-col gap-1.5 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="item-mrp" className="text-foreground">
                    MRP (₹)
                  </Label>
                  {!isCaPro && !isPositiveDecimal(data.mrp) && (
                    <Button
                      type="button"
                      variant="tertiary"
                      size="icon"
                      aria-label="Hide MRP"
                      onClick={() => setShowMrp(false)}
                      className="size-5 rounded-full text-muted-foreground hover:text-foreground"
                    >
                      <XIcon className="size-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
                <CurrencyInput
                  id="item-mrp"
                  name="mrp"
                  placeholder="0.00"
                  value={data.mrp || ""}
                  onChange={(val) =>
                    dispatch({
                      type: "SET_FIELD",
                      field: "mrp",
                      value: val || null,
                    })
                  }
                />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label
                htmlFor="item-gst-rate"
                className="flex items-center gap-1.5 text-foreground"
              >
                <span>GST rate</span>
                {isGstAi && (
                  <Badge variant="ai-light">
                    <SparklesIcon className="size-3.5" aria-hidden="true" />
                    <span>AI</span>
                  </Badge>
                )}
              </Label>
              {gstBreakdownLabel ? (
                <Badge variant="info-light">{gstBreakdownLabel}</Badge>
              ) : (
                <span className="text-xs text-muted-foreground">
                  CGST + SGST or IGST
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={selectGstValue || null}
                items={[
                  ...STANDARD_GST_RATE_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: opt.label,
                  })),
                  { value: CUSTOM_GST_RATE_VALUE, label: "Custom rate" },
                ]}
                onValueChange={(next) => {
                  if (!next) return;
                  if (next === CUSTOM_GST_RATE_VALUE) {
                    setIsCustomGstOpen(true);
                    if (isPresetGstRate) {
                      dispatch({
                        type: "SET_FIELD",
                        field: "gstRate",
                        value: null,
                      });
                    }
                    return;
                  }
                  setIsCustomGstOpen(false);
                  dispatch({
                    type: "SET_FIELD",
                    field: "gstRate",
                    value: String(next),
                  });
                }}
              >
                <SelectTrigger
                  id="item-gst-rate"
                  aria-label={
                    customGstActive
                      ? "Custom rate, GST rate"
                      : data.gstRate
                        ? `${data.gstRate}% GST, GST rate`
                        : "Select GST rate"
                  }
                  ai={isGstAi}
                  className={customGstActive ? "w-44" : "w-full sm:w-64"}
                >
                  <SelectValue placeholder="Select GST rate" />
                </SelectTrigger>
                <SelectPopup className="w-72">
                  {STANDARD_GST_RATE_OPTIONS.map((opt) => (
                    <SelectItem
                      key={opt.value}
                      value={opt.value}
                      description={opt.description}
                    >
                      {opt.label}
                    </SelectItem>
                  ))}
                  <SelectItem
                    value={CUSTOM_GST_RATE_VALUE}
                    description="Enter a custom % (e.g. 0.25%, 1.5%, 3%)"
                  >
                    Custom rate
                  </SelectItem>
                </SelectPopup>
              </Select>

              {customGstActive && (
                <NumericInput
                  id="item-gst-custom"
                  aria-label="Custom GST percentage"
                  autoFocus
                  suffix="%"
                  maxDecimals={2}
                  placeholder="e.g. 3"
                  ai={isGstAi}
                  value={data.gstRate ?? ""}
                  onChange={(val) => {
                    dispatch({
                      type: "SET_FIELD",
                      field: "gstRate",
                      value: val || null,
                    });
                  }}
                  className="w-32 tabular-nums"
                />
              )}
            </div>
          </div>

          {/* Clean borderless inline switch */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex flex-col gap-0.5">
              <Label htmlFor="overview-tax-inclusive" className="text-sm">
                Tax-inclusive selling price
              </Label>
              <span className="text-xs text-muted-foreground">
                Selling price already includes GST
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

          {hsnVisible && (
            <div className="flex flex-col gap-1.5 border-t border-border-subdued pt-4 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <Label
                  htmlFor="item-hsn"
                  className="flex items-center gap-1.5 text-foreground"
                >
                  <span>HSN / SAC code</span>
                  {isHsnAi && (
                    <span className="flex items-center gap-0.5 text-xs font-semibold text-ai">
                      <SparklesIcon className="size-3.5" /> AI
                    </span>
                  )}
                </Label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    6 or 8 digits standard
                  </span>
                  {!isCaPro && !data.hsnSac?.trim() && (
                    <Button
                      type="button"
                      variant="tertiary"
                      size="icon"
                      aria-label="Hide HSN / SAC"
                      onClick={() => setShowHsn(false)}
                      className="size-5 rounded-full text-muted-foreground hover:text-foreground"
                    >
                      <XIcon className="size-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
              <div
                className="relative"
                data-assist-field="item.hsnSac"
                data-assist-context={JSON.stringify({
                  itemName: data.name ?? "",
                })}
              >
                <HsnSacCombobox
                  id="item-hsn"
                  name="hsnSac"
                  ai={
                    isHsnAi ||
                    provenance.hsnSac?.source === "verified_reference"
                  }
                  suggestedCodes={state.suggestions
                    .slice(0, 3)
                    .map((s) => s.code)}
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
                      bundle.categories.find(
                        (c) => c.id === data.stockCategoryId,
                      )?.name ?? undefined,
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
                        value: entry.gstRate,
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
                    className="absolute top-1/2 right-8 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <UndoIcon className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>
          )}

          {cessVisible && (
            <div className="grid grid-cols-1 gap-4 border-t border-border-subdued pt-4 sm:grid-cols-2 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
              <div className="flex flex-col gap-1.5">
                <Label
                  htmlFor="overview-taxability"
                  className="text-foreground"
                >
                  Taxability
                </Label>
                <Select
                  value={data.taxability}
                  items={[
                    { value: "taxable", label: "Taxable (Standard GST)" },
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
                      Taxable (Standard GST)
                    </SelectItem>
                    <SelectItem value="exempt">Exempt (Sec 11)</SelectItem>
                    <SelectItem value="nil_rated">Nil Rated (0%)</SelectItem>
                    <SelectItem value="non_gst">Non-GST Supply</SelectItem>
                  </SelectPopup>
                </Select>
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

              <div className="flex items-center justify-between gap-3 sm:col-span-2">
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
            </div>
          )}

          {!isCaPro &&
            (!purchaseVisible ||
              !mrpVisible ||
              !hsnVisible ||
              !cessVisible) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {!purchaseVisible && (
                  <ProgressiveChip
                    label="Buying price"
                    onClick={() => setShowPurchasePrice(true)}
                  />
                )}
                {!mrpVisible && (
                  <ProgressiveChip
                    label="MRP"
                    onClick={() => setShowMrp(true)}
                  />
                )}
                {!hsnVisible && (
                  <ProgressiveChip
                    label="HSN / SAC"
                    onClick={() => setShowHsn(true)}
                  />
                )}
                {!cessVisible && (
                  <ProgressiveChip
                    label="Cess & taxability"
                    onClick={() => setShowCessTaxability(true)}
                  />
                )}
              </div>
            )}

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
          <RecommendedFieldsNudge
            entityType="item"
            values={{
              name: data.name,
              description: data.description,
              itemType: data.itemType,
              hsnSac: data.hsnSac,
              gstRate: data.gstRate,
              reorderLevel: data.reorderLevel,
              sellingPrice: data.sellingPrice,
            }}
            onApplyPatch={(patch) => {
              for (const [k, v] of Object.entries(patch)) {
                dispatch({
                  type: "SET_FIELD",
                  field: k as keyof typeof data,
                  value: v,
                });
              }
            }}
          />
        </section>

        {/* Pane B: Units & Inventory */}
        <section
          id="card-units"
          className="@container/card flex flex-col gap-4 p-card-pad"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <h2 className="font-heading text-heading-sm font-semibold text-foreground">
                Units &amp; Inventory
              </h2>
              {!isService ? (
                <span className="text-xs text-muted-foreground">
                  {data.itemType === "stock"
                    ? "Track godown stock counts & valuation"
                    : "Non-stock item (quantities not tracked)"}
                </span>
              ) : null}
            </div>
            {!isService && (
              <div className="flex items-center gap-2">
                <Label
                  htmlFor="overview-track-inventory"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Track inventory
                </Label>
                <Switch
                  id="overview-track-inventory"
                  checked={data.itemType === "stock"}
                  onCheckedChange={(checked) =>
                    dispatch({
                      type: "SET_ITEM_TYPE",
                      itemType: checked ? "stock" : "non-stock",
                    })
                  }
                />
              </div>
            )}
          </div>

          <FormField
            id="item-unit"
            label="Base unit"
            required
            hint={
              openingLocked
                ? "Base unit is locked because stock movements already exist for this item."
                : !data.unitId && queuedUnitMaster && queuedUnitKey
                  ? undefined
                  : "Smallest single unit you count stock in (e.g., Pcs, Kg, Ltr)."
            }
            info="All stock counts, opening balances, and valuation use this unit."
            error={unitAutoCreateActive ? undefined : errors.unitId}
          >
            <MasterPickerCombobox
              id="item-unit"
              label="Unit"
              value={data.unitId}
              disabled={openingLocked}
              ai={
                provenance.unitId?.source === "ai_suggested" ||
                provenance.unitId?.source === "verified_reference"
              }
              pendingAutoCreate={
                queuedUnitMaster && queuedUnitKey
                  ? {
                      name: `${queuedUnitMaster.name} (${queuedUnitMaster.symbol})`,
                      active: unitAutoCreateActive,
                      onDeactivate: () => toggleMissingMaster(queuedUnitKey),
                    }
                  : undefined
              }
              options={allUnits.map((u) => ({
                id: u.id,
                name: u.name,
                symbol: u.symbol,
              }))}
              placeholder="Select base unit"
              searchPlaceholder="Search units…"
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
                  label: "Unit symbol",
                  type: "text",
                  placeholder: "e.g. Nos, kg, ltr",
                },
                {
                  key: "decimalPlaces",
                  label: "Decimal places",
                  type: "number",
                  defaultValue: 0,
                  placeholder: "0 to 4",
                },
              ]}
              required
              error={unitAutoCreateActive ? undefined : errors.unitId}
            />
          </FormField>

          {!data.unitId && queuedUnitMaster && queuedUnitKey && (
            <div className="flex items-start gap-1.5 -mt-2 text-caption leading-snug text-muted-foreground">
              {unitAutoCreateActive ? (
                <>
                  <SparklesIcon
                    className="mt-0.5 size-3.5 shrink-0 text-ai"
                    aria-hidden="true"
                  />
                  <span>
                    New unit:{" "}
                    <strong className="font-medium text-foreground">
                      {queuedUnitMaster.name} ({queuedUnitMaster.symbol})
                    </strong>{" "}
                    will be created automatically on save.{" "}
                    <Button
                      type="button"
                      variant="tertiary"
                      size="sm"
                      onClick={() => toggleMissingMaster(queuedUnitKey)}
                      className="h-auto px-1 py-0 text-caption font-medium text-primary hover:bg-transparent hover:underline"
                    >
                      Skip
                    </Button>
                  </span>
                </>
              ) : (
                <span>
                  Suggested unit skipped.{" "}
                  <Button
                    type="button"
                    variant="tertiary"
                    size="sm"
                    onClick={() => toggleMissingMaster(queuedUnitKey)}
                    className="h-auto px-1 py-0 text-caption font-medium text-primary hover:bg-transparent hover:underline"
                  >
                    Use “{queuedUnitMaster.name} ({queuedUnitMaster.symbol})”
                  </Button>
                </span>
              )}
            </div>
          )}

          {packSizesVisible && (
            <div className="border-t border-border-subdued pt-4 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
              <PackSizesSection allUnits={allUnits} baseUnit={baseUnit} />
            </div>
          )}

          {(skuVisible || aliasVisible || barcodeVisible) && (
            <div className="grid grid-cols-1 gap-3 border-t border-border-subdued pt-4 @[22rem]/card:grid-cols-3 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
              {skuVisible && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="item-sku" className="text-foreground">
                      SKU
                    </Label>
                    {!isCaPro && !data.sku?.trim() && (
                      <Button
                        type="button"
                        variant="tertiary"
                        size="icon"
                        aria-label="Hide SKU"
                        onClick={() => setShowSku(false)}
                        className="size-5 rounded-full text-muted-foreground hover:text-foreground"
                      >
                        <XIcon className="size-3.5" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                  <Input
                    id="item-sku"
                    name="sku"
                    placeholder="e.g. BRG-6204"
                    value={data.sku || ""}
                    onChange={(e) =>
                      dispatch({
                        type: "SET_FIELD",
                        field: "sku",
                        value: e.target.value || null,
                      })
                    }
                  />
                </div>
              )}

              {aliasVisible && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="item-alias" className="text-foreground">
                      Short alias
                    </Label>
                    {!isCaPro && !data.alias?.trim() && (
                      <Button
                        type="button"
                        variant="tertiary"
                        size="icon"
                        aria-label="Hide short alias"
                        onClick={() => setShowAlias(false)}
                        className="size-5 rounded-full text-muted-foreground hover:text-foreground"
                      >
                        <XIcon className="size-3.5" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                  <Input
                    id="item-alias"
                    name="alias"
                    placeholder="e.g. 6204-2RS"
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
              )}

              {barcodeVisible && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="item-barcode" className="text-foreground">
                      Barcode
                    </Label>
                    {!isCaPro && !data.barcode?.trim() && (
                      <Button
                        type="button"
                        variant="tertiary"
                        size="icon"
                        aria-label="Hide barcode"
                        onClick={() => setShowBarcode(false)}
                        className="size-5 rounded-full text-muted-foreground hover:text-foreground"
                      >
                        <XIcon className="size-3.5" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                  <Input
                    id="item-barcode"
                    name="barcode"
                    placeholder="e.g. 8901234567890"
                    value={data.barcode || ""}
                    onChange={(e) =>
                      dispatch({
                        type: "SET_FIELD",
                        field: "barcode",
                        value: e.target.value || null,
                      })
                    }
                  />
                </div>
              )}
            </div>
          )}

          {reorderVisible && (
            <div className="grid grid-cols-1 gap-3 border-t border-border-subdued pt-4 @[20rem]/card:grid-cols-2 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="overview-reorder-level">Reorder level</Label>
                <NumericInput
                  id="overview-reorder-level"
                  placeholder="0"
                  value={data.reorderLevel || ""}
                  suffix={
                    baseUnit ? baseUnit.symbol || baseUnit.name : undefined
                  }
                  onChange={(val) =>
                    dispatch({
                      type: "SET_FIELD",
                      field: "reorderLevel",
                      value: val || null,
                    })
                  }
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="overview-min-order-qty">Min order qty</Label>
                <NumericInput
                  id="overview-min-order-qty"
                  placeholder="0"
                  value={data.reorderMinOrderQty ?? data.minimumOrderQty ?? ""}
                  suffix={
                    baseUnit ? baseUnit.symbol || baseUnit.name : undefined
                  }
                  onChange={(val) => {
                    dispatch({
                      type: "SET_FIELD",
                      field: "reorderMinOrderQty",
                      value: val || null,
                    });
                    dispatch({
                      type: "SET_FIELD",
                      field: "minimumOrderQty",
                      value: val || null,
                    });
                  }}
                />
              </div>
            </div>
          )}

          {batchExpiryVisible && (
            <div className="flex flex-col gap-3 border-t border-border-subdued pt-4 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <Label htmlFor="overview-batch-wise" className="text-sm">
                      Batch tracking
                    </Label>
                    <span className="text-xs text-muted-foreground">
                      Track stock by batch / lot number
                    </span>
                  </div>
                  <Switch
                    id="overview-batch-wise"
                    checked={Boolean(data.isBatchWise)}
                    onCheckedChange={(checked) =>
                      dispatch({
                        type: "SET_FIELD",
                        field: "isBatchWise",
                        value: checked,
                      })
                    }
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <Label htmlFor="overview-track-expiry" className="text-sm">
                      Track expiry dates
                    </Label>
                    <span className="text-xs text-muted-foreground">
                      Alert before batches expire
                    </span>
                  </div>
                  <Switch
                    id="overview-track-expiry"
                    checked={Boolean(data.trackExpiry)}
                    onCheckedChange={(checked) =>
                      dispatch({
                        type: "SET_FIELD",
                        field: "trackExpiry",
                        value: checked,
                      })
                    }
                  />
                </div>
              </div>
              {data.trackExpiry && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="overview-shelf-life">
                      Shelf life (days)
                    </Label>
                    <NumericInput
                      id="overview-shelf-life"
                      placeholder="e.g. 365"
                      value={
                        data.shelfLifeDays ? String(data.shelfLifeDays) : ""
                      }
                      onChange={(val) =>
                        dispatch({
                          type: "SET_FIELD",
                          field: "shelfLifeDays",
                          value: val
                            ? new Decimal(val)
                                .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
                                .toNumber()
                            : null,
                        })
                      }
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="overview-expiry-alert">
                      Expiry alert lead time (days)
                    </Label>
                    <NumericInput
                      id="overview-expiry-alert"
                      placeholder="30"
                      value={
                        data.expiryAlertDays
                          ? String(data.expiryAlertDays)
                          : "30"
                      }
                      onChange={(val) =>
                        dispatch({
                          type: "SET_FIELD",
                          field: "expiryAlertDays",
                          value: val
                            ? new Decimal(val)
                                .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
                                .toNumber()
                            : 30,
                        })
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {openingStockVisible && <OpeningStockDistributionCard embedded />}

          {!isCaPro &&
            (!packSizesVisible ||
              !skuVisible ||
              !aliasVisible ||
              !barcodeVisible ||
              (!isService &&
                (!openingStockVisible ||
                  !reorderVisible ||
                  !batchExpiryVisible))) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {!packSizesVisible && (
                  <ProgressiveChip
                    label="Pack / alternate units"
                    onClick={() => setShowPackSizes(true)}
                  />
                )}
                {!skuVisible && (
                  <ProgressiveChip
                    label="SKU"
                    onClick={() => setShowSku(true)}
                  />
                )}
                {!aliasVisible && (
                  <ProgressiveChip
                    label="Short alias"
                    onClick={() => setShowAlias(true)}
                  />
                )}
                {!barcodeVisible && (
                  <ProgressiveChip
                    label="Barcode"
                    onClick={() => setShowBarcode(true)}
                  />
                )}
                {!isService && !openingStockVisible && (
                  <ProgressiveChip
                    label="Opening stock"
                    onClick={() => setShowOpeningStock(true)}
                  />
                )}
                {!isService && !reorderVisible && (
                  <ProgressiveChip
                    label="Reorder level"
                    onClick={() => setShowReorder(true)}
                  />
                )}
                {!isService && !batchExpiryVisible && (
                  <ProgressiveChip
                    label="Batch & expiry"
                    onClick={() => setShowBatchExpiry(true)}
                  />
                )}
              </div>
            )}
        </section>

        {/* Pane C: Packaging & Dimensions (Shopify Shipping pane ergonomics) */}
        {!isService && (
          <section
            id="card-shipping"
            className="@container/card flex flex-col gap-3 p-card-pad"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <h2 className="font-heading text-heading-sm font-semibold text-foreground">
                  Packaging &amp; dimensions
                </h2>
                <span className="text-xs text-muted-foreground">
                  Carton dimensions for e-Way bills &amp; freight
                </span>
              </div>
              <Switch
                id="overview-shipping-toggle"
                aria-label="Enable packaging dimensions"
                checked={dimensionsVisible}
                onCheckedChange={(checked) => setShowDimensions(checked)}
              />
            </div>

            {dimensionsVisible && (
              <div className="flex flex-col gap-2 pt-1 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
                <Label htmlFor="packed-dimensions" className="text-foreground">
                  Packed dimensions
                </Label>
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
          </section>
        )}
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 3. Accounting & Controlling (Collapsed to 1 chip in Business View) */}
      {/* ------------------------------------------------------------------ */}
      {controllingVisible ? (
        <ItemControllingCard variant="overview" />
      ) : (
        <div className="flex items-center">
          <ProgressiveChip
            label="Accounting, profit & cost centres"
            onClick={() => setShowControlling(true)}
          />
        </div>
      )}
    </div>
  );
}
