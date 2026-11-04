"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@indisoftpro/ui/components/ui/card";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { useItemEditor } from "../../context/item-context";

export function SalesTab() {
  const { state, dispatch, bundle } = useItemEditor();
  const { data } = state;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Sales & Order Limits
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1">
              <Label htmlFor="item-min-sales-qty" className="text-xs font-medium">
                Min sales quantity
              </Label>
              <Input
                id="item-min-sales-qty"
                type="number"
                step="any"
                placeholder="1.0000"
                value={data.minSalesQty || ""}
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "minSalesQty",
                    value: e.target.value || null,
                  })
                }
                className="h-8 text-xs font-mono"
              />
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="item-max-sales-qty" className="text-xs font-medium">
                Max sales quantity
              </Label>
              <Input
                id="item-max-sales-qty"
                type="number"
                step="any"
                placeholder="Unlimited"
                value={data.maxSalesQty || ""}
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "maxSalesQty",
                    value: e.target.value || null,
                  })
                }
                className="h-8 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="item-default-sales-unit" className="text-xs font-medium">
              Default sales unit
            </Label>
            <Input
              id="item-default-sales-unit"
              placeholder="e.g. Nos, Box, Pcs"
              value={data.defaultSalesUnit || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "defaultSalesUnit",
                  value: e.target.value || null,
                })
              }
              className="h-8 text-xs"
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="item-salesperson" className="text-xs font-medium">
              Assigned salesperson
            </Label>
            <select
              id="item-salesperson"
              value={data.salespersonId || ""}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "salespersonId",
                  value: e.target.value || null,
                })
              }
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">(None assigned)</option>
              {bundle.salespersons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      <Card className="border-border/80 shadow-xs">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Invoice Presentation
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          <div className="flex flex-col gap-1">
            <Label htmlFor="item-invoice-template" className="text-xs font-medium">
              Invoice template layout
            </Label>
            <select
              id="item-invoice-template"
              value={data.invoiceTemplate || "standard"}
              onChange={(e) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "invoiceTemplate",
                  value: e.target.value,
                })
              }
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="standard">Standard Tax Invoice</option>
              <option value="detailed_gst">Detailed GST with HSN Summary</option>
              <option value="compact">Compact POS Thermal Receipt</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="item-sales-desc" className="text-xs font-medium">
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
