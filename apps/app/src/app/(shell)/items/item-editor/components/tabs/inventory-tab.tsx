"use client";

import React from "react";
import {
  computeReorderSuggestion,
  validateReorderPolicy,
} from "@indisoftpro/contracts";
import { getMessages, isLocale } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  FormCard,
  FormCardBody,
  FormCardHeader,
} from "@indisoftpro/ui/components/ui/form-card";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { NumericInput } from "@indisoftpro/ui/components/patterns/numeric-input";
import { useItemEditor } from "../../context/item-context";

const VALUATION_METHODS = [
  {
    value: "weighted_average",
    label: "Weighted-Average Cost (AVCO)",
  },
  {
    value: "fifo",
    label: "First-In, First-Out (FIFO)",
  },
  {
    value: "standard",
    label: "Standard Cost",
  },
] as const;

export function InventoryTab() {
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale).stockSync;

  const { state, dispatch, bundle, item } = useItemEditor();
  const { data, errors } = state;

  const baseUnit = React.useMemo(
    () => bundle.units.find((u) => u.id === data.unitId),
    [bundle.units, data.unitId],
  );
  const unitSuffix = baseUnit?.symbol || baseUnit?.name || undefined;

  const policyValidation = React.useMemo(
    () =>
      validateReorderPolicy({
        reorderLevel: data.reorderLevel,
        minOrderQty: data.reorderMinOrderQty ?? data.minimumOrderQty,
        maxOrderQty: data.reorderMaxOrderQty,
      }),
    [
      data.reorderLevel,
      data.reorderMinOrderQty,
      data.minimumOrderQty,
      data.reorderMaxOrderQty,
    ],
  );

  const primaryAltConv = React.useMemo(() => {
    const firstConv = data.unitConversions?.[0];
    if (!firstConv) return null;
    const altUnit = bundle.units.find((u) => u.id === firstConv.altUnitId);
    if (!altUnit) return null;
    return {
      altUnitSymbol: altUnit.symbol || altUnit.name,
      baseUnitSymbol: unitSuffix,
      factor: firstConv.factor,
    };
  }, [data.unitConversions, bundle.units, unitSuffix]);

  const liveSuggestion = React.useMemo(() => {
    const currentAvailable =
      item?.currentStock ?? data.openingQuantity ?? "0.0000";
    return computeReorderSuggestion({
      currentAvailableStock: currentAvailable,
      reorderLevel: data.reorderLevel,
      minOrderQty: data.reorderMinOrderQty ?? data.minimumOrderQty,
      maxOrderQty: data.reorderMaxOrderQty,
      baseUnitLabel: unitSuffix,
      primaryAltConversion: primaryAltConv,
    });
  }, [
    item?.currentStock,
    data.openingQuantity,
    data.reorderLevel,
    data.reorderMinOrderQty,
    data.minimumOrderQty,
    data.reorderMaxOrderQty,
    unitSuffix,
    primaryAltConv,
  ]);

  return (
    <div className="grid grid-cols-1 gap-4 @3xl/main:grid-cols-2">
      {/* Reorder & Replenishment Policy */}
      <FormCard id="card-reorder-policy">
        <FormCardHeader
          title={m.reorderPolicyTitle}
          description={m.reorderPolicyDesc}
        />
        <FormCardBody className="@container/card flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 @[20rem]/card:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-reorder-level"
                className="text-xs font-medium text-foreground"
              >
                {m.reorderLevelLabel}
              </Label>
              <NumericInput
                id="item-reorder-level"
                name="reorderLevel"
                placeholder="e.g. 50.0000"
                value={data.reorderLevel ?? ""}
                suffix={unitSuffix}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "reorderLevel",
                    value: val || null,
                  })
                }
              />
              {errors.reorderLevel && (
                <span className="text-xs font-medium text-destructive">
                  {errors.reorderLevel}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-safety-stock"
                className="text-xs font-medium text-foreground"
              >
                Safety stock (minimum buffer)
              </Label>
              <NumericInput
                id="item-safety-stock"
                name="safetyStock"
                placeholder="e.g. 20.0000"
                value={data.safetyStock ?? ""}
                suffix={unitSuffix}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "safetyStock",
                    value: val || null,
                  })
                }
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-reorder-min"
                className="text-xs font-medium text-foreground"
              >
                {m.reorderMinOrderLabel}
              </Label>
              <NumericInput
                id="item-reorder-min"
                name="reorderMinOrderQty"
                placeholder="e.g. 10.0000"
                value={data.reorderMinOrderQty ?? data.minimumOrderQty ?? ""}
                suffix={unitSuffix}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "reorderMinOrderQty",
                    value: val || null,
                  })
                }
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-reorder-max"
                className="text-xs font-medium text-foreground"
              >
                {m.reorderMaxOrderLabel}
              </Label>
              <NumericInput
                id="item-reorder-max"
                name="reorderMaxOrderQty"
                placeholder="e.g. 200.0000"
                value={data.reorderMaxOrderQty ?? ""}
                suffix={unitSuffix}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "reorderMaxOrderQty",
                    value: val || null,
                  })
                }
              />
              {(errors.reorderMaxOrderQty ||
                policyValidation.errors.maxOrderQty) && (
                <span className="text-xs font-medium text-destructive">
                  {errors.reorderMaxOrderQty ||
                    policyValidation.errors.maxOrderQty}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-max-stock"
                className="text-xs font-medium text-foreground"
              >
                Maximum stock capacity
              </Label>
              <NumericInput
                id="item-max-stock"
                name="maxStockLevel"
                placeholder="Optional ceiling"
                value={data.maxStockLevel ?? ""}
                suffix={unitSuffix}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "maxStockLevel",
                    value: val || null,
                  })
                }
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-valuation-method"
                className="text-xs font-medium text-foreground"
              >
                Valuation method
              </Label>
              <Select
                items={VALUATION_METHODS.map((v) => ({
                  value: v.value,
                  label: v.label,
                }))}
                value={data.valuationMethod || "weighted_average"}
                onValueChange={(value) => {
                  if (value) {
                    dispatch({
                      type: "SET_FIELD",
                      field: "valuationMethod",
                      value,
                    });
                  }
                }}
              >
                <SelectTrigger id="item-valuation-method">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {VALUATION_METHODS.map((method) => (
                    <SelectItem key={method.value} value={method.value}>
                      {method.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-md border border-border/60 bg-muted/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">
                {m.suggestedOrderLabel}
              </span>
              <div className="flex items-center gap-1.5">
                {liveSuggestion.capExceeded && (
                  <Badge variant="warning-light">{m.capExceededLabel}</Badge>
                )}
                <Badge
                  variant={
                    liveSuggestion.status === "out_of_stock"
                      ? "destructive-light"
                      : liveSuggestion.status === "reorder_required"
                        ? "warning-light"
                        : liveSuggestion.status === "healthy"
                          ? "success-light"
                          : "secondary"
                  }
                >
                  {liveSuggestion.status === "unconfigured"
                    ? "Not configured"
                    : liveSuggestion.status === "out_of_stock"
                      ? "Out of stock"
                      : liveSuggestion.status === "reorder_required"
                        ? "Reorder due"
                        : m.healthyBadge}
                </Badge>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="flex flex-col">
                <span className="text-muted-foreground">Available</span>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {liveSuggestion.currentAvailableStock}
                  {unitSuffix ? ` ${unitSuffix}` : ""}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-muted-foreground">Shortfall</span>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {liveSuggestion.shortfallQty}
                  {unitSuffix ? ` ${unitSuffix}` : ""}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-muted-foreground">Suggested order</span>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {liveSuggestion.suggestedOrderQty}
                  {unitSuffix ? ` ${unitSuffix}` : ""}
                </span>
              </div>
            </div>
            {liveSuggestion.altUnitHint && (
              <span className="text-xs text-muted-foreground">
                {liveSuggestion.altUnitHint}
              </span>
            )}
          </div>
        </FormCardBody>
      </FormCard>

      {/* Batch, Expiry & Traceability */}
      <FormCard id="card-batch-expiry">
        <FormCardHeader
          title={m.batchExpiryTitle}
          description={m.batchExpiryDesc}
        />
        <FormCardBody className="@container/card flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <Label
                htmlFor="item-allow-negative"
                className="text-xs font-medium text-foreground"
              >
                Allow negative stock
              </Label>
              <span className="text-xs text-muted-foreground">
                Permit voucher posting when godown balance reaches zero
              </span>
            </div>
            <Switch
              id="item-allow-negative"
              aria-label="Allow negative stock"
              checked={data.allowNegativeStock}
              onCheckedChange={(checked) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "allowNegativeStock",
                  value: checked,
                })
              }
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <Label
                htmlFor="item-sell-out-of-stock"
                className="text-xs font-medium text-foreground"
              >
                Sell when out of stock
              </Label>
              <span className="text-xs text-muted-foreground">
                Permit online checkout or back-orders when stock is zero
              </span>
            </div>
            <Switch
              id="item-sell-out-of-stock"
              aria-label="Sell when out of stock"
              checked={data.sellOutOfStock}
              onCheckedChange={(checked) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "sellOutOfStock",
                  value: checked,
                })
              }
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-border/50">
            <div className="flex flex-col">
              <Label
                htmlFor="item-track-batch"
                className="text-xs font-medium text-foreground"
              >
                Batch-wise tracking
              </Label>
              <span className="text-xs text-muted-foreground">
                Track manufacturing batch numbers across inward/outward vouchers
              </span>
            </div>
            <Switch
              id="item-track-batch"
              aria-label="Batch-wise tracking"
              checked={data.isBatchWise}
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
            <div className="flex flex-col">
              <Label
                htmlFor="item-track-expiry"
                className="text-xs font-medium text-foreground"
              >
                Track manufacturing & expiry dates
              </Label>
              <span className="text-xs text-muted-foreground">
                Enable FEFO expiry monitoring and pre-expiry stock alerts
              </span>
            </div>
            <Switch
              id="item-track-expiry"
              aria-label="Track manufacturing & expiry dates"
              checked={data.trackExpiry}
              onCheckedChange={(checked) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "trackExpiry",
                  value: checked,
                })
              }
            />
          </div>

          {(data.isBatchWise || data.trackExpiry) && (
            <div className="grid grid-cols-1 gap-3 @[20rem]/card:grid-cols-2 rounded-md border border-border/60 bg-muted/40 p-3">
              <div className="flex flex-col gap-1">
                <Label
                  htmlFor="item-shelf-life"
                  className="text-xs font-medium text-foreground"
                >
                  {m.shelfLifeLabel}
                </Label>
                <NumericInput
                  id="item-shelf-life"
                  name="shelfLifeDays"
                  placeholder="e.g. 365"
                  value={
                    data.shelfLifeDays !== null &&
                    data.shelfLifeDays !== undefined
                      ? String(data.shelfLifeDays)
                      : ""
                  }
                  onChange={(val) => {
                    const trimmed = (val ?? "").trim();
                    const parsed = trimmed ? Number.parseInt(trimmed, 10) : NaN;
                    dispatch({
                      type: "SET_FIELD",
                      field: "shelfLifeDays",
                      value:
                        Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                    });
                  }}
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label
                  htmlFor="item-expiry-alert"
                  className="text-xs font-medium text-foreground"
                >
                  {m.expiryAlertLabel}
                </Label>
                <NumericInput
                  id="item-expiry-alert"
                  name="expiryAlertDays"
                  placeholder="30"
                  value={
                    data.expiryAlertDays !== null &&
                    data.expiryAlertDays !== undefined
                      ? String(data.expiryAlertDays)
                      : "30"
                  }
                  onChange={(val) => {
                    const trimmed = (val ?? "").trim();
                    const parsed = trimmed ? Number.parseInt(trimmed, 10) : NaN;
                    dispatch({
                      type: "SET_FIELD",
                      field: "expiryAlertDays",
                      value:
                        Number.isFinite(parsed) && parsed >= 0 ? parsed : 30,
                    });
                  }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-border/50">
            <div className="flex flex-col">
              <Label
                htmlFor="item-track-serial"
                className="text-xs font-medium text-foreground"
              >
                Serial / IMEI tracking
              </Label>
              <span className="text-xs text-muted-foreground">
                Require unique serial numbers or IMEI tags per unit
              </span>
            </div>
            <Switch
              id="item-track-serial"
              aria-label="Serial / IMEI tracking"
              checked={data.isSerialWise}
              onCheckedChange={(checked) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "isSerialWise",
                  value: checked,
                })
              }
            />
          </div>
        </FormCardBody>
      </FormCard>
    </div>
  );
}
