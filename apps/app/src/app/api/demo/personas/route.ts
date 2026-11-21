import { NextResponse } from "next/server";
import {
  isDemoPersonaSwitcherEnabled,
  listDemoCompanyPersonas,
} from "@indisoftpro/auth";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

export async function GET() {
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

  const personas = await listDemoCompanyPersonas(resolution.tenant.companyId);
  return NextResponse.json({
    ok: true,
    activeUserId: resolution.tenant.userId,
    personas,
  });
}
