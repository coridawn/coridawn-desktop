import { NextResponse, type NextRequest } from "next/server";
import { workTaskCommentCreateSchema } from "@indisoftpro/contracts";
import { addWorkTaskComment } from "@indisoftpro/services/work-hub";
import { getWorkRealtimeHub } from "@/lib/work-realtime-hub";
import {
  mapWorkHubError,
  requireWorkTenant,
  workHubDb,
} from "../../../_helpers";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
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

  const parsed = workTaskCommentCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid comment." },
      { status: 400 },
    );
  }

  try {
    const comment = await addWorkTaskComment(
      workHubDb(),
      auth.scope,
      auth.tenant.role,
      taskId,
      parsed.data.body,
    );
    getWorkRealtimeHub().notifyCompanyWorkEvent(auth.tenant.companyId);
    return NextResponse.json({ comment }, { status: 201 });
  } catch (err) {
    return mapWorkHubError(err);
  }
}
