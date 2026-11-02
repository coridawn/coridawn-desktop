"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { MoneyInput } from "@indisoftpro/ui/components/ui/money";
import { QuantityInput } from "@indisoftpro/ui/components/ui/quantity";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import { PillSelect } from "@indisoftpro/ui/components/ui/pill-select";
import { MultiSelect } from "@indisoftpro/ui/components/ui/multi-select";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  ChevronLeftIcon,
  UploadIcon,
  SparklesIcon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type { MastersBundle } from "./actions";
import type { StockItemRow } from "@indisoftpro/services/stock";
import { saveItemAction } from "./actions";

interface ItemFormClientProps {
  bundle: MastersBundle;
  item?: StockItemRow;
  initialType?: "stock" | "service" | "non-stock";
  isNew?: boolean;
}

const GST_RATES = [
  { value: "18", label: "18% Standard GST" },
  { value: "12", label: "12% Reduced GST" },
  { value: "5", label: "5% Essential Goods" },
  { value: "28", label: "28% Luxury / Sin Goods" },
  { value: "0", label: "0% Zero rated" },
  { value: "nil", label: "Nil rated / Exempt" },
];

export function ItemFormClient({
  bundle,
  item,
  initialType = "stock",
  isNew = false,
}: ItemFormClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [isDirty, setIsDirty] = React.useState(false);

  // Form states
  const [itemType, setItemType] = React.useState<string>(
    item ? (item.unitId ? "stock" : "service") : initialType,
  );
  const [name, setName] = React.useState(item?.name ?? "");
  const [alias, setAlias] = React.useState(item?.alias ?? "");
  const [description, setDescription] = React.useState(item?.description ?? "");

  // Pricing
  const [sellingPrice, setSellingPrice] = React.useState(
    item?.sellingPrice ?? "",
  );
  const [taxInclusive, setTaxInclusive] = React.useState(false);
  const [buyingPrice, setBuyingPrice] = React.useState(item?.buyingPrice ?? "");
  const [mrp, setMrp] = React.useState(item?.mrp ?? "");
  const [wholesalePrice, setWholesalePrice] = React.useState("");

  // Tax
  const [gstRate, setGstRate] = React.useState("18");
  const [hsnSac, setHsnSac] = React.useState(item?.hsnSac ?? "");

  // Units & Alternate Units
  const [unitId, setUnitId] = React.useState(
    item?.unitId ?? bundle.units[0]?.id ?? "",
  );
  const [hasAltUnit, setHasAltUnit] = React.useState(Boolean(item?.altUnit));
  const [altUnit, setAltUnit] = React.useState(item?.altUnit ?? "Piece");
  const [altConversion, setAltConversion] = React.useState(
    item?.altConversion ?? "12",
  );

  // Inventory & Stock
  const [trackInventory, setTrackInventory] = React.useState(
    itemType === "stock",
  );
  const [openingQuantity, setOpeningQuantity] = React.useState(
    item ? item.openingQuantity : "0",
  );
  const [openingRate, setOpeningRate] = React.useState(
    item ? item.openingRate : "0.00",
  );
  const [openingDate, setOpeningDate] = React.useState("2026-04-01");
  const [godownId, setGodownId] = React.useState(bundle.godowns[0]?.id ?? "");
  const [reorderLevel, setReorderLevel] = React.useState(
    item?.reorderLevel ?? "",
  );

  // Right Rail Properties
  const [status, setStatus] = React.useState(
    item ? (item.isActive ? "active" : "inactive") : "active",
  );
  const [stockGroupId, setStockGroupId] = React.useState(
    item?.stockGroupId ?? bundle.groups[0]?.id ?? "",
  );
  const [brand, setBrand] = React.useState("General");
  const [tags, setTags] = React.useState<string[]>(["In Stock", "Retail"]);

  // Track dirty changes
  const markDirty = () => setIsDirty(true);

  // Profit Margin calculation
  const marginInfo = React.useMemo(() => {
    try {
      const sp = new Decimal(sellingPrice || "0");
      const bp = new Decimal(buyingPrice || "0");
      if (sp.gt(0) && bp.gt(0) && sp.gte(bp)) {
        const profit = sp.minus(bp);
        const marginPct = profit.div(sp).times(100).toFixed(1);
        return {
          profit: profit.toFixed(2),
          percent: marginPct,
          isProfitable: true,
        };
      }
    } catch {
      // non-numeric inputs
    }
    return null;
  }, [sellingPrice, buyingPrice]);

  // Non-negative Opening Stock Value (R-06 / CAS-007)
  const openingStockValue = React.useMemo(() => {
    try {
      const qty = new Decimal(openingQuantity || "0").abs();
      const rate = new Decimal(openingRate || "0").abs();
      return qty.times(rate).toFixed(2);
    } catch {
      return "0.00";
    }
  }, [openingQuantity, openingRate]);

  // Selected base unit object
  const currentBaseUnit = bundle.units.find((u) => u.id === unitId);
  const baseUnitSymbol =
    currentBaseUnit?.symbol || currentBaseUnit?.name || "Unit";

  // Alternate unit live calculation sentence
  const alternateUnitSentence = React.useMemo(() => {
    if (!hasAltUnit || !altConversion) return null;
    try {
      const conv = new Decimal(altConversion);
      if (conv.gt(0)) {
        const sp = new Decimal(sellingPrice || "600.00");
        const ratePerAlt = sp.div(conv).toFixed(2);
        const twoPcs = conv.times(2).toFixed(0);
        return `At ₹${sp.toFixed(2)} per ${baseUnitSymbol}, rate per ${altUnit} is ₹${ratePerAlt}. Selling 2 ${baseUnitSymbol}s reduces stock by ${twoPcs} ${altUnit}s.`;
      }
    } catch {
      // non-numeric conversion
    }
    return `1 ${baseUnitSymbol} = ${altConversion} ${altUnit}`;
  }, [hasAltUnit, altConversion, sellingPrice, baseUnitSymbol, altUnit]);

  const handleSave = () => {
    if (!name.trim()) {
      setError("Please enter a product title / name.");
      return;
    }
    setError(null);

    startTransition(async () => {
      const isStock = itemType === "stock" && trackInventory;
      const res = await saveItemAction(
        {
          name: name.trim(),
          alias: alias.trim() || null,
          description: description.trim() || null,
          stockGroupId: stockGroupId || null,
          unitId: unitId || null,
          altUnit: hasAltUnit ? altUnit.trim() : null,
          altConversion: hasAltUnit ? altConversion.trim() : null,
          hsnSac: hsnSac.trim() || null,
          sellingPrice: sellingPrice.trim() || null,
          buyingPrice: buyingPrice.trim() || null,
          mrp: mrp.trim() || null,
          reorderLevel: reorderLevel.trim() || null,
          openingQuantity: isStock ? openingQuantity.trim() : "0",
          openingRate: isStock ? openingRate.trim() : "0.00",
          openingDate: isStock && openingDate ? String(openingDate) : undefined,
          godownId: isStock && godownId ? godownId : null,
        },
        item?.id,
      );

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setIsDirty(false);
      router.push("/items");
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col min-h-screen pb-24">
      {/* Top Header Trail */}
      <div className="border-b border-border bg-card px-4 sm:px-6 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button
            render={<Link href="/items" />}
            variant="ghost"
            size="icon"
            className="size-8 rounded-full text-text-secondary hover:text-foreground"
          >
            <ChevronLeftIcon className="size-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-text-secondary font-medium">
                Items /
              </span>
              <h1 className="text-sm font-semibold text-foreground tracking-tight">
                {name || (isNew ? "New product" : "Edit product")}
              </h1>
              <span className="inline-flex items-center rounded-full bg-surface-secondary px-2 py-0.5 text-[11px] font-medium text-text-secondary border border-border">
                {status === "active"
                  ? "Active"
                  : status === "draft"
                    ? "Draft"
                    : "Archived"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            render={<Link href="/items" />}
            variant="outline"
            size="sm"
            className="text-xs h-8"
          >
            Discard
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleSave}
            disabled={isPending}
            className="rounded-full px-4 h-8 text-xs font-medium"
          >
            {isPending ? "Saving..." : isNew ? "Save product" : "Save changes"}
          </Button>
        </div>
      </div>

      {error && (
        <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 pt-4">
          <div className="rounded-xl bg-critical/10 border border-critical/20 p-3 text-xs text-critical flex items-center gap-2">
            <TriangleAlertIcon className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
        </div>
      )}

      {/* Main 2-Column Grid (Twin P1 / P2) */}
      <div className="max-w-5xl mx-auto w-full p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Main Column (Cards) */}
        <div className="lg:col-span-2 space-y-5">
          {/* Card 1: Basics */}
          <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-card">
            <h2 className="text-sm font-semibold text-foreground">
              Basic information
            </h2>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">
                Title / Product name *
              </Label>
              <Input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  markDirty();
                }}
                placeholder="e.g. Havells 2.5mm Copper Wire 90m"
                className="text-sm font-medium"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Description</Label>
              <Textarea
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  markDirty();
                }}
                placeholder="Add technical details, specifications, warranty or usage notes..."
                rows={3}
                className="text-xs"
              />
            </div>

            {/* Media Upload Box */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Product media</Label>
              <div className="rounded-lg border border-border p-6 flex flex-col items-center justify-center text-center bg-surface-secondary/40 hover:bg-surface-secondary/70 transition-colors cursor-pointer">
                <div className="flex size-9 items-center justify-center rounded-full bg-card shadow-xs mb-2 text-text-secondary">
                  <UploadIcon className="size-4" />
                </div>
                <span className="text-xs font-medium text-foreground">
                  Upload product image
                </span>
                <span className="text-[11px] text-text-secondary mt-0.5">
                  Accepts PNG, JPG or WEBP up to 5MB
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Pricing */}
          <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-card">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">
                Pricing &amp; Margins
              </h2>
              <div className="flex items-center gap-2">
                <span className="text-xs text-text-secondary">
                  Tax included
                </span>
                <Switch
                  checked={taxInclusive}
                  onCheckedChange={(val) => {
                    setTaxInclusive(val);
                    markDirty();
                  }}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  Selling price (₹) *
                </Label>
                <MoneyInput
                  value={sellingPrice}
                  onChange={(val) => {
                    setSellingPrice(val);
                    markDirty();
                  }}
                  placeholder="0.00"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  Purchase / Cost price (₹)
                </Label>
                <MoneyInput
                  value={buyingPrice}
                  onChange={(val) => {
                    setBuyingPrice(val);
                    markDirty();
                  }}
                  placeholder="0.00"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  MRP / Compare-at price (₹)
                </Label>
                <MoneyInput
                  value={mrp}
                  onChange={(val) => {
                    setMrp(val);
                    markDirty();
                  }}
                  placeholder="0.00"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  Wholesale price (₹)
                </Label>
                <MoneyInput
                  value={wholesalePrice}
                  onChange={(val) => {
                    setWholesalePrice(val);
                    markDirty();
                  }}
                  placeholder="0.00"
                />
              </div>
            </div>

            {/* Profit Margin Indicator */}
            {marginInfo && (
              <div className="rounded-lg bg-surface-secondary/60 p-3 flex items-center justify-between text-xs">
                <span className="text-text-secondary font-medium">
                  Estimated profit per unit:
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-foreground tabular-nums">
                    ₹{marginInfo.profit}
                  </span>
                  <span className="rounded-full bg-success/15 px-2 py-0.5 font-semibold text-success text-[11px]">
                    {marginInfo.percent}% margin
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Card 3: Tax & Compliance */}
          <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-card">
            <h2 className="text-sm font-semibold text-foreground">
              GST &amp; Tax classification
            </h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">GST Rate slab</Label>
                <Select
                  value={gstRate}
                  onValueChange={(val) => {
                    if (val) {
                      setGstRate(val);
                      markDirty();
                    }
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select GST slab" />
                  </SelectTrigger>
                  <SelectPopup>
                    {GST_RATES.map((r) => (
                      <SelectItem key={r.value} value={r.value}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  {itemType === "service" ? "SAC Code" : "HSN Code"}
                </Label>
                <Input
                  value={hsnSac}
                  onChange={(e) => {
                    setHsnSac(e.target.value);
                    markDirty();
                  }}
                  placeholder={
                    itemType === "service"
                      ? "e.g. 9987 (Repairs)"
                      : "e.g. 8544 (Cables)"
                  }
                />
              </div>
            </div>
          </div>

          {/* Card 4: Units & Alternate Unit Conversion */}
          <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-card">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Measuring units
                </h2>
                <p className="text-xs text-text-secondary">
                  Base unit of measure and wholesale packaging conversions
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-text-secondary">
                  Alternate units
                </span>
                <Switch
                  checked={hasAltUnit}
                  onCheckedChange={(val) => {
                    setHasAltUnit(val);
                    markDirty();
                  }}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  Primary / Base unit
                </Label>
                <Select
                  value={unitId}
                  onValueChange={(val) => {
                    if (val) {
                      setUnitId(val);
                      markDirty();
                    }
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select base unit" />
                  </SelectTrigger>
                  <SelectPopup>
                    {bundle.units.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name} {u.symbol ? `(${u.symbol})` : ""}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>

              {hasAltUnit && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">
                    Alternate unit name
                  </Label>
                  <Input
                    value={altUnit}
                    onChange={(e) => {
                      setAltUnit(e.target.value);
                      markDirty();
                    }}
                    placeholder="e.g. Piece, Dozen, Strip"
                  />
                </div>
              )}
            </div>

            {hasAltUnit && (
              <div className="rounded-xl border border-border bg-surface-secondary/40 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">
                    Unit conversion ratio
                  </span>
                  <span className="text-[11px] text-text-secondary">
                    1 Base = X Alt
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs font-medium">
                  <span>1 {baseUnitSymbol} =</span>
                  <QuantityInput
                    value={altConversion}
                    onChange={(val) => {
                      setAltConversion(val);
                      markDirty();
                    }}
                    placeholder="12"
                    className="w-24"
                  />
                  <span>{altUnit}</span>
                </div>

                {alternateUnitSentence && (
                  <div className="rounded-lg bg-card border border-border p-2.5 text-xs text-foreground font-medium flex items-start gap-2">
                    <SparklesIcon className="size-3.5 text-primary mt-0.5 shrink-0" />
                    <span className="leading-relaxed">
                      {alternateUnitSentence}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Card 5: Inventory & Opening Stock (Stock Items Only) */}
          {itemType === "stock" && (
            <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-card">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    Inventory &amp; Stock levels
                  </h2>
                  <p className="text-xs text-text-secondary">
                    Track godowns, quantities, reorder points and opening
                    balances
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-text-secondary">
                    Track inventory
                  </span>
                  <Switch
                    checked={trackInventory}
                    onCheckedChange={(val) => {
                      setTrackInventory(val);
                      markDirty();
                    }}
                  />
                </div>
              </div>

              {trackInventory && (
                <div className="space-y-4 pt-1">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">
                        Item Code / Barcode
                      </Label>
                      <Input
                        value={alias}
                        onChange={(e) => {
                          setAlias(e.target.value);
                          markDirty();
                        }}
                        placeholder="e.g. 8901234567890"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">
                        Low stock reorder point
                      </Label>
                      <QuantityInput
                        value={reorderLevel}
                        onChange={(val) => {
                          setReorderLevel(val);
                          markDirty();
                        }}
                        placeholder="10"
                      />
                    </div>
                  </div>

                  {/* Opening Stock Container */}
                  <div className="rounded-xl border border-border bg-surface-secondary/40 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-foreground">
                        Opening stock as at start of books
                      </span>
                      <span className="text-[11px] text-text-secondary">
                        Posted to stock ledger
                      </span>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">
                          Opening quantity
                        </Label>
                        <QuantityInput
                          value={openingQuantity}
                          onChange={(val) => {
                            setOpeningQuantity(val);
                            markDirty();
                          }}
                          placeholder="0"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">
                          Cost rate per {baseUnitSymbol} (₹)
                        </Label>
                        <MoneyInput
                          value={openingRate}
                          onChange={(val) => {
                            setOpeningRate(val);
                            markDirty();
                          }}
                          placeholder="0.00"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">
                          Total opening value
                        </Label>
                        <div className="h-8 flex items-center px-3 rounded-md border border-border bg-card text-xs font-semibold text-foreground tabular-nums">
                          <Money value={openingStockValue} />
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2 pt-1">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">
                          Godown location
                        </Label>
                        <Select
                          value={godownId}
                          onValueChange={(val) => {
                            if (val) {
                              setGodownId(val);
                              markDirty();
                            }
                          }}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Select godown" />
                          </SelectTrigger>
                          <SelectPopup>
                            {bundle.godowns.map((g) => (
                              <SelectItem key={g.id} value={g.id}>
                                {g.name}
                              </SelectItem>
                            ))}
                          </SelectPopup>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-medium">
                          As at date
                        </Label>
                        <DateField
                          value={openingDate}
                          onChange={(val) => {
                            setOpeningDate(val);
                            markDirty();
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Rail Column (Metadata & Classification) */}
        <div className="space-y-5">
          {/* Card: Status */}
          <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-card">
            <h2 className="text-xs font-semibold text-foreground uppercase tracking-wider text-text-secondary">
              Product status
            </h2>
            <PillSelect
              value={status}
              onChange={(val) => {
                setStatus(val);
                markDirty();
              }}
              options={[
                { value: "active", label: "Active" },
                { value: "draft", label: "Draft" },
                { value: "archived", label: "Archived" },
              ]}
            />
          </div>

          {/* Card: Classification */}
          <div className="rounded-xl border border-border bg-card p-4 space-y-4 shadow-card">
            <h2 className="text-xs font-semibold text-foreground uppercase tracking-wider text-text-secondary">
              Organization
            </h2>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-text-secondary">
                Item Type
              </Label>
              <PillSelect
                value={itemType}
                onChange={(val) => {
                  setItemType(val);
                  markDirty();
                }}
                options={[
                  { value: "stock", label: "Stock Item (Goods)" },
                  { value: "service", label: "Service" },
                  { value: "non-stock", label: "Non-stock Item" },
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-text-secondary">
                Category / Group
              </Label>
              <PillSelect
                value={stockGroupId}
                onChange={(val) => {
                  setStockGroupId(val);
                  markDirty();
                }}
                options={bundle.groups.map((g) => ({
                  value: g.id,
                  label: g.name,
                }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-text-secondary">
                Brand / Vendor
              </Label>
              <PillSelect
                value={brand}
                onChange={(val) => {
                  setBrand(val);
                  markDirty();
                }}
                options={[
                  { value: "General", label: "General / In-house" },
                  { value: "Havells", label: "Havells" },
                  { value: "Finolex", label: "Finolex" },
                  { value: "Polycab", label: "Polycab" },
                  { value: "Schneider", label: "Schneider" },
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-text-secondary">
                Tags
              </Label>
              <MultiSelect
                value={tags}
                onChange={(val) => {
                  setTags(val);
                  markDirty();
                }}
                options={[
                  { value: "In Stock", label: "In Stock" },
                  { value: "Retail", label: "Retail" },
                  { value: "Wholesale", label: "Wholesale" },
                  { value: "Fast Moving", label: "Fast Moving" },
                  { value: "Seasonal", label: "Seasonal" },
                ]}
              />
            </div>
          </div>

          {/* Card: Sales Channels */}
          <div className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-card">
            <h2 className="text-xs font-semibold text-foreground uppercase tracking-wider text-text-secondary">
              Sales channels
            </h2>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span>Point of Sale (Counter)</span>
                <span className="text-success font-medium">Active</span>
              </div>
              <div className="flex items-center justify-between">
                <span>B2B Tax Invoicing</span>
                <span className="text-success font-medium">Active</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Online / WhatsApp Store</span>
                <span className="text-text-secondary">Inactive</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Save Bar */}
      {isDirty && (
        <div className="fixed bottom-0 inset-x-0 bg-card border-t border-border p-3.5 px-6 shadow-modal flex items-center justify-between z-30 animate-in fade-in slide-in-from-bottom-2">
          <span className="text-xs font-medium text-foreground">
            Unsaved changes on this product
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push("/items")}
              className="text-xs"
            >
              Discard
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleSave}
              disabled={isPending}
              className="rounded-full px-5 text-xs"
            >
              {isPending ? "Saving..." : "Save product"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
