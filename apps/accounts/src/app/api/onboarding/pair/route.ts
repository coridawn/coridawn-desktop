import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@indisoftpro/auth";
import { createDb, schema } from "@indisoftpro/db";

function generate6DigitCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export async function POST() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = createDb();
  const code = generate6DigitCode();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

  // Insert pair code
  const [row] = await db
    .insert(schema.bridgePairCode)
    .values({
      userId: session.user.id,
      code,
      expiresAt,
    })
    .returning();

  if (!row) {
    return NextResponse.json({ error: "Failed to generate pairing code" }, { status: 500 });
  }

  return NextResponse.json({
    code: row.code,
    expiresAt: row.expiresAt,
  });
}
