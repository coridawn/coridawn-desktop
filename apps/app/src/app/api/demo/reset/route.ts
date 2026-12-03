import { NextResponse } from "next/server";
import { resetDemoCompany } from "@indisoftpro/services/demo/seed-demo-company";

export async function POST() {
  try {
    const result = await resetDemoCompany();
    return NextResponse.json({
      ok: true,
      companyId: result.companyId,
      slug: result.slug,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to reset demo workspace.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
