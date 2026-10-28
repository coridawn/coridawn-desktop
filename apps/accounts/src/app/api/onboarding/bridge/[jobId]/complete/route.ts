import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { createSql, withUserTx } from "@indisoftpro/db";

const completeSchema = z.object({
  companyName: z.string().max(200).optional(),
  fyFrom: z.string().max(20).optional(),
  fyTo: z.string().max(20).optional(),
  collections: z
    .array(
      z.object({
        entity: z.string().max(80),
        bytes: z.number().int().min(0).optional(),
        error: z.string().max(500).optional(),
      }),
    )
    .max(200)
    .optional(),
});

interface RouteParams {
  params: Promise<{ jobId: string }>;
}

async function resolveJobByToken(jobId: string, token: string) {
  const sql = createSql();
  const [row] = await sql<{ id: string; user_id: string }[]>`
    SELECT id, user_id FROM get_import_job_by_token(${jobId}::uuid, ${token})
  `;
  return row ?? null;
}

/**
 * POST /api/onboarding/bridge/[jobId]/complete
 *
 * The bridge calls this after its last collection upload. It only marks the job
 * as fully received — the commit itself runs inside the app with the user's
 * session, so a bridge token can never post vouchers on its own.
 */
export async function POST(req: Request, { params }: RouteParams) {
  const { jobId } = await params;

  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json(
      { error: "Missing authorization" },
      { status: 401 },
    );
  }

  const job = await resolveJobByToken(jobId, authHeader.slice(7));
  if (!job) {
    return NextResponse.json(
      { error: "Job not found or invalid token" },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const parsed = completeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid completion payload" },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const failed = (data.collections ?? []).filter((c) => c.error);

  const sqlClient = createSql();
  const staged = await withUserTx(sqlClient, job.user_id, async (tx) => {
    const rows = (await tx.execute(sql`
      SELECT entity, COUNT(*)::int AS records
      FROM import_staging WHERE job_id = ${jobId} GROUP BY entity
    `)) as unknown as Array<{ entity: string; records: number }>;

    const meta = {
      companyName: data.companyName ?? null,
      fyFrom: data.fyFrom ?? null,
      fyTo: data.fyTo ?? null,
      bridgedAt: new Date().toISOString(),
      collections: data.collections ?? [],
      failures: failed,
    };

    await tx.execute(sql`
      UPDATE import_job
      SET stage = 'ready_to_import',
          status = 'data_received',
          source_company = COALESCE(${data.companyName ?? null}, source_company),
          tally_meta = COALESCE(tally_meta, '{}'::jsonb) || ${JSON.stringify(meta)}::jsonb,
          last_error = ${failed.length > 0 ? `${failed.length} collection(s) could not be read by Tally` : null},
          updated_at = NOW()
      WHERE id = ${jobId}
    `);

    return rows;
  });

  return NextResponse.json({
    success: true,
    stage: "ready_to_import",
    entityCounts: Object.fromEntries(
      staged.map((r) => [r.entity, Number(r.records)]),
    ),
    failures: failed,
  });
}
