import { NextResponse } from "next/server";
import type { StagedWorkspaceEntityType } from "@coridawn/ai";
import {
  getStagedChange,
  markStagedChangePublished,
} from "@coridawn/services/ai";
import { commitStagedWorkspaceProposal } from "@/lib/ai/commit-staged-change";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Sign in and select a business to publish changes." },
      { status: 401 },
    );
  }
  if (
    resolution.tenant.role === "viewer" ||
    resolution.tenant.role === "ca_auditor"
  ) {
    return NextResponse.json(
      { ok: false, error: "Read-only roles cannot publish staged changes." },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  const scope = scopeFor(resolution.tenant);

  let body: {
    entityType?: StagedWorkspaceEntityType;
    fields?: Record<string, unknown>;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const isUuid = /^[0-9a-f-]{36}$/i.test(id);
  const existing = isUuid ? await getStagedChange(scope, id) : null;

  if (
    existing &&
    existing.status === "published" &&
    existing.publishedEntityId
  ) {
    return NextResponse.json({
      ok: true,
      alreadyPublished: true,
      data: {
        entityId: existing.publishedEntityId,
        entityName: existing.label,
        href: existing.publishedHref ?? existing.routeHint,
        isDraft: existing.entityType === "draft_invoice",
        verificationText: existing.summary,
      },
    });
  }

  if (existing && existing.status === "discarded") {
    return NextResponse.json(
      { ok: false, error: "This staged proposal was already discarded." },
      { status: 409 },
    );
  }

  const entityType = body.entityType ?? existing?.entityType;
  const mergedFields = {
    ...(existing?.userEditedPayload ?? existing?.stagedPayload ?? {}),
    ...(body.fields ?? {}),
  };

  if (!entityType) {
    return NextResponse.json(
      { ok: false, error: "Staged change not found." },
      { status: 404 },
    );
  }

  const committed = await commitStagedWorkspaceProposal({
    entityType,
    fields: mergedFields,
  });
  if (!committed.ok) {
    return NextResponse.json(
      { ok: false, error: committed.error },
      { status: 422 },
    );
  }

  if (existing) {
    await markStagedChangePublished(scope, existing.id, {
      entityId: committed.data.entityId,
      href: committed.data.href,
      summary: committed.data.verificationText,
      finalPayload: mergedFields,
    }).catch(() => {});
  }

  return NextResponse.json({
    ok: true,
    alreadyPublished: false,
    data: committed.data,
  });
}
