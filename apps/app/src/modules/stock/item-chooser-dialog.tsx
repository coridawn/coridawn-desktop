"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { MoneyInput } from "@indisoftpro/ui/components/ui/money";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  PackageIcon,
  FileTextIcon,
  WarehouseIcon,
  ArrowRightIcon,
  ChevronLeftIcon,
} from "@indisoftpro/ui/components/ui/icons";
import type {
  GodownRow,
  StockGroupRow,
  UnitRow,
} from "@indisoftpro/services/stock";
import { saveItemAction } from "@/app/(shell)/items/actions";
import {
  GodownOpeningStockGrid,
  createEmptyOpeningRow,
  type GodownOpeningRow,
} from "@/components/patterns/godown-opening-stock-grid";

export type ItemType = "stock" | "service" | "non-stock";

interface ItemChooserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  units: UnitRow[];
  godowns: GodownRow[];
  groups: StockGroupRow[];
  onItemSaved?: () => void;
}

export function ItemChooserDialog({
  open,
  onOpenChange,
  units,
  godowns,
  groups: _groups,
  onItemSaved,
}: ItemChooserDialogProps) {
  const router = useRouter();
  const [step, setStep] = React.useState<"choose" | "form">("choose");
  const [itemType, setItemType] = React.useState<ItemType>("stock");
  const [isPending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);

  // Form state
  const [name, setName] = React.useState("");
  const [alias, setAlias] = React.useState("");
  const [unitId, setUnitId] = React.useState(units[0]?.id ?? "");
  const [sellingPrice, setSellingPrice] = React.useState("");
  const [buyingPrice, setBuyingPrice] = React.useState("");
  const [hsnSac, setHsnSac] = React.useState("");
  const isMultiGodown = godowns.length > 1;
  const [openingDate, setOpeningDate] = React.useState("2026-04-01");
  const [openingRows, setOpeningRows] = React.useState<GodownOpeningRow[]>(
    () => [
      createEmptyOpeningRow(isMultiGodown ? "" : (godowns[0]?.id ?? ""), ""),
    ],
  );

  const resetState = () => {
    setStep("choose");
    setItemType("stock");
    setName("");
    setAlias("");
    setSellingPrice("");
    setBuyingPrice("");
    setHsnSac("");
    setOpeningRows([
      createEmptyOpeningRow(isMultiGodown ? "" : (godowns[0]?.id ?? ""), ""),
    ]);
    setError(null);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) resetState();
    onOpenChange(nextOpen);
  };

  const selectType = (type: ItemType) => {
    setItemType(type);
    setStep("form");
  };

  const handleAdvanced = () => {
    onOpenChange(false);
    const params = new URLSearchParams();
    params.set("type", itemType);
    if (name) params.set("name", name);
    router.push(`/items/new?${params.toString()}`);
  };

  const handleSave = () => {
    if (!name.trim()) {
      setError("Please enter an item name.");
      return;
    }
    const isStock = itemType === "stock";
    const positiveOpeningRows = isStock
      ? openingRows.filter((r) => Number(r.quantity.trim() || "0") > 0)
      : [];
    if (isMultiGodown && positiveOpeningRows.some((r) => !r.godownId)) {
      setError(
        "Select a godown for every opening stock row with quantity > 0.",
      );
      return;
    }
    setError(null);

    startTransition(async () => {
      const res = await saveItemAction({
        name: name.trim(),
        alias: alias.trim() || null,
        unitId: unitId || null,
        hsnSac: hsnSac.trim() || null,
        sellingPrice: sellingPrice.trim() || null,
        buyingPrice: buyingPrice.trim() || null,
        openingDate: isStock && openingDate ? String(openingDate) : undefined,
        openingBalances:
          positiveOpeningRows.length > 0
            ? positiveOpeningRows.map((r) => ({
                godownId: r.godownId || null,
                quantity: r.quantity.trim(),
                rate: r.rate.trim() || buyingPrice.trim() || "0.00",
              }))
            : undefined,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onOpenChange(false);
      resetState();
      onItemSaved?.();
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPopup className="max-w-xl p-0 overflow-hidden rounded-2xl bg-card shadow-modal">
        {step === "choose" ? (
          <div className="p-6 space-y-5">
            <DialogHeader className="space-y-1.5">
              <DialogTitle className="text-lg font-semibold text-foreground">
                What are you adding?
              </DialogTitle>
              <DialogDescription className="text-xs text-text-secondary">
                Select the type of item to configure the correct inventory, unit
                and tax fields.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-3">
              {/* Option 1: Stock Item */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => selectType("stock")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    selectType("stock");
                  }
                }}
                className="group flex cursor-pointer items-start gap-4 rounded-xl border border-border p-4 transition-colors hover:border-interactive-primary/50 hover:bg-surface-secondary/40"
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-primary group-hover:bg-card group-hover:shadow-(--p-shadow-100) transition-colors">
                  <PackageIcon className="size-5" />
                </div>
                <div className="space-y-1 flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                      Stock item (Goods)
                    </span>
                    <ArrowRightIcon className="size-4 text-text-secondary group-hover:text-foreground group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <p className="text-xs text-text-secondary leading-normal">
                    Physical products you buy, count and sell. Tracks stock
                    quantities, opening inventory, reorder alerts and godowns.
                  </p>
                </div>
              </div>

              {/* Option 2: Service */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => selectType("service")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    selectType("service");
                  }
                }}
                className="group flex cursor-pointer items-start gap-4 rounded-xl border border-border p-4 transition-colors hover:border-interactive-primary/50 hover:bg-surface-secondary/40"
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-chart-2 group-hover:bg-card group-hover:shadow-(--p-shadow-100) transition-colors">
                  <FileTextIcon className="size-5" />
                </div>
                <div className="space-y-1 flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                      Service
                    </span>
                    <ArrowRightIcon className="size-4 text-text-secondary group-hover:text-foreground group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <p className="text-xs text-text-secondary leading-normal">
                    Intangible services like consulting, repairs, installation,
                    delivery or labour. Uses SAC codes with zero inventory
                    tracking.
                  </p>
                </div>
              </div>

              {/* Option 3: Item without stock count */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => selectType("non-stock")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    selectType("non-stock");
                  }
                }}
                className="group flex cursor-pointer items-start gap-4 rounded-xl border border-border p-4 transition-colors hover:border-interactive-primary/50 hover:bg-surface-secondary/40"
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-chart-4 group-hover:bg-card group-hover:shadow-(--p-shadow-100) transition-colors">
                  <WarehouseIcon className="size-5" />
                </div>
                <div className="space-y-1 flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                      Item without stock count
                    </span>
                    <ArrowRightIcon className="size-4 text-text-secondary group-hover:text-foreground group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <p className="text-xs text-text-secondary leading-normal">
                    Goods you buy or sell where you do not need inventory
                    balances (e.g. consumables, packing supplies, raw expenses).
                  </p>
                </div>
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-border flex items-center justify-between">
              <Button
                variant="tertiary"
                size="sm"
                onClick={handleAdvanced}
                className="text-xs text-text-secondary hover:text-foreground"
              >
                Open full 2-column page →
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <Button
                variant="tertiary"
                size="sm"
                onClick={() => setStep("choose")}
                className="h-7 px-2 text-xs text-text-secondary hover:text-foreground gap-1"
              >
                <ChevronLeftIcon className="size-3.5" />
                <span>Back</span>
              </Button>
              <span className="text-xs font-semibold text-foreground capitalize">
                {itemType === "stock"
                  ? "Stock Item (Goods)"
                  : itemType === "service"
                    ? "Service"
                    : "Non-stock Item"}
              </span>
              <Button
                variant="tertiary"
                size="sm"
                onClick={handleAdvanced}
                className="h-7 px-2 text-xs text-primary"
              >
                Advanced →
              </Button>
            </div>

            {error && (
              <div className="rounded-lg bg-critical/10 border border-critical/20 p-2.5 text-xs text-critical">
                {error}
              </div>
            )}

            <div className="space-y-4 max-h-[60vh] overflow-y-auto px-0.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-medium">Item name *</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={
                      itemType === "service"
                        ? "e.g. AC Repair & Servicing"
                        : "e.g. Basmati Rice 5kg"
                    }
                    autoFocus
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Item code / SKU</Label>
                  <Input
                    value={alias}
                    onChange={(e) => setAlias(e.target.value)}
                    placeholder="e.g. ITM-001"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Measuring unit</Label>
                  <Select
                    items={units.map((u) => ({
                      value: u.id,
                      label: `${u.name}${u.symbol ? ` (${u.symbol})` : ""}`,
                    }))}
                    value={unitId}
                    onValueChange={(val) => {
                      if (val) setUnitId(val);
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select unit" />
                    </SelectTrigger>
                    <SelectPopup>
                      {units.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name} {u.symbol ? `(${u.symbol})` : ""}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">
                    Selling price (₹)
                  </Label>
                  <MoneyInput
                    value={sellingPrice}
                    onChange={setSellingPrice}
                    placeholder="0.00"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">
                    Purchase price (₹)
                  </Label>
                  <MoneyInput
                    value={buyingPrice}
                    onChange={setBuyingPrice}
                    placeholder="0.00"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-medium">
                    {itemType === "service" ? "SAC Code" : "HSN Code"}
                  </Label>
                  <Input
                    value={hsnSac}
                    onChange={(e) => setHsnSac(e.target.value)}
                    placeholder={
                      itemType === "service" ? "e.g. 9987" : "e.g. 1006"
                    }
                  />
                </div>
              </div>

              {/* Stock item specific fields */}
              {itemType === "stock" && (
                <div className="rounded-xl border border-border bg-surface-secondary/30 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      Opening stock
                    </span>
                    <div className="flex items-center gap-2">
                      <Label className="text-xs text-muted-foreground">
                        As at
                      </Label>
                      <DateField
                        value={openingDate}
                        onChange={setOpeningDate}
                      />
                    </div>
                  </div>
                  <GodownOpeningStockGrid
                    godowns={godowns}
                    rows={openingRows}
                    onChange={setOpeningRows}
                    defaultRate={buyingPrice.trim()}
                    compact
                  />
                </div>
              )}
            </div>

            <DialogFooter className="pt-3 border-t border-border flex items-center justify-between">
              <Button
                variant="tertiary"
                size="sm"
                onClick={handleAdvanced}
                className="text-xs text-text-secondary hover:text-foreground"
              >
                Add more details (full page) →
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onOpenChange(false)}
                  disabled={isPending}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSave}
                  disabled={isPending}
                  className="rounded-full px-4"
                  loading={isPending}
                >
                  Add item
                </Button>
              </div>
            </DialogFooter>
          </div>
        )}
      </DialogPopup>
    </Dialog>
  );
}
