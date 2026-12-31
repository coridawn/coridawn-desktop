import { createVerify } from "node:crypto";
import {
  parseGstEinvoiceQr,
  type GstEinvoiceQrDecodeResult,
} from "./einvoice-qr";

/**
 * Official NIC e-Invoice documentation sample RSA-2048 Public Key from
 * https://einvoice1.gst.gov.in/Documents/Qrcode_procedure.pdf (fetched 2026-11-29).
 * Key ID: 4DE1544AE695BDC84EC7BC12F2F57F813F44E301 (for NIC sample verification).
 * Production IRP keys from Others/Publickeys remain UNRESOLVED (BLK-043) unless supplied explicitly.
 */
export const NIC_QR_DOC_SAMPLE_KID = "4DE1544AE695BDC84EC7BC12F2F57F813F44E301";
export const NIC_QR_DOC_SAMPLE_PUBLIC_KEY_PEM = [
  "-----BEGIN PUBLIC KEY-----",
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA6SyVxBs9q+Ikl+ecYgi7",
  "pLmqDtdG/o70eYC/yEIuHUnqipNabilOGpDVmd2vfpAYq+fQp1EK3MEFp43uv/nz",
  "zQNN+nsp40XRQT155pAnjSglfdkLuIooLlP4ip9pPDnAMhHDGvsoDMDPpgY/XQyh",
  "NtuVxZ+P55+LsKE6vVCCggAT7lCwvMHoyuKlPLIKt3FZqo0JvnuMf6udXFDU/pOF",
  "jLTkUvkMzmhUK5v3oTfFKi3ztfYaldroI6fbgpBvuMbAtaBMKidqsAxKVfDiisw2",
  "+Q+RvBjSb8DEDss85yLzjfshZlzAPCoVZ7kKPq3ad5Jd0c8Z/qK/A6B9qtW78urb",
  "YQIDAQAB",
  "-----END PUBLIC KEY-----",
].join("\n");

export interface VerifyGstEinvoiceQrNodeOptions {
  /** Map of `kid` -> PEM public key. If kid is missing, stays `unverified`. */
  keysByKid?: Record<string, string>;
  /** Include the documented NIC Qrcode_procedure.pdf sample key (default false in prod). */
  includeDocSampleKey?: boolean;
}

/**
 * Server-side Node helper that verifies RS256 signatures against an injected NIC
 * public key registry, failing closed to `unverified` if no key matches `kid`.
 */
export function verifyGstEinvoiceQrWithNodeCrypto(
  rawQr: string,
  options?: VerifyGstEinvoiceQrNodeOptions,
): GstEinvoiceQrDecodeResult {
  const registry: Record<string, string> = {
    ...(options?.includeDocSampleKey
      ? { [NIC_QR_DOC_SAMPLE_KID]: NIC_QR_DOC_SAMPLE_PUBLIC_KEY_PEM }
      : {}),
    ...(options?.keysByKid ?? {}),
  };

  return parseGstEinvoiceQr(rawQr, {
    verifySignature(signingInput, signatureB64Url, header) {
      if (header.alg !== "RS256" || !header.kid) {
        return "unverified";
      }
      const pem = registry[header.kid];
      if (!pem) {
        return "unverified";
      }
      try {
        const verifier = createVerify("RSA-SHA256");
        verifier.update(signingInput);
        verifier.end();
        const sigBuf = Buffer.from(signatureB64Url, "base64url");
        return verifier.verify(pem, sigBuf) ? "verified" : "invalid";
      } catch {
        return "invalid";
      }
    },
  });
}
