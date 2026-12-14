import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher } from "@coridawn/kernel";
import {
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const screensDir = resolve(process.cwd(), "../../docs/design/screens");

async function addCookiesForBothOrigins(page: Page) {
  const cookies = await page.context().cookies(accountsUrl);
  const authCookie = cookies.find((c) => c.name.includes("session_token"));
  if (authCookie) {
    await page.context().addCookies([
      {
        name: authCookie.name,
        value: authCookie.value,
        url: appUrl,
        httpOnly: true,
        secure: authCookie.secure,
        sameSite: "Lax",
      },
    ]);
  }
}

async function setCopilotOpen(page: Page, shouldBeOpen: boolean) {
  const mainContainer = page.locator('[data-slot="app-frame-main"]');
  const currentlyOpen =
    (await mainContainer.getAttribute("data-ai-panel-open")) === "true";
  if (currentlyOpen !== shouldBeOpen) {
    await page.locator("[data-ai-trigger]").first().click();
    if (shouldBeOpen) {
      await expect(mainContainer).toHaveAttribute(
        "data-ai-panel-open",
        "true",
        {
          timeout: 10_000,
        },
      );
    } else {
      await expect(mainContainer).not.toHaveAttribute(
        "data-ai-panel-open",
        "true",
        { timeout: 10_000 },
      );
    }
  }
  await page.waitForTimeout(250);
}

test.describe("UI-1 Polaris 2.0 Surface Migration & Responsive Screenshots", () => {
  test("captures 1440px and 1024px (Copilot closed/open) screenshots and verifies DOM invariants", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    assertQaDatabase();
    mkdirSync(screensDir, { recursive: true });

    const session = await signInAs(page.context(), {
      role: "owner",
      name: "Polaris Surfaces Reviewer",
    });
    const company = await createCompany(page.context().request, {
      legalName: `Polaris Surfaces ${randomUUID().slice(0, 6)}`,
      state: "27",
    });
    await addCookiesForBothOrigins(page);

    const dbSql = createSql();
    let partyId = "";
    let itemId = "";
    let voucherId = "";

    try {
      await withTenantTx(
        dbSql,
        company.companyId,
        session.userId,
        async (tx) => {
          const grpRows = (await tx.execute(
            `SELECT id::text AS id, reserved_key FROM account_group WHERE company_id = '${company.companyId}'::uuid`,
          )) as Array<{ id: string; reserved_key: string | null }>;
          const debtorGrp = grpRows.find(
            (g) => g.reserved_key === "sundry_debtors",
          )!.id;
          const salesGrp =
            grpRows.find((g) => g.reserved_key === "sales_accounts")?.id ??
            grpRows[0]!.id;

          const [partyRow] = await tx
            .insert(schema.account)
            .values({
              companyId: company.companyId,
              accountGroupId: debtorGrp,
              name: "Meridian Precision Components Pvt Ltd",
              code: "MPC_DEBT",
              ledgerKind: "customer",
              isParty: true,
              partyType: "debtor",
              gstin: "27SYNTH0000A1Z5",
              stateCode: "27",
              city: "Mumbai",
              pincode: "400001",
              address: "42 Industrial Estate, Lower Parel",
              email: "accounts@example.com",
              phone: "+91 90000 00000",
            })
            .returning({ id: schema.account.id });
          partyId = partyRow!.id;

          const [salesAccRow] = await tx
            .insert(schema.account)
            .values({
              companyId: company.companyId,
              accountGroupId: salesGrp,
              name: "Local Sales GST",
              code: "LOCAL_SALES",
              isParty: false,
            })
            .returning({ id: schema.account.id });

          const unitRows = (await tx.execute(
            `SELECT id::text AS id FROM unit WHERE company_id = '${company.companyId}'::uuid LIMIT 1`,
          )) as Array<{ id: string }>;

          const [itemRow] = await tx
            .insert(schema.stockItem)
            .values({
              companyId: company.companyId,
              name: "Precision Brass Coupling M12",
              sku: "PBC-M12",
              description:
                "Machined brass coupling | HSN basis: 7412 copper tube fittings",
              unitId: unitRows[0]!.id,
              itemType: "stock",
              hsnSac: "7412",
              gstRate: "18.00",
              taxability: "taxable",
              standardCost: "120.000000",
              standardSellingPrice: "185.000000",
              reorderLevel: "120.0000",
              minimumOrderQty: "30.0000",
              openingQuantity: "90.000000",
              openingRate: "120.000000",
              openingValue: "10800.00",
              isActive: true,
            })
            .returning({ id: schema.stockItem.id });
          itemId = itemRow!.id;

          const godownRows = (await tx.execute(
            `SELECT id::text AS id FROM godown WHERE company_id = '${company.companyId}'::uuid LIMIT 1`,
          )) as Array<{ id: string }>;
          if (godownRows[0]?.id) {
            await tx.insert(schema.stockMovement).values({
              companyId: company.companyId,
              stockItemId: itemId,
              godownId: godownRows[0].id,
              kind: "count",
              direction: "in",
              occurredOn: "2026-09-15",
              quantity: "90.000000",
              rate: "120.000000",
              value: "10800.00",
              idempotencyKey: `ui1-${itemId}-count`,
            });
          }

          const posted = await createAndPostVoucher(tx, {
            companyId: company.companyId,
            userId: session.userId,
            voucherType: "sales",
            date: "2026-10-01",
            narration: "Dispatched via Main Warehouse carrier",
            lines: [
              {
                accountId: partyId,
                debit: "1850.00",
                credit: "0.00",
              },
              {
                accountId: salesAccRow!.id,
                debit: "0.00",
                credit: "1850.00",
              },
            ],
            stockLines: godownRows[0]?.id
              ? [
                  {
                    stockItemId: itemId,
                    stockItemName: "Precision Brass Coupling M12",
                    godownId: godownRows[0].id,
                    quantity: "10.000000",
                    rate: "185.000000",
                    amount: "1850.00",
                  },
                ]
              : undefined,
          });
          voucherId = posted.id;
        },
      );

      const targets: Array<{ name: string; path: string }> = [
        { name: "party", path: `/parties/${partyId}` },
        { name: "item", path: `/items/${itemId}` },
        { name: "voucher", path: `/vouchers/${voucherId}` },
      ];

      for (const target of targets) {
        for (const width of [1440, 1024] as const) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(`${appUrl}${target.path}`, {
            waitUntil: "domcontentloaded",
          });
          await expect(
            page.locator('[data-slot="detail-page"]').first(),
          ).toBeVisible({ timeout: 20_000 });

          // Closed Copilot
          await setCopilotOpen(page, false);
          const nestedClosed = await page
            .locator("[data-surface] [data-surface]")
            .count();
          expect(nestedClosed).toBe(0);
          await page.screenshot({
            path: resolve(screensDir, `${target.name}-${width}-closed.png`),
            fullPage: false,
          });

          // Open Copilot
          await setCopilotOpen(page, true);
          const nestedOpen = await page
            .locator("[data-surface] [data-surface]")
            .count();
          expect(nestedOpen).toBe(0);
          await page.screenshot({
            path: resolve(screensDir, `${target.name}-${width}-open.png`),
            fullPage: false,
          });
        }
      }
    } finally {
      await resetCompany(company.companyId).catch(() => {});
      await dbSql.end().catch(() => {});
    }
  });
});
