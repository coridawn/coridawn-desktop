import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize } from "@indisoftpro/services/security";
import { approveBridgeBatch } from "@indisoftpro/services/bridge";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { resolveTenant } from "@/lib/tenant-context";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../../../_shared";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const approveBodySchema = z
  .object({
    skipInvalid: z.boolean().optional(),
  })
  .optional();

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

  const { id: batchId } = await context.params;
  if (!UUID_RE.test(batchId)) {
    return NextResponse.json(
      { error: "Invalid batch id" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await req.json().catch(() => ({}));
  const parsed = approveBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid approve parameters." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const res = await approveBridgeBatch({
    companyId: tenant.companyId,
    userId: tenant.userId,
    role: tenant.role,
    batchId,
    skipInvalid: parsed.data?.skipInvalid,
  });

  return NextResponse.json(res, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
