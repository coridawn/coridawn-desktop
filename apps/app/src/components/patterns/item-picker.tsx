"use client";

import * as React from "react";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import { QuickCreateItemDialog } from "@/modules/transactions/components/entry-flow/v3/dialogs/QuickCreateItemDialog";
import { EntityCombobox, type ComboboxOption } from "./entity-combobox";

export interface PickerStockItem {
  id: string;
  name: string;
  unitSymbol: string | null;
  hsnSac: string | null;
  gstRate: string | null;
  buyingPrice: string | null;
  sellingPrice?: string | null;
  itemType: string | null;
  isBatchWise: boolean;
  isSerialWise: boolean;
  trackExpiry?: boolean;
  shelfLifeDays?: number | null;
  defaultGodownId?: string | null;
}

export interface ItemPickerProps {
  id?: string;
  context: "purchase" | "sale" | "grn";
  items: readonly PickerStockItem[];
  value: string | null | undefined;
  onValueChange: (itemId: string, item: PickerStockItem | null) => void;
  onItemCreated?: (created: PickerStockItem) => void;
  placeholder?: string;
  allowCreate?: boolean;
  loading?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  aiSuggested?: boolean;
  className?: string;
}

export function ItemPicker({
  id,
  context,
  items,
  value,
  onValueChange,
  onItemCreated,
  placeholder = "Select item…",
  allowCreate = true,
  loading = false,
  disabled = false,
  invalid = false,
  aiSuggested = false,
  className,
}: ItemPickerProps): React.ReactElement {
  const [optimisticItems, setOptimisticItems] = React.useState<
    PickerStockItem[]
  >([]);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [initialName, setInitialName] = React.useState("");

  const mergedItems = React.useMemo(() => {
    const seen = new Set(items.map((i) => i.id));
    const extras = optimisticItems.filter((i) => !seen.has(i.id));
    return extras.length > 0 ? [...extras, ...items] : items;
  }, [items, optimisticItems]);

  const options = React.useMemo<ComboboxOption<PickerStockItem>[]>(
    () =>
      mergedItems.map((it) => {
        const rate = context === "sale" ? it.sellingPrice : it.buyingPrice;
        const parts: string[] = [];
        if (it.hsnSac) parts.push(`HSN ${it.hsnSac}`);
        if (it.unitSymbol) parts.push(it.unitSymbol);
        if (rate) parts.push(`₹${rate}`);
        if (it.isBatchWise) parts.push("Batch");
        if (it.isSerialWise) parts.push("Serial");

        return {
          id: it.id,
          label: it.name,
          subtitle: parts.length > 0 ? parts.join(" · ") : null,
          badge: it.gstRate ? `${Number(it.gstRate)}% GST` : null,
          badgeVariant: "info-light",
          keywords: `${it.hsnSac ?? ""} ${it.unitSymbol ?? ""} ${it.itemType ?? ""}`,
          meta: it,
        };
      }),
    [mergedItems, context],
  );

  const handleCreated = (created: StockItemOption) => {
    const mapped: PickerStockItem = {
      id: created.id,
      name: created.name,
      unitSymbol: created.baseUnit,
      hsnSac: created.hsnSac,
      gstRate: created.gstRate ?? "0.00",
      buyingPrice: created.standardCost,
      sellingPrice: created.standardSellingPrice,
      itemType: created.itemType,
      isBatchWise: false,
      isSerialWise: false,
    };
    setOptimisticItems((prev) => [mapped, ...prev]);
    onItemCreated?.(mapped);
    onValueChange(mapped.id, mapped);
  };

  return (
    <>
      <EntityCombobox<PickerStockItem>
        id={id}
        ariaLabel="Select item"
        options={options}
        value={value}
        onValueChange={(nextId, opt) =>
          onValueChange(nextId, opt?.meta ?? null)
        }
        placeholder={placeholder}
        searchPlaceholder="Search items by name or HSN/SAC…"
        entityNoun="item"
        entityPlural="items"
        recentsKey={`item:${context}`}
        onCreateNew={
          allowCreate
            ? (typed) => {
                setInitialName(typed);
                setCreateOpen(true);
              }
            : undefined
        }
        loading={loading}
        disabled={disabled}
        invalid={invalid}
        aiSuggested={aiSuggested}
        className={className}
      />

      {allowCreate && (
        <QuickCreateItemDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          initialName={initialName}
          onItemCreated={handleCreated}
        />
      )}
    </>
  );
}
