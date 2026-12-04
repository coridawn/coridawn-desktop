import Decimal from "decimal.js";

/**
 * Configures global Decimal.js precision & rounding per Money Law (I19).
 */
export function ensureMoneyDecimalConfig(): void {
  Decimal.set({
    precision: 40,
    rounding: Decimal.ROUND_HALF_UP,
    toExpNeg: -30,
    toExpPos: 30,
  });
}

ensureMoneyDecimalConfig();

export function D(value: Decimal.Value): Decimal {
  ensureMoneyDecimalConfig();
  return new Decimal(value);
}

/**
 * Formats a Decimal to exact `dp` fractional digits using ROUND_HALF_UP
 * without touching JS `number` or `.toFixed()`.
 */
export function formatFixed(value: Decimal.Value, dp: number): string {
  const rounded = D(value).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
  const raw = rounded.toString();
  if (dp <= 0) return raw;
  const dot = raw.indexOf(".");
  if (dot === -1) return `${raw}.${"0".repeat(dp)}`;
  const frac = raw.slice(dot + 1);
  return `${raw}${"0".repeat(Math.max(0, dp - frac.length))}`;
}

export function formatMoney(value: Decimal.Value): string {
  return formatFixed(value, 2);
}

export function formatQty(value: Decimal.Value): string {
  return formatFixed(value, 4);
}
