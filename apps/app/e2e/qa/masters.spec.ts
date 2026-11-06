import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createDraftVoucher, postVoucher } from "@indisoftpro/kernel";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  ensurePhaseThreeThreeEvidenceDirectory,
  resetCompany,
  signInAs,
} from "../support/qa-session";

test("account groups and account create, edit, delete rules", async ({
  page,
}) => {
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
          unscoped_numbering_series: string;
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
            (SELECT COUNT(*)::text FROM numbering_sequence
             WHERE company_id = ${company.companyId}::uuid
               AND fiscal_year_id IS NULL) AS unscoped_numbering_series,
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
      unscoped_numbering_series: "0",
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
    await expect(
      page.getByText("Profit & Loss A/c", { exact: true }),
    ).toBeVisible();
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
    if (!editedRows[0]?.id)
      throw new Error("Edited account was not persisted.");

    await page
      .getByRole("button", { name: `Delete account ${editedName}` })
      .click();
    await page
      .getByRole("button", { name: "Delete account", exact: true })
      .click();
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
    const usedAccount = voucherAccounts.find(
      (account) => account.name === usedName,
    );
    const cashAccount = voucherAccounts.find(
      (account) => account.name === "Cash",
    );
    if (!usedAccount || !cashAccount) {
      throw new Error("Could not find the accounts needed for the QA entry.");
    }

    await withTenantTx(createSql(), company.companyId, session.userId, (tx) =>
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

    await page
      .getByRole("button", { name: `Delete account ${usedName}` })
      .click();
    await page
      .getByRole("button", { name: "Delete account", exact: true })
      .click();
    await expect(
      page.getByText("This account is in use or has a balance", {
        exact: false,
      }),
    ).toBeVisible();
    await expect(page.getByText(usedName, { exact: true })).toBeVisible();

    const persistedUsage = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          accounts: string;
          voucher_lines: string;
          audit_rows: string;
        }>(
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

test("opening balance differences are visible and suspense is explicit", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Opening Balance ${randomUUID()}`,
  });

  try {
    await page.goto(`${appBaseUrl()}/accounts`);

    async function addAccount(name: string, groupName: string) {
      await page.getByRole("button", { name: "Add account" }).click();
      await page.getByLabel("Account name").fill(name);
      await page.getByRole("combobox").click();
      await page.getByRole("option", { name: groupName, exact: true }).click();
      await page.getByRole("button", { name: "Save account" }).click();
      await expect(page.getByText(name, { exact: true })).toBeVisible();
    }

    async function setOpeningBalance(
      name: string,
      amount: string,
      type: "Dr" | "Cr",
    ) {
      await page
        .getByRole("button", { name: `Edit opening balance for ${name}` })
        .click();
      await page.getByLabel("Amount").fill(amount);
      await page
        .getByRole("combobox", { name: "Opening balance type" })
        .click();
      await page.getByRole("option", { name: type, exact: true }).click();
      await page.getByRole("button", { name: "Save opening balance" }).click();
    }

    const debitName = `QA opening debit ${randomUUID()}`;
    const creditName = `QA opening credit ${randomUUID()}`;
    await addAccount(debitName, "Current Assets");
    await addAccount(creditName, "Current Liabilities");
    await setOpeningBalance(debitName, "120.00", "Dr");
    await expect(page.getByTestId("opening-balance-difference")).toContainText(
      "₹120.00 Dr",
    );
    await setOpeningBalance(creditName, "100.00", "Cr");
    await expect(page.getByTestId("opening-balance-difference")).toContainText(
      "₹20.00 Dr",
    );

    const beforeSuspense = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          debit_opening: string;
          credit_opening: string;
          suspense_ledgers: string;
          vouchers: string;
        }>(sql`
          SELECT
            (SELECT opening_balance::text FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND name = ${debitName}) AS debit_opening,
            (SELECT opening_balance::text FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND name = ${creditName}) AS credit_opening,
            (SELECT COUNT(*)::text FROM account a
             JOIN account_group g
               ON g.id = a.account_group_id AND g.company_id = a.company_id
             WHERE a.company_id = ${company.companyId}::uuid
               AND g.reserved_key = 'suspense_account'
               AND a.name = 'Opening Balance Suspense') AS suspense_ledgers,
            (SELECT COUNT(*)::text FROM voucher
             WHERE company_id = ${company.companyId}::uuid) AS vouchers
        `),
    );
    expect(beforeSuspense[0]).toEqual({
      debit_opening: "120.00",
      credit_opening: "100.00",
      suspense_ledgers: "0",
      vouchers: "0",
    });

    await page.screenshot({
      path: resolve(
        ensurePhaseThreeThreeEvidenceDirectory(),
        "opening-balance-difference.png",
      ),
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Review suspense adjustment" })
      .click();
    await expect(
      page.getByText("Record opening difference to suspense?", {
        exact: true,
      }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Record to suspense" }).click();
    await expect(page.getByTestId("opening-balance-balanced")).toBeVisible();
    await expect(
      page.getByRole("cell", {
        name: "Opening Balance Suspense",
        exact: true,
      }),
    ).toBeVisible();

    const afterSuspense = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          suspense_opening: string;
          suspense_type: string;
          suspense_debit_total: string;
          suspense_credit_total: string;
          debit_account_balance: string;
          credit_account_balance: string;
          opening_debits: string;
          opening_credits: string;
          suspense_audits: string;
          vouchers: string;
        }>(sql`
          SELECT
            (SELECT a.opening_balance::text FROM account a
             JOIN account_group g ON g.id = a.account_group_id
             WHERE a.company_id = ${company.companyId}::uuid
               AND g.reserved_key = 'suspense_account'
               AND a.name = 'Opening Balance Suspense') AS suspense_opening,
            (SELECT a.opening_balance_type FROM account a
             JOIN account_group g ON g.id = a.account_group_id
             WHERE a.company_id = ${company.companyId}::uuid
               AND g.reserved_key = 'suspense_account'
               AND a.name = 'Opening Balance Suspense') AS suspense_type,
            (SELECT ab.debit_total::text FROM account_balance ab
             JOIN account a ON a.id = ab.account_id
             JOIN account_group g ON g.id = a.account_group_id
             WHERE ab.company_id = ${company.companyId}::uuid
               AND g.reserved_key = 'suspense_account'
               AND a.name = 'Opening Balance Suspense') AS suspense_debit_total,
            (SELECT ab.credit_total::text FROM account_balance ab
             JOIN account a ON a.id = ab.account_id
             JOIN account_group g ON g.id = a.account_group_id
             WHERE ab.company_id = ${company.companyId}::uuid
               AND g.reserved_key = 'suspense_account'
               AND a.name = 'Opening Balance Suspense') AS suspense_credit_total,
            (SELECT ab.net_balance::text FROM account_balance ab
             JOIN account a ON a.id = ab.account_id
             WHERE ab.company_id = ${company.companyId}::uuid
               AND a.name = ${debitName}) AS debit_account_balance,
            (SELECT ab.net_balance::text FROM account_balance ab
             JOIN account a ON a.id = ab.account_id
             WHERE ab.company_id = ${company.companyId}::uuid
               AND a.name = ${creditName}) AS credit_account_balance,
            (SELECT SUM(opening_balance)::text FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND opening_balance_type = 'Dr') AS opening_debits,
            (SELECT SUM(opening_balance)::text FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND opening_balance_type = 'Cr') AS opening_credits,
            (SELECT COUNT(*)::text FROM audit_log
             WHERE company_id = ${company.companyId}::uuid
               AND action = 'adjust_opening_balance'
               AND entity_type = 'account') AS suspense_audits,
            (SELECT COUNT(*)::text FROM voucher
             WHERE company_id = ${company.companyId}::uuid) AS vouchers
        `),
    );
    expect(afterSuspense[0]).toEqual({
      suspense_opening: "20.00",
      suspense_type: "Cr",
      suspense_debit_total: "0.00",
      suspense_credit_total: "20.00",
      debit_account_balance: "120.00",
      credit_account_balance: "100.00",
      opening_debits: "120.00",
      opening_credits: "120.00",
      suspense_audits: "1",
      vouchers: "0",
    });
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeThreeEvidenceDirectory(),
        "opening-balance-suspense.png",
      ),
      fullPage: true,
    });
  } finally {
    await resetCompany(company.companyId);
  }
});

test("merging accounts preserves opening and posted balances", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Account Merge ${randomUUID()}`,
  });

  try {
    await page.goto(`${appBaseUrl()}/accounts`);

    async function addAccount(name: string, groupName: string) {
      await page.getByRole("button", { name: "Add account" }).click();
      await page.getByLabel("Account name").fill(name);
      await page.getByRole("combobox").click();
      await page.getByRole("option", { name: groupName, exact: true }).click();
      await page.getByRole("button", { name: "Save account" }).click();
      await expect(page.getByText(name, { exact: true })).toBeVisible();
    }

    const keepName = `QA keep ${randomUUID()}`;
    const mergeName = `QA merge ${randomUUID()}`;
    const offsetName = `QA opening offset ${randomUUID()}`;
    await addAccount(keepName, "Current Assets");
    await addAccount(mergeName, "Current Assets");
    await addAccount(offsetName, "Current Liabilities");

    const accounts = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ id: string; name: string }>(sql`
          SELECT id, name FROM account
          WHERE company_id = ${company.companyId}::uuid
            AND name IN (${keepName}, ${mergeName}, ${offsetName}, 'Cash')
        `),
    );
    const keep = accounts.find((account) => account.name === keepName);
    const merge = accounts.find((account) => account.name === mergeName);
    const offset = accounts.find((account) => account.name === offsetName);
    const cash = accounts.find((account) => account.name === "Cash");
    if (!keep || !merge || !offset || !cash) {
      throw new Error("The accounts needed for the merge test were not found.");
    }

    await withTenantTx(createSql(), company.companyId, session.userId, (tx) =>
      tx.execute(sql`
        UPDATE account
        SET opening_balance = CASE id
              WHEN ${keep.id}::uuid THEN '10.00'::numeric
              WHEN ${merge.id}::uuid THEN '25.00'::numeric
              ELSE '35.00'::numeric
            END,
            opening_balance_type = CASE id
              WHEN ${offset.id}::uuid THEN 'Cr'
              ELSE 'Dr'
            END
        WHERE company_id = ${company.companyId}::uuid
          AND id IN (${keep.id}::uuid, ${merge.id}::uuid, ${offset.id}::uuid)
      `),
    );
    await withTenantTx(createSql(), company.companyId, session.userId, (tx) =>
      tx.execute(sql`
        INSERT INTO account_balance (
          company_id, account_id, debit_total, credit_total,
          net_balance, net_balance_type
        )
        SELECT
          company_id,
          id,
          CASE WHEN opening_balance_type = 'Dr'
            THEN opening_balance ELSE 0 END,
          CASE WHEN opening_balance_type = 'Cr'
            THEN opening_balance ELSE 0 END,
          opening_balance,
          opening_balance_type
        FROM account
        WHERE company_id = ${company.companyId}::uuid
          AND id IN (${keep.id}::uuid, ${merge.id}::uuid, ${offset.id}::uuid)
        ON CONFLICT (company_id, account_id)
        DO UPDATE SET
          debit_total = EXCLUDED.debit_total,
          credit_total = EXCLUDED.credit_total,
          net_balance = EXCLUDED.net_balance,
          net_balance_type = EXCLUDED.net_balance_type
      `),
    );

    const postingEntries: Array<{ accountId: string; amount: string }> = [
      { accountId: merge.id, amount: "50.00" },
      { accountId: keep.id, amount: "30.00" },
    ];
    for (const { accountId, amount } of postingEntries) {
      await withTenantTx(
        createSql(),
        company.companyId,
        session.userId,
        async (tx) => {
          const draft = await createDraftVoucher(tx, {
            companyId: company.companyId,
            userId: session.userId,
            voucherType: "journal",
            date: "2026-04-15",
            narration: "QA merge balance preservation",
            lines: [
              { accountId, debit: amount, credit: "0.00" },
              { accountId: cash.id, debit: "0.00", credit: amount },
            ],
          });
          await postVoucher(
            tx,
            company.companyId,
            session.userId,
            draft.voucher.id,
          );
        },
      );
    }

    const totalsBefore = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ debit_total: string; credit_total: string }>(sql`
          SELECT
            SUM(COALESCE(ab.debit_total, 0))::text AS debit_total,
            SUM(COALESCE(ab.credit_total, 0))::text AS credit_total
          FROM account a
          LEFT JOIN account_balance ab
            ON ab.company_id = a.company_id AND ab.account_id = a.id
          WHERE a.company_id = ${company.companyId}::uuid
        `),
    );
    expect(totalsBefore[0]).toEqual({
      debit_total: "115.00",
      credit_total: "115.00",
    });

    await page
      .getByRole("button", { name: `Merge account ${mergeName}` })
      .click();
    const keepSelect = page.getByRole("combobox", { name: "Keep account" });
    await keepSelect.click();
    await page.getByRole("option", { name: keepName, exact: true }).click();
    await page.getByRole("button", { name: "Merge accounts" }).click();
    await expect(page.getByText(mergeName, { exact: true })).toHaveCount(0);
    await expect(page.getByText(keepName, { exact: true })).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeThreeEvidenceDirectory(),
        "account-merge-preserves-balances.png",
      ),
      fullPage: true,
    });

    const merged = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          removed_accounts: string;
          source_lines: string;
          keeper_lines: string;
          opening_balance: string;
          opening_type: string;
          debit_total: string;
          credit_total: string;
          source_balance_rows: string;
          audit_rows: string;
        }>(sql`
          SELECT
            (SELECT COUNT(*)::text FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND id = ${merge.id}::uuid) AS removed_accounts,
            (SELECT COUNT(*)::text FROM voucher_line
             WHERE company_id = ${company.companyId}::uuid
               AND account_id = ${merge.id}::uuid) AS source_lines,
            (SELECT COUNT(*)::text FROM voucher_line
             WHERE company_id = ${company.companyId}::uuid
               AND account_id = ${keep.id}::uuid) AS keeper_lines,
            (SELECT opening_balance::text FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND id = ${keep.id}::uuid) AS opening_balance,
            (SELECT opening_balance_type FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND id = ${keep.id}::uuid) AS opening_type,
            (SELECT debit_total::text FROM account_balance
             WHERE company_id = ${company.companyId}::uuid
               AND account_id = ${keep.id}::uuid) AS debit_total,
            (SELECT credit_total::text FROM account_balance
             WHERE company_id = ${company.companyId}::uuid
               AND account_id = ${keep.id}::uuid) AS credit_total,
            (SELECT COUNT(*)::text FROM account_balance
             WHERE company_id = ${company.companyId}::uuid
               AND account_id = ${merge.id}::uuid) AS source_balance_rows,
            (SELECT COUNT(*)::text FROM audit_log
             WHERE company_id = ${company.companyId}::uuid
               AND action = 'merge'
               AND entity_type = 'account'
               AND entity_id = ${keep.id}) AS audit_rows
        `),
    );
    expect(merged[0]).toEqual({
      removed_accounts: "0",
      source_lines: "0",
      keeper_lines: "2",
      opening_balance: "35.00",
      opening_type: "Dr",
      debit_total: "115.00",
      credit_total: "0.00",
      source_balance_rows: "0",
      audit_rows: "1",
    });
    const totalsAfter = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ debit_total: string; credit_total: string }>(sql`
          SELECT
            SUM(COALESCE(ab.debit_total, 0))::text AS debit_total,
            SUM(COALESCE(ab.credit_total, 0))::text AS credit_total
          FROM account a
          LEFT JOIN account_balance ab
            ON ab.company_id = a.company_id AND ab.account_id = a.id
          WHERE a.company_id = ${company.companyId}::uuid
        `),
    );
    expect(totalsAfter).toEqual(totalsBefore);
    expect(totalsAfter[0]?.debit_total).toBe(totalsAfter[0]?.credit_total);
  } finally {
    await resetCompany(company.companyId);
  }
});

test("numbering continues legacy history and restarts in a new fiscal year", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA FY Numbering ${randomUUID()}`,
  });

  try {
    const accounts = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ id: string }>(sql`
          SELECT id FROM account
          WHERE company_id = ${company.companyId}::uuid AND is_system
          ORDER BY name
          LIMIT 2
        `),
    );
    const debitAccount = accounts[0];
    const creditAccount = accounts[1];
    if (!debitAccount || !creditAccount) {
      throw new Error("The fresh company does not have two system accounts.");
    }
    const debitAccountId = debitAccount.id;
    const creditAccountId = creditAccount.id;

    const firstYear = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ id: string }>(sql`
          SELECT id FROM fiscal_year
          WHERE company_id = ${company.companyId}::uuid
            AND start_date = '2026-04-01'
            AND end_date = '2027-03-31'
        `),
    );
    if (!firstYear[0]) {
      throw new Error("The fresh company is missing its initial fiscal year.");
    }
    const firstYearId = firstYear[0].id;

    const secondYear = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx
          .insert(schema.fiscalYear)
          .values({
            companyId: company.companyId,
            name: "FY 2027-28",
            startDate: "2027-04-01",
            endDate: "2028-03-31",
          })
          .returning({ id: schema.fiscalYear.id }),
    );
    if (!secondYear[0]) {
      throw new Error("The second fiscal year fixture was not created.");
    }
    const secondYearId = secondYear[0].id;

    await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      async (tx) => {
        await tx.execute(sql`
          UPDATE numbering_sequence
          SET fiscal_year_id = NULL, current_value = 99
          WHERE company_id = ${company.companyId}::uuid
            AND voucher_type = 'journal'
            AND fiscal_year_id = ${firstYearId}::uuid
        `);
        await tx.execute(sql`
          INSERT INTO voucher (
            company_id, voucher_type, voucher_number, date, status, created_by
          ) VALUES (
            ${company.companyId}::uuid, 'journal', 'JNL/0007',
            '2026-04-01', 'posted', ${session.userId}
          )
        `);
      },
    );

    async function postJournal(date: string, narration: string) {
      return withTenantTx(
        createSql(),
        company.companyId,
        session.userId,
        async (tx) => {
          const draft = await createDraftVoucher(tx, {
            companyId: company.companyId,
            userId: session.userId,
            voucherType: "journal",
            date,
            narration,
            lines: [
              { accountId: debitAccountId, debit: "1.00", credit: "0.00" },
              { accountId: creditAccountId, debit: "0.00", credit: "1.00" },
            ],
          });
          return postVoucher(
            tx,
            company.companyId,
            session.userId,
            draft.voucher.id,
          );
        },
      );
    }

    const first = await postJournal("2026-04-15", "First FY journal");
    const second = await postJournal("2026-05-15", "Second FY journal");
    const nextYear = await postJournal("2027-04-15", "Next FY journal");
    expect(first.voucherNumber).toBe("JNL/0008");
    expect(second.voucherNumber).toBe("JNL/0009");
    expect(nextYear.voucherNumber).toBe("JNL/0001");

    const yearSequences = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          fiscal_year_id: string;
          current_value: number;
        }>(sql`
          SELECT fiscal_year_id, current_value
          FROM numbering_sequence
          WHERE company_id = ${company.companyId}::uuid
            AND voucher_type = 'journal'
            AND fiscal_year_id IS NOT NULL
          ORDER BY fiscal_year_id
        `),
    );
    expect(yearSequences).toHaveLength(2);
    expect(yearSequences).toEqual(
      expect.arrayContaining([
        { fiscal_year_id: firstYearId, current_value: 9 },
        { fiscal_year_id: secondYearId, current_value: 1 },
      ]),
    );

    await page.goto(`${appBaseUrl()}/vouchers/${nextYear.id}`);
    await expect(
      page.getByRole("heading", { name: "JNL/0001", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeThreeEvidenceDirectory(),
        "numbering-by-fiscal-year.png",
      ),
      fullPage: true,
    });
  } finally {
    await resetCompany(company.companyId);
  }
});

test("books settings create non-overlapping financial years", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA FY Settings ${randomUUID()}`,
  });

  try {
    await page.goto(`${appBaseUrl()}/settings/books`);
    await expect(
      page.getByRole("heading", { name: "Settings - Books & periods" }),
    ).toBeVisible();
    await expect(page.getByText("FY 2026-27", { exact: true })).toBeVisible();

    await page.getByLabel("Name", { exact: true }).fill("QA FY 2027-28");
    await page.getByLabel("Start date").fill("2027-04-01");
    await page.getByLabel("End date").fill("2028-03-31");
    await page.getByRole("button", { name: "Create financial year" }).click();
    await expect(
      page.getByText("QA FY 2027-28", { exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeThreeEvidenceDirectory(),
        "fiscal-year-settings.png",
      ),
      fullPage: true,
    });

    const savedYears = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          name: string;
          start_date: string;
          end_date: string;
        }>(sql`
          SELECT name, start_date, end_date
          FROM fiscal_year
          WHERE company_id = ${company.companyId}::uuid
          ORDER BY start_date
        `),
    );
    expect(savedYears).toEqual([
      {
        name: "FY 2026-27",
        start_date: "2026-04-01",
        end_date: "2027-03-31",
      },
      {
        name: "QA FY 2027-28",
        start_date: "2027-04-01",
        end_date: "2028-03-31",
      },
    ]);
    const auditRows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ count: string }>(sql`
          SELECT COUNT(*)::text AS count
          FROM audit_log
          WHERE company_id = ${company.companyId}::uuid
            AND entity_type = 'fiscal_year'
            AND action = 'create'
            AND entity_id = (
              SELECT id::text FROM fiscal_year
              WHERE company_id = ${company.companyId}::uuid
                AND name = 'QA FY 2027-28'
            )
        `),
    );
    expect(auditRows[0]?.count).toBe("1");

    await page.getByLabel("Name", { exact: true }).fill("Overlapping period");
    await page.getByLabel("Start date").fill("2027-03-01");
    await page.getByLabel("End date").fill("2028-03-31");
    await page.getByRole("button", { name: "Create financial year" }).click();
    await expect(
      page.getByText("The financial-year dates overlap an existing year.", {
        exact: true,
      }),
    ).toBeVisible();
    const yearCount = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ count: string }>(sql`
          SELECT COUNT(*)::text AS count
          FROM fiscal_year
          WHERE company_id = ${company.companyId}::uuid
        `),
    );
    expect(yearCount[0]?.count).toBe("2");
  } finally {
    await resetCompany(company.companyId);
  }
});

test("closing and reopening a financial year controls posting", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA FY Close ${randomUUID()}`,
  });

  try {
    const accounts = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ id: string }>(sql`
          SELECT id FROM account
          WHERE company_id = ${company.companyId}::uuid AND is_system
          ORDER BY name
          LIMIT 2
        `),
    );
    const debitAccount = accounts[0];
    const creditAccount = accounts[1];
    if (!debitAccount || !creditAccount) {
      throw new Error("The fresh company does not have two system accounts.");
    }

    const draft = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        createDraftVoucher(tx, {
          companyId: company.companyId,
          userId: session.userId,
          voucherType: "journal",
          date: "2026-05-01",
          narration: "QA closed financial year",
          lines: [
            { accountId: debitAccount.id, debit: "1.00", credit: "0.00" },
            { accountId: creditAccount.id, debit: "0.00", credit: "1.00" },
          ],
        }),
    );

    await page.goto(`${appBaseUrl()}/settings/books`);
    const yearRow = page.getByRole("row", { name: /FY 2026-27/ });
    await yearRow.getByRole("button", { name: "Close FY 2026-27" }).click();
    await expect(
      page.getByText(
        "FY 2026-27 will be locked against new drafts, edits, and posting. No closing entries or balance carry-forward will be generated.",
        { exact: true },
      ),
    ).toBeVisible();
    await page.getByRole("button", { name: "Close financial year" }).click();
    await expect(yearRow).toContainText("Closed");
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeThreeEvidenceDirectory(),
        "fiscal-year-close-reopen.png",
      ),
      fullPage: true,
    });

    const closedYear = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ is_closed: boolean; audit_rows: string }>(sql`
          SELECT fy.is_closed,
            (SELECT COUNT(*)::text FROM audit_log al
             WHERE al.company_id = fy.company_id
               AND al.entity_type = 'fiscal_year'
               AND al.entity_id = fy.id::text
               AND al.action = 'update') AS audit_rows
          FROM fiscal_year fy
          WHERE fy.company_id = ${company.companyId}::uuid
            AND fy.name = 'FY 2026-27'
        `),
    );
    expect(closedYear[0]).toEqual({ is_closed: true, audit_rows: "1" });

    await page.goto(`${appBaseUrl()}/vouchers/${draft.voucher.id}`);
    await page.getByRole("button", { name: "Preview & Post (Alt+A)" }).click();
    await page.getByRole("button", { name: "Post to Books" }).click();
    await expect(
      page.getByText("Financial year FY 2026-27 is closed", { exact: true }),
    ).toBeVisible();

    const blockedState = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ status: string; current_value: number }>(sql`
          SELECT v.status, ns.current_value
          FROM voucher v
          JOIN fiscal_year fy
            ON fy.company_id = v.company_id
            AND v.date BETWEEN fy.start_date AND fy.end_date
          JOIN numbering_sequence ns
            ON ns.company_id = v.company_id
            AND ns.voucher_type = v.voucher_type
            AND ns.fiscal_year_id = fy.id
          WHERE v.company_id = ${company.companyId}::uuid
            AND v.id = ${draft.voucher.id}::uuid
        `),
    );
    expect(blockedState[0]).toEqual({ status: "draft", current_value: 0 });

    await page.goto(`${appBaseUrl()}/settings/books`);
    const closedRow = page.getByRole("row", { name: /FY 2026-27/ });
    await closedRow.getByRole("button", { name: "Reopen FY 2026-27" }).click();
    await page.getByRole("button", { name: "Reopen financial year" }).click();
    await expect(closedRow).toContainText("Open");

    const reopenedPost = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        postVoucher(tx, company.companyId, session.userId, draft.voucher.id),
    );
    expect(reopenedPost.status).toBe("posted");
    const postedState = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          status: string;
          is_closed: boolean;
          audit_rows: string;
        }>(sql`
          SELECT v.status, fy.is_closed,
            (SELECT COUNT(*)::text FROM audit_log al
             WHERE al.company_id = v.company_id
               AND al.entity_type = 'fiscal_year'
               AND al.entity_id = fy.id::text
               AND al.action = 'update') AS audit_rows
          FROM voucher v
          JOIN fiscal_year fy
            ON fy.company_id = v.company_id
            AND v.date BETWEEN fy.start_date AND fy.end_date
          WHERE v.company_id = ${company.companyId}::uuid
            AND v.id = ${draft.voucher.id}::uuid
        `),
    );
    expect(postedState[0]).toEqual({
      status: "posted",
      is_closed: false,
      audit_rows: "2",
    });
  } finally {
    await resetCompany(company.companyId);
  }
});

test("period locks block draft edits and posting", async ({ page }) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Period Lock ${randomUUID()}`,
  });

  try {
    const accounts = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ id: string }>(sql`
          SELECT id FROM account
          WHERE company_id = ${company.companyId}::uuid AND is_system
          ORDER BY name
          LIMIT 2
        `),
    );
    const debitAccount = accounts[0];
    const creditAccount = accounts[1];
    if (!debitAccount || !creditAccount) {
      throw new Error("The fresh company does not have two system accounts.");
    }

    const draft = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        createDraftVoucher(tx, {
          companyId: company.companyId,
          userId: session.userId,
          voucherType: "journal",
          date: "2026-05-01",
          narration: "QA period lock",
          lines: [
            { accountId: debitAccount.id, debit: "1.00", credit: "0.00" },
            { accountId: creditAccount.id, debit: "0.00", credit: "1.00" },
          ],
        }),
    );
    await withTenantTx(createSql(), company.companyId, session.userId, (tx) =>
      tx.insert(schema.periodLock).values({
        companyId: company.companyId,
        lockedUptoDate: "2026-04-30",
      }),
    );

    await page.goto(`${appBaseUrl()}/vouchers/${draft.voucher.id}`);
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("Editing Draft Voucher")).toBeVisible();
    const dateInput = page.locator('input[type="date"]').first();
    await dateInput.fill("2026-04-15");
    await dateInput.press("Tab");
    await expect(dateInput).toHaveValue("2026-04-15");
    await page.waitForFunction(() => {
      const saved = localStorage.getItem("draft:voucher:journal");
      return saved !== null && JSON.parse(saved).date === "2026-04-15";
    });
    await page.getByRole("button", { name: "Save Draft (Ctrl+S)" }).click();
    const lockMessage =
      "Transaction date 2026-04-15 falls within locked period up to 2026-04-30";
    await expect(page.getByText(lockMessage, { exact: true })).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeThreeEvidenceDirectory(),
        "period-lock-edit-blocked.png",
      ),
      fullPage: true,
    });

    await page.getByRole("button", { name: "Preview & Post (Alt+A)" }).click();
    await page.getByRole("button", { name: "Post to Books" }).click();
    await expect(page.getByText(lockMessage, { exact: true })).toBeVisible();

    const finalState = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          status: string;
          voucher_number: string;
          voucher_date: string;
          current_value: number;
        }>(sql`
          SELECT v.status, v.voucher_number, v.date AS voucher_date, ns.current_value
          FROM voucher v
          JOIN numbering_sequence ns
            ON ns.company_id = v.company_id AND ns.voucher_type = v.voucher_type
          WHERE v.company_id = ${company.companyId}::uuid
            AND v.id = ${draft.voucher.id}::uuid
        `),
    );
    expect(finalState[0]).toMatchObject({
      status: "draft",
      voucher_number: "DRAFT",
      voucher_date: "2026-05-01",
      current_value: 0,
    });
  } finally {
    await resetCompany(company.companyId);
  }
});
