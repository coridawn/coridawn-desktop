import { NextResponse } from "next/server";
import { createSql } from "@indisoftpro/db";
import { reportScope, resolveTenant, type Tenant } from "@/lib/tenant-context";
import {
  WorkHubConflictError,
  WorkHubNotFoundError,
  WorkHubPermissionError,
  WorkHubValidationError,
} from "@indisoftpro/services/work-hub";
import type { Period } from "@indisoftpro/contracts";

const sharedSql = createSql();
export function workHubDb() {
  return sharedSql;
}

function defaultTodayPeriod(): Period {
  const today = new Date().toISOString().slice(0, 10);
  return { key: "custom", from: today, to: today };
}

export async function requireWorkTenant(): Promise<
  | { ok: true; tenant: Tenant; scope: ReturnType<typeof reportScope> }
  | { ok: false; response: NextResponse }
> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Unauthorized or missing workspace." },
        { status: resolved.block === "signed-out" ? 401 : 403 },
      ),
    };
  }
  return {
    ok: true,
    tenant: resolved.tenant,
    scope: reportScope(resolved.tenant, defaultTodayPeriod()),
  };
}

export function mapWorkHubError(err: unknown): NextResponse {
  if (err instanceof WorkHubConflictError) {
    return NextResponse.json(
      {
        error: err.message,
        code: "VERSION_CONFLICT",
        latestTask: err.latestTask,
      },
      { status: 409 },
    );
  }
  if (err instanceof WorkHubPermissionError) {
    return NextResponse.json({ error: err.message }, { status: 403 });
  }
  if (err instanceof WorkHubNotFoundError) {
    return NextResponse.json({ error: err.message }, { status: 404 });
  }
  if (err instanceof WorkHubValidationError) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  return NextResponse.json(
    {
      error:
        err instanceof Error ? err.message : "Unexpected Work Hub error.",
    },
    { status: 500 },
  );
}
