import { createHmac, timingSafeEqual } from "node:crypto";

export interface SignedOutboundWebhookHeaders {
  "x-coridawn-timestamp": string;
  "x-coridawn-signature": string;
  "x-coridawn-delivery-id": string;
}

/**
 * Signs an outbound tenant webhook payload using HMAC-SHA256 over
 * `<timestamp>.<rawBody>` with replay-window timestamp header.
 */
export function signOutboundWebhook(input: {
  rawBody: string;
  secret: string;
  deliveryId: string;
  timestampEpochSeconds?: number;
}): SignedOutboundWebhookHeaders {
  const ts = String(
    input.timestampEpochSeconds ?? Math.floor(Date.now() / 1000),
  );
  const digest = createHmac("sha256", input.secret)
    .update(`${ts}.${input.rawBody}`)
    .digest("hex");

  return {
    "x-coridawn-timestamp": ts,
    "x-coridawn-signature": `sha256=${digest}`,
    "x-coridawn-delivery-id": input.deliveryId,
  };
}

/**
 * Verifies an outbound/inbound Coridawn webhook signature with replay protection.
 */
export function verifyOutboundWebhookSignature(input: {
  rawBody: string;
  timestampHeader: string | null;
  signatureHeader: string | null;
  secret: string | undefined;
  nowEpochSeconds?: number;
  maxSkewSeconds?: number;
}): boolean {
  if (!input.secret || !input.timestampHeader || !input.signatureHeader) {
    return false;
  }
  if (!/^\d+$/.test(input.timestampHeader)) return false;
  if (!input.signatureHeader.startsWith("sha256=")) return false;

  const ts = Number.parseInt(input.timestampHeader, 10);
  const now = input.nowEpochSeconds ?? Math.floor(Date.now() / 1000);
  const maxSkew = input.maxSkewSeconds ?? 300;
  if (Math.abs(now - ts) > maxSkew) return false;

  const providedHex = input.signatureHeader
    .slice("sha256=".length)
    .toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) return false;

  const expectedHex = createHmac("sha256", input.secret)
    .update(`${input.timestampHeader}.${input.rawBody}`)
    .digest("hex");

  const a = Buffer.from(providedHex, "hex");
  const b = Buffer.from(expectedHex, "hex");
  if (a.length !== b.length) return false;

  return timingSafeEqual(a, b);
}

/**
 * Computes capped exponential backoff delay in seconds for webhook delivery retries.
 */
export function computeWebhookBackoffSeconds(
  attempt: number,
  options?: { baseSeconds?: number; maxSeconds?: number },
): number {
  const safeAttempt = Math.max(1, Math.trunc(attempt));
  const base = options?.baseSeconds ?? 10;
  const max = options?.maxSeconds ?? 3600;
  const delay = base * 2 ** (safeAttempt - 1);
  return Math.min(delay, max);
}
