import { NextResponse } from "next/server";
import { listBridgeBatchItems } from "@indisoftpro/services/bridge";
import { resolveTenant } from "@/lib/tenant-context";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../../_shared";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isBridgeV2Enabled()) return bridgeDisabledResponse();

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id: batchId } = await context.params;
  if (!UUID_RE.test(batchId)) {
    return NextResponse.json(
      { error: "Invalid batch id" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const url = new URL(req.url);
  const rawStatus = (url.searchParams.get("status") ?? "all").trim();
  const status =
    rawStatus === "invalid" ||
    rawStatus === "needs_fix" ||
    rawStatus === "needs_fixes"
      ? "invalid"
      : rawStatus === "valid"
        ? "valid"
        : rawStatus === "noop"
          ? "noop"
          : rawStatus === "skipped"
            ? "skipped"
            : rawStatus === "warnings" || rawStatus === "warning"
              ? "warnings"
              : "all";
  const limitParam = Number(url.searchParams.get("limit") ?? "100");
  const offsetParam = Number(url.searchParams.get("offset") ?? "0");
  const limit = Number.isFinite(limitParam) ? limitParam : 100;
  const offset = Number.isFinite(offsetParam) ? offsetParam : 0;

  try {
    const page = await listBridgeBatchItems({
      companyId: resolution.tenant.companyId,
      userId: resolution.tenant.userId,
      batchId,
      status,
      limit,
      offset,
    });
    return NextResponse.json(page, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Unable to load batch items.";
    return NextResponse.json(
      { error: msg },
      {
        status: msg.includes("not found") ? 404 : 400,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
