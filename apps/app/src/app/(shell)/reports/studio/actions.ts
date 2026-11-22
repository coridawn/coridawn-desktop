"use server";

import { revalidatePath } from "next/cache";
import { systemClock } from "@indisoftpro/contracts";
import { resolvePeriod } from "@indisoftpro/services";
import {
  cancelGuardedSqlQuery,
  deleteSavedStudioReport,
  executeGuardedSqlReport,
  executePreviewSqlReport,
  getReportingSchema,
  getStudioRunnerLimits,
  listSavedStudioReports,
  runVisualReportQuery,
  saveStudioReport,
  validateReportSql,
} from "@indisoftpro/services/reports/studio";
import type {
  StudioRunnerLimits,
  ValidateReportSqlResult,
} from "@indisoftpro/services/reports/studio";
import { refineReportSql } from "@indisoftpro/services/reports/sql-refiner";
import type {
  RefineReportSqlInput,
  RefineReportSqlResult,
} from "@indisoftpro/services/reports/sql-refiner";
import type { ReportingSchemaPayload } from "@indisoftpro/services/reports/sql-engine";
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
  requestId?: string;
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

export async function validateReportSqlAction(input: {
  sql: string;
}): Promise<ServerActionResult<ValidateReportSqlResult>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await validateReportSql(
      reportScope(resolved.tenant, defaultStudioPeriod()),
      input,
    );
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "SQL validation failed.",
      code: "VALIDATE_FAILED",
    };
  }
}

export async function getReportingSchemaAction(): Promise<
  ServerActionResult<ReportingSchemaPayload>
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
    const data = await getReportingSchema(
      reportScope(resolved.tenant, defaultStudioPeriod()),
    );
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Could not load reporting schema.",
      code: "SCHEMA_FAILED",
    };
  }
}

export async function refineReportSqlAction(
  input: RefineReportSqlInput,
): Promise<ServerActionResult<RefineReportSqlResult>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await refineReportSql(
      reportScope(resolved.tenant, defaultStudioPeriod()),
      input,
    );
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Indi SQL refinement failed.",
      code: "REFINE_FAILED",
    };
  }
}

export async function runPreviewSqlAction(input: {
  sqlText: string;
  requestId?: string;
}): Promise<ServerActionResult<StudioQueryResult & { fromCache?: boolean }>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await executePreviewSqlReport(
      reportScope(resolved.tenant, defaultStudioPeriod()),
      input,
    );
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "SQL preview failed.",
      code: "PREVIEW_FAILED",
    };
  }
}

export async function cancelStudioQueryAction(
  requestId: string,
): Promise<ServerActionResult<{ cancelled: boolean }>> {
  const resolved = await resolveTenant();
  if (!resolved.ok) {
    return {
      ok: false,
      error: "Tenant context is not available.",
      code: "TENANT_BLOCKED",
    };
  }
  try {
    const data = await cancelGuardedSqlQuery(
      reportScope(resolved.tenant, defaultStudioPeriod()),
      requestId,
    );
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not cancel query.",
      code: "CANCEL_FAILED",
    };
  }
}

export async function getStudioBootstrapData(): Promise<
  ServerActionResult<{
    limits: StudioRunnerLimits;
    schema: ReportingSchemaPayload;
  }>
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
    const scope = reportScope(resolved.tenant, defaultStudioPeriod());
    const [limits, schema] = await Promise.all([
      getStudioRunnerLimits(resolved.tenant.companyId),
      getReportingSchema(scope),
    ]);
    return { ok: true, data: { limits, schema } };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Could not load Report Studio metadata.",
      code: "BOOTSTRAP_FAILED",
    };
  }
}
