"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { normalizeItemType, type ItemType } from "@coridawn/contracts";
import {
  formatMultiUnitStock,
  resolveItemUnitHierarchy,
  resolveUnitRate,
  type UnitConversionInputRow,
} from "@coridawn/services/inventory/unit-conversion";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import { QuickCreateItemDialog } from "@/modules/transactions/components/entry-flow/v3/dialogs/QuickCreateItemDialog";
import { EntityCombobox, type ComboboxOption } from "./entity-combobox";

export interface PickerStockItem {
  id: string;
  name: string;
  unitId?: string | null;
  unitSymbol: string | null;
  unitName?: string | null;
  defaultPurchaseUnitId?: string | null;
  defaultPurchaseUnit?: string | null;
  defaultSalesUnitId?: string | null;
  defaultSalesUnit?: string | null;
  unitConversions?: UnitConversionInputRow[];
  currentStock?: string | null;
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
  stockGroupId?: string | null;
  stockGroupName?: string | null;
  stockCategoryId?: string | null;
  stockCategoryName?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  expenseAccountId?: string | null;
  incomeAccountId?: string | null;
  resolvedGroupCostCentreId?: string | null;
  resolvedGroupCostCentreName?: string | null;
  resolvedGroupProfitCentreId?: string | null;
  resolvedGroupProfitCentreName?: string | null;
  isActive?: boolean;
}

/**
 * Formats stored numeric(18,6) item rates cleanly to 2-decimal INR with
 * Indian comma grouping via Decimal.js (zero JS float arithmetic).
 */
export function formatPickerInr(
  rawRate: string | null | undefined,
): string | null {
  if (!rawRate || rawRate.trim() === "") return null;
  try {
    const fixed = new Decimal(rawRate.trim()).toFixed(2);
    const negative = fixed.startsWith("-");
    const unsigned = negative ? fixed.slice(1) : fixed;
    const [intPart = "0", decPart = "00"] = unsigned.split(".");
    const grouped =
      intPart.length <= 3
        ? intPart
        : `${intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${intPart.slice(-3)}`;
    return `${negative ? "-" : ""}₹${grouped}.${decPart}`;
  } catch {
    return null;
  }
}

export interface ItemPickerProps {
  id?: string;
  context: "purchase" | "sale" | "grn";
  items: readonly PickerStockItem[];
  value: string | null | undefined;
  onValueChange: (itemId: string, item: PickerStockItem | null) => void;
  onItemCreated?: (created: PickerStockItem) => void;
  allowedItemTypes?: readonly ItemType[];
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
  allowedItemTypes,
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

  const effectiveAllowed = React.useMemo<readonly ItemType[] | null>(() => {
    if (allowedItemTypes && allowedItemTypes.length > 0) return allowedItemTypes;
    if (context === "grn") return ["stock"];
    return null;
  }, [allowedItemTypes, context]);

  const mergedItems = React.useMemo(() => {
    const seen = new Set(items.map((i) => i.id));
    const extras = optimisticItems.filter((i) => !seen.has(i.id));
    const combined = extras.length > 0 ? [...extras, ...items] : items;
    return combined.filter((it) => {
      if (it.isActive === false && it.id !== value) return false;
      if (effectiveAllowed && it.id !== value) {
        return effectiveAllowed.includes(normalizeItemType(it.itemType));
      }
      return true;
    });
  }, [items, optimisticItems, value, effectiveAllowed]);

  const options = React.useMemo<ComboboxOption<PickerStockItem>[]>(
    () =>
      mergedItems.map((it) => {
        const txKind = context === "sale" ? "sale" : "purchase";
        const hierarchy = resolveItemUnitHierarchy({
          unitId: it.unitId,
          unitSymbol: it.unitSymbol,
          unitName: it.unitName,
          defaultPurchaseUnitId: it.defaultPurchaseUnitId,
          defaultSalesUnitId: it.defaultSalesUnitId,
          buyingPrice: it.buyingPrice,
          sellingPrice: it.sellingPrice,
          unitConversions: it.unitConversions,
        });
        const preferredUnitId =
          txKind === "sale"
            ? hierarchy.defaultSalesUnitId
            : hierarchy.defaultPurchaseUnitId;
        const resolvedRate = resolveUnitRate({
          targetUnitId: preferredUnitId,
          targetUnitSymbol:
            txKind === "sale"
              ? it.defaultSalesUnit
              : it.defaultPurchaseUnit,
          transactionKind: txKind,
          item: {
            unitId: it.unitId,
            unitSymbol: it.unitSymbol,
            unitName: it.unitName,
            buyingPrice: it.buyingPrice,
            sellingPrice: it.sellingPrice,
            unitConversions: it.unitConversions,
          },
        });
        const formattedPrice = formatPickerInr(resolvedRate.ratePerEnteredUnit);
        const type = normalizeItemType(it.itemType);
        const parts: string[] = [];
        parts.push(
          type === "service"
            ? "Service"
            : type === "non-stock"
              ? "Non-stock"
              : "Stock",
        );
        if (it.hsnSac) {
          parts.push(`${type === "service" ? "SAC" : "HSN"} ${it.hsnSac}`);
        }
        if (
          type === "stock" &&
          it.currentStock !== undefined &&
          it.currentStock !== null
        ) {
          const stockFmt = formatMultiUnitStock({
            baseQty: it.currentStock,
            baseUnitSymbol: hierarchy.baseUnitSymbol,
            conversions: it.unitConversions,
          });
          const label =
            stockFmt.compoundDisplay !== stockFmt.baseDisplay
              ? `${stockFmt.compoundDisplay} (${stockFmt.baseDisplay}) in stock`
              : `${stockFmt.baseDisplay} in stock`;
          parts.push(label);
        } else if (resolvedRate.unitSymbol || it.unitSymbol) {
          parts.push(resolvedRate.unitSymbol || it.unitSymbol || "");
        }
        if (formattedPrice) {
          parts.push(
            `${formattedPrice}${resolvedRate.unitSymbol ? ` / ${resolvedRate.unitSymbol}` : ""}`,
          );
        }
        if (type === "stock" && it.isBatchWise) parts.push("Batch");
        if (type === "stock" && it.isSerialWise) parts.push("Serial");

        let gstBadge: string | null = null;
        if (it.gstRate && it.gstRate.trim() !== "") {
          try {
            gstBadge = `${new Decimal(it.gstRate).toDecimalPlaces(2).toString()}% GST`;
          } catch {
            gstBadge = null;
          }
        }

        const badge =
          gstBadge ??
          (type === "service"
            ? "Service"
            : type === "non-stock"
              ? "Non-stock"
              : null);

        return {
          id: it.id,
          label: it.name,
          subtitle: parts.length > 0 ? parts.join(" · ") : null,
          badge,
          badgeVariant:
            type === "service"
              ? "neutral"
              : type === "non-stock"
                ? "warning-light"
                : "info-light",
          keywords: `${it.hsnSac ?? ""} ${it.unitSymbol ?? ""} ${type} ${it.stockGroupName ?? ""} ${it.stockCategoryName ?? ""}`,
          meta: it,
        };
      }),
    [mergedItems, context],
  );

  const handleCreated = (created: StockItemOption) => {
    const mapped: PickerStockItem = {
      id: created.id,
      name: created.name,
      unitId: created.unitId ?? null,
      unitSymbol: created.baseUnit,
      defaultPurchaseUnitId: created.defaultPurchaseUnitId ?? null,
      defaultPurchaseUnit: created.defaultPurchaseUnit ?? null,
      defaultSalesUnitId: created.defaultSalesUnitId ?? null,
      defaultSalesUnit: created.defaultSalesUnit ?? null,
      unitConversions: created.unitConversions ?? [],
      currentStock: created.currentStock ?? null,
      hsnSac: created.hsnSac,
      gstRate: created.gstRate ?? "0.00",
      buyingPrice: created.standardCost,
      sellingPrice: created.standardSellingPrice,
      itemType: created.itemType,
      isBatchWise: Boolean(created.isBatchWise),
      isSerialWise: Boolean(created.isSerialWise),
      trackExpiry: Boolean(created.trackExpiry),
      shelfLifeDays: created.shelfLifeDays ?? null,
      defaultGodownId: created.defaultGodownId ?? null,
      stockGroupId: created.stockGroupId ?? null,
      stockGroupName: created.stockGroupName ?? null,
      stockCategoryId: created.stockCategoryId ?? null,
      stockCategoryName: created.stockCategoryName ?? null,
      defaultCostCentreId: created.defaultCostCentreId ?? null,
      defaultProfitCentreId: created.defaultProfitCentreId ?? null,
      resolvedGroupCostCentreId: created.resolvedGroupCostCentreId ?? null,
      resolvedGroupCostCentreName: created.resolvedGroupCostCentreName ?? null,
      resolvedGroupProfitCentreId: created.resolvedGroupProfitCentreId ?? null,
      resolvedGroupProfitCentreName:
        created.resolvedGroupProfitCentreName ?? null,
      isActive: true,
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
