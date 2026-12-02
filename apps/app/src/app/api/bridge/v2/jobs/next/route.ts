import { NextResponse } from "next/server";
import {
  authenticateBridgeRequest,
  claimNextBridgeSyncJob,
} from "@indisoftpro/services/bridge";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../../_shared";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!isBridgeV2Enabled()) return bridgeDisabledResponse();

  const authResult = await authenticateBridgeRequest({
    method: "GET",
    pathname: "/api/bridge/v2/jobs/next",
    rawBody: "",
    headers: req.headers,
  });

  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error, code: authResult.code },
      { status: authResult.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const job = await claimNextBridgeSyncJob(authResult.device);
  if (!job) {
    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return NextResponse.json(
    { job },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
