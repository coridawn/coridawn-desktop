import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, validateDbTarget, withTenantTx, createDb, schema } from "../index";
import { eq } from "drizzle-orm";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("tenancy and RLS", () => {
  let sql: ReturnType<typeof createSql>;
  let db: ReturnType<typeof createDb>;

  beforeAll(() => {
    validateDbTarget(url);
    sql = createSql(url);
    db = createDb(url);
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

  it("cross-tenant denial: user cannot access another company's data", async () => {
    // Create two companies
    const result1 = await sql`INSERT INTO company (legal_name) VALUES ('Test Company A') RETURNING id`;
    const result2 = await sql`INSERT INTO company (legal_name) VALUES ('Test Company B') RETURNING id`;
    const company1 = result1[0];
    const company2 = result2[0];
    if (!company1 || !company2) throw new Error("Failed to create test companies");

    // Create users
    const user1Id = "user-1";
    const user2Id = "user-2";

    await sql`INSERT INTO membership (company_id, user_id, role) VALUES (${company1.id}, ${user1Id}, 'owner')`;
    await sql`INSERT INTO membership (company_id, user_id, role) VALUES (${company2.id}, ${user2Id}, 'owner')`;

    // Create fiscal year for company 1
    await sql`INSERT INTO fiscal_year (company_id, name, start_date, end_date) VALUES (${company1.id}, 'FY 2024-25', '2024-04-01', '2025-03-31')`;

    // Try to access company 1's data as user 2 (should fail due to RLS)
    const result = await withTenantTx(db, company1.id, user2Id, async (tx) => {
      return tx.select().from(schema.fiscalYear).where(eq(schema.fiscalYear.companyId, company1.id));
    });

    // User 2 should not see company 1's fiscal years
    expect(result).toHaveLength(0);
  });

  it("user can access their own company's data", async () => {
    const result = await sql`INSERT INTO company (legal_name) VALUES ('Test Company C') RETURNING id`;
    const company = result[0];
    if (!company) throw new Error("Failed to create test company");

    const userId = "user-3";

    await sql`INSERT INTO membership (company_id, user_id, role) VALUES (${company.id}, ${userId}, 'owner')`;
    await sql`INSERT INTO fiscal_year (company_id, name, start_date, end_date) VALUES (${company.id}, 'FY 2024-25', '2024-04-01', '2025-03-31')`;

    const fiscalYears = await withTenantTx(db, company.id, userId, async (tx) => {
      return tx.select().from(schema.fiscalYear).where(eq(schema.fiscalYear.companyId, company.id));
    });

    // User should see their company's fiscal years
    expect(fiscalYears).toHaveLength(1);
    expect(fiscalYears[0]?.name).toBe("FY 2024-25");
  });

  it("withTenantTx sets app.company_id and app.user_id", async () => {
    const result = await sql`INSERT INTO company (legal_name) VALUES ('Test Company D') RETURNING id`;
    const company = result[0];
    if (!company) throw new Error("Failed to create test company");

    const userId = "user-4";

    await sql`INSERT INTO membership (company_id, user_id, role) VALUES (${company.id}, ${userId}, 'owner')`;

    await withTenantTx(db, company.id, userId, async (_tx) => {
      const configValue = await sql`SELECT current_setting('app.company_id', true) as company_id, current_setting('app.user_id', true) as user_id`;
      expect(configValue[0]?.company_id).toBe(company.id);
      expect(configValue[0]?.user_id).toBe(userId);
    });
  });
});
