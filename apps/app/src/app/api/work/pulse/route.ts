import { NextResponse } from "next/server";
import {
  TeamPulseDisabledError,
  getTeamPulseBoard,
  isTeamPulseEnabled,
} from "@indisoftpro/services/work-score";
import { requireWorkTenant, workHubDb } from "../_helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isTeamPulseEnabled()) {
    return NextResponse.json(
      { error: "Team Pulse is not enabled." },
      { status: 404 },
    );
  }

  const auth = await requireWorkTenant();
  if (!auth.ok) return auth.response;

  try {
    const pulse = await getTeamPulseBoard(workHubDb(), auth.scope);
    return NextResponse.json(pulse);
  } catch (err) {
    if (err instanceof TeamPulseDisabledError) {
      return NextResponse.json(
        { error: "Team Pulse is not enabled." },
        { status: 404 },
      );
    }
    return NextResponse.json(
      { error: "Could not load Team Pulse." },
      { status: 500 },
    );
  }
}
