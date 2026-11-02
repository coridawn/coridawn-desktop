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
  "10-04-2026;NEFT ACME CORP QA BANK-001;QA-BANK-001;;125.00;10125.00",
  "10-04-2026;NEFT ACME CORP QA BANK-001;QA-BANK-001;;125.00;10125.00",
  "31/02/2026;Summary total;;;;10125.00",
].join("\n");

test("imports and matches a statement line, then unmatches it when its voucher is reversed", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const owner = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Bank import ${randomUUID()}`,
  });
  const scope: ReportScope = {
    companyId: company.companyId,
    userId: owner.userId,
    period: { key: "custom", from: "2026-04-01", to: "2027-03-31" },
  };
  const reference = "QA-BANK-001";

  try {
    const accounts = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{ id: string; name: string }>(sql`
          SELECT id::text, name FROM account
          WHERE company_id = ${company.companyId}::uuid
            AND name IN ('Cash', 'Sales Account')`),
    );
    const accountIds = Object.fromEntries(
      accounts.map((account) => [account.name, account.id]),
    );
    expect(accountIds.Cash).toBeTruthy();
    expect(accountIds["Sales Account"]).toBeTruthy();

    const partyRows = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{ id: string }>(sql`
          INSERT INTO account (
            company_id, account_group_id, name, is_party, party_type
          )
          SELECT ${company.companyId}::uuid, id, 'QA Bank Customer', true, 'debtor'
          FROM account_group
          WHERE company_id = ${company.companyId}::uuid
            AND reserved_key = 'sundry_debtors'
          RETURNING id::text`),
    );
    const partyId = partyRows[0]?.id;
    if (!partyId) throw new Error("QA bank customer fixture was not created.");

    const invoiceNumber = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      async (tx) => {
        const created = await createDraftVoucher(tx, {
          companyId: company.companyId,
          userId: owner.userId,
          voucherType: "sales",
          date: "2026-04-10",
          partyName: "QA Bank Customer",
          lines: [
            {
              accountId: partyId,
              debit: "125.00",
              credit: "0.00",
              isParty: true,
            },
            {
              accountId: accountIds["Sales Account"]!,
              debit: "0.00",
              credit: "125.00",
            },
          ],
        });
        await postVoucher(
          tx,
          company.companyId,
          owner.userId,
          created.voucher.id,
        );
        const posted = await tx.execute<{ voucherNumber: string }>(sql`
          SELECT voucher_number AS "voucherNumber" FROM voucher
          WHERE company_id = ${company.companyId}::uuid
            AND id = ${created.voucher.id}::uuid`);
        const number = posted[0]?.voucherNumber;
        if (!number) throw new Error("Posted QA bank invoice has no number.");
        return number;
      },
    );

    const createdBank = await bank.createAccount(scope, {
      name: `QA Bank ${randomUUID().slice(0, 8)}`,
      bankName: "QA fixture",
      ledgerAccountId: accountIds.Cash!,
    });
    const bankAccountId = createdBank.id;

    await page.goto(`${appBaseUrl()}/banking`);
    await page.getByRole("button", { name: "Import statement" }).click();
    await page.locator("#statement-file").setInputFiles({
      name: "qa-bank-fixture.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(statement),
    });
    await expect(page.getByText("Line 4:", { exact: false })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Import 1 line(s)" }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Import 1 line(s)" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Imported 1 line(s), skipped 0 duplicate or invalid line(s).",
    );

    const savedMapping = await bank.getMapping(scope, bankAccountId);
    expect(savedMapping).toMatchObject({
      date: "Txn Date",
      description: "Particulars",
      reference: "UTR",
      debit: "Dr",
      credit: "Cr",
      balance: "Closing Balance",
    });

    const row = (await bank.listRows(scope, bankAccountId)).find(
      (entry) => entry.reference === reference,
    );
    expect(row).toMatchObject({
      txnDate: "2026-04-10",
      debit: "0.00",
      credit: "125.00",
      status: "unmatched",
    });
    if (!row) throw new Error("Imported statement line was not found.");

    await page.getByRole("button", { name: "Match" }).click();
    const matchDialog = page.getByRole("dialog");
    await expect(matchDialog.getByText(invoiceNumber)).toBeVisible();
    await expect(matchDialog.getByText("Same amount")).toBeVisible();
    await matchDialog.getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByRole("status")).toContainText(
      `Matched to ${invoiceNumber}. A draft entry is ready for you to check.`,
    );
    await expect(page.getByText("matched", { exact: true })).toBeVisible();

    const draftMatch = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{
          id: string;
          status: string;
          voucher_type: string;
          debit: string;
          credit: string;
          matched_invoice: string;
        }>(sql`
          SELECT v.id::text, v.status, v.voucher_type,
                 bank_line.debit::text, bank_line.credit::text,
                 invoice.voucher_number AS matched_invoice
          FROM bank_statement_row r
          JOIN voucher v ON v.id = r.voucher_id
          JOIN voucher_line bank_line
            ON bank_line.company_id = v.company_id
           AND bank_line.voucher_id = v.id
           AND bank_line.account_id = ${accountIds.Cash}::uuid
          JOIN bank_match m
            ON m.company_id = r.company_id AND m.row_id = r.id
           AND m.state = 'confirmed'
          JOIN voucher invoice ON invoice.id = m.voucher_id
          WHERE r.id = ${row.id}::uuid`),
    );
    expect(draftMatch).toEqual([
      {
        id: expect.any(String),
        status: "draft",
        voucher_type: "receipt",
        debit: "125.00",
        credit: "0.00",
        matched_invoice: invoiceNumber,
      },
    ]);

    const evidenceDir = ensurePhaseThreeElevenEvidenceDirectory();
    await page.screenshot({
      path: resolve(evidenceDir, "bank-import-match-draft.png"),
      fullPage: true,
    });

    await page.reload();
    await page.getByRole("button", { name: "Import statement" }).click();
    await page.locator("#statement-file").setInputFiles({
      name: "qa-bank-fixture.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(statement),
    });
    await page.getByRole("button", { name: "Import 1 line(s)" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Imported 0 line(s), skipped 1 duplicate or invalid line(s).",
    );
    expect(await bank.listRows(scope, bankAccountId)).toHaveLength(1);

    const receiptId = draftMatch[0]?.id;
    if (!receiptId) throw new Error("Bank match draft receipt was not found.");
    await withTenantTx(client, company.companyId, owner.userId, (tx) =>
      postVoucher(tx, company.companyId, owner.userId, receiptId),
    );
    await page.goto(`${appBaseUrl()}/vouchers/${receiptId}`);
    await page.getByRole("button", { name: "Cancel this entry" }).click();
    await page.getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(page.getByText("reversed", { exact: true })).toBeVisible();

    const releasedMatch = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{
          row_status: string;
          row_voucher_id: string | null;
          match_state: string;
        }>(sql`
          SELECT r.status AS row_status, r.voucher_id::text AS row_voucher_id,
                 m.state AS match_state
          FROM bank_statement_row r
          JOIN bank_match m ON m.company_id = r.company_id AND m.row_id = r.id
          WHERE r.id = ${row.id}::uuid`),
    );
    expect(releasedMatch).toEqual([
      {
        row_status: "unmatched",
        row_voucher_id: null,
        match_state: "reversed",
      },
    ]);
    await page.goto(`${appBaseUrl()}/banking`);
    await expect(page.getByRole("button", { name: "Match" })).toBeVisible();
    await page.screenshot({
      path: resolve(evidenceDir, "bank-import-match-reversed.png"),
      fullPage: true,
    });
  } finally {
    await resetCompany(company.companyId);
  }
});
