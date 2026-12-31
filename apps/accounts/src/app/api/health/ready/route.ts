import {
  checkInMemoryRateLimit,
  getTrustedClientIp,
} from "@coridawn/config/http";
import { createSql } from "@coridawn/db";

export const dynamic = "force-dynamic";

const sql = createSql();

export async function GET(request: Request): Promise<Response> {
  const clientIp =
    getTrustedClientIp(request.headers, process.env) ?? "unknown";
  const rl = checkInMemoryRateLimit(`ready:accounts:${clientIp}`, 30, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { ok: false, status: "rate_limited", service: "accounts" },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(rl.retryAfterSeconds),
        },
      },
    );
  }

  const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? null;
  try {
    await sql`SELECT 1`;
    const rows = await sql<{ name: string; applied_at: Date | string }[]>`
      SELECT name, applied_at
      FROM lane_migration
      ORDER BY name DESC
    `;
    const latest = rows[0];
    return Response.json(
      {
        ok: true,
        status: "ok",
        service: "accounts",
        db: "connected",
        migrations: {
          count: rows.length,
          latest: latest?.name ?? null,
          latestAppliedAt: latest?.applied_at
            ? new Date(latest.applied_at).toISOString()
            : null,
        },
        sha,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      {
        ok: false,
        status: "error",
        service: "accounts",
        db: "disconnected",
        sha,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
