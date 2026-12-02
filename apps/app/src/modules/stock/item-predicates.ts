import type { StockItemRow } from "@indisoftpro/services/stock";

export type StockItemLike = Pick<
  StockItemRow,
  "openingQuantity" | "reorderLevel" | "hsnSac" | "unitId"
> &
  Partial<Pick<StockItemRow, "currentStock" | "itemType" | "baseUnit">>;

/**
 * Checks whether an item is categorized as a Service.
 * Services are explicitly marked `itemType === 'service'`, carry an SAC
 * starting with "99", or lack any unit / baseUnit / opening stock footprint.
 */
export function isServiceItem(
  item: Pick<StockItemRow, "hsnSac" | "unitId"> &
    Partial<Pick<StockItemRow, "itemType" | "baseUnit" | "openingQuantity">>,
): boolean {
  if (item.itemType === "service") return true;
  if (item.hsnSac?.trim().startsWith("99")) return true;
  const hasAnyUnit = Boolean(item.unitId || item.baseUnit?.trim());
  const hasOpeningQty = Number(item.openingQuantity ?? 0) !== 0;
  return !hasAnyUnit && !hasOpeningQty;
}

/** Checks live stock level (falling back to openingQuantity in isolated unit checks). */
export function isLowStock(
  item: Pick<StockItemRow, "openingQuantity" | "reorderLevel"> &
    Partial<Pick<StockItemRow, "currentStock">>,
): boolean {
  const qty = Number(item.currentStock ?? item.openingQuantity ?? 0);
  const reorder = Number(item.reorderLevel || 0);
  return reorder > 0 && qty <= reorder && qty > 0;
}

/**
 * Checks whether an item is out of stock using live ledger balance.
 * Services are never marked out of stock.
 */
export function isOutOfStock(
  item: Pick<StockItemRow, "openingQuantity" | "hsnSac" | "unitId"> &
    Partial<Pick<StockItemRow, "currentStock">>,
): boolean {
  if (isServiceItem(item)) return false;
  const qty = Number(item.currentStock ?? item.openingQuantity ?? 0);
  return qty <= 0;
}
