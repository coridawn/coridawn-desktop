import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { GST_STATES } from "@indisoftpro/tax";
import { createDb, schema } from "@indisoftpro/db";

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
    if (s.name.toLowerCase() === normalized || normalized.includes(s.name.toLowerCase())) {
      return s.code;
    }
  }
  return undefined;
}

/**
 * POST is called by the Go bridge to send the company profile.
 */
export async function POST(req: Request, { params }: RouteParams) {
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

  const body = await req.json();
  const parsed = companyProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid profile payload" }, { status: 400 });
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
    booksBeginDate: parsed.data.booksBegin || parsed.data.fyStart || "2026-04-01",
    currency: parsed.data.currency || "INR",
    numberFormat: "indian",
    sourceAdapter: "tally_bridge",
  };

  const currentProfile = (job.companyProfile as Record<string, unknown>) || {};
  await db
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

  return NextResponse.json({ success: true, profile: normalisedProfile });
}

/**
 * GET is called by the browser to fetch the profile sent by the bridge.
 */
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

  const jobProfile = (job.companyProfile as Record<string, unknown>) || {};
  const profile = jobProfile.profile;

  if (!profile) {
    return NextResponse.json({ profile: null });
  }

  return NextResponse.json({ profile });
}
