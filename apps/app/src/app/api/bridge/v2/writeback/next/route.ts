import { NextResponse } from "next/server";
import {
  authenticateBridgeRequest,
  claimNextBridgeWritebackItems,
} from "@indisoftpro/services/bridge";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../../_shared";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!isBridgeV2Enabled()) return bridgeDisabledResponse();

  const authResult = await authenticateBridgeRequest({
    method: "GET",
    pathname: "/api/bridge/v2/writeback/next",
    rawBody: "",
    headers: req.headers,
  });

  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error, code: authResult.code },
      { status: authResult.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const items = await claimNextBridgeWritebackItems({
    companyId: authResult.device.companyId,
    userId: authResult.device.userId,
    deviceId: authResult.device.deviceId,
  });

  if (items.length === 0) {
    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return NextResponse.json(
    { items },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
