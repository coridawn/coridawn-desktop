import {
  isLowStockStatus,
  isNonStockItemType,
  isOutOfStockStatus,
  isServiceItemType,
  isStockTrackedItem,
} from "@coridawn/contracts";
import type { StockItemRow } from "@coridawn/services/stock";

export type StockItemLike = Pick<
  StockItemRow,
  "openingQuantity" | "reorderLevel" | "hsnSac" | "unitId"
> &
  Partial<Pick<StockItemRow, "currentStock" | "itemType" | "baseUnit">>;

/**
 * Checks whether an item is categorized as a Service.
 * Explicit `itemType === "service"` ALWAYS takes precedence even when a service
 * carries a billing unit (e.g. Hrs, Nos, Visits).
 */
export function isServiceItem(
  item: Partial<
    Pick<
      StockItemRow,
      "hsnSac" | "unitId" | "itemType" | "baseUnit" | "openingQuantity"
    >
  >,
): boolean {
  if (item.itemType != null && item.itemType.trim() !== "") {
    return isServiceItemType(item.itemType);
  }
  const hasAnyUnit = Boolean(
    item.unitId ||
    (item.baseUnit?.trim() &&
      item.baseUnit.trim().toLowerCase() !== "not applicable"),
  );
  const hasOpeningQty = Number(item.openingQuantity ?? 0) !== 0;
  if (hasAnyUnit || hasOpeningQty) return false;
  if (item.hsnSac?.trim().startsWith("99")) return true;
  return false;
}

/** Checks whether an item is categorized as Non-stock (consumables / charges without inventory tracking). */
export function isNonStockItem(
  item: Partial<Pick<StockItemRow, "itemType">>,
): boolean {
  return isNonStockItemType(item.itemType);
}

/** True ONLY for physical inventory-tracked stock items. */
export function tracksInventory(
  item: Partial<
    Pick<
      StockItemRow,
      "hsnSac" | "unitId" | "itemType" | "baseUnit" | "openingQuantity"
    >
  >,
): boolean {
  if (isServiceItem(item) || isNonStockItem(item)) return false;
  return isStockTrackedItem(item.itemType);
}

/** Checks live stock level (low = 0 < quantity <= reorderLevel via shared @coridawn/contracts classifier). */
export function isLowStock(
  item: Pick<StockItemRow, "openingQuantity" | "reorderLevel"> &
    Partial<
      Pick<
        StockItemRow,
        "currentStock" | "hsnSac" | "unitId" | "itemType" | "baseUnit"
      >
    >,
): boolean {
  if (!tracksInventory(item)) return false;
  return isLowStockStatus({
    quantity: item.currentStock ?? item.openingQuantity ?? "0",
    reorderLevel: item.reorderLevel,
    isService: false,
  });
}

/**
 * Checks whether an item is out of stock (quantity <= 0) using live ledger balance.
 * Services and non-stock items are never marked out of stock.
 */
export function isOutOfStock(
  item: Pick<StockItemRow, "openingQuantity" | "hsnSac" | "unitId"> &
    Partial<Pick<StockItemRow, "currentStock" | "itemType" | "baseUnit">>,
): boolean {
  if (!tracksInventory(item)) return false;
  return isOutOfStockStatus({
    quantity: item.currentStock ?? item.openingQuantity ?? "0",
    reorderLevel: null,
    isService: false,
  });
}
