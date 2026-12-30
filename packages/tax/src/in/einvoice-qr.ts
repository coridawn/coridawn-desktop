import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
} from "@coridawn/contracts/money";
import {
  gstEinvoiceQrDataSchema,
  gstEinvoiceQrHeaderSchema,
  type GstEinvoiceQrData,
  type GstEinvoiceQrHeader,
} from "@coridawn/contracts";
import type {
  DecodedTaxQrDocument,
  TaxQrDecodeResult,
  TaxQrSignatureStatus,
} from "../country";
import { validateGstin } from "../gstin";

const MAX_QR_LENGTH = 8192;
const BASE64URL_SEGMENT_REGEX = /^[A-Za-z0-9_-]+$/;

export interface ParseGstEinvoiceQrOptions {
  /**
   * Optional synchronous RS256 verification callback (injected by Node server helpers
   * or WebCrypto wrappers). When omitted or returning `null`, signature remains `unverified`.
   */
  verifySignature?: (
    signingInput: string,
    signatureB64Url: string,
    header: GstEinvoiceQrHeader,
  ) => "verified" | "invalid" | "unverified";
}

export type GstEinvoiceQrDecodeResult = TaxQrDecodeResult<GstEinvoiceQrData> & {
  header?: GstEinvoiceQrHeader;
  issuer?: string;
};

function failQr(
  error: string,
  warnings: string[] = [],
  signature: TaxQrSignatureStatus = "invalid",
): GstEinvoiceQrDecodeResult {
  return {
    ok: false,
    countryCode: "IN",
    signature,
    signatureLabel: "Decoded from QR — signature not verified",
    warnings,
    error,
  };
}

function decodeBase64UrlToUtf8(segment: string): string | null {
  if (!segment || !BASE64URL_SEGMENT_REGEX.test(segment)) {
    return null;
  }
  const paddedLength = segment.length + ((4 - (segment.length % 4)) % 4);
  const base64 = segment
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(paddedLength, "=");

  try {
    if (typeof Buffer !== "undefined") {
      return Buffer.from(base64, "base64").toString("utf8");
    }
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function parseDdMmYyyyToIso(raw: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
  if (!m) return null;
  const dd = parseInt(m[1] ?? "", 10);
  const mm = parseInt(m[2] ?? "", 10);
  const yyyy = parseInt(m[3] ?? "", 10);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const dt = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (
    dt.getUTCFullYear() !== yyyy ||
    dt.getUTCMonth() !== mm - 1 ||
    dt.getUTCDate() !== dd
  ) {
    return null;
  }
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/**
 * Pure, fuzz-safe decoder for NIC GST e-Invoice Signed QR Code compact JWTs (CAS-022 / R3).
 * Performs zero network calls, caps input length, never throws, and defaults to
 * `signature: "unverified"` unless an explicit verification callback confirms RS256.
 */
export function parseGstEinvoiceQr(
  rawInput: string,
  options?: ParseGstEinvoiceQrOptions,
): GstEinvoiceQrDecodeResult {
  if (typeof rawInput !== "string") {
    return failQr("QR payload must be a string.");
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return failQr("QR payload is empty.");
  }
  if (trimmed.length > MAX_QR_LENGTH) {
    return failQr(
      `QR payload exceeds ${MAX_QR_LENGTH} character safety limit.`,
    );
  }

  const parts = trimmed.split(".");
  if (parts.length !== 3) {
    return failQr("QR payload is not a compact 3-part JWT.");
  }

  const [headerSeg, payloadSeg, sigSeg] = parts as [string, string, string];
  if (!headerSeg || !payloadSeg || !sigSeg) {
    return failQr("JWT header, payload, or signature segment is empty.");
  }
  if (!BASE64URL_SEGMENT_REGEX.test(sigSeg)) {
    return failQr("JWT signature segment is not valid base64url.");
  }

  const headerText = decodeBase64UrlToUtf8(headerSeg);
  const payloadText = decodeBase64UrlToUtf8(payloadSeg);
  if (!headerText || !payloadText) {
    return failQr(
      "JWT header or payload could not be base64url-decoded as UTF-8.",
    );
  }

  let headerJson: unknown;
  let payloadJson: unknown;
  try {
    headerJson = JSON.parse(headerText);
    payloadJson = JSON.parse(payloadText);
  } catch {
    return failQr("JWT header or payload is not valid JSON.");
  }

  const parsedHeader = gstEinvoiceQrHeaderSchema.safeParse(headerJson);
  if (!parsedHeader.success) {
    return failQr("JWT header is missing required fields (alg).");
  }

  const warnings: string[] = [];
  if (parsedHeader.data.alg !== "RS256") {
    warnings.push(
      `Unexpected QR signing algorithm '${parsedHeader.data.alg}'; expected RS256.`,
    );
  }

  if (
    !payloadJson ||
    typeof payloadJson !== "object" ||
    Array.isArray(payloadJson)
  ) {
    return failQr("JWT payload must be a JSON object.", warnings);
  }

  const payloadRecord = payloadJson as Record<string, unknown>;
  const issuer =
    typeof payloadRecord.iss === "string" ? payloadRecord.iss : undefined;
  if (issuer !== "NIC") {
    warnings.push(
      "QR issuer claim is not 'NIC'; treat extracted values as unverified evidence.",
    );
  }

  const rawDataClaim = payloadRecord.data;
  let dataCandidate: unknown = rawDataClaim;
  if (typeof rawDataClaim === "string") {
    try {
      dataCandidate = JSON.parse(rawDataClaim);
    } catch {
      return failQr("JWT 'data' claim is not valid JSON.", warnings);
    }
  }
  if (!dataCandidate || typeof dataCandidate !== "object") {
    return failQr(
      "JWT payload does not contain a valid 'data' claim.",
      warnings,
    );
  }

  const parsedData = gstEinvoiceQrDataSchema.safeParse(dataCandidate);
  if (!parsedData.success) {
    return failQr(
      "QR 'data' claim failed schema validation against NIC e-invoice fields.",
      warnings,
    );
  }

  const qrData = parsedData.data;
  const isoDate = parseDdMmYyyyToIso(qrData.DocDt);
  if (!isoDate) {
    warnings.push(
      `Document date '${qrData.DocDt}' is not a valid DD/MM/YYYY calendar date.`,
    );
  }

  const sellerCheck = validateGstin(qrData.SellerGstin);
  if (!sellerCheck.valid) {
    warnings.push(
      `Seller GSTIN '${qrData.SellerGstin}' failed Mod-36 checksum validation.`,
    );
  }

  if (qrData.BuyerGstin.toUpperCase() !== "URP") {
    const buyerCheck = validateGstin(qrData.BuyerGstin);
    if (!buyerCheck.valid) {
      warnings.push(
        `Buyer GSTIN '${qrData.BuyerGstin}' failed Mod-36 checksum validation.`,
      );
    }
  }

  let totalValueStr: string;
  try {
    ensureMoneyDecimalConfig();
    totalValueStr = formatMoney(D(String(qrData.TotInvVal)));
  } catch {
    return failQr("TotInvVal is not a valid decimal value.", warnings);
  }

  let signatureStatus: TaxQrSignatureStatus = "unverified";
  if (options?.verifySignature) {
    signatureStatus = options.verifySignature(
      `${headerSeg}.${payloadSeg}`,
      sigSeg,
      parsedHeader.data,
    );
  }

  const signatureLabel =
    signatureStatus === "verified"
      ? `Signature verified (key ${parsedHeader.data.kid ?? "unknown"})`
      : signatureStatus === "invalid"
        ? "QR signature verification failed — treat as untrusted"
        : "Decoded from QR — signature not verified";

  const decoded: DecodedTaxQrDocument = {
    countryCode: "IN",
    sellerTaxRegistrationId: qrData.SellerGstin.toUpperCase(),
    buyerTaxRegistrationId: qrData.BuyerGstin.toUpperCase(),
    documentNumber: qrData.DocNo,
    documentType: qrData.DocTyp,
    documentDateIso: isoDate,
    rawDocumentDate: qrData.DocDt,
    totalValue: totalValueStr,
    itemCount: qrData.ItemCnt,
    primaryClassificationCode: qrData.MainHsnCode,
    officialReferenceId: qrData.Irn.toLowerCase(),
    officialReferenceTimestamp: qrData.IrnDt ?? null,
  };

  return {
    ok: signatureStatus !== "invalid",
    countryCode: "IN",
    signature: signatureStatus,
    signatureLabel,
    keyId: parsedHeader.data.kid,
    header: parsedHeader.data,
    issuer,
    data: decoded,
    rawData: qrData,
    warnings,
    ...(signatureStatus === "invalid"
      ? { error: "QR cryptographic signature check failed." }
      : {}),
  };
}
