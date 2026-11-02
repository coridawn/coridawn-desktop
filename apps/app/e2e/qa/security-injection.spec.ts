import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, withTenantTx } from "@indisoftpro/db";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "../support/qa-session";

test("party names render as text and search treats SQL syntax literally", async ({
  page,
}) => {
  assertQaDatabase();
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Injection ${randomUUID()}`,
  });
  const xssName = `<img src=x onerror=window.__qaXss=1> QA ${randomUUID()}`;
  const victimName = `QA victim ${randomUUID()}`;
  const injection = `' OR 1=1 --`;

  try {
    await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      async (tx) => {
        const groups = await tx.execute<{ id: string }>(sql`
          SELECT id FROM account_group
          WHERE company_id = ${company.companyId}::uuid
            AND reserved_key = 'sundry_debtors'
          LIMIT 1
        `);
        const group = groups[0];
        if (!group) throw new Error("The Tally debtor group is unavailable.");

        await tx.execute(sql`
          INSERT INTO account
            (company_id, account_group_id, name, is_party, party_type)
          VALUES
            (${company.companyId}::uuid, ${group.id}::uuid, ${xssName}, true, 'debtor'),
            (${company.companyId}::uuid, ${group.id}::uuid, ${victimName}, true, 'debtor')
        `);
      },
    );

    await page.goto(`${appBaseUrl()}/parties`);
    await expect(page.getByRole("link", { name: xssName })).toBeVisible();
    await expect(page.locator("img[onerror]")).toHaveCount(0);
    expect(await page.evaluate(() => (window as Window & { __qaXss?: number }).__qaXss))
      .toBeUndefined();

    await page.goto(`${appBaseUrl()}/parties?q=${encodeURIComponent(injection)}`);
    await expect(page.getByRole("heading", { name: "Parties" })).toBeVisible();
    await expect(page.getByRole("link", { name: victimName })).toHaveCount(0);
  } finally {
    await resetCompany(company.companyId);
  }
});
