import { NextResponse } from "next/server";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { revokeCaptureSession } from "@indisoftpro/services/capture";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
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

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "Invalid session id" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { tenant } = resolution;
  const today = new Date().toISOString().slice(0, 10);
  const scope = reportScope(tenant, { key: "custom", from: today, to: today });
  const ok = await revokeCaptureSession(scope, id);

  return NextResponse.json(
    { ok },
    { status: ok ? 200 : 404, headers: { "Cache-Control": "no-store" } },
  );
}
