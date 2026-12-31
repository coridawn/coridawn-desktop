import { cache } from "react";
import { headers } from "next/headers";
import type { Period, ReportScope } from "@coridawn/contracts";
import { extractCompanyHandleFromUrlOrReferer } from "@coridawn/config/handles";
import { getActiveSessionFromHeaders, setActiveCompany } from "@coridawn/auth";
import { createSql } from "@coridawn/db";

const sql = createSql();

/** `company_id` is null only when the company row itself has gone. */
type MembershipRow = {
  role: string;
  is_active: boolean;
  company_id: string | null;
  handle: string;
  legal_name: string;
  trade_name: string | null;
  gstin: string | null;
  state_code: string | null;
  fy_name: string | null;
  is_demo: boolean;
  ui_locale?: string | null;
  ai_language?: string | null;
  cost_profit_centres_enabled?: boolean | null;
  multi_godown_enabled?: boolean | null;
  gst_registration_type?: string | null;
  business_type?: string | null;
  constitution_other?: string | null;
  number_format?: string | null;
  currency?: string | null;
};

export type Tenant = {
  userId: string;
  companyId: string;
  handle: string;
  role: string;
  /** Trade name when set, otherwise the legal name. */
  companyName: string;
  legalName: string;
  tradeName: string | null;
  gstin: string | null;
  stateCode: string | null;
  activeFyName: string | null;
  isDemo: boolean;
  uiLocale: "en" | "hi";
  aiLanguage: "en" | "hinglish" | "hi";
  costProfitCentresEnabled: boolean;
  multiGodownEnabled: boolean;
  gstRegistrationType: string | null;
  businessType: string | null;
  constitutionOther: string | null;
  numberFormat: "indian" | "international";
  currency: string;
};

/**
 * Why a page cannot show company data. Each maps to a distinct real screen
 * state, so a route never has to invent an error message.
 */
export type TenantBlock = "signed-out" | "no-company" | "not-a-member";

export type TenantResolution =
  { ok: true; tenant: Tenant } | { ok: false; block: TenantBlock };

function toTenant(userId: string, row: MembershipRow): Tenant {
  const uiLocale = row.ui_locale === "hi" ? "hi" : "en";
  const aiLanguage =
    row.ai_language === "hinglish" || row.ai_language === "hi"
      ? row.ai_language
      : "en";
  return {
    userId,
    companyId: row.company_id ?? "",
    handle: row.handle,
    role: row.role,
    companyName: row.trade_name ?? row.legal_name,
    legalName: row.legal_name,
    tradeName: row.trade_name,
    gstin: row.gstin,
    stateCode: row.state_code,
    activeFyName: row.fy_name,
    isDemo: row.is_demo,
    uiLocale,
    aiLanguage,
    costProfitCentresEnabled:
      process.env.NEXT_PUBLIC_CPC !== "off" &&
      Boolean(row.cost_profit_centres_enabled),
    multiGodownEnabled: Boolean(row.multi_godown_enabled),
    gstRegistrationType: row.gst_registration_type ?? null,
    businessType: row.business_type ?? null,
    constitutionOther: row.constitution_other ?? null,
    numberFormat:
      row.number_format === "international" ? "international" : "indian",
    currency: row.currency ?? "INR",
  };
}

function getSameOriginRefererHandle(headerList: Headers): string | null {
  const referer = headerList.get("referer");
  if (!referer) return null;
  const host = headerList.get("x-forwarded-host") || headerList.get("host");
  try {
    const parsed = new URL(referer);
    if (host && parsed.host !== host) {
      return null;
    }
    return extractCompanyHandleFromUrlOrReferer(referer);
  } catch {
    return null;
  }
}

const requestCache =
  typeof cache === "function"
    ? cache
    : <T extends (...args: never[]) => unknown>(fn: T): T => fn;

const getRequestActiveSession = requestCache(async () => {
  const headerList = await headers();
  return getActiveSessionFromHeaders(headerList);
});

/**
 * Resolves the signed-in user, their active company and that company's handle
 * in one round trip, memoized per server request via React cache(). Priority order preserves multi-tab isolation:
 * 1. E2E explicit override (only under E2E_TEST_MODE=1)
 * 2. URL-derived `x-isp-company-id` / `x-isp-company-handle` forwarded by proxy
 * 3. Same-origin `Referer` `/c/{handle}/...` for client `fetch("/api/...")` calls
 * 4. Session `activeCompanyId` / primary active membership fallback
 */
async function resolveTenantUncached(): Promise<TenantResolution> {
  const headerList = await headers();

  // Explicit test override ONLY when E2E_TEST_MODE=1 and header is supplied
  if (process.env.E2E_TEST_MODE === "1") {
    const e2eCompanyId = headerList.get("x-e2e-test-company-id")?.trim();
    if (e2eCompanyId) {
      const e2eRows = (await sql`
        SELECT
          'owner'::text AS role,
          true AS is_active,
          c.id AS company_id,
          c.handle,
          c.legal_name,
          c.trade_name,
          c.gstin,
          c.state_code,
          c.is_demo,
          c.ui_locale,
          c.ai_language,
          c.cost_profit_centres_enabled,
          c.multi_godown_enabled,
          c.gst_registration_type,
          c.business_type,
          c.constitution_other,
          c.number_format,
          c.currency,
          c.owner_user_id,
          (
            SELECT fy.name
            FROM fiscal_year fy
            WHERE fy.company_id = c.id
            ORDER BY fy.is_closed ASC, fy.start_date DESC
            LIMIT 1
          ) AS fy_name
        FROM company c
        WHERE c.id = ${e2eCompanyId}
        LIMIT 1
      `) as (MembershipRow & { owner_user_id: string })[];

      if (e2eRows[0]?.company_id) {
        const testUserId =
          headerList.get("x-e2e-test-user-id")?.trim() ||
          e2eRows[0].owner_user_id;
        return { ok: true, tenant: toTenant(testUserId, e2eRows[0]) };
      }
    }
  }

  const session = await getRequestActiveSession();
  const userId = session?.userId;
  if (!userId) {
    return { ok: false, block: "signed-out" };
  }

  const urlCompanyId = headerList.get("x-isp-company-id")?.trim() || null;
  const urlHandle =
    headerList.get("x-isp-company-handle")?.trim().toLowerCase() ||
    getSameOriginRefererHandle(headerList);

  const resolution = await sql.begin(async (tx) => {
    await tx`SELECT set_config('app.user_id', ${userId}, true)`;

    // 1. Strict URL-scoped company resolution (prevents cross-tab bleed)
    if (urlCompanyId || urlHandle) {
      const urlRows = (
        urlCompanyId
          ? await tx`
            SELECT
              m.role,
              m.is_active,
              c.id AS company_id,
              c.handle,
              c.legal_name,
              c.trade_name,
              c.gstin,
              c.state_code,
              c.is_demo,
              c.ui_locale,
              c.ai_language,
              c.cost_profit_centres_enabled,
              c.multi_godown_enabled,
              c.gst_registration_type,
              c.business_type,
              c.constitution_other,
              c.number_format,
              c.currency,
              (
                SELECT fy.name
                FROM fiscal_year fy
                WHERE fy.company_id = c.id
                ORDER BY fy.is_closed ASC, fy.start_date DESC
                LIMIT 1
              ) AS fy_name
            FROM company c
            JOIN membership m ON m.company_id = c.id
            WHERE c.id = ${urlCompanyId}::uuid
              AND m.user_id = ${userId}
            LIMIT 1
          `
          : await tx`
            SELECT
              m.role,
              m.is_active,
              c.id AS company_id,
              c.handle,
              c.legal_name,
              c.trade_name,
              c.gstin,
              c.state_code,
              c.is_demo,
              c.ui_locale,
              c.ai_language,
              c.cost_profit_centres_enabled,
              c.multi_godown_enabled,
              c.gst_registration_type,
              c.business_type,
              c.constitution_other,
              c.number_format,
              c.currency,
              (
                SELECT fy.name
                FROM fiscal_year fy
                WHERE fy.company_id = c.id
                ORDER BY fy.is_closed ASC, fy.start_date DESC
                LIMIT 1
              ) AS fy_name
            FROM company c
            JOIN membership m ON m.company_id = c.id
            WHERE c.handle = ${urlHandle}
              AND m.user_id = ${userId}
            LIMIT 1
          `
      ) as MembershipRow[];

      const match = urlRows[0];
      if (match?.is_active && match.company_id) {
        return { kind: "ok" as const, row: match };
      }
      return { kind: "block" as const, block: "not-a-member" as const };
    }

    const companyId = session.activeCompanyId ?? undefined;

    // 2. Active company stored in session
    if (companyId) {
      const rows = (await tx`
        SELECT
          m.role,
          m.is_active,
          c.id AS company_id,
          c.handle,
          c.legal_name,
          c.trade_name,
          c.gstin,
          c.state_code,
          c.is_demo,
          c.ui_locale,
          c.ai_language,
          c.cost_profit_centres_enabled,
          c.multi_godown_enabled,
          c.gst_registration_type,
          c.business_type,
          c.constitution_other,
          c.number_format,
          c.currency,
          (
            SELECT fy.name
            FROM fiscal_year fy
            WHERE fy.company_id = c.id
            ORDER BY fy.is_closed ASC, fy.start_date DESC
            LIMIT 1
          ) AS fy_name
        FROM membership m
        LEFT JOIN company c ON c.id = m.company_id
        WHERE m.company_id = ${companyId} AND m.user_id = ${userId}
        LIMIT 1
      `) as MembershipRow[];

      const membership = rows[0];
      if (membership?.is_active && membership.company_id) {
        return { kind: "ok" as const, row: membership };
      }
      if (membership && !membership.is_active) {
        return { kind: "block" as const, block: "not-a-member" as const };
      }
    }

    // 3. Fallback: prefer non-demo companies (most recently joined/created)
    const memberRows = (await tx`
      SELECT
        m.role,
        m.is_active,
        c.id AS company_id,
        c.handle,
        c.legal_name,
        c.trade_name,
        c.gstin,
        c.state_code,
        c.is_demo,
        c.ui_locale,
        c.ai_language,
        c.cost_profit_centres_enabled,
        c.multi_godown_enabled,
        c.gst_registration_type,
        c.business_type,
        c.constitution_other,
        c.number_format,
        c.currency,
        (
          SELECT fy.name
          FROM fiscal_year fy
          WHERE fy.company_id = c.id
          ORDER BY fy.is_closed ASC, fy.start_date DESC
          LIMIT 1
        ) AS fy_name
      FROM membership m
      JOIN company c ON c.id = m.company_id
      WHERE m.user_id = ${userId} AND m.is_active = true
      ORDER BY c.is_demo ASC, m.created_at DESC
      LIMIT 1
    `) as MembershipRow[];

    if (memberRows[0]?.company_id) {
      return { kind: "fallback" as const, row: memberRows[0] };
    }

    return { kind: "block" as const, block: "no-company" as const };
  });

  if (resolution.kind === "block") {
    return { ok: false, block: resolution.block };
  }
  if (
    resolution.kind === "fallback" &&
    session.sessionToken &&
    resolution.row.company_id
  ) {
    await setActiveCompany(
      session.sessionToken,
      resolution.row.company_id,
    ).catch(() => null);
  }
  return { ok: true, tenant: toTenant(userId, resolution.row) };
}

export const resolveTenant = requestCache(resolveTenantUncached);

/** Identity only, for pages that greet the user without reading company data. */
export const resolveUser = requestCache(
  async (): Promise<{
    id: string;
    name: string;
  } | null> => {
    const session = await getRequestActiveSession();
    if (session?.userId)
      return {
        id: session.userId,
        name: session.name ?? session.email ?? "there",
      };
    return null;
  },
);

/** Scopes a report query to the resolved tenant. RLS still enforces the boundary. */
export function reportScope(tenant: Tenant, period: Period): ReportScope {
  return {
    companyId: tenant.companyId,
    userId: tenant.userId,
    period,
  };
}
