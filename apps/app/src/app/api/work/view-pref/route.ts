import { NextResponse, type NextRequest } from "next/server";
import { workViewPrefUpdateSchema } from "@indisoftpro/contracts";
import { saveTaskViewPref } from "@indisoftpro/services/work-hub";
import { mapWorkHubError, requireWorkTenant, workHubDb } from "../_helpers";

export const dynamic = "force-dynamic";

export async function PUT(request: NextRequest) {
  const auth = await requireWorkTenant();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = workViewPrefUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid view preferences." },
      { status: 400 },
    );
  }

  try {
    await saveTaskViewPref(
      workHubDb(),
      auth.scope,
      parsed.data.activeView,
      parsed.data.filters,
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return mapWorkHubError(err);
  }
}
