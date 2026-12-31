import { NextResponse } from "next/server";
import {
  checkDuplicates,
  duplicateCheckRequestSchema,
} from "@coridawn/services/duplicates";
import { authorize } from "@coridawn/services/security";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { reportScope, resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 120;
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(
  key: string,
  now: number,
): { allowed: boolean; retryAfterSec: number } {
  const cutoff = now - WINDOW_MS;
  const timestamps = (rateBuckets.get(key) ?? []).filter((ts) => ts > cutoff);
  if (timestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    const oldest = timestamps[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + WINDOW_MS - now) / 1000),
    );
    rateBuckets.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);

  // Opportunistic bound to keep memory strictly bounded in long-lived workers
  if (rateBuckets.size > 5000) {
    for (const [k, vals] of rateBuckets) {
      if (vals.length === 0 || vals[vals.length - 1]! <= cutoff) {
        rateBuckets.delete(k);
      }
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !isTrustedAppOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { tenant } = resolution;
  const limit = checkRateLimit(
    `${tenant.companyId}:${tenant.userId}`,
    Date.now(),
  );
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many duplicate checks. Pause a moment and try again." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(limit.retryAfterSec),
        },
      },
    );
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = duplicateCheckRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid duplicate check payload.",
        issues: parsed.error.issues,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const scope = reportScope(tenant, {
    key: "custom",
    from: today,
    to: today,
  });

  const result = await checkDuplicates(
    scope,
    parsed.data.entity,
    parsed.data.candidate,
    {
      excludeId: parsed.data.excludeId,
      companyHandle: tenant.handle,
    },
  );

  return NextResponse.json(
    {
      ...result,
      canOverrideDuplicates: authorize(tenant.role, "duplicates.override")
        .allowed,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
