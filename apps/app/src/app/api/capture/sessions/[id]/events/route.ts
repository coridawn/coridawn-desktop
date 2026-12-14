import { NextResponse } from "next/server";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import { listCaptureSessionEvents } from "@coridawn/services/capture";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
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

  const url = new URL(req.url);
  const afterRaw = Number(url.searchParams.get("after") ?? "0");
  const afterSeq =
    Number.isFinite(afterRaw) && afterRaw >= 0 ? Math.floor(afterRaw) : 0;

  const { tenant } = resolution;
  const today = new Date().toISOString().slice(0, 10);
  const scope = reportScope(tenant, { key: "custom", from: today, to: today });
  const data = await listCaptureSessionEvents(scope, id, afterSeq);

  if (!data.session) {
    return NextResponse.json(
      { error: "Session not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
