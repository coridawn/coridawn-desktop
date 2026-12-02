import { NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticateBridgeRequest,
  reconcileDeletedTallyEntities,
} from "@indisoftpro/services/bridge";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../_shared";

export const dynamic = "force-dynamic";

const reconcileSchema = z.object({
  entityType: z.string().trim().min(1).max(64),
  activeTallyGuids: z.array(z.string().trim().min(1).max(200)).max(50000),
});

export async function POST(req: Request) {
  if (!isBridgeV2Enabled()) return bridgeDisabledResponse();

  const rawBody = await req.text();
  const authResult = await authenticateBridgeRequest({
    method: "POST",
    pathname: "/api/bridge/v2/reconcile-deletes",
    rawBody,
    headers: req.headers,
  });

  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error, code: authResult.code },
      { status: authResult.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  let bodyJson: unknown;
  try {
    bodyJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = reconcileSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid delete sweep payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result = await reconcileDeletedTallyEntities({
    companyId: authResult.device.companyId,
    userId: authResult.device.userId,
    entityType: parsed.data.entityType,
    activeTallyGuids: parsed.data.activeTallyGuids,
  });

  return NextResponse.json(result, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
