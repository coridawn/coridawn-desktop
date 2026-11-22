import { NextResponse } from "next/server";
import { systemClock } from "@indisoftpro/contracts";
import { resolvePeriod } from "@indisoftpro/services";
import {
  cancelGuardedSqlQuery,
  executeGuardedSqlReport,
  executePreviewSqlReport,
} from "@indisoftpro/services/reports/studio";
import { reportScope, resolveTenant } from "@/lib/tenant-context";

function defaultStudioPeriod() {
  return resolvePeriod(systemClock, "this_fy");
}

export async function POST(request: Request) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: "Tenant context is not available.",
        code: "TENANT_BLOCKED",
      },
      { status: 401 },
    );
  }

  let body: {
    sqlText?: string;
    mode?: "run" | "preview";
    limit?: number;
    requestId?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON request body.", code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const sqlText = typeof body.sqlText === "string" ? body.sqlText : "";
  const requestId =
    typeof body.requestId === "string" && body.requestId.trim().length > 0
      ? body.requestId.trim()
      : crypto.randomUUID();
  const scope = reportScope(resolved.tenant, defaultStudioPeriod());

  const onAbort = () => {
    void cancelGuardedSqlQuery(scope, requestId).catch(() => undefined);
  };
  request.signal.addEventListener("abort", onAbort, { once: true });

  try {
    const data =
      body.mode === "preview"
        ? await executePreviewSqlReport(scope, { sqlText, requestId })
        : await executeGuardedSqlReport(scope, {
            sqlText,
            limit: body.limit,
            requestId,
          });
    return NextResponse.json({ ok: true, data, requestId });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "SQL query failed.";
    return NextResponse.json(
      { ok: false, error: message, code: "SQL_FAILED", requestId },
      { status: 400 },
    );
  } finally {
    request.signal.removeEventListener("abort", onAbort);
  }
}

export async function DELETE(request: Request) {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: "Tenant context is not available.",
        code: "TENANT_BLOCKED",
      },
      { status: 401 },
    );
  }

  const url = new URL(request.url);
  let requestId = url.searchParams.get("requestId") ?? "";
  if (!requestId) {
    try {
      const body = (await request.json()) as { requestId?: string };
      if (typeof body.requestId === "string") {
        requestId = body.requestId;
      }
    } catch {
      // Ignore empty body
    }
  }

  if (!requestId.trim()) {
    return NextResponse.json(
      { ok: false, error: "Missing requestId.", code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const scope = reportScope(resolved.tenant, defaultStudioPeriod());
  const result = await cancelGuardedSqlQuery(scope, requestId.trim());
  return NextResponse.json({ ok: true, data: result });
}
