import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { createDb, schema } from "@indisoftpro/db";

const companiesPayloadSchema = z.object({
  companies: z.array(z.string()),
});

interface RouteParams {
  params: Promise<{ jobId: string }>;
}

export async function POST(req: Request, { params }: RouteParams) {
  const { jobId } = await params;
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Missing or invalid authorization" }, { status: 401 });
  }

  const token = authHeader.substring(7);
  const db = createDb();

  const [job] = await db
    .select()
    .from(schema.importJob)
    .where(eq(schema.importJob.id, jobId))
    .limit(1);

  if (!job || job.resumeToken !== token) {
    return NextResponse.json({ error: "Job not found or invalid token" }, { status: 403 });
  }

  const body = await req.json();
  const parsed = companiesPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid companies payload" }, { status: 400 });
  }

  // Store company list in companyProfile metadata
  const currentProfile = (job.companyProfile as Record<string, unknown>) || {};
  await db
    .update(schema.importJob)
    .set({
      companyProfile: {
        ...currentProfile,
        availableCompanies: parsed.data.companies,
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.importJob.id, jobId));

  return NextResponse.json({ success: true, count: parsed.data.companies.length });
}

export async function GET(_req: Request, { params }: RouteParams) {
  const { jobId } = await params;
  const db = createDb();

  const [job] = await db
    .select()
    .from(schema.importJob)
    .where(eq(schema.importJob.id, jobId))
    .limit(1);

  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const profile = (job.companyProfile as Record<string, unknown>) || {};
  const companies = (profile.availableCompanies as string[]) || [];

  return NextResponse.json({ companies });
}
