import { NextResponse } from "next/server";
import { systemClock } from "@coridawn/contracts";
import {
  assertCustomDocumentTypesEntitled,
  EntitlementError,
  resolvePeriod,
} from "@coridawn/services";
import {
  createCustomDocumentType,
  CustomDocumentTypeConflictError,
  CustomDocumentTypeValidationError,
  listCustomDocumentTypes,
} from "@coridawn/services/custom-document-types";
import { reportScope, resolveTenant } from "@/lib/tenant-context";

function mapCustomDocError(err: unknown): NextResponse {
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
          : "Unexpected error processing custom document type.",
    },
    { status: 500 },
  );
}

export async function GET(): Promise<NextResponse> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return NextResponse.json(
      { error: "Unauthorized or missing workspace." },
      { status: resolved.block === "signed-out" ? 401 : 403 },
    );
  }
  const tenant = resolved.tenant;
  const scope = reportScope(tenant, resolvePeriod(systemClock, "this_fy"));

  try {
    await assertCustomDocumentTypesEntitled(tenant.companyId);
    const items = await listCustomDocumentTypes(scope, {
      requireEntitled: true,
    });
    return NextResponse.json({ items });
  } catch (err) {
    return mapCustomDocError(err);
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return NextResponse.json(
      { error: "Unauthorized or missing workspace." },
      { status: resolved.block === "signed-out" ? 401 : 403 },
    );
  }
  const tenant = resolved.tenant;
  if (tenant.role === "viewer" || tenant.role === "ca_auditor") {
    return NextResponse.json(
      { error: "Write access is required to create custom document types." },
      { status: 403 },
    );
  }
  const scope = reportScope(tenant, resolvePeriod(systemClock, "this_fy"));

  try {
    const body = await req.json();
    const item = await createCustomDocumentType(scope, body);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    return mapCustomDocError(err);
  }
}
