import { NextResponse, type NextRequest } from "next/server";
import { updateWorkScorePrefSchema } from "@indisoftpro/contracts";
import {
  getWorkScorePayload,
  updateWorkScorePref,
} from "@indisoftpro/services/work-score";
import { requireWorkTenant, workHubDb } from "../_helpers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireWorkTenant();
  if (!auth.ok) return auth.response;

  const force = request.nextUrl.searchParams.get("refresh") === "1";
  const payload = await getWorkScorePayload(workHubDb(), auth.scope, {
    forceScore: force,
  });
  return NextResponse.json(payload);
}

export async function PUT(request: NextRequest) {
  const auth = await requireWorkTenant();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = updateWorkScorePrefSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid preferences." },
      { status: 400 },
    );
  }

  const pref = await updateWorkScorePref(
    workHubDb(),
    auth.scope,
    parsed.data,
  );
  return NextResponse.json({ pref });
}
