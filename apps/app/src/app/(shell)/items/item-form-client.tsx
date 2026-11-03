"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Textarea } from "@indisoftpro/ui/components/ui/textarea";
import { MoneyInput, Money } from "@indisoftpro/ui/components/ui/money";
import { QuantityInput } from "@indisoftpro/ui/components/ui/quantity";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import { PillSelect, type PillSelectOption } from "@indisoftpro/ui/components/ui/pill-select";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  BoldIcon,
  ChevronDownIcon,
  FileTextIcon,
  ItalicIcon,
  ListTreeIcon,
  PackageIcon,
  PlusIcon,
  SparklesIcon,
  StoreIcon,
  TriangleAlertIcon,
  UnderlineIcon,
  UploadIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type { MastersBundle } from "./actions";
import type { StockItemRow } from "@indisoftpro/services/stock";
import { saveItemAction } from "./actions";
import { cn } from "@indisoftpro/ui/lib/utils";

interface ItemFormClientProps {
  bundle: MastersBundle;
  item?: StockItemRow;
  initialType?: "stock" | "service" | "non-stock";
  isNew?: boolean;
}

const GST_RATES = [
  { value: "18", label: "18% Standard GST — Default slab" },
  { value: "12", label: "12% Reduced GST" },
  { value: "5", label: "5% Essential Goods" },
  { value: "28", label: "28% Luxury / Sin Goods" },
  { value: "0", label: "0% Zero rated" },
  { value: "nil", label: "Nil rated / Exempt" },
];

const DEFAULT_CATEGORIES: PillSelectOption[] = [
  { value: "Electricals & Hardware", label: "Electricals & Hardware" },
  { value: "Apparel & Accessories", label: "Apparel & Accessories" },
  { value: "Business & Industrial", label: "Business & Industrial" },
  { value: "Electronics & Computers", label: "Electronics & Computers" },
  { value: "Food, Beverages & FMCG", label: "Food, Beverages & FMCG" },
  { value: "Furniture & Decor", label: "Furniture & Decor" },
  { value: "Health & Pharma", label: "Health & Pharma" },
  { value: "Office Supplies", label: "Office Supplies" },
];

const DEFAULT_ITEM_TYPES: PillSelectOption[] = [
  { value: "stock", label: "Stock Item" },
  { value: "service", label: "Service" },
  { value: "non-stock", label: "Non-stock Item" },
];

const DEFAULT_VENDORS: PillSelectOption[] = [
  { value: "None", label: "None" },
  { value: "Havells", label: "Havells" },
  { value: "Finolex", label: "Finolex" },
  { value: "Polycab", label: "Polycab" },
  { value: "Schneider", label: "Schneider" },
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
  const [itemTypeOptions, setItemTypeOptions] =
    React.useState<PillSelectOption[]>(DEFAULT_ITEM_TYPES);

  const [name, setName] = React.useState(item?.name ?? "");
  const [alias, setAlias] = React.useState(item?.alias ?? "");
  const [description, setDescription] = React.useState(item?.description ?? "");

  // Pricing & pill toggles (Twins 03 & 04)
  const [sellingPrice, setSellingPrice] = React.useState(item?.sellingPrice ?? "");
  const [showCompareAt, setShowCompareAt] = React.useState(Boolean(item?.mrp));
  const [mrp, setMrp] = React.useState(item?.mrp ?? "");
  const [showCostPerItem, setShowCostPerItem] = React.useState(
    Boolean(item?.buyingPrice),
  );
  const [buyingPrice, setBuyingPrice] = React.useState(item?.buyingPrice ?? "");
  const [chargeTax, setChargeTax] = React.useState(true);
  const [taxInclusive, setTaxInclusive] = React.useState(false);

  // Tax & compliance
  const [gstRate, setGstRate] = React.useState("18");
  const [hsnSac, setHsnSac] = React.useState(item?.hsnSac ?? "");
  const [gstApplicable, setGstApplicable] = React.useState(true);

  // Units & Alternate Units
  const [unitId, setUnitId] = React.useState(
    item?.unitId ?? bundle.units[0]?.id ?? "",
  );
  const [hasAltUnit, setHasAltUnit] = React.useState(Boolean(item?.altUnit));
  const [altUnit, setAltUnit] = React.useState(item?.altUnit ?? "Piece");
  const [altConversion, setAltConversion] = React.useState(
    item?.altConversion ?? "12",
  );

  // Inventory & Stock (Twins 03 & 04)
  const [trackInventory, setTrackInventory] = React.useState(
    itemType !== "service",
  );
  const [showSkuField, setShowSkuField] = React.useState(Boolean(item?.alias));
  const [showBarcodeReorder, setShowBarcodeReorder] = React.useState(
    Boolean(item?.reorderLevel),
  );
  const [sellWhenOutOfStock, setSellWhenOutOfStock] = React.useState(false);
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

  // Right Rail Properties (Twins 03, 04, 08)
  const [status, setStatus] = React.useState(
    item ? (item.isActive ? "active" : "inactive") : "active",
  );
  const [stockGroupId, setStockGroupId] = React.useState(
    item?.stockGroupId ?? "",
  );
  const [customCategories, setCustomCategories] = React.useState<
    PillSelectOption[]
  >([]);
  const [brand, setBrand] = React.useState("None");
  const [vendorOptions, setVendorOptions] =
    React.useState<PillSelectOption[]>(DEFAULT_VENDORS);
  const [tags, setTags] = React.useState<string[]>(["GST Ready", "Retail"]);
  const [collections, setCollections] = React.useState<string[]>([
    "Primary Catalogue",
  ]);

  const markDirty = () => setIsDirty(true);

  const categoryOptions: PillSelectOption[] = React.useMemo(() => {
    const fromBundle = bundle.groups.map((g) => ({
      value: g.id,
      label: g.name,
    }));
    const merged = [...fromBundle, ...customCategories];
    const existingLabels = new Set(
      merged.map((m) => m.label.toLowerCase()),
    );
    for (const def of DEFAULT_CATEGORIES) {
      if (!existingLabels.has(def.label.toLowerCase())) {
        merged.push(def);
      }
    }
    return merged;
  }, [bundle.groups, customCategories]);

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
        };
      }
    } catch {}
    return null;
  }, [sellingPrice, buyingPrice]);

  // Non-negative Opening Stock Value (R-06 / CAS-007 / DATA-01)
  const openingStockCalc = React.useMemo(() => {
    try {
      const rawQty = new Decimal(openingQuantity || "0");
      const rawRate = new Decimal(openingRate || "0");
      if (rawQty.isNegative() || rawRate.isNegative()) {
        return { isNegativeError: true, value: "0.00" };
      }
      return {
        isNegativeError: false,
        value: rawQty.times(rawRate).toFixed(2),
      };
    } catch {
      return { isNegativeError: false, value: "0.00" };
    }
  }, [openingQuantity, openingRate]);

  const currentBaseUnit = bundle.units.find((u) => u.id === unitId);
  const baseUnitSymbol =
    currentBaseUnit?.symbol || currentBaseUnit?.name || "Unit";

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
    } catch {}
    return `1 ${baseUnitSymbol} = ${altConversion} ${altUnit}`;
  }, [hasAltUnit, altConversion, sellingPrice, baseUnitSymbol, altUnit]);

  const handleSave = () => {
    if (!name.trim()) {
      setError("Please enter a product title / name.");
      return;
    }
    setError(null);

    startTransition(async () => {
      const isStock = itemType !== "service" && trackInventory;
      const validGroupId = bundle.groups.some((g) => g.id === stockGroupId)
        ? stockGroupId
        : (bundle.groups[0]?.id ?? null);
      const res = await saveItemAction(
        {
          name: name.trim(),
          alias: alias.trim() || null,
          description: description.trim() || null,
          stockGroupId: validGroupId,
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
          openingDate:
            isStock && openingDate ? (openingDate as any) : undefined,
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
    <div className="flex flex-col pb-20">
      {error && (
        <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 pt-4">
          <div className="rounded-lg bg-critical/10 border border-critical/20 p-3 text-xs text-critical flex items-center gap-2">
            <TriangleAlertIcon className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
        </div>
      )}

      {/* Main 2-Column Add Product Grid (Twins 03, 04, 08) */}
      <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 pt-4 pb-8 grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left Main Column (2/3 width) */}
        <div className="lg:col-span-2 space-y-4">
          {/* Media Banner + Title + Description (Twin 04) */}
          <div className="space-y-4">
            {/* Soft rounded media upload box (Twin 04) */}
            <div className="rounded-lg border border-border bg-surface-secondary/75 px-6 py-7 flex flex-col items-center justify-center text-center transition-colors hover:bg-surface-secondary">
              <div className="flex items-center gap-2 mb-2">
                <span className="flex size-9 items-center justify-center rounded-lg bg-card border border-border text-foreground shadow-xs">
                  <PackageIcon className="size-4" />
                </span>
                <span className="flex size-7 items-center justify-center rounded-full bg-card border border-border text-text-secondary">
                  <PlusIcon className="size-3.5" />
                </span>
                <span className="flex size-9 items-center justify-center rounded-lg bg-card border border-border text-interactive shadow-xs">
                  <UploadIcon className="size-4" />
                </span>
              </div>
              <span className="text-xs font-medium text-text-secondary">
                Upload images, HSN spec sheets, or 3D models
              </span>
            </div>

            {/* Product Title Heading + Input (Twin 04: large clean heading + field) */}
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold tracking-tight text-text-secondary">
                {name || (isNew ? "Add product title" : "Edit product")}
              </h1>
              <Input
                id="item-title-input"
                aria-label="Product title"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  markDirty();
                }}
                placeholder="e.g. Havells 2.5mm Copper Wire 90m"
                className="h-9 text-sm font-medium bg-card border-border px-3"
              />
            </div>

            {/* Rich-style Description Card (Twin 04) */}
            <div className="rounded-lg border border-border bg-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-3 py-1.5 bg-card text-text-secondary">
                <div className="flex items-center gap-1">
                  <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium text-foreground">
                    Paragraph
                    <ChevronDownIcon className="size-3 text-text-secondary" />
                  </span>
                  <span className="mx-1 h-3.5 w-px bg-border" />
                  <span className="inline-flex size-6 items-center justify-center rounded text-text-secondary">
                    <BoldIcon className="size-3.5" />
                  </span>
                  <span className="inline-flex size-6 items-center justify-center rounded text-text-secondary">
                    <ItalicIcon className="size-3.5" />
                  </span>
                  <span className="inline-flex size-6 items-center justify-center rounded text-text-secondary">
                    <UnderlineIcon className="size-3.5" />
                  </span>
                  <span className="mx-1 h-3.5 w-px bg-border" />
                  <span className="inline-flex size-6 items-center justify-center rounded text-text-secondary">
                    <ListTreeIcon className="size-3.5" />
                  </span>
                </div>
                <span className="text-2xs font-medium text-text-secondary">
                  HTML
                </span>
              </div>
              <Textarea
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  markDirty();
                }}
                placeholder="Add a product description"
                rows={4}
                className="border-0 rounded-none shadow-none focus-visible:ring-0 text-xs resize-none px-3.5 py-2.5"
              />
            </div>
          </div>

          {/* Options Header Strip + Price & Inventory Stack (Twins 03 & 04) */}
          <div className="rounded-lg border border-border bg-surface-secondary/55 overflow-hidden">
            {/* Top "+ Add options like size and color / alternate units" bar */}
            <div className="px-4 py-2.5 flex items-center justify-between border-b border-border">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => {
                  setHasAltUnit((prev) => !prev);
                  markDirty();
                }}
                className="h-7 px-2 text-xs font-medium text-foreground hover:bg-card"
              >
                <PlusIcon className="size-3.5 text-text-secondary" />
                <span>Add options like alternate unit or pack size</span>
              </Button>
              {hasAltUnit && (
                <span className="text-2xs font-medium text-text-secondary">
                  1 {baseUnitSymbol} = {altConversion} {altUnit}
                </span>
              )}
            </div>

            <div className="p-1.5 space-y-1.5">
              {/* Price Section Card (Twin 03 & 04) */}
              <div className="rounded-lg border border-border bg-card p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-foreground">
                    Price
                  </h2>
                  {marginInfo && (
                    <span className="rounded-full bg-surface-secondary px-2.5 py-0.5 text-2xs font-medium text-foreground">
                      Margin {marginInfo.percent}% (₹{marginInfo.profit})
                    </span>
                  )}
                </div>

                <div className="max-w-xs">
                  <Label htmlFor="selling-price-input" className="sr-only">
                    Selling price
                  </Label>
                  <MoneyInput
                    id="selling-price-input"
                    value={sellingPrice}
                    onChange={(val) => {
                      setSellingPrice(val);
                      markDirty();
                    }}
                    placeholder="0.00"
                  />
                </div>

                {/* Expandable Compare-at / Cost / Alternate unit fields */}
                {(showCompareAt || showCostPerItem || hasAltUnit) && (
                  <div className="grid gap-3 sm:grid-cols-2 pt-1">
                    {showCompareAt && (
                      <div className="space-y-1">
                        <Label className="text-xs font-medium text-text-secondary">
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
                    )}
                    {showCostPerItem && (
                      <div className="space-y-1">
                        <Label className="text-xs font-medium text-text-secondary">
                          Cost per item (₹)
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
                    )}
                    {hasAltUnit && (
                      <div className="sm:col-span-2 rounded-lg border border-border bg-surface-secondary/50 p-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-foreground">
                          <span>1 {baseUnitSymbol} =</span>
                          <QuantityInput
                            value={altConversion}
                            onChange={(val) => {
                              setAltConversion(val);
                              markDirty();
                            }}
                            placeholder="12"
                            className="w-20 h-7"
                          />
                          <Input
                            value={altUnit}
                            onChange={(e) => {
                              setAltUnit(e.target.value);
                              markDirty();
                            }}
                            placeholder="Piece"
                            className="w-28 h-7 text-xs"
                          />
                        </div>
                        {alternateUnitSentence && (
                          <p className="text-2xs text-text-secondary flex items-center gap-1.5">
                            <SparklesIcon className="size-3 text-interactive shrink-0" />
                            <span>{alternateUnitSentence}</span>
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Twin 03 Pill Row: + Compare-at | + Cost per item | + Unit price | Charge tax [Switch] */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => setShowCompareAt((prev) => !prev)}
                    className={cn(
                      "h-7 rounded-full border-0 bg-surface-secondary px-3 text-xs font-medium text-foreground hover:bg-border",
                      showCompareAt && "ring-1 ring-border-strong",
                    )}
                  >
                    <PlusIcon className="size-3 text-text-secondary" />
                    <span>Compare-at</span>
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => setShowCostPerItem((prev) => !prev)}
                    className={cn(
                      "h-7 rounded-full border-0 bg-surface-secondary px-3 text-xs font-medium text-foreground hover:bg-border",
                      showCostPerItem && "ring-1 ring-border-strong",
                    )}
                  >
                    <PlusIcon className="size-3 text-text-secondary" />
                    <span>Cost per item</span>
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => setHasAltUnit((prev) => !prev)}
                    className={cn(
                      "h-7 rounded-full border-0 bg-surface-secondary px-3 text-xs font-medium text-foreground hover:bg-border",
                      hasAltUnit && "ring-1 ring-border-strong",
                    )}
                  >
                    <PlusIcon className="size-3 text-text-secondary" />
                    <span>Unit price</span>
                  </Button>

                  <div className="inline-flex h-7 items-center gap-2 rounded-full bg-surface-secondary px-3 text-xs font-medium text-foreground">
                    <span>Charge tax</span>
                    <Switch
                      checked={chargeTax}
                      onCheckedChange={(val) => {
                        setChargeTax(val);
                        markDirty();
                      }}
                      aria-label="Charge tax"
                    />
                  </div>
                </div>
              </div>

              {/* Inventory in Godown Card (Twin 03 & 04) */}
              <div className="rounded-lg border border-border bg-card p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-foreground">
                    Inventory in Main Godown
                  </h2>
                  <Switch
                    checked={trackInventory}
                    onCheckedChange={(val) => {
                      setTrackInventory(val);
                      markDirty();
                    }}
                    aria-label="Track inventory"
                  />
                </div>

                {trackInventory && (
                  <>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex h-9 w-full max-w-xs items-center rounded-md border border-border bg-card px-3 focus-within:border-border-strong">
                        <Input
                          value={openingQuantity}
                          onChange={(e) => {
                            setOpeningQuantity(e.target.value);
                            markDirty();
                          }}
                          aria-label="Available quantity"
                          className="h-7 border-0 bg-transparent px-0 text-xs font-medium shadow-none focus-visible:ring-0 tabular-nums"
                        />
                        <span className="border-l border-border pl-3 text-xs font-medium text-foreground">
                          Available
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-text-secondary">
                        <span>Opening value:</span>
                        {openingStockCalc.isNegativeError ? (
                          <span
                            role="status"
                            className="inline-flex items-center gap-1 rounded-full bg-critical/10 px-2.5 py-0.5 text-2xs font-semibold text-critical"
                          >
                            <TriangleAlertIcon className="size-3" />
                            Invalid negative stock value
                          </span>
                        ) : (
                          <span className="font-semibold text-foreground tabular-nums">
                            <Money value={openingStockCalc.value} />
                          </span>
                        )}
                      </div>
                    </div>

                    {(showSkuField || showBarcodeReorder) && (
                      <div className="grid gap-3 sm:grid-cols-3 pt-1">
                        {showSkuField && (
                          <div className="space-y-1">
                            <Label className="text-xs font-medium text-text-secondary">
                              SKU / Item code
                            </Label>
                            <Input
                              value={alias}
                              onChange={(e) => {
                                setAlias(e.target.value);
                                markDirty();
                              }}
                              placeholder="e.g. SKU-8544"
                            />
                          </div>
                        )}
                        {showBarcodeReorder && (
                          <>
                            <div className="space-y-1">
                              <Label className="text-xs font-medium text-text-secondary">
                                Opening rate (₹)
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
                            <div className="space-y-1">
                              <Label className="text-xs font-medium text-text-secondary">
                                Reorder point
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
                          </>
                        )}
                      </div>
                    )}

                    {/* Twin 03 Pill Row: + SKU | + Barcodes | Sell when out of stock [Switch] */}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => setShowSkuField((prev) => !prev)}
                        className={cn(
                          "h-7 rounded-full border-0 bg-surface-secondary px-3 text-xs font-medium text-foreground hover:bg-border",
                          showSkuField && "ring-1 ring-border-strong",
                        )}
                      >
                        <PlusIcon className="size-3 text-text-secondary" />
                        <span>SKU</span>
                      </Button>

                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => setShowBarcodeReorder((prev) => !prev)}
                        className={cn(
                          "h-7 rounded-full border-0 bg-surface-secondary px-3 text-xs font-medium text-foreground hover:bg-border",
                          showBarcodeReorder && "ring-1 ring-border-strong",
                        )}
                      >
                        <PlusIcon className="size-3 text-text-secondary" />
                        <span>Barcodes</span>
                      </Button>

                      <div className="inline-flex h-7 items-center gap-2 rounded-full bg-surface-secondary px-3 text-xs font-medium text-foreground">
                        <span>Allow negative stock</span>
                        <Switch
                          checked={sellWhenOutOfStock}
                          onCheckedChange={setSellWhenOutOfStock}
                          aria-label="Allow negative stock"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* GST & Packaging Card (Twin 03 Shipping / Package selector) */}
              <div className="rounded-lg border border-border bg-card p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-foreground">
                    GST &amp; Measuring unit
                  </h2>
                  <Switch
                    checked={gstApplicable}
                    onCheckedChange={setGstApplicable}
                    aria-label="GST applicable"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-text-secondary">
                      {itemType === "service" ? "SAC code" : "HSN code"}
                    </Label>
                    <Input
                      value={hsnSac}
                      onChange={(e) => {
                        setHsnSac(e.target.value);
                        markDirty();
                      }}
                      placeholder={
                        itemType === "service" ? "998314" : "85444999"
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-text-secondary">
                      Primary unit
                    </Label>
                    <Select
                      value={unitId}
                      items={bundle.units.map((u) => ({
                        value: u.id,
                        label: `${u.name}${u.symbol ? ` (${u.symbol})` : ""}`,
                      }))}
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
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-text-secondary">
                    GST tax slab for one unit
                  </Label>
                  <Select
                    value={gstRate}
                    items={GST_RATES}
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

                <div className="grid gap-3 sm:grid-cols-2 pt-1">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-text-secondary">
                      Default godown
                    </Label>
                    <Select
                      value={godownId}
                      items={bundle.godowns.map((g) => ({
                        value: g.id,
                        label: g.name,
                      }))}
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
                    <Label className="text-xs font-medium text-text-secondary">
                      Opening balance date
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
          </div>

          {/* Form Action Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button
              render={<Link href="/items" />}
              variant="outline"
              size="default"
              className="rounded-full px-4 text-xs"
            >
              Discard
            </Button>
            <Button
              variant="primary"
              size="default"
              onClick={handleSave}
              disabled={isPending}
              primaryCta
              className="rounded-full px-5 text-xs font-medium"
            >
              {isPending ? "Saving..." : isNew ? "Save product" : "Save changes"}
            </Button>
          </div>
        </div>

        {/* Right Rail Column (1/3 width — Twins 03, 04, 08) */}
        <div className="rounded-lg border border-border bg-card p-4 divide-y divide-border space-y-4">
          {/* Status & Channels Block (Twin 03 & 04) */}
          <div className="space-y-2.5 pb-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium text-foreground">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    status === "active" ? "bg-success" : "bg-text-secondary",
                  )}
                />
                <span>
                  {status === "active"
                    ? "Active"
                    : status === "draft"
                      ? "Draft"
                      : "Archived"}
                </span>
              </div>
              <PillSelect
                label="Status"
                value={status}
                searchable={false}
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

            <div className="flex items-center gap-2 text-xs text-foreground">
              <StoreIcon className="size-3.5 text-text-secondary shrink-0" />
              <span>All invoicing channels</span>
            </div>

            <div className="flex items-center gap-2 text-xs text-foreground">
              <FileTextIcon className="size-3.5 text-text-secondary shrink-0" />
              <span>GSTR-1 HSN summary linked</span>
            </div>
          </div>

          {/* Category / Type / Vendor / Template rows with searchable + Add popovers (Twins 03, 04, 08) */}
          <div className="space-y-2 pb-4 pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">
                Category
              </span>
              <PillSelect
                label="Category"
                placeholder="Select"
                searchPlaceholder="Search categories"
                searchable
                allowCreate
                value={stockGroupId}
                onChange={(val) => {
                  setStockGroupId(val);
                  markDirty();
                }}
                onCreateOption={(newCat) => {
                  const opt = { value: newCat, label: newCat };
                  setCustomCategories((prev) => [...prev, opt]);
                  setStockGroupId(newCat);
                  markDirty();
                }}
                options={categoryOptions}
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">Type</span>
              <PillSelect
                label="Type"
                placeholder="None"
                searchPlaceholder="Search item types"
                searchable
                allowCreate
                value={itemType}
                onChange={(val) => {
                  setItemType(val);
                  markDirty();
                }}
                onCreateOption={(newType) => {
                  const opt = { value: newType, label: newType };
                  setItemTypeOptions((prev) => [...prev, opt]);
                  setItemType(newType);
                  markDirty();
                }}
                options={itemTypeOptions}
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">
                Vendor
              </span>
              <PillSelect
                label="Vendor"
                placeholder="None"
                searchPlaceholder="Search vendors"
                searchable
                allowCreate
                value={brand}
                onChange={(val) => {
                  setBrand(val);
                  markDirty();
                }}
                onCreateOption={(newVendor) => {
                  const opt = { value: newVendor, label: newVendor };
                  setVendorOptions((prev) => [...prev, opt]);
                  setBrand(newVendor);
                  markDirty();
                }}
                options={vendorOptions}
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">
                Invoice template
              </span>
              <PillSelect
                label="Invoice template"
                searchable={false}
                value={taxInclusive ? "inclusive" : "default"}
                onChange={(val) => {
                  setTaxInclusive(val === "inclusive");
                  markDirty();
                }}
                options={[
                  { value: "default", label: "Default product" },
                  { value: "inclusive", label: "MRP tax-inclusive" },
                ]}
              />
            </div>
          </div>

          {/* Collections Block (Twin 03 & 04) */}
          <div className="space-y-2.5 pb-4 pt-1">
            <span className="block text-xs font-medium text-text-secondary">
              Collections
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {collections.map((col) => (
                <span
                  key={col}
                  className="inline-flex items-center gap-1 rounded-md bg-surface-secondary px-2 py-1 text-xs font-medium text-foreground"
                >
                  <span>{col}</span>
                </span>
              ))}
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => {
                  if (!collections.includes("Wholesale List")) {
                    setCollections((prev) => [...prev, "Wholesale List"]);
                  }
                }}
                className="h-7 rounded-md border-0 bg-surface-secondary px-2.5 text-xs font-medium text-foreground hover:bg-border"
              >
                <PlusIcon className="size-3 text-text-secondary" />
                <span>Add collections</span>
              </Button>
            </div>
          </div>

          {/* Tags Block (Twin 03 & 04) */}
          <div className="space-y-2.5 pt-1">
            <span className="block text-xs font-medium text-text-secondary">
              Tags
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-md bg-surface-secondary px-2 py-1 text-xs font-medium text-foreground"
                >
                  <span>{tag}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove ${tag}`}
                    onClick={() =>
                      setTags((prev) => prev.filter((t) => t !== tag))
                    }
                    className="size-4 p-0 text-text-secondary hover:text-foreground"
                  >
                    <XIcon className="size-2.5" />
                  </Button>
                </span>
              ))}
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => {
                  if (!tags.includes("Fast Moving")) {
                    setTags((prev) => [...prev, "Fast Moving"]);
                  }
                }}
                className="h-7 rounded-md border-0 bg-surface-secondary px-2.5 text-xs font-medium text-foreground hover:bg-border"
              >
                <PlusIcon className="size-3 text-text-secondary" />
                <span>Add tags</span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
