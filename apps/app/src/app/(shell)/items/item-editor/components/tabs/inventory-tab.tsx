"use client";

import React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/patterns";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { NumericInput } from "@indisoftpro/ui/components/patterns/numeric-input";
import { useItemEditor } from "../../context/item-context";

export function InventoryTab() {
  const { state, dispatch } = useItemEditor();
  const { data } = state;

  return (
    <div className="grid grid-cols-1 gap-4 @3xl/main:grid-cols-2">
      {/* Reorder and Limits */}
      <Card className="shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Stock Reorder & Valuation
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-reorder-level"
                className="text-xs font-medium"
              >
                Reorder level
              </Label>
              <NumericInput
                id="item-reorder-level"
                placeholder="e.g. 50.0000"
                value={data.reorderLevel}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "reorderLevel",
                    value: val,
                  })
                }
                className="h-8 text-xs"
              />
              <span className="text-xs text-muted-foreground">
                Triggers purchase reorder warning
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="item-moq" className="text-xs font-medium">
                Minimum order qty
              </Label>
              <NumericInput
                id="item-moq"
                placeholder="e.g. 10.0000"
                value={data.minimumOrderQty}
                onChange={(val) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "minimumOrderQty",
                    value: val,
                  })
                }
                className="h-8 text-xs"
              />
              <span className="text-xs text-muted-foreground">
                Minimum purchase batch
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 pt-2 border-t border-border/40">
            <Label className="text-xs font-medium">Valuation method</Label>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-semibold text-xs">
                Weighted-Average Cost (AVCO)
              </Badge>
              <span className="text-xs text-muted-foreground">
                Authoritative perpetual method per AS-2 / Ind AS 2
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tracking and Negative Stock Flags */}
      <Card className="shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Inventory Controls & Traceability
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 p-3.5 pt-0">
          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <Label className="text-xs font-medium">
                Allow negative stock
              </Label>
              <span className="text-xs text-muted-foreground">
                Allow voucher posting even when godown balance reaches 0
              </span>
            </div>
            <Switch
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

          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <Label className="text-xs font-medium">
                Sell when out of stock
              </Label>
              <span className="text-xs text-muted-foreground">
                Permit online checkout / back-orders when inventory is exhausted
              </span>
            </div>
            <Switch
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

          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <Label className="text-xs font-medium">Batch-wise tracking</Label>
              <span className="text-xs text-muted-foreground">
                Track manufacturing batch numbers, manufacturing dates, and
                shelf-life expiry
              </span>
            </div>
            <Switch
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

          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <Label className="text-xs font-medium">
                Serial / IMEI tracking
              </Label>
              <span className="text-xs text-muted-foreground">
                Mandate individual unique serial numbers or IMEI tags on stock
                inward/outward
              </span>
            </div>
            <Switch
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
        </CardContent>
      </Card>
    </div>
  );
}
