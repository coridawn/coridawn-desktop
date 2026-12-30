import type { CountryTaxProvider } from "../country";
import { GST_POS_STATES, validateGstin } from "./gstin";
import { parseGstEinvoiceQr } from "./einvoice-qr";

export * from "./gstin";
export * from "./einvoice-qr";
export * from "./einvoice-qr-verify";

export const indiaTaxProvider: CountryTaxProvider = {
  countryCode: "IN",
  validateTaxRegistrationId(rawId: string) {
    const clean = rawId.trim().toUpperCase();
    const res = validateGstin(clean);
    return {
      valid: res.valid,
      countryCode: "IN",
      taxRegistrationId: clean,
      derivedSecondaryId: res.pan ?? null,
      jurisdictionCode: res.stateCode,
      jurisdictionName: res.stateName,
      reason: res.reason,
      statusLabel: res.valid ? "Format valid" : "Invalid format",
    };
  },
  listJurisdictions(options) {
    const base = GST_POS_STATES.filter(
      (s) => options?.includeForeign || s.code !== "99",
    );
    return base.map((s) => ({
      code: s.code,
      name: s.name,
      isActiveForRegistration:
        s.code !== "25" && s.code !== "28" && s.code !== "99",
    }));
  },
  parseTaxQr(rawQr: string) {
    return parseGstEinvoiceQr(rawQr);
  },
};
