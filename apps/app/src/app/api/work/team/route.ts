import { NextResponse } from "next/server";
import { getOwnerTeamSummary } from "@indisoftpro/services/work-hub";
import { mapWorkHubError, requireWorkTenant, workHubDb } from "../_helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireWorkTenant();
  if (!auth.ok) return auth.response;

  try {
    const members = await getOwnerTeamSummary(
      workHubDb(),
      auth.scope,
      auth.tenant.role,
    );
    return NextResponse.json({ members });
  } catch (err) {
    return mapWorkHubError(err);
  }
}
