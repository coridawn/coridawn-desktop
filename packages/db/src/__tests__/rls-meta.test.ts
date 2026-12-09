import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDbReachable, createSql, validateDbTarget } from "../index";

const url = process.env.DATABASE_URL;
const dbReachable = await assertTestDbReachable(url);

describe.runIf(dbReachable)("RLS meta-test", () => {
  let sql: ReturnType<typeof createSql>;
  let companyId: string | null = null;
  const userId = `qa-rls-${randomUUID()}`;
  const legalName = `QA RLS ${randomUUID()}`;

  beforeAll(() => {
    validateDbTarget(url);
    sql = createSql(url);
  });

  afterAll(async () => {
    if (!sql) return;
    if (companyId) {
      await sql.begin(async (tx) => {
        await tx`SELECT set_config('app.user_id', ${userId}, true)`;
        await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
        await tx`DELETE FROM membership WHERE company_id = ${companyId}`;
        await tx`DELETE FROM company WHERE id = ${companyId}`;
      });
    }
    await sql.end();
  });

  it("every company table has FORCE RLS and a policy", async () => {
    const tables = await sql`
      SELECT c.relname AS table_name,
             c.relrowsecurity AS row_security,
             c.relforcerowsecurity AS force_row_security,
             EXISTS (
               SELECT 1
               FROM pg_policies p
               WHERE p.schemaname = n.nspname
                 AND p.tablename = c.relname
             ) AS has_policy
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = current_schema()
        AND c.relkind = 'r'
        AND (
          c.relname = 'company'
          OR EXISTS (
            SELECT 1
            FROM pg_attribute a
            WHERE a.attrelid = c.oid
              AND a.attname = 'company_id'
              AND a.attnum > 0
              AND NOT a.attisdropped
          )
        )
      ORDER BY c.relname
    `;

    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      expect(table.row_security, `${table.table_name} has RLS`).toBe(true);
      expect(table.force_row_security, `${table.table_name} forces RLS`).toBe(
        true,
      );
      expect(table.has_policy, `${table.table_name} has a policy`).toBe(true);
    }
  });

  it("the application database role cannot bypass RLS", async () => {
    const [role] = await sql`
      SELECT rolsuper, rolbypassrls
      FROM pg_roles
      WHERE rolname = 'app'
    `;

    expect(role).toMatchObject({ rolsuper: false, rolbypassrls: false });
  });

  it("RLS denies application-role access without tenant context", async () => {
    const [company] = await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${userId}, true)`;
      return tx`
        INSERT INTO company (legal_name, owner_user_id)
        VALUES (${legalName}, ${userId})
        RETURNING id
      `;
    });
    if (!company) throw new Error("Failed to create the RLS test company.");
    companyId = String(company.id);

    await sql.begin(async (tx) => {
      await tx`SET LOCAL ROLE app`;
      const rows = await tx`
        SELECT id FROM company WHERE id = ${companyId}
      `;
      expect(rows).toHaveLength(0);
    });
  });

  it("RLS allows the application role with matching tenant context", async () => {
    if (!companyId) throw new Error("The RLS test company was not created.");
    await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${userId}, true)`;
      await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
      await tx`
        INSERT INTO membership (company_id, user_id, role)
        VALUES (${companyId}, ${userId}, 'owner')
      `;
    });

    await sql.begin(async (tx) => {
      await tx`SET LOCAL ROLE app`;
      await tx`SELECT set_config('app.user_id', ${userId}, true)`;
      await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
      const rows = await tx`
        SELECT id, legal_name FROM company WHERE id = ${companyId}
      `;
      expect(rows).toHaveLength(1);
      expect(rows[0]?.legal_name).toBe(legalName);
    });
  });
});
