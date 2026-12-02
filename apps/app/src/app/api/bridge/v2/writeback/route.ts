import { NextResponse } from "next/server";
import { z } from "zod";
import {
  enqueueBridgeWritebackItem,
  listBridgeWritebackItems,
} from "@indisoftpro/services/bridge";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { resolveTenant } from "@/lib/tenant-context";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../_shared";

export const dynamic = "force-dynamic";

const enqueueSchema = z.object({
  entityType: z.enum(["account", "stock_item", "voucher"]),
  coridawnId: z.string().uuid(),
  action: z.enum(["Create", "Alter", "Cancel"]).default("Create"),
  targetCompanyName: z.string().trim().min(1).max(200),
});

export async function GET() {
  if (!isBridgeV2Enabled()) return bridgeDisabledResponse();

  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const items = await listBridgeWritebackItems(
    resolution.tenant.companyId,
    resolution.tenant.userId,
  );
  return NextResponse.json(
    { items },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request) {
  if (!isBridgeV2Enabled()) return bridgeDisabledResponse();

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

  const body = await req.json().catch(() => null);
  const parsed = enqueueSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid write-back payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const item = await enqueueBridgeWritebackItem({
      companyId: resolution.tenant.companyId,
      userId: resolution.tenant.userId,
      role: resolution.tenant.role,
      ...parsed.data,
    });
    return NextResponse.json(
      { item },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to queue write-back item.";
    const status = message.includes("BRIDGE_WRITEBACK_") ? 403 : 400;
    return NextResponse.json(
      { error: message },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
