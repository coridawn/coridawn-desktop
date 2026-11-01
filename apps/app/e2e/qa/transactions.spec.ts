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
    const remainingBill = page.getByRole("row").filter({ hasText: invoiceNumber });
    await expect(remainingBill).toContainText("150");
    await page.getByLabel("Amount").fill("150");
    await remainingBill.getByRole("textbox").fill("150");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=money-in`);
    await page.getByLabel("Who paid you?").click();
    await page.getByRole("option", { name: partyName }).click();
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
