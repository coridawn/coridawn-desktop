/**
 * Official Indian GST State & Union Territory codes (01–38),
 * GSTIN Mod-36 checksum validator, and natural date parser (dd/mm/yyyy).
 */

export interface IndianStateInfo {
  code: string;
  name: string;
  alpha: string;
}

export const INDIAN_STATES: readonly IndianStateInfo[] = [
  { code: "01", name: "Jammu & Kashmir", alpha: "JK" },
  { code: "02", name: "Himachal Pradesh", alpha: "HP" },
  { code: "03", name: "Punjab", alpha: "PB" },
  { code: "04", name: "Chandigarh", alpha: "CH" },
  { code: "05", name: "Uttarakhand", alpha: "UK" },
  { code: "06", name: "Haryana", alpha: "HR" },
  { code: "07", name: "Delhi", alpha: "DL" },
  { code: "08", name: "Rajasthan", alpha: "RJ" },
  { code: "09", name: "Uttar Pradesh", alpha: "UP" },
  { code: "10", name: "Bihar", alpha: "BR" },
  { code: "11", name: "Sikkim", alpha: "SK" },
  { code: "12", name: "Arunachal Pradesh", alpha: "AR" },
  { code: "13", name: "Nagaland", alpha: "NL" },
  { code: "14", name: "Manipur", alpha: "MN" },
  { code: "15", name: "Mizoram", alpha: "MZ" },
  { code: "16", name: "Tripura", alpha: "TR" },
  { code: "17", name: "Meghalaya", alpha: "ML" },
  { code: "18", name: "Assam", alpha: "AS" },
  { code: "19", name: "West Bengal", alpha: "WB" },
  { code: "20", name: "Jharkhand", alpha: "JH" },
  { code: "21", name: "Odisha", alpha: "OD" },
  { code: "22", name: "Chhattisgarh", alpha: "CG" },
  { code: "23", name: "Madhya Pradesh", alpha: "MP" },
  { code: "24", name: "Gujarat", alpha: "GJ" },
  { code: "26", name: "Dadra & Nagar Haveli and Daman & Diu", alpha: "DD" },
  { code: "27", name: "Maharashtra", alpha: "MH" },
  { code: "29", name: "Karnataka", alpha: "KA" },
  { code: "30", name: "Goa", alpha: "GA" },
  { code: "31", name: "Lakshadweep", alpha: "LD" },
  { code: "32", name: "Kerala", alpha: "KL" },
  { code: "33", name: "Tamil Nadu", alpha: "TN" },
  { code: "34", name: "Puducherry", alpha: "PY" },
  { code: "35", name: "Andaman & Nicobar Islands", alpha: "AN" },
  { code: "36", name: "Telangana", alpha: "TS" },
  { code: "37", name: "Andhra Pradesh", alpha: "AP" },
  { code: "38", name: "Ladakh", alpha: "LA" },
  { code: "97", name: "Other Territory", alpha: "OT" },
] as const;

export function getStateByCode(
  code: string | null | undefined,
): IndianStateInfo | null {
  if (!code) return null;
  const normalized = code.trim().padStart(2, "0");
  return INDIAN_STATES.find((s) => s.code === normalized) ?? null;
}

export function formatStateLabel(code: string | null | undefined): string {
  const st = getStateByCode(code);
  return st ? `${st.code} — ${st.name}` : code ? `State ${code}` : "Not set";
}

const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export interface GstinValidationResult {
  valid: boolean;
  checksumValid: boolean;
  stateCode: string | null;
  stateName: string | null;
  pan: string | null;
  error: string | null;
}

/**
 * Validates a 15-character Indian GSTIN using both the statutory structure regex
 * and the official Mod-36 Luhn-variant checksum algorithm.
 */
export function validateGstinChecksum(rawGstin: string): GstinValidationResult {
  const cleaned = rawGstin.trim().toUpperCase();
  if (!cleaned) {
    return {
      valid: true,
      checksumValid: true,
      stateCode: null,
      stateName: null,
      pan: null,
      error: null,
    };
  }

  if (cleaned.length !== 15) {
    return {
      valid: false,
      checksumValid: false,
      stateCode: null,
      stateName: null,
      pan: null,
      error: `GSTIN must be 15 characters (${cleaned.length}/15).`,
    };
  }

  const stateCode = cleaned.slice(0, 2);
  const stateInfo = getStateByCode(stateCode);
  if (!stateInfo) {
    return {
      valid: false,
      checksumValid: false,
      stateCode: null,
      stateName: null,
      pan: null,
      error: `Invalid state code "${stateCode}" in first 2 digits.`,
    };
  }

  if (!GSTIN_REGEX.test(cleaned)) {
    return {
      valid: false,
      checksumValid: false,
      stateCode,
      stateName: stateInfo.name,
      pan: null,
      error:
        "GSTIN format must be 2 digits + 10-char PAN + entity code + Z + check digit.",
    };
  }

  // Mod-36 checksum calculation over first 14 characters
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const ch = cleaned[i] ?? "";
    const codePoint = GSTIN_CHARS.indexOf(ch);
    if (codePoint < 0) {
      return {
        valid: false,
        checksumValid: false,
        stateCode,
        stateName: stateInfo.name,
        pan: null,
        error: "Invalid character in GSTIN.",
      };
    }
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    sum += quotient + remainder;
  }

  const checkIndex = (36 - (sum % 36)) % 36;
  const expectedCheckChar = GSTIN_CHARS[checkIndex] ?? "";
  const actualCheckChar = cleaned[14] ?? "";
  const checksumValid = expectedCheckChar === actualCheckChar;

  return {
    valid: checksumValid,
    checksumValid,
    stateCode,
    stateName: stateInfo.name,
    pan: cleaned.slice(2, 12),
    error: checksumValid
      ? null
      : `Checksum mismatch on character 15 (expected "${expectedCheckChar}", got "${actualCheckChar}").`,
  };
}

/**
 * Formats an ISO date (YYYY-MM-DD) into Indian display format (DD/MM/YYYY).
 */
export function formatIsoToDdMmYyyy(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * Parses natural date input ("t", "today", "y", "yesterday", "+15", "12/11", "12/11/2026", "2026-11-12")
 * into a validated ISO date string ("YYYY-MM-DD") or null if invalid.
 */
export function parseNaturalDate(
  raw: string,
  referenceIso = "2026-04-01",
): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  const refDate = /^\d{4}-\d{2}-\d{2}$/.test(referenceIso)
    ? new Date(`${referenceIso}T00:00:00Z`)
    : new Date();

  const toIso = (dt: Date): string | null => {
    if (Number.isNaN(dt.getTime())) return null;
    return dt.toISOString().slice(0, 10);
  };

  if (trimmed === "t" || trimmed === "today" || trimmed === "now") {
    return toIso(refDate);
  }
  if (trimmed === "y" || trimmed === "yesterday") {
    const d = new Date(refDate.getTime());
    d.setUTCDate(d.getUTCDate() - 1);
    return toIso(d);
  }
  if (trimmed === "tm" || trimmed === "tomorrow") {
    const d = new Date(refDate.getTime());
    d.setUTCDate(d.getUTCDate() + 1);
    return toIso(d);
  }

  const offsetMatch = trimmed.match(/^([+-]\d{1,3})d?$/);
  if (offsetMatch && offsetMatch[1]) {
    const days = Number.parseInt(offsetMatch[1], 10);
    const d = new Date(refDate.getTime());
    d.setUTCDate(d.getUTCDate() + days);
    return toIso(d);
  }

  // ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const dt = new Date(`${trimmed}T00:00:00Z`);
    return Number.isNaN(dt.getTime()) ||
      dt.toISOString().slice(0, 10) !== trimmed
      ? null
      : trimmed;
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const dmyFull = trimmed.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (dmyFull && dmyFull[1] && dmyFull[2] && dmyFull[3]) {
    const day = dmyFull[1].padStart(2, "0");
    const month = dmyFull[2].padStart(2, "0");
    let year = dmyFull[3];
    if (year.length === 2) {
      year = `20${year}`;
    }
    const candidate = `${year}-${month}-${day}`;
    const dt = new Date(`${candidate}T00:00:00Z`);
    return !Number.isNaN(dt.getTime()) &&
      dt.toISOString().slice(0, 10) === candidate
      ? candidate
      : null;
  }

  // DD/MM (uses reference year)
  const dmShort = trimmed.match(/^(\d{1,2})[/\-.](\d{1,2})$/);
  if (dmShort && dmShort[1] && dmShort[2]) {
    const day = dmShort[1].padStart(2, "0");
    const month = dmShort[2].padStart(2, "0");
    const year = String(refDate.getUTCFullYear());
    const candidate = `${year}-${month}-${day}`;
    const dt = new Date(`${candidate}T00:00:00Z`);
    return !Number.isNaN(dt.getTime()) &&
      dt.toISOString().slice(0, 10) === candidate
      ? candidate
      : null;
  }

  return null;
}

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatInr(amount: string | number | null | undefined): string {
  const n = typeof amount === "number" ? amount : Number(amount ?? 0);
  if (!Number.isFinite(n)) return "₹0.00";
  return inrFormatter.format(n).replace(/\s+/g, "");
}
