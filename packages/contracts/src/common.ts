import { z } from "zod";

/**
 * Money crosses every contract boundary as a decimal string, never a JS number.
 * `numeric(18,2)` in the database, `Decimal` from decimal.js in code.
 */
export const moneySchema = z
  .string()
  .regex(
    /^-?\d+(\.\d{1,2})?$/,
    "Money must be a decimal string with at most 2 places",
  );

export const quantitySchema = z
  .string()
  .regex(/^-?\d+(\.\d{1,6})?$/, "Quantity must be a decimal string");

/** ISO calendar date, YYYY-MM-DD. Rendered as dd/mm/yyyy in the UI (D7). */
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

export type Money = string;
export type Quantity = string;
export type IsoDate = string;

export const ZERO: Money = "0.00";

/** Financial year runs April to March (D7). */
export function financialYearOf(date: IsoDate): {
  name: string;
  from: IsoDate;
  to: IsoDate;
} {
  const [year, month] = date.split("-").map(Number) as [number, number];
  const startYear = month >= 4 ? year : year - 1;
  const nextShort = String(startYear + 1).slice(-2);
  return {
    name: `FY ${startYear}-${nextShort}`,
    from: `${startYear}-04-01`,
    to: `${startYear + 1}-03-31`,
  };
}

export type PeriodKey =
  "this_month" | "last_30_days" | "this_quarter" | "this_fy" | "custom";

export interface Period {
  key: PeriodKey;
  /** Inclusive, YYYY-MM-DD. */
  from: IsoDate;
  /** Inclusive, YYYY-MM-DD. */
  to: IsoDate;
  /** Set when "compare to previous period" is on; same length as from..to. */
  compareFrom?: IsoDate | null;
  compareTo?: IsoDate | null;
}

/** Everything a report or dashboard query needs to stay inside one tenant. */
export interface ReportScope {
  companyId: string;
  /** Acting user. RLS needs app.user_id set on every query, so it travels with the scope. */
  userId: string;
  period: Period;
}
