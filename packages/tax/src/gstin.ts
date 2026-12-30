/**
 * Official GST State Codes per CBIC/GSTN directory (Census 2011 / CBIC State Code directory).
 * Reference: https://www.gst.gov.in/ / https://cbic-gst.gov.in/ (Accessed 2026-10-27)
 */
export interface GstState {
  code: string;
  name: string;
}

export const GST_STATES: readonly GstState[] = [
  { code: "01", name: "Jammu and Kashmir" },
  { code: "02", name: "Himachal Pradesh" },
  { code: "03", name: "Punjab" },
  { code: "04", name: "Chandigarh" },
  { code: "05", name: "Uttarakhand" },
  { code: "06", name: "Haryana" },
  { code: "07", name: "Delhi" },
  { code: "08", name: "Rajasthan" },
  { code: "09", name: "Uttar Pradesh" },
  { code: "10", name: "Bihar" },
  { code: "11", name: "Sikkim" },
  { code: "12", name: "Arunachal Pradesh" },
  { code: "13", name: "Nagaland" },
  { code: "14", name: "Manipur" },
  { code: "15", name: "Mizoram" },
  { code: "16", name: "Tripura" },
  { code: "17", name: "Meghalaya" },
  { code: "18", name: "Assam" },
  { code: "19", name: "West Bengal" },
  { code: "20", name: "Jharkhand" },
  { code: "21", name: "Odisha" },
  { code: "22", name: "Chhattisgarh" },
  { code: "23", name: "Madhya Pradesh" },
  { code: "24", name: "Gujarat" },
  { code: "25", name: "Daman and Diu (legacy)" },
  { code: "26", name: "Dadra and Nagar Haveli and Daman and Diu" },
  { code: "27", name: "Maharashtra" },
  { code: "28", name: "Andhra Pradesh (legacy, before bifurcation)" },
  { code: "29", name: "Karnataka" },
  { code: "30", name: "Goa" },
  { code: "31", name: "Lakshadweep" },
  { code: "32", name: "Kerala" },
  { code: "33", name: "Tamil Nadu" },
  { code: "34", name: "Puducherry" },
  { code: "35", name: "Andaman and Nicobar Islands" },
  { code: "36", name: "Telangana" },
  { code: "37", name: "Andhra Pradesh" },
  { code: "38", name: "Ladakh" },
  { code: "97", name: "Other Territory" },
] as const;

/**
 * Full 40-row CAS-002 Place-of-Supply / Master State list including code 99 ("Other Country"),
 * cross-verified against NIC MasterCodes (https://einvoice1.gst.gov.in/Others/MasterCodes, 2026-11-29).
 * Domestic GSTIN issuance remains limited to GST_STATES (01-38, 97).
 */
export const GST_POS_STATES: readonly GstState[] = [
  ...GST_STATES,
  { code: "99", name: "Other Country" },
] as const;

export const GST_STATE_MAP = new Map<string, string>(
  GST_STATES.map((s) => [s.code, s.name]),
);

export const GST_POS_STATE_MAP = new Map<string, string>(
  GST_POS_STATES.map((s) => [s.code, s.name]),
);

/**
 * Union Territories without a State Legislature where intra-UT supplies attract
 * CGST + UTGST (Sec. 1 of the UTGST Act, 2017):
 * 04 = Chandigarh, 26 = DNH & DD, 31 = Lakshadweep, 35 = Andaman & Nicobar,
 * 38 = Ladakh, 97 = Other Territory.
 * (Delhi 07, Puducherry 34, and Jammu & Kashmir 01 have legislatures -> SGST.)
 */
export const UTGST_STATE_CODES: ReadonlySet<string> = new Set([
  "04",
  "26",
  "31",
  "35",
  "38",
  "97",
]);

export function isUtgstStateCode(
  stateCode: string | null | undefined,
): boolean {
  if (!stateCode) return false;
  return UTGST_STATE_CODES.has(stateCode.trim());
}

export const BASE36_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * Computes the 15th checksum character for the first 14 characters of a GSTIN
 * using the official Luhn Mod-36 algorithm.
 *
 * Steps:
 * 1. For each character, find its code point (0-35).
 * 2. Multiply by alternating factor: starts with 1 for index 0, then 2, 1, 2...
 * 3. Calculate quotient + remainder: floor(product / 36) + (product % 36).
 * 4. Sum up all values.
 * 5. Checksum code = (36 - (sum % 36)) % 36.
 * 6. Checksum char = BASE36[checksum code].
 */
export function calculateGstinChecksum(gstin14: string): string {
  if (gstin14.length < 14) {
    throw new Error("Input must contain at least 14 characters");
  }

  const clean = gstin14.slice(0, 14).toUpperCase();
  let total = 0;
  let factor = 1;

  for (let i = 0; i < 14; i++) {
    const char = clean[i]!;
    const codePoint = BASE36_CHARS.indexOf(char);
    if (codePoint === -1) {
      throw new Error(
        `Invalid character '${char}' in GSTIN at position ${i + 1}`,
      );
    }

    const product = codePoint * factor;
    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    total += quotient + remainder;

    factor = factor === 1 ? 2 : 1;
  }

  const rem = total % 36;
  const checkCode = (36 - rem) % 36;
  return BASE36_CHARS[checkCode]!;
}

export interface GstinValidationResult {
  valid: boolean;
  reason?: string;
  pan?: string;
  stateCode?: string;
  stateName?: string;
  checksum?: string;
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

export function derivePanFromGstin(gstin: string): string | null {
  const clean = gstin.trim().toUpperCase();
  if (clean.length < 12) return null;
  const pan = clean.slice(2, 12);
  return PAN_REGEX.test(pan) ? pan : null;
}

export function validateGstin(rawGstin: string): GstinValidationResult {
  if (!rawGstin || typeof rawGstin !== "string") {
    return { valid: false, reason: "GSTIN is required" };
  }

  const gstin = rawGstin.trim().toUpperCase();

  if (gstin.length !== 15) {
    return {
      valid: false,
      reason: `GSTIN must be exactly 15 characters (currently ${gstin.length})`,
    };
  }

  if (!GSTIN_REGEX.test(gstin)) {
    return {
      valid: false,
      reason:
        "Invalid GSTIN format (must be 2 digits state code + 10 alphanumeric PAN + 1 entity code + 'Z' + 1 checksum character)",
    };
  }

  const stateCode = gstin.slice(0, 2);
  const stateName = GST_STATE_MAP.get(stateCode);
  if (!stateName) {
    return {
      valid: false,
      reason: `Invalid state code '${stateCode}'. Must be a valid Indian GST state code (01-38, 97).`,
    };
  }

  const pan = gstin.slice(2, 12);
  const expectedChecksum = calculateGstinChecksum(gstin.slice(0, 14));
  const actualChecksum = gstin[14]!;

  if (actualChecksum !== expectedChecksum) {
    return {
      valid: false,
      reason: `GSTIN checksum mismatch: expected '${expectedChecksum}', got '${actualChecksum}'`,
      pan,
      stateCode,
      stateName,
      checksum: expectedChecksum,
    };
  }

  return {
    valid: true,
    pan,
    stateCode,
    stateName,
    checksum: actualChecksum,
  };
}
