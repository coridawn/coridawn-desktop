import { NextResponse } from "next/server";
import { auth } from "@indisoftpro/auth";
import { eq } from "drizzle-orm";
import { schema } from "@indisoftpro/db";
import { createDb } from "@indisoftpro/db";

export async function GET() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const db = createDb();

  const memberships = await db
    .select({
      companyId: schema.membership.companyId,
      role: schema.membership.role,
      isActive: schema.membership.isActive,
      legalName: schema.company.legalName,
      tradeName: schema.company.tradeName,
    })
    .from(schema.membership)
    .innerJoin(schema.company, eq(schema.membership.companyId, schema.company.id))
    .where(eq(schema.membership.userId, session.user.id));

  return NextResponse.json({ memberships });
}

async function headers() {
  const headersList = await import("next/headers");
  return headersList.headers();
}
