import Decimal from "decimal.js";
import { diffIstDays } from "./ist-date";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function daysInCalendarMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Shifts a `YYYY-MM` period string by `deltaMonths`. */
export function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const zeroBased = y * 12 + (m - 1) + deltaMonths;
  const targetYear = Math.floor(zeroBased / 12);
  const targetMonth = (((zeroBased % 12) + 12) % 12) + 1;
  return `${targetYear}-${pad2(targetMonth)}`;
}

/** Returns start (`YYYY-MM-01`) and end (`YYYY-MM-lastDay`) dates for monthly or quarterly QRMP period. */
export function getGstPeriodDateRange(
  returnPeriod: string,
  cadence: "monthly" | "qrmp",
): { startDate: string; endDate: string } {
  const [yStr, mStr] = returnPeriod.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const endDate = `${year}-${pad2(month)}-${pad2(daysInCalendarMonth(year, month))}`;
  if (cadence === "monthly") {
    return { startDate: `${year}-${pad2(month)}-01`, endDate };
  }
  const startMonth = shiftYearMonth(returnPeriod, -2);
  return { startDate: `${startMonth}-01`, endDate };
}

/** Checks if a company is required to file regular GST returns. */
export function isGstBossApplicableCompany(info: {
  registrationType?: string | null;
  gstin?: string | null;
}): boolean {
  const regType = (info.registrationType ?? "").trim().toLowerCase();
  if (regType === "unregistered" || regType === "composition") {
    return false;
  }
  if (regType !== "") {
    return true;
  }
  return Boolean(info.gstin && info.gstin.trim().length > 0);
}

/** Resolves the open GST return period (`YYYY-MM`) for an IST date. */
export function resolveOpenGstReturnPeriod(
  istDate: string,
  cadence: "monthly" | "qrmp",
): string {
  const currentYm = istDate.slice(0, 7);
  if (cadence === "monthly") {
    return shiftYearMonth(currentYm, -1);
  }
  const month = Number(istDate.slice(5, 7));
  const year = Number(istDate.slice(0, 4));
  const quarterStarts = new Set([1, 4, 7, 10]);
  if (quarterStarts.has(month)) {
    return shiftYearMonth(currentYm, -1);
  }
  const qEndMonth = Math.ceil(month / 3) * 3;
  return `${year}-${pad2(qEndMonth)}`;
}

export interface VoucherDuplicateProbeRow {
  id: string;
  voucherType: string;
  voucherNumber: string;
  date: string;
  totalAmount: string;
  partyName: string | null;
  referenceNo: string | null;
  narration: string | null;
  status: string;
  isCancelled: boolean;
}

export interface DuplicateChargeMatch {
  primaryId: string;
  duplicateOfId: string;
  voucherType: string;
  voucherNumber: string;
  duplicateOfNumber: string;
  date: string;
  confidence: number;
}

function normalizePartyKey(partyName: string | null | undefined): string {
  return (partyName ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Deterministic duplicate-charge detector (0 LLM tokens).
 * Compares non-cancelled vouchers sharing `(partyName, voucherType, amount)` within `windowDays`,
 * returning non-financial metadata only so work tasks never leak amounts across roles.
 */
export function detectDuplicateChargeCandidates(
  vouchers: VoucherDuplicateProbeRow[],
  windowDays = 7,
): DuplicateChargeMatch[] {
  const active = vouchers.filter(
    (v) =>
      !v.isCancelled &&
      v.status !== "reversed" &&
      v.status !== "amended" &&
      normalizePartyKey(v.partyName).length > 0 &&
      new Decimal(v.totalAmount || "0").gt(0),
  );

  const buckets = new Map<string, VoucherDuplicateProbeRow[]>();
  for (const row of active) {
    const amt = new Decimal(row.totalAmount).toFixed(2);
    const key = `${row.voucherType}|${normalizePartyKey(row.partyName)}|${amt}`;
    const list = buckets.get(key) ?? [];
    list.push(row);
    buckets.set(key, list);
  }

  const results: DuplicateChargeMatch[] = [];
  const seenPairs = new Set<string>();

  for (const group of buckets.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) =>
      a.date === b.date
        ? a.id.localeCompare(b.id)
        : a.date.localeCompare(b.date),
    );
    for (let i = 1; i < sorted.length; i++) {
      const curr = sorted[i]!;
      const prev = sorted[i - 1]!;
      const gap = Math.abs(diffIstDays(prev.date, curr.date));
      if (gap > windowDays) continue;

      const sameRef =
        Boolean(curr.referenceNo?.trim()) &&
        normalizeText(curr.referenceNo) === normalizeText(prev.referenceNo);
      const sameNarration =
        Boolean(curr.narration?.trim()) &&
        normalizeText(curr.narration) === normalizeText(prev.narration);
      const sameDay = gap === 0;

      if (!sameRef && !sameNarration && !sameDay) continue;

      const pairKey = `${curr.id}:${prev.id}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const confidence = sameRef
        ? 0.92
        : sameDay && sameNarration
          ? 0.86
          : 0.72;
      results.push({
        primaryId: curr.id,
        duplicateOfId: prev.id,
        voucherType: curr.voucherType,
        voucherNumber: curr.voucherNumber,
        duplicateOfNumber: prev.voucherNumber,
        date: curr.date,
        confidence,
      });
    }
  }

  return results;
}
