import { NextResponse } from "next/server";
import { auth } from "@indisoftpro/auth";
import { extractCompanyHandleFromUrlOrReferer } from "@indisoftpro/config/handles";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { createSql, schema, withUserTx } from "@indisoftpro/db";

export async function GET(request: Request) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    // The shell renders for signed-out visitors too, so "no session" is an empty state rather
    // than an error: it keeps the account menu quiet and avoids console 401 noise on every page.
    return NextResponse.json({ activeCompanyId: null, memberships: [] });
  }

  const sqlClient = createSql();
  const { rows, fyMap } = await withUserTx(
    sqlClient,
    session.user.id,
    async (tx) => {
      const membershipRows = await tx
        .select({
          companyId: schema.membership.companyId,
          role: schema.membership.role,
          isActive: schema.membership.isActive,
          handle: schema.company.handle,
          legalName: schema.company.legalName,
          tradeName: schema.company.tradeName,
          gstin: schema.company.gstin,
          stateCode: schema.company.stateCode,
          logoUrl: schema.company.logoUrl,
          logoSeed: schema.company.logoSeed,
          isDemo: schema.company.isDemo,
        })
        .from(schema.membership)
        .innerJoin(
          schema.company,
          eq(schema.membership.companyId, schema.company.id),
        )
        .where(eq(schema.membership.userId, session.user.id))
        .orderBy(asc(schema.company.isDemo), desc(schema.membership.createdAt));

      const companyIds = membershipRows.map((r) => r.companyId);
      const fyByCompany = new Map<string, string>();
      if (companyIds.length > 0) {
        const fyRows = await tx
          .select({
            companyId: schema.fiscalYear.companyId,
            name: schema.fiscalYear.name,
          })
          .from(schema.fiscalYear)
          .where(inArray(schema.fiscalYear.companyId, companyIds))
          .orderBy(
            asc(schema.fiscalYear.isClosed),
            desc(schema.fiscalYear.startDate),
          );
        for (const fy of fyRows) {
          if (!fyByCompany.has(fy.companyId)) {
            fyByCompany.set(fy.companyId, fy.name);
          }
        }
      }
      return { rows: membershipRows, fyMap: fyByCompany };
    },
  );

  const memberships = rows.map((row) => ({
    ...row,
    activeFyName: fyMap.get(row.companyId) ?? null,
  }));

  const refererHandle = extractCompanyHandleFromUrlOrReferer(
    request.headers.get("referer"),
  );
  const urlMatchedCompanyId = refererHandle
    ? memberships.find((m) => m.handle === refererHandle && m.isActive)
        ?.companyId
    : undefined;

  return NextResponse.json({
    activeCompanyId:
      urlMatchedCompanyId ??
      session.session.activeCompanyId ??
      memberships.find((m) => m.isActive && !m.isDemo)?.companyId ??
      memberships.find((m) => m.isActive)?.companyId ??
      null,
    memberships,
  });
}

async function headers() {
  const headersList = await import("next/headers");
  return headersList.headers();
}
