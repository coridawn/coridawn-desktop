"use client";

import React, { useState } from "react";
import { CurrencyInput } from "@coridawn/ui/components/patterns/currency-input";
import { NumericInput } from "@coridawn/ui/components/patterns/numeric-input";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { FormField } from "@coridawn/ui/components/ui/field";
import {
  FormCard,
  FormCardBody,
  FormCardHeader,
} from "@coridawn/ui/components/ui/form-card";
import { PlusIcon, TrashIcon } from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { validateDefaultTransactionUnits } from "@coridawn/contracts";
import { useItemEditor } from "../../context/item-context";

export function PurchasingTab() {
  const { state, dispatch, bundle } = useItemEditor();
  const { data } = state;

  const baseUnitObj = React.useMemo(
    () => bundle.units.find((u) => u.id === data.unitId),
    [bundle.units, data.unitId],
  );
  const baseUnitLabel = baseUnitObj?.symbol || baseUnitObj?.name || "Base unit";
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
        opts.push({
          id: conv.altUnitId,
          label: `${sym} (1 = ${conv.factor} ${baseUnitLabel})`,
        });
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
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-5 @3xl/main:grid-cols-2">
        <FormCard id="card-default-vendor">
          <FormCardHeader
            title="Default Vendor Settings"
            description="Choose your primary supplier, SKU, and lead time."
          />
          <FormCardBody className="@container/card flex flex-col gap-4">
            <FormField id="item-preferred-supplier" label="Preferred supplier">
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
                <SelectTrigger id="item-preferred-supplier">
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
            </FormField>

            <div className="grid grid-cols-1 gap-3.5 @[20rem]/card:grid-cols-2">
              <FormField id="item-sup-part" label="Supplier part #">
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
                />
              </FormField>

              <FormField id="item-lead-time" label="Lead time (Days)">
                <NumericInput
                  id="item-lead-time"
                  placeholder="e.g. 7"
                  maxDecimals={0}
                  value={
                    data.leadTimeDays !== null &&
                    data.leadTimeDays !== undefined
                      ? String(data.leadTimeDays)
                      : ""
                  }
                  onChange={(val) => {
                    const trimmed = (val ?? "").trim();
                    const parsed = trimmed ? Number.parseInt(trimmed, 10) : NaN;
                    dispatch({
                      type: "SET_FIELD",
                      field: "leadTimeDays",
                      value:
                        Number.isFinite(parsed) && parsed >= 0 ? parsed : null,
                    });
                  }}
                />
              </FormField>
            </div>

            <FormField
              id="item-default-purchase-unit"
              label="Default purchase unit"
              error={purchaseUnitCheck.errors.defaultPurchaseUnitId}
            >
              <Select
                value={data.defaultPurchaseUnitId ?? data.unitId ?? "__base__"}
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
                <SelectTrigger id="item-default-purchase-unit">
                  <SelectValue>
                    {purchaseUnitOptions.find(
                      (o) =>
                        o.id === (data.defaultPurchaseUnitId ?? data.unitId),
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
            </FormField>
          </FormCardBody>
        </FormCard>

        <FormCard id="card-purchase-orders">
          <FormCardHeader
            title="Purchase Orders"
            description="Text printed on purchase orders sent to suppliers."
          />
          <FormCardBody className="flex flex-col gap-4">
            <FormField id="item-purchase-desc" label="Purchase description">
              <Textarea
                id="item-purchase-desc"
                placeholder="Specifications, grade, or packaging notes for vendors..."
                value={data.purchaseDescription || ""}
                onChange={(e) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "purchaseDescription",
                    value: e.target.value || null,
                  })
                }
                rows={5}
                className="resize-none"
              />
            </FormField>
          </FormCardBody>
        </FormCard>
      </div>

      <FormCard id="card-multi-supplier">
        <FormCardHeader
          title="Multi-Supplier Sourcing"
          description="Compare alternate vendors, lead times, and agreed purchase rates."
        />
        <FormCardBody className="flex flex-col gap-4 p-0">
          <div className="overflow-x-auto">
            <Table borderless>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                    #
                  </TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Part #</TableHead>
                  <TableHead>Lead time</TableHead>
                  <TableHead>Cost (₹)</TableHead>
                  <TableHead>Preferred</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.suppliers.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="py-8 text-center text-sm text-muted-foreground"
                    >
                      No alternate suppliers added yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  data.suppliers.map((s, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="font-medium">
                        {s.supplierName ||
                          bundle.suppliers.find(
                            (b) => b.id === s.supplierPartyId,
                          )?.name ||
                          "Vendor"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {s.supplierPartNumber || "-"}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {s.leadTimeDays ? `${s.leadTimeDays}d` : "-"}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {s.purchaseCost ? `₹${s.purchaseCost}` : "-"}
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
                          aria-label={`Set ${s.supplierName || "vendor"} as preferred`}
                        />
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="tertiary"
                          size="icon-sm"
                          aria-label={`Remove ${s.supplierName || "vendor"}`}
                          onClick={() =>
                            dispatch({ type: "REMOVE_SUPPLIER", index: idx })
                          }
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <TrashIcon className="size-4" aria-hidden="true" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <div className="border-t border-border-subdued bg-surface-secondary/50 p-card-pad">
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <FormField id="add-supplier-vendor" label="Vendor">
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
                    <SelectTrigger id="add-supplier-vendor" size="sm">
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
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <FormField id="add-supplier-part" label="Vendor part #">
                  <Input
                    id="add-supplier-part"
                    size="sm"
                    placeholder="SKU"
                    value={newPartNumber}
                    onChange={(e) => setNewPartNumber(e.target.value)}
                  />
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <FormField id="add-supplier-lead" label="Lead days">
                  <NumericInput
                    id="add-supplier-lead"
                    size="sm"
                    maxDecimals={0}
                    placeholder="Days"
                    value={newLeadTime}
                    onChange={(val) => setNewLeadTime(val ?? "")}
                  />
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <FormField id="add-supplier-cost" label="Rate (₹)">
                  <CurrencyInput
                    id="add-supplier-cost"
                    size="sm"
                    placeholder="0.00"
                    value={newCost}
                    onChange={(val) => setNewCost(val ?? "")}
                  />
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleAddSupplier}
                  disabled={!newSupplierPartyId}
                  className="w-full"
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                  <span>Add vendor</span>
                </Button>
              </div>
            </div>
          </div>
        </FormCardBody>
      </FormCard>
    </div>
  );
}
