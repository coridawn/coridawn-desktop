import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createDb, schema } from "@indisoftpro/db";
import { ACCOUNTS_URL, isAllowedOrigin } from "@indisoftpro/config/urls";

const draftSchema = z.object({
  currentStep: z.string().default("how_to_start"),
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
  const [draft] = await db
    .select()
    .from(schema.onboardingDraft)
    .where(eq(schema.onboardingDraft.userId, session.user.id))
    .limit(1);

  if (!draft) {
    return NextResponse.json({ draft: null });
  }

  // Check if draft has expired
  if (new Date(draft.expiresAt) < new Date()) {
    await db
      .delete(schema.onboardingDraft)
      .where(eq(schema.onboardingDraft.id, draft.id));
    return NextResponse.json({ draft: null });
  }

  return NextResponse.json({ draft });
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

  const [existing] = await db
    .select({ id: schema.onboardingDraft.id })
    .from(schema.onboardingDraft)
    .where(eq(schema.onboardingDraft.userId, session.user.id))
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(schema.onboardingDraft)
      .set({
        currentStep: parsed.data.currentStep,
        sourcePath: parsed.data.sourcePath || null,
        data: parsed.data.data,
        expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(schema.onboardingDraft.id, existing.id))
      .returning();

    return NextResponse.json({ draft: updated });
  }

  const [created] = await db
    .insert(schema.onboardingDraft)
    .values({
      userId: session.user.id,
      currentStep: parsed.data.currentStep,
      sourcePath: parsed.data.sourcePath || null,
      data: parsed.data.data,
      expiresAt,
    })
    .returning();

  return NextResponse.json({ draft: created });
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
  await db
    .delete(schema.onboardingDraft)
    .where(eq(schema.onboardingDraft.userId, session.user.id));

  return NextResponse.json({ success: true });
}
