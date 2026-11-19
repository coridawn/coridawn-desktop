/**
 * Indian Financial Calendar Relative Date Resolver
 * Resolves natural language expressions into exact ISO YYYY-MM-DD date ranges.
 * Indian FY starts 1 April and ends 31 March.
 */

export interface DateRange {
  from: string;
  to: string;
  label: string;
}

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

function toIso(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getCurrentIstDate(): string {
  // IST is UTC+5:30
  const now = new Date();
  const istOffset = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(now.getTime() + istOffset);
  return istDate.toISOString().slice(0, 10);
}

/**
 * Returns the Indian Financial Year start year for a given date.
 * If month is April or later (month >= 3 in 0-indexed), FY starts this year.
 * If month is Jan..March (month < 3), FY started previous calendar year.
 */
export function getFyStartYear(date: Date): number {
  const month = date.getUTCMonth(); // 0 = Jan, 3 = Apr
  const year = date.getUTCFullYear();
  return month >= 3 ? year : year - 1;
}

export function resolveIndianPeriod(
  query: string,
  referenceDateIso?: string,
): DateRange | null {
  const refIso = referenceDateIso ?? getCurrentIstDate();
  const ref = parseIso(refIso);
  const q = query.toLowerCase().trim();

  const fyStart = getFyStartYear(ref);

  // 1. Current FY ("this fy", "current financial year", "is saal")
  if (
    /\b(this|current)\s*(?:financial\s*year|fiscal\s*year|fy)\b/i.test(q) ||
    /\bis\s+saal\b/i.test(q) ||
    q === "this fy" ||
    q === "current fy"
  ) {
    return {
      from: `${fyStart}-04-01`,
      to: `${fyStart + 1}-03-31`,
      label: `FY ${fyStart}-${String(fyStart + 1).slice(2)}`,
    };
  }

  // 2. Last FY ("last fy", "previous financial year", "pichle saal")
  if (
    /\b(last|previous)\s*(?:financial\s*year|fiscal\s*year|fy)\b/i.test(q) ||
    /\bpichle?\s+saal\b/i.test(q) ||
    q === "last fy" ||
    q === "prev fy"
  ) {
    const prevFyStart = fyStart - 1;
    return {
      from: `${prevFyStart}-04-01`,
      to: `${prevFyStart + 1}-03-31`,
      label: `FY ${prevFyStart}-${String(prevFyStart + 1).slice(2)}`,
    };
  }

  // 3. Indian FY Quarters
  // Q1: Apr 1 - Jun 30
  // Q2: Jul 1 - Sep 30
  // Q3: Oct 1 - Dec 31
  // Q4: Jan 1 - Mar 31 of next year
  if (/\b(?:q1|quarter\s*1|first\s*quarter)\b/i.test(q)) {
    return {
      from: `${fyStart}-04-01`,
      to: `${fyStart}-06-30`,
      label: `Q1 FY ${fyStart}-${String(fyStart + 1).slice(2)}`,
    };
  }
  if (/\b(?:q2|quarter\s*2|second\s*quarter)\b/i.test(q)) {
    return {
      from: `${fyStart}-07-01`,
      to: `${fyStart}-09-30`,
      label: `Q2 FY ${fyStart}-${String(fyStart + 1).slice(2)}`,
    };
  }
  if (/\b(?:q3|quarter\s*3|third\s*quarter)\b/i.test(q)) {
    return {
      from: `${fyStart}-10-01`,
      to: `${fyStart}-12-31`,
      label: `Q3 FY ${fyStart}-${String(fyStart + 1).slice(2)}`,
    };
  }
  if (/\b(?:q4|quarter\s*4|fourth\s*quarter)\b/i.test(q)) {
    return {
      from: `${fyStart + 1}-01-01`,
      to: `${fyStart + 1}-03-31`,
      label: `Q4 FY ${fyStart}-${String(fyStart + 1).slice(2)}`,
    };
  }

  // 4. This Month / Current Month / Is Mahine
  if (
    /\b(this|current)\s*month\b/i.test(q) ||
    /\bis\s+mahine\b/i.test(q) ||
    q === "this month"
  ) {
    const y = ref.getUTCFullYear();
    const m = ref.getUTCMonth();
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const mStr = String(m + 1).padStart(2, "0");
    return {
      from: `${y}-${mStr}-01`,
      to: `${y}-${mStr}-${String(lastDay).padStart(2, "0")}`,
      label: `This Month (${mStr}/${y})`,
    };
  }

  // 5. Last Month / Previous Month / Pichle Mahine
  if (
    /\b(last|previous)\s*month\b/i.test(q) ||
    /\bpichle?\s+mahine?\b/i.test(q) ||
    q === "last month"
  ) {
    const y = ref.getUTCFullYear();
    const m = ref.getUTCMonth();
    const prevMonthDate = new Date(Date.UTC(y, m - 1, 1));
    const prevY = prevMonthDate.getUTCFullYear();
    const prevM = prevMonthDate.getUTCMonth();
    const lastDay = new Date(Date.UTC(prevY, prevM + 1, 0)).getUTCDate();
    const mStr = String(prevM + 1).padStart(2, "0");
    return {
      from: `${prevY}-${mStr}-01`,
      to: `${prevY}-${mStr}-${String(lastDay).padStart(2, "0")}`,
      label: `Last Month (${mStr}/${prevY})`,
    };
  }

  // 6. Last 30 Days
  if (/\b(?:last|past)\s*30\s*days\b/i.test(q)) {
    const past = new Date(ref.getTime() - 30 * 24 * 60 * 60 * 1000);
    return {
      from: toIso(past),
      to: refIso,
      label: "Last 30 Days",
    };
  }

  // 7. Last 7 Days / This Week
  if (
    /\b(?:last|past)\s*7\s*days\b/i.test(q) ||
    /\b(this\s*week|is\s+hafte)\b/i.test(q)
  ) {
    const past = new Date(ref.getTime() - 7 * 24 * 60 * 60 * 1000);
    return {
      from: toIso(past),
      to: refIso,
      label: "Last 7 Days",
    };
  }

  // 8. Today / Aaj
  if (/\b(today|aaj)\b/i.test(q)) {
    return {
      from: refIso,
      to: refIso,
      label: "Today",
    };
  }

  // 9. Yesterday / Kal
  if (/\b(yesterday|kal)\b/i.test(q)) {
    const yest = new Date(ref.getTime() - 24 * 60 * 60 * 1000);
    const yestIso = toIso(yest);
    return {
      from: yestIso,
      to: yestIso,
      label: "Yesterday",
    };
  }

  // 10. Since Diwali / Diwali se
  // Approximate Diwali dates: 2024: Oct 31, 2025: Oct 20, 2026: Nov 08
  if (/\b(?:since\s*diwali|diwali\s*se)\b/i.test(q)) {
    const y = ref.getUTCFullYear();
    let diwaliIso = `${y}-10-31`;
    if (y === 2026) diwaliIso = "2026-11-08";
    else if (y === 2025) diwaliIso = "2025-10-20";
    return {
      from: diwaliIso,
      to: refIso,
      label: "Since Diwali",
    };
  }

  return null;
}
