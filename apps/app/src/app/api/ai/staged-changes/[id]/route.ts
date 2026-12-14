import { NextResponse } from "next/server";
import {
  discardStagedChange,
  getStagedChange,
  updateStagedChange,
  validateStagedProposal,
} from "@coridawn/services/ai";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json(
      { ok: false, error: "Invalid ID" },
      { status: 400 },
    );
  }
  const item = await getStagedChange(scopeFor(resolution.tenant), id);
  if (!item) {
    return NextResponse.json(
      { ok: false, error: "Staged change not found" },
      { status: 404 },
    );
  }
  return NextResponse.json({ ok: true, item });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json(
      { ok: false, error: "Invalid ID" },
      { status: 400 },
    );
  }
  const scope = scopeFor(resolution.tenant);
  const existing = await getStagedChange(scope, id);
  if (!existing) {
    return NextResponse.json(
      { ok: false, error: "Staged change not found" },
      { status: 404 },
    );
  }

  let body: {
    status?: "pending_review" | "in_review";
    fields?: Record<string, unknown>;
    summary?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body" },
      { status: 400 },
    );
  }

  let validationWarnings: string[] | undefined;
  if (body.fields) {
    const merged = {
      ...(existing.userEditedPayload ?? existing.stagedPayload),
      ...body.fields,
    };
    const validation = validateStagedProposal(existing.entityType, merged, {
      companyId: resolution.tenant.companyId,
      companyStateCode: resolution.tenant.stateCode,
    });
    if (!validation.valid) {
      return NextResponse.json(
        { ok: false, error: validation.hardErrors.join(" ") },
        { status: 422 },
      );
    }
    validationWarnings = validation.warnings;
  }

  const updated = await updateStagedChange(scope, id, {
    status: body.status,
    fields: body.fields,
    summary: body.summary,
    validationWarnings,
  });
  return NextResponse.json({ ok: true, item: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json(
      { ok: false, error: "Invalid ID" },
      { status: 400 },
    );
  }
  const item = await discardStagedChange(scopeFor(resolution.tenant), id);
  return NextResponse.json({ ok: true, item });
}
