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
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  MultiSelect,
  type MultiSelectOption,
} from "@indisoftpro/ui/components/ui/multi-select";
import { NumericInput } from "@indisoftpro/ui/components/patterns/numeric-input";
import { validateDefaultTransactionUnits } from "@indisoftpro/contracts";
import { useItemEditor } from "../../context/item-context";

const TEMPLATE_OPTIONS: MultiSelectOption[] = [
  {
    value: "standard",
    label: "Standard Tax Invoice",
    meta: "Default B2B/B2C GST layout with buyer details",
  },
  {
    value: "detailed_gst",
    label: "Detailed GST Breakdown",
    meta: "Itemized HSN summary, CGST/SGST/IGST columns",
  },
  {
    value: "pos_thermal",
    label: "POS Thermal Receipt",
    meta: "Compact 2-inch or 3-inch roll receipt for POS counters",
  },
  {
    value: "export",
    label: "Export Invoice / LUT",
    meta: "Includes Foreign Currency, Port, Shipping Bill, LUT Ref",
  },
  {
    value: "delivery_challan",
    label: "Delivery Challan",
    meta: "Movement without tax liability, job work or sample",
  },
  {
    value: "bill_of_supply",
    label: "Bill of Supply",
    meta: "Exempt goods or composition scheme",
  },
];

export function SalesTab() {
  const { state, dispatch, bundle } = useItemEditor();
  const { data } = state;

  const baseUnitObj = React.useMemo(
    () => bundle.units.find((u) => u.id === data.unitId),
    [bundle.units, data.unitId],
  );
  const baseUnitLabel =
    baseUnitObj?.symbol || baseUnitObj?.name || "Base unit";
  const salesUnitOptions = React.useMemo(() => {
    const opts: Array<{ id: string; label: string }> = [];
    if (data.unitId) {
      opts.push({ id: data.unitId, label: `${baseUnitLabel} (Base unit)` });
    }
    for (const conv of data.unitConversions ?? []) {
      const role = conv.role ?? "both";
      if (role !== "both" && role !== "sales") continue;
      if (!conv.altUnitId || conv.altUnitId === data.unitId) continue;
      const u = bundle.units.find((unitOpt) => unitOpt.id === conv.altUnitId);
      const sym = u?.symbol || u?.name;
      if (sym && !opts.some((o) => o.id === conv.altUnitId)) {
        opts.push({
          id: conv.altUnitId,
          label: `${sym} (1 = ${conv.factor} ${baseUnitLabel})`,
        });
      }
    }
    return opts;
  }, [baseUnitLabel, bundle.units, data.unitConversions, data.unitId]);
  const salesUnitCheck = validateDefaultTransactionUnits({
    baseUnitId: data.unitId ?? null,
    conversions: data.unitConversions ?? [],
    defaultPurchaseUnitId: data.defaultPurchaseUnitId ?? null,
    defaultSalesUnitId: data.defaultSalesUnitId ?? null,
  });

  // Multi-template parsing from comma-separated string
  const selectedTemplates = React.useMemo(() => {
    if (!data.invoiceTemplate) return ["standard"];
    return data.invoiceTemplate
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }, [data.invoiceTemplate]);

  const handleTemplatesChange = (values: string[]) => {
    dispatch({
      type: "SET_FIELD",
      field: "invoiceTemplate",
      value: values.length > 0 ? values.join(",") : "standard",
    });
  };

  const isPosActive = selectedTemplates.includes("pos_thermal");
  const isExportActive = selectedTemplates.includes("export");
  const isChallanActive = selectedTemplates.includes("delivery_challan");

  return (
    <div className="grid grid-cols-1 gap-4 @3xl/main:grid-cols-2">
      {/* ------------------------------------------------------------------ */}
      {/* Sales & Order Limits                                               */}
      {/* ------------------------------------------------------------------ */}
      <Card className="shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Sales & Order Limits
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-min-sales-qty"
                className="text-xs font-medium text-foreground"
              >
                Min sales quantity
              </Label>
              <NumericInput
                id="item-min-sales-qty"
                placeholder="1.0000"
                value={data.minSalesQty}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "minSalesQty",
                    value: val,
                  })
                }
                className="h-8 text-xs"
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-max-sales-qty"
                className="text-xs font-medium text-foreground"
              >
                Max sales quantity
              </Label>
              <NumericInput
                id="item-max-sales-qty"
                placeholder="Unlimited"
                value={data.maxSalesQty}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "maxSalesQty",
                    value: val,
                  })
                }
                className="h-8 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <Label
              htmlFor="item-default-sales-unit"
              className="text-xs font-medium text-foreground"
            >
              Default sales unit
            </Label>
            <Select
              value={data.defaultSalesUnitId ?? data.unitId ?? "__base__"}
              onValueChange={(v) => {
                if (!v || v === data.unitId || v === "__base__") {
                  dispatch({
                    type: "SET_FIELD",
                    field: "defaultSalesUnitId",
                    value: null,
                  });
                  dispatch({
                    type: "SET_FIELD",
                    field: "defaultSalesUnit",
                    value: baseUnitLabel || null,
                  });
                  return;
                }
                const chosen = bundle.units.find((u) => u.id === v);
                dispatch({
                  type: "SET_FIELD",
                  field: "defaultSalesUnitId",
                  value: v,
                });
                dispatch({
                  type: "SET_FIELD",
                  field: "defaultSalesUnit",
                  value: chosen?.symbol ?? chosen?.name ?? null,
                });
              }}
            >
              <SelectTrigger id="item-default-sales-unit" size="sm">
                <SelectValue>
                  {salesUnitOptions.find(
                    (o) => o.id === (data.defaultSalesUnitId ?? data.unitId),
                  )?.label ?? `${baseUnitLabel} (Base unit)`}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {salesUnitOptions.length > 0 ? (
                  salesUnitOptions.map((opt) => (
                    <SelectItem key={opt.id} value={opt.id}>
                      {opt.label}
                    </SelectItem>
                  ))
                ) : (
                  <SelectItem value="__base__">{baseUnitLabel}</SelectItem>
                )}
              </SelectPopup>
            </Select>
            {salesUnitCheck.errors.defaultSalesUnitId && (
              <p className="text-xs text-destructive">
                {salesUnitCheck.errors.defaultSalesUnitId}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <Label
              htmlFor="item-salesperson"
              className="text-xs font-medium text-foreground"
            >
              Assigned salesperson
            </Label>
            <Select
              value={data.salespersonId || "__none__"}
              items={[
                { value: "__none__", label: "(None assigned)" },
                ...bundle.salespersons.map((s) => ({
                  value: s.id,
                  label: s.name,
                })),
              ]}
              onValueChange={(next) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "salespersonId",
                  value: !next || next === "__none__" ? null : String(next),
                })
              }
            >
              <SelectTrigger id="item-salesperson" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="__none__">(None assigned)</SelectItem>
                {bundle.salespersons.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------ */}
      {/* Invoice Presentation & Template Layouts                            */}
      {/* ------------------------------------------------------------------ */}
      <Card className="shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Invoice Presentation & Template Layouts
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          {/* Multi-Select Invoice Template Layout */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium text-foreground">
                Invoice template layout(s)
              </Label>
              <span className="text-xs text-muted-foreground">
                Multi-select enabled
              </span>
            </div>
            <MultiSelect
              options={TEMPLATE_OPTIONS}
              value={selectedTemplates}
              onChange={handleTemplatesChange}
              placeholder="Select template layouts..."
              searchable={false}
              className="w-full"
            />
          </div>

          {/* Conditional layout fields: POS Thermal Receipt */}
          {isPosActive && (
            <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5 flex flex-col gap-2">
              <span className="text-xs font-semibold text-foreground">
                POS Thermal Settings
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <Label
                    htmlFor="pos-header"
                    className="text-xs text-muted-foreground"
                  >
                    Receipt short name
                  </Label>
                  <Input
                    id="pos-header"
                    placeholder="e.g. BRG-6204"
                    value={data.alias || ""}
                    onChange={(e) =>
                      dispatch({
                        type: "SET_FIELD",
                        field: "alias",
                        value: e.target.value || null,
                      })
                    }
                    className="h-7 text-xs"
                  />
                </div>
                <div className="flex items-center justify-between pt-3">
                  <Label
                    htmlFor="pos-barcode"
                    className="text-xs text-foreground"
                  >
                    Print barcode on roll
                  </Label>
                  <Switch
                    id="pos-barcode"
                    checked={Boolean(data.barcode)}
                    onCheckedChange={(checked) => {
                      if (!checked) {
                        dispatch({
                          type: "SET_FIELD",
                          field: "barcode",
                          value: null,
                        });
                      }
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Conditional layout fields: Export Invoice / LUT */}
          {isExportActive && (
            <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5 flex flex-col gap-2">
              <span className="text-xs font-semibold text-foreground">
                Export / LUT Details
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <Label
                    htmlFor="export-country"
                    className="text-xs text-muted-foreground"
                  >
                    Country of origin
                  </Label>
                  <Input
                    id="export-country"
                    placeholder="IN (India)"
                    value={data.countryOfOrigin || "IN"}
                    onChange={(e) =>
                      dispatch({
                        type: "SET_FIELD",
                        field: "countryOfOrigin",
                        value: e.target.value || "IN",
                      })
                    }
                    className="h-7 text-xs"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label
                    htmlFor="export-duty"
                    className="text-xs text-muted-foreground"
                  >
                    Customs tariff duty (%)
                  </Label>
                  <NumericInput
                    id="export-duty"
                    placeholder="0.00"
                    value={data.customsTariffDuty}
                    onChange={(val) =>
                      dispatch({
                        type: "SET_FIELD",
                        field: "customsTariffDuty",
                        value: val,
                      })
                    }
                    className="h-7 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Conditional layout fields: Delivery Challan */}
          {isChallanActive && (
            <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5 flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-foreground">
                Delivery Challan Notes
              </span>
              <p className="text-xs text-muted-foreground">
                Item will be available for Goods Movement under Rule 55 of CGST
                Rules (Job work, Supply on Approval, Exhibition).
              </p>
            </div>
          )}

          {/* Sales Description */}
          <div className="flex flex-col gap-1">
            <Label
              htmlFor="item-sales-desc"
              className="text-xs font-medium text-foreground"
            >
              Sales description
            </Label>
            <Textarea
              id="item-sales-desc"
              placeholder="Description to appear on customer invoices and delivery challans..."
              value={data.salesDescription || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "salesDescription",
                  value: e.target.value || null,
                })
              }
              rows={3}
              className="resize-none text-xs"
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
