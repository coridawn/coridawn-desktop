import { createHmac, timingSafeEqual } from "node:crypto";
import { DEMO_WORKSPACE_CATALOG } from "./catalog";
import { computeNextHourlyResetIso } from "./sandbox-session";
import type { QstashResetRequest, QstashResetResult } from "./types";

/**
 * Verifies an HMAC-SHA256 webhook signature (Upstash QStash compatible) using
 * constant-time comparison so forged reset requests are rejected.
 */
export function verifyQstashResetSignature(params: {
  signatureHeader: string | null;
  rawBody: string;
  signingKey: string | null;
}): boolean {
  if (!params.signingKey || !params.signatureHeader) return false;
  const expected = createHmac("sha256", params.signingKey)
    .update(params.rawBody, "utf8")
    .digest("hex");

  const provided = params.signatureHeader.trim().toLowerCase();
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

export function computeQstashTestSignature(
  rawBody: string,
  signingKey: string,
): string {
  return createHmac("sha256", signingKey).update(rawBody, "utf8").digest("hex");
}

/**
 * Thin orchestration helper called by `POST /api/demo/reset` (keeping route.ts
 * strictly HTTP verbs only). Never mutates production non-demo tenants.
 */
export async function runHourlyDemoReset(
  req: QstashResetRequest,
  onResetCompanies: (companyIds: ReadonlyArray<string>) => Promise<number>,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ status: number; body: QstashResetResult }> {
  const now = req.now ?? new Date();
  const resetAtIso = now.toISOString();
  const nextResetAtIso = computeNextHourlyResetIso(now);

  const isProd = (env.NODE_ENV ?? "").trim().toLowerCase() === "production";
  const liveDemoEnabled =
    (env.ENABLE_LIVE_DEMO ?? "").trim().toLowerCase() === "true";

  if (isProd && !liveDemoEnabled && !req.force) {
    return {
      status: 200,
      body: {
        ok: true,
        skipped: true,
        reason: "live_demo_disabled_in_production",
        resetAtIso,
        nextResetAtIso,
        companiesReset: 0,
      },
    };
  }

  const requireSig = Boolean(req.currentSigningKey) || isProd;
  if (requireSig) {
    const valid = verifyQstashResetSignature({
      signatureHeader: req.signatureHeader,
      rawBody: req.rawBody,
      signingKey: req.currentSigningKey,
    });
    if (!valid) {
      return {
        status: 401,
        body: {
          ok: false,
          skipped: true,
          reason: "invalid_qstash_signature",
          resetAtIso,
          nextResetAtIso,
          companiesReset: 0,
        },
      };
    }
  }

  const companyIds = DEMO_WORKSPACE_CATALOG.map((w) => w.companyId);
  const companiesReset = await onResetCompanies(companyIds);

  return {
    status: 200,
    body: {
      ok: true,
      skipped: false,
      resetAtIso,
      nextResetAtIso,
      companiesReset,
    },
  };
}
