"use client";

import React from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/patterns";
import { Badge } from "@coridawn/ui/components/reui/badge";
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
import { NumericInput } from "@coridawn/ui/components/patterns/numeric-input";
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
    <div className="grid grid-cols-1 gap-4 @3xl/main:grid-cols-2">
      {/* Statutory GST Classification */}
      <Card className="shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            GST Classification & Taxability
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 p-4 pt-0">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="tax-tab-hsn" className="text-sm font-medium">
                HSN / SAC code
              </Label>
              <Badge variant="info-light">
                {data.gstRate ? `${data.gstRate}% GST` : "Rate unset"}
              </Badge>
            </div>
            <HsnSacCombobox
              id="tax-tab-hsn"
              value={data.hsnSac || ""}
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
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="item-taxability" className="text-sm font-medium">
                Taxability status
              </Label>
              <span className="text-xs text-muted-foreground">
                Synced with Overview
              </span>
            </div>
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
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="item-supply-type" className="text-sm font-medium">
                GST supply type
              </Label>
              <span className="text-xs text-muted-foreground">
                Determines HSN vs SAC
              </span>
            </div>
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
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="item-cess-rate" className="text-sm font-medium">
                Compensation Cess rate (%)
              </Label>
              <span className="text-xs text-muted-foreground">
                Optional statutory levy
              </span>
            </div>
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
            <span className="text-xs text-muted-foreground">
              Applied on aerated beverages, tobacco, automobiles, coal
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Rules & Eligibility */}
      <Card className="shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            ITC & Special Provisions
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 p-4 pt-0">
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col">
              <Label className="text-sm font-medium">
                Tax inclusive pricing
              </Label>
              <span className="text-xs text-muted-foreground">
                Item standard selling price already includes GST amount
              </span>
            </div>
            <Switch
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
            <div className="flex flex-col">
              <Label className="text-sm font-medium">
                Reverse charge applicable
              </Label>
              <span className="text-xs text-muted-foreground">
                Purchaser is liable to pay GST under Section 9(3) or 9(4) (e.g.
                GTA, legal)
              </span>
            </div>
            <Switch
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

          <div className="flex flex-col gap-1.5 border-t border-border/40 pt-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="item-itc" className="text-sm font-medium">
                Input Tax Credit (ITC) eligibility
              </Label>
              <span className="text-xs text-muted-foreground">
                Sec 16 &amp; Sec 17(5)
              </span>
            </div>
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
            <span className="text-xs text-muted-foreground">
              Blocked items (e.g. motor vehicles, food & beverages, personal
              consumption)
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
