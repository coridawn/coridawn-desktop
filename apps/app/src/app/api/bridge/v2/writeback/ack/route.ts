import { NextResponse } from "next/server";
import { z } from "zod";
import {
  acknowledgeBridgeWritebackItem,
  authenticateBridgeRequest,
} from "@indisoftpro/services/bridge";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../../_shared";

export const dynamic = "force-dynamic";

const ackSchema = z.object({
  itemId: z.string().uuid(),
  success: z.boolean(),
  tallyGuid: z.string().trim().max(200).optional(),
  tallyAlterId: z.number().int().min(0).optional(),
  errorMessage: z.string().trim().max(500).optional(),
});

export async function POST(req: Request) {
  if (!isBridgeV2Enabled()) return bridgeDisabledResponse();

  const rawBody = await req.text();
  const authResult = await authenticateBridgeRequest({
    method: "POST",
    pathname: "/api/bridge/v2/writeback/ack",
    rawBody,
    headers: req.headers,
  });

  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error, code: authResult.code },
      { status: authResult.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown = null;
  try {
    body = JSON.parse(rawBody);
  } catch {
    body = null;
  }

  const parsed = ackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid write-back acknowledgment payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const updated = await acknowledgeBridgeWritebackItem({
    companyId: authResult.device.companyId,
    userId: authResult.device.userId,
    deviceId: authResult.device.deviceId,
    ...parsed.data,
  });

  return NextResponse.json(
    { item: updated },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
