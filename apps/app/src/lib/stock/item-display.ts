import type { ItemMovementRow } from "@coridawn/services/stock";
import { formatQuantityValue } from "@coridawn/ui/components/ui/quantity";

/**
 * Removes internal AI reasoning markers such as "HSN basis: ..." or "(HSN basis: ...)"
 * from user-visible item descriptions.
 */
export function cleanItemDescription(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const cleaned = raw
    // Parenthetical "(HSN basis: ...)" anywhere in the string
    .replace(/\(\s*hsn\s+basis\s*:[^)]*\)/gi, " ")
    // Standalone or trailing clause "HSN basis: ..." (up to sentence boundary or end)
    .replace(/(?:^|[\s|·•—–-]+)hsn\s+basis\s*:[^\n]*/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s|·•—–,-]+|[\s|·•—–,-]+$/g, "")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Formats a stock movement event into a plain human sentence with unit-appropriate
 * quantity precision (e.g. "Stock count: 110 Nos removed from Main Warehouse").
 */
export function formatMovementTimelineSentence(
  movement: Pick<
    ItemMovementRow,
    | "kind"
    | "direction"
    | "quantity"
    | "godownName"
    | "voucherNumber"
    | "grnNumber"
  >,
  decimalPlaces?: number,
  unitSymbol?: string | null,
): string {
  const unit = unitSymbol?.trim() || "units";
  const qtyText = formatQuantityValue(
    movement.quantity,
    decimalPlaces,
    unitSymbol ?? undefined,
  );
  const qtyWithUnit = `${qtyText} ${unit}`;
  const godown = movement.godownName?.trim() || "Primary godown";
  const isOut = movement.direction === "out";

  switch (movement.kind) {
    case "count":
      return `Stock count: ${qtyWithUnit} ${isOut ? "removed from" : "added to"} ${godown}`;
    case "opening":
      return `Opening stock: ${qtyWithUnit} recorded in ${godown}`;
    case "transfer":
      return `Transfer: ${qtyWithUnit} ${isOut ? "moved out of" : "received in"} ${godown}`;
    default: {
      const ref = movement.grnNumber || movement.voucherNumber;
      const prefix = isOut ? "Issue" : "Receipt";
      const refTag = ref ? ` (${ref})` : "";
      return `${prefix}${refTag}: ${qtyWithUnit} ${isOut ? "removed from" : "added to"} ${godown}`;
    }
  }
}
