import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSql, type ClaimBridgePairCodeResult } from "@indisoftpro/db";

const claimSchema = z.object({
  code: z.string().length(6),
  agentId: z.string().min(1),
  agentOs: z.string().default("windows"),
  tallyPort: z.number().default(9000),
});

function getRateLimitIdentity(req: Request): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is required.");

  const forwardedIp = req.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  const clientIp = forwardedIp && isIP(forwardedIp) ? forwardedIp : "unknown";
  return createHmac("sha256", secret).update(clientIp).digest("hex");
}

/**
 * POST /api/onboarding/pair/claim
 *
 * Called by the Go tally-bridge (no browser session).
 * Executes the SECURITY DEFINER function claim_bridge_pair_code() which:
 *   1. Finds the code, validates it is unused and non-expired (under full DB owner rights).
 *   2. Atomically creates an import_job and marks the code used.
 *   3. Stamps the user's onboarding_draft if one exists.
 * Returns job token + jobId to the bridge.
 *
 * No app.user_id context is set here — the SECURITY DEFINER function handles
 * all writes internally, so RLS never fires for those statements.
 */
export async function POST(req: Request) {
  let sql: ReturnType<typeof createSql>;
  let rateLimit: { allowed: boolean; retry_after_seconds: number } | undefined;
  try {
    sql = createSql();
    const identityHash = getRateLimitIdentity(req);
    const rows = await sql<
      { allowed: boolean; retry_after_seconds: number }[]
    >`
      SELECT * FROM consume_pair_claim_rate_limit(${identityHash})
    `;
    rateLimit = rows[0];
  } catch (err: unknown) {
    console.error("Pair claim rate limit error:", err);
    return NextResponse.json(
      { error: "Pair claim is temporarily unavailable" },
      { status: 503 },
    );
  }

  if (!rateLimit) {
    console.error("Pair claim rate limit returned no result.");
    return NextResponse.json(
      { error: "Pair claim is temporarily unavailable" },
      { status: 503 },
    );
  }
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many pairing attempts", code: "RATE_LIMITED" },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retry_after_seconds) },
      },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return NextResponse.json(
      { error: "Invalid claim payload" },
      { status: 400 },
    );
  }
  const parsed = claimSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid claim payload" },
      { status: 400 },
    );
  }

  const { code, agentId, agentOs, tallyPort } = parsed.data;

  // Use raw sql so we can call the SECURITY DEFINER function directly.
  // createSql() reuses the global pool — no extra connections.
  let row: ClaimBridgePairCodeResult;
  try {
    const rows = await sql<ClaimBridgePairCodeResult[]>`
      SELECT * FROM claim_bridge_pair_code(
        ${code},
        ${agentId},
        ${agentOs},
        ${tallyPort}
      )
    `;
    if (!rows[0]) {
      return NextResponse.json(
        { error: "No result from claim function" },
        { status: 500 },
      );
    }
    row = rows[0];
  } catch (err: unknown) {
    console.error("Pair claim error:", err);
    const msg = err instanceof Error ? err.message : "Database error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  switch (row.result_code) {
    case "not_found":
      return NextResponse.json(
        { error: "Invalid pairing code" },
        { status: 404 },
      );
    case "expired":
      return NextResponse.json(
        { error: "Pairing code has expired" },
        { status: 410 },
      );
    case "already_used":
      return NextResponse.json(
        { error: "Pairing code has already been used" },
        { status: 409 },
      );
    case "ok":
      return NextResponse.json({
        jobToken: row.job_token,
        jobId: row.job_id,
        expiresIn: 3600,
      });
    default:
      return NextResponse.json(
        { error: "Unexpected claim result" },
        { status: 500 },
      );
  }
}
