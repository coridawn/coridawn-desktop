import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize } from "@indisoftpro/services/security";
import { createBridgePairSession } from "@indisoftpro/services/bridge";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { resolveTenant } from "@/lib/tenant-context";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../_shared";

export const dynamic = "force-dynamic";

const createPairBodySchema = z
  .object({
    ttlMinutes: z.number().int().min(1).max(30).optional(),
  })
  .optional();

export async function POST(req: Request) {
  if (!isBridgeV2Enabled()) {
    return bridgeDisabledResponse();
  }

  const origin = req.headers.get("origin");
  if (origin && !isTrustedAppOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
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
  const authz = authorize(tenant.role, "settings:manage");
  if (!authz.allowed) {
    return NextResponse.json(
      { error: authz.reason ?? "Forbidden" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await req.json().catch(() => ({}));
  const parsed = createPairBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid pairing request parameters." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result = await createBridgePairSession({
    companyId: tenant.companyId,
    userId: tenant.userId,
    companyName: tenant.companyName,
    role: tenant.role,
    ttlMinutes: parsed.data?.ttlMinutes,
  });

  return NextResponse.json(result, {
    status: 201,
    headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
