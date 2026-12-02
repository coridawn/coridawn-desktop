import { NextResponse } from "next/server";
import { z } from "zod";
import { claimBridgePairSession } from "@indisoftpro/services/bridge";
import {
  bridgeDisabledResponse,
  extractBridgeClientIp,
  isBridgeV2Enabled,
} from "../../_shared";

export const dynamic = "force-dynamic";

const claimSchema = z.object({
  code: z.string().trim().min(4).max(32),
  deviceName: z.string().trim().min(1).max(120),
  os: z.string().trim().min(1).max(32),
  arch: z.string().trim().min(1).max(32).optional(),
  agentVersion: z.string().trim().min(1).max(32).optional(),
  publicKey: z.string().trim().min(32).max(128),
  tallyPort: z.coerce.number().int().min(1).max(65535).optional(),
});

export async function POST(req: Request) {
  if (!isBridgeV2Enabled()) {
    return bridgeDisabledResponse();
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = claimSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid pairing claim payload." },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      },
    );
  }

  const result = await claimBridgePairSession({
    ...parsed.data,
    clientIp: extractBridgeClientIp(req),
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      {
        status: result.status,
        headers: {
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
          ...(result.retryAfterSeconds
            ? { "Retry-After": String(result.retryAfterSeconds) }
            : {}),
        },
      },
    );
  }

  return NextResponse.json(
    {
      deviceId: result.deviceId,
      companyId: result.companyId,
      companyHandle: result.companyHandle,
      bridgeSettingsPath: result.bridgeSettingsPath,
      maskedCompanyLabel: result.maskedCompanyLabel,
      pollIntervalSeconds: result.pollIntervalSeconds,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}
