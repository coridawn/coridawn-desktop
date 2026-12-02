import { NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticateBridgeRequest,
  failBridgeSyncJob,
} from "@indisoftpro/services/bridge";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../../../_shared";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const failSchema = z.object({
  errorMessage: z.string().trim().min(1).max(500),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isBridgeV2Enabled()) return bridgeDisabledResponse();

  const { id: jobId } = await context.params;
  if (!UUID_RE.test(jobId)) {
    return NextResponse.json(
      { error: "Invalid job id" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await req.text();
  const authResult = await authenticateBridgeRequest({
    method: "POST",
    pathname: `/api/bridge/v2/jobs/${jobId}/fail`,
    rawBody,
    headers: req.headers,
  });

  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error, code: authResult.code },
      { status: authResult.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const bodyJson = rawBody.trim() ? JSON.parse(rawBody) : {};
  const parsed = failSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid job failure payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const res = await failBridgeSyncJob({
    companyId: authResult.device.companyId,
    userId: authResult.device.userId,
    deviceId: authResult.device.deviceId,
    jobId,
    errorMessage: parsed.data.errorMessage,
  });

  return NextResponse.json(res, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
