import { NextResponse, type NextRequest } from "next/server";
import { workTaskUpdateSchema } from "@indisoftpro/contracts";
import {
  deleteWorkTask,
  getWorkTaskDetail,
  updateWorkTask,
} from "@indisoftpro/services/work-hub";
import { getWorkRealtimeHub } from "@/lib/work-realtime-hub";
import { mapWorkHubError, requireWorkTenant, workHubDb } from "../../_helpers";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ taskId: string }> },
) {
  const auth = await requireWorkTenant();
  if (!auth.ok) return auth.response;

  const { taskId } = await context.params;
  if (!UUID_RE.test(taskId)) {
    return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
  }

  try {
    const detail = await getWorkTaskDetail(workHubDb(), auth.scope, taskId);
    return NextResponse.json(detail);
  } catch (err) {
    return mapWorkHubError(err);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ taskId: string }> },
) {
  const auth = await requireWorkTenant();
  if (!auth.ok) return auth.response;

  const { taskId } = await context.params;
  if (!UUID_RE.test(taskId)) {
    return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = workTaskUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid task update." },
      { status: 400 },
    );
  }

  try {
    const task = await updateWorkTask(
      workHubDb(),
      auth.scope,
      auth.tenant.role,
      taskId,
      parsed.data,
    );
    getWorkRealtimeHub().notifyCompanyWorkEvent(auth.tenant.companyId);
    return NextResponse.json({ task });
  } catch (err) {
    return mapWorkHubError(err);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ taskId: string }> },
) {
  const auth = await requireWorkTenant();
  if (!auth.ok) return auth.response;

  const { taskId } = await context.params;
  if (!UUID_RE.test(taskId)) {
    return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
  }

  const versionParam = request.nextUrl.searchParams.get("version");
  const expectedVersion = versionParam ? Number(versionParam) : undefined;

  try {
    await deleteWorkTask(
      workHubDb(),
      auth.scope,
      auth.tenant.role,
      taskId,
      Number.isInteger(expectedVersion) ? expectedVersion : undefined,
    );
    getWorkRealtimeHub().notifyCompanyWorkEvent(auth.tenant.companyId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return mapWorkHubError(err);
  }
}
