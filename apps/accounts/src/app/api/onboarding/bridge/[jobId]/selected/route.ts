import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { createDb, schema } from "@indisoftpro/db";

const selectSchema = z.object({
  companyName: z.string().min(1),
});

interface RouteParams {
  params: Promise<{ jobId: string }>;
}

/**
 * GET is called by the Go bridge to poll for user selection.
 * Returns 204 No Content if nothing selected yet, or 200 with companyName.
 */
export async function GET(req: Request, { params }: RouteParams) {
  const { jobId } = await params;
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Missing authorization" }, { status: 401 });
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

  const profile = (job.companyProfile as Record<string, unknown>) || {};
  const selected = profile.selectedCompany as string | undefined;

  if (!selected) {
    return new Response(null, { status: 204 });
  }

  return NextResponse.json({ companyName: selected });
}

/**
 * POST is called by the browser when the user selects a company from the list.
 */
export async function POST(req: Request, { params }: RouteParams) {
  const { jobId } = await params;
  const body = await req.json();
  const parsed = selectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Company name required" }, { status: 400 });
  }

  const db = createDb();
  const [job] = await db
    .select()
    .from(schema.importJob)
    .where(eq(schema.importJob.id, jobId))
    .limit(1);

  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const currentProfile = (job.companyProfile as Record<string, unknown>) || {};
  await db
    .update(schema.importJob)
    .set({
      companyProfile: {
        ...currentProfile,
        selectedCompany: parsed.data.companyName,
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.importJob.id, jobId));

  return NextResponse.json({ success: true, companyName: parsed.data.companyName });
}
