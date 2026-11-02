import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { createStockMasters } from "@indisoftpro/services/stock";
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

test("stock item names render as text and item search treats SQL syntax literally", async ({
  page,
}) => {
  assertQaDatabase();
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Item Injection ${randomUUID()}`,
  });
  const xssName = `<img src=x onerror=window.__qaItemXss=1> QA ${randomUUID()}`;
  const victimName = `QA item victim ${randomUUID()}`;
  const unitSymbol = `Q${randomUUID().slice(0, 6)}`;
  const unitName = `QA injection unit ${randomUUID()}`;
  const groupName = `QA injection group ${randomUUID()}`;
  const scope = {
    companyId: company.companyId,
    userId: session.userId,
    period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
  };

  try {
    const masters = createStockMasters();
    await masters.createUnit(scope, {
      name: unitName,
      symbol: unitSymbol,
      isSimple: true,
    });
    await masters.createStockGroup(scope, { name: groupName });

    await page.goto(`${appBaseUrl()}/items`);
    for (const itemName of [xssName, victimName]) {
      await page.getByRole("button", { name: "New item" }).click();
      const dialog = page.getByRole("dialog", { name: "New item" });
      await dialog.getByLabel("Item name").fill(itemName);
      await dialog.getByLabel("Group").click();
      await page.getByRole("option", { name: groupName }).click();
      await dialog.getByLabel("Unit").click();
      await page.getByRole("option", { name: unitSymbol }).click();
      await dialog.getByRole("button", { name: "Add item" }).click();
      await expect(page.getByRole("link", { name: itemName })).toBeVisible();
    }

    await page.getByRole("textbox", { name: "Search items" }).fill("' OR 1=1 --");
    await expect(page.getByRole("link", { name: xssName })).toHaveCount(0);
    await expect(page.getByRole("link", { name: victimName })).toHaveCount(0);

    await page.getByRole("textbox", { name: "Search items" }).fill("");
    await expect(page.getByRole("link", { name: xssName })).toBeVisible();
    await expect(page.locator("img[onerror]")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => (window as Window & { __qaItemXss?: number }).__qaItemXss,
      ),
    ).toBeUndefined();
  } finally {
    await resetCompany(company.companyId);
  }
});
