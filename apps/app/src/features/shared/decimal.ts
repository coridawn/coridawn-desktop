import Decimal from "decimal.js";

/**
 * Canonical shared Money Law helper for Lane D controlling features
 * (manufacturing, banking, cpc, consolidation):
 * precision 40, ROUND_HALF_UP, zero JS number arithmetic or `.toFixed()`.
 */
export const AppDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

export type AppDecimalValue = InstanceType<typeof AppDecimal>;

export const ZERO = new AppDecimal(0);
export const ONE = new AppDecimal(1);
export const HUNDRED = new AppDecimal(100);

export function toDecimal(
  value: string | AppDecimalValue | null | undefined,
): AppDecimalValue {
  if (value === null || value === undefined || value === "") {
    return ZERO;
  }
  if (value instanceof AppDecimal) {
    return value;
  }
  const cleaned = value
    .trim()
    .replaceAll(",", "")
    .replaceAll("₹", "")
    .replaceAll("INR", "")
    .trim();
  if (!cleaned) {
    return ZERO;
  }
  return new AppDecimal(cleaned);
}

export function padDecimal(value: AppDecimalValue, dp: number): string {
  const rounded = value.toDecimalPlaces(dp, AppDecimal.ROUND_HALF_UP);
  const str = rounded.toString();
  if (str === "-0") {
    return dp === 0 ? "0" : `0.${"0".repeat(dp)}`;
  }
  if (dp === 0) {
    return str;
  }
  const [intPart, fracPart = ""] = str.split(".");
  return `${intPart}.${fracPart.padEnd(dp, "0")}`;
}

export function formatMoney(value: AppDecimalValue): string {
  return padDecimal(value, 2);
}

export function formatRate(value: AppDecimalValue): string {
  return padDecimal(value, 6);
}

export function formatQty(value: AppDecimalValue): string {
  return padDecimal(value, 6);
}

export function formatPct(value: AppDecimalValue, dp = 4): string {
  return padDecimal(value, dp);
}
