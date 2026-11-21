import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createDb, schema } from "@indisoftpro/db";
import { ACCOUNTS_URL, isAllowedOrigin } from "@indisoftpro/config/urls";
import {
  clearUserOnboardingState,
  getUserOnboardingState,
  saveUserOnboardingState,
} from "@indisoftpro/services";

const draftSchema = z.object({
  currentStep: z.union([z.string(), z.number()]).default("how_to_start"),
  stepNumber: z.number().int().min(1).max(4).optional(),
  sourcePath: z.enum(["fresh", "bridge", "file"]).optional(),
  data: z.record(z.string(), z.unknown()).default({}),
});

export async function GET() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = createDb();
  const [[draft], onboardingState] = await Promise.all([
    db
      .select()
      .from(schema.onboardingDraft)
      .where(eq(schema.onboardingDraft.userId, session.user.id))
      .limit(1),
    getUserOnboardingState(session.user.id),
  ]);

  if (!draft) {
    return NextResponse.json({ draft: null, onboardingState });
  }

  // Check if draft has expired
  if (new Date(draft.expiresAt) < new Date()) {
    await db
      .delete(schema.onboardingDraft)
      .where(eq(schema.onboardingDraft.id, draft.id));
    return NextResponse.json({ draft: null, onboardingState });
  }

  return NextResponse.json({ draft, onboardingState });
}

export async function POST(req: Request) {
  if (!isAllowedOrigin(req.headers.get("origin"), ACCOUNTS_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN" },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = draftSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.format() }, { status: 400 });
  }

  const db = createDb();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7-day TTL
  const stepStr = String(parsed.data.currentStep);
  const stepNum =
    parsed.data.stepNumber ??
    (typeof parsed.data.currentStep === "number" ? parsed.data.currentStep : 1);

  const onboardingState = await saveUserOnboardingState({
    userId: session.user.id,
    currentStep: stepNum,
    data: parsed.data.data,
  });

  const [existing] = await db
    .select({ id: schema.onboardingDraft.id })
    .from(schema.onboardingDraft)
    .where(eq(schema.onboardingDraft.userId, session.user.id))
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(schema.onboardingDraft)
      .set({
        currentStep: stepStr,
        sourcePath: parsed.data.sourcePath || null,
        data: parsed.data.data,
        expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(schema.onboardingDraft.id, existing.id))
      .returning();

    return NextResponse.json({ draft: updated, onboardingState });
  }

  const [created] = await db
    .insert(schema.onboardingDraft)
    .values({
      userId: session.user.id,
      currentStep: stepStr,
      sourcePath: parsed.data.sourcePath || null,
      data: parsed.data.data,
      expiresAt,
    })
    .returning();

  return NextResponse.json({ draft: created, onboardingState });
}

export async function DELETE(req: Request) {
  if (!isAllowedOrigin(req.headers.get("origin"), ACCOUNTS_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN" },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = createDb();
  await Promise.all([
    db
      .delete(schema.onboardingDraft)
      .where(eq(schema.onboardingDraft.userId, session.user.id)),
    clearUserOnboardingState(session.user.id),
  ]);

  return NextResponse.json({ success: true });
}
