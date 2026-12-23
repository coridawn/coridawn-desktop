import Decimal from "decimal.js";

/**
 * Coridawn Money Law: precision 40, ROUND_HALF_UP.
 */
export const BankDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

export type BankDecimalValue = InstanceType<typeof BankDecimal>;

export const ZERO = new BankDecimal(0);
export const HUNDRED = new BankDecimal(100);

export function toDecimal(value: string | BankDecimalValue | null | undefined): BankDecimalValue {
  if (value === null || value === undefined || value === "") {
    return ZERO;
  }
  if (value instanceof BankDecimal) {
    return value;
  }
  const cleaned = value.trim().replaceAll(",", "").replaceAll("₹", "").replaceAll("INR", "").trim();
  if (!cleaned) {
    return ZERO;
  }
  return new BankDecimal(cleaned);
}

export function padDecimal(value: BankDecimalValue, dp: number): string {
  const rounded = value.toDecimalPlaces(dp, BankDecimal.ROUND_HALF_UP);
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

export function formatMoney(value: BankDecimalValue): string {
  return padDecimal(value, 2);
}

export function formatPct(value: BankDecimalValue): string {
  return padDecimal(value, 2);
}
