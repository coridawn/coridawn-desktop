import { NextResponse } from "next/server";
import { getBridgeStatusSnapshot } from "@indisoftpro/services/bridge";
import { resolveTenant } from "@/lib/tenant-context";
import {
  bridgeDisabledResponse,
  isBridgeDownloadAvailable,
  isBridgeV2Enabled,
} from "../_shared";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isBridgeV2Enabled()) return bridgeDisabledResponse();

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const snapshot = await getBridgeStatusSnapshot(
    resolution.tenant.companyId,
    resolution.tenant.userId,
  );
  return NextResponse.json(
    {
      ...snapshot,
      downloadAvailable: isBridgeDownloadAvailable(),
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
