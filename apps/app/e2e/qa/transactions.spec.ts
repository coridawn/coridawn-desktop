import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { createTransactionService } from "@indisoftpro/services/transactions";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  ensurePhaseThreeSixEvidenceDirectory,
  resetCompany,
  signInAs,
} from "../support/qa-session";

test("credit sale enforces invoice reference and allows partial bill settlements", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Transactions ${randomUUID()}`,
  });

  try {
    const partyName = `QA sale customer ${randomUUID()}`;
    const invoiceNumber = `QA-${randomUUID().slice(0, 8)}`;
    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
    };
    const service = createTransactionService();
    const party = await service.createParty(scope, {
      name: partyName,
      partyType: "debtor",
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    await page.getByLabel("Who did you sell to?").click();
    await page.getByRole("option", { name: partyName }).click();
    await page.getByLabel("Date").fill("2026-04-10");

    const saleLine = page.getByRole("table").getByRole("row").nth(1);
    await saleLine.getByRole("textbox").nth(0).fill("Consulting");
    await saleLine.getByRole("textbox").nth(1).fill("2");
    await saleLine.getByRole("textbox").nth(2).fill("125");
    await expect(
      page
        .getByText("Total", { exact: true })
        .locator("..")
        .getByText("₹250.00", { exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(
      page.getByRole("alert").filter({
        hasText: "Enter an invoice number so you can settle it later.",
      }),
    ).toBeVisible();
    await page.getByLabel("Invoice no.").fill(invoiceNumber);
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
    const saleVoucherId = page.url().split("/").at(-1);
    if (!saleVoucherId) throw new Error("The posted sale has no voucher id.");

    const saleRows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          status: string;
          reference_no: string | null;
          total_amount: string;
          party_debit: string;
          income_credit: string;
          line_count: string;
        }>(sql`
          SELECT v.status, v.reference_no, v.total_amount::text,
                 (SELECT COALESCE(SUM(vl.debit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id
                    AND vl.voucher_id = v.id
                    AND vl.account_id = ${party.id}::uuid) AS party_debit,
                 (SELECT COALESCE(SUM(vl.credit), 0)::text
                  FROM voucher_line vl
                    JOIN account a ON a.id = vl.account_id
                    JOIN account_group g ON g.id = a.account_group_id
                  WHERE vl.company_id = v.company_id
                    AND vl.voucher_id = v.id
                    AND g.nature = 'income') AS income_credit,
                 (SELECT COUNT(*)::text FROM voucher_line vl
                  WHERE vl.company_id = v.company_id
                    AND vl.voucher_id = v.id) AS line_count
          FROM voucher v
          WHERE v.company_id = ${company.companyId}::uuid
            AND v.id = ${saleVoucherId}::uuid
        `),
    );
    expect(saleRows[0]).toEqual({
      status: "posted",
      reference_no: invoiceNumber,
      total_amount: "250.00",
      party_debit: "250.00",
      income_credit: "250.00",
      line_count: "2",
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=money-in`);
    await page.getByLabel("Who paid you?").click();
    await page.getByRole("option", { name: partyName }).click();
    await expect(page.getByText("Loading this party's open bills…")).toBeHidden(
      { timeout: 15_000 },
    );
    const billRow = page.getByRole("row").filter({ hasText: invoiceNumber });
    await expect(billRow).toContainText("250");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSixEvidenceDirectory(),
        "sale-open-bill.png",
      ),
      fullPage: true,
    });
    await page.getByLabel("Amount").fill("300");
    await billRow.getByRole("textbox").fill("300");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(
      page.getByRole("alert").filter({
        hasText: `"${invoiceNumber}" has only 250.00 outstanding, so 300.00 cannot be settled against it.`,
      }),
    ).toBeVisible();

    const beforeSettlement = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ count: string }>(sql`
          SELECT COUNT(*)::text AS count FROM voucher
          WHERE company_id = ${company.companyId}::uuid
            AND voucher_type = 'receipt' AND status = 'posted'
        `),
    );
    expect(beforeSettlement[0]?.count).toBe("0");

    await page.getByLabel("Amount").fill("100");
    await billRow.getByRole("textbox").fill("100");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
    const receiptVoucherId = page.url().split("/").at(-1);
    if (!receiptVoucherId) throw new Error("The receipt has no voucher id.");

    const allocations = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ amount: string; bill_type: string }>(sql`
          SELECT ba.amount::text, ba.bill_type
          FROM bill_allocation ba
          WHERE ba.company_id = ${company.companyId}::uuid
            AND ba.voucher_id = ${receiptVoucherId}::uuid
            AND ba.account_id = ${party.id}::uuid
            AND ba.bill_name = ${invoiceNumber}
        `),
    );
    expect(allocations).toEqual([
      { amount: "100.00", bill_type: "against_ref" },
    ]);

    const openAfterPartial = await service.listOpenBills(scope, party.id);
    expect(openAfterPartial).toEqual([
      expect.objectContaining({
        billName: invoiceNumber,
        billed: "250.00",
        settled: "100.00",
        outstanding: "150.00",
      }),
    ]);

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=money-in`);
    await page.getByLabel("Who paid you?").click();
    await page.getByRole("option", { name: partyName }).click();
    await expect(page.getByText("Loading this party's open bills…")).toBeHidden(
      { timeout: 15_000 },
    );
    const remainingBill = page
      .getByRole("row")
      .filter({ hasText: invoiceNumber });
    await expect(remainingBill).toContainText("150");
    await page.getByLabel("Amount").fill("150");
    await remainingBill.getByRole("textbox").fill("150");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=money-in`);
    await page.getByLabel("Who paid you?").click();
    await page.getByRole("option", { name: partyName }).click();
    await expect(page.getByText("Loading this party's open bills…")).toBeHidden(
      { timeout: 15_000 },
    );
    await expect(
      page.getByText("This party has nothing open.", { exact: false }),
    ).toBeVisible();
    await expect(
      page.getByText("Money in", { exact: true }).first(),
    ).toBeVisible();

    const finalOpenBills = await service.listOpenBills(scope, party.id);
    expect(finalOpenBills).toEqual([]);
  } finally {
    await resetCompany(company.companyId);
  }
});

test("supplier purchase creates a payable bill that Money Out can partially settle", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Purchase ${randomUUID()}`,
  });

  try {
    const supplierName = `QA purchase supplier ${randomUUID()}`;
    const billNumber = `SUP-${randomUUID().slice(0, 8)}`;
    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
    };
    const service = createTransactionService();
    const supplier = await service.createParty(scope, {
      name: supplierName,
      partyType: "creditor",
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=purchase`);
    await page.getByLabel("Who did you buy from?").click();
    await page.getByRole("option", { name: supplierName }).click();
    await page.getByLabel("Date").fill("2026-04-10");

    const purchaseLine = page.getByRole("table").getByRole("row").nth(1);
    await purchaseLine.getByRole("textbox").nth(0).fill("Office supplies");
    await purchaseLine.getByRole("textbox").nth(1).fill("3");
    await purchaseLine.getByRole("textbox").nth(2).fill("125");
    await expect(
      page
        .getByText("Total", { exact: true })
        .locator("..")
        .getByText("₹375.00", { exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(
      page.getByRole("alert").filter({
        hasText: "Enter the supplier's bill number so you can settle it later.",
      }),
    ).toBeVisible();
    await page.getByLabel("Supplier bill no.").fill(billNumber);
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
    const purchaseVoucherId = page.url().split("/").at(-1);
    if (!purchaseVoucherId)
      throw new Error("The posted purchase has no voucher id.");

    const purchaseRows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          status: string;
          voucher_type: string;
          reference_no: string | null;
          total_amount: string;
          party_credit: string;
          expense_debit: string;
          line_count: string;
        }>(sql`
          SELECT v.status, v.voucher_type, v.reference_no, v.total_amount::text,
                 (SELECT COALESCE(SUM(vl.credit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id
                    AND vl.voucher_id = v.id
                    AND vl.account_id = ${supplier.id}::uuid) AS party_credit,
                 (SELECT COALESCE(SUM(vl.debit), 0)::text
                  FROM voucher_line vl
                    JOIN account a ON a.id = vl.account_id
                    JOIN account_group g ON g.id = a.account_group_id
                  WHERE vl.company_id = v.company_id
                    AND vl.voucher_id = v.id
                    AND g.nature = 'expense') AS expense_debit,
                 (SELECT COUNT(*)::text FROM voucher_line vl
                  WHERE vl.company_id = v.company_id
                    AND vl.voucher_id = v.id) AS line_count
          FROM voucher v
          WHERE v.company_id = ${company.companyId}::uuid
            AND v.id = ${purchaseVoucherId}::uuid
        `),
    );
    expect(purchaseRows[0]).toEqual({
      status: "posted",
      voucher_type: "purchase",
      reference_no: billNumber,
      total_amount: "375.00",
      party_credit: "375.00",
      expense_debit: "375.00",
      line_count: "2",
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=money-out`);
    await page.getByLabel("Who did you pay?").click();
    await page.getByRole("option", { name: supplierName }).click();
    await expect(page.getByText("Loading this party's open bills…")).toBeHidden(
      { timeout: 15_000 },
    );
    const billRow = page.getByRole("row").filter({ hasText: billNumber });
    await expect(billRow).toContainText("375");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSixEvidenceDirectory(),
        "purchase-open-bill.png",
      ),
      fullPage: true,
    });
    await page.getByLabel("Amount").fill("125");
    await billRow.getByRole("textbox").fill("125");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
    const paymentVoucherId = page.url().split("/").at(-1);
    if (!paymentVoucherId) throw new Error("The payment has no voucher id.");

    const allocations = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ amount: string; bill_type: string }>(sql`
          SELECT ba.amount::text, ba.bill_type
          FROM bill_allocation ba
          WHERE ba.company_id = ${company.companyId}::uuid
            AND ba.voucher_id = ${paymentVoucherId}::uuid
            AND ba.account_id = ${supplier.id}::uuid
            AND ba.bill_name = ${billNumber}
        `),
    );
    expect(allocations).toEqual([
      { amount: "125.00", bill_type: "against_ref" },
    ]);

    await expect(service.listOpenBills(scope, supplier.id)).resolves.toEqual([
      expect.objectContaining({
        billName: billNumber,
        billed: "375.00",
        settled: "125.00",
        outstanding: "250.00",
      }),
    ]);
  } finally {
    await resetCompany(company.companyId);
  }
});

test("adjustment blocks an unbalanced draft and posts a balanced journal", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Adjustment ${randomUUID()}`,
  });

  try {
    await page.goto(`${appBaseUrl()}/vouchers/new?flow=adjustment`);
    await page.getByLabel("Date").fill("2026-04-10");

    const journalRows = page.getByRole("table").getByRole("row");
    const debitRow = journalRows.nth(1);
    const creditRow = journalRows.nth(2);
    await debitRow.getByRole("textbox").nth(0).fill("125");
    await expect(
      page.getByText("Must balance before posting", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Post entry" }),
    ).toBeDisabled();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSixEvidenceDirectory(),
        "adjustment-unbalanced.png",
      ),
      fullPage: true,
    });

    const beforePost = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ count: string }>(sql`
          SELECT COUNT(*)::text AS count FROM voucher
          WHERE company_id = ${company.companyId}::uuid
            AND voucher_type = 'journal' AND status = 'posted'
        `),
    );
    expect(beforePost[0]?.count).toBe("0");

    await creditRow.getByRole("textbox").nth(1).fill("125");
    await expect(page.getByText("Balanced", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
    const voucherId = page.url().split("/").at(-1);
    if (!voucherId) throw new Error("The posted adjustment has no voucher id.");

    const posted = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          status: string;
          voucher_type: string;
          debit_total: string;
          credit_total: string;
          line_count: string;
        }>(sql`
          SELECT v.status, v.voucher_type,
                 (SELECT COALESCE(SUM(vl.debit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id
                    AND vl.voucher_id = v.id) AS debit_total,
                 (SELECT COALESCE(SUM(vl.credit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id
                    AND vl.voucher_id = v.id) AS credit_total,
                 (SELECT COUNT(*)::text FROM voucher_line vl
                  WHERE vl.company_id = v.company_id
                    AND vl.voucher_id = v.id) AS line_count
          FROM voucher v
          WHERE v.company_id = ${company.companyId}::uuid
            AND v.id = ${voucherId}::uuid
        `),
    );
    expect(posted[0]).toEqual({
      status: "posted",
      voucher_type: "journal",
      debit_total: "125.00",
      credit_total: "125.00",
      line_count: "2",
    });
  } finally {
    await resetCompany(company.companyId);
  }
});

test("cash transfer rejects the same source and destination account", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Transfer ${randomUUID()}`,
  });

  try {
    await page.goto(`${appBaseUrl()}/vouchers/new?flow=transfer`);
    await page.getByLabel("Date").fill("2026-04-10");
    await page.getByLabel("From account").click();
    await page.getByRole("option", { name: "Cash", exact: true }).click();
    await page.getByLabel("To account").click();
    await page.getByRole("option", { name: "Cash", exact: true }).click();
    await page.getByLabel("Amount to move").fill("50");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSixEvidenceDirectory(),
        "transfer-same-account.png",
      ),
      fullPage: true,
    });
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(
      page.getByRole("alert").filter({
        hasText: "Pick two different accounts for a transfer.",
      }),
    ).toBeVisible();

    const postedTransfers = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ count: string }>(sql`
          SELECT COUNT(*)::text AS count FROM voucher
          WHERE company_id = ${company.companyId}::uuid
            AND voucher_type = 'contra' AND status = 'posted'
        `),
    );
    expect(postedTransfers[0]?.count).toBe("0");
  } finally {
    await resetCompany(company.companyId);
  }
});

test("Money In advance and Money Out on-account payments keep explicit bill types", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Settlements ${randomUUID()}`,
  });

  try {
    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
    };
    const service = createTransactionService();
    const customer = await service.createParty(scope, {
      name: `QA advance customer ${randomUUID()}`,
      partyType: "debtor",
    });
    const supplier = await service.createParty(scope, {
      name: `QA on-account supplier ${randomUUID()}`,
      partyType: "creditor",
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=money-in`);
    await page.getByLabel("Who paid you?").click();
    await page.getByRole("option", { name: customer.name }).click();
    await expect(page.getByText("Loading this party's open bills…")).toBeHidden(
      { timeout: 15_000 },
    );
    await expect(
      page.getByText("This party has nothing open.", { exact: false }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Advance", exact: true }).click();
    await page.getByLabel("Amount").fill("75");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSixEvidenceDirectory(),
        "money-in-advance.png",
      ),
      fullPage: true,
    });
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
    const receiptId = page.url().split("/").at(-1);
    if (!receiptId) throw new Error("The advance receipt has no voucher id.");

    const advanceRows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          voucher_type: string;
          bill_type: string;
          bill_name: string;
          amount: string;
        }>(sql`
          SELECT v.voucher_type, ba.bill_type, ba.bill_name, ba.amount::text AS amount
          FROM voucher v
          JOIN bill_allocation ba
            ON ba.company_id = v.company_id AND ba.voucher_id = v.id
          WHERE v.company_id = ${company.companyId}::uuid
            AND v.id = ${receiptId}::uuid
            AND ba.account_id = ${customer.id}::uuid
        `),
    );
    expect(advanceRows).toEqual([
      {
        voucher_type: "receipt",
        bill_type: "advance",
        bill_name: "ADVANCE",
        amount: "75.00",
      },
    ]);

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=money-out`);
    await page.getByLabel("Who did you pay?").click();
    await page.getByRole("option", { name: supplier.name }).click();
    await expect(page.getByText("Loading this party's open bills…")).toBeHidden(
      { timeout: 15_000 },
    );
    await expect(
      page.getByText("This party has nothing open.", { exact: false }),
    ).toBeVisible();
    await page.getByRole("button", { name: "On account", exact: true }).click();
    await page.getByLabel("Amount").fill("40");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSixEvidenceDirectory(),
        "money-out-on-account.png",
      ),
      fullPage: true,
    });
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
    const paymentId = page.url().split("/").at(-1);
    if (!paymentId)
      throw new Error("The on-account payment has no voucher id.");

    const onAccountRows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          voucher_type: string;
          bill_type: string;
          bill_name: string;
          amount: string;
        }>(sql`
          SELECT v.voucher_type, ba.bill_type, ba.bill_name, ba.amount::text AS amount
          FROM voucher v
          JOIN bill_allocation ba
            ON ba.company_id = v.company_id AND ba.voucher_id = v.id
          WHERE v.company_id = ${company.companyId}::uuid
            AND v.id = ${paymentId}::uuid
            AND ba.account_id = ${supplier.id}::uuid
        `),
    );
    expect(onAccountRows).toEqual([
      {
        voucher_type: "payment",
        bill_type: "on_account",
        bill_name: "ON ACCOUNT",
        amount: "40.00",
      },
    ]);
  } finally {
    await resetCompany(company.companyId);
  }
});

test("saved credit-sale draft survives a lost post response and retry", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Voucher Draft ${randomUUID()}`,
  });

  try {
    const partyName = `QA draft customer ${randomUUID()}`;
    const invoiceNumber = `DRAFT-${randomUUID().slice(0, 8)}`;
    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
    };
    const service = createTransactionService();
    const party = await service.createParty(scope, {
      name: partyName,
      partyType: "debtor",
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    await page.getByLabel("Who did you sell to?").click();
    await page.getByRole("option", { name: partyName }).click();
    await page.getByLabel("Date").fill("2026-04-10");
    await page.getByLabel("Invoice no.").fill(invoiceNumber);

    const saleLine = page.getByRole("table").getByRole("row").nth(1);
    await saleLine.getByRole("textbox").nth(0).fill("Draft service");
    await saleLine.getByRole("textbox").nth(1).fill("2");
    await saleLine.getByRole("textbox").nth(2).fill("100");
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved", { exact: true })).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSixEvidenceDirectory(),
        "draft-before-post.png",
      ),
      fullPage: true,
    });

    const savedDrafts = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          id: string;
          status: string;
          voucher_number: string;
          total_amount: string;
        }>(sql`
          SELECT id, status, voucher_number, total_amount::text
          FROM voucher
          WHERE company_id = ${company.companyId}::uuid
            AND reference_no = ${invoiceNumber}
        `),
    );
    expect(savedDrafts).toHaveLength(1);
    expect(savedDrafts[0]).toMatchObject({
      status: "draft",
      total_amount: "200.00",
    });
    const draftId = savedDrafts[0]!.id;

    await saleLine.getByRole("textbox").nth(2).fill("150");
    await page.waitForTimeout(600);
    let actionRequests = 0;
    let postActionResponseStatus: number | undefined;
    let replayRequest:
      | { url: string; headers: Record<string, string>; body: Buffer }
      | undefined;
    await page.route("**/*", async (route) => {
      const request = route.request();
      if (request.method() !== "POST" || !request.headers()["next-action"]) {
        await route.continue();
        return;
      }

      actionRequests += 1;
      if (actionRequests !== 2) {
        await route.continue();
        return;
      }

      const body = request.postDataBuffer();
      if (!body) throw new Error("Post server action had no request body.");
      replayRequest = {
        url: request.url(),
        headers: await request.allHeaders(),
        body,
      };
      const response = await route.fetch();
      postActionResponseStatus = response.status();
      await route.abort("failed");
    });

    await page.getByRole("button", { name: "Post entry" }).click();
    await expect
      .poll(() => postActionResponseStatus, { timeout: 15_000 })
      .toBe(200);
    await page.unroute("**/*");
    expect(actionRequests).toBe(2);
    if (!replayRequest) {
      throw new Error("The posted server-action request was not captured.");
    }

    const replayHeaders = Object.fromEntries(
      Object.entries(replayRequest.headers).filter(
        ([name]) =>
          !["host", "content-length", "connection", "accept-encoding"].includes(
            name.toLowerCase(),
          ),
      ),
    );
    const replayResponse = await page.request.post(replayRequest.url, {
      headers: replayHeaders,
      data: replayRequest.body,
    });
    expect(replayResponse.status()).toBe(200);

    const retryState = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          id: string;
          status: string;
          voucher_number: string;
          total_amount: string;
          party_debit: string;
        }>(sql`
          SELECT v.id, v.status, v.voucher_number, v.total_amount::text,
                 (SELECT COALESCE(SUM(vl.debit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id
                    AND vl.voucher_id = v.id
                    AND vl.account_id = ${party.id}::uuid) AS party_debit
          FROM voucher v
          WHERE v.company_id = ${company.companyId}::uuid
            AND v.reference_no = ${invoiceNumber}
        `),
    );
    expect(retryState).toHaveLength(1);
    expect(retryState[0]).toMatchObject({
      id: draftId,
      status: "posted",
      total_amount: "300.00",
      party_debit: "300.00",
    });
    expect(retryState[0]?.voucher_number).toBeTruthy();

    await page.goto(`${appBaseUrl()}/vouchers/${draftId}`);
    await expect(page).toHaveURL(new RegExp(`/vouchers/${draftId}$`));

    const posted = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          id: string;
          status: string;
          voucher_number: string;
          total_amount: string;
          party_debit: string;
        }>(sql`
          SELECT v.id, v.status, v.voucher_number, v.total_amount::text,
                 (SELECT COALESCE(SUM(vl.debit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id
                    AND vl.voucher_id = v.id
                    AND vl.account_id = ${party.id}::uuid) AS party_debit
          FROM voucher v
          WHERE v.company_id = ${company.companyId}::uuid
            AND v.reference_no = ${invoiceNumber}
        `),
    );
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({
      id: draftId,
      status: "posted",
      total_amount: "300.00",
      party_debit: "300.00",
    });
    expect(posted[0]?.voucher_number).toBeTruthy();
  } finally {
    await resetCompany(company.companyId);
  }
});

test("cancelling a posted sale reverses its lines and links the reversal", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Voucher Reversal ${randomUUID()}`,
  });

  try {
    const partyName = `QA reversal customer ${randomUUID()}`;
    const invoiceNumber = `REV-${randomUUID().slice(0, 8)}`;
    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
    };
    const service = createTransactionService();
    const party = await service.createParty(scope, {
      name: partyName,
      partyType: "debtor",
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    await page.getByLabel("Who did you sell to?").click();
    await page.getByRole("option", { name: partyName }).click();
    await page.getByLabel("Date").fill("2026-04-10");
    await page.getByLabel("Invoice no.").fill(invoiceNumber);
    const saleLine = page.getByRole("table").getByRole("row").nth(1);
    await saleLine.getByRole("textbox").nth(0).fill("Reversal test service");
    await saleLine.getByRole("textbox").nth(1).fill("1");
    await saleLine.getByRole("textbox").nth(2).fill("250");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
    const originalId = page.url().split("/").at(-1);
    if (!originalId) throw new Error("The posted sale has no voucher id.");

    const original = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          status: string;
          voucher_number: string;
          total_amount: string;
        }>(sql`
          SELECT status, voucher_number, total_amount::text
          FROM voucher
          WHERE company_id = ${company.companyId}::uuid
            AND id = ${originalId}::uuid
        `),
    );
    expect(original[0]).toMatchObject({
      status: "posted",
      total_amount: "250.00",
    });

    await page.getByRole("button", { name: "Cancel this entry" }).click();
    await expect(
      page.getByRole("heading", {
        name: `Cancel voucher ${original[0]!.voucher_number}?`,
      }),
    ).toBeVisible();
    await page
      .getByPlaceholder("Why is this entry being cancelled?")
      .fill("QA reversal verification");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSixEvidenceDirectory(),
        "sale-cancellation-confirmation.png",
      ),
      fullPage: true,
    });
    await page.getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(page.getByText("reversed", { exact: true })).toBeVisible();

    const vouchers = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          id: string;
          status: string;
          voucher_type: string;
          voucher_number: string;
          reference_id: string | null;
          debit_total: string;
          credit_total: string;
        }>(sql`
          SELECT v.id, v.status, v.voucher_type, v.voucher_number, v.reference_id,
                 (SELECT COALESCE(SUM(vl.debit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id) AS debit_total,
                 (SELECT COALESCE(SUM(vl.credit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id) AS credit_total
          FROM voucher v
          WHERE v.company_id = ${company.companyId}::uuid
            AND (v.id = ${originalId}::uuid OR v.reference_id = ${originalId}::uuid)
          ORDER BY CASE WHEN v.id = ${originalId}::uuid THEN 0 ELSE 1 END
        `),
    );
    expect(vouchers).toHaveLength(2);
    expect(vouchers[0]).toMatchObject({
      id: originalId,
      status: "reversed",
      voucher_type: "sales",
      voucher_number: original[0]!.voucher_number,
      debit_total: "250.00",
      credit_total: "250.00",
    });
    expect(vouchers[1]).toMatchObject({
      status: "posted",
      voucher_type: "journal",
      reference_id: originalId,
      debit_total: "250.00",
      credit_total: "250.00",
    });
    await expect(service.listOpenBills(scope, party.id)).resolves.toEqual([]);
  } finally {
    await resetCompany(company.companyId);
  }
});

test("amending a posted sale links the new posting and reverses the original", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Voucher Amendment ${randomUUID()}`,
  });

  try {
    const partyName = `QA amendment customer ${randomUUID()}`;
    const invoiceNumber = `AMD-${randomUUID().slice(0, 8)}`;
    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
    };
    const service = createTransactionService();
    const party = await service.createParty(scope, {
      name: partyName,
      partyType: "debtor",
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    await page.getByLabel("Who did you sell to?").click();
    await page.getByRole("option", { name: partyName }).click();
    await page.getByLabel("Date").fill("2026-04-10");
    await page.getByLabel("Invoice no.").fill(invoiceNumber);
    const saleLine = page.getByRole("table").getByRole("row").nth(1);
    await saleLine.getByRole("textbox").nth(0).fill("Amendment test service");
    await saleLine.getByRole("textbox").nth(1).fill("1");
    await saleLine.getByRole("textbox").nth(2).fill("250");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
    const originalId = page.url().split("/").at(-1);
    if (!originalId) throw new Error("The posted sale has no voucher id.");

    const originalRows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ status: string; voucher_number: string }>(sql`
          SELECT status, voucher_number FROM voucher
          WHERE company_id = ${company.companyId}::uuid
            AND id = ${originalId}::uuid
        `),
    );
    expect(originalRows[0]?.status).toBe("posted");

    await page.getByRole("button", { name: "Amend", exact: true }).click();
    await expect(
      page.getByText(`Amending Voucher ${originalRows[0]!.voucher_number}.`),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Save Draft (Ctrl+S)" }),
    ).toHaveCount(0);
    await page
      .getByPlaceholder("Detailed description of the transaction...")
      .fill("QA amended sale narration");
    await page.getByRole("button", { name: "Preview & Post (Alt+A)" }).click();
    await expect(
      page.getByRole("heading", { name: "Accounting Ledger Preview" }),
    ).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSixEvidenceDirectory(),
        "sale-amendment-preview.png",
      ),
      fullPage: true,
    });
    await page.getByRole("button", { name: "Post to Books" }).click();
    await expect
      .poll(() => page.url())
      .not.toBe(`${appBaseUrl()}/vouchers/${originalId}`);
    const amendedId = page.url().split("/").at(-1);
    if (!amendedId) throw new Error("The amended sale has no voucher id.");
    expect(amendedId).not.toBe(originalId);

    const vouchers = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          id: string;
          status: string;
          voucher_type: string;
          voucher_number: string;
          reference_id: string | null;
          total_amount: string;
          narration: string | null;
          debit_total: string;
          credit_total: string;
        }>(sql`
          SELECT v.id, v.status, v.voucher_type, v.voucher_number, v.reference_id,
                 v.total_amount::text, v.narration,
                 (SELECT COALESCE(SUM(vl.debit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id) AS debit_total,
                 (SELECT COALESCE(SUM(vl.credit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id) AS credit_total
          FROM voucher v
          WHERE v.company_id = ${company.companyId}::uuid
            AND (v.id = ${originalId}::uuid OR v.reference_id = ${originalId}::uuid)
        `),
    );
    expect(vouchers).toHaveLength(3);
    const original = vouchers.find((voucher) => voucher.id === originalId);
    const reversal = vouchers.find(
      (voucher) =>
        voucher.voucher_type === "journal" &&
        voucher.reference_id === originalId,
    );
    const amended = vouchers.find((voucher) => voucher.id === amendedId);
    expect(original).toMatchObject({
      status: "amended",
      voucher_type: "sales",
      voucher_number: originalRows[0]!.voucher_number,
      total_amount: "250.00",
    });
    expect(reversal).toMatchObject({
      status: "posted",
      voucher_type: "journal",
      reference_id: originalId,
      debit_total: "250.00",
      credit_total: "250.00",
    });
    expect(amended).toMatchObject({
      status: "posted",
      voucher_type: "sales",
      reference_id: originalId,
      total_amount: "250.00",
      narration: "QA amended sale narration",
      debit_total: "250.00",
      credit_total: "250.00",
    });
    await expect(service.listOpenBills(scope, party.id)).resolves.toEqual([
      expect.objectContaining({
        voucherId: amendedId,
        billName: invoiceNumber,
        billed: "250.00",
        settled: "0.00",
        outstanding: "250.00",
      }),
    ]);
  } finally {
    await resetCompany(company.companyId);
  }
});

test("sale and purchase returns post balanced party and value reversals", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Returns ${randomUUID()}`,
  });

  try {
    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
    };
    const service = createTransactionService();
    const customer = await service.createParty(scope, {
      name: `QA return customer ${randomUUID()}`,
      partyType: "debtor",
    });
    const supplier = await service.createParty(scope, {
      name: `QA return supplier ${randomUUID()}`,
      partyType: "creditor",
    });

    const postReturn = async (
      flow: "sale-return" | "purchase-return",
      prompt: string,
      partyName: string,
      reference: string,
      description: string,
      screenshotName: string,
    ) => {
      await page.goto(`${appBaseUrl()}/vouchers/new?flow=${flow}`);
      await page.getByLabel(prompt).click();
      await page.getByRole("option", { name: partyName }).click();
      await page.getByLabel("Date").fill("2026-04-10");
      await page
        .getByLabel(
          flow === "sale-return" ? "Invoice no." : "Supplier bill no.",
        )
        .fill(reference);
      const returnLine = page.getByRole("table").getByRole("row").nth(1);
      await returnLine.getByRole("textbox").nth(0).fill(description);
      await returnLine.getByRole("textbox").nth(1).fill("1");
      await returnLine.getByRole("textbox").nth(2).fill("80");
      await page.screenshot({
        path: resolve(ensurePhaseThreeSixEvidenceDirectory(), screenshotName),
        fullPage: true,
      });
      await page.getByRole("button", { name: "Post entry" }).click();
      await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
      const voucherId = page.url().split("/").at(-1);
      if (!voucherId) throw new Error(`The ${flow} has no voucher id.`);
      return voucherId;
    };

    const saleReturnId = await postReturn(
      "sale-return",
      "Which customer is returning goods?",
      customer.name,
      `SR-${randomUUID().slice(0, 8)}`,
      "Returned service",
      "sale-return-posted.png",
    );
    const purchaseReturnId = await postReturn(
      "purchase-return",
      "Which supplier are you returning goods to?",
      supplier.name,
      `PR-${randomUUID().slice(0, 8)}`,
      "Returned supply",
      "purchase-return-posted.png",
    );

    const returnRows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          id: string;
          status: string;
          voucher_type: string;
          total_amount: string;
          party_debit: string;
          party_credit: string;
          value_debit: string;
          value_credit: string;
          line_count: string;
        }>(sql`
          SELECT v.id, v.status, v.voucher_type, v.total_amount::text,
                 (SELECT COALESCE(SUM(vl.debit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id
                    AND vl.account_id = ${customer.id}::uuid) AS party_debit,
                 (SELECT COALESCE(SUM(vl.credit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id
                    AND vl.account_id = ${customer.id}::uuid) AS party_credit,
                 (SELECT COALESCE(SUM(vl.debit), 0)::text
                  FROM voucher_line vl
                    JOIN account a ON a.id = vl.account_id
                    JOIN account_group g ON g.id = a.account_group_id
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id
                    AND g.nature = 'income') AS value_debit,
                 (SELECT COALESCE(SUM(vl.credit), 0)::text
                  FROM voucher_line vl
                    JOIN account a ON a.id = vl.account_id
                    JOIN account_group g ON g.id = a.account_group_id
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id
                    AND g.nature = 'income') AS value_credit,
                 (SELECT COUNT(*)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id) AS line_count
          FROM voucher v
          WHERE v.company_id = ${company.companyId}::uuid
            AND v.id = ${saleReturnId}::uuid
        `),
    );
    expect(returnRows).toEqual([
      {
        id: saleReturnId,
        status: "posted",
        voucher_type: "credit_note",
        total_amount: "80.00",
        party_debit: "0.00",
        party_credit: "80.00",
        value_debit: "80.00",
        value_credit: "0.00",
        line_count: "2",
      },
    ]);

    const purchaseRows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          id: string;
          status: string;
          voucher_type: string;
          total_amount: string;
          party_debit: string;
          party_credit: string;
          value_debit: string;
          value_credit: string;
          line_count: string;
        }>(sql`
          SELECT v.id, v.status, v.voucher_type, v.total_amount::text,
                 (SELECT COALESCE(SUM(vl.debit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id
                    AND vl.account_id = ${supplier.id}::uuid) AS party_debit,
                 (SELECT COALESCE(SUM(vl.credit), 0)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id
                    AND vl.account_id = ${supplier.id}::uuid) AS party_credit,
                 (SELECT COALESCE(SUM(vl.debit), 0)::text
                  FROM voucher_line vl
                    JOIN account a ON a.id = vl.account_id
                    JOIN account_group g ON g.id = a.account_group_id
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id
                    AND g.nature = 'expense') AS value_debit,
                 (SELECT COALESCE(SUM(vl.credit), 0)::text
                  FROM voucher_line vl
                    JOIN account a ON a.id = vl.account_id
                    JOIN account_group g ON g.id = a.account_group_id
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id
                    AND g.nature = 'expense') AS value_credit,
                 (SELECT COUNT(*)::text
                  FROM voucher_line vl
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id) AS line_count
          FROM voucher v
          WHERE v.company_id = ${company.companyId}::uuid
            AND v.id = ${purchaseReturnId}::uuid
        `),
    );
    expect(purchaseRows).toEqual([
      {
        id: purchaseReturnId,
        status: "posted",
        voucher_type: "debit_note",
        total_amount: "80.00",
        party_debit: "80.00",
        party_credit: "0.00",
        value_debit: "0.00",
        value_credit: "80.00",
        line_count: "2",
      },
    ]);
  } finally {
    await resetCompany(company.companyId);
  }
});

test("posted voucher print action invokes print and hides controls in print media", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Voucher Print ${randomUUID()}`,
  });

  try {
    const partyName = `QA print customer ${randomUUID()}`;
    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
    };
    await createTransactionService().createParty(scope, {
      name: partyName,
      partyType: "debtor",
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    await page.getByLabel("Who did you sell to?").click();
    await page.getByRole("option", { name: partyName }).click();
    await page.getByLabel("Date").fill("2026-04-10");
    await page
      .getByLabel("Invoice no.")
      .fill(`PRINT-${randomUUID().slice(0, 8)}`);
    const saleLine = page.getByRole("table").getByRole("row").nth(1);
    await saleLine.getByRole("textbox").nth(0).fill("Print fixture service");
    await saleLine.getByRole("textbox").nth(1).fill("1");
    await saleLine.getByRole("textbox").nth(2).fill("125");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);

    await page.evaluate(() => {
      window.print = () => {
        document.documentElement.dataset.qaPrintRequested = "true";
      };
    });
    await page.getByRole("button", { name: "Print", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-qa-print-requested",
      "true",
    );
    await page.emulateMedia({ media: "print" });
    await expect(
      page.getByRole("button", { name: "Print", exact: true }),
    ).toBeHidden();
    await expect(page.getByRole("button", { name: "Amend" })).toBeHidden();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSixEvidenceDirectory(),
        "voucher-print-view.png",
      ),
      fullPage: true,
    });
  } finally {
    await resetCompany(company.companyId);
  }
});
