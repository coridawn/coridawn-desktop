"use client";

import React from "react";
import { NumericInput } from "@coridawn/ui/components/patterns/numeric-input";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { FormField } from "@coridawn/ui/components/ui/field";
import {
  FormCard,
  FormCardBody,
  FormCardHeader,
} from "@coridawn/ui/components/ui/form-card";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import { HsnSacCombobox } from "@/components/patterns/hsn-sac-combobox";
import { useItemEditor } from "../../context/item-context";
import type { ExtendedItemItcEligibility } from "../../state/types";
import { ITEM_ITC_OPTIONS } from "../item-controlling-card";

const TAXABILITY_OPTIONS = [
  { value: "taxable", label: "Taxable (Standard GST applied)" },
  { value: "exempt", label: "Exempt (Notification under Sec 11)" },
  { value: "nil_rated", label: "Nil Rated (0% rated commodities)" },
  {
    value: "non_gst",
    label: "Non-GST (Alcohol, petroleum crude, electricity)",
  },
];

const SUPPLY_TYPE_OPTIONS = [
  { value: "goods", label: "Goods (HSN Code)" },
  { value: "services", label: "Services (SAC Code)" },
];

const ITC_OPTIONS = ITEM_ITC_OPTIONS;

export function TaxTab() {
  const { state, dispatch, bundle } = useItemEditor();
  const { data, extendedControlling } = state;
  const unitHint =
    bundle.units.find((u) => u.id === data.unitId)?.symbol ??
    bundle.units.find((u) => u.id === data.unitId)?.name ??
    undefined;
  const groupHint =
    bundle.groups.find((g) => g.id === data.stockGroupId)?.name ?? undefined;
  const categoryHint =
    bundle.categories.find((c) => c.id === data.stockCategoryId)?.name ??
    undefined;

  return (
    <div className="grid grid-cols-1 gap-5 @3xl/main:grid-cols-2">
      <FormCard id="card-gst-classification">
        <FormCardHeader
          title="GST Classification & Taxability"
          description="HSN/SAC classification, supply type, and compensation cess."
          badge={
            <Badge variant="info-light">
              {data.gstRate ? `${data.gstRate}% GST` : "Rate unset"}
            </Badge>
          }
        />
        <FormCardBody className="flex flex-col gap-4">
          <FormField id="tax-tab-hsn" label="HSN / SAC code">
            <HsnSacCombobox
              id="tax-tab-hsn"
              value={data.hsnSac || ""}
              suggestedCodes={state.suggestions.slice(0, 3).map((s) => s.code)}
              contextHint={{
                title: data.name,
                description: data.description,
                unitHint,
                groupHint,
                categoryHint,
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
                dispatch({
                  type: "SET_FIELD",
                  field: "gstRate",
                  value: String(Number(entry.gstRate)),
                });
              }}
            />
          </FormField>

          <FormField
            id="item-taxability"
            label="Taxability status"
            hint="Synced with Basic Details"
          >
            <Select
              value={data.taxability}
              items={TAXABILITY_OPTIONS}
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
                id="item-taxability"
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
                {TAXABILITY_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </FormField>

          <FormField
            id="item-supply-type"
            label="GST supply type"
            hint="Determines whether HSN or SAC applies"
          >
            <Select
              value={data.gstSupplyType}
              items={SUPPLY_TYPE_OPTIONS}
              onValueChange={(next) => {
                if (next) {
                  dispatch({
                    type: "SET_FIELD",
                    field: "gstSupplyType",
                    value: next as "goods" | "services",
                  });
                }
              }}
            >
              <SelectTrigger
                id="item-supply-type"
                dot={data.gstSupplyType === "goods" ? "info" : "neutral"}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {SUPPLY_TYPE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </FormField>

          <FormField
            id="item-cess-rate"
            label="Compensation Cess rate (%)"
            hint="Applied on notified items like aerated beverages, automobiles, or coal."
          >
            <NumericInput
              id="item-cess-rate"
              placeholder="0.00"
              value={data.cessRate}
              suffix="%"
              onChange={(val) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "cessRate",
                  value: val || "0.00",
                })
              }
            />
          </FormField>
        </FormCardBody>
      </FormCard>

      <FormCard id="card-itc-rules">
        <FormCardHeader
          title="ITC & Special Provisions"
          description="Reverse charge liability and Input Tax Credit eligibility."
        />
        <FormCardBody className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <Label
                htmlFor="tax-tab-inclusive"
                className="text-sm font-medium text-foreground"
              >
                Tax-inclusive pricing
              </Label>
              <span className="text-xs text-muted-foreground">
                Selling price already includes GST
              </span>
            </div>
            <Switch
              id="tax-tab-inclusive"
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

          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <Label
                htmlFor="tax-tab-rcm"
                className="text-sm font-medium text-foreground"
              >
                Reverse charge applicable
              </Label>
              <span className="text-xs text-muted-foreground">
                Buyer pays GST under Section 9(3) or 9(4)
              </span>
            </div>
            <Switch
              id="tax-tab-rcm"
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

          <div className="border-t border-border-subdued pt-4">
            <FormField
              id="item-itc"
              label="Input Tax Credit (ITC) eligibility"
              hint="Sec 16 & Sec 17(5) rules for blocked credits like vehicles or food."
            >
              <Select
                value={extendedControlling.itcEligibility}
                items={ITC_OPTIONS}
                onValueChange={(next) => {
                  if (next) {
                    dispatch({
                      type: "SET_EXTENDED_CONTROLLING",
                      patch: {
                        itcEligibility: next as ExtendedItemItcEligibility,
                      },
                    });
                  }
                }}
              >
                <SelectTrigger
                  id="item-itc"
                  dot={
                    extendedControlling.itcEligibility === "eligible" ||
                    extendedControlling.itcEligibility === "capital_goods" ||
                    extendedControlling.itcEligibility === "input_services"
                      ? "success"
                      : "danger"
                  }
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {ITC_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </FormField>
          </div>
        </FormCardBody>
      </FormCard>
    </div>
  );
}
