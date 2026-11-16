import { createHmac, createHash, timingSafeEqual } from "node:crypto";

/**
 * QStash is the production scheduler: it calls the runner on a cron and signs the
 * request. The runner accepts either that signature or the shared secret the
 * local scheduler uses, so development has no external dependency.
 */

export interface QstashScheduleInput {
  /** Public URL of the runner, e.g. https://app.example.com/api/jobs/run */
  destination: string;
  /** Five-field cron, e.g. "*\/5 * * * *". */
  cron: string;
}

/** Registers (or updates) the schedule. Reads env names only. */
export async function registerQstashSchedule(
  input: QstashScheduleInput,
): Promise<{ ok: true }> {
  const token = process.env.QSTASH_TOKEN;
  if (!token)
    throw new Error(
      "Set QSTASH_TOKEN before registering the production scheduler.",
    );
  const base = process.env.QSTASH_URL ?? "https://qstash.upstash.io";
  const response = await fetch(
    `${base}/v2/schedules/${encodeURIComponent(input.destination)}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Upstash-Cron": input.cron,
        "Upstash-Method": "POST",
      },
    },
  );
  if (!response.ok) {
    throw new Error(`QStash refused the schedule (${response.status}).`);
  }
  return { ok: true };
}

interface SignatureClaims {
  iss?: string;
  body?: string;
  exp?: number;
  nbf?: number;
}

/**
 * Verifies an `Upstash-Signature` JWT: HS256 over the encoded parts, issuer
 * "Upstash", token lifetime, and the claim carrying the SHA-256 of the body.
 * Supports both QSTASH_CURRENT_SIGNING_KEY and QSTASH_NEXT_SIGNING_KEY for zero-downtime rotation.
 */
export function verifyQstashSignature(
  token: string,
  body: string,
  signingKeyOrKeys?: string | string[],
): boolean {
  const keys = Array.isArray(signingKeyOrKeys)
    ? signingKeyOrKeys.filter(Boolean)
    : signingKeyOrKeys
      ? [signingKeyOrKeys]
      : [
          process.env.QSTASH_CURRENT_SIGNING_KEY,
          process.env.QSTASH_NEXT_SIGNING_KEY,
        ].filter((k): k is string => Boolean(k));

  if (keys.length === 0) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [header, payload, signature] = parts as [string, string, string];

  const given = Buffer.from(signature, "base64url");
  const validSig = keys.some((signingKey) => {
    const expected = createHmac("sha256", signingKey)
      .update(`${header}.${payload}`)
      .digest("base64url");
    const want = Buffer.from(expected, "base64url");
    return given.length === want.length && timingSafeEqual(given, want);
  });
  if (!validSig) return false;

  let claims: SignatureClaims;
  try {
    claims = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as SignatureClaims;
  } catch {
    return false;
  }
  if (claims.iss !== "Upstash") return false;
  const now = Math.floor(Date.now() / 1000);
  if (claims.exp !== undefined && claims.exp < now) return false;
  if (claims.nbf !== undefined && claims.nbf > now + 5) return false;
  if (claims.body) {
    const digest = createHash("sha256").update(body).digest("base64url");
    if (digest !== claims.body) return false;
  }
  return true;
}

/** The shared secret the local scheduler sends. */
export function verifyRunnerSecret(header: string | null): boolean {
  const secret = process.env.JOB_RUNNER_SECRET;
  if (!secret) return false;
  const given = header?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
