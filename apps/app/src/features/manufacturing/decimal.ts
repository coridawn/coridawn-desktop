import Decimal from "decimal.js";

/**
 * Coridawn Money Law: precision 40, ROUND_HALF_UP.
 * Zero JS number arithmetic or `.toFixed()` calls on money, rates, or quantities.
 */
export const MfgDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

export type MfgDecimalValue = InstanceType<typeof MfgDecimal>;

export const ZERO = new MfgDecimal(0);
export const ONE = new MfgDecimal(1);
export const HUNDRED = new MfgDecimal(100);

export function toDecimal(value: string | MfgDecimalValue | null | undefined): MfgDecimalValue {
  if (value === null || value === undefined || value === "") {
    return ZERO;
  }
  if (value instanceof MfgDecimal) {
    return value;
  }
  const cleaned = value.trim().replaceAll(",", "");
  if (!cleaned) {
    return ZERO;
  }
  return new MfgDecimal(cleaned);
}

export function padDecimal(value: MfgDecimalValue, dp: number): string {
  const rounded = value.toDecimalPlaces(dp, MfgDecimal.ROUND_HALF_UP);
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

export function formatMoney(value: MfgDecimalValue): string {
  return padDecimal(value, 2);
}

export function formatRate(value: MfgDecimalValue): string {
  return padDecimal(value, 6);
}

export function formatQty(value: MfgDecimalValue): string {
  return padDecimal(value, 6);
}

export function formatPct(value: MfgDecimalValue): string {
  return padDecimal(value, 4);
}
