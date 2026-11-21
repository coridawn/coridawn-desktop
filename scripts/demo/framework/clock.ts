import {
  fixedClock,
  systemClock,
  withClock,
  type IsoDate,
} from "../../../packages/contracts/src/index";
import type { DemoFyWindow, FiscalWindow } from "./types";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Resolves the demo time anchor in Asia/Kolkata (defaults to today's IST date).
 */
export function resolveAsOfDate(raw?: string | null): IsoDate {
  if (!raw) return systemClock.today();
  const trimmed = raw.trim();
  if (!ISO_DATE_RE.test(trimmed)) {
    throw new Error(
      `Invalid --as-of date "${raw}". Expected YYYY-MM-DD (e.g. 2026-11-21).`,
    );
  }
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== trimmed
  ) {
    throw new Error(`Invalid calendar date for --as-of: "${raw}".`);
  }
  return trimmed;
}

export function buildFiscalWindowForStartYear(startYear: number): FiscalWindow {
  const endYearShort = String((startYear + 1) % 100).padStart(2, "0");
  return {
    name: `FY ${startYear}-${endYearShort}`,
    startDate: `${startYear}-04-01`,
    endDate: `${startYear + 1}-03-31`,
  };
}

/**
 * Computes Prior FY (closed) and Current FY (active up to `asOf`) under Indian Apr–Mar convention.
 */
export function computeDemoFyWindows(asOf: IsoDate): DemoFyWindow {
  const year = Number(asOf.slice(0, 4));
  const month = Number(asOf.slice(5, 7));
  const currentStartYear = month >= 4 ? year : year - 1;
  const currentFy = buildFiscalWindowForStartYear(currentStartYear);
  const priorFy = buildFiscalWindowForStartYear(currentStartYear - 1);

  const activeCurrentFyMonth = asOf.slice(0, 7);
  const closedCurrentFyMonths: string[] = [];
  for (const m of listMonthsInRange(currentFy.startDate, asOf)) {
    if (m.monthKey < activeCurrentFyMonth) {
      closedCurrentFyMonths.push(m.monthKey);
    }
  }

  return {
    asOf,
    priorFy,
    currentFy,
    closedCurrentFyMonths,
    activeCurrentFyMonth,
  };
}

export interface MonthSlice {
  monthKey: string;
  year: number;
  month: number;
  firstDay: IsoDate;
  lastDay: IsoDate;
  daysInMonth: number;
}

export function daysInCalendarMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function listMonthsInRange(
  startDate: IsoDate,
  endDate: IsoDate,
): MonthSlice[] {
  const result: MonthSlice[] = [];
  let y = Number(startDate.slice(0, 4));
  let m = Number(startDate.slice(5, 7));
  const endKey = endDate.slice(0, 7);

  while (`${y}-${String(m).padStart(2, "0")}` <= endKey) {
    const monthKey = `${y}-${String(m).padStart(2, "0")}`;
    const totalDays = daysInCalendarMonth(y, m);
    const monthStart = `${monthKey}-01`;
    const monthEnd = `${monthKey}-${String(totalDays).padStart(2, "0")}`;
    const firstDay = monthStart < startDate ? startDate : monthStart;
    const lastDay = monthEnd > endDate ? endDate : monthEnd;
    result.push({
      monthKey,
      year: y,
      month: m,
      firstDay,
      lastDay,
      daysInMonth: totalDays,
    });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return result;
}

export function clampDateToBounds(
  candidate: IsoDate,
  minDate: IsoDate,
  maxDate: IsoDate,
): IsoDate {
  if (candidate < minDate) return minDate;
  if (candidate > maxDate) return maxDate;
  return candidate;
}

export function addDaysIso(isoDate: IsoDate, deltaDays: number): IsoDate {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

/**
 * Returns the nearest non-Sunday working day within `[minDate, maxDate]`.
 */
export function resolveBusinessDay(
  candidate: IsoDate,
  minDate: IsoDate,
  maxDate: IsoDate,
): IsoDate {
  let d = clampDateToBounds(candidate, minDate, maxDate);
  const dayOfWeek = new Date(`${d}T00:00:00Z`).getUTCDay();
  if (dayOfWeek === 0) {
    const next = addDaysIso(d, 1);
    d = next <= maxDate ? next : addDaysIso(d, -1);
  }
  return clampDateToBounds(d, minDate, maxDate);
}

/**
 * Formats an explicit IST business timestamp string for `fixedClock(...)`.
 */
export function businessTimestampIso(
  isoDate: IsoDate,
  hourIst = 11,
  minuteIst = 0,
): string {
  const hh = String(Math.max(0, Math.min(23, hourIst))).padStart(2, "0");
  const mm = String(Math.max(0, Math.min(59, minuteIst))).padStart(2, "0");
  return `${isoDate}T${hh}:${mm}:00+05:30`;
}

/**
 * Executes `fn` under an injected ambient `Clock` pinned to `isoDate` at the given IST time.
 */
export async function withBusinessDate<T>(
  isoDate: IsoDate,
  fn: () => Promise<T> | T,
  hourIst = 11,
  minuteIst = 0,
): Promise<T> {
  const clock = fixedClock(businessTimestampIso(isoDate, hourIst, minuteIst));
  return await withClock(clock, fn);
}
