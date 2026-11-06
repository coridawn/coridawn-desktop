"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@indisoftpro/ui/components/ui/card";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { NumericInput } from "../numeric-input";
import { useItemEditor } from "../../context/item-context";

export function TaxTab() {
  const { state, dispatch } = useItemEditor();
  const { data } = state;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Statutory GST Classification */}
      <Card className="border-border/80 shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            GST Classification & Taxability
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3.5 p-3.5 pt-0">
          <div className="flex flex-col gap-1">
            <Label htmlFor="item-taxability" className="text-xs font-medium">
              Taxability status
            </Label>
            <select
              id="item-taxability"
              value={data.taxability}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "taxability",
                  value: e.target.value as "taxable" | "exempt" | "nil_rated" | "non_gst",
                })
              }
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="taxable">Taxable (Standard GST applied)</option>
              <option value="exempt">Exempt (Notification under Sec 11)</option>
              <option value="nil_rated">Nil Rated (0% rated commodities)</option>
              <option value="non_gst">Non-GST (Alcohol, petroleum crude, electricity)</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="item-supply-type" className="text-xs font-medium">
              GST supply type
            </Label>
            <select
              id="item-supply-type"
              value={data.gstSupplyType}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "gstSupplyType",
                  value: e.target.value as "goods" | "services",
                })
              }
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="goods">Goods (HSN Code)</option>
              <option value="services">Services (SAC Code)</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="item-cess-rate" className="text-xs font-medium">
              Compensation Cess rate (%)
            </Label>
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
              className="h-8 text-xs"
            />
            <span className="text-[10px] text-muted-foreground">
              Applied on aerated beverages, tobacco, automobiles, coal
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Rules & Eligibility */}
      <Card className="border-border/80 shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            ITC & Special Provisions
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 p-3.5 pt-0">
          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <Label className="text-xs font-medium">Tax inclusive pricing</Label>
              <span className="text-[11px] text-muted-foreground">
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

          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <Label className="text-xs font-medium">Reverse charge applicable</Label>
              <span className="text-[11px] text-muted-foreground">
                Purchaser is liable to pay GST under Section 9(3) or 9(4) (e.g. GTA, legal)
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

          <div className="flex flex-col gap-1 border-t border-border/40 pt-3">
            <Label htmlFor="item-itc" className="text-xs font-medium">
              Input Tax Credit (ITC) eligibility
            </Label>
            <select
              id="item-itc"
              value={data.itcEligibility}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "itcEligibility",
                  value: e.target.value as "eligible" | "ineligible",
                })
              }
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="eligible">Eligible for full Input Tax Credit</option>
              <option value="ineligible">Ineligible (Blocked credit under Sec 17(5))</option>
            </select>
            <span className="text-[10px] text-muted-foreground">
              Blocked items (e.g. motor vehicles, food & beverages, personal consumption)
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
