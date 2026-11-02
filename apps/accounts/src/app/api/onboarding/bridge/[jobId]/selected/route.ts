import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createSql, schema, withUserTx } from "@indisoftpro/db";
import { ACCOUNTS_URL, isAllowedOrigin } from "@indisoftpro/config/urls";

const selectSchema = z.object({
  companyName: z.string().min(1),
});

interface RouteParams {
  params: Promise<{ jobId: string }>;
}

async function resolveJobByToken(jobId: string, token: string) {
  const sql = createSql();
  const [row] = await sql<
    {
      id: string;
      user_id: string;
      company_profile: Record<string, unknown> | null;
    }[]
  >`SELECT id, user_id, company_profile FROM get_import_job_by_token(${jobId}::uuid, ${token})`;
  return row ?? null;
}

/**
 * GET /api/onboarding/bridge/[jobId]/selected
 *
 * Polled by the Go bridge (Bearer token) to discover which company the user
 * chose in the browser. Uses SECURITY DEFINER lookup so RLS is not an obstacle.
 */
export async function GET(req: Request, { params }: RouteParams) {
  const { jobId } = await params;
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json(
      { error: "Missing authorization" },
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

  const profile = job.company_profile ?? {};
  const selected = (profile as Record<string, unknown>).selectedCompany as
    string | undefined;

  if (!selected) {
    return new Response(null, { status: 204 });
  }

  return NextResponse.json({ companyName: selected });
}

/**
 * POST /api/onboarding/bridge/[jobId]/selected
 *
 * Called by the browser when the user picks a company. No auth header needed
 * here (browser has session cookie). We use raw SQL to read the job (bypass
 * RLS) then write inside withUserTx so the UPDATE passes RLS.
 */
export async function POST(req: Request, { params }: RouteParams) {
  if (!isAllowedOrigin(req.headers.get("origin"), ACCOUNTS_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN" },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { jobId } = await params;
  const body = await req.json();
  const parsed = selectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Company name required" },
      { status: 400 },
    );
  }

  // Unscoped read: we need user_id from the job to set up withUserTx.
  const sql = createSql();
  const [row] = await sql<
    {
      id: string;
      user_id: string;
      company_profile: Record<string, unknown> | null;
    }[]
  >`
    SELECT id, user_id, company_profile
    FROM import_job
    WHERE id = ${jobId}::uuid AND user_id = ${session.user.id}
  `;
  if (!row) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  await withUserTx(sql, session.user.id, async (tx) => {
    const currentProfile = (row.company_profile ?? {}) as Record<
      string,
      unknown
    >;
    await tx
      .update(schema.importJob)
      .set({
        companyProfile: {
          ...currentProfile,
          selectedCompany: parsed.data.companyName,
        },
        updatedAt: new Date(),
      })
      .where(eq(schema.importJob.id, jobId));
  });

  return NextResponse.json({
    success: true,
    companyName: parsed.data.companyName,
  });
}
