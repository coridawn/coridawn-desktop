import { NextResponse } from "next/server";
import { checkTenantQuota } from "@coridawn/ai/server";
import { getVoiceCallEntitlement } from "@coridawn/services";
import type { AiUserRole } from "@coridawn/services/ai";
import {
  executeScoutLiveTool,
  isAllowlistedScoutLiveTool,
} from "@/lib/ai/scout-live-tools";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const { tenant } = resolution;
  const entitlement = await getVoiceCallEntitlement(tenant.companyId);
  if (!entitlement.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: "SUBSCRIPTION_REQUIRED",
        error:
          entitlement.message ??
          "Active subscription required for Scout Voice Call.",
      },
      { status: 403 },
    );
  }

  const quota = checkTenantQuota(tenant.companyId);
  if (!quota.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "Too many voice tool requests right now. Please pause a moment.",
      },
      { status: 429 },
    );
  }

  const body = (await req.json().catch(() => null)) as {
    toolName?: unknown;
    args?: unknown;
    chatId?: unknown;
  } | null;

  const toolName =
    typeof body?.toolName === "string" ? body.toolName.trim() : "";
  if (!toolName || !isAllowlistedScoutLiveTool(toolName)) {
    return NextResponse.json(
      { ok: false, error: "Unknown or disallowed voice tool." },
      { status: 400 },
    );
  }

  const args =
    body?.args && typeof body.args === "object" && !Array.isArray(body.args)
      ? (body.args as Record<string, unknown>)
      : {};
  const chatId =
    typeof body?.chatId === "string" && body.chatId.trim()
      ? body.chatId.trim()
      : undefined;

  try {
    // Scope always derives from authenticated server tenant (never client-supplied companyId).
    const scope = scopeFor(tenant);
    const out = await executeScoutLiveTool({
      scope,
      role: (tenant.role as AiUserRole) || "viewer",
      chatId,
      companyStateCode: tenant.stateCode,
      toolName,
      args,
    });
    return NextResponse.json(out, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        toolName,
        error:
          err instanceof Error
            ? err.message
            : "Could not execute voice tool.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
