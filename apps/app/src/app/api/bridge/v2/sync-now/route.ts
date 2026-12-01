import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize } from "@indisoftpro/services/security";
import { enqueueBridgeSyncJob } from "@indisoftpro/services/bridge";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { resolveTenant } from "@/lib/tenant-context";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../_shared";

export const dynamic = "force-dynamic";

const syncNowSchema = z
  .object({
    kind: z
      .enum(["initial", "incremental", "reconcile_deletes"])
      .default("incremental"),
    fromDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    toDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    deviceId: z.string().uuid().nullable().optional(),
  })
  .optional();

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

  const { tenant } = resolution;
  const authz = authorize(tenant.role, "voucher:draft");
  if (!authz.allowed) {
    return NextResponse.json(
      { error: authz.reason ?? "Forbidden" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await req.json().catch(() => ({}));
  const parsed = syncNowSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid sync request parameters." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const job = await enqueueBridgeSyncJob({
    companyId: tenant.companyId,
    userId: tenant.userId,
    role: tenant.role,
    kind: parsed.data?.kind ?? "incremental",
    fromDate: parsed.data?.fromDate ?? null,
    toDate: parsed.data?.toDate ?? null,
    deviceId: parsed.data?.deviceId ?? null,
  });

  return NextResponse.json(job, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
}
