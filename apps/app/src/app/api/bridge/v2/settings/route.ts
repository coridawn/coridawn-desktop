import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize } from "@indisoftpro/services/security";
import {
  getOrCreateBridgeSettings,
  updateBridgeSettings,
} from "@indisoftpro/services/bridge";
import { isBridgeWritebackEnabled } from "@indisoftpro/services/tally-xml-export";
import { isTrustedAppOrigin } from "@/lib/request-security";
import { resolveTenant } from "@/lib/tenant-context";
import { bridgeDisabledResponse, isBridgeV2Enabled } from "../_shared";

export const dynamic = "force-dynamic";

const settingsPatchSchema = z.object({
  approvalMode: z.enum(["manual", "auto_valid", "auto_per_entity"]).optional(),
  autoApproveValueCap: z
    .string()
    .regex(/^\d+(?:\.\d{1,2})?$/)
    .optional(),
  entityRules: z.record(z.string(), z.unknown()).optional(),
  initialImportMaxMb: z.number().int().min(1).max(500).optional(),
  pollIntervalSeconds: z.number().int().min(60).max(3600).optional(),
  quietHoursStart: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  quietHoursEnd: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .optional(),
  writebackEnabled: z.boolean().optional(),
  writebackRiskAcknowledged: z.boolean().optional(),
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

  const settings = await getOrCreateBridgeSettings(
    resolution.tenant.companyId,
    resolution.tenant.userId,
  );
  return NextResponse.json(
    { settings },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function PUT(req: Request) {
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
  const authz = authorize(tenant.role, "settings:manage");
  if (!authz.allowed) {
    return NextResponse.json(
      { error: authz.reason ?? "Forbidden" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = settingsPatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid bridge settings parameters." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (parsed.data.writebackEnabled === true) {
    if (!isBridgeWritebackEnabled()) {
      return NextResponse.json(
        {
          error:
            "Two-way write-back is disabled on this environment (`BRIDGE_WRITEBACK_ENABLED=false`).",
          code: "BRIDGE_WRITEBACK_DISABLED",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (!parsed.data.writebackRiskAcknowledged) {
      return NextResponse.json(
        {
          error:
            "Explicit risk acknowledgment is required before enabling Two-way write-back.",
          code: "RISK_ACKNOWLEDGMENT_REQUIRED",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  const { writebackRiskAcknowledged: _ack, ...patch } = parsed.data;
  const updated = await updateBridgeSettings({
    companyId: tenant.companyId,
    userId: tenant.userId,
    role: tenant.role,
    patch,
  });

  return NextResponse.json(
    { settings: updated },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
