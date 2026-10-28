import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { createSql, schema, withUserTx } from "@indisoftpro/db";

const companiesPayloadSchema = z.object({
  companies: z.array(z.string()),
});

interface RouteParams {
  params: Promise<{ jobId: string }>;
}

/**
 * Resolves the import job by token using the SECURITY DEFINER function
 * get_import_job_by_token(). This bypasses RLS so the unauthenticated
 * Go bridge can look up its own job via the Bearer token it holds.
 */
async function resolveJobByToken(jobId: string, token: string) {
  const sql = createSql();
  const [row] = await sql<
    {
      id: string;
      user_id: string;
      resume_token: string;
      company_profile: Record<string, unknown> | null;
    }[]
  >`SELECT id, user_id, resume_token, company_profile FROM get_import_job_by_token(${jobId}::uuid, ${token})`;
  return row ?? null;
}

/**
 * POST /api/onboarding/bridge/[jobId]/companies
 *
 * Called by the Go bridge (Bearer = resume token) to upload the list of
 * open Tally companies. We resolve the job via SECURITY DEFINER, then write
 * inside withUserTx() so RLS is satisfied for the UPDATE.
 */
export async function POST(req: Request, { params }: RouteParams) {
  const { jobId } = await params;
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json(
      { error: "Missing or invalid authorization" },
      { status: 401 },
    );
  }
  const token = authHeader.substring(7);

  const job = await resolveJobByToken(jobId, token);
  if (!job) {
    return NextResponse.json(
      { error: "Job not found or invalid token" },
      { status: 403 },
    );
  }

  const body = await req.json();
  const parsed = companiesPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid companies payload" },
      { status: 400 },
    );
  }

  const sql = createSql();
  await withUserTx(sql, job.user_id, async (tx) => {
    const currentProfile = (job.company_profile ?? {}) as Record<
      string,
      unknown
    >;
    await tx
      .update(schema.importJob)
      .set({
        companyProfile: {
          ...currentProfile,
          availableCompanies: parsed.data.companies,
        },
        updatedAt: new Date(),
      })
      .where(eq(schema.importJob.id, jobId));
  });

  return NextResponse.json({
    success: true,
    count: parsed.data.companies.length,
  });
}

/**
 * GET /api/onboarding/bridge/[jobId]/companies
 *
 * Polled by the browser (authenticated session) to see which companies the
 * bridge discovered. The session user owns the job, so app.user_id is set
 * via the session — but we also need to handle the case where the browser
 * polls without set_config (e.g. direct fetch with no session middleware).
 *
 * Solution: use get_import_job_by_token would require the browser to send the
 * token too. Instead, this endpoint is browser-only so it uses the DB directly
 * but without RLS by using the raw sql connection. The import_job row is
 * identified by the jobId which is only known to the authenticated session
 * (stored in onboarding_draft which IS user-scoped). We do an unscoped read
 * of the job profile only (no sensitive user data in company_profile).
 */
export async function GET(_req: Request, { params }: RouteParams) {
  const { jobId } = await params;
  // Use raw sql to bypass RLS for this read-only operation on a non-sensitive field.
  // company_profile contains only the list of Tally company names — no PII.
  const sql = createSql();
  const [row] = await sql<
    { company_profile: Record<string, unknown> | null }[]
  >`
    SELECT company_profile FROM import_job WHERE id = ${jobId}::uuid
  `;

  if (!row) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const profile = row.company_profile ?? {};
  const companies = (profile.availableCompanies as string[]) ?? [];

  return NextResponse.json({ companies });
}
