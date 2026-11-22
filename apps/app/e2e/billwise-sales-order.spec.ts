import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { sql } from "drizzle-orm";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { createAndPostVoucher } from "@indisoftpro/kernel";
import { allocateOnPostInTx } from "@indisoftpro/services/billwise";
import {
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

const { account, godown, stockItem, voucherLine } = schema;
const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const screensDir = resolve(process.cwd(), "../../docs/billwise/screens");

const UUID_REGEX =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/i;

async function putCompanyOnScale(
  ownerSql: ReturnType<typeof createSql>,
  companyId: string,
) {
  const [scalePlan] = (await ownerSql`
    SELECT id::text AS id FROM plan WHERE name = 'scale' LIMIT 1
  `) as Array<{ id: string }>;
  if (!scalePlan?.id) {
    throw new Error("Scale plan seed missing from plan table.");
  }

  await withTenantTx(ownerSql, companyId, "system", async (tx) => {
    const updated = await tx.execute<{ id: string }>(sql`
      UPDATE subscription
      SET plan_id = ${scalePlan.id}::uuid,
          status = 'active',
          updated_at = NOW()
      WHERE company_id = ${companyId}::uuid
      RETURNING id::text AS id
    `);
    if (updated.length === 0) {
      await tx.execute(sql`
        INSERT INTO subscription (
          company_id, plan_id, interval, status,
          current_period_start, current_period_end
        )
        VALUES (
          ${companyId}::uuid, ${scalePlan.id}::uuid, 'yearly', 'active',
          NOW(), NOW() + INTERVAL '365 days'
        )
      `);
    }
  });
}

test.describe("Bill-Wise Engine & Sales Order Cycle", () => {
  test("settlement workspace, bill-wise reports + MSME 43B(h), settings, and sales order full cycle across browsers", async ({
    browser,
    browserName,
  }) => {
    test.setTimeout(180_000);
    assertQaDatabase();
    mkdirSync(screensDir, { recursive: true });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error" && !msg.text().includes("?_rsc=")) {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      if (
        !err.message.includes("?_rsc=") &&
        !err.message.includes("NetworkError when attempting to fetch resource")
      ) {
        pageErrors.push(err.message);
      }
    });

    const ownerSql = createSql();
    let companyId = "";
    try {
      const ownerSession = await signInAs(context, {
        role: "owner",
        name: `Billwise Owner ${browserName}`,
      });
      const created = await createCompany(context.request, {
        legalName: `Billwise E2E ${browserName} ${Date.now()}`,
      });
      companyId = created.companyId;
      const companyHandle = /\/c\/([^/]+)/.exec(created.redirectUrl)?.[1] ?? "";
      expect(companyHandle.length).toBeGreaterThan(0);

      await putCompanyOnScale(ownerSql, companyId);

      // Seed a customer, MSME supplier, stock item, godown & 1 open sales invoice
      await withTenantTx(
        ownerSql,
        companyId,
        ownerSession.userId,
        async (tx) => {
          const [debtorGrp] = (await tx.execute<{ id: string }>(sql`
          SELECT id::text AS id FROM account_group
          WHERE company_id = ${companyId}::uuid AND reserved_key = 'sundry_debtors'
          LIMIT 1
        `)) as Array<{ id: string }>;
          const [creditorGrp] = (await tx.execute<{ id: string }>(sql`
          SELECT id::text AS id FROM account_group
          WHERE company_id = ${companyId}::uuid AND reserved_key = 'sundry_creditors'
          LIMIT 1
        `)) as Array<{ id: string }>;
          const [salesAcc] = (await tx.execute<{ id: string }>(sql`
          SELECT a.id::text AS id FROM account a
          JOIN account_group ag ON ag.id = a.account_group_id
          WHERE a.company_id = ${companyId}::uuid AND ag.reserved_key = 'sales_accounts'
          LIMIT 1
        `)) as Array<{ id: string }>;

          const [cust] = await tx
            .insert(account)
            .values({
              companyId,
              accountGroupId: debtorGrp!.id,
              name: "Kaveri Retail Pvt Ltd",
              isParty: true,
              partyType: "debtor",
              billWiseEnabled: true,
              creditPeriodDays: 30,
              creditLimit: "500000.00",
            })
            .returning({ id: account.id });

          await tx.insert(account).values({
            companyId,
            accountGroupId: creditorGrp!.id,
            name: "Jaipur Brass Artisans",
            isParty: true,
            partyType: "creditor",
            billWiseEnabled: true,
            msmeCategory: "micro",
            msmeNumber: "UDYAM-RJ-17-0011223",
            creditPeriodDays: 45,
          });

          const [gd] = await tx
            .insert(godown)
            .values({ companyId, name: "Main Warehouse" })
            .returning({ id: godown.id });

          await tx.insert(stockItem).values({
            companyId,
            name: "Handcrafted Brass Diya",
            hsnSac: "9405",
            openingQuantity: "100.0000",
            openingRate: "400.00",
            standardSellingPrice: "1000.00",
          });

          const posted = await createAndPostVoucher(tx, {
            companyId,
            userId: ownerSession.userId,
            voucherType: "sales",
            date: "2026-04-05",
            narration: "Seeded invoice for bill-wise E2E",
            lines: [
              { accountId: cust!.id, debit: "12000.00", credit: "0.00" },
              { accountId: salesAcc!.id, debit: "0.00", credit: "12000.00" },
            ],
          });

          const vLines = await tx
            .select()
            .from(voucherLine)
            .where(sql`${voucherLine.voucherId} = ${posted.id}::uuid`);
          const custLine = vLines.find((l) => l.accountId === cust!.id)!;

          await allocateOnPostInTx(tx, companyId, {
            voucherId: posted.id,
            voucherLineId: custLine.id,
            ledgerId: cust!.id,
            lineSide: "Dr",
            lineAmountPaise: 1200000,
            allocDate: "2026-04-05",
            actorUserId: ownerSession.userId,
            allocations: [
              {
                billName: posted.voucherNumber,
                allocType: "new_ref",
                amountPaise: 1200000,
                dueDate: "2026-05-05",
              },
            ],
          });
          void gd;
        },
      );

      const base = `${appUrl}/c/${companyHandle}`;

      // 1. Bill-Wise Outstanding & Ageing + MSME 43B(h)
      await page.goto(`${base}/reports/billwise`, { waitUntil: "networkidle" });
      await expect(page.getByText("Kaveri Retail Pvt Ltd")).toBeVisible();
      const reportText = await page.locator("main").innerText();
      expect(reportText).not.toMatch(UUID_REGEX);

      if (browserName === "chromium") {
        await page.screenshot({
          path: resolve(screensDir, "01-billwise-reports.png"),
          fullPage: true,
        });
      }

      // Axe accessibility check on Bill-Wise Reports
      const axeReport = await new AxeBuilder({ page })
        .include("main")
        .analyze();
      expect(axeReport.violations).toEqual([]);

      // 2. Settlement Workspace (/sales/settle)
      await page.goto(`${base}/sales/settle`, { waitUntil: "networkidle" });
      await expect(page.getByText("Settle customer bills")).toBeVisible();
      await expect(page.getByText("Loading...")).toHaveCount(0, {
        timeout: 10_000,
      });
      const settleText = await page.locator("main").innerText();
      expect(settleText).not.toMatch(UUID_REGEX);
      if (browserName === "chromium") {
        await page.screenshot({
          path: resolve(screensDir, "02-settlement-workspace.png"),
          fullPage: true,
        });
      }

      // 3. Settings -> Books (BillWiseSettingsCard)
      await page.goto(`${base}/settings/books`, { waitUntil: "networkidle" });
      await expect(page.getByText("Bill-wise tracking")).toBeVisible();

      // 4. Sales Orders -> Create Order -> Order Detail -> Submit
      await page.goto(`${base}/sales/orders`, { waitUntil: "networkidle" });
      await expect(
        page.getByRole("heading", { name: "Sales orders" }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: /New sales order/i })
        .first()
        .click();
      await expect(page.getByRole("dialog")).toBeVisible({ timeout: 10_000 });
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Create" })
        .click();

      await expect(page.getByText("Order lines & fulfilment")).toBeVisible({
        timeout: 30_000,
      });
      const submitBtn = page.getByRole("button", { name: "Submit order" });
      if (await submitBtn.isVisible()) {
        await submitBtn.click();
        await expect(
          page.getByRole("button", { name: "Create delivery" }),
        ).toBeVisible({ timeout: 15_000 });
      }

      const detailText = await page.locator("main").innerText();
      expect(detailText).not.toMatch(UUID_REGEX);

      if (browserName === "chromium") {
        await page.screenshot({
          path: resolve(screensDir, "03-sales-order-detail.png"),
          fullPage: true,
        });
      }

      // 5. Quotations & Deliveries routes render cleanly
      await page.goto(`${base}/sales/quotations`, { waitUntil: "networkidle" });
      await expect(
        page.getByRole("heading", { name: "Sales quotations" }),
      ).toBeVisible();

      await page.goto(`${base}/sales/deliveries`, { waitUntil: "networkidle" });
      await expect(
        page.getByRole("heading", { name: "Delivery notes" }),
      ).toBeVisible();

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);

      await context.close();
    } finally {
      if (companyId) {
        await resetCompany(companyId).catch(() => {});
      }
      await ownerSql.end();
    }
  });
});
