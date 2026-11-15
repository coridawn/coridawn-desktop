import type { StockItemRow } from "@indisoftpro/services/stock";

export type StockItemLike = Pick<
  StockItemRow,
  "openingQuantity" | "reorderLevel" | "hsnSac" | "unitId"
> &
  Partial<Pick<StockItemRow, "currentStock">>;

/**
 * Checks whether an item is categorized as a Service.
 * Services typically carry an SAC starting with "99" or have no associated measurement unit.
 */
export function isServiceItem(
  item: Pick<StockItemRow, "hsnSac" | "unitId">,
): boolean {
  return Boolean(item.hsnSac?.trim().startsWith("99") || !item.unitId);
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
