import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { eq, and } from "drizzle-orm";
import { auth } from "@indisoftpro/auth";
import { createSql, schema, withUserTx } from "@indisoftpro/db";
import { ACCOUNTS_URL, isAllowedOrigin } from "@indisoftpro/config/urls";

function generate6DigitCode(): string {
  return randomInt(100_000, 1_000_000).toString();
}

export async function GET(req: Request) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");

  if (!code) {
    return NextResponse.json(
      { error: "Code parameter required" },
      { status: 400 },
    );
  }

  const record = await withUserTx(createSql(), session.user.id, async (tx) => {
    const [row] = await tx
      .select()
      .from(schema.bridgePairCode)
      .where(
        and(
          eq(schema.bridgePairCode.code, code),
          eq(schema.bridgePairCode.userId, session.user.id),
        ),
      )
      .limit(1);
    return row ?? null;
  });

  if (!record) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    claimed: record.isUsed && !!record.jobId,
    jobId: record.jobId,
  });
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

  const code = generate6DigitCode();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

  const row = await withUserTx(createSql(), session.user.id, async (tx) => {
    const [inserted] = await tx
      .insert(schema.bridgePairCode)
      .values({
        userId: session.user.id,
        code,
        expiresAt,
      })
      .returning();
    return inserted ?? null;
  });

  if (!row) {
    return NextResponse.json(
      { error: "Failed to generate pairing code" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    code: row.code,
    expiresAt: row.expiresAt,
  });
}
