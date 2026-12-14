import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildStaticMapServerUrl,
  checkAndConsumeMapsBudget,
  getEntityGeocodeTarget,
  getGoogleMapsServerKey,
  isGeoCoordinateExpired,
  isMapsKillSwitched,
  STATIC_MAP_DEFAULT_HEIGHT,
  STATIC_MAP_DEFAULT_WIDTH,
  STATIC_MAP_MAX_HEIGHT,
  STATIC_MAP_MAX_WIDTH,
} from "@coridawn/services/integrations";
import { readGate } from "@/lib/tenant-gate";

export const dynamic = "force-dynamic";

const staticQuerySchema = z.object({
  entityType: z.enum(["party", "godown"]),
  entityId: z.string().uuid(),
  w: z.coerce
    .number()
    .int()
    .min(64)
    .max(STATIC_MAP_MAX_WIDTH)
    .default(STATIC_MAP_DEFAULT_WIDTH),
  h: z.coerce
    .number()
    .int()
    .min(64)
    .max(STATIC_MAP_MAX_HEIGHT)
    .default(STATIC_MAP_DEFAULT_HEIGHT),
  dpr: z.coerce.number().min(1).max(3).default(1),
});

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 30;
const tenantWindowBuckets = new Map<
  string,
  { count: number; resetAt: number }
>();

function consumeTenantRateSlot(companyId: string, now = Date.now()): boolean {
  const existing = tenantWindowBuckets.get(companyId);
  if (!existing || now >= existing.resetAt) {
    tenantWindowBuckets.set(companyId, {
      count: 1,
      resetAt: now + RATE_WINDOW_MS,
    });
    return true;
  }
  if (existing.count >= RATE_MAX_REQUESTS) {
    return false;
  }
  existing.count += 1;
  return true;
}

export async function GET(request: Request) {
  const gate = await readGate();
  if (!gate.ok) {
    return NextResponse.json({ ok: false, error: gate.error }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const parsed = staticQuerySchema.safeParse({
    entityType: searchParams.get("entityType"),
    entityId: searchParams.get("entityId"),
    w: searchParams.get("w") ?? STATIC_MAP_DEFAULT_WIDTH,
    h: searchParams.get("h") ?? STATIC_MAP_DEFAULT_HEIGHT,
    dpr: searchParams.get("dpr") ?? 1,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid static map request parameters." },
      { status: 400 },
    );
  }

  if (isMapsKillSwitched()) {
    return new Response(null, { status: 204 });
  }

  const apiKey = getGoogleMapsServerKey();
  if (!apiKey) {
    return new Response(null, { status: 204 });
  }

  const target = await getEntityGeocodeTarget(
    gate.scope,
    parsed.data.entityType,
    parsed.data.entityId,
  );
  if (
    !target ||
    !target.latitude ||
    !target.longitude ||
    isGeoCoordinateExpired(target.geoRefreshedAt)
  ) {
    return new Response(null, { status: 204 });
  }

  if (!consumeTenantRateSlot(gate.tenant.companyId)) {
    return new Response(null, { status: 204 });
  }

  const budget = await checkAndConsumeMapsBudget(gate.tenant.companyId, {
    operation: "static",
  });
  if (!budget.allowed) {
    return new Response(null, { status: 204 });
  }

  try {
    const upstreamUrl = buildStaticMapServerUrl({
      latitude: target.latitude,
      longitude: target.longitude,
      width: parsed.data.w,
      height: parsed.data.h,
      dpr: parsed.data.dpr,
      apiKey,
    });
    const upstream = await fetch(upstreamUrl, {
      signal: AbortSignal.timeout(6_000),
    });
    if (!upstream.ok || !upstream.body) {
      return new Response(null, { status: 204 });
    }

    const contentType = upstream.headers.get("content-type") || "image/png";
    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 204 });
  }
}
