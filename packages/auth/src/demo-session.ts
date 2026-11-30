import { serializeSignedCookie } from "better-call";
import { isDemoCompanyEnabled } from "@indisoftpro/config/env";
import { createSql, recordAuditLogInTx, withTenantTx } from "@indisoftpro/db";
import { auth } from "./auth";

const sql = createSql();

export interface DemoPersonaRow {
  userId: string;
  name: string;
  email: string;
  role: string;
}

export function isDemoPersonaSwitcherEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    isDemoCompanyEnabled(process.env) &&
    process.env.NEXT_PUBLIC_ENABLE_DEMO_SWITCHER === "true"
  );
}

export async function listDemoCompanyPersonas(
  companyId: string,
): Promise<DemoPersonaRow[]> {
  if (!isDemoPersonaSwitcherEnabled()) {
    throw new Error("Demo persona switcher is disabled.");
  }
  const companyRows = await sql<{ is_demo: boolean }[]>`
    SELECT is_demo FROM company WHERE id = ${companyId}::uuid LIMIT 1
  `;
  if (!companyRows[0]?.is_demo) {
    throw new Error("Demo persona switcher is restricted to demo companies.");
  }

  const rows = await sql<
    {
      user_id: string;
      name: string;
      email: string;
      role: string;
    }[]
  >`
    SELECT m.user_id, u.name, u.email, m.role
    FROM membership m
    JOIN "user" u ON u.id = m.user_id
    WHERE m.company_id = ${companyId}::uuid
      AND m.is_active = true
    ORDER BY
      CASE m.role
        WHEN 'owner' THEN 1
        WHEN 'admin' THEN 2
        WHEN 'accountant' THEN 3
        WHEN 'staff' THEN 4
        ELSE 5
      END,
      u.name ASC
  `;
  return rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    email: r.email,
    role: r.role,
  }));
}

export async function switchDemoPersonaSession(params: {
  companyId: string;
  actorUserId: string;
  targetUserId: string;
}): Promise<{
  persona: DemoPersonaRow;
  setCookie: string;
}> {
  if (!isDemoPersonaSwitcherEnabled()) {
    throw new Error("Demo persona switcher is disabled.");
  }

  const companyRows = await sql<{ is_demo: boolean }[]>`
    SELECT is_demo FROM company WHERE id = ${params.companyId}::uuid LIMIT 1
  `;
  if (!companyRows[0]?.is_demo) {
    throw new Error("Demo persona switcher is restricted to demo companies.");
  }

  const targetRows = await sql<
    {
      user_id: string;
      name: string;
      email: string;
      role: string;
    }[]
  >`
    SELECT m.user_id, u.name, u.email, m.role
    FROM membership m
    JOIN "user" u ON u.id = m.user_id
    WHERE m.company_id = ${params.companyId}::uuid
      AND m.user_id = ${params.targetUserId}
      AND m.is_active = true
    LIMIT 1
  `;
  const target = targetRows[0];
  if (!target) {
    throw new Error(
      "Target persona is not an active member of this demo company.",
    );
  }

  const context = await auth.$context;
  const session = await context.internalAdapter.createSession(
    target.user_id,
    false,
    { activeCompanyId: params.companyId },
  );
  if (!session) {
    throw new Error("Failed to create demo persona session.");
  }

  const setCookie = await serializeSignedCookie(
    context.authCookies.sessionToken.name,
    session.token,
    context.secret,
    context.authCookies.sessionToken.attributes,
  );

  await withTenantTx(sql, params.companyId, params.actorUserId, async (tx) => {
    await recordAuditLogInTx(tx, {
      companyId: params.companyId,
      userId: params.actorUserId,
      action: "DEMO_PERSONA_SWITCH",
      entityType: "membership",
      entityId: target.user_id,
      changes: {
        fromUserId: params.actorUserId,
        toUserId: target.user_id,
        toEmail: target.email,
        toRole: target.role,
      },
    });
  });

  return {
    persona: {
      userId: target.user_id,
      name: target.name,
      email: target.email,
      role: target.role,
    },
    setCookie,
  };
}

export async function enterDemoCompanySession(companySlug: string): Promise<{
  companyId: string;
  companyHandle: string;
  companyName: string;
  ownerEmail: string;
  setCookie: string;
}> {
  if (!isDemoPersonaSwitcherEnabled()) {
    throw new Error("Demo company entry is disabled.");
  }

  const targetLegalName =
    companySlug === "sharma-tiffin"
      ? "Sharma Tiffin & Catering (Demo)"
      : "Aranya Crafts & Gifting Private Limited";

  const rows = await sql<
    {
      company_id: string;
      handle: string;
      company_name: string;
      user_id: string;
      email: string;
    }[]
  >`
    SELECT c.id AS company_id, c.handle, c.legal_name AS company_name, m.user_id, u.email
    FROM company c
    JOIN membership m ON m.company_id = c.id AND m.is_active = true AND m.role = 'owner'
    JOIN "user" u ON u.id = m.user_id
    WHERE (c.handle = ${companySlug} OR c.legal_name = ${targetLegalName})
      AND c.is_demo = true
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) {
    throw new Error(
      `Demo company "${companySlug}" is not seeded yet. Run pnpm demo:seed first.`,
    );
  }

  const context = await auth.$context;
  const session = await context.internalAdapter.createSession(
    row.user_id,
    false,
    { activeCompanyId: row.company_id },
  );
  if (!session) {
    throw new Error("Failed to create demo session.");
  }

  const setCookie = await serializeSignedCookie(
    context.authCookies.sessionToken.name,
    session.token,
    context.secret,
    context.authCookies.sessionToken.attributes,
  );

  return {
    companyId: row.company_id,
    companyHandle: row.handle,
    companyName: row.company_name,
    ownerEmail: row.email,
    setCookie,
  };
}
