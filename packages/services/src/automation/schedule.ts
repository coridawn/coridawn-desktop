import { createHash } from "node:crypto";

export type ScheduleFrequency = "daily" | "weekly" | "monthly" | "custom";

export interface JobSchedule {
  frequency: ScheduleFrequency;
  /** Every N days, weeks or months. Defaults to 1. */
  interval?: number;
  /** 0 = Sunday … 6 = Saturday, for weekly. */
  weekday?: number;
  /** 1–31, clamped to the last day of a shorter month. */
  dayOfMonth?: number;
  /** Explicit dates for a custom schedule. */
  dates?: string[];
  /** Local run time, stored and shown; the runner compares dates. */
  time?: string;
}

const DAY = 86_400_000;

function asDate(iso: string): Date {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error(`Bad date: ${iso}`);
  return date;
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY);
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * The first run strictly after `from`. Monthly schedules clamp to the month's
 * length (31 Jan → 28/29 Feb), so a month-end job never skips February.
 */
export function nextRunAfter(
  schedule: JobSchedule,
  from: string,
): string | null {
  const start = asDate(from);
  const interval = Math.max(1, schedule.interval ?? 1);

  if (schedule.frequency === "custom") {
    const dates = (schedule.dates ?? []).filter((d) =>
      /^\d{4}-\d{2}-\d{2}$/.test(d),
    );
    const next = dates.filter((d) => d > iso(start)).sort()[0];
    return next ?? null;
  }

  if (schedule.frequency === "daily") {
    return iso(addDays(start, interval));
  }

  if (schedule.frequency === "weekly") {
    const weekday = schedule.weekday ?? start.getUTCDay();
    let candidate = addDays(start, 1);
    while (candidate.getUTCDay() !== weekday) candidate = addDays(candidate, 1);
    if (interval > 1) candidate = addDays(candidate, (interval - 1) * 7);
    return iso(candidate);
  }

  const day = Math.min(
    Math.max(1, schedule.dayOfMonth ?? start.getUTCDate()),
    31,
  );
  let year = start.getUTCFullYear();
  let month = start.getUTCMonth() + interval;
  year += Math.floor(month / 12);
  month %= 12;
  const clamped = Math.min(day, daysInMonth(year, month));
  return iso(new Date(Date.UTC(year, month, clamped)));
}

/** True when the due date is today or earlier. Dates are plain ISO date strings. */
export function isDue(nextRunAt: string, today: string): boolean {
  return nextRunAt.slice(0, 10) <= today.slice(0, 10);
}

/** Stable key so the same job and due date can never run twice. */
export function runDedupeKey(jobId: string, dueOn: string): string {
  return `${jobId}:${dueOn.slice(0, 10)}`;
}

/** Row hash for a bank line; a re-import of the same file inserts nothing. */
export function statementRowHash(parts: {
  date: string;
  description: string;
  reference: string;
  debit: string;
  credit: string;
  balance: string;
}): string {
  const normalized = [
    parts.date,
    parts.description.trim().replace(/\s+/g, " "),
    parts.reference.trim(),
    parts.debit,
    parts.credit,
    parts.balance,
  ].join("|");
  return createHash("sha256").update(normalized).digest("hex");
}
