import Decimal from "decimal.js";

/**
 * Shared Decimal.js configuration for Lane A billing & approval math.
 * Money Law: precision 40, ROUND_HALF_UP, zero JS float arithmetic.
 */
export const MoneyDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

export type MoneyInput = string | Decimal;

export function toMoneyDecimal(value: MoneyInput): Decimal {
  if (value instanceof Decimal) {
    return new MoneyDecimal(value.toString());
  }
  const trimmed = value.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid decimal money string: "${value}"`);
  }
  return new MoneyDecimal(trimmed);
}

export function formatInr(value: MoneyInput): string {
  return toMoneyDecimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}
