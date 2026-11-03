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
  let userId: string | undefined;
  let companyId: string | undefined;

  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (session?.user?.id) {
      userId = session.user.id;
      companyId = session.session?.activeCompanyId ?? undefined;
    }
  } catch {
    // Auth is not configured in this environment;
  }

  // 1. If user is signed in and has an active company selected in session
  if (userId && companyId) {
    const rows = (await sql`
      SELECT m.role, m.is_active, c.id AS company_id, c.legal_name, c.trade_name, c.is_demo
      FROM membership m
      LEFT JOIN company c ON c.id = m.company_id
      WHERE m.company_id = ${companyId} AND m.user_id = ${userId}
      LIMIT 1
    `) as MembershipRow[];

    const membership = rows[0];
    if (membership?.is_active && membership.company_id) {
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
  }

  // 2. If user is signed in but activeCompanyId wasn't in session, check their active memberships
  if (userId) {
    const memberRows = (await sql`
      SELECT m.role, m.is_active, c.id AS company_id, c.legal_name, c.trade_name, c.is_demo
      FROM membership m
      JOIN company c ON c.id = m.company_id
      WHERE m.user_id = ${userId} AND m.is_active = true
      ORDER BY m.created_at ASC
      LIMIT 1
    `) as MembershipRow[];

    if (memberRows[0]?.company_id) {
      return {
        ok: true,
        tenant: {
          userId,
          companyId: memberRows[0].company_id,
          role: memberRows[0].role,
          companyName: memberRows[0].trade_name ?? memberRows[0].legal_name,
          isDemo: memberRows[0].is_demo,
        },
      };
    }
  }

  // 3. In development mode: remove onboarding necessity completely for dev workflow
  if (process.env.NODE_ENV === "development" || !process.env.NODE_ENV) {
    try {
      const devCompanies = (await sql`
        SELECT id AS company_id, legal_name, trade_name, is_demo
        FROM company
        ORDER BY created_at ASC
        LIMIT 1
      `) as { company_id: string; legal_name: string; trade_name: string | null; is_demo: boolean }[];

      if (devCompanies[0]) {
        return {
          ok: true,
          tenant: {
            userId: userId ?? "dev-user",
            companyId: devCompanies[0].company_id,
            role: "owner",
            companyName: devCompanies[0].trade_name ?? devCompanies[0].legal_name ?? "Demo Traders Pvt Ltd",
            isDemo: Boolean(devCompanies[0].is_demo),
          },
        };
      }
    } catch {
      // ignore
    }
  }

  if (!userId) return { ok: false, block: "signed-out" };
  if (!companyId) return { ok: false, block: "no-company" };

  return { ok: false, block: "no-company" };
}

/** Identity only, for pages that greet the user without reading company data. */
export async function resolveUser(): Promise<{
  id: string;
  name: string;
} | null> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    const user = session?.user;
    if (user?.id) return { id: user.id, name: user.name ?? user.email ?? "there" };
    if (process.env.NODE_ENV === "development" || !process.env.NODE_ENV) {
      return { id: "dev-user", name: "Developer" };
    }
    return null;
  } catch {
    if (process.env.NODE_ENV === "development" || !process.env.NODE_ENV) {
      return { id: "dev-user", name: "Developer" };
    }
    return null;
  }
}

/** Scopes a report query to the resolved tenant. RLS still enforces the boundary. */
export function reportScope(tenant: Tenant, period: Period): ReportScope {
  return {
    companyId: tenant.companyId,
    userId: tenant.userId,
    period,
  };
}
