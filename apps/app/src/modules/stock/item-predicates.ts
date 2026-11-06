import type { StockItemRow } from "@indisoftpro/services/stock";

export type StockItemLike = Pick<
  StockItemRow,
  "openingQuantity" | "reorderLevel" | "hsnSac" | "unitId"
>;

/**
 * Checks whether an item is categorized as a Service.
 * Services typically carry an SAC starting with "99" or have no associated measurement unit.
 */
export function isServiceItem(
  item: Pick<StockItemRow, "hsnSac" | "unitId">,
): boolean {
  return Boolean(item.hsnSac?.trim().startsWith("99") || !item.unitId);
}

/**
 * Checks whether an item is low in stock based on reorder level.
 * NOTE: As designed in the current architecture, this check evaluates openingQuantity
 * rather than live ledger balance. Retained per instruction.
 */
export function isLowStock(
  item: Pick<StockItemRow, "openingQuantity" | "reorderLevel">,
): boolean {
  const qty = Number(item.openingQuantity || 0);
  const reorder = Number(item.reorderLevel || 0);
  return reorder > 0 && qty <= reorder && qty > 0;
}

/**
 * Checks whether an item is out of stock.
 * Services are never marked out of stock.
 * NOTE: This check evaluates openingQuantity rather than live ledger balance.
 * Retained per instruction.
 */
export function isOutOfStock(
  item: Pick<StockItemRow, "openingQuantity" | "hsnSac" | "unitId">,
): boolean {
  if (isServiceItem(item)) return false;
  const qty = Number(item.openingQuantity || 0);
  return qty <= 0;
}
