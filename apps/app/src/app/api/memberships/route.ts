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
    // The shell renders for signed-out visitors too, so "no session" is an empty state rather
    // than an error: it keeps the account menu quiet and avoids console 401 noise on every page.
    return NextResponse.json({ activeCompanyId: null, memberships: [] });
  }

  const db = createDb();

  const memberships = await db
    .select({
      companyId: schema.membership.companyId,
      role: schema.membership.role,
      isActive: schema.membership.isActive,
      legalName: schema.company.legalName,
      tradeName: schema.company.tradeName,
      logoUrl: schema.company.logoUrl,
      logoSeed: schema.company.logoSeed,
    })
    .from(schema.membership)
    .innerJoin(
      schema.company,
      eq(schema.membership.companyId, schema.company.id),
    )
    .where(eq(schema.membership.userId, session.user.id));

  return NextResponse.json({
    activeCompanyId: session.session.activeCompanyId ?? null,
    memberships,
  });
}

async function headers() {
  const headersList = await import("next/headers");
  return headersList.headers();
}
