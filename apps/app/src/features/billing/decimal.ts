import Decimal from "decimal.js";
import { AppDecimal, formatMoney, toDecimal } from "../shared/decimal";

/**
 * Shared Decimal.js facade for Lane A billing & approval math.
 * Delegates to canonical `../shared/decimal` (precision 40, ROUND_HALF_UP, zero `.toFixed()`).
 */
export const MoneyDecimal = AppDecimal;

export type MoneyInput = string | Decimal;

export function toMoneyDecimal(value: MoneyInput): Decimal {
  if (value instanceof Decimal) {
    return new MoneyDecimal(value.toString());
  }
  const trimmed = value.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid decimal money string: "${value}"`);
  }
  return toDecimal(trimmed);
}

export function formatInr(value: MoneyInput): string {
  return formatMoney(toMoneyDecimal(value));
}
