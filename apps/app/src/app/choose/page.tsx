import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { getActiveSessionFromHeaders } from "@indisoftpro/auth";
import { ACCOUNTS_URL } from "@indisoftpro/config/urls";
import { createSql, schema, withUserTx } from "@indisoftpro/db";
import { ChooseCompanyClient, type ChooserCompanyRow } from "./choose-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Choose a company — Indisoftpro",
};

const pgSql = createSql();

export default async function ChooseCompanyPage() {
  const session = await getActiveSessionFromHeaders(await headers());
  if (!session?.userId) {
    redirect(
      `${ACCOUNTS_URL}/sign-in?return_to=${encodeURIComponent("/choose")}`,
    );
  }

  const { activeRows, fyRows, subRows } = await withUserTx(
    pgSql,
    session.userId,
    async (tx) => {
      const rows = await tx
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
        .where(eq(schema.membership.userId, session.userId))
        .orderBy(asc(schema.company.isDemo), desc(schema.membership.createdAt));

      const active = rows.filter((r) => r.isActive);
      if (active.length === 0) {
        return { activeRows: active, fyRows: [], subRows: [] };
      }

      const companyIds = active.map((r) => r.companyId);
      const fys = await tx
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

      const subs = await pgSql<
        {
          company_id: string;
          plan_name: string | null;
          status: string | null;
        }[]
      >`
        SELECT DISTINCT ON (s.company_id)
          s.company_id::text,
          p.name AS plan_name,
          s.status
        FROM subscription s
        LEFT JOIN plan p ON p.id = s.plan_id
        WHERE s.company_id = ANY(${companyIds}::uuid[])
        ORDER BY s.company_id, s.created_at DESC
      `.catch(() => []);

      return { activeRows: active, fyRows: fys, subRows: subs };
    },
  );

  if (activeRows.length === 0) {
    redirect(`${ACCOUNTS_URL}/onboarding`);
  }

  const fyMap = new Map<string, string>();
  const planMap = new Map<string, { planCode: string; status: string }>();

  for (const fy of fyRows) {
    if (!fyMap.has(fy.companyId)) {
      fyMap.set(fy.companyId, fy.name);
    }
  }
  for (const sub of subRows) {
    planMap.set(sub.company_id, {
      planCode: sub.plan_name ?? "pro",
      status: sub.status ?? "trialing",
    });
  }

  const companies: ChooserCompanyRow[] = activeRows.map((r) => {
    const plan = planMap.get(r.companyId);
    const planTitle = plan?.planCode
      ? `${plan.planCode.charAt(0).toUpperCase()}${plan.planCode.slice(1)}`
      : "Pro";
    const statusSuffix =
      plan?.status === "locked" || plan?.status === "expired"
        ? " (Locked)"
        : plan?.status === "past_due"
          ? " (Past due)"
          : plan?.status === "active"
            ? ""
            : " Trial";
    return {
      id: r.companyId,
      handle: r.handle,
      name: r.tradeName || r.legalName,
      legalName: r.legalName,
      gstin: r.gstin,
      stateCode: r.stateCode,
      logoUrl: r.logoUrl,
      logoSeed: r.logoSeed,
      isDemo: r.isDemo,
      role: r.role,
      activeFyName: fyMap.get(r.companyId) ?? null,
      planLabel: r.isDemo ? "Scale (Demo)" : `${planTitle}${statusSuffix}`,
      isLastActive: r.companyId === session.activeCompanyId,
    };
  });

  return (
    <ChooseCompanyClient
      companies={companies}
      userEmail={session.email}
      userName={session.name}
      accountsUrl={ACCOUNTS_URL}
    />
  );
}
