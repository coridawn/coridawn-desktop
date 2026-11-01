import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createDraftVoucher } from "@indisoftpro/kernel";
import { createSql, withTenantTx } from "@indisoftpro/db";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  ensurePhaseThreeThreeEvidenceDirectory,
  resetCompany,
  signInAs,
} from "../support/qa-session";

test("account groups and account create, edit, delete rules", async ({ page }) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Masters ${randomUUID()}`,
  });

  try {
    const seedCounts = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          groups: string;
          system_accounts: string;
          units: string;
          compound_units: string;
          voucher_types: string;
          numbering_series: string;
          fiscal_years: string;
          period_locks: string;
        }>(sql`
          SELECT
            (SELECT COUNT(*)::text FROM account_group
             WHERE company_id = ${company.companyId}::uuid) AS groups,
            (SELECT COUNT(*)::text FROM account
             WHERE company_id = ${company.companyId}::uuid AND is_system) AS system_accounts,
            (SELECT COUNT(*)::text FROM unit
             WHERE company_id = ${company.companyId}::uuid) AS units,
            (SELECT COUNT(*)::text FROM unit
             WHERE company_id = ${company.companyId}::uuid
               AND NOT is_simple AND base_unit = 'Nos' AND conversion = 12) AS compound_units,
            (SELECT COUNT(*)::text FROM voucher_type
             WHERE company_id = ${company.companyId}::uuid) AS voucher_types,
            (SELECT COUNT(*)::text FROM numbering_sequence
             WHERE company_id = ${company.companyId}::uuid) AS numbering_series,
            (SELECT COUNT(*)::text FROM fiscal_year
             WHERE company_id = ${company.companyId}::uuid) AS fiscal_years,
            (SELECT COUNT(*)::text FROM period_lock
             WHERE company_id = ${company.companyId}::uuid) AS period_locks
        `),
    );
    expect(seedCounts[0]).toEqual({
      groups: "28",
      system_accounts: "12",
      units: "8",
      compound_units: "1",
      voucher_types: "8",
      numbering_series: "8",
      fiscal_years: "1",
      period_locks: "0",
    });

    await page.goto(`${appBaseUrl()}/accounts`);
    await expect(
      page.getByRole("heading", { name: "Accounts", exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId("account-group-count")).toHaveText(
      "28 account groups",
    );
    await expect(page.getByTestId("account-group")).toHaveCount(28);
    await expect(page.getByText("Cash", { exact: true })).toBeVisible();
    await expect(page.getByText("Profit & Loss A/c", { exact: true })).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeThreeEvidenceDirectory(),
        "account-groups-and-predefined-accounts.png",
      ),
      fullPage: true,
    });

    const newName = `QA account ${randomUUID()}`;
    const editedName = `${newName} edited`;
    await page.getByRole("button", { name: "Add account" }).click();
    await page.getByLabel("Account name").fill(newName);
    await page.getByRole("combobox").click();
    await page.getByRole("option", { name: "Current Assets" }).click();
    await page.getByRole("button", { name: "Save account" }).click();
    await expect(page.getByText(newName, { exact: true })).toBeVisible();

    await page.getByRole("button", { name: `Edit account ${newName}` }).click();
    await page.getByLabel("Account name").fill(editedName);
    await page.getByRole("button", { name: "Save account" }).click();
    await expect(page.getByText(editedName, { exact: true })).toBeVisible();
    await expect(page.getByText(newName, { exact: true })).toHaveCount(0);

    const editedRows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          id: string;
          account_group_id: string;
          group_name: string;
        }>(sql`
          SELECT a.id, a.account_group_id, g.name AS group_name
          FROM account a
          JOIN account_group g
            ON g.id = a.account_group_id AND g.company_id = a.company_id
          WHERE a.company_id = ${company.companyId}::uuid
            AND a.name = ${editedName}
        `),
    );
    expect(editedRows).toHaveLength(1);
    expect(editedRows[0]?.group_name).toBe("Current Assets");
    if (!editedRows[0]?.id) throw new Error("Edited account was not persisted.");

    await page.getByRole("button", { name: `Delete account ${editedName}` }).click();
    await page.getByRole("button", { name: "Delete account", exact: true }).click();
    await expect(page.getByText(editedName, { exact: true })).toHaveCount(0);

    const usedName = `QA used account ${randomUUID()}`;
    await page.getByRole("button", { name: "Add account" }).click();
    await page.getByLabel("Account name").fill(usedName);
    await page.getByRole("combobox").click();
    await page.getByRole("option", { name: "Current Assets" }).click();
    await page.getByRole("button", { name: "Save account" }).click();
    await expect(page.getByText(usedName, { exact: true })).toBeVisible();

    const voucherAccounts = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ id: string; name: string }>(sql`
          SELECT id, name FROM account
          WHERE company_id = ${company.companyId}::uuid
            AND name IN (${usedName}, 'Cash')
        `),
    );
    const usedAccount = voucherAccounts.find((account) => account.name === usedName);
    const cashAccount = voucherAccounts.find((account) => account.name === "Cash");
    if (!usedAccount || !cashAccount) {
      throw new Error("Could not find the accounts needed for the QA entry.");
    }

    await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        createDraftVoucher(tx, {
          companyId: company.companyId,
          userId: session.userId,
          voucherType: "journal",
          date: "2026-04-15",
          narration: "QA account deletion reference",
          lines: [
            { accountId: usedAccount.id, debit: "1.00", credit: "0.00" },
            { accountId: cashAccount.id, debit: "0.00", credit: "1.00" },
          ],
        }),
    );

    await page.getByRole("button", { name: `Delete account ${usedName}` }).click();
    await page.getByRole("button", { name: "Delete account", exact: true }).click();
    await expect(
      page.getByText("This account is in use or has a balance", { exact: false }),
    ).toBeVisible();
    await expect(page.getByText(usedName, { exact: true })).toBeVisible();

    const persistedUsage = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ accounts: string; voucher_lines: string; audit_rows: string }>(
          sql`
            SELECT
              (SELECT COUNT(*)::text FROM account
               WHERE company_id = ${company.companyId}::uuid
                 AND id = ${usedAccount.id}::uuid) AS accounts,
              (SELECT COUNT(*)::text FROM voucher_line
               WHERE company_id = ${company.companyId}::uuid
                 AND account_id = ${usedAccount.id}::uuid) AS voucher_lines,
              (SELECT COUNT(*)::text FROM audit_log
               WHERE company_id = ${company.companyId}::uuid
                 AND entity_type = 'account') AS audit_rows
          `,
        ),
    );
    expect(persistedUsage[0]).toMatchObject({
      accounts: "1",
      voucher_lines: "1",
      audit_rows: "4",
    });
  } finally {
    await resetCompany(company.companyId);
  }
});
