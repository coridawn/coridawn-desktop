"use client";

import React from "react";
import { FormField } from "@coridawn/ui/components/ui/field";
import {
  FormCard,
  FormCardBody,
  FormCardHeader,
} from "@coridawn/ui/components/ui/form-card";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  MultiSelect,
  type MultiSelectOption,
} from "@coridawn/ui/components/ui/multi-select";
import { NumericInput } from "@coridawn/ui/components/patterns/numeric-input";
import { validateDefaultTransactionUnits } from "@coridawn/contracts";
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
    meta: "Includes foreign currency, port, shipping bill, and LUT ref",
  },
  {
    value: "delivery_challan",
    label: "Delivery Challan",
    meta: "Movement without tax liability, job work, or sample",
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
  const baseUnitLabel = baseUnitObj?.symbol || baseUnitObj?.name || "Base unit";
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
    <div className="grid grid-cols-1 gap-5 @3xl/main:grid-cols-2">
      <FormCard id="card-sales-limits">
        <FormCardHeader
          title="Sales & Order Limits"
          description="Set default billing quantities, unit, and salesperson."
        />
        <FormCardBody className="@container/card flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3.5 @[20rem]/card:grid-cols-2">
            <FormField id="item-min-sales-qty" label="Min sales quantity">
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
              />
            </FormField>

            <FormField id="item-max-sales-qty" label="Max sales quantity">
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
              />
            </FormField>
          </div>

          <FormField
            id="item-default-sales-unit"
            label="Default sales unit"
            error={salesUnitCheck.errors.defaultSalesUnitId}
          >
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
              <SelectTrigger id="item-default-sales-unit">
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
          </FormField>

          <FormField id="item-salesperson" label="Assigned salesperson">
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
              <SelectTrigger id="item-salesperson">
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
          </FormField>
        </FormCardBody>
      </FormCard>

      <FormCard id="card-sales-templates">
        <FormCardHeader
          title="Invoice Presentation"
          description="Choose supported invoice templates and customer description."
        />
        <FormCardBody className="@container/card flex flex-col gap-4">
          <FormField
            id="item-invoice-templates"
            label="Invoice template layouts"
            hint="Select one or more print formats"
          >
            <MultiSelect
              options={TEMPLATE_OPTIONS}
              value={selectedTemplates}
              onChange={handleTemplatesChange}
              placeholder="Select template layouts..."
              searchable={false}
              className="w-full"
            />
          </FormField>

          {isPosActive && (
            <div className="flex flex-col gap-3 rounded-xl bg-surface-secondary/70 p-3.5">
              <span className="text-label font-semibold text-foreground">
                POS Thermal Settings
              </span>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField id="pos-header" label="Receipt short name">
                  <Input
                    id="pos-header"
                    size="sm"
                    placeholder="e.g. BRG-6204"
                    value={data.alias || ""}
                    onChange={(e) =>
                      dispatch({
                        type: "SET_FIELD",
                        field: "alias",
                        value: e.target.value || null,
                      })
                    }
                  />
                </FormField>
                <div className="flex items-center justify-between gap-2 pt-4">
                  <Label
                    htmlFor="pos-barcode"
                    className="text-label text-foreground"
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

          {isExportActive && (
            <div className="flex flex-col gap-3 rounded-xl bg-surface-secondary/70 p-3.5">
              <span className="text-label font-semibold text-foreground">
                Export &amp; LUT Details
              </span>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField id="export-country" label="Country of origin">
                  <Input
                    id="export-country"
                    size="sm"
                    placeholder="IN (India)"
                    value={data.countryOfOrigin || "IN"}
                    onChange={(e) =>
                      dispatch({
                        type: "SET_FIELD",
                        field: "countryOfOrigin",
                        value: e.target.value || "IN",
                      })
                    }
                  />
                </FormField>
                <FormField id="export-duty" label="Customs tariff duty (%)">
                  <NumericInput
                    id="export-duty"
                    size="sm"
                    placeholder="0.00"
                    value={data.customsTariffDuty}
                    onChange={(val) =>
                      dispatch({
                        type: "SET_FIELD",
                        field: "customsTariffDuty",
                        value: val,
                      })
                    }
                  />
                </FormField>
              </div>
            </div>
          )}

          {isChallanActive && (
            <div className="flex flex-col gap-1 rounded-xl bg-surface-secondary/70 p-3.5">
              <span className="text-label font-semibold text-foreground">
                Delivery Challan Notes
              </span>
              <p className="text-xs text-muted-foreground">
                Item can be dispatched under Rule 55 of CGST Rules for job work,
                supply on approval, or exhibitions.
              </p>
            </div>
          )}

          <FormField id="item-sales-desc" label="Sales description">
            <Textarea
              id="item-sales-desc"
              placeholder="Text shown on customer invoices and delivery challans..."
              value={data.salesDescription || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "salesDescription",
                  value: e.target.value || null,
                })
              }
              rows={3}
              className="resize-none"
            />
          </FormField>
        </FormCardBody>
      </FormCard>
    </div>
  );
}
