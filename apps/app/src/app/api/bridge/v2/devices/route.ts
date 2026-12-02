import { NextResponse } from "next/server";
import { listBridgeDevices } from "@indisoftpro/services/bridge";
import { resolveTenant } from "@/lib/tenant-context";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../_shared";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isBridgeV2Enabled()) {
    return bridgeDisabledResponse();
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { tenant } = resolution;
  const devices = await listBridgeDevices(tenant.companyId, tenant.userId);
  return NextResponse.json(
    { devices },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
