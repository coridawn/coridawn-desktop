import { isValidPan, validateGstin } from "@indisoftpro/tax";

export const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const TAN_REGEX = /^[A-Z]{4}[0-9]{5}[A-Z]$/;
export const UDYAM_REGEX = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;
export const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;
export const GST_VOUCHER_NO_REGEX = /^[A-Z0-9/-]{1,16}$/;

/** 2-digit Indian postal PIN prefix -> expected GST state codes (non-exhaustive high-confidence ranges). */
const PIN2_TO_STATES: Record<string, string[]> = {
  "11": ["07"], // Delhi
  "12": ["06"], // Haryana
  "13": ["06", "04"], // Haryana / Chandigarh
  "14": ["03", "04"], // Punjab / Chandigarh
  "15": ["03"], // Punjab
  "16": ["04", "03"], // Chandigarh / Punjab
  "17": ["02"], // Himachal Pradesh
  "18": ["01", "38"], // J&K / Ladakh
  "19": ["01", "38"],
  "20": ["09"], // Uttar Pradesh
  "21": ["09"],
  "22": ["09"],
  "23": ["09"],
  "24": ["05", "09"], // Uttarakhand / UP
  "25": ["09"],
  "26": ["05", "09"],
  "27": ["09"],
  "28": ["09"],
  "30": ["08"], // Rajasthan
  "31": ["08"],
  "32": ["08"],
  "33": ["08"],
  "34": ["08"],
  "36": ["24", "26"], // Gujarat / DNH&DD
  "37": ["24"],
  "38": ["24"],
  "39": ["24", "26"],
  "40": ["27", "30"], // Maharashtra / Goa
  "41": ["27"],
  "42": ["27"],
  "43": ["27"],
  "44": ["27"],
  "45": ["23"], // Madhya Pradesh
  "46": ["23"],
  "47": ["23"],
  "48": ["23"],
  "49": ["22"], // Chhattisgarh
  "50": ["36"], // Telangana
  "51": ["37"], // Andhra Pradesh
  "52": ["37"],
  "53": ["37"],
  "56": ["29"], // Karnataka
  "57": ["29"],
  "58": ["29"],
  "59": ["29"],
  "60": ["33", "34"], // Tamil Nadu / Puducherry
  "61": ["33"],
  "62": ["33"],
  "63": ["33"],
  "64": ["33"],
  "67": ["32"], // Kerala
  "68": ["32", "31"], // Kerala / Lakshadweep
  "69": ["32"],
  "70": ["19"], // West Bengal
  "71": ["19"],
  "72": ["19"],
  "73": ["19", "11"], // WB / Sikkim
  "74": ["19", "35"], // WB / A&N
  "75": ["21"], // Odisha
  "76": ["21"],
  "77": ["21"],
  "78": ["18"], // Assam
  "79": ["12", "13", "14", "15", "16", "17"], // NE states
  "80": ["10"], // Bihar
  "81": ["10", "20"], // Bihar / Jharkhand
  "82": ["20"], // Jharkhand
  "83": ["20"],
  "84": ["10"],
  "85": ["10"],
};

export function checkGstinExtended(
  gstin: string | null | undefined,
  opts?: { expectedStateCode?: string | null; expectedPan?: string | null },
): {
  valid: boolean;
  reason?: string;
  stateMismatch?: boolean;
  panMismatch?: boolean;
  extractedState?: string;
  extractedPan?: string;
} {
  const clean = (gstin ?? "").trim().toUpperCase();
  if (!clean) return { valid: true };
  const base = validateGstin(clean);
  if (!base.valid) {
    return {
      valid: false,
      reason: base.reason ?? "Invalid GSTIN format or checksum.",
    };
  }
  const extractedState = clean.slice(0, 2);
  const extractedPan = clean.slice(2, 12);
  const stateMismatch = Boolean(
    opts?.expectedStateCode &&
    opts.expectedStateCode.trim() &&
    opts.expectedStateCode.trim() !== extractedState,
  );
  const panMismatch = Boolean(
    opts?.expectedPan &&
    opts.expectedPan.trim() &&
    opts.expectedPan.trim().toUpperCase() !== extractedPan,
  );
  return {
    valid: true,
    stateMismatch,
    panMismatch,
    extractedState,
    extractedPan,
  };
}

export function checkPinCodeMatch(
  pin: string | null | undefined,
  stateCode?: string | null,
): { valid: boolean; stateMatches: boolean; expectedStates?: string[] } {
  const clean = (pin ?? "").trim();
  if (!clean) return { valid: true, stateMatches: true };
  if (!INDIAN_PIN_REGEX.test(clean)) {
    return { valid: false, stateMatches: false };
  }
  if (!stateCode?.trim()) return { valid: true, stateMatches: true };
  const prefix2 = clean.slice(0, 2);
  const expectedStates = PIN2_TO_STATES[prefix2];
  if (!expectedStates) return { valid: true, stateMatches: true };
  return {
    valid: true,
    stateMatches: expectedStates.includes(stateCode.trim()),
    expectedStates,
  };
}

/**
 * Infers a single unambiguous GST 2-digit state code from a valid 6-digit Indian PIN.
 * Returns null if the PIN prefix spans multiple states or is invalid.
 */
export function inferStateCodeFromPin(
  pin: string | null | undefined,
): string | null {
  const clean = (pin ?? "").trim();
  if (!INDIAN_PIN_REGEX.test(clean)) return null;
  const states = PIN2_TO_STATES[clean.slice(0, 2)];
  return states && states.length === 1 ? (states[0] ?? null) : null;
}

export function checkPanFormat(pan: string | null | undefined): {
  valid: boolean;
  entityHint?: string;
} {
  const clean = (pan ?? "").trim().toUpperCase();
  if (!clean) return { valid: true };
  if (!isValidPan(clean)) return { valid: false };
  const typeMap: Record<string, string> = {
    P: "Individual",
    H: "HUF",
    C: "Company",
    F: "Partnership / LLP",
    A: "AOP",
    T: "Trust",
    B: "BOI",
    G: "Government",
    J: "Artificial Juridical Person",
    L: "Local Authority",
  };
  return { valid: true, entityHint: typeMap[clean[3] ?? ""] };
}

export function checkIfscFormat(ifsc: string | null | undefined): boolean {
  const clean = (ifsc ?? "").trim().toUpperCase();
  if (!clean) return true;
  return IFSC_REGEX.test(clean);
}

export function checkUpiVpaFormat(vpa: string | null | undefined): boolean {
  const clean = (vpa ?? "").trim();
  if (!clean) return true;
  return UPI_VPA_REGEX.test(clean);
}

export function checkTanFormat(tan: string | null | undefined): boolean {
  const clean = (tan ?? "").trim().toUpperCase();
  if (!clean) return true;
  return TAN_REGEX.test(clean);
}

export function checkUdyamFormat(udyam: string | null | undefined): boolean {
  const clean = (udyam ?? "").trim().toUpperCase();
  if (!clean) return true;
  return UDYAM_REGEX.test(clean);
}

export function checkHsnSacFormat(
  code: string | null | undefined,
  opts?: { isService?: boolean; turnoverAbove5Cr?: boolean },
): { valid: boolean; messageEn?: string; messageHi?: string } {
  const clean = (code ?? "").trim();
  if (!clean) {
    return {
      valid: false,
      messageEn: opts?.isService
        ? "Missing SAC code (6 digits starting with 99)."
        : "Missing HSN code (4 or 6 digits recommended).",
      messageHi: opts?.isService
        ? "SAC कोड खाली है (99 से शुरू होने वाला 6 अंकों का कोड डालें)।"
        : "HSN कोड खाली है (4 या 6 अंकों का कोड डालें)।",
    };
  }
  if (!/^\d+$/.test(clean)) {
    return {
      valid: false,
      messageEn: "HSN/SAC must contain digits only.",
      messageHi: "HSN/SAC में केवल अंक होने चाहिए।",
    };
  }
  if (opts?.isService) {
    if (!clean.startsWith("99") || clean.length !== 6) {
      return {
        valid: false,
        messageEn: "Service SAC codes must be 6 digits starting with 99.",
        messageHi: "सर्विस SAC कोड 99 से शुरू होने वाला 6 अंकों का होना चाहिए।",
      };
    }
    return { valid: true };
  }
  const minDigits = opts?.turnoverAbove5Cr ? 6 : 4;
  if (![4, 6, 8].includes(clean.length) || clean.length < minDigits) {
    return {
      valid: false,
      messageEn: `HSN "${clean}" must be ${minDigits === 6 ? "6 or 8" : "4, 6, or 8"} digits.`,
      messageHi: `HSN "${clean}" कम से कम ${minDigits} अंकों का होना चाहिए।`,
    };
  }
  return { valid: true };
}
