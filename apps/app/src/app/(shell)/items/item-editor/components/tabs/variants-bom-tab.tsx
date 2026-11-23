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
import { PlusIcon, TrashIcon } from "@indisoftpro/ui/components/ui/icons";
import { useItemEditor } from "../../context/item-context";

export function VariantsBomTab() {
  const { state, dispatch, bundle, item } = useItemEditor();
  const { data } = state;

  // Variant generator state
  const [option1Name, setOption1Name] = useState("Size");
  const [option1Values, setOption1Values] = useState("S, M, L");
  const [option2Name, setOption2Name] = useState("Color");
  const [option2Values, setOption2Values] = useState("");

  // BOM quick-add state
  const [bomComponentId, setBomComponentId] = useState("");
  const [bomQuantity, setBomQuantity] = useState("1.0000");
  const [bomScrap, setBomScrap] = useState("0.00");
  const [bomNotes, setBomNotes] = useState("");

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
              [option1Name.trim()]: v1,
              [option2Name.trim()]: v2,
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
          optionValues: { [option1Name.trim()]: v1 },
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
      alert(
        "A Bill of Materials cannot reference the item itself as a component.",
      );
      return;
    }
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
    <div className="flex flex-col gap-6">
      {/* ---------------------------------------------------------------- */}
      {/* Section 1: Item Variants Matrix                                  */}
      {/* ---------------------------------------------------------------- */}
      <Card className="shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Product Variants Matrix (SKUs, Colors, Sizes)
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3.5 p-3.5 pt-0">
          {/* Generator Inputs */}
          <div className="flex flex-col gap-2 rounded-md bg-muted/30 p-3 border border-border/50">
            <div className="text-xs font-medium text-foreground">
              Generate variants matrix
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex gap-2">
                <Input
                  placeholder="Option 1 (e.g. Size)"
                  value={option1Name}
                  onChange={(e) => setOption1Name(e.target.value)}
                  className="h-7 w-28 text-xs font-medium"
                />
                <Input
                  placeholder="Comma-separated values: S, M, L, XL"
                  value={option1Values}
                  onChange={(e) => setOption1Values(e.target.value)}
                  className="h-7 flex-1 text-xs"
                />
              </div>
              <div className="flex gap-2">
                <Input
                  placeholder="Option 2 (e.g. Color)"
                  value={option2Name}
                  onChange={(e) => setOption2Name(e.target.value)}
                  className="h-7 w-28 text-xs font-medium"
                />
                <Input
                  placeholder="Optional: Red, Blue, Black"
                  value={option2Values}
                  onChange={(e) => setOption2Values(e.target.value)}
                  className="h-7 flex-1 text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end pt-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleGenerateVariants}
                className="h-7 gap-1 text-xs"
              >
                <PlusIcon className="size-3" />
                <span>Generate matrix</span>
              </Button>
            </div>
          </div>

          {/* Variants Table */}
          <div className="overflow-x-auto rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow className="h-8 text-xs">
                  <TableHead className="w-[180px]">Variant Title</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead>Selling Price (₹)</TableHead>
                  <TableHead>Buying Price (₹)</TableHead>
                  <TableHead>Opening Qty</TableHead>
                  <TableHead className="w-[60px]">Active</TableHead>
                  <TableHead className="w-[40px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.variants.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="h-16 text-center text-xs text-muted-foreground"
                    >
                      No variants generated. Single-SKU item.
                    </TableCell>
                  </TableRow>
                ) : (
                  data.variants.map((v, idx) => (
                    <TableRow key={idx} className="h-9 text-xs">
                      <TableCell className="font-medium">{v.title}</TableCell>
                      <TableCell>
                        <Input
                          value={v.sku || ""}
                          onChange={(e) =>
                            dispatch({
                              type: "UPDATE_VARIANT",
                              index: idx,
                              variant: { sku: e.target.value || null },
                            })
                          }
                          className="h-7 text-xs"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          step="0.01"
                          value={v.sellingPrice || ""}
                          onChange={(e) =>
                            dispatch({
                              type: "UPDATE_VARIANT",
                              index: idx,
                              variant: { sellingPrice: e.target.value || null },
                            })
                          }
                          className="h-7 text-xs"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          step="0.01"
                          value={v.buyingPrice || ""}
                          onChange={(e) =>
                            dispatch({
                              type: "UPDATE_VARIANT",
                              index: idx,
                              variant: { buyingPrice: e.target.value || null },
                            })
                          }
                          className="h-7 text-xs"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          step="any"
                          value={v.openingQuantity || "0.0000"}
                          onChange={(e) =>
                            dispatch({
                              type: "UPDATE_VARIANT",
                              index: idx,
                              variant: {
                                openingQuantity: e.target.value || "0.0000",
                              },
                            })
                          }
                          className="h-7 text-xs tabular-nums"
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
                          aria-label="Variant active"
                        />
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="tertiary"
                          size="sm"
                          onClick={() =>
                            dispatch({ type: "REMOVE_VARIANT", index: idx })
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
        </CardContent>
      </Card>

      {/* ---------------------------------------------------------------- */}
      {/* Section 2: Bill of Materials (BOM)                               */}
      {/* ---------------------------------------------------------------- */}
      <Card className="shadow-(--p-shadow-100)">
        <CardHeader className="p-3.5 pb-2">
          <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Bill of Materials (BOM / Recipe for Assembly & Manufacturing)
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3.5 p-3.5 pt-0">
          <div className="overflow-x-auto rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow className="h-8 text-xs">
                  <TableHead className="w-[260px]">Component Item</TableHead>
                  <TableHead>Quantity</TableHead>
                  <TableHead>Scrap %</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead className="w-[40px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.bomComponents.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="h-16 text-center text-xs text-muted-foreground"
                    >
                      No Bill of Materials defined for this item.
                    </TableCell>
                  </TableRow>
                ) : (
                  data.bomComponents.map((b, idx) => (
                    <TableRow key={idx} className="h-9 text-xs">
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
                        {b.notes || "—"}
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="tertiary"
                          size="sm"
                          onClick={() =>
                            dispatch({ type: "REMOVE_BOM_LINE", index: idx })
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

          {/* Quick-add BOM line */}
          <div className="grid grid-cols-1 items-end gap-2 rounded-md bg-muted/40 p-2 sm:grid-cols-5">
            <div className="flex flex-col gap-1 sm:col-span-2">
              <Label className="text-xs">Select component item</Label>
              <Select
                value={bomComponentId || "__none__"}
                items={[
                  { value: "__none__", label: "Select component..." },
                  ...bundle.items
                    .filter((i) => !item || i.id !== item.id)
                    .map((i) => ({ value: i.id, label: i.name })),
                ]}
                onValueChange={(next) =>
                  setBomComponentId(
                    !next || next === "__none__" ? "" : String(next),
                  )
                }
              >
                <SelectTrigger size="xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="__none__">Select component...</SelectItem>
                  {bundle.items
                    .filter((i) => !item || i.id !== item.id)
                    .map((i) => (
                      <SelectItem key={i.id} value={i.id}>
                        {i.name}
                      </SelectItem>
                    ))}
                </SelectPopup>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Qty required</Label>
              <Input
                type="number"
                step="any"
                placeholder="1.0000"
                value={bomQuantity}
                onChange={(e) => setBomQuantity(e.target.value)}
                className="h-7 text-xs tabular-nums"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs">Scrap %</Label>
              <Input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={bomScrap}
                onChange={(e) => setBomScrap(e.target.value)}
                className="h-7 text-xs tabular-nums"
              />
            </div>
            <div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddBomLine}
                disabled={!bomComponentId}
                className="h-7 w-full gap-1 text-xs"
              >
                <PlusIcon className="size-3" />
                <span>Add component</span>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
