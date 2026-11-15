import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { runImport } from "@indisoftpro/kernel";
import { loadImportAccess } from "@/lib/import-access";
import { isTrustedAppOrigin } from "@/lib/request-security";

const bodySchema = z.object({
  /**
   * Caller-generated key. Replaying the same key for the same job within
   * IDEMPOTENCY_WINDOW_MS returns the recorded result instead of re-running.
   * The importer is itself idempotent, so a lost key can never duplicate rows.
   */
  idempotencyKey: z.string().min(8).max(200),
});

const IDEMPOTENCY_WINDOW_MS = 10 * 60 * 1000;

interface RouteParams {
  params: Promise<{ jobId: string }>;
}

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
    return NextResponse.json(
      { error: "Invalid JSON body", code: "BAD_REQUEST", requestId },
      { status: 400 },
    );
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "A valid idempotencyKey is required",
        code: "VALIDATION_ERROR",
        requestId,
      },
      { status: 400 },
    );
  }
  const { idempotencyKey } = parsed.data;

  const access = await loadImportAccess(jobId, session.user.id);
  if (!access.ok) {
    return NextResponse.json(
      { error: access.error, code: access.code, requestId },
      { status: access.status },
    );
  }
  const { job, companyId } = access;

  const meta = (job.tallyMeta ?? {}) as Record<string, unknown>;
  const previous = meta.lastRun as
    | { idempotencyKey?: string; finishedAt?: string; result?: unknown }
    | undefined;
  if (
    previous &&
    previous.idempotencyKey === idempotencyKey &&
    previous.finishedAt &&
    Date.now() - new Date(previous.finishedAt).getTime() < IDEMPOTENCY_WINDOW_MS
  ) {
    return NextResponse.json({
      success: true,
      replayed: true,
      result: previous.result ?? null,
      requestId,
    });
  }

  const sqlClient = createSql();
  try {
    const result = await withTenantTx(
      sqlClient,
      companyId,
      session.user.id,
      async (tx) => {
        const run = await runImport(tx, {
          jobId,
          userId: session.user.id,
          companyId,
          autoBalanceOpening: true,
        });

        await tx.execute(sql`
        UPDATE import_job
        SET tally_meta = COALESCE(tally_meta, '{}'::jsonb)
          || ${JSON.stringify({ lastRun: { idempotencyKey, finishedAt: new Date().toISOString(), result: run } })}::jsonb
        WHERE id = ${jobId}
      `);

        await tx.insert(schema.auditLog).values({
          companyId,
          userId: session.user.id,
          action: "TALLY_IMPORT_RUN",
          entityType: "import_job",
          entityId: jobId,
          changes: {
            idempotencyKey,
            mastersCommitted: run.entities.reduce(
              (sum, e) => sum + e.committed,
              0,
            ),
            vouchersCommitted: run.vouchers.committed,
            quarantined: run.quarantined,
            controlsOk: run.controls.every((c) => c.status === "matched"),
          },
        });

        return run;
      },
    );

    return NextResponse.json({ success: true, result, requestId });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Import failed";
    try {
      await withTenantTx(sqlClient, companyId, session.user.id, async (tx) => {
        await tx.execute(sql`
          UPDATE import_job SET status = 'failed', last_error = ${message}, updated_at = NOW()
          WHERE id = ${jobId}
        `);
      });
    } catch {
      // Keep the original failure; the job row stays in its last recorded state.
    }
    return NextResponse.json(
      { error: message, code: "IMPORT_FAILED", requestId },
      { status: 500 },
    );
  }
}
