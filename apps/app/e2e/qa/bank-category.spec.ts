import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import type { ReportScope } from "@indisoftpro/contracts";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { createDraftVoucher, postVoucher } from "@indisoftpro/kernel";
import { createBankService } from "@indisoftpro/services/bank";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  ensurePhaseThreeElevenEvidenceDirectory,
  resetCompany,
  signInAs,
} from "../support/qa-session";

const client = createSql();
const bank = createBankService();
const statement = [
  "Txn Date;Particulars;UTR;Dr;Cr;Closing Balance",
  "10-04-2026;QA RENT MONTHLY SPACE;QA-CATEGORY-001;50.00;;950.00",
  "11-04-2026;QA RENT MONTHLY SPACE APRIL;QA-CATEGORY-002;25.00;;925.00",
].join("\n");

test("bank categories teach rules, suggest similar lines, and show reconciliation difference", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const owner = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Bank category ${randomUUID()}`,
  });
  const scope: ReportScope = {
    companyId: company.companyId,
    userId: owner.userId,
    period: { key: "custom", from: "2026-04-01", to: "2027-03-31" },
  };
  const categoryName = `QA Rent Expense ${randomUUID()}`;

  try {
    const accounts = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{ id: string; name: string }>(sql`
          SELECT id, name FROM account
          WHERE company_id = ${company.companyId}::uuid
            AND name IN ('Cash', 'Sales Account')`),
    );
    const accountIds = Object.fromEntries(
      accounts.map((account) => [account.name, account.id]),
    );
    expect(accountIds.Cash).toBeTruthy();
    expect(accountIds["Sales Account"]).toBeTruthy();

    const expenseRows = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{ id: string }>(sql`
          INSERT INTO account (company_id, account_group_id, name)
          SELECT ${company.companyId}::uuid, id, ${categoryName}
          FROM account_group
          WHERE company_id = ${company.companyId}::uuid
            AND reserved_key = 'indirect_expenses'
          RETURNING id::text`),
    );
    if (!expenseRows[0]?.id) {
      throw new Error("QA bank expense category fixture was not created.");
    }

    await withTenantTx(client, company.companyId, owner.userId, async (tx) => {
      const journal = await createDraftVoucher(tx, {
        companyId: company.companyId,
        userId: owner.userId,
        voucherType: "journal",
        date: "2026-04-10",
        narration: "QA bank reconciliation opening book balance",
        lines: [
          {
            accountId: accountIds.Cash!,
            debit: "100.00",
            credit: "0.00",
          },
          {
            accountId: accountIds["Sales Account"]!,
            debit: "0.00",
            credit: "100.00",
          },
        ],
      });
      await postVoucher(
        tx,
        company.companyId,
        owner.userId,
        journal.voucher.id,
      );
    });

    const createdBank = await bank.createAccount(scope, {
      name: `QA Category Bank ${randomUUID().slice(0, 8)}`,
      bankName: "QA fixture",
      ledgerAccountId: accountIds.Cash!,
    });

    await page.goto(`${appBaseUrl()}/banking`);
    await page.getByRole("button", { name: "Import statement" }).click();
    await page.locator("#statement-file").setInputFiles({
      name: "qa-bank-category-fixture.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(statement),
    });
    await page.getByRole("button", { name: "Import 2 line(s)" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Imported 2 line(s), skipped 0 duplicate or invalid line(s).",
    );

    await page.reload();
    await expect(
      page.getByRole("row", { name: /QA RENT MONTHLY SPACE APRIL/ }),
    ).toBeVisible();
    const similarLine = page.getByRole("row", {
      name: /QA RENT MONTHLY SPACE APRIL QA-CATEGORY-002/,
    });
    await similarLine.getByRole("button", { name: "Category" }).click();
    const firstDialog = page.getByRole("dialog", {
      name: "What is this line?",
    });
    await expect(firstDialog).toBeVisible();
    await firstDialog.getByRole("combobox").click();
    await page.getByRole("option", { name: categoryName, exact: true }).click();
    await firstDialog.getByRole("button", { name: "Remember it" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Category saved and remembered for similar lines.",
    );

    const originalLine = page.getByRole("row", {
      name: /QA RENT MONTHLY SPACE QA-CATEGORY-001/,
    });
    await originalLine.getByRole("button", { name: "Category" }).click();
    const secondDialog = page.getByRole("dialog", {
      name: "What is this line?",
    });
    await expect(
      secondDialog.getByText(/Similar lines were filed under/),
    ).toContainText(categoryName);
    await secondDialog.getByRole("button", { name: "Just this line" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Category saved for this line.",
    );
    await expect(originalLine).toContainText(categoryName);

    const rows = await bank.listRows(scope, createdBank.id);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.categoryName)).toEqual([
      categoryName,
      categoryName,
    ]);
    expect(rows.map((row) => row.status)).toEqual(["unmatched", "unmatched"]);

    await expect(page.getByText("2 open", { exact: true })).toBeVisible();
    await expect(page.getByText("unmatched", { exact: true })).toHaveCount(2);
    await expect(
      page
        .getByText("Difference", { exact: true })
        .locator("xpath=following-sibling::dd[1]"),
    ).toHaveText("₹825.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeElevenEvidenceDirectory(),
        "bank-categories-reconciliation.png",
      ),
      fullPage: true,
    });
  } finally {
    await resetCompany(company.companyId);
  }
});
