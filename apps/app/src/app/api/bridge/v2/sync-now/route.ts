import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize } from "@indisoftpro/services/security";
import {
  authenticateBridgeRequest,
  enqueueBridgeSyncJob,
} from "@indisoftpro/services/bridge";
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

  const rawBody = await req.text();
  if (req.headers.get("x-bridge-device-id")) {
    const authResult = await authenticateBridgeRequest({
      method: "POST",
      pathname: "/api/bridge/v2/sync-now",
      rawBody,
      headers: req.headers,
    });
    if (!authResult.ok) {
      return NextResponse.json(
        { error: authResult.error, code: authResult.code },
        { status: authResult.status, headers: { "Cache-Control": "no-store" } },
      );
    }

    let bodyJson: unknown = {};
    if (rawBody.trim()) {
      try {
        bodyJson = JSON.parse(rawBody);
      } catch {
        return NextResponse.json(
          { error: "Invalid request JSON." },
          { status: 400, headers: { "Cache-Control": "no-store" } },
        );
      }
    }
    const parsed = syncNowSchema.safeParse(bodyJson);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid sync request parameters." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const job = await enqueueBridgeSyncJob({
      companyId: authResult.device.companyId,
      userId: authResult.device.userId,
      kind: parsed.data?.kind ?? "incremental",
      fromDate: parsed.data?.fromDate ?? null,
      toDate: parsed.data?.toDate ?? null,
      deviceId: authResult.device.deviceId,
    });

    return NextResponse.json(job, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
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
  const authz = authorize(tenant.role, "voucher:draft");
  if (!authz.allowed) {
    return NextResponse.json(
      { error: authz.reason ?? "Forbidden" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  let bodyObj: unknown = {};
  if (rawBody.trim()) {
    try {
      bodyObj = JSON.parse(rawBody);
    } catch {
      bodyObj = {};
    }
  }
  const parsed = syncNowSchema.safeParse(bodyObj);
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
