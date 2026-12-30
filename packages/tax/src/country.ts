export type CountryCode = "IN" | (string & {});

export interface TaxRegistrationCheck {
  valid: boolean;
  countryCode: CountryCode;
  taxRegistrationId: string;
  derivedSecondaryId?: string | null;
  jurisdictionCode?: string;
  jurisdictionName?: string;
  reason?: string;
  /** R4: checksum pass only proves format validity, never active registration. */
  statusLabel: "Format valid" | "Invalid format";
}

export interface TaxJurisdiction {
  code: string;
  name: string;
  isActiveForRegistration: boolean;
}

export type TaxQrSignatureStatus = "unverified" | "verified" | "invalid";

export interface DecodedTaxQrDocument {
  countryCode: CountryCode;
  sellerTaxRegistrationId: string;
  buyerTaxRegistrationId: string;
  documentNumber: string;
  documentType: "INV" | "CRN" | "DBN";
  /** Normalized ISO date YYYY-MM-DD when parseable, else raw string. */
  documentDateIso: string | null;
  rawDocumentDate: string;
  totalValue: string;
  itemCount: number;
  primaryClassificationCode: string;
  officialReferenceId: string;
  officialReferenceTimestamp: string | null;
}

export interface TaxQrDecodeResult<TRaw = unknown> {
  ok: boolean;
  countryCode: CountryCode;
  signature: TaxQrSignatureStatus;
  signatureLabel: string;
  keyId?: string;
  data?: DecodedTaxQrDocument;
  rawData?: TRaw;
  warnings: string[];
  error?: string;
}

/**
 * Country-neutral interface isolating jurisdiction-specific tax registration
 * validation, state/jurisdiction tables, and signed tax QR decoding.
 */
export interface CountryTaxProvider {
  readonly countryCode: CountryCode;
  validateTaxRegistrationId(rawId: string): TaxRegistrationCheck;
  listJurisdictions(options?: {
    includeForeign?: boolean;
  }): readonly TaxJurisdiction[];
  parseTaxQr(rawQr: string): TaxQrDecodeResult;
}
