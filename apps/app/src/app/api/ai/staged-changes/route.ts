import { NextResponse } from "next/server";
import type { StagedWorkspaceEntityType } from "@coridawn/ai";
import {
  createStagedChange,
  listStagedChanges,
  validateStagedProposal,
  type PersistedStagedStatus,
} from "@coridawn/services/ai";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const url = new URL(request.url);
  const status = url.searchParams.get("status") as PersistedStagedStatus | null;
  const chatId = url.searchParams.get("chatId") ?? undefined;
  const items = await listStagedChanges(scopeFor(resolution.tenant), {
    ...(status ? { status } : {}),
    ...(chatId ? { chatId } : {}),
  });
  return NextResponse.json({ ok: true, items });
}

export async function POST(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  if (
    resolution.tenant.role === "viewer" ||
    resolution.tenant.role === "ca_auditor"
  ) {
    return NextResponse.json(
      { ok: false, error: "Read-only roles cannot stage workspace changes." },
      { status: 403 },
    );
  }

  let body: {
    chatId?: string | null;
    aiRequestId?: string | null;
    idempotencyKey?: string;
    entityType?: StagedWorkspaceEntityType;
    label?: string;
    summary?: string;
    routeHint?: string;
    fields?: Record<string, unknown>;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  if (!body.entityType || !body.label || !body.fields) {
    return NextResponse.json(
      { ok: false, error: "entityType, label, and fields are required." },
      { status: 400 },
    );
  }

  const validation = validateStagedProposal(body.entityType, body.fields, {
    companyId: resolution.tenant.companyId,
    companyStateCode: resolution.tenant.stateCode,
  });
  if (!validation.valid) {
    return NextResponse.json(
      { ok: false, error: validation.hardErrors.join(" ") },
      { status: 422 },
    );
  }

  const record = await createStagedChange(scopeFor(resolution.tenant), {
    chatId: body.chatId ?? null,
    aiRequestId: body.aiRequestId ?? null,
    idempotencyKey:
      body.idempotencyKey ?? `stg_${crypto.randomUUID().replace(/-/g, "")}`,
    entityType: body.entityType,
    label: body.label,
    summary: body.summary ?? body.label,
    routeHint: body.routeHint ?? "/",
    stagedPayload: body.fields,
    validationWarnings: validation.warnings,
  });

  return NextResponse.json({
    ok: true,
    item: record,
    validationWarnings: validation.warnings,
  });
}
