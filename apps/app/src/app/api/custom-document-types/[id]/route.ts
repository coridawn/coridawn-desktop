import { NextResponse } from "next/server";
import { systemClock } from "@indisoftpro/contracts";
import {
  assertCustomDocumentTypesEntitled,
  EntitlementError,
  resolvePeriod,
} from "@indisoftpro/services";
import {
  CustomDocumentTypeConflictError,
  CustomDocumentTypeNotFoundError,
  CustomDocumentTypeValidationError,
  deleteCustomDocumentType,
  getCustomDocumentTypeById,
  updateCustomDocumentType,
} from "@indisoftpro/services/custom-document-types";
import { reportScope, resolveTenant } from "@/lib/tenant-context";

function mapError(err: unknown): NextResponse {
  if (err instanceof EntitlementError) {
    return NextResponse.json(
      {
        error: err.message,
        code: err.code,
        featureKey: err.featureKey,
        upgradeUrl: "/billing/plans",
      },
      { status: 403 },
    );
  }
  if (err instanceof CustomDocumentTypeNotFoundError) {
    return NextResponse.json({ error: err.message }, { status: 404 });
  }
  if (err instanceof CustomDocumentTypeConflictError) {
    return NextResponse.json({ error: err.message }, { status: 409 });
  }
  if (err instanceof CustomDocumentTypeValidationError) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  return NextResponse.json(
    {
      error:
        err instanceof Error
          ? err.message
          : "Unexpected error updating custom document type.",
    },
    { status: 500 },
  );
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return NextResponse.json(
      { error: "Unauthorized or missing workspace." },
      { status: resolved.block === "signed-out" ? 401 : 403 },
    );
  }
  const { id } = await context.params;
  const scope = reportScope(
    resolved.tenant,
    resolvePeriod(systemClock, "this_fy"),
  );
  try {
    await assertCustomDocumentTypesEntitled(resolved.tenant.companyId);
    const item = await getCustomDocumentTypeById(scope, id, {
      requireEntitled: true,
    });
    if (!item) {
      return NextResponse.json(
        { error: "Custom document type not found." },
        { status: 404 },
      );
    }
    return NextResponse.json({ item });
  } catch (err) {
    return mapError(err);
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return NextResponse.json(
      { error: "Unauthorized or missing workspace." },
      { status: resolved.block === "signed-out" ? 401 : 403 },
    );
  }
  if (
    resolved.tenant.role === "viewer" ||
    resolved.tenant.role === "ca_auditor"
  ) {
    return NextResponse.json(
      { error: "Write access is required to update custom document types." },
      { status: 403 },
    );
  }
  const { id } = await context.params;
  const scope = reportScope(
    resolved.tenant,
    resolvePeriod(systemClock, "this_fy"),
  );
  try {
    const body = await req.json();
    const item = await updateCustomDocumentType(scope, id, body);
    return NextResponse.json({ item });
  } catch (err) {
    return mapError(err);
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return NextResponse.json(
      { error: "Unauthorized or missing workspace." },
      { status: resolved.block === "signed-out" ? 401 : 403 },
    );
  }
  if (
    resolved.tenant.role === "viewer" ||
    resolved.tenant.role === "ca_auditor"
  ) {
    return NextResponse.json(
      { error: "Write access is required to delete custom document types." },
      { status: 403 },
    );
  }
  const { id } = await context.params;
  const scope = reportScope(
    resolved.tenant,
    resolvePeriod(systemClock, "this_fy"),
  );
  try {
    const result = await deleteCustomDocumentType(scope, id);
    return NextResponse.json(result);
  } catch (err) {
    return mapError(err);
  }
}
