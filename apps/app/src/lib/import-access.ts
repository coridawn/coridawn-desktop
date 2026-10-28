import { and, eq } from "drizzle-orm";
import { createDb, schema } from "@indisoftpro/db";

export const IMPORT_RUN_ROLES = new Set(["owner", "admin"]);

export type ImportAccess =
  | {
      ok: true;
      job: typeof schema.importJob.$inferSelect;
      companyId: string;
      role: string;
    }
  | { ok: false; status: number; code: string; error: string };

/**
 * Loads an import job for the signed-in user and confirms the user may run an
 * import for the job's company. Never trusts a jobId from the client on its own.
 */
export async function loadImportAccess(
  jobId: string,
  userId: string,
): Promise<ImportAccess> {
  const db = createDb();
  const [job] = await db
    .select()
    .from(schema.importJob)
    .where(
      and(eq(schema.importJob.id, jobId), eq(schema.importJob.userId, userId)),
    )
    .limit(1);

  if (!job) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      error: "Import job not found",
    };
  }

  const companyId = job.companyId;
  if (!companyId) {
    return {
      ok: false,
      status: 409,
      code: "COMPANY_NOT_LINKED",
      error:
        "Finish company setup before importing; the job is not linked to a company yet.",
    };
  }

  const [membership] = await db
    .select({
      role: schema.membership.role,
      isActive: schema.membership.isActive,
    })
    .from(schema.membership)
    .where(
      and(
        eq(schema.membership.companyId, companyId),
        eq(schema.membership.userId, userId),
      ),
    )
    .limit(1);

  if (!membership?.isActive) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      error: "No active membership for this company",
    };
  }

  if (!IMPORT_RUN_ROLES.has(membership.role)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      error: "Only an owner or admin can run a Tally import.",
    };
  }

  return { ok: true, job, companyId, role: membership.role };
}
