import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { GST_STATES } from "@indisoftpro/tax";
import { auth } from "@indisoftpro/auth";
import { createSql, schema, withUserTx } from "@indisoftpro/db";

const companyProfileSchema = z.object({
  legalName: z.string().min(1),
  address: z.string().optional(),
  stateName: z.string().optional(),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  fyStart: z.string().optional(),
  booksBegin: z.string().optional(),
  currency: z.string().optional(),
});

interface RouteParams {
  params: Promise<{ jobId: string }>;
}

function matchStateCode(stateName?: string): string | undefined {
  if (!stateName) return undefined;
  const normalized = stateName.toLowerCase().trim();
  for (const s of GST_STATES) {
    if (
      s.name.toLowerCase() === normalized ||
      normalized.includes(s.name.toLowerCase())
    ) {
      return s.code;
    }
  }
  return undefined;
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
 * POST /api/onboarding/bridge/[jobId]/profile
 *
 * Called by the Go bridge (Bearer token) to upload the selected company's
 * profile. Uses SECURITY DEFINER lookup → withUserTx for the write.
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
  const token = authHeader.substring(7);

  const job = await resolveJobByToken(jobId, token);
  if (!job) {
    return NextResponse.json(
      { error: "Job not found or invalid token" },
      { status: 403 },
    );
  }

  const body = await req.json();
  const parsed = companyProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid profile payload" },
      { status: 400 },
    );
  }

  const stateCode = matchStateCode(parsed.data.stateName);
  const pan =
    parsed.data.pan ||
    (parsed.data.gstin && parsed.data.gstin.length >= 12
      ? parsed.data.gstin.substring(2, 12)
      : undefined);

  const normalisedProfile = {
    legalName: parsed.data.legalName,
    address: parsed.data.address || undefined,
    stateCode,
    gstin: parsed.data.gstin || undefined,
    pan,
    fyStart: parsed.data.fyStart || "2026-04-01",
    booksBeginDate:
      parsed.data.booksBegin || parsed.data.fyStart || "2026-04-01",
    currency: parsed.data.currency || "INR",
    numberFormat: "indian",
    sourceAdapter: "tally_bridge",
  };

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
          profile: normalisedProfile,
        },
        status: "profile_received",
        updatedAt: new Date(),
      })
      .where(eq(schema.importJob.id, jobId));
  });

  return NextResponse.json({ success: true, profile: normalisedProfile });
}

/**
 * GET /api/onboarding/bridge/[jobId]/profile
 *
 * Polled by the onboarding wizard for the profile the bridge pushed. Requires a
 * signed-in session and a job owned by that user — a jobId alone is not a
 * credential.
 */
export async function GET(_req: Request, { params }: RouteParams) {
  const { jobId } = await params;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sql = createSql();
  const [row] = await sql<
    { company_profile: Record<string, unknown> | null }[]
  >`
    SELECT company_profile FROM import_job
    WHERE id = ${jobId}::uuid AND user_id = ${session.user.id}
  `;

  if (!row) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const jobProfile = (row.company_profile ?? {}) as Record<string, unknown>;
  const profile = jobProfile.profile;

  if (!profile) {
    return NextResponse.json({ profile: null });
  }

  return NextResponse.json({ profile });
}
