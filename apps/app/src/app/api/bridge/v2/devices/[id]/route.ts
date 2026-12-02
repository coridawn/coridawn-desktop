import { NextResponse } from "next/server";
import { authorize } from "@indisoftpro/services/security";
import { revokeBridgeDevice } from "@indisoftpro/services/bridge";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { resolveTenant } from "@/lib/tenant-context";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../../_shared";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isBridgeV2Enabled()) {
    return bridgeDisabledResponse();
  }

  const origin = req.headers.get("origin");
  if (origin && !isTrustedAppOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { tenant } = resolution;
  const authz = authorize(tenant.role, "settings:manage");
  if (!authz.allowed) {
    return NextResponse.json(
      { error: authz.reason ?? "Forbidden" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json(
      { error: "Invalid device id" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const revoked = await revokeBridgeDevice({
    companyId: tenant.companyId,
    userId: tenant.userId,
    role: tenant.role,
    deviceId: id,
  });

  return NextResponse.json(
    { ok: revoked },
    { status: revoked ? 200 : 404, headers: { "Cache-Control": "no-store" } },
  );
}
