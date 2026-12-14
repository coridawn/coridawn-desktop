/**
 * Polaris 2.0 compatible date parsing, range rules, and accounting presets.
 * All date calculations use local calendar components (noon local time) so
 * IST / DST transitions never cause off-by-one UTC day shifts.
 */

export type DateRuleInput = string | string[] | undefined;
export type WeekdayRuleInput = string | number[] | undefined;

export interface DateRuleOptions {
  allow?: DateRuleInput;
  disallow?: DateRuleInput;
  allowDays?: WeekdayRuleInput;
  disallowDays?: WeekdayRuleInput;
  minDate?: Date | string;
  maxDate?: Date | string;
  min?: Date | string;
  max?: Date | string;
}

export interface DateRangePreset {
  id: string;
  label: string;
  getRange: (referenceDate?: Date) => { from: string; to: string };
}

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

/** Format a local Date to YYYY-MM-DD without UTC timezone shift. */
export function toIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Format a local Date to dd/MM/yyyy for Indian ERP display. */
export function toDisplayDate(d: Date): string {
  const day = String(d.getDate()).padStart(2, "0");
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const y = d.getFullYear();
  return `${day}/${m}/${y}`;
}

/** Format a local Date as Polaris long display (e.g. "September 15, 2026"). */
export function toLongDisplayDate(d: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

/** Format a local Date as concise medium display (e.g. "15 Sep 2026"). */
export function toMediumDisplayDate(d: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

/** Parse ISO, dd/MM/yyyy, natural keywords, or Date into local noon Date. */
export function parseCalendarDate(
  input: string | Date | null | undefined,
): Date | undefined {
  if (!input) return undefined;
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return undefined;
    return new Date(
      input.getFullYear(),
      input.getMonth(),
      input.getDate(),
      12,
      0,
      0,
    );
  }
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  const lower = trimmed.toLowerCase();
  if (lower === "today") return parseCalendarDate(new Date());
  if (lower === "yesterday") {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return parseCalendarDate(d);
  }
  if (lower === "tomorrow") {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return parseCalendarDate(d);
  }

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const d = new Date(y, m - 1, day, 12, 0, 0);
    if (
      d.getFullYear() === y &&
      d.getMonth() === m - 1 &&
      d.getDate() === day
    ) {
      return d;
    }
    return undefined;
  }

  const dmyMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    const d = new Date(y, m - 1, day, 12, 0, 0);
    if (
      d.getFullYear() === y &&
      d.getMonth() === m - 1 &&
      d.getDate() === day
    ) {
      return d;
    }
    return undefined;
  }

  // Fallback for long-month text like "September 15, 2026"
  if (/[a-zA-Z]/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return new Date(
        parsed.getFullYear(),
        parsed.getMonth(),
        parsed.getDate(),
        12,
        0,
        0,
      );
    }
  }

  return undefined;
}

/** Parse "YYYY-MM" view string into a local 1st-of-month Date. */
export function parseViewMonth(view: string | undefined): Date | undefined {
  if (!view) return undefined;
  const m = /^(\d{4})-(\d{2})$/.exec(view.trim());
  if (!m) return undefined;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) return undefined;
  return new Date(year, month - 1, 1, 12, 0, 0);
}

/** Format a Date to "YYYY-MM". */
export function formatViewMonth(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function daysInMonth(year: number, month1To12: number): number {
  return new Date(year, month1To12, 0).getDate();
}

function expandPartialDate(
  token: string,
  bound: "min" | "max",
  todayIso: string,
): string | undefined {
  const t = token.trim().toLowerCase();
  if (!t) return undefined;
  if (t === "today") return todayIso;

  const full = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (full) return t;

  const ym = /^(\d{4})-(\d{2})$/.exec(t);
  if (ym) {
    const y = Number(ym[1]);
    const m = Number(ym[2]);
    if (m < 1 || m > 12) return undefined;
    const day =
      bound === "min" ? "01" : String(daysInMonth(y, m)).padStart(2, "0");
    return `${ym[1]}-${ym[2]}-${day}`;
  }

  const yr = /^(\d{4})$/.exec(t);
  if (yr) {
    return bound === "min" ? `${yr[1]}-01-01` : `${yr[1]}-12-31`;
  }

  return undefined;
}

function splitRuleTokens(input: DateRuleInput): string[] {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input.map((s) => s.trim()).filter(Boolean);
  }
  const trimmed = input.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed) as unknown;
      if (Array.isArray(arr)) {
        return arr.map((s) => String(s).trim()).filter(Boolean);
      }
    } catch {
      // fall through to comma split
    }
  }
  return trimmed
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function matchesDateRuleToken(
  iso: string,
  token: string,
  todayIso: string,
): boolean {
  const lower = token.trim().toLowerCase();
  if (lower === "past") return iso < todayIso;
  if (lower === "future") return iso > todayIso;
  if (lower === "today") return iso === todayIso;

  if (lower.includes("--")) {
    const [rawStart = "", rawEnd = ""] = lower.split("--");
    const start = expandPartialDate(rawStart, "min", todayIso);
    const end = expandPartialDate(rawEnd, "max", todayIso);
    if (start && iso < start) return false;
    if (end && iso > end) return false;
    return Boolean(start || end);
  }

  const start = expandPartialDate(lower, "min", todayIso);
  const end = expandPartialDate(lower, "max", todayIso);
  if (!start || !end) return false;
  return iso >= start && iso <= end;
}

function parseWeekdaySet(input: WeekdayRuleInput): Set<number> | null {
  if (input === undefined) return null;
  if (Array.isArray(input)) {
    if (input.length === 0) return null;
    return new Set(
      input.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6),
    );
  }
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return null;

  const out = new Set<number>();
  if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed) as unknown;
      if (Array.isArray(arr)) {
        for (const v of arr) {
          if (typeof v === "number" && v >= 0 && v <= 6) out.add(v);
          else if (
            typeof v === "string" &&
            WEEKDAY_MAP[v.trim().toLowerCase()] !== undefined
          ) {
            out.add(WEEKDAY_MAP[v.trim().toLowerCase()]!);
          }
        }
        return out.size > 0 ? out : null;
      }
    } catch {
      // fall through
    }
  }

  for (const part of trimmed
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    if (part === "weekdays") {
      [1, 2, 3, 4, 5].forEach((d) => out.add(d));
    } else if (part === "weekends") {
      [0, 6].forEach((d) => out.add(d));
    } else if (/^[0-6]$/.test(part)) {
      out.add(Number(part));
    } else if (WEEKDAY_MAP[part] !== undefined) {
      out.add(WEEKDAY_MAP[part]!);
    }
  }
  return out.size > 0 ? out : null;
}

/**
 * Evaluates Polaris 2.0 allow / disallow / allowDays / disallowDays + min / max rules
 * for a given YYYY-MM-DD local date string.
 */
export function isDateAllowed(iso: string, rules: DateRuleOptions): boolean {
  const minBound = rules.minDate ?? rules.min;
  const maxBound = rules.maxDate ?? rules.max;
  if (minBound) {
    const minD = parseCalendarDate(minBound);
    if (minD && iso < toIsoDateLocal(minD)) return false;
  }
  if (maxBound) {
    const maxD = parseCalendarDate(maxBound);
    if (maxD && iso > toIsoDateLocal(maxD)) return false;
  }

  const todayIso = toIsoDateLocal(new Date());
  const allowTokens = splitRuleTokens(rules.allow);
  const disallowTokens = splitRuleTokens(rules.disallow);

  if (allowTokens.length > 0) {
    const allowed = allowTokens.some((t) =>
      matchesDateRuleToken(iso, t, todayIso),
    );
    if (!allowed) return false;
  }

  if (disallowTokens.length > 0) {
    const disallowed = disallowTokens.some((t) =>
      matchesDateRuleToken(iso, t, todayIso),
    );
    if (disallowed) return false;
  }

  const d = parseCalendarDate(iso);
  if (!d) return false;
  const dayOfWeek = d.getDay();

  const allowDaysSet = parseWeekdaySet(rules.allowDays);
  if (allowDaysSet && !allowDaysSet.has(dayOfWeek)) return false;

  const disallowDaysSet = parseWeekdaySet(rules.disallowDays);
  if (disallowDaysSet && disallowDaysSet.has(dayOfWeek)) return false;

  return true;
}

/** Parse Polaris range value `"YYYY-MM-DD--YYYY-MM-DD"` or `"YYYY-MM-DD--"` or single `"YYYY-MM-DD"`. */
export function parseDateRangeString(value: string | undefined): {
  from?: Date;
  to?: Date;
  fromIso: string;
  toIso: string;
} {
  if (!value || !value.trim()) {
    return { from: undefined, to: undefined, fromIso: "", toIso: "" };
  }
  const trimmed = value.trim();
  if (trimmed.includes("--")) {
    const [rawFrom = "", rawTo = ""] = trimmed.split("--");
    const from = parseCalendarDate(rawFrom);
    const to = parseCalendarDate(rawTo);
    return {
      from,
      to,
      fromIso: from ? toIsoDateLocal(from) : "",
      toIso: to ? toIsoDateLocal(to) : "",
    };
  }
  const single = parseCalendarDate(trimmed);
  return {
    from: single,
    to: undefined,
    fromIso: single ? toIsoDateLocal(single) : "",
    toIso: "",
  };
}

/** Format `{ from, to }` into Polaris `"YYYY-MM-DD--YYYY-MM-DD"` (or `"YYYY-MM-DD--"` if open-ended). */
export function formatDateRangeString(from?: Date, to?: Date): string {
  if (!from && !to) return "";
  const fromStr = from ? toIsoDateLocal(from) : "";
  const toStr = to ? toIsoDateLocal(to) : "";
  if (fromStr && toStr) {
    return fromStr <= toStr ? `${fromStr}--${toStr}` : `${toStr}--${fromStr}`;
  }
  if (fromStr) return `${fromStr}--`;
  return `--${toStr}`;
}

export function countRangeDays(from?: Date, to?: Date): number {
  if (!from || !to) return 0;
  const ms = Math.abs(to.getTime() - from.getTime());
  return Math.round(ms / 86_400_000) + 1;
}

/** Built-in Polaris + Indian Financial Year quick presets. */
export const DEFAULT_DATE_RANGE_PRESETS: DateRangePreset[] = [
  {
    id: "today",
    label: "Today",
    getRange: (referenceDate = new Date()) => {
      const now = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate(),
        12,
      );
      const iso = toIsoDateLocal(now);
      return { from: iso, to: iso };
    },
  },
  {
    id: "yesterday",
    label: "Yesterday",
    getRange: (referenceDate = new Date()) => {
      const d = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate(),
        12,
      );
      d.setDate(d.getDate() - 1);
      const iso = toIsoDateLocal(d);
      return { from: iso, to: iso };
    },
  },
  {
    id: "last-7-days",
    label: "Last 7 days",
    getRange: (referenceDate = new Date()) => {
      const end = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate(),
        12,
      );
      const start = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate(),
        12,
      );
      start.setDate(end.getDate() - 6);
      return { from: toIsoDateLocal(start), to: toIsoDateLocal(end) };
    },
  },
  {
    id: "last-30-days",
    label: "Last 30 days",
    getRange: (referenceDate = new Date()) => {
      const end = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate(),
        12,
      );
      const start = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate(),
        12,
      );
      start.setDate(end.getDate() - 29);
      return { from: toIsoDateLocal(start), to: toIsoDateLocal(end) };
    },
  },
  {
    id: "this-month",
    label: "This month",
    getRange: (referenceDate = new Date()) => {
      const now = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate(),
        12,
      );
      const start = new Date(now.getFullYear(), now.getMonth(), 1, 12);
      const end = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        12,
      );
      return { from: toIsoDateLocal(start), to: toIsoDateLocal(end) };
    },
  },
  {
    id: "last-month",
    label: "Last month",
    getRange: (referenceDate = new Date()) => {
      const now = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate(),
        12,
      );
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 12);
      const end = new Date(now.getFullYear(), now.getMonth(), 0, 12);
      return { from: toIsoDateLocal(start), to: toIsoDateLocal(end) };
    },
  },
  {
    id: "this-fy",
    label: "This FY",
    getRange: (referenceDate = new Date()) => {
      const now = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate(),
        12,
      );
      const fyStartYear =
        now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      const start = new Date(fyStartYear, 3, 1, 12); // Apr 1
      const end = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        12,
      );
      return { from: toIsoDateLocal(start), to: toIsoDateLocal(end) };
    },
  },
  {
    id: "last-fy",
    label: "Last FY",
    getRange: (referenceDate = new Date()) => {
      const now = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate(),
        12,
      );
      const fyStartYear =
        (now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1) - 1;
      const start = new Date(fyStartYear, 3, 1, 12);
      const end = new Date(fyStartYear + 1, 2, 31, 12);
      return { from: toIsoDateLocal(start), to: toIsoDateLocal(end) };
    },
  },
];
