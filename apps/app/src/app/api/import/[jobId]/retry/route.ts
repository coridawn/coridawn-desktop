import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { retryAllQuarantined, retryQuarantined } from "@indisoftpro/kernel";
import { loadImportAccess } from "@/lib/import-access";
import { isTrustedAppOrigin } from "@/lib/request-security";

const bodySchema = z.object({
  /** Optional single staging row; omitted means "retry everything quarantined". */
  stagingId: z.string().uuid().optional(),
});

interface RouteParams {
  params: Promise<{ jobId: string }>;
}

/**
 * POST /api/import/[jobId]/retry
 *
 * Re-queues quarantined records so the next run can try them again. The records
 * are not silently dropped: they keep their reason_code until a later attempt
 * succeeds. Re-queuing is idempotent (status only moves quarantined → staged).
 */
export async function POST(req: Request, { params }: RouteParams) {
  const { jobId } = await params;
  const requestId = crypto.randomUUID();

  if (!isTrustedAppOrigin(req)) {
    return NextResponse.json(
      {
        error: "Invalid request origin",
        code: "INVALID_ORIGIN",
        requestId,
      },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json(
      { error: "Unauthorized", code: "UNAUTHORIZED", requestId },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid retry payload", code: "VALIDATION_ERROR", requestId },
      { status: 400 },
    );
  }

  const access = await loadImportAccess(jobId, session.user.id);
  if (!access.ok) {
    return NextResponse.json(
      { error: access.error, code: access.code, requestId },
      { status: access.status },
    );
  }

  const sqlClient = createSql();
  const requeued = await withTenantTx(
    sqlClient,
    access.companyId,
    session.user.id,
    async (tx) => {
      const count = parsed.data.stagingId
        ? (await retryQuarantined(tx, jobId, parsed.data.stagingId))
          ? 1
          : 0
        : await retryAllQuarantined(tx, jobId);

      if (count > 0) {
        await tx.execute(sql`
        UPDATE import_job SET status = 'pending', updated_at = NOW() WHERE id = ${jobId}
      `);
        await tx.insert(schema.auditLog).values({
          companyId: access.companyId,
          userId: session.user.id,
          action: "TALLY_IMPORT_RETRY_QUEUED",
          entityType: "import_job",
          entityId: jobId,
          changes: {
            requeued: count,
            stagingId: parsed.data.stagingId ?? null,
          },
        });
      }

      return count;
    },
  );

  return NextResponse.json({ success: true, requeued, requestId });
}
