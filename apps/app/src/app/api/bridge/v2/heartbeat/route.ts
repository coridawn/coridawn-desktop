import { NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticateBridgeRequest,
  recordBridgeHeartbeat,
} from "@indisoftpro/services/bridge";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../_shared";

export const dynamic = "force-dynamic";

const heartbeatSchema = z.object({
  tallyReachable: z.boolean(),
  tallyCompanyName: z.string().trim().max(200).nullable().optional(),
  tallyCompanyGuid: z.string().trim().max(120).nullable().optional(),
  tallyPort: z.coerce.number().int().min(1).max(65535).optional(),
  agentVersion: z.string().trim().max(32).optional(),
  lastError: z.string().trim().max(400).nullable().optional(),
});

export async function POST(req: Request) {
  if (!isBridgeV2Enabled()) {
    return bridgeDisabledResponse();
  }

  const rawBody = await req.text();
  const authResult = await authenticateBridgeRequest({
    method: "POST",
    pathname: "/api/bridge/v2/heartbeat",
    rawBody,
    headers: req.headers,
  });

  if (!authResult.ok) {
    return NextResponse.json(
      { error: authResult.error, code: authResult.code },
      { status: authResult.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  let jsonBody: unknown;
  try {
    jsonBody = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = heartbeatSchema.safeParse(jsonBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid heartbeat payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const hb = await recordBridgeHeartbeat(authResult.device, parsed.data);
  return NextResponse.json(hb, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
