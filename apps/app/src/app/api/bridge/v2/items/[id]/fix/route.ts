import { NextResponse } from "next/server";
import { authorize } from "@indisoftpro/services/security";
import { applyQuickFixToBatchItem } from "@indisoftpro/services/bridge";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { resolveTenant } from "@/lib/tenant-context";
import {
  bridgeDisabledResponse,
  bridgeQuickFixPatchSchema,
  isBridgeV2Enabled,
} from "../../../_shared";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const fixSchema = bridgeQuickFixPatchSchema;

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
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

  const { tenant } = resolution;
  const authz = authorize(tenant.role, "voucher:post");
  if (!authz.allowed) {
    return NextResponse.json(
      { error: authz.reason ?? "Forbidden" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id: itemId } = await context.params;
  if (!UUID_RE.test(itemId)) {
    return NextResponse.json(
      { error: "Invalid item id" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = fixSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid quick-fix payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result = await applyQuickFixToBatchItem({
    companyId: tenant.companyId,
    userId: tenant.userId,
    role: tenant.role,
    itemId,
    patch: parsed.data,
  });

  return NextResponse.json(result, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
