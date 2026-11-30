"use server";

import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { auth } from "@indisoftpro/auth";
import { setActiveCompany } from "@indisoftpro/auth/session";
import { createSql, withTenantTx } from "@indisoftpro/db";

const dbSql = createSql();

export type DeleteDemoResult = { ok: true } | { ok: false; error: string };

type MembershipRow = { role: string; company_id: string };

/**
 * Deletes the synthetic demo company and moves the session to another company
 * when the user has one. The `is_demo` check is part of both the lookup and the
 * delete, so a real company can never be removed through this path.
 */
export async function deleteDemoCompany(): Promise<DeleteDemoResult> {
  let session;
  try {
    session = await auth.api.getSession({ headers: await headers() });
  } catch {
    return { ok: false, error: "Sign in again to delete the demo company." };
  }

  const userId = session?.user?.id;
  const companyId = session?.session?.activeCompanyId;
  const token = session?.session?.token;
  if (!userId || !companyId || !token) {
    return { ok: false, error: "Sign in again to delete the demo company." };
  }

  const membership = (await dbSql.begin(async (tx) => {
    await tx`SELECT set_config('app.user_id', ${userId}, true)`;
    return tx`
      SELECT m.role, m.company_id
      FROM membership m
      JOIN company c ON c.id = m.company_id
      WHERE m.company_id = ${companyId} AND m.user_id = ${userId}
        AND m.is_active AND c.is_demo
      LIMIT 1`;
  })) as MembershipRow[];

  const row = membership[0];
  if (!row) {
    return { ok: false, error: "This company is not the demo company." };
  }
  if (row.role !== "owner") {
    return { ok: false, error: "Only the owner can delete the demo company." };
  }

  await withTenantTx(dbSql, companyId, userId, (tx) =>
    tx.execute(sql`DELETE FROM company WHERE id = ${companyId} AND is_demo`),
  );

  const remaining = (await dbSql.begin(async (tx) => {
    await tx`SELECT set_config('app.user_id', ${userId}, true)`;
    return tx`
      SELECT company_id FROM membership
      WHERE user_id = ${userId} AND is_active AND company_id <> ${companyId}
      ORDER BY created_at
      LIMIT 1`;
  })) as MembershipRow[];

  const next = remaining[0];
  if (next) await setActiveCompany(token, next.company_id);

  revalidatePath("/", "layout");
  return { ok: true };
}
