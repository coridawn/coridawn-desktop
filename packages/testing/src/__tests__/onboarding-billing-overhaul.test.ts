import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { authHooks } from "../../../auth/src/hooks";
import { getUserCompanyQuota } from "../../../auth/src/entitlement";
import { createSql } from "@coridawn/db";

const sql = createSql();

describe("onboarding & billing overhaul", () => {
  it("signup hook does NOT auto-create a company", async () => {
    const userId = `test-user-${randomUUID()}`;
    const email = `zero-co-${randomUUID().slice(0, 8)}@example.test`;

    await sql`
      INSERT INTO "user" (id, email, name)
      VALUES (${userId}, ${email}, 'Zero Co Tester')
    `;

    try {
      const afterCreate = authHooks?.user?.create?.after;
      expect(typeof afterCreate).toBe("function");
      if (afterCreate) {
        await afterCreate(
          {
            id: userId,
            email,
            name: "Zero Co Tester",
            emailVerified: false,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          null,
        );
      }

      const companies = await sql.begin(async (tx) => {
        await tx`SELECT set_config('app.user_id', ${userId}, true)`;
        return tx<{ id: string }[]>`
          SELECT id::text AS id FROM company WHERE owner_user_id = ${userId}
        `;
      });

      expect(companies).toHaveLength(0);

      const quota = await getUserCompanyQuota(userId);
      expect(quota.ownedCount).toBe(0);
      expect(quota.canCreateCompany).toBe(true);
    } finally {
      await sql`DELETE FROM "user" WHERE id = ${userId}`;
    }
  });

  it("getUserCompanyQuota excludes demo companies from ownedCount", async () => {
    const userId = `test-demo-q-${randomUUID()}`;
    const email = `demo-q-${randomUUID().slice(0, 8)}@example.test`;
    const demoHandle = `demo-q-${randomUUID().slice(0, 8)}`;

    await sql`
      INSERT INTO "user" (id, email, name)
      VALUES (${userId}, ${email}, 'Demo Quota Tester')
    `;

    try {
      await sql.begin(async (tx) => {
        await tx`SELECT set_config('app.user_id', ${userId}, true)`;
        await tx`
          INSERT INTO company (legal_name, handle, owner_user_id, is_demo, onboarding_completed_at)
          VALUES ('Demo Co', ${demoHandle}, ${userId}, true, NOW())
        `;
      });

      const quota = await getUserCompanyQuota(userId);
      expect(quota.ownedCount).toBe(0);
      expect(quota.demoCount).toBe(1);
      expect(quota.canCreateCompany).toBe(true);
    } finally {
      await sql`DELETE FROM company WHERE owner_user_id = ${userId}`;
      await sql`DELETE FROM "user" WHERE id = ${userId}`;
    }
  });

  it("account_billing_profile enforces user-level RLS isolation", async () => {
    const userA = `test-rls-a-${randomUUID()}`;
    const userB = `test-rls-b-${randomUUID()}`;

    await sql`
      INSERT INTO "user" (id, email, name)
      VALUES
        (${userA}, ${`a-${randomUUID().slice(0, 8)}@example.test`}, 'User A'),
        (${userB}, ${`b-${randomUUID().slice(0, 8)}@example.test`}, 'User B')
    `;

    try {
      await sql.begin(async (tx) => {
        await tx`SELECT set_config('app.user_id', ${userA}, true)`;
        await tx`
          INSERT INTO account_billing_profile (user_id, legal_name, state_code)
          VALUES (${userA}, 'Alpha Billing Co', '27')
        `;
      });

      const rowsForB = await sql.begin(async (tx) => {
        const roles = await tx<{ rolname: string }[]>`
          SELECT rolname FROM pg_roles WHERE rolname IN ('app', 'indisoftpro_app') LIMIT 1
        `;
        if (roles[0]?.rolname) {
          await tx.unsafe(`SET LOCAL ROLE ${roles[0].rolname}`);
        }
        await tx`SELECT set_config('app.user_id', ${userB}, true)`;
        return tx<{ user_id: string }[]>`
          SELECT user_id FROM account_billing_profile
        `;
      });

      expect(rowsForB).toHaveLength(0);
    } finally {
      await sql`DELETE FROM account_billing_profile WHERE user_id IN (${userA}, ${userB})`;
      await sql`DELETE FROM "user" WHERE id IN (${userA}, ${userB})`;
    }
  });
});
