import { headers } from "next/headers";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { auth } from "@indisoftpro/auth";
import { createSql } from "@indisoftpro/db";

const sql = createSql();

/** `company_id` is null only when the company row itself has gone. */
type MembershipRow = {
  role: string;
  is_active: boolean;
  company_id: string | null;
  legal_name: string;
  trade_name: string | null;
  is_demo: boolean;
};

export type Tenant = {
  userId: string;
  companyId: string;
  role: string;
  /** Trade name when set, otherwise the legal name. */
  companyName: string;
  isDemo: boolean;
};

/**
 * Why a page cannot show company data. Each maps to a distinct real screen
 * state, so a route never has to invent an error message.
 */
export type TenantBlock = "signed-out" | "no-company" | "not-a-member";

export type TenantResolution =
  { ok: true; tenant: Tenant } | { ok: false; block: TenantBlock };

/**
 * Resolves the signed-in user, their active company and that company's display
 * name in one round trip. Membership is checked here rather than trusted from
 * the session, because `activeCompanyId` is client-settable.
 */
export async function resolveTenant(): Promise<TenantResolution> {
  let userId: string;
  let companyId: string | undefined;

  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id) return { ok: false, block: "signed-out" };
    userId = session.user.id;
    companyId = session.session?.activeCompanyId ?? undefined;
  } catch {
    // Auth is not configured in this environment; treat it as signed out rather
    // than rendering company data with no identity behind it.
    return { ok: false, block: "signed-out" };
  }

  if (!companyId) return { ok: false, block: "no-company" };

  const rows = (await sql`
    SELECT m.role, m.is_active, c.id AS company_id, c.legal_name, c.trade_name, c.is_demo
    FROM membership m
    LEFT JOIN company c ON c.id = m.company_id
    WHERE m.company_id = ${companyId} AND m.user_id = ${userId}
    LIMIT 1
  `) as MembershipRow[];

  const membership = rows[0];
  if (!membership?.is_active) return { ok: false, block: "not-a-member" };
  // The session can outlive the company, for example after the demo company is
  // deleted; that is "no company selected", not a permissions problem.
  if (!membership.company_id) return { ok: false, block: "no-company" };

  return {
    ok: true,
    tenant: {
      userId,
      companyId,
      role: membership.role,
      companyName: membership.trade_name ?? membership.legal_name,
      isDemo: membership.is_demo,
    },
  };
}

/** Identity only, for pages that greet the user without reading company data. */
export async function resolveUser(): Promise<{
  id: string;
  name: string;
} | null> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    const user = session?.user;
    if (!user?.id) return null;
    return { id: user.id, name: user.name ?? user.email ?? "there" };
  } catch {
    return null;
  }
}

/** Scopes a report query to the resolved tenant. RLS still enforces the boundary. */
export function reportScope(tenant: Tenant, period: Period): ReportScope {
  return { companyId: tenant.companyId, userId: tenant.userId, period };
}
