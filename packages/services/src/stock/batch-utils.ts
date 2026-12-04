/**
 * Pure calendar-date helpers for batch manufacturing / expiry tracking.
 * Operates strictly in UTC calendar dates (`YYYY-MM-DD`) so local TZ never shifts days.
 */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Adds `shelfLifeDays` calendar days to `mfgDate` (`YYYY-MM-DD`). Returns `null` when invalid or missing. */
export function suggestExpiryFromMfg(
  mfgDate: string | null | undefined,
  shelfLifeDays: number | null | undefined,
): string | null {
  const trimmed = mfgDate?.trim() ?? "";
  if (!ISO_DATE_RE.test(trimmed)) return null;
  if (
    shelfLifeDays === null ||
    shelfLifeDays === undefined ||
    !Number.isFinite(shelfLifeDays) ||
    shelfLifeDays < 0
  ) {
    return null;
  }
  const [yStr, mStr, dStr] = trimmed.split("-");
  const y = parseInt(yStr ?? "", 10);
  const m = parseInt(mStr ?? "", 10);
  const d = parseInt(dStr ?? "", 10);
  const dt = new Date(Date.UTC(y, m - 1, d + Math.trunc(shelfLifeDays)));
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
}

/** Returns `true` when both dates are valid ISO dates and `expiryDate < mfgDate`. */
export function isExpiryBeforeMfg(
  mfgDate: string | null | undefined,
  expiryDate: string | null | undefined,
): boolean {
  const m = mfgDate?.trim() ?? "";
  const e = expiryDate?.trim() ?? "";
  if (!ISO_DATE_RE.test(m) || !ISO_DATE_RE.test(e)) return false;
  return e < m;
}
