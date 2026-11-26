const IST_OFFSET_MS = 330 * 60 * 1000;
const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Converts any JS Date or ISO timestamp into an IST (UTC+05:30) YYYY-MM-DD calendar date. */
export function toIstDate(input: Date | string = new Date()): string {
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid timestamp for IST conversion: ${String(input)}`);
  }
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Parses YYYY-MM-DD into UTC midnight epoch ms for exact calendar arithmetic. */
function parseIsoCalendarMs(isoDate: string): number {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) {
    throw new Error(`Expected YYYY-MM-DD calendar date, got: ${isoDate}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms).toISOString().slice(0, 10);
  if (check !== isoDate) {
    throw new Error(`Invalid calendar date: ${isoDate}`);
  }
  return ms;
}

/** Shifts an IST YYYY-MM-DD calendar date by `deltaDays` (handles month-end, leap days, FY rollover). */
export function addIstDays(isoDate: string, deltaDays: number): string {
  const ms = parseIsoCalendarMs(isoDate);
  return new Date(ms + deltaDays * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Signed calendar-day difference: `toIso - fromIso` in days. */
export function diffIstDays(fromIso: string, toIso: string): number {
  return Math.round(
    (parseIsoCalendarMs(toIso) - parseIsoCalendarMs(fromIso)) / MS_PER_DAY,
  );
}

/** Day of week in IST: 0 = Sunday .. 6 = Saturday. */
export function getIstDayOfWeek(isoDate: string): number {
  return new Date(parseIsoCalendarMs(isoDate)).getUTCDay();
}

/** ISO-8601 week key (`YYYY-Www`) computed from an IST calendar date. */
export function getIstWeekKey(isoDate: string): string {
  const ms = parseIsoCalendarMs(isoDate);
  const d = new Date(ms);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const weekYear = d.getUTCFullYear();
  const yearStart = Date.UTC(weekYear, 0, 1);
  const weekNo = Math.ceil(((d.getTime() - yearStart) / MS_PER_DAY + 1) / 7);
  return `${weekYear}-W${String(weekNo).padStart(2, "0")}`;
}

/** Calendar month key (`YYYY-MM`) from an IST calendar date. */
export function getIstMonthKey(isoDate: string): string {
  parseIsoCalendarMs(isoDate);
  return isoDate.slice(0, 7);
}

/** Indian Fiscal Year label (`FY 2026-27`) for an IST calendar date (Apr 1 - Mar 31). */
export function getIstFiscalYearRange(isoDate: string): {
  label: string;
  from: string;
  to: string;
} {
  parseIsoCalendarMs(isoDate);
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const startYear = month >= 4 ? year : year - 1;
  return {
    label: `FY ${startYear}-${String(startYear + 1).slice(-2)}`,
    from: `${startYear}-04-01`,
    to: `${startYear + 1}-03-31`,
  };
}

/** Returns true if `isoDate` is a configured weekly-off day, custom holiday, or national holiday (`MM-DD`). */
export function isOffOrHoliday(
  isoDate: string,
  weeklyOffDays: readonly number[] = [0],
  holidays: readonly string[] = [],
  nationalHolidayMonthDays: readonly string[] = [],
): boolean {
  if (holidays.includes(isoDate)) return true;
  if (nationalHolidayMonthDays.includes(isoDate.slice(5, 10))) return true;
  const dow = getIstDayOfWeek(isoDate);
  return weeklyOffDays.includes(dow);
}

export interface StreakState {
  currentDays: number;
  longestDays: number;
  freezeBalance: number;
  cleanDaysSinceLastFreeze: number;
  lastActiveIstDate: string | null;
  lastFreezeUsedIstDate: string | null;
}

export interface StreakTransitionResult {
  nextState: StreakState;
  freezesUsedDates: string[];
  freezeEarned: boolean;
  milestoneReached: 7 | 30 | 100 | null;
  streakReset: boolean;
}

/** Pure IST streak progression engine ported from archive. */
export function advanceStreakOnCalendar(
  prev: StreakState,
  activeIstDate: string,
  options: {
    weeklyOffDays?: readonly number[];
    holidays?: readonly string[];
    nationalHolidayMonthDays?: readonly string[];
    maxFreezeBalance?: number;
  } = {},
): StreakTransitionResult {
  parseIsoCalendarMs(activeIstDate);
  const weeklyOffDays = options.weeklyOffDays ?? [0];
  const holidays = options.holidays ?? [];
  const nationalHolidayMonthDays = options.nationalHolidayMonthDays ?? [];
  const maxFreezeBalance = options.maxFreezeBalance ?? 2;

  if (prev.lastActiveIstDate && activeIstDate <= prev.lastActiveIstDate) {
    return {
      nextState: { ...prev },
      freezesUsedDates: [],
      freezeEarned: false,
      milestoneReached: null,
      streakReset: false,
    };
  }

  let currentDays = prev.currentDays;
  let freezeBalance = prev.freezeBalance;
  let cleanDaysSinceLastFreeze = prev.cleanDaysSinceLastFreeze;
  let lastFreezeUsedIstDate = prev.lastFreezeUsedIstDate;
  const freezesUsedDates: string[] = [];
  let streakReset = false;

  if (prev.lastActiveIstDate && currentDays > 0) {
    const gapDays = diffIstDays(prev.lastActiveIstDate, activeIstDate);
    for (let offset = 1; offset < gapDays; offset++) {
      const missedDate = addIstDays(prev.lastActiveIstDate, offset);
      if (
        isOffOrHoliday(
          missedDate,
          weeklyOffDays,
          holidays,
          nationalHolidayMonthDays,
        )
      ) {
        continue;
      }
      if (freezeBalance > 0) {
        freezeBalance -= 1;
        lastFreezeUsedIstDate = missedDate;
        freezesUsedDates.push(missedDate);
      } else {
        currentDays = 0;
        cleanDaysSinceLastFreeze = 0;
        streakReset = true;
        break;
      }
    }
  }

  currentDays += 1;
  cleanDaysSinceLastFreeze += 1;

  let freezeEarned = false;
  if (cleanDaysSinceLastFreeze >= 7) {
    cleanDaysSinceLastFreeze = 0;
    if (freezeBalance < maxFreezeBalance) {
      freezeBalance += 1;
      freezeEarned = true;
    }
  }

  const longestDays = Math.max(prev.longestDays, currentDays);
  const milestoneReached =
    currentDays === 7 || currentDays === 30 || currentDays === 100
      ? currentDays
      : null;

  return {
    nextState: {
      currentDays,
      longestDays,
      freezeBalance,
      cleanDaysSinceLastFreeze,
      lastActiveIstDate: activeIstDate,
      lastFreezeUsedIstDate,
    },
    freezesUsedDates,
    freezeEarned,
    milestoneReached,
    streakReset,
  };
}
