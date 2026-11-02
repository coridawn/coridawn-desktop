import type { Clock, IsoDate, Period, PeriodKey } from "@indisoftpro/contracts";
import { financialYearOf } from "@indisoftpro/contracts";

function shiftDays(date: IsoDate, days: number): IsoDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(from: IsoDate, to: IsoDate): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/**
 * Turns a period selector choice into concrete inclusive dates, plus the
 * matching previous period when comparison is on. Periods are calendar based,
 * financial year is April to March (D7).
 */
export function resolvePeriod(
  clock: Clock,
  key: PeriodKey,
  options: { compare?: boolean; custom?: { from: IsoDate; to: IsoDate } } = {},
): Period {
  const today = clock.today();
  const compare = options.compare ?? false;

  let from: IsoDate;
  let to: IsoDate;

  if (key === "custom") {
    const custom = options.custom;
    if (!custom) throw new Error("A custom period needs from and to dates");
    from = custom.from;
    to = custom.to;
  } else if (key === "this_month") {
    from = `${today.slice(0, 7)}-01`;
    to = today;
  } else if (key === "last_30_days") {
    from = shiftDays(today, -29);
    to = today;
  } else if (key === "this_quarter") {
    const [year, month] = today.split("-").map(Number) as [number, number];
    const fiscalYearStart = month >= 4 ? year : year - 1;
    const fiscalMonth = (month + 8) % 12;
    const quarterStartMonth = Math.floor(fiscalMonth / 3) * 3 + 4;
    const quarterStartYear =
      quarterStartMonth > 12 ? fiscalYearStart + 1 : fiscalYearStart;
    const monthInYear =
      quarterStartMonth > 12 ? quarterStartMonth - 12 : quarterStartMonth;
    from = `${quarterStartYear}-${String(monthInYear).padStart(2, "0")}-01`;
    to = today;
  } else {
    const fy = financialYearOf(today);
    from = fy.from;
    to = today;
  }

  const period: Period = { key, from, to, compareFrom: null, compareTo: null };
  if (!compare) return period;

  const span = daysBetween(from, to) + 1;
  period.compareTo = shiftDays(from, -1);
  period.compareFrom = shiftDays(from, -span);
  return period;
}

/** Inclusive date span in days. */
export function periodLength(period: Period): number {
  return daysBetween(period.from, period.to) + 1;
}

/** Buckets a period by day when it is short, otherwise by month. */
export function trendGranularity(period: Period): "day" | "month" {
  return periodLength(period) <= 31 ? "day" : "month";
}

export { shiftDays, daysBetween };
