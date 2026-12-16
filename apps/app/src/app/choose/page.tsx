import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { getActiveSessionFromHeaders } from "@coridawn/auth";
import { TRIAL_DAYS } from "@coridawn/config/plans";
import { ACCOUNTS_URL } from "@coridawn/config/urls";
import { createSql, schema, withUserTx } from "@coridawn/db";
import type { PendingWorkspaceInvitation } from "@/components/workspace-hub/pending-invitations-banner";
import {
  LAST_WORKSPACE_COOKIE,
  decideWorkspaceEntryRoute,
  resolvePlanBadgeInfo,
} from "@/lib/workspace-routing";
import { ChooseCompanyClient, type ChooserCompanyRow } from "./choose-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Choose a company — Coridawn",
};

const pgSql = createSql();

export default async function ChooseCompanyPage() {
  const [headerList, cookieStore] = await Promise.all([headers(), cookies()]);
  const session = await getActiveSessionFromHeaders(headerList);
  if (!session?.userId) {
    redirect(
      `${ACCOUNTS_URL}/sign-in?return_to=${encodeURIComponent("/choose")}`,
    );
  }

  const lastWorkspaceHandle =
    cookieStore.get(LAST_WORKSPACE_COOKIE)?.value?.trim().toLowerCase() || null;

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
          trial_ends_at: string | null;
        }[]
      >`
        SELECT DISTINCT ON (s.company_id)
          s.company_id::text,
          p.name AS plan_name,
          s.status,
          s.trial_ends_at::text
        FROM subscription s
        LEFT JOIN plan p ON p.id = s.plan_id
        WHERE s.company_id = ANY(${companyIds}::uuid[])
        ORDER BY s.company_id, s.created_at DESC
      `.catch(() => []);

      return { activeRows: active, fyRows: fys, subRows: subs };
    },
  );

  if (activeRows.length === 0) {
    const decision = decideWorkspaceEntryRoute({
      workspaceCount: 0,
      accountsUrl: ACCOUNTS_URL,
    });
    redirect(decision.destination);
  }

  const fyMap = new Map<string, string>();
  const planMap = new Map<
    string,
    { planCode: string; status: string; trialDaysLeft: number | null }
  >();

  for (const fy of fyRows) {
    if (!fyMap.has(fy.companyId)) {
      fyMap.set(fy.companyId, fy.name);
    }
  }

  const nowMs = new Date().getTime();
  for (const sub of subRows) {
    const trialEndsMs = sub.trial_ends_at
      ? new Date(sub.trial_ends_at).getTime()
      : 0;
    const daysLeft =
      trialEndsMs > nowMs
        ? Math.max(0, Math.ceil((trialEndsMs - nowMs) / (1000 * 60 * 60 * 24)))
        : sub.status === "trialing" && !sub.trial_ends_at
          ? TRIAL_DAYS
          : 0;
    planMap.set(sub.company_id, {
      planCode: sub.plan_name ?? "pro",
      status: sub.status ?? "trialing",
      trialDaysLeft: daysLeft,
    });
  }

  const companies: ChooserCompanyRow[] = activeRows.map((r) => {
    const plan = planMap.get(r.companyId);
    const planInfo = resolvePlanBadgeInfo({
      planCode: plan?.planCode ?? "pro",
      status: plan?.status ?? "trialing",
      trialDaysLeft: plan?.trialDaysLeft ?? TRIAL_DAYS,
      isDemo: r.isDemo,
    });
    const isLastActive = lastWorkspaceHandle
      ? r.handle.toLowerCase() === lastWorkspaceHandle
      : r.companyId === session.activeCompanyId;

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
      planLabel: planInfo.label,
      planVariant: planInfo.variant,
      showUpgrade: planInfo.showUpgrade,
      isFreePlan: planInfo.isFree,
      isLastActive,
    };
  });

  // Note: company_invitation is RLS-scoped by app.company_id / app.invitation_token_hash;
  // until an upstream user-email policy/API exists, pass an empty list cleanly.
  const pendingInvitations: PendingWorkspaceInvitation[] = [];

  return (
    <ChooseCompanyClient
      companies={companies}
      pendingInvitations={pendingInvitations}
      lastOpenedHandle={lastWorkspaceHandle}
      userEmail={session.email}
      userName={session.name}
      accountsUrl={ACCOUNTS_URL}
    />
  );
}
