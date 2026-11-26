import { NextResponse, type NextRequest } from "next/server";
import { taskRoutingRuleUpdateSchema } from "@indisoftpro/contracts";
import { upsertTaskRoutingRule } from "@indisoftpro/services/work-hub";
import { getWorkRealtimeHub } from "@/lib/work-realtime-hub";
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

  const parsed = taskRoutingRuleUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid routing rule." },
      { status: 400 },
    );
  }

  try {
    const rule = await upsertTaskRoutingRule(
      workHubDb(),
      auth.scope,
      auth.tenant.role,
      parsed.data,
    );
    getWorkRealtimeHub().notifyCompanyWorkEvent(auth.tenant.companyId);
    return NextResponse.json({ rule });
  } catch (err) {
    return mapWorkHubError(err);
  }
}
