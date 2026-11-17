"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@indisoftpro/ui/components/ui/dialog";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  PackageIcon,
  FileTextIcon,
  SparklesIcon,
  LoaderIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { DuplicateNameWarning } from "@/components/patterns/duplicate-name-warning";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import { quickCreateItemAction } from "@/app/(shell)/vouchers/actions";

export interface QuickCreateItemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialName?: string;
  onItemCreated: (item: StockItemOption) => void;
}

const COMMON_UNITS_GOODS = [
  { value: "Nos", label: "Nos (Numbers)" },
  { value: "Pcs", label: "Pcs (Pieces)" },
  { value: "Kg", label: "Kg (Kilograms)" },
  { value: "Box", label: "Box (Boxes)" },
  { value: "Mtr", label: "Mtr (Metres)" },
  { value: "Ltr", label: "Ltr (Litres)" },
  { value: "Set", label: "Set (Sets)" },
];

const COMMON_UNITS_SERVICE = [
  { value: "Hrs", label: "Hrs (Hours)" },
  { value: "Day", label: "Day (Days)" },
  { value: "Month", label: "Month (Months)" },
  { value: "Unit", label: "Unit / Service" },
];

const GST_SLABS = [
  { value: "0", label: "0% (Nil / Exempt)" },
  { value: "5", label: "5% (Essentials / Freight)" },
  { value: "12", label: "12% (Standard Lower - Legacy)" },
  { value: "18", label: "18% (Standard / Services)" },
  { value: "28", label: "28% (Luxury - Legacy)" },
  { value: "40", label: "40% (GST 2.0 Demerit / Sin goods)" },
];

function suggestHsnSac(name: string, isService: boolean): string {
  const q = name.toLowerCase();
  if (isService) {
    if (
      q.includes("consult") ||
      q.includes("software") ||
      q.includes("it") ||
      q.includes("dev")
    )
      return "9983";
    if (
      q.includes("transport") ||
      q.includes("freight") ||
      q.includes("delivery")
    )
      return "9965";
    if (q.includes("repair") || q.includes("maint") || q.includes("install"))
      return "9987";
    if (q.includes("legal") || q.includes("account") || q.includes("audit"))
      return "9982";
    if (q.includes("rent") || q.includes("lease")) return "9972";
    return "9983";
  }
  if (q.includes("pump") || q.includes("motor") || q.includes("compressor"))
    return "8413";
  if (q.includes("computer") || q.includes("laptop") || q.includes("server"))
    return "8471";
  if (q.includes("cable") || q.includes("wire") || q.includes("electric"))
    return "8544";
  if (q.includes("steel") || q.includes("pipe") || q.includes("iron"))
    return "7306";
  if (q.includes("paper") || q.includes("box") || q.includes("carton"))
    return "4819";
  if (q.includes("cloth") || q.includes("fabric") || q.includes("cotton"))
    return "5208";
  return "";
}

export function QuickCreateItemDialog({
  open,
  onOpenChange,
  initialName = "",
  onItemCreated,
}: QuickCreateItemDialogProps) {
  const [itemType, setItemType] = React.useState<"stock" | "service">("stock");
  const [name, setName] = React.useState(initialName);
  const [unit, setUnit] = React.useState("Nos");
  const [sellingPrice, setSellingPrice] = React.useState("");
  const [standardCost, setStandardCost] = React.useState("");
  const [gstRate, setGstRate] = React.useState("18");
  const [hsnSac, setHsnSac] = React.useState("");
  const [openingQuantity, setOpeningQuantity] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setName(initialName);
      const isServ = itemType === "service";
      const suggested = suggestHsnSac(initialName, isServ);
      if (suggested) setHsnSac(suggested);
      setUnit(isServ ? "Hrs" : "Nos");
      setErrorMessage(null);
    }
  }, [open, initialName, itemType]);

  const handleNameBlur = () => {
    if (!hsnSac && name.trim()) {
      const suggested = suggestHsnSac(name, itemType === "service");
      if (suggested) setHsnSac(suggested);
    }
  };

  const handleTypeChange = (type: "stock" | "service") => {
    setItemType(type);
    setUnit(type === "service" ? "Hrs" : "Nos");
    if (!hsnSac || hsnSac === "9983" || hsnSac === "8413") {
      setHsnSac(suggestHsnSac(name, type === "service"));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMessage("Enter an item name.");
      return;
    }
    if (itemType === "stock" && hsnSac.trim().startsWith("99")) {
      setErrorMessage(
        "Goods cannot have a Services Accounting Code (SAC 99xxxx). Please provide a valid goods HSN (e.g. 8413).",
      );
      return;
    }
    if (
      itemType === "service" &&
      hsnSac.trim() &&
      !hsnSac.trim().startsWith("99")
    ) {
      setErrorMessage(
        "Services must have a Services Accounting Code starting with 99 (e.g. 9983, 9987).",
      );
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await quickCreateItemAction({
        name: name.trim(),
        itemType,
        baseUnit: unit,
        sellingPrice: sellingPrice.trim() || undefined,
        standardCost: standardCost.trim() || undefined,
        gstRate,
        hsnSac: hsnSac.trim() || undefined,
        openingQuantity:
          itemType === "stock" ? openingQuantity.trim() : undefined,
      });

      if (!res.ok) {
        setErrorMessage(res.error);
        return;
      }

      onItemCreated(res.data);
      onOpenChange(false);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to create item",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            {itemType === "stock" ? (
              <PackageIcon className="size-4 text-success-foreground" />
            ) : (
              <FileTextIcon className="size-4 text-info-foreground" />
            )}
            <span>Add to catalog</span>
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit}>
          <div className="p-4 space-y-4">
            {/* Type Toggle: Goods vs Service */}
            <div className="flex rounded-lg border border-border/70 p-1 bg-muted/40">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => handleTypeChange("stock")}
                className={cn(
                  "flex-1 h-7 flex items-center justify-center gap-1.5 text-caption font-semibold rounded-md",
                  itemType === "stock"
                    ? "bg-background text-foreground shadow-xs hover:bg-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <PackageIcon className="size-3.5 text-success-foreground" />
                <span>Goods (Physical stock)</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => handleTypeChange("service")}
                className={cn(
                  "flex-1 h-7 flex items-center justify-center gap-1.5 text-caption font-semibold rounded-md",
                  itemType === "service"
                    ? "bg-background text-foreground shadow-xs hover:bg-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <FileTextIcon className="size-3.5 text-info-foreground" />
                <span>Service (No stock count)</span>
              </Button>
            </div>

            {/* Item Name */}
            <div className="space-y-1.5">
              <Label htmlFor="item-name" className="text-xs font-semibold">
                Item or service name *
              </Label>
              <Input
                id="item-name"
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={handleNameBlur}
                placeholder={
                  itemType === "stock"
                    ? "e.g. Industrial Submersible Pump 5HP"
                    : "e.g. Annual Maintenance Contract"
                }
                className="h-9 text-xs"
              />
              <DuplicateNameWarning entity="item" name={name} />
            </div>

            {/* Unit & HSN/SAC */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="item-unit" className="text-xs font-semibold">
                  Unit of measurement
                </Label>
                <Select
                  items={(itemType === "stock"
                    ? COMMON_UNITS_GOODS
                    : COMMON_UNITS_SERVICE
                  ).map((u) => ({ value: u.value, label: u.label }))}
                  value={unit}
                  onValueChange={(val) => setUnit(val ?? "Nos")}
                >
                  <SelectTrigger id="item-unit" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(itemType === "stock"
                      ? COMMON_UNITS_GOODS
                      : COMMON_UNITS_SERVICE
                    ).map((u) => (
                      <SelectItem key={u.value} value={u.value}>
                        {u.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="item-hsn" className="text-xs font-semibold">
                    {itemType === "stock" ? "HSN Code" : "SAC Code"}
                  </Label>
                  {name.trim() && (
                    <span className="flex items-center gap-1 text-caption text-muted-foreground">
                      <SparklesIcon className="size-2.5 text-warning-foreground" />
                      <span>Auto-suggested</span>
                    </span>
                  )}
                </div>
                <Input
                  id="item-hsn"
                  type="text"
                  value={hsnSac}
                  onChange={(e) => setHsnSac(e.target.value)}
                  placeholder={itemType === "stock" ? "e.g. 8413" : "e.g. 9983"}
                  className="h-9 text-xs tabular-nums"
                />
              </div>
            </div>

            {/* Pricing & GST Rate */}
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label
                  htmlFor="item-selling-price"
                  className="text-xs font-semibold"
                >
                  Selling price (₹)
                </Label>
                <Input
                  id="item-selling-price"
                  type="text"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="0.00"
                  className="h-9 text-xs text-right tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="item-standard-cost"
                  className="text-xs font-semibold"
                >
                  Cost / Buy (₹)
                </Label>
                <Input
                  id="item-standard-cost"
                  type="text"
                  value={standardCost}
                  onChange={(e) => setStandardCost(e.target.value)}
                  placeholder="0.00"
                  className="h-9 text-xs text-right tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="item-gst-rate"
                  className="text-xs font-semibold"
                >
                  GST Rate
                </Label>
                <Select
                  items={GST_SLABS.map((s) => ({
                    value: s.value,
                    label: s.label,
                  }))}
                  value={gstRate}
                  onValueChange={(val) => setGstRate(val ?? "18")}
                >
                  <SelectTrigger id="item-gst-rate" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GST_SLABS.map((s) => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Opening stock (goods only) */}
            {itemType === "stock" && (
              <div className="rounded-lg border border-border/70 p-3 bg-muted/20 space-y-2">
                <span className="text-xs font-semibold text-foreground">
                  Opening stock (optional)
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label
                      htmlFor="item-opening-qty"
                      className="text-caption text-muted-foreground"
                    >
                      Opening quantity
                    </Label>
                    <Input
                      id="item-opening-qty"
                      type="text"
                      value={openingQuantity}
                      onChange={(e) => setOpeningQuantity(e.target.value)}
                      placeholder="0"
                      className="h-8 text-xs text-right tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-caption text-muted-foreground">
                      Current available
                    </Label>
                    <div className="flex h-8 items-center px-2.5 text-xs text-muted-foreground bg-background rounded-md border border-border/60">
                      {openingQuantity.trim()
                        ? `${openingQuantity} ${unit}`
                        : `0 ${unit}`}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {errorMessage && (
              <p className="rounded-md bg-destructive/10 p-2 text-xs font-medium text-destructive">
                {errorMessage}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="solid"
              disabled={isSubmitting || !name.trim()}
              className="gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <LoaderIcon className="size-3.5 animate-spin" />
                  <span>Saving…</span>
                </>
              ) : (
                <span>Save to catalog</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
