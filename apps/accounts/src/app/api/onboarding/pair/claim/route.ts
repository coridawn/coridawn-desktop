import { NextResponse } from "next/server";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { createDb, schema } from "@indisoftpro/db";

const claimSchema = z.object({
  code: z.string().length(6),
  agentId: z.string().min(1),
  agentOs: z.string().default("windows"),
  tallyPort: z.number().default(9000),
});

export async function POST(req: Request) {
  const body = await req.json();
  const parsed = claimSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid claim payload" }, { status: 400 });
  }

  const db = createDb();
  const now = new Date();

  // Find valid pair code
  const [pairRecord] = await db
    .select()
    .from(schema.bridgePairCode)
    .where(
      and(
        eq(schema.bridgePairCode.code, parsed.data.code),
        eq(schema.bridgePairCode.isUsed, false)
      )
    )
    .limit(1);

  if (!pairRecord) {
    return NextResponse.json({ error: "Invalid or expired pairing code" }, { status: 404 });
  }

  if (new Date(pairRecord.expiresAt) < now) {
    return NextResponse.json({ error: "Pairing code has expired" }, { status: 410 });
  }

  // Create an import_job
  const jobExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const resumeToken = `bridge_${pairRecord.userId}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  const [job] = await db
    .insert(schema.importJob)
    .values({
      userId: pairRecord.userId,
      sourceType: "tally_bridge",
      status: "pending",
      resumeToken,
      expiresAt: jobExpiresAt,
    })
    .returning();

  if (!job) {
    return NextResponse.json({ error: "Failed to initialize import job" }, { status: 500 });
  }

  // Mark pair code used and link to jobId
  await db
    .update(schema.bridgePairCode)
    .set({
      isUsed: true,
      jobId: job.id,
    })
    .where(eq(schema.bridgePairCode.id, pairRecord.id));

  // Also update user's draft with importJobId if draft exists
  const [draft] = await db
    .select()
    .from(schema.onboardingDraft)
    .where(eq(schema.onboardingDraft.userId, pairRecord.userId))
    .limit(1);

  if (draft) {
    const d = (draft.data as Record<string, unknown>) || {};
    await db
      .update(schema.onboardingDraft)
      .set({
        data: { ...d, importJobId: job.id, source: "bridge" },
        updatedAt: new Date(),
      })
      .where(eq(schema.onboardingDraft.id, draft.id));
  }

  return NextResponse.json({
    jobToken: resumeToken,
    jobId: job.id,
    expiresIn: 3600, // 1 hour token validity
  });
}
