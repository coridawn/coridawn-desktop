import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, validateDbTarget } from "../index";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("RLS meta-test", () => {
  let sql: ReturnType<typeof createSql>;

  beforeAll(() => {
    validateDbTarget(url);
    sql = createSql(url);
  });

  beforeAll(async () => {
    // Clean up test data
    await sql`DELETE FROM audit_log WHERE company_id IN (SELECT id FROM company WHERE legal_name LIKE 'Test%')`;
    await sql`DELETE FROM fiscal_year WHERE company_id IN (SELECT id FROM company WHERE legal_name LIKE 'Test%')`;
    await sql`DELETE FROM membership WHERE company_id IN (SELECT id FROM company WHERE legal_name LIKE 'Test%')`;
    await sql`DELETE FROM company WHERE legal_name LIKE 'Test%'`;
  });

  afterAll(async () => {
    await sql.end();
  });

  it("RLS is enabled on all company tables", async () => {
    const tables = ["company", "membership", "fiscal_year", "audit_log"];

    for (const table of tables) {
      const [row] = await sql`
        SELECT relrowsecurity
        FROM pg_class
        WHERE relname = ${table}
      `;
      expect(row?.relrowsecurity).toBe(true);
    }
  });

  it("RLS policies exist for all company tables", async () => {
    const tables = ["company", "membership", "fiscal_year", "audit_log"];

    for (const table of tables) {
      const rows = await sql`
        SELECT policyname
        FROM pg_policies
        WHERE tablename = ${table}
      `;
      expect(rows.length).toBeGreaterThan(0);
    }
  });

  it("RLS blocks direct access without tenant context", async () => {
    // Create a company
    const result = await sql`INSERT INTO company (legal_name) VALUES ('Test Company E') RETURNING id`;
    const company = result[0];
    if (!company) throw new Error("Failed to create test company");

    // Try to query without setting app.user_id - should return empty due to RLS
    const rows = await sql`SELECT * FROM company WHERE id = ${company.id}`;
    expect(rows).toHaveLength(0);

    // Clean up
    await sql`DELETE FROM company WHERE id = ${company.id}`;
  });

  it("RLS allows access with proper tenant context", async () => {
    // Create a company and membership
    const result = await sql`INSERT INTO company (legal_name) VALUES ('Test Company F') RETURNING id`;
    const company = result[0];
    if (!company) throw new Error("Failed to create test company");

    const userId = "user-5";
    await sql`INSERT INTO membership (company_id, user_id, role) VALUES (${company.id}, ${userId}, 'owner')`;

    // Set tenant context and query
    await sql`SELECT set_config('app.user_id', ${userId}, true)`;
    const rows = await sql`SELECT * FROM company WHERE id = ${company.id}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.legal_name).toBe("Test Company F");

    // Clean up
    await sql`DELETE FROM membership WHERE company_id = ${company.id}`;
    await sql`DELETE FROM company WHERE id = ${company.id}`;
  });
});
