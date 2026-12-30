import { HUNDRED, ZERO, formatMoney, toDecimal } from "./decimal";

export interface ForecastReceivableItem {
  id: string;
  partyName: string;
  dueDate: string; // YYYY-MM-DD
  openAmount: string;
  /** Optional probability weighting (0..100, default "100"). */
  collectionProbabilityPct?: string;
}

export interface ForecastPayableItem {
  id: string;
  partyName: string;
  invoiceDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  openAmount: string;
  isMsmeVendor?: boolean;
  /** Configurable MSME statutory day cap (default 45 per Sec 43B(h) — confirm in ca-signoff.md). */
  msmePaymentDaysLimit?: number;
}

export interface StatutoryOutflowItem {
  id: string;
  category: "gst" | "tds" | "advance_tax" | "payroll" | "other";
  label: string;
  dueDate: string; // YYYY-MM-DD
  amount: string;
}

export interface CashflowForecastInput {
  asOfDate: string; // YYYY-MM-DD
  openingCashAndBank: string;
  receivables: ForecastReceivableItem[];
  payables: ForecastPayableItem[];
  statutoryOutflows: StatutoryOutflowItem[];
}

export interface CashflowBucket {
  label: "0-30 Days" | "31-60 Days" | "61-90 Days";
  startDay: number;
  endDay: number;
  openingBalance: string;
  expectedInflows: string;
  expectedApOutflows: string;
  statutoryOutflows: string;
  totalOutflows: string;
  netCashFlow: string;
  closingBalance: string;
}

export interface MsmeDeadlineAlert {
  payableId: string;
  partyName: string;
  invoiceDate: string;
  deadlineDate: string;
  daysUntilDeadline: number;
  amount: string;
  severity: "overdue" | "critical" | "upcoming";
}

export interface CashflowForecastResult {
  asOfDate: string;
  openingBalance: string;
  buckets: [CashflowBucket, CashflowBucket, CashflowBucket];
  closingBalance90Days: string;
  minimumProjectedBalance: string;
  hasCashDeficit: boolean;
  msmeAlerts: MsmeDeadlineAlert[];
}

function parseUtcDays(isoDate: string): number {
  const parts = isoDate.split("-");
  const year = globalThis.parseInt(parts[0] ?? "1970", 10);
  const month = globalThis.parseInt(parts[1] ?? "1", 10);
  const day = globalThis.parseInt(parts[2] ?? "1", 10);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

function addDaysIso(isoDate: string, days: number): string {
  const ms = parseUtcDays(isoDate) * 86_400_000 + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

function bucketIndex(dayDelta: number): 0 | 1 | 2 | null {
  if (dayDelta <= 30) return 0;
  if (dayDelta <= 60) return 1;
  if (dayDelta <= 90) return 2;
  return null;
}

/**
 * Rolling 30 / 60 / 90-day cash-flow forecast engine combining AR/AP aging,
 * GST/TDS statutory outflow dates, and MSME 45-day deadline alerts.
 */
export function buildCashflowForecast(
  input: CashflowForecastInput,
): CashflowForecastResult {
  const asOfDay = parseUtcDays(input.asOfDate);
  const opening = toDecimal(input.openingCashAndBank);

  const inflows = [ZERO, ZERO, ZERO];
  const apOutflows = [ZERO, ZERO, ZERO];
  const statOutflows = [ZERO, ZERO, ZERO];

  for (const ar of input.receivables) {
    const delta = parseUtcDays(ar.dueDate) - asOfDay;
    const idx = bucketIndex(delta);
    if (idx === null) continue;
    const prob = toDecimal(ar.collectionProbabilityPct ?? "100").div(HUNDRED);
    const weighted = toDecimal(ar.openAmount).mul(prob);
    inflows[idx] = inflows[idx]!.plus(weighted);
  }

  const msmeAlerts: MsmeDeadlineAlert[] = [];

  for (const ap of input.payables) {
    let effectiveDue = ap.dueDate;
    if (ap.isMsmeVendor) {
      const limitDays = ap.msmePaymentDaysLimit ?? 45;
      const msmeDeadline = addDaysIso(ap.invoiceDate, limitDays);
      const daysUntil = parseUtcDays(msmeDeadline) - asOfDay;
      if (daysUntil <= 90) {
        msmeAlerts.push({
          payableId: ap.id,
          partyName: ap.partyName,
          invoiceDate: ap.invoiceDate,
          deadlineDate: msmeDeadline,
          daysUntilDeadline: daysUntil,
          amount: formatMoney(toDecimal(ap.openAmount)),
          severity:
            daysUntil < 0
              ? "overdue"
              : daysUntil <= 15
                ? "critical"
                : "upcoming",
        });
      }
      // Prioritize earlier MSME statutory deadline in cash-flow forecast
      if (parseUtcDays(msmeDeadline) < parseUtcDays(effectiveDue)) {
        effectiveDue = msmeDeadline;
      }
    }

    const delta = parseUtcDays(effectiveDue) - asOfDay;
    const idx = bucketIndex(delta);
    if (idx === null) continue;
    apOutflows[idx] = apOutflows[idx]!.plus(toDecimal(ap.openAmount));
  }

  for (const st of input.statutoryOutflows) {
    const delta = parseUtcDays(st.dueDate) - asOfDay;
    const idx = bucketIndex(delta);
    if (idx === null) continue;
    statOutflows[idx] = statOutflows[idx]!.plus(toDecimal(st.amount));
  }

  const meta: Array<{
    label: "0-30 Days" | "31-60 Days" | "61-90 Days";
    startDay: number;
    endDay: number;
  }> = [
    { label: "0-30 Days", startDay: 0, endDay: 30 },
    { label: "31-60 Days", startDay: 31, endDay: 60 },
    { label: "61-90 Days", startDay: 61, endDay: 90 },
  ];

  let running = opening;
  let minBalance = opening;

  const buckets = meta.map((m, i): CashflowBucket => {
    const openBal = running;
    const inf = inflows[i]!;
    const apOut = apOutflows[i]!;
    const stOut = statOutflows[i]!;
    const totOut = apOut.plus(stOut);
    const net = inf.minus(totOut);
    const closeBal = openBal.plus(net);
    running = closeBal;
    if (closeBal.lt(minBalance)) {
      minBalance = closeBal;
    }

    return {
      label: m.label,
      startDay: m.startDay,
      endDay: m.endDay,
      openingBalance: formatMoney(openBal),
      expectedInflows: formatMoney(inf),
      expectedApOutflows: formatMoney(apOut),
      statutoryOutflows: formatMoney(stOut),
      totalOutflows: formatMoney(totOut),
      netCashFlow: formatMoney(net),
      closingBalance: formatMoney(closeBal),
    };
  }) as [CashflowBucket, CashflowBucket, CashflowBucket];

  msmeAlerts.sort((a, b) => a.daysUntilDeadline - b.daysUntilDeadline);

  return {
    asOfDate: input.asOfDate,
    openingBalance: formatMoney(opening),
    buckets,
    closingBalance90Days: formatMoney(running),
    minimumProjectedBalance: formatMoney(minBalance),
    hasCashDeficit: minBalance.lt(ZERO),
    msmeAlerts,
  };
}
