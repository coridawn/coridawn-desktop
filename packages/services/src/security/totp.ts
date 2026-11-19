import crypto from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]!;
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31]!;
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const cleaned = input.replace(/=+$/g, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error("Invalid Base32 TOTP secret.");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Generates a 160-bit Base32 RFC 6238 secret using Node's CSPRNG ($0, offline). */
export function generateTotpSecret(bytes = 20): string {
  return base32Encode(crypto.randomBytes(bytes));
}

export function generateHotpToken(
  secretBase32: string,
  counter: number,
  digits = 6,
): string {
  const key = base32Decode(secretBase32);
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  msg.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binCode =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(binCode % 10 ** digits).padStart(digits, "0");
}

/**
 * Verifies a 6-digit RFC 6238 TOTP code within `windowSteps` (default +/- 1 step = +/- 30s)
 * using constant-time comparison.
 */
export function verifyTotpToken(
  secretBase32: string,
  code: string,
  options?: {
    nowMs?: number;
    stepSeconds?: number;
    windowSteps?: number;
    digits?: number;
  },
): boolean {
  const digits = options?.digits ?? 6;
  const cleanCode = code.replace(/\s+/g, "");
  if (!new RegExp(`^\\d{${digits}}$`).test(cleanCode)) return false;

  const stepSeconds = options?.stepSeconds ?? 30;
  const windowSteps = options?.windowSteps ?? 1;
  const currentCounter = Math.floor(
    (options?.nowMs ?? Date.now()) / 1000 / stepSeconds,
  );

  const suppliedBuf = Buffer.from(cleanCode, "utf8");
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const expected = generateHotpToken(
      secretBase32,
      currentCounter + delta,
      digits,
    );
    const expectedBuf = Buffer.from(expected, "utf8");
    if (
      suppliedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(suppliedBuf, expectedBuf)
    ) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(params: {
  secret: string;
  accountName: string;
  issuer?: string;
}): string {
  const issuer = params.issuer ?? "Indisoftpro";
  const label = encodeURIComponent(`${issuer}:${params.accountName}`);
  const q = new URLSearchParams({
    secret: params.secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${label}?${q.toString()}`;
}

export function generateBackupCodes(count = 8): {
  plainCodes: string[];
  hashedCodes: string[];
} {
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(5).toString("hex").toUpperCase();
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5)}`;
    plainCodes.push(formatted);
    hashedCodes.push(hashBackupCode(formatted));
  }
  return { plainCodes, hashedCodes };
}

export function hashBackupCode(code: string): string {
  const normalized = code.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

export function consumeBackupCode(
  storedHashes: string[],
  suppliedCode: string,
): { matched: boolean; remainingHashes: string[] } {
  const targetHash = hashBackupCode(suppliedCode);
  const idx = storedHashes.findIndex((h) => {
    const a = Buffer.from(h, "hex");
    const b = Buffer.from(targetHash, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
  if (idx < 0) return { matched: false, remainingHashes: storedHashes };
  const remainingHashes = storedHashes.filter((_, i) => i !== idx);
  return { matched: true, remainingHashes };
}
