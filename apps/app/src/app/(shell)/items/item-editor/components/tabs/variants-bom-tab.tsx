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
import { useItemEditor } from "../../context/item-context";

export function VariantsBomTab() {
  const { state, dispatch, bundle, item } = useItemEditor();
  const { data } = state;

  const [option1Name, setOption1Name] = useState("Size");
  const [option1Values, setOption1Values] = useState("S, M, L");
  const [option2Name, setOption2Name] = useState("Color");
  const [option2Values, setOption2Values] = useState("");

  const [bomComponentId, setBomComponentId] = useState("");
  const [bomQuantity, setBomQuantity] = useState("1.0000");
  const [bomScrap, setBomScrap] = useState("0.00");
  const [bomNotes, setBomNotes] = useState("");
  const [bomError, setBomError] = useState<string | null>(null);

  const handleGenerateVariants = () => {
    const vals1 = option1Values
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    const vals2 = option2Values
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);

    if (vals1.length === 0) return;

    const generated = [];

    if (vals2.length > 0) {
      for (const v1 of vals1) {
        for (const v2 of vals2) {
          const title = `${v1} / ${v2}`;
          generated.push({
            title,
            optionValues: {
              [option1Name.trim() || "Option 1"]: v1,
              [option2Name.trim() || "Option 2"]: v2,
            },
            sku: data.alias ? `${data.alias}-${v1}-${v2}` : null,
            barcode: null,
            sellingPrice: data.sellingPrice || null,
            buyingPrice: data.buyingPrice || null,
            openingQuantity: "0.0000",
            isActive: true,
          });
        }
      }
    } else {
      for (const v1 of vals1) {
        const title = v1;
        generated.push({
          title,
          optionValues: { [option1Name.trim() || "Option 1"]: v1 },
          sku: data.alias ? `${data.alias}-${v1}` : null,
          barcode: null,
          sellingPrice: data.sellingPrice || null,
          buyingPrice: data.buyingPrice || null,
          openingQuantity: "0.0000",
          isActive: true,
        });
      }
    }

    dispatch({ type: "SET_VARIANTS", variants: generated });
  };

  const handleAddBomLine = () => {
    if (!bomComponentId) return;
    if (item && bomComponentId === item.id) {
      setBomError(
        "A Bill of Materials cannot reference this item as its own component.",
      );
      return;
    }
    setBomError(null);
    const comp = bundle.items.find((i) => i.id === bomComponentId);
    dispatch({
      type: "ADD_BOM_LINE",
      line: {
        componentItemId: bomComponentId,
        componentItemName: comp?.name,
        quantity: bomQuantity || "1.0000",
        scrapPercent: bomScrap || "0.00",
        unitName: comp?.unitSymbol || comp?.unitName || "Nos",
        notes: bomNotes.trim() || null,
      },
    });
    setBomComponentId("");
    setBomQuantity("1.0000");
    setBomScrap("0.00");
    setBomNotes("");
  };

  return (
    <div className="flex flex-col gap-5">
      <FormCard id="card-variants-matrix">
        <FormCardHeader
          title="Product Variants"
          description="Generate SKU combinations by size, color, or finish."
        />
        <FormCardBody className="flex flex-col gap-4 p-0">
          <div className="bg-surface-secondary/60 p-card-pad">
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="grid grid-cols-3 gap-2">
                  <FormField id="variant-opt1-name" label="Option 1">
                    <Input
                      id="variant-opt1-name"
                      size="sm"
                      placeholder="Size"
                      value={option1Name}
                      onChange={(e) => setOption1Name(e.target.value)}
                    />
                  </FormField>
                  <div className="col-span-2">
                    <FormField id="variant-opt1-values" label="Values">
                      <Input
                        id="variant-opt1-values"
                        size="sm"
                        placeholder="S, M, L, XL"
                        value={option1Values}
                        onChange={(e) => setOption1Values(e.target.value)}
                      />
                    </FormField>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <FormField id="variant-opt2-name" label="Option 2">
                    <Input
                      id="variant-opt2-name"
                      size="sm"
                      placeholder="Color"
                      value={option2Name}
                      onChange={(e) => setOption2Name(e.target.value)}
                    />
                  </FormField>
                  <div className="col-span-2">
                    <FormField id="variant-opt2-values" label="Values">
                      <Input
                        id="variant-opt2-values"
                        size="sm"
                        placeholder="Red, Blue, Black"
                        value={option2Values}
                        onChange={(e) => setOption2Values(e.target.value)}
                      />
                    </FormField>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleGenerateVariants}
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                  <span>Generate matrix</span>
                </Button>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto border-t border-border-subdued">
            <Table borderless>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                    #
                  </TableHead>
                  <TableHead>Variant</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead>Selling price (₹)</TableHead>
                  <TableHead>Buying price (₹)</TableHead>
                  <TableHead>Opening qty</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.variants.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      className="py-8 text-center text-sm text-muted-foreground"
                    >
                      No variants created yet. Single-SKU item.
                    </TableCell>
                  </TableRow>
                ) : (
                  data.variants.map((v, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="font-medium">{v.title}</TableCell>
                      <TableCell>
                        <Input
                          size="sm"
                          aria-label={`${v.title} SKU`}
                          value={v.sku || ""}
                          onChange={(e) =>
                            dispatch({
                              type: "UPDATE_VARIANT",
                              index: idx,
                              variant: { sku: e.target.value || null },
                            })
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <CurrencyInput
                          size="sm"
                          aria-label={`${v.title} selling price`}
                          value={v.sellingPrice || ""}
                          onChange={(val) =>
                            dispatch({
                              type: "UPDATE_VARIANT",
                              index: idx,
                              variant: { sellingPrice: val || null },
                            })
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <CurrencyInput
                          size="sm"
                          aria-label={`${v.title} buying price`}
                          value={v.buyingPrice || ""}
                          onChange={(val) =>
                            dispatch({
                              type: "UPDATE_VARIANT",
                              index: idx,
                              variant: { buyingPrice: val || null },
                            })
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <NumericInput
                          size="sm"
                          aria-label={`${v.title} opening quantity`}
                          value={v.openingQuantity || "0.0000"}
                          onChange={(val) =>
                            dispatch({
                              type: "UPDATE_VARIANT",
                              index: idx,
                              variant: {
                                openingQuantity: val || "0.0000",
                              },
                            })
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Checkbox
                          checked={v.isActive}
                          onCheckedChange={(checked) =>
                            dispatch({
                              type: "UPDATE_VARIANT",
                              index: idx,
                              variant: { isActive: checked === true },
                            })
                          }
                          aria-label={`${v.title} active`}
                        />
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="tertiary"
                          size="icon-sm"
                          aria-label={`Remove variant ${v.title}`}
                          onClick={() =>
                            dispatch({ type: "REMOVE_VARIANT", index: idx })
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
        </FormCardBody>
      </FormCard>

      <FormCard id="card-bom">
        <FormCardHeader
          title="Bill of Materials (BOM)"
          description="Raw materials and sub-assemblies consumed to manufacture one unit."
        />
        <FormCardBody className="flex flex-col gap-0 p-0">
          <div className="overflow-x-auto">
            <Table borderless>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                    #
                  </TableHead>
                  <TableHead>Component</TableHead>
                  <TableHead>Quantity</TableHead>
                  <TableHead>Scrap %</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.bomComponents.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="py-8 text-center text-sm text-muted-foreground"
                    >
                      No BOM components added yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  data.bomComponents.map((b, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="font-medium">
                        {b.componentItemName ||
                          bundle.items.find((i) => i.id === b.componentItemId)
                            ?.name ||
                          "Component"}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {b.quantity}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {b.scrapPercent}%
                      </TableCell>
                      <TableCell>{b.unitName || "Nos"}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {b.notes || "-"}
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="tertiary"
                          size="icon-sm"
                          aria-label={`Remove component ${b.componentItemName || idx + 1}`}
                          onClick={() =>
                            dispatch({ type: "REMOVE_BOM_LINE", index: idx })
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
                <FormField
                  id="bom-add-component"
                  label="Component item"
                  error={bomError ?? undefined}
                >
                  <Select
                    value={bomComponentId || "__none__"}
                    items={[
                      { value: "__none__", label: "Select component..." },
                      ...bundle.items
                        .filter((i) => !item || i.id !== item.id)
                        .map((i) => ({ value: i.id, label: i.name })),
                    ]}
                    onValueChange={(next) => {
                      setBomError(null);
                      setBomComponentId(
                        !next || next === "__none__" ? "" : String(next),
                      );
                    }}
                  >
                    <SelectTrigger id="bom-add-component" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      <SelectItem value="__none__">
                        Select component...
                      </SelectItem>
                      {bundle.items
                        .filter((i) => !item || i.id !== item.id)
                        .map((i) => (
                          <SelectItem key={i.id} value={i.id}>
                            {i.name}
                          </SelectItem>
                        ))}
                    </SelectPopup>
                  </Select>
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <FormField id="bom-add-qty" label="Qty required">
                  <NumericInput
                    id="bom-add-qty"
                    size="sm"
                    placeholder="1.0000"
                    value={bomQuantity}
                    onChange={(val) => setBomQuantity(val ?? "")}
                  />
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <FormField id="bom-add-scrap" label="Scrap %">
                  <NumericInput
                    id="bom-add-scrap"
                    size="sm"
                    maxDecimals={2}
                    placeholder="0.00"
                    value={bomScrap}
                    onChange={(val) => setBomScrap(val ?? "")}
                  />
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <FormField id="bom-add-notes" label="Notes">
                  <Input
                    id="bom-add-notes"
                    size="sm"
                    placeholder="Optional"
                    value={bomNotes}
                    onChange={(e) => setBomNotes(e.target.value)}
                  />
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleAddBomLine}
                  disabled={!bomComponentId}
                  className="w-full"
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                  <span>Add item</span>
                </Button>
              </div>
            </div>
          </div>
        </FormCardBody>
      </FormCard>
    </div>
  );
}
