"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { cn } from "@coridawn/ui/lib/utils";
import { getMessages, isLocale } from "@coridawn/i18n";
import { FormField } from "@coridawn/ui/components/ui/field";
import {
  FormWell,
  ProgressiveChip,
} from "@coridawn/ui/components/ui/progressive-well";
import { useOptionalShell } from "@/components/shell/shell-context";
import { InlineTable } from "@coridawn/ui/components/ui/inline-table";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  ITEM_UNIT_ROLE_LABELS,
  ITEM_UNIT_ROLES,
  type ItemUnitRole,
  validateDefaultTransactionUnits,
} from "@coridawn/contracts";
import {
  formatMultiUnitStock,
  resolveChainedFactorsToBase,
  resolveItemUnitHierarchy,
  resolveUnitRate,
} from "@coridawn/services/inventory/unit-conversion";
import { HsnSacCombobox } from "@/components/patterns/hsn-sac-combobox";
import { validateItemCandidate } from "@coridawn/validation";
import { FormIssue } from "@/components/patterns/form-issue";
import { RecommendedFieldsNudge } from "@/components/patterns/recommended-fields-nudge";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Button } from "@coridawn/ui/components/ui/button";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import {
  DimensionInput,
  type DimensionValue,
} from "@coridawn/ui/components/ui/dimension-input";
import {
  CheckIcon,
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
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { CurrencyInput } from "@coridawn/ui/components/patterns/currency-input";
import { NumericInput } from "@coridawn/ui/components/patterns/numeric-input";
import { MasterPickerCombobox } from "./master-picker-combobox";
import { ItemControllingCard } from "./item-controlling-card";
import { OpeningStockDistributionCard } from "./opening-stock-distribution-card";
import { saveUnitAction } from "../../actions";

const STANDARD_GST_RATES = ["0", "5", "12", "18", "28"];

function isPositiveDecimal(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    return new Decimal(value).gt(0);
  } catch {
    return false;
  }
}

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

  const [createdUnits, setCreatedUnits] = React.useState<typeof bundle.units>(
    [],
  );
  const allUnits = React.useMemo(() => {
    const seen = new Set(bundle.units.map((u) => u.id));
    return [...bundle.units, ...createdUnits.filter((u) => !seen.has(u.id))];
  }, [bundle.units, createdUnits]);

  const altUnitChoices = React.useMemo(
    () => allUnits.filter((u) => u.isActive && u.id !== (data.unitId ?? "")),
    [allUnits, data.unitId],
  );
  const packedDimensions: DimensionValue = data.packedDimensions ?? {
    length: "",
    width: "",
    height: "",
    unit: "cm",
  };

  const isService = data.itemType === "service";
  const shell = useOptionalShell();
  const isCaPro = shell?.workspaceMode === "ca_pro";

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
  const [showSku, setShowSku] = React.useState(() => Boolean(data.sku?.trim()));
  const [showAlias, setShowAlias] = React.useState(() =>
    Boolean(data.alias?.trim()),
  );
  const [showBarcode, setShowBarcode] = React.useState(() =>
    Boolean(data.barcode?.trim()),
  );
  const [showAltUnits, setShowAltUnits] = React.useState(
    () => data.unitConversions.length > 0 || Boolean(errors.unitConversions),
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
    if (data.sku?.trim()) setShowSku(true);
  }, [data.sku]);
  React.useEffect(() => {
    if (data.alias?.trim()) setShowAlias(true);
  }, [data.alias]);
  React.useEffect(() => {
    if (data.barcode?.trim()) setShowBarcode(true);
  }, [data.barcode]);
  React.useEffect(() => {
    if (data.unitConversions.length > 0 || errors.unitConversions) {
      setShowAltUnits(true);
    }
  }, [data.unitConversions.length, errors.unitConversions]);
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
  }, [packedDimensions.length, packedDimensions.width, packedDimensions.height]);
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

  const skuVisible = isCaPro || showSku;
  const aliasVisible = isCaPro || showAlias;
  const barcodeVisible = isCaPro || showBarcode;
  const altUnitsVisible = isCaPro || showAltUnits;
  const openingStockVisible = !isService && (isCaPro || showOpeningStock);
  const reorderVisible = !isService && (isCaPro || showReorder);
  const dimensionsVisible = !isService && (isCaPro || showDimensions);
  const batchExpiryVisible = !isService && (isCaPro || showBatchExpiry);

  const controllingVisible = isCaPro || showControlling;

  // Check if HSN or GST was auto-filled by AI
  const isHsnAi = provenance.hsnSac?.source === "ai_suggested";
  const isGstAi = provenance.gstRate?.source === "ai_suggested";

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

  const updateConversionRow = (
    idx: number,
    patch: Partial<(typeof data.unitConversions)[number]>,
  ) => {
    const rawNext = data.unitConversions.map((row, i) =>
      i === idx ? { ...row, ...patch } : row,
    );
    const chained = resolveChainedFactorsToBase(
      data.unitId,
      rawNext.map((r, i) => ({ ...r, sortOrder: i })),
    );
    const next = chained.map((c) => ({
      ...c,
      factor: c.resolvedFactorToBase,
    }));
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
        parentUnitId: data.unitId ?? null,
        parentFactor: "1",
        purchaseRate: null,
        salesRate: null,
        factor: "1.000000",
        role: "both" as ItemUnitRole,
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
    const removed = data.unitConversions[idx];
    const next = data.unitConversions
      .filter((_, i) => i !== idx)
      .map((row, i) => ({ ...row, sortOrder: i }));
    dispatch({
      type: "SET_FIELD",
      field: "unitConversions",
      value: next,
    });
    if (removed && data.defaultPurchaseUnitId === removed.altUnitId) {
      dispatch({
        type: "SET_FIELD",
        field: "defaultPurchaseUnitId",
        value: data.unitId ?? null,
      });
    }
    if (removed && data.defaultSalesUnitId === removed.altUnitId) {
      dispatch({
        type: "SET_FIELD",
        field: "defaultSalesUnitId",
        value: data.unitId ?? null,
      });
    }
  };

  const purchaseUnitOptions = React.useMemo(() => {
    const options: Array<{ value: string; label: string }> = [];
    if (baseUnit) {
      options.push({
        value: baseUnit.id,
        label: `${baseUnit.symbol || baseUnit.name} (Base unit)`,
      });
    }
    for (const c of data.unitConversions) {
      const role = c.role ?? "both";
      if (role !== "both" && role !== "purchase") continue;
      const u = allUnits.find((x) => x.id === c.altUnitId);
      if (u) {
        options.push({
          value: u.id,
          label: `${u.symbol || u.name} — ${ITEM_UNIT_ROLE_LABELS[role]}`,
        });
      }
    }
    return options;
  }, [baseUnit, data.unitConversions, allUnits]);

  const salesUnitOptions = React.useMemo(() => {
    const options: Array<{ value: string; label: string }> = [];
    if (baseUnit) {
      options.push({
        value: baseUnit.id,
        label: `${baseUnit.symbol || baseUnit.name} (Base unit)`,
      });
    }
    for (const c of data.unitConversions) {
      const role = c.role ?? "both";
      if (role !== "both" && role !== "sales") continue;
      const u = allUnits.find((x) => x.id === c.altUnitId);
      if (u) {
        options.push({
          value: u.id,
          label: `${u.symbol || u.name} — ${ITEM_UNIT_ROLE_LABELS[role]}`,
        });
      }
    }
    return options;
  }, [baseUnit, data.unitConversions, allUnits]);

  const defaultUnitValidation = React.useMemo(
    () =>
      validateDefaultTransactionUnits({
        baseUnitId: data.unitId,
        conversions: data.unitConversions,
        defaultPurchaseUnitId: data.defaultPurchaseUnitId,
        defaultSalesUnitId: data.defaultSalesUnitId,
      }),
    [
      data.unitId,
      data.unitConversions,
      data.defaultPurchaseUnitId,
      data.defaultSalesUnitId,
    ],
  );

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

  const showGstReviewAlert = Boolean(
    data.name.trim().length > 0 && (!data.gstRate || !data.hsnSac),
  );

  return (
    <div className="flex flex-col gap-5">
      {/* ------------------------------------------------------------------ */}
      {/* 1. Flat Title + Description Surface (Shopify Add product calm)     */}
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

        {missingMasters.filter(
          (mm) =>
            (mm.kind === "unit" && !data.unitId) ||
            (mm.kind === "stock_group" && !data.stockGroupId) ||
            mm.kind === "godown",
        ).length > 0 && (
          <Alert variant="info">
            <AlertDescription>
              <span className="text-xs font-medium text-foreground">
                Missing masters queued to create atomically on save:
              </span>
              <div className="flex flex-wrap gap-3">
                {missingMasters
                  .filter(
                    (mm) =>
                      (mm.kind === "unit" && !data.unitId) ||
                      (mm.kind === "stock_group" && !data.stockGroupId) ||
                      mm.kind === "godown",
                  )
                  .map((mm) => {
                    const k = missingMasterKey(mm);
                    const checked = !skippedMissingKeys.has(k);
                    const labelText =
                      mm.kind === "unit"
                        ? `Unit: ${mm.name} (${mm.symbol})`
                        : mm.kind === "stock_group"
                          ? `Stock group: ${mm.parentName ? `${mm.parentName} › ` : ""}${mm.name}`
                          : `Godown: ${mm.name}`;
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
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* 2. Pricing & GST FormWell (Single surface layer + progressive chips) */}
      {/* ------------------------------------------------------------------ */}
      <FormWell
        id="card-pricing"
        title="Pricing & GST"
        action={
          isHsnAi || isGstAi ? (
            <Badge variant="ai-light">
              <SparklesIcon className="size-3.5" />
              <span>AI Auto-filled</span>
            </Badge>
          ) : undefined
        }
      >
        <div className="@container/card flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 @[22rem]/card:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="item-selling-price" className="text-foreground">
                Selling price (₹{baseUnit ? ` / ${baseUnit.symbol || baseUnit.name}` : ""})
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
                  <Label htmlFor="item-buying-price" className="text-foreground">
                    Buying price (₹{baseUnit ? ` / ${baseUnit.symbol || baseUnit.name}` : ""})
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
              <Label className="flex items-center gap-1.5 text-foreground">
                <span>GST rate</span>
                {isGstAi && (
                  <Badge variant="ai-light">
                    <SparklesIcon className="size-3.5" />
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
                    className="font-medium tabular-nums"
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
              {state.suggestions.length > 0 && (
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  aria-live="polite"
                >
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <SparklesIcon
                      aria-hidden="true"
                      className="size-3.5 text-ai"
                    />
                    <span>Suggested:</span>
                  </span>
                  {state.suggestions.slice(0, 3).map((s) => {
                    const rateStr = s.gstRate;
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
                        <span
                          className={
                            isActive
                              ? "text-primary-foreground/80"
                              : "text-muted-foreground"
                          }
                        >
                          · {rateStr}% GST
                        </span>
                      </Button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {cessVisible && (
            <div className="grid grid-cols-1 gap-4 border-t border-border-subdued pt-4 sm:grid-cols-2 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="overview-taxability" className="text-foreground">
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
                          | "taxable"
                          | "exempt"
                          | "nil_rated"
                          | "non_gst",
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
            (!purchaseVisible || !mrpVisible || !hsnVisible || !cessVisible) && (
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

          {isHsnAi || isGstAi ? (
            <Alert variant="info">
              <AlertDescription className="text-xs text-foreground">
                <span className="font-semibold text-foreground">
                  AI Tariff Suggestion:
                </span>{" "}
                HSN <strong>{data.hsnSac}</strong> and{" "}
                <strong>{data.gstRate}% GST</strong> were matched from your item
                description. Click any rate or edit the code to override.
              </AlertDescription>
            </Alert>
          ) : showGstReviewAlert ? (
            <Alert variant="warning">
              <AlertDescription className="text-foreground">
                <div>
                  <span className="font-semibold">Review needed:</span> GST rate
                  or HSN code is not yet specified. Coridawn never defaults to
                  18% automatically to ensure tax compliance.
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
        </div>
      </FormWell>

      {/* ------------------------------------------------------------------ */}
      {/* 3. Units & Inventory FormWell (Single layer + progressive chips)   */}
      {/* ------------------------------------------------------------------ */}
      <FormWell id="card-units" title="Units & Inventory">
        <div className="@container/card flex flex-col gap-4">
          <FormField
            id="item-unit"
            label="Base unit"
            required
            info="All stock counts and inventory values are tracked in this unit."
            error={errors.unitId}
          >
            <MasterPickerCombobox
              id="item-unit"
              label="Unit"
              value={data.unitId}
              ai={
                provenance.unitId?.source === "ai_suggested" ||
                provenance.unitId?.source === "verified_reference"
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
              error={errors.unitId}
            />
          </FormField>

          {!isService && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="overview-track-inventory" className="text-sm">
                  Track inventory
                </Label>
                <span className="text-xs text-muted-foreground">
                  Maintain godown stock quantities and valuation
                </span>
              </div>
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

          {(skuVisible || aliasVisible || barcodeVisible) && (
            <div className="grid grid-cols-1 gap-3 border-t border-border-subdued pt-4 @[22rem]/card:grid-cols-3 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
              {skuVisible && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="item-sku" className="text-foreground">
                      SKU / Alias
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

          {altUnitsVisible && (
            <div className="flex flex-col gap-3 border-t border-border-subdued pt-4 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <Label className="text-foreground">
                    Units &amp; pack conversions
                  </Label>
                  <span className="text-xs text-muted-foreground">
                    Define pack equations (e.g. 1 Box = 12 Nos, or 1 Carton = 10 Box) and optional unit rates.
                  </span>
                </div>
                <Badge variant="outline">
                  Base: {baseUnit?.symbol || baseUnit?.name || "Select base unit"}
                </Badge>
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
                emptyDescription="Map secondary purchase, sales, or packaging units (e.g. 1 Box = 12 Nos)."
                emptyActionLabel="Add alternate unit"
                disabled={!data.unitId || altUnitChoices.length === 0}
                columns={[
                  {
                    key: "altUnitId",
                    header: "1 Pack / Alt Unit",
                    renderCell: (row, idx) => {
                      const takenByOthers = new Set(
                        data.unitConversions
                          .filter((_, i) => i !== idx)
                          .map((c) => c.altUnitId),
                      );
                      const rowChoices = altUnitChoices.filter(
                        (u) =>
                          u.id === row.altUnitId || !takenByOthers.has(u.id),
                      );
                      return (
                        <Select
                          items={rowChoices.map((u) => ({
                            value: u.id,
                            label: u.symbol ? `${u.name} (${u.symbol})` : u.name,
                          }))}
                          value={row.altUnitId}
                          onValueChange={(val) => {
                            if (val)
                              updateConversionRow(idx, { altUnitId: val });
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
                    header: "= Contains qty",
                    renderCell: (row, idx) => {
                      const isChained =
                        Boolean(row.parentUnitId) &&
                        row.parentUnitId !== data.unitId;
                      const refOptions = [
                        ...(baseUnit
                          ? [
                              {
                                value: baseUnit.id,
                                label: baseUnit.symbol || baseUnit.name,
                              },
                            ]
                          : []),
                        ...data.unitConversions
                          .filter(
                            (other, oIdx) =>
                              oIdx !== idx &&
                              other.altUnitId &&
                              other.altUnitId !== row.altUnitId,
                          )
                          .map((other) => {
                            const u = allUnits.find(
                              (x) => x.id === other.altUnitId,
                            );
                            return {
                              value: other.altUnitId,
                              label: u ? u.symbol || u.name : other.altUnitId,
                            };
                          }),
                      ];
                      const activeRefId =
                        row.parentUnitId &&
                        refOptions.some((o) => o.value === row.parentUnitId)
                          ? row.parentUnitId
                          : (data.unitId ?? "");
                      const stepValue = isChained
                        ? (row.parentFactor ?? row.factor)
                        : row.factor;
                      const baseSym = baseUnit?.symbol || baseUnit?.name || "Base";

                      return (
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-1.5">
                            <NumericInput
                              aria-label={`Conversion quantity row ${idx + 1}`}
                              placeholder="12"
                              value={stepValue}
                              onChange={(val) => {
                                const cleaned = val || "";
                                if (isChained) {
                                  updateConversionRow(idx, {
                                    parentFactor: cleaned,
                                  });
                                } else {
                                  updateConversionRow(idx, {
                                    parentUnitId: data.unitId ?? null,
                                    parentFactor: cleaned,
                                    factor: cleaned,
                                  });
                                }
                              }}
                              size="sm"
                              className="w-24 tabular-nums"
                            />
                            {refOptions.length > 0 && (
                              <Select
                                items={refOptions}
                                value={activeRefId}
                                onValueChange={(nextRefId) => {
                                  if (!nextRefId) return;
                                  if (nextRefId === data.unitId) {
                                    updateConversionRow(idx, {
                                      parentUnitId: nextRefId,
                                      parentFactor: stepValue,
                                      factor: stepValue,
                                    });
                                  } else {
                                    updateConversionRow(idx, {
                                      parentUnitId: nextRefId,
                                      parentFactor: stepValue,
                                    });
                                  }
                                }}
                              >
                                <SelectTrigger
                                  aria-label={`Conversion reference unit row ${idx + 1}`}
                                  size="sm"
                                  className="min-w-20"
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectPopup>
                                  {refOptions.map((opt) => (
                                    <SelectItem
                                      key={opt.value}
                                      value={opt.value}
                                    >
                                      {opt.label}
                                    </SelectItem>
                                  ))}
                                </SelectPopup>
                              </Select>
                            )}
                          </div>
                          {isChained && row.factor && (
                            <span className="text-xs text-muted-foreground tabular-nums">
                              = {new Decimal(row.factor || "1").toDecimalPlaces(4).toString()} {baseSym}
                            </span>
                          )}
                        </div>
                      );
                    },
                  },
                  {
                    key: "rates",
                    header: "Unit rates (optional)",
                    renderCell: (row, idx) => {
                      const alt = allUnits.find((u) => u.id === row.altUnitId);
                      const sym = alt?.symbol || alt?.name || "Unit";
                      const factorNum = (() => {
                        try {
                          const d = new Decimal(row.factor || "1");
                          return d.gt(0) ? d : new Decimal(1);
                        } catch {
                          return new Decimal(1);
                        }
                      })();
                      const autoBuy = data.buyingPrice
                        ? new Decimal(data.buyingPrice || "0")
                            .mul(factorNum)
                            .toFixed(2)
                        : "";
                      const autoSell = data.sellingPrice
                        ? new Decimal(data.sellingPrice || "0")
                            .mul(factorNum)
                            .toFixed(2)
                        : "";
                      return (
                        <div className="flex items-center gap-1.5">
                          <Input
                            aria-label={`Purchase rate per ${sym}`}
                            size="sm"
                            inputMode="decimal"
                            placeholder={autoBuy ? `Buy ${autoBuy}` : "Buy rate"}
                            value={row.purchaseRate ?? ""}
                            onChange={(e) =>
                              updateConversionRow(idx, {
                                purchaseRate: e.target.value || null,
                              })
                            }
                            className="w-24 tabular-nums"
                          />
                          <Input
                            aria-label={`Sales rate per ${sym}`}
                            size="sm"
                            inputMode="decimal"
                            placeholder={autoSell ? `Sell ${autoSell}` : "Sell rate"}
                            value={row.salesRate ?? ""}
                            onChange={(e) =>
                              updateConversionRow(idx, {
                                salesRate: e.target.value || null,
                              })
                            }
                            className="w-24 tabular-nums"
                          />
                        </div>
                      );
                    },
                  },
                  {
                    key: "role",
                    header: "Used for",
                    renderCell: (row, idx) => {
                      const roleVal = (row.role ?? "both") as ItemUnitRole;
                      return (
                        <Select
                          items={ITEM_UNIT_ROLES.map((r) => ({
                            value: r,
                            label: ITEM_UNIT_ROLE_LABELS[r],
                          }))}
                          value={roleVal}
                          onValueChange={(val) => {
                            const nextRole = (val ?? "both") as ItemUnitRole;
                            updateConversionRow(idx, { role: nextRole });
                            if (
                              data.defaultPurchaseUnitId === row.altUnitId &&
                              nextRole !== "both" &&
                              nextRole !== "purchase"
                            ) {
                              dispatch({
                                type: "SET_FIELD",
                                field: "defaultPurchaseUnitId",
                                value: data.unitId ?? null,
                              });
                            }
                            if (
                              data.defaultSalesUnitId === row.altUnitId &&
                              nextRole !== "both" &&
                              nextRole !== "sales"
                            ) {
                              dispatch({
                                type: "SET_FIELD",
                                field: "defaultSalesUnitId",
                                value: data.unitId ?? null,
                              });
                            }
                          }}
                        >
                          <SelectTrigger
                            aria-label={`Unit role row ${idx + 1}`}
                            size="sm"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectPopup>
                            {ITEM_UNIT_ROLES.map((r) => (
                              <SelectItem key={r} value={r}>
                                {ITEM_UNIT_ROLE_LABELS[r]}
                              </SelectItem>
                            ))}
                          </SelectPopup>
                        </Select>
                      );
                    },
                  },
                  {
                    key: "preview",
                    header: "Summary",
                    renderCell: (row) => {
                      const alt = allUnits.find((u) => u.id === row.altUnitId);
                      const cleanFactor = (() => {
                        try {
                          return new Decimal(row.factor || "1")
                            .toDecimalPlaces(4)
                            .toString();
                        } catch {
                          return row.factor || "—";
                        }
                      })();
                      return (
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                          <CheckIcon
                            aria-hidden="true"
                            className="size-3.5 text-success"
                          />
                          <span>
                            1 {alt?.symbol || alt?.name || "Alt"} ={" "}
                            <strong className="text-foreground">
                              {cleanFactor}
                            </strong>{" "}
                            {baseUnit?.symbol || baseUnit?.name || "Base"}
                          </span>
                        </span>
                      );
                    },
                  },
                ]}
              />
              {errors.unitConversions && (
                <span className="text-xs font-medium text-destructive">
                  {errors.unitConversions}
                </span>
              )}

              {data.unitId && data.unitConversions.length > 0 && (() => {
                const convInputs = data.unitConversions.map((c, cIdx) => {
                  const u = allUnits.find((x) => x.id === c.altUnitId);
                  const pu = c.parentUnitId
                    ? allUnits.find((x) => x.id === c.parentUnitId)
                    : undefined;
                  return {
                    altUnitId: c.altUnitId,
                    altUnitSymbol: u?.symbol ?? u?.name ?? null,
                    altUnitName: u?.name ?? null,
                    baseUnitId: data.unitId,
                    parentUnitId: c.parentUnitId ?? null,
                    parentUnitSymbol: pu?.symbol ?? pu?.name ?? null,
                    parentUnitName: pu?.name ?? null,
                    parentFactor: c.parentFactor ?? null,
                    purchaseRate: c.purchaseRate ?? null,
                    salesRate: c.salesRate ?? null,
                    factor: c.factor,
                    role: c.role ?? "both",
                    sortOrder: cIdx,
                  };
                });
                const h = resolveItemUnitHierarchy({
                  unitId: data.unitId,
                  unitSymbol: baseUnit?.symbol ?? baseUnit?.name ?? "Nos",
                  unitName: baseUnit?.name ?? "Nos",
                  defaultPurchaseUnitId: data.defaultPurchaseUnitId,
                  defaultSalesUnitId: data.defaultSalesUnitId,
                  buyingPrice: data.buyingPrice,
                  sellingPrice: data.sellingPrice,
                  unitConversions: convInputs,
                });
                const buyRate = resolveUnitRate({
                  targetUnitId: h.defaultPurchaseUnitId,
                  transactionKind: "purchase",
                  item: {
                    unitId: data.unitId,
                    unitSymbol: h.baseUnitSymbol,
                    buyingPrice: data.buyingPrice,
                    sellingPrice: data.sellingPrice,
                    unitConversions: convInputs,
                  },
                });
                const sellRate = resolveUnitRate({
                  targetUnitId: h.defaultSalesUnitId,
                  transactionKind: "sale",
                  item: {
                    unitId: data.unitId,
                    unitSymbol: h.baseUnitSymbol,
                    buyingPrice: data.buyingPrice,
                    sellingPrice: data.sellingPrice,
                    unitConversions: convInputs,
                  },
                });
                const largestFactor = h.units
                  .filter((u) => !u.isBase)
                  .reduce(
                    (max, u) =>
                      new Decimal(u.factorToBase).gt(max)
                        ? new Decimal(u.factorToBase)
                        : max,
                    new Decimal(1),
                  );
                const sampleBase = largestFactor.plus(5).toString();
                const sampleFmt = formatMultiUnitStock({
                  baseQty: sampleBase,
                  baseUnitSymbol: h.baseUnitSymbol,
                  conversions: convInputs,
                });

                return (
                  <div className="flex flex-col gap-1.5 rounded-lg bg-muted/50 px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-foreground">
                        How this translates
                      </span>
                      <span>
                        e.g. {sampleFmt.baseDisplay} ={" "}
                        <strong className="font-medium text-foreground">
                          {sampleFmt.compoundDisplay}
                        </strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span>
                        Default purchase:{" "}
                        <strong className="font-medium text-foreground">
                          {buyRate.unitSymbol}
                        </strong>
                        {buyRate.ratePerEnteredUnit !== "0.00" && (
                          <>
                            {" "}
                            (₹{buyRate.ratePerEnteredUnit} / {buyRate.unitSymbol} · ₹
                            {new Decimal(buyRate.equivalentBaseRate)
                              .toDecimalPlaces(2)
                              .toString()}{" "}
                            / {h.baseUnitSymbol})
                          </>
                        )}
                      </span>
                      <span>
                        Default sales:{" "}
                        <strong className="font-medium text-foreground">
                          {sellRate.unitSymbol}
                        </strong>
                        {sellRate.ratePerEnteredUnit !== "0.00" && (
                          <>
                            {" "}
                            (₹{sellRate.ratePerEnteredUnit} / {sellRate.unitSymbol} · ₹
                            {new Decimal(sellRate.equivalentBaseRate)
                              .toDecimalPlaces(2)
                              .toString()}{" "}
                            / {h.baseUnitSymbol})
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {data.unitId && (
                <div className="grid grid-cols-1 gap-3 pt-1 @[20rem]/card:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor="item-default-purchase-unit-id"
                      className="text-foreground"
                    >
                      Default purchase unit
                    </Label>
                    <Select
                      items={purchaseUnitOptions}
                      value={data.defaultPurchaseUnitId ?? data.unitId}
                      onValueChange={(val) => {
                        const nextId = val || data.unitId || null;
                        const unitObj = allUnits.find((u) => u.id === nextId);
                        dispatch({
                          type: "SET_FIELD",
                          field: "defaultPurchaseUnitId",
                          value: nextId,
                        });
                        dispatch({
                          type: "SET_FIELD",
                          field: "defaultPurchaseUnit",
                          value: unitObj ? unitObj.symbol || unitObj.name : null,
                        });
                      }}
                    >
                      <SelectTrigger
                        id="item-default-purchase-unit-id"
                        size="sm"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        {purchaseUnitOptions.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                    {(errors.defaultPurchaseUnitId ||
                      defaultUnitValidation.errors.defaultPurchaseUnitId) && (
                      <span className="text-xs font-medium text-destructive">
                        {errors.defaultPurchaseUnitId ||
                          defaultUnitValidation.errors.defaultPurchaseUnitId}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor="item-default-sales-unit-id"
                      className="text-foreground"
                    >
                      Default sales unit
                    </Label>
                    <Select
                      items={salesUnitOptions}
                      value={data.defaultSalesUnitId ?? data.unitId}
                      onValueChange={(val) => {
                        const nextId = val || data.unitId || null;
                        const unitObj = allUnits.find((u) => u.id === nextId);
                        dispatch({
                          type: "SET_FIELD",
                          field: "defaultSalesUnitId",
                          value: nextId,
                        });
                        dispatch({
                          type: "SET_FIELD",
                          field: "defaultSalesUnit",
                          value: unitObj ? unitObj.symbol || unitObj.name : null,
                        });
                      }}
                    >
                      <SelectTrigger id="item-default-sales-unit-id" size="sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        {salesUnitOptions.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                    {(errors.defaultSalesUnitId ||
                      defaultUnitValidation.errors.defaultSalesUnitId) && (
                      <span className="text-xs font-medium text-destructive">
                        {errors.defaultSalesUnitId ||
                          defaultUnitValidation.errors.defaultSalesUnitId}
                      </span>
                    )}
                  </div>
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
                  suffix={baseUnit ? baseUnit.symbol || baseUnit.name : undefined}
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
                  suffix={baseUnit ? baseUnit.symbol || baseUnit.name : undefined}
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

          {dimensionsVisible && (
            <div className="flex flex-col gap-2 border-t border-border-subdued pt-4 animate-in fade-in-0 duration-200 motion-reduce:animate-none">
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
            (!skuVisible ||
              !aliasVisible ||
              !barcodeVisible ||
              !altUnitsVisible ||
              (!isService &&
                (!openingStockVisible ||
                  !reorderVisible ||
                  !dimensionsVisible ||
                  !batchExpiryVisible))) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {!skuVisible && (
                  <ProgressiveChip
                    label="SKU / Alias"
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
                {!altUnitsVisible && (
                  <ProgressiveChip
                    label="Alternate units"
                    onClick={() => setShowAltUnits(true)}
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
                {!isService && !dimensionsVisible && (
                  <ProgressiveChip
                    label="Packed dimensions"
                    onClick={() => setShowDimensions(true)}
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
        </div>
      </FormWell>

      {/* ------------------------------------------------------------------ */}
      {/* 4. Accounting & Controlling (Collapsed to 1 chip in Founder Mode)  */}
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
