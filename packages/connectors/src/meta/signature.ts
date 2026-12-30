import { createHmac, timingSafeEqual } from "node:crypto";

export interface MetaWebhookChallengeInput {
  mode: string | null;
  verifyToken: string | null;
  challenge: string | null;
  expectedVerifyToken: string | undefined;
}

/**
 * Verifies Meta Graph API GET webhook subscription handshake (WhatsApp / FB / IG).
 */
export function verifyMetaWebhookChallenge(
  input: MetaWebhookChallengeInput,
):
  | { ok: true; challenge: string }
  | { ok: false; status: number; error: string } {
  if (!input.expectedVerifyToken) {
    return {
      ok: false,
      status: 503,
      error: "Meta webhook verify token is not configured.",
    };
  }
  if (input.mode !== "subscribe" || !input.verifyToken || !input.challenge) {
    return {
      ok: false,
      status: 400,
      error: "Invalid webhook challenge parameters.",
    };
  }

  const actual = Buffer.from(input.verifyToken, "utf8");
  const expected = Buffer.from(input.expectedVerifyToken, "utf8");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return { ok: false, status: 403, error: "Webhook verify token mismatch." };
  }

  return { ok: true, challenge: input.challenge };
}

/**
 * Constant-time verification of Meta `x-hub-signature-256` header over raw request bytes.
 * Fails closed when `appSecret` or signature header is missing or malformed.
 */
export function verifyMetaWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null,
  appSecret: string | undefined,
): boolean {
  if (!appSecret || !signatureHeader) return false;
  if (!signatureHeader.startsWith("sha256=")) return false;

  const providedHex = signatureHeader
    .slice("sha256=".length)
    .trim()
    .toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) return false;

  const expectedHex = createHmac("sha256", appSecret)
    .update(rawBody)
    .digest("hex");

  const provided = Buffer.from(providedHex, "hex");
  const expected = Buffer.from(expectedHex, "hex");
  if (provided.length !== expected.length) return false;

  return timingSafeEqual(provided, expected);
}
