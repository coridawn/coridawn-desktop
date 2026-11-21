"use server";

import { revalidatePath } from "next/cache";
import { systemClock } from "@indisoftpro/contracts";
import { resolvePeriod } from "@indisoftpro/services";
import {
  deleteSavedStudioReport,
  executeGuardedSqlReport,
  listSavedStudioReports,
  runVisualReportQuery,
  saveStudioReport,
} from "@indisoftpro/services/reports/studio";
import type {
  ReportingDatasetKey,
  SavedReportRow,
  StudioQueryResult,
  VisualReportSpec,
} from "@indisoftpro/services/reports/studio-types";
import { reportScope, resolveTenant } from "@/lib/tenant-context";
import type { ServerActionResult } from "../../vouchers/actions";

function defaultStudioPeriod() {
  return resolvePeriod(systemClock, "this_fy");
}

export async function runVisualReportAction(
  spec: VisualReportSpec,
): Promise<ServerActionResult<StudioQueryResult>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await runVisualReportQuery(
      reportScope(resolved.tenant, defaultStudioPeriod()),
      spec,
    );
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to run visual report query.",
      code: "QUERY_FAILED",
    };
  }
}

export async function runGuardedSqlAction(input: {
  sqlText: string;
  limit?: number;
}): Promise<ServerActionResult<StudioQueryResult>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await executeGuardedSqlReport(
      reportScope(resolved.tenant, defaultStudioPeriod()),
      input,
    );
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "SQL query was rejected or failed.",
      code: "SQL_FAILED",
    };
  }
}

export async function saveStudioReportAction(input: {
  name: string;
  description?: string | null;
  mode: "visual" | "sql";
  datasetKey?: ReportingDatasetKey | null;
  specJson?: VisualReportSpec | Record<string, unknown>;
  sqlQuery?: string | null;
  isShared?: boolean;
}): Promise<ServerActionResult<SavedReportRow>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  if (resolved.tenant.role === "viewer") {
    return {
      ok: false,
      error: "Viewers cannot save reports in Report Studio.",
      code: "ROLE_FORBIDDEN",
    };
  }
  try {
    const row = await saveStudioReport(
      reportScope(resolved.tenant, defaultStudioPeriod()),
      input,
    );
    revalidatePath("/reports/studio");
    return { ok: true, data: row };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Could not save studio report.",
      code: "WRITE_FAILED",
    };
  }
}

export async function deleteStudioReportAction(
  reportId: string,
): Promise<ServerActionResult<{ deletedId: string }>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  if (resolved.tenant.role === "viewer") {
    return {
      ok: false,
      error: "Viewers cannot delete saved reports.",
      code: "ROLE_FORBIDDEN",
    };
  }
  try {
    await deleteSavedStudioReport(
      reportScope(resolved.tenant, defaultStudioPeriod()),
      reportId,
    );
    revalidatePath("/reports/studio");
    return { ok: true, data: { deletedId: reportId } };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Could not delete saved report.",
      code: "WRITE_FAILED",
    };
  }
}

export async function listStudioReportsAction(): Promise<
  ServerActionResult<SavedReportRow[]>
> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const rows = await listSavedStudioReports(
      reportScope(resolved.tenant, defaultStudioPeriod()),
    );
    return { ok: true, data: rows };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Could not load saved reports.",
      code: "READ_FAILED",
    };
  }
}
