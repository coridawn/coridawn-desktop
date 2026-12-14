import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getScoutModelConfig } from "@coridawn/ai/server";
import { getVoiceCallEntitlement } from "@coridawn/services";
import { VOICE_CALL_READ_ONLY_TOOL_NAMES } from "@coridawn/services/ai";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET() {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const entitlement = await getVoiceCallEntitlement(
    resolution.tenant.companyId,
  );
  return NextResponse.json(
    { ok: true, entitlement },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST() {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const entitlement = await getVoiceCallEntitlement(
    resolution.tenant.companyId,
  );
  if (!entitlement.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: "SUBSCRIPTION_REQUIRED",
        error:
          entitlement.message ??
          "Active subscription required for Scout Voice Call.",
        entitlement,
      },
      { status: 403 },
    );
  }

  const cfg = getScoutModelConfig();
  return NextResponse.json(
    {
      ok: true,
      mode: "turn_streaming" as const,
      sessionId: randomUUID(),
      modelId: cfg.fastModel,
      readOnlyTools: [...VOICE_CALL_READ_ONLY_TOOL_NAMES],
      entitlement,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
