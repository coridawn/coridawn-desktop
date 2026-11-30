import { NextResponse } from "next/server";
import {
  enterDemoCompanySession,
  isDemoPersonaSwitcherEnabled,
} from "@indisoftpro/auth";
import { isDemoCompanyEnabled } from "@indisoftpro/config/env";
import { APP_URL } from "@indisoftpro/config/urls";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isDemoCompanyEnabled(process.env) || !isDemoPersonaSwitcherEnabled()) {
    return NextResponse.json(
      { ok: false, error: "Demo company entry is disabled." },
      { status: 403 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    companySlug?: string;
  };
  const companySlug =
    typeof body.companySlug === "string" && body.companySlug.trim()
      ? body.companySlug.trim()
      : "aranya-crafts";

  try {
    const result = await enterDemoCompanySession(companySlug);
    const res = NextResponse.json({
      ok: true,
      companyId: result.companyId,
      companyHandle: result.companyHandle,
      companyName: result.companyName,
      ownerEmail: result.ownerEmail,
      redirectUrl: `${APP_URL}/c/${result.companyHandle}`,
    });
    res.headers.append("Set-Cookie", result.setCookie);
    return res;
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Failed to enter demo company.",
      },
      { status: 400 },
    );
  }
}
