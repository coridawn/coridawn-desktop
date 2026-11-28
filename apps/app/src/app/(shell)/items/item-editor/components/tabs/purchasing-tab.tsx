"use client";

import React, { useState } from "react";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@indisoftpro/ui/components/patterns";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { PlusIcon, TrashIcon } from "@indisoftpro/ui/components/ui/icons";
import { validateDefaultTransactionUnits } from "@indisoftpro/contracts";
import { useItemEditor } from "../../context/item-context";

export function PurchasingTab() {
  const { state, dispatch, bundle } = useItemEditor();
  const { data } = state;

  const baseUnitObj = React.useMemo(
    () => bundle.units.find((u) => u.id === data.unitId),
    [bundle.units, data.unitId],
  );
  const baseUnitLabel =
    baseUnitObj?.symbol || baseUnitObj?.name || "Base unit";
  const purchaseUnitOptions = React.useMemo(() => {
    const opts: Array<{ id: string; label: string }> = [];
    if (data.unitId) {
      opts.push({ id: data.unitId, label: `${baseUnitLabel} (Base unit)` });
    }
    for (const conv of data.unitConversions ?? []) {
      const role = conv.role ?? "both";
      if (role !== "both" && role !== "purchase") continue;
      if (!conv.altUnitId || conv.altUnitId === data.unitId) continue;
      const u = bundle.units.find((unitOpt) => unitOpt.id === conv.altUnitId);
      const sym = u?.symbol || u?.name;
      if (sym && !opts.some((o) => o.id === conv.altUnitId)) {
        opts.push({ id: conv.altUnitId, label: `${sym} (1 = ${conv.factor} ${baseUnitLabel})` });
      }
    }
    return opts;
  }, [baseUnitLabel, bundle.units, data.unitConversions, data.unitId]);
  const purchaseUnitCheck = validateDefaultTransactionUnits({
    baseUnitId: data.unitId ?? null,
    conversions: data.unitConversions ?? [],
    defaultPurchaseUnitId: data.defaultPurchaseUnitId ?? null,
    defaultSalesUnitId: data.defaultSalesUnitId ?? null,
  });

  const [newSupplierPartyId, setNewSupplierPartyId] = useState("");
  const [newPartNumber, setNewPartNumber] = useState("");
  const [newLeadTime, setNewLeadTime] = useState("");
  const [newCost, setNewCost] = useState("");

  const handleAddSupplier = () => {
    if (!newSupplierPartyId) return;
    const sup = bundle.suppliers.find((s) => s.id === newSupplierPartyId);
    dispatch({
      type: "ADD_SUPPLIER",
      supplier: {
        supplierPartyId: newSupplierPartyId,
        supplierName: sup?.name,
        supplierPartNumber: newPartNumber.trim() || null,
        leadTimeDays: newLeadTime ? Number(newLeadTime) : null,
        purchaseCost: newCost.trim() || null,
        isPreferred: data.suppliers.length === 0,
      },
    });
    setNewSupplierPartyId("");
    setNewPartNumber("");
    setNewLeadTime("");
    setNewCost("");
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 @3xl/main:grid-cols-2">
        {/* Preferred Supplier & Lead Time */}
        <Card className="shadow-(--p-shadow-100)">
          <CardHeader className="p-3.5 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Default Vendor Settings
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-preferred-supplier"
                className="text-xs font-medium"
              >
                Preferred supplier
              </Label>
              <Select
                value={data.preferredSupplierId || "__none__"}
                items={[
                  { value: "__none__", label: "(None selected)" },
                  ...bundle.suppliers.map((s) => ({
                    value: s.id,
                    label: s.name,
                  })),
                ]}
                onValueChange={(next) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "preferredSupplierId",
                    value: !next || next === "__none__" ? null : String(next),
                  })
                }
              >
                <SelectTrigger id="item-preferred-supplier" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="__none__">(None selected)</SelectItem>
                  {bundle.suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1">
                <Label htmlFor="item-sup-part" className="text-xs font-medium">
                  Supplier part #
                </Label>
                <Input
                  id="item-sup-part"
                  placeholder="e.g. VEND-SKU-99"
                  value={data.supplierPartNumber || ""}
                  onChange={(e) =>
                    dispatch({
                      type: "SET_FIELD",
                      field: "supplierPartNumber",
                      value: e.target.value || null,
                    })
                  }
                  className="h-8 text-xs"
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="item-lead-time" className="text-xs font-medium">
                  Lead time (Days)
                </Label>
                <Input
                  id="item-lead-time"
                  type="number"
                  min={0}
                  placeholder="e.g. 7"
                  value={data.leadTimeDays ?? ""}
                  onChange={(e) =>
                    dispatch({
                      type: "SET_FIELD",
                      field: "leadTimeDays",
                      value: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-default-purchase-unit"
                className="text-xs font-medium"
              >
                Default purchase unit
              </Label>
              <Select
                value={
                  data.defaultPurchaseUnitId ?? data.unitId ?? "__base__"
                }
                onValueChange={(v) => {
                  if (!v || v === data.unitId || v === "__base__") {
                    dispatch({
                      type: "SET_FIELD",
                      field: "defaultPurchaseUnitId",
                      value: null,
                    });
                    dispatch({
                      type: "SET_FIELD",
                      field: "defaultPurchaseUnit",
                      value: baseUnitLabel || null,
                    });
                    return;
                  }
                  const chosen = bundle.units.find((u) => u.id === v);
                  dispatch({
                    type: "SET_FIELD",
                    field: "defaultPurchaseUnitId",
                    value: v,
                  });
                  dispatch({
                    type: "SET_FIELD",
                    field: "defaultPurchaseUnit",
                    value: chosen?.symbol ?? chosen?.name ?? null,
                  });
                }}
              >
                <SelectTrigger id="item-default-purchase-unit" size="sm">
                  <SelectValue>
                    {purchaseUnitOptions.find(
                      (o) => o.id === (data.defaultPurchaseUnitId ?? data.unitId),
                    )?.label ?? `${baseUnitLabel} (Base unit)`}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {purchaseUnitOptions.length > 0 ? (
                    purchaseUnitOptions.map((opt) => (
                      <SelectItem key={opt.id} value={opt.id}>
                        {opt.label}
                      </SelectItem>
                    ))
                  ) : (
                    <SelectItem value="__base__">{baseUnitLabel}</SelectItem>
                  )}
                </SelectPopup>
              </Select>
              {purchaseUnitCheck.errors.defaultPurchaseUnitId && (
                <p className="text-xs text-destructive">
                  {purchaseUnitCheck.errors.defaultPurchaseUnitId}
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Purchase Description */}
        <Card className="shadow-(--p-shadow-100)">
          <CardHeader className="p-3.5 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Purchase Orders
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-purchase-desc"
                className="text-xs font-medium"
              >
                Purchase description
              </Label>
              <Textarea
                id="item-purchase-desc"
                placeholder="Description to appear on purchase orders sent to vendors..."
                value={data.purchaseDescription || ""}
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "purchaseDescription",
                    value: e.target.value || null,
                  })
                }
                rows={4}
                className="resize-none text-xs"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Multi-Supplier Sourcing Table */}
      <Card className="shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Multi-Supplier Sourcing & Lead Times
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-3.5 pt-0">
          <div className="overflow-x-auto rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow className="h-8 text-xs">
                  <TableHead className="w-[200px]">Supplier</TableHead>
                  <TableHead>Part #</TableHead>
                  <TableHead>Lead Time (Days)</TableHead>
                  <TableHead>Cost (₹)</TableHead>
                  <TableHead className="w-[90px]">Preferred</TableHead>
                  <TableHead className="w-[50px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.suppliers.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="h-16 text-center text-xs text-muted-foreground"
                    >
                      No secondary suppliers recorded. Add suppliers below.
                    </TableCell>
                  </TableRow>
                ) : (
                  data.suppliers.map((s, idx) => (
                    <TableRow key={idx} className="h-9 text-xs">
                      <TableCell className="font-medium">
                        {s.supplierName ||
                          bundle.suppliers.find(
                            (b) => b.id === s.supplierPartyId,
                          )?.name ||
                          "Vendor"}
                      </TableCell>
                      <TableCell className="text-xs">
                        {s.supplierPartNumber || "—"}
                      </TableCell>
                      <TableCell>
                        {s.leadTimeDays ? `${s.leadTimeDays}d` : "—"}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {s.purchaseCost ? `₹${s.purchaseCost}` : "—"}
                      </TableCell>
                      <TableCell>
                        <Checkbox
                          checked={s.isPreferred}
                          onCheckedChange={(checked) =>
                            dispatch({
                              type: "UPDATE_SUPPLIER",
                              index: idx,
                              supplier: { isPreferred: checked === true },
                            })
                          }
                          aria-label="Preferred supplier"
                        />
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="tertiary"
                          size="sm"
                          onClick={() =>
                            dispatch({ type: "REMOVE_SUPPLIER", index: idx })
                          }
                          className="size-7 p-0 text-muted-foreground hover:text-destructive"
                        >
                          <TrashIcon className="size-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* Quick-add row */}
          <div className="grid grid-cols-1 items-end gap-2 rounded-md bg-muted/40 p-2 sm:grid-cols-5">
            <div className="flex flex-col gap-1 sm:col-span-2">
              <Label className="text-xs">Select vendor</Label>
              <Select
                value={newSupplierPartyId || "__none__"}
                items={[
                  { value: "__none__", label: "Select vendor..." },
                  ...bundle.suppliers.map((s) => ({
                    value: s.id,
                    label: s.name,
                  })),
                ]}
                onValueChange={(next) =>
                  setNewSupplierPartyId(
                    !next || next === "__none__" ? "" : String(next),
                  )
                }
              >
                <SelectTrigger size="xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="__none__">Select vendor...</SelectItem>
                  {bundle.suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Vendor Part #</Label>
              <Input
                placeholder="SKU"
                value={newPartNumber}
                onChange={(e) => setNewPartNumber(e.target.value)}
                className="h-7 text-xs"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Lead Days / Cost</Label>
              <div className="flex gap-1">
                <Input
                  type="number"
                  placeholder="Days"
                  value={newLeadTime}
                  onChange={(e) => setNewLeadTime(e.target.value)}
                  className="h-7 w-16 text-xs"
                />
                <Input
                  type="number"
                  step="0.01"
                  placeholder="₹ Cost"
                  value={newCost}
                  onChange={(e) => setNewCost(e.target.value)}
                  className="h-7 text-xs"
                />
              </div>
            </div>
            <div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddSupplier}
                disabled={!newSupplierPartyId}
                className="h-7 w-full gap-1 text-xs"
              >
                <PlusIcon className="size-3" />
                <span>Add vendor</span>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
