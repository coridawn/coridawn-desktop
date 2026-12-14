"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  AlertTriangleIcon,
  QrCodeIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@coridawn/ui/components/ui/sheet";
import {
  quickCreateItemAction,
  type StockItemOption,
} from "@/app/(shell)/vouchers/actions";

export interface CaptureQuickCreatePrefill {
  barcode: string;
  name?: string;
  brand?: string | null;
  packSize?: string | null;
  baseUnit?: string | null;
  mrp?: string | null;
  suggestedHsn?: string | null;
  attribution?: string | null;
  sourceRef?: string | null;
}

interface QuickCreateItemSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prefill: CaptureQuickCreatePrefill | null;
  onCreated: (item: StockItemOption) => void;
  returnFocusTo?: HTMLElement | null;
}

const COMMON_UNITS = ["NOS", "PCS", "PKT", "BOX", "KGS", "LTR"] as const;
const GST_SLABS = ["0", "5", "12", "18", "28"] as const;

export function QuickCreateItemSheet({
  open,
  onOpenChange,
  prefill,
  onCreated,
  returnFocusTo,
}: QuickCreateItemSheetProps) {
  const [name, setName] = React.useState("");
  const [barcode, setBarcode] = React.useState("");
  const [baseUnit, setBaseUnit] = React.useState("PCS");
  const [mrp, setMrp] = React.useState("");
  const [sellingPrice, setSellingPrice] = React.useState("");
  const [standardCost, setStandardCost] = React.useState("");
  const [hsnSac, setHsnSac] = React.useState("");
  const [gstRate, setGstRate] = React.useState("");
  const [attribution, setAttribution] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [extracting, setExtracting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const nameInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!open || !prefill) return;
    setBarcode(prefill.barcode);
    const composed = [prefill.brand, prefill.name, prefill.packSize]
      .filter(Boolean)
      .join(" ")
      .trim();
    setName(composed || prefill.name || "");
    setBaseUnit(prefill.baseUnit?.trim().toUpperCase() || "PCS");
    // R9: MRP is strictly MRP — never copied to buying or selling rate
    setMrp(prefill.mrp ?? "");
    setSellingPrice("");
    setStandardCost("");
    setHsnSac(prefill.suggestedHsn ?? "");
    // R9: GST rate never auto-applied
    setGstRate("");
    setAttribution(prefill.attribution ?? null);
    setError(null);
    window.setTimeout(() => nameInputRef.current?.focus(), 60);
  }, [open, prefill]);

  const restoreFocus = React.useCallback(() => {
    if (returnFocusTo && typeof returnFocusTo.focus === "function") {
      window.setTimeout(() => returnFocusTo.focus(), 40);
    }
  }, [returnFocusTo]);

  async function handleExtractLabelHint() {
    if (!barcode.trim()) return;
    setExtracting(true);
    setError(null);
    try {
      const res = await fetch("/api/capture/extract-product-label", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ barcodeHint: barcode.trim() }),
      });
      const json = (await res.json()) as {
        suggestion?: {
          name?: string;
          mrp?: string | null;
          suggestedHsn?: string | null;
          baseUnit?: string | null;
        } | null;
        warnings?: string[];
      };
      if (json.suggestion) {
        if (json.suggestion.name) setName(json.suggestion.name);
        if (json.suggestion.mrp) setMrp(json.suggestion.mrp);
        if (json.suggestion.suggestedHsn)
          setHsnSac(json.suggestion.suggestedHsn);
        if (json.suggestion.baseUnit) setBaseUnit(json.suggestion.baseUnit);
      } else if (json.warnings?.[0]) {
        setError(json.warnings[0]);
      }
    } catch {
      setError("Could not load label suggestion; fill fields manually.");
    } finally {
      setExtracting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Enter an item name before saving.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await quickCreateItemAction({
        name: name.trim(),
        itemType: "stock",
        barcode: barcode.trim() || null,
        baseUnit: baseUnit.trim() || "PCS",
        mrp: mrp.trim() || null,
        sellingPrice: sellingPrice.trim() || undefined,
        standardCost: standardCost.trim() || undefined,
        hsnSac: hsnSac.trim() || undefined,
        gstRate: gstRate.trim() || undefined,
        source: "capture",
        sourceRef: prefill?.sourceRef ?? barcode.trim() ?? null,
        verified: false,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onCreated(res.data);
      onOpenChange(false);
      restoreFocus();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) restoreFocus();
      }}
    >
      <SheetPopup side="right" className="w-full max-w-md">
        <SheetHeader>
          <div className="flex items-center gap-2">
            <QrCodeIcon className="size-4 text-primary" aria-hidden="true" />
            <SheetTitle>Quick-create scanned item</SheetTitle>
          </div>
          <SheetDescription>
            Creates a draft item master (
            <span className="font-medium">unverified</span>) with zero opening
            stock so your voucher line stays in flow.
          </SheetDescription>
        </SheetHeader>

        <form
          onSubmit={handleSubmit}
          className="flex flex-1 flex-col overflow-hidden"
        >
          <SheetPanel className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 p-2.5">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="tabular-nums">
                  {barcode || "No barcode"}
                </Badge>
                <Badge variant="warning-light">Unverified</Badge>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={extracting || !barcode.trim()}
                onClick={() => void handleExtractLabelHint()}
              >
                {extracting ? "Checking…" : "Label hint"}
              </Button>
            </div>

            {attribution && (
              <p className="text-xs text-muted-foreground">{attribution}</p>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
              >
                <AlertTriangleIcon
                  className="mt-0.5 size-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="capture-qc-name">Item name *</Label>
              <Input
                ref={nameInputRef}
                id="capture-qc-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Parle-G Gold Biscuits 100g"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="capture-qc-unit">Unit</Label>
                <Input
                  id="capture-qc-unit"
                  value={baseUnit}
                  onChange={(e) => setBaseUnit(e.target.value)}
                  list="capture-qc-units"
                  placeholder="PCS"
                />
                <datalist id="capture-qc-units">
                  {COMMON_UNITS.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="capture-qc-mrp">Printed MRP (reference)</Label>
                <Input
                  id="capture-qc-mrp"
                  className="tabular-nums"
                  value={mrp}
                  onChange={(e) => setMrp(e.target.value)}
                  placeholder="0.00"
                  inputMode="decimal"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="capture-qc-sell">Selling rate</Label>
                <Input
                  id="capture-qc-sell"
                  className="tabular-nums"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="Enter rate"
                  inputMode="decimal"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="capture-qc-cost">Purchase cost</Label>
                <Input
                  id="capture-qc-cost"
                  className="tabular-nums"
                  value={standardCost}
                  onChange={(e) => setStandardCost(e.target.value)}
                  placeholder="Enter cost"
                  inputMode="decimal"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="capture-qc-hsn">HSN code</Label>
                <Input
                  id="capture-qc-hsn"
                  className="tabular-nums"
                  value={hsnSac}
                  onChange={(e) => setHsnSac(e.target.value)}
                  placeholder="Optional 4–8 digits"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="capture-qc-gst">GST rate (%)</Label>
                <Input
                  id="capture-qc-gst"
                  className="tabular-nums"
                  value={gstRate}
                  onChange={(e) => setGstRate(e.target.value)}
                  list="capture-qc-gst-slabs"
                  placeholder="Choose rate"
                  inputMode="decimal"
                />
                <datalist id="capture-qc-gst-slabs">
                  {GST_SLABS.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
                <p className="text-xs text-muted-foreground">
                  Check with your accountant
                </p>
              </div>
            </div>
          </SheetPanel>

          <SheetFooter className="border-t p-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" primaryCta disabled={submitting}>
              {submitting ? "Saving…" : "Save & add to voucher"}
            </Button>
          </SheetFooter>
        </form>
      </SheetPopup>
    </Sheet>
  );
}
