import { NextResponse, type NextRequest } from "next/server";
import { workTaskCreateSchema } from "@indisoftpro/contracts";
import {
  createWorkTask,
  listWorkHubWorkspace,
} from "@indisoftpro/services/work-hub";
import { getWorkRealtimeHub } from "@/lib/work-realtime-hub";
import { mapWorkHubError, requireWorkTenant, workHubDb } from "../_helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireWorkTenant();
  if (!auth.ok) return auth.response;

  try {
    const workspace = await listWorkHubWorkspace(
      workHubDb(),
      auth.scope,
      auth.tenant.role,
    );
    return NextResponse.json(workspace);
  } catch (err) {
    return mapWorkHubError(err);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireWorkTenant();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = workTaskCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid task payload." },
      { status: 400 },
    );
  }

  try {
    const task = await createWorkTask(
      workHubDb(),
      auth.scope,
      auth.tenant.role,
      parsed.data,
    );
    getWorkRealtimeHub().notifyCompanyWorkEvent(auth.tenant.companyId);
    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    return mapWorkHubError(err);
  }
}
