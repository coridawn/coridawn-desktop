import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createSql, withTenantTx, validateDbTarget } from "../index";
import { schema } from "../index";
import type { Sql } from "postgres";

const url = process.env.DATABASE_URL;

describe("tenancy and RLS", () => {
  let sql: ReturnType<typeof createSql>; // superuser (indisoftpro) — setup only
  let appSql: ReturnType<typeof createSql>; // app role — NOSUPERUSER, NOBYPASSRLS, FORCE RLS

  const companyIds: string[] = [];
  const userId = "user-tenancy-1";
  const userIds = ["user-tenancy-1", "user-tenancy-2", "user-tenancy-3"];

  beforeAll(async () => {
    validateDbTarget(url);
    sql = createSql(url);
    // `app` role is created by migration 0005: NOSUPERUSER, NOBYPASSRLS, FORCE RLS.
    const { hostname, port, pathname } = new URL(url!);
    appSql = createSql(`postgres://app:app@${hostname}:${port}${pathname}`);

    // Set user context in a transaction so FORCE RLS policies allow insertion on the same connection
    await sql.begin(async (tx: Sql) => {
      // Create 3 test companies; each belongs to a separate user for real cross-tenant isolation testing.
      const legals = ["Test Co Alpha", "Test Co Beta", "Test Co Gamma"];
      for (let i = 0; i < 3; i++) {
        const u = userIds[i]!;
        await tx`SELECT set_config('app.user_id', ${u}, true)`;
        const [row] = await tx`
          INSERT INTO company (legal_name, owner_user_id) VALUES (${legals[i]!}, ${u}) RETURNING id
        `;
        if (!row) throw new Error("Failed to create test company");
        companyIds.push(String(row.id));
        await tx`
          INSERT INTO membership (company_id, user_id, role, is_active)
          VALUES (${row.id}, ${u}, 'owner', true)
        `;
      }
    });
  });

  afterAll(async () => {
    for (const id of companyIds) {
      await sql`DELETE FROM fiscal_year WHERE company_id = ${id}`;
      await sql`DELETE FROM membership WHERE company_id = ${id}`;
      await sql`DELETE FROM company WHERE id = ${id}`;
    }
    await sql.end();
    await appSql.end();
  });

  it("set_config with is_local=true is transaction-local: reset after commit on same client", async () => {
    const companyId = companyIds[0]!;

    await appSql.begin(async (tx: Sql) => {
      await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
      const [cfg] =
        await tx`SELECT current_setting('app.company_id', true) as company_id`;
      expect(cfg?.company_id ?? null).toBe(companyId);
    });

    // After commit the transaction-local value is gone on the same client.
    const [after] =
      await appSql`SELECT current_setting('app.company_id', true) as company_id`;
    expect(after?.company_id).toBeFalsy();
  });

  it("withTenantTx scopes a drizzle query to the active company", async () => {
    const companyId = companyIds[0]!;

    await withTenantTx(appSql, companyId, userId, async (tx) => {
      const rows = await tx
        .select()
        .from(schema.company)
        .where(eq(schema.company.id, companyId));
      expect(rows).toHaveLength(1);
      expect(rows[0]?.legalName).toBe("Test Co Alpha");
    });
  });

  it("cross-tenant denial: user cannot read another company's data (app role, FORCE RLS)", async () => {
    const myCompany = companyIds[0]!;
    const otherCompany = companyIds[1]!;

    // Under my company's context, my own company is visible.
    await appSql.begin(async (tx: Sql) => {
      await tx`SELECT set_config('app.company_id', ${myCompany}, true)`;
      await tx`SELECT set_config('app.user_id', ${userId}, true)`;
      const rows =
        (await tx`SELECT * FROM company WHERE id = ${myCompany}`) as {
          legal_name: string;
        }[];
      expect(rows).toHaveLength(1);
      expect(rows[0]?.legal_name).toBe("Test Co Alpha");
    });

    // Under my company's context, the other company is NOT visible (default-deny RLS).
    await appSql.begin(async (tx: Sql) => {
      await tx`SELECT set_config('app.company_id', ${myCompany}, true)`;
      await tx`SELECT set_config('app.user_id', ${userId}, true)`;
      const rows = await tx`SELECT * FROM company WHERE id = ${otherCompany}`;
      expect(rows).toHaveLength(0);
    });

    // And fiscal years of the other company are hidden too.
    await appSql.begin(async (tx: Sql) => {
      await tx`SELECT set_config('app.company_id', ${myCompany}, true)`;
      await tx`SELECT set_config('app.user_id', ${userId}, true)`;
      const rows =
        await tx`SELECT * FROM fiscal_year WHERE company_id = ${otherCompany}`;
      expect(rows).toHaveLength(0);
    });
  });

  it("cross-tenant denial under concurrency: 50 parallel transactions across 3 companies, repeated 20 times", async () => {
    const runs = 20;
    const concurrency = 50;

    for (let run = 0; run < runs; run++) {
      await Promise.all(
        Array.from({ length: concurrency }, async (_, i) => {
          const idx = i % companyIds.length;
          const companyId = companyIds[idx]!;
          const u = userIds[idx]!;
          await appSql.begin(async (tx: Sql) => {
            await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
            await tx`SELECT set_config('app.user_id', ${u}, true)`;
            const own =
              await tx`SELECT id FROM company WHERE id = ${companyId}`;
            expect(own).toHaveLength(1);
            expect(own[0]?.id).toBe(companyId);
            const others = companyIds.filter((c) => c !== companyId);
            for (const other of others) {
              const rows = await tx`SELECT id FROM company WHERE id = ${other}`;
              expect(rows).toHaveLength(0);
            }
          });
        }),
      );
    }
  });

  it("tenant context does not leak across transactions on a reused pooled connection", async () => {
    const companyA = companyIds[0]!;
    const companyB = companyIds[1]!;

    // Transaction 1: set context for company A transaction-locally and commit.
    await appSql.begin(async (tx: Sql) => {
      await tx`SELECT set_config('app.company_id', ${companyA}, true)`;
      await tx`SELECT set_config('app.user_id', ${userId}, true)`;
    });

    // Transaction 2 on the SAME client, WITHOUT set_config: context must be reset.
    const [row] =
      await appSql`SELECT current_setting('app.company_id', true) as company_id`;
    expect(row?.company_id).toBeFalsy();

    // Without context, RLS default-deny means company B is invisible.
    const visible = await appSql`SELECT id FROM company WHERE id = ${companyB}`;
    expect(visible).toHaveLength(0);
  });
});
