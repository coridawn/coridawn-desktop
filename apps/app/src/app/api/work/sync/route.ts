import { NextResponse } from "next/server";
import { syncAutoTasksForCompany } from "@indisoftpro/services/work-hub";
import { getWorkRealtimeHub } from "@/lib/work-realtime-hub";
import { mapWorkHubError, requireWorkTenant, workHubDb } from "../_helpers";

export const dynamic = "force-dynamic";

export async function POST() {
  const auth = await requireWorkTenant();
  if (!auth.ok) return auth.response;

  try {
    const result = await syncAutoTasksForCompany(
      workHubDb(),
      auth.scope,
      auth.tenant.role,
    );
    if (result.createdCount > 0 || result.resolvedCount > 0) {
      getWorkRealtimeHub().notifyCompanyWorkEvent(auth.tenant.companyId);
    }
    return NextResponse.json(result);
  } catch (err) {
    return mapWorkHubError(err);
  }
}
