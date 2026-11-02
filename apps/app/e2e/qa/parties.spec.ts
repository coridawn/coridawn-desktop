import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, withTenantTx } from "@indisoftpro/db";
import {
  createTransactionService,
  type FlowSubmission,
} from "@indisoftpro/services/transactions";
import { ENTRY_FLOWS } from "@indisoftpro/services/transactions/flows";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  ensurePhaseThreeFourEvidenceDirectory,
  resetCompany,
  signInAs,
} from "../support/qa-session";

test("party search, GSTIN validation, credit terms, and reminder drafts", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Parties ${randomUUID()}`,
  });

  try {
    const partyName = `QA party ${randomUUID()}`;
    const otherName = `QA other party ${randomUUID()}`;
    const validGstin = "27AAPFU0939F1ZV";
    const account = await withTenantTx(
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
        const partyRows = await tx.execute<{ id: string }>(sql`
          INSERT INTO account
            (company_id, account_group_id, name, is_party, party_type, gstin,
             state_code, phone, credit_limit, credit_period_days)
          VALUES
            (${company.companyId}::uuid, ${group.id}::uuid, ${partyName},
             true, 'debtor', ${validGstin}, '27', '9876543210', '100.00', 15)
          RETURNING id
        `);
        const otherRows = await tx.execute<{ id: string }>(sql`
          INSERT INTO account
            (company_id, account_group_id, name, is_party, party_type)
          VALUES
            (${company.companyId}::uuid, ${group.id}::uuid, ${otherName},
             true, 'debtor')
          RETURNING id
        `);
        if (!partyRows[0] || !otherRows[0]) {
          throw new Error("The QA party fixtures could not be created.");
        }
        return { id: partyRows[0].id };
      },
    );

    await page.goto(`${appBaseUrl()}/parties`);
    await expect(page.getByRole("link", { name: partyName })).toBeVisible();

    const search = page.getByRole("searchbox", { name: "Search parties" });
    await search.fill("AAPFU0939");
    await search.press("Enter");
    await expect(page.getByRole("link", { name: partyName })).toBeVisible();
    await expect(page.getByText(otherName, { exact: true })).toHaveCount(0);
    await search.fill("9876543210");
    await search.press("Enter");
    await expect(page.getByRole("link", { name: partyName })).toBeVisible();
    await expect(page.getByText(otherName, { exact: true })).toHaveCount(0);

    await page.goto(`${appBaseUrl()}/parties?side=debtor`);
    await page.getByRole("button", { name: `Edit ${partyName}` }).click();
    await page.getByLabel("Email").fill("qa-party@example.test");
    await page.getByLabel("Credit limit").fill("250.50");
    await page.getByLabel("Credit days").fill("30");
    await page.getByRole("button", { name: "Save party" }).click();
    await expect(
      page.getByRole("button", { name: `Edit ${partyName}` }),
    ).toBeVisible();

    const saved = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          gstin: string | null;
          state_code: string | null;
          phone: string | null;
          email: string | null;
          credit_limit: string | null;
          credit_period_days: number | null;
        }>(sql`
          SELECT gstin, state_code, phone, email, credit_limit::text,
                 credit_period_days
          FROM account
          WHERE company_id = ${company.companyId}::uuid
            AND id = ${account.id}::uuid
        `),
    );
    expect(saved[0]).toEqual({
      gstin: validGstin,
      state_code: "27",
      phone: "9876543210",
      email: "qa-party@example.test",
      credit_limit: "250.50",
      credit_period_days: 30,
    });

    await page.getByRole("button", { name: `Edit ${partyName}` }).click();
    await page.getByLabel("Credit limit").fill("-1");
    await page.getByRole("button", { name: "Save party" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "non-negative credit limit",
    );
    await page.getByLabel("Credit limit").fill("250.50");
    await page.getByLabel("Credit days").fill("1.5");
    await page.getByRole("button", { name: "Save party" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "non-negative whole number",
    );
    await page.getByLabel("Credit days").fill("30");
    await page.getByLabel("GSTIN").fill("27AAPFU0939F1ZA");
    await page.getByLabel("GSTIN").press("Tab");
    await expect(page.getByRole("status")).toContainText("checksum mismatch");
    await page.getByRole("button", { name: "Cancel" }).click();

    const unchangedGstin = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ gstin: string | null }>(sql`
          SELECT gstin FROM account
          WHERE company_id = ${company.companyId}::uuid
            AND id = ${account.id}::uuid
        `),
    );
    expect(unchangedGstin[0]?.gstin).toBe(validGstin);

    await page.goto(`${appBaseUrl()}/parties/${account.id}`);
    await page.getByRole("button", { name: "Draft reminder" }).click();
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(
      page.getByText("Payment reminder", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Reminders are saved as drafts and are never sent without your approval.",
      ),
    ).toBeVisible();

    const drafts = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          drafts: string;
          audits: string;
          vouchers: string;
        }>(sql`
          SELECT
            (SELECT COUNT(*)::text FROM message_draft
             WHERE company_id = ${company.companyId}::uuid
               AND party_account_id = ${account.id}::uuid) AS drafts,
            (SELECT COUNT(*)::text FROM audit_log
             WHERE company_id = ${company.companyId}::uuid
               AND entity_type = 'message_draft') AS audits,
            (SELECT COUNT(*)::text FROM voucher
             WHERE company_id = ${company.companyId}::uuid) AS vouchers
        `),
    );
    expect(drafts[0]).toEqual({ drafts: "1", audits: "1", vouchers: "0" });

    await page.screenshot({
      path: resolve(
        ensurePhaseThreeFourEvidenceDirectory(),
        "party-reminder-draft.png",
      ),
      fullPage: true,
    });
  } finally {
    await resetCompany(company.companyId);
  }
});

test("party CSV import creates valid parties and reports invalid rows", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Party Import ${randomUUID()}`,
  });

  try {
    const name = `QA Imported ${randomUUID()}`;
    await page.goto(`${appBaseUrl()}/parties`);
    await page.getByRole("button", { name: "Import CSV/Excel" }).click();
    await page.getByLabel("File").setInputFiles({
      name: "parties.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        [
          "Name,Party Type,GSTIN,Email,Credit Limit,Credit Days",
          `${name},customer,27AAPFU0939F1ZV,imported@example.test,250.50,30`,
          "Invalid GSTIN,debtor,27AAPFU0939F1ZA,,10,15",
          ",supplier,,,,",
        ].join("\r\n"),
      ),
    });
    await expect(page.getByRole("status")).toContainText(
      "Preview: 1 valid party. 2 row(s) need attention.",
    );
    const beforeImport = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ count: string }>(sql`
          SELECT COUNT(*)::text AS count FROM account
          WHERE company_id = ${company.companyId}::uuid AND name = ${name}
        `),
    );
    expect(beforeImport[0]?.count).toBe("0");

    await page.getByRole("button", { name: "Import valid rows" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Imported 1 party. 2 row(s) need attention.",
    );
    const rowErrors = page.getByRole("list", {
      name: "Party import row errors",
    });
    await expect(rowErrors).toContainText(
      "Row 3: GSTIN checksum mismatch: expected 'V', got 'A'",
    );
    await expect(rowErrors).toContainText("Row 4: Enter a party name.");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeFourEvidenceDirectory(),
        "party-import-report.png",
      ),
      fullPage: true,
    });

    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("link", { name })).toBeVisible();

    const imported = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          party_type: string | null;
          gstin: string | null;
          credit_limit: string | null;
          credit_period_days: number | null;
          bill_wise_enabled: boolean;
          invalid_count: string;
          audits: string;
          vouchers: string;
        }>(sql`
          SELECT
            (SELECT party_type FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND name = ${name}) AS party_type,
            (SELECT gstin FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND name = ${name}) AS gstin,
            (SELECT credit_limit::text FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND name = ${name}) AS credit_limit,
            (SELECT credit_period_days FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND name = ${name}) AS credit_period_days,
            (SELECT bill_wise_enabled FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND name = ${name}) AS bill_wise_enabled,
            (SELECT COUNT(*)::text FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND name = 'Invalid GSTIN') AS invalid_count,
            (SELECT COUNT(*)::text FROM audit_log
             WHERE company_id = ${company.companyId}::uuid
               AND entity_type = 'party'
               AND changes->'after'->>'source' = 'import') AS audits,
            (SELECT COUNT(*)::text FROM voucher
             WHERE company_id = ${company.companyId}::uuid) AS vouchers
        `),
    );
    expect(imported[0]).toEqual({
      party_type: "debtor",
      gstin: "27AAPFU0939F1ZV",
      credit_limit: "250.50",
      credit_period_days: 30,
      bill_wise_enabled: true,
      invalid_count: "0",
      audits: "1",
      vouchers: "0",
    });
  } finally {
    await resetCompany(company.companyId);
  }
});

test("money-in flow can settle an imported opening bill", async ({ page }) => {
  assertQaDatabase();
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Opening Bill Settlement ${randomUUID()}`,
  });

  try {
    const partyName = `QA opening debtor ${randomUUID()}`;
    const billName = `OB-${randomUUID()}`;
    const account = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      async (tx) => {
        const inserted = await tx.execute<{ id: string }>(sql`
          INSERT INTO account
            (company_id, account_group_id, name, is_party, party_type,
             opening_balance, opening_balance_type, bill_wise_enabled)
          VALUES
            (${company.companyId}::uuid,
             (SELECT id FROM account_group
              WHERE company_id = ${company.companyId}::uuid
                AND reserved_key = 'sundry_debtors'),
             ${partyName}, true, 'debtor', '1200.00', 'Dr', true)
          RETURNING id
        `);
        const row = inserted[0];
        if (!row)
          throw new Error("The opening-bill party could not be created.");
        await tx.execute(sql`
          INSERT INTO account_balance
            (company_id, account_id, debit_total, credit_total,
             net_balance, net_balance_type)
          VALUES
            (${company.companyId}::uuid, ${row.id}::uuid,
             '1200.00', '0.00', '1200.00', 'Dr')
        `);
        await tx.execute(sql`
          INSERT INTO account_opening_bill
            (company_id, account_id, bill_name, amount, balance_type, due_date)
          VALUES
            (${company.companyId}::uuid, ${row.id}::uuid, ${billName},
             '1200.00', 'Dr', '2026-04-15')
        `);
        return row;
      },
    );

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=money-in`);
    await page.getByLabel("Who paid you?").click();
    await page.getByRole("option", { name: partyName }).click();
    await expect(page.getByText(billName, { exact: true })).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeFourEvidenceDirectory(),
        "opening-bill-settlement.png",
      ),
      fullPage: true,
    });
    await page.getByLabel("Amount").fill("1200.00");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);

    const settlement = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          against_count: string;
          settled: string;
          opening_amount: string;
        }>(sql`
          SELECT
            (SELECT COUNT(*)::text FROM bill_allocation
             WHERE company_id = ${company.companyId}::uuid
               AND account_id = ${account.id}::uuid
               AND bill_name = ${billName}
               AND bill_type = 'against_ref') AS against_count,
            (SELECT COALESCE(SUM(amount), 0)::text FROM bill_allocation
             WHERE company_id = ${company.companyId}::uuid
               AND account_id = ${account.id}::uuid
               AND bill_name = ${billName}
               AND bill_type = 'against_ref') AS settled,
            (SELECT amount::text FROM account_opening_bill
             WHERE company_id = ${company.companyId}::uuid
               AND account_id = ${account.id}::uuid
               AND bill_name = ${billName}) AS opening_amount
        `),
    );
    expect(settlement[0]).toEqual({
      against_count: "1",
      settled: "1200.00",
      opening_amount: "1200.00",
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=money-in`);
    await page.getByLabel("Who paid you?").click();
    await page.getByRole("option", { name: partyName }).click();
    await expect(
      page.getByText("This party has nothing open.", { exact: false }),
    ).toBeVisible();
  } finally {
    await resetCompany(company.companyId);
  }
});

test("duplicate-party merge preserves opening balances, bills, and audit history", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Party Merge ${randomUUID()}`,
  });

  try {
    const keepName = `QA survivor ${randomUUID()}`;
    const duplicateName = `QA duplicate ${randomUUID()}`;
    const accounts = await withTenantTx(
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
        const keepRows = await tx.execute<{ id: string }>(sql`
          INSERT INTO account
            (company_id, account_group_id, name, is_party, party_type,
             opening_balance, opening_balance_type)
          VALUES
            (${company.companyId}::uuid, ${group.id}::uuid, ${keepName},
             true, 'debtor', '300.00', 'Dr')
          RETURNING id
        `);
        const duplicateRows = await tx.execute<{ id: string }>(sql`
          INSERT INTO account
            (company_id, account_group_id, name, is_party, party_type,
             opening_balance, opening_balance_type, email)
          VALUES
            (${company.companyId}::uuid, ${group.id}::uuid, ${duplicateName},
             true, 'debtor', '200.00', 'Dr', 'duplicate@example.test')
          RETURNING id
        `);
        const keep = keepRows[0];
        const duplicate = duplicateRows[0];
        if (!keep || !duplicate) {
          throw new Error("The QA party-merge fixtures could not be created.");
        }
        await tx.execute(sql`
          INSERT INTO account_balance
            (company_id, account_id, debit_total, credit_total,
             net_balance, net_balance_type)
          VALUES
            (${company.companyId}::uuid, ${keep.id}::uuid,
             '300.00', '0.00', '300.00', 'Dr'),
            (${company.companyId}::uuid, ${duplicate.id}::uuid,
             '200.00', '0.00', '200.00', 'Dr')
        `);
        await tx.execute(sql`
          INSERT INTO account_opening_bill
            (company_id, account_id, bill_name, amount, balance_type, due_date)
          VALUES
            (${company.companyId}::uuid, ${keep.id}::uuid, 'KEEP-OPENING',
             '300.00', 'Dr', '2026-03-01'),
            (${company.companyId}::uuid, ${duplicate.id}::uuid, 'DUP-OPENING',
             '200.00', 'Dr', '2026-03-15')
        `);
        await tx.execute(sql`
          INSERT INTO message_draft
            (company_id, party_account_id, channel, body, amount_due, created_by)
          VALUES
            (${company.companyId}::uuid, ${duplicate.id}::uuid, 'email',
             'QA draft retained during merge', '200.00', ${session.userId})
        `);
        return { keepId: keep.id, duplicateId: duplicate.id };
      },
    );

    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2026-04-30" },
    };
    const transactionService = createTransactionService();
    const saleFlow = ENTRY_FLOWS.find((flow) => flow.id === "sale");
    if (!saleFlow) throw new Error("The sale flow is unavailable.");
    const ledgers = await transactionService.listAccounts(scope);
    const salesAccount = ledgers.find(
      (ledger) => ledger.name === "Sales Account",
    );
    const cashAccount = ledgers.find((ledger) => ledger.name === "Cash");
    if (!salesAccount || !cashAccount) {
      throw new Error("The QA company is missing its sales or cash ledger.");
    }
    const sale: FlowSubmission = {
      flow: saleFlow,
      partyAccountId: accounts.keepId,
      cashAccountId: cashAccount.id,
      toAccountId: cashAccount.id,
      date: "2026-04-15",
      narration: "QA party statement entry",
      reference: "QA-PARTY-STMT",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "qa-party-statement",
          accountId: salesAccount.id,
          description: "Statement coverage",
          quantity: "1",
          rate: "300.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    };
    await transactionService.postFlow(scope, sale);

    await page.goto(`${appBaseUrl()}/parties/${accounts.keepId}`);
    await expect(page.getByText("QA party statement entry")).toBeVisible();
    await page.getByRole("button", { name: "Merge duplicate" }).click();
    const dialog = page.getByRole("dialog", { name: "Merge duplicate party" });
    await dialog.getByRole("combobox").click();
    await page.getByRole("option", { name: duplicateName }).click();
    await dialog.getByRole("button", { name: "Preview merge" }).click();
    await expect(dialog).toContainText("Open bills moved: 1");
    await expect(dialog).toContainText("800.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeFourEvidenceDirectory(),
        "party-merge-preview.png",
      ),
      fullPage: true,
    });
    await dialog.getByRole("button", { name: "Confirm merge" }).click();
    await expect(page.getByRole("heading", { name: keepName })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Merge duplicate" }),
    ).toHaveCount(0);
    await expect(page.getByText("QA party statement entry")).toBeVisible();
    await page.getByRole("link", { name: "View statement" }).click();
    await expect(page).toHaveURL(/\/reports\/ledger/);
    const statementUrl = new URL(page.url());
    statementUrl.searchParams.set("period", "custom");
    statementUrl.searchParams.set("from", "2026-04-01");
    statementUrl.searchParams.set("to", "2026-04-30");
    await page.goto(statementUrl.toString());
    await expect(page.getByText("QA party statement entry")).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeFourEvidenceDirectory(),
        "party-statement.png",
      ),
      fullPage: true,
    });

    const merged = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          opening_balance: string;
          opening_balance_type: string;
          email: string | null;
          projection: string;
          moved_bills: string;
          bill_total: string;
          moved_drafts: string;
          removed_party: string;
          audits: string;
        }>(sql`
          SELECT
            (SELECT opening_balance::text FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND id = ${accounts.keepId}::uuid) AS opening_balance,
            (SELECT opening_balance_type FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND id = ${accounts.keepId}::uuid) AS opening_balance_type,
            (SELECT email FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND id = ${accounts.keepId}::uuid) AS email,
            (SELECT net_balance::text FROM account_balance
             WHERE company_id = ${company.companyId}::uuid
               AND account_id = ${accounts.keepId}::uuid) AS projection,
            (SELECT COUNT(*)::text FROM account_opening_bill
             WHERE company_id = ${company.companyId}::uuid
               AND account_id = ${accounts.keepId}::uuid) AS moved_bills,
            (SELECT COUNT(*)::text FROM bill_allocation
             WHERE company_id = ${company.companyId}::uuid
               AND account_id = ${accounts.keepId}::uuid) AS bill_total,
            (SELECT COUNT(*)::text FROM message_draft
             WHERE company_id = ${company.companyId}::uuid
               AND party_account_id = ${accounts.keepId}::uuid) AS moved_drafts,
            (SELECT COUNT(*)::text FROM account
             WHERE company_id = ${company.companyId}::uuid
               AND id = ${accounts.duplicateId}::uuid) AS removed_party,
            (SELECT COUNT(*)::text FROM audit_log
             WHERE company_id = ${company.companyId}::uuid
               AND entity_type = 'party'
               AND entity_id = ${accounts.keepId}
               AND changes->>'removed' = ${accounts.duplicateId}) AS audits
        `),
    );
    expect(merged[0]).toEqual({
      opening_balance: "500.00",
      opening_balance_type: "Dr",
      email: "duplicate@example.test",
      projection: "800.00",
      moved_bills: "2",
      bill_total: "1",
      moved_drafts: "1",
      removed_party: "0",
      audits: "1",
    });
  } finally {
    await resetCompany(company.companyId);
  }
});
