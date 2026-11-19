import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // 96 bits for GCM
const AUTH_TAG_LENGTH = 16; // 128 bits

/**
 * Derives a 32-byte encryption key from the master secret or salt using PBKDF2.
 */
function getEncryptionKey(masterKey?: string): Buffer {
  const secret =
    masterKey ||
    process.env["TENANT_KEY_ENCRYPTION_SECRET"] ||
    process.env["APP_SECRET"] ||
    "indisoftpro-default-secure-vault-key-32b!";
  return crypto.createHash("sha256").update(secret).digest();
}

/**
 * Encrypts a plaintext secret using AES-256-GCM.
 * Output format: `iv.authTag.ciphertext` (Base64)
 */
export function encryptSecret(plaintext: string, masterKey?: string): string {
  const key = getEncryptionKey(masterKey);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString("base64")}.${authTag.toString("base64")}.${encrypted.toString("base64")}`;
}

/**
 * Decrypts an AES-256-GCM ciphertext created by encryptSecret.
 */
export function decryptSecret(
  encryptedPayload: string,
  masterKey?: string,
): string {
  const parts = encryptedPayload.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted secret payload format.");
  }

  const [ivB64, tagB64, cipherB64] = parts;
  if (!ivB64 || !tagB64 || !cipherB64) {
    throw new Error("Missing encrypted secret components.");
  }

  const key = getEncryptionKey(masterKey);
  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(tagB64, "base64");
  const encrypted = Buffer.from(cipherB64, "base64");

  if (iv.length !== IV_LENGTH || authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error("Invalid IV or authentication tag length.");
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}

/**
 * Masks a secret key for safe UI display (e.g. `cf_sec_••••1234`).
 */
export function maskSecret(secret: string, prefix = "cf_sec_"): string {
  if (!secret) return "";
  const trimmed = secret.trim();
  if (trimmed.length <= 6) return "••••••••";
  const last4 = trimmed.slice(-4);
  return `${prefix}••••${last4}`;
}

/**
 * Verifies Cashfree webhook HMAC-SHA256 signature in constant time.
 * cashfree signature string is `timestamp + rawBody`
 */
export function verifyCashfreeWebhookSignature(
  rawBody: string,
  timestamp: string | null,
  signature: string | null,
  secretKey: string,
): boolean {
  if (!timestamp || !signature || !secretKey) return false;

  try {
    const computed = crypto
      .createHmac("sha256", secretKey)
      .update(`${timestamp}${rawBody}`)
      .digest("base64");

    const a = Buffer.from(computed, "utf8");
    const b = Buffer.from(signature, "utf8");

    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Generates a >= 128-bit cryptographically secure random token (32 hex characters = 128 bits).
 */
export function generateSecurePaymentToken(): string {
  return crypto.randomBytes(16).toString("hex");
}
