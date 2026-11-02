import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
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
 * Polled by the authenticated browser session for companies on its own job.
 */
export async function GET(_req: Request, { params }: RouteParams) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { jobId } = await params;
  const sql = createSql();
  const [row] = await sql<
    { company_profile: Record<string, unknown> | null }[]
  >`
    SELECT company_profile
    FROM import_job
    WHERE id = ${jobId}::uuid AND user_id = ${session.user.id}
  `;

  if (!row) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const profile = row.company_profile ?? {};
  const companies = (profile.availableCompanies as string[]) ?? [];

  return NextResponse.json({ companies });
}
