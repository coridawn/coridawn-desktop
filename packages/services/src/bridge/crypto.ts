import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";

const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

/** Generates an uppercase Crockford Base32 pairing code (default 8 chars = 40 bits). */
export function generateCrockfordPairCode(length = 8): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += CROCKFORD_ALPHABET[bytes[i]! % CROCKFORD_ALPHABET.length];
  }
  return out;
}

/** Normalizes user/CLI Crockford input (`O->0`, `I/L->1`, strips hyphens/spaces). Returns null if invalid. */
export function normalizeCrockfordPairCode(raw: string): string | null {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (!/^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{8}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

/** Formats an 8-char code as `XXXX-XXXX` for display. */
export function formatCrockfordPairCode(code: string): string {
  if (code.length !== 8) return code;
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function sha256Hex(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

export interface CanonicalPayloadInput {
  method: string;
  pathname: string;
  timestampSec: string | number;
  nonce: string;
  rawBody: string | Buffer;
}

/**
 * Canonical Ed25519 signing string shared identically by the Go agent and Next.js server:
 * `v1\nMETHOD\nPATHNAME\nTIMESTAMP_SEC\nNONCE\nBODY_SHA256_HEX`
 */
export function buildCanonicalBridgePayload(
  input: CanonicalPayloadInput,
): string {
  const bodyHash = sha256Hex(input.rawBody);
  return [
    "v1",
    input.method.trim().toUpperCase(),
    input.pathname,
    String(input.timestampSec).trim(),
    input.nonce.trim(),
    bodyHash,
  ].join("\n");
}

export interface NormalizedEd25519Key {
  spkiBase64: string;
  rawBase64: string;
  fingerprint: string;
}

/**
 * Accepts a base64-encoded 32-byte raw Ed25519 public key or 44-byte SPKI DER public key
 * and returns canonical SPKI DER base64 + SHA-256 fingerprint of the raw 32-byte key.
 */
export function normalizeEd25519PublicKey(
  inputBase64: string,
): NormalizedEd25519Key | null {
  let buf: Buffer;
  try {
    buf = Buffer.from(inputBase64.trim(), "base64");
  } catch {
    return null;
  }

  let spkiBuf: Buffer;
  let rawBuf: Buffer;
  if (buf.length === 32) {
    rawBuf = buf;
    spkiBuf = Buffer.concat([ED25519_SPKI_PREFIX, rawBuf]);
  } else if (
    buf.length === 44 &&
    buf.subarray(0, ED25519_SPKI_PREFIX.length).equals(ED25519_SPKI_PREFIX)
  ) {
    spkiBuf = buf;
    rawBuf = buf.subarray(ED25519_SPKI_PREFIX.length);
  } else {
    return null;
  }

  try {
    const keyObj = createPublicKey({
      key: spkiBuf,
      format: "der",
      type: "spki",
    });
    if (keyObj.asymmetricKeyType !== "ed25519") return null;
    return {
      spkiBase64: spkiBuf.toString("base64"),
      rawBase64: rawBuf.toString("base64"),
      fingerprint: sha256Hex(rawBuf),
    };
  } catch {
    return null;
  }
}

export function verifyEd25519Payload(
  spkiBase64: string,
  signatureBase64: string,
  canonicalPayload: string,
): boolean {
  try {
    const spkiBuf = Buffer.from(spkiBase64, "base64");
    const sigBuf = Buffer.from(signatureBase64.trim(), "base64");
    if (sigBuf.length !== 64) return false;
    const keyObj = createPublicKey({
      key: spkiBuf,
      format: "der",
      type: "spki",
    });
    return verify(null, Buffer.from(canonicalPayload, "utf8"), keyObj, sigBuf);
  } catch {
    return false;
  }
}
