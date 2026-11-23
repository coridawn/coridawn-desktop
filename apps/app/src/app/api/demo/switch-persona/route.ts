import { NextResponse } from "next/server";
import {
  isDemoPersonaSwitcherEnabled,
  switchDemoPersonaSession,
} from "@indisoftpro/auth";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isTrustedAppOrigin(request)) {
    return NextResponse.json(
      { ok: false, error: "Invalid request origin." },
      { status: 403 },
    );
  }
  if (!isDemoPersonaSwitcherEnabled()) {
    return NextResponse.json(
      { ok: false, error: "Demo persona switcher is disabled." },
      { status: 403 },
    );
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  if (!resolution.tenant.isDemo) {
    return NextResponse.json(
      {
        ok: false,
        error: "Demo persona switcher is restricted to demo companies.",
      },
      { status: 403 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    userId?: string;
  };
  if (!body.userId || typeof body.userId !== "string") {
    return NextResponse.json(
      { ok: false, error: "userId is required." },
      { status: 400 },
    );
  }

  try {
    const result = await switchDemoPersonaSession({
      companyId: resolution.tenant.companyId,
      actorUserId: resolution.tenant.userId,
      targetUserId: body.userId,
    });
    const res = NextResponse.json({
      ok: true,
      persona: result.persona,
    });
    res.headers.append("Set-Cookie", result.setCookie);
    return res;
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to switch persona.",
      },
      { status: 400 },
    );
  }
}
