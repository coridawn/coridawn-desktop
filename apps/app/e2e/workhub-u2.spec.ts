import { expect, test } from "@playwright/test";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import { createSql } from "@indisoftpro/db";
import { createStockMasters } from "@indisoftpro/services/stock";
import { createTransactionService } from "@indisoftpro/services/transactions";
import { assertQaDatabase, createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";

test.describe("Wave 2 (wh-u2): Batch Mfg/Expiry, FEFO Picker & Per-Line Leaf Godowns", () => {
  test("auto-suggests expiry from shelfLifeDays, preserves overridden per-line leaf godowns, and picks FEFO batch on Sale", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    assertQaDatabase();

    const session = await signInAs(page.context(), {
      role: "owner",
      name: "Wave 2 QA Owner",
    });
    const { companyId } = await createCompany(page.context().request, {
      legalName: "Workhub Wave2 Pharma",
      state: "27",
    });

    const sql = createSql();
    const stockMasters = createStockMasters();
    const txService = createTransactionService();
    const scope: ReportScope = {
      companyId,
      userId: session.userId,
      period: {
        key: "this_fy",
        from: "2026-04-01" as IsoDate,
        to: "2027-03-31" as IsoDate,
      },
    };

    let leafGodownAName: string;
    const leafGodownBName = "Cold Storage Rack B";
    const containerName = "West Zone Container";

    try {
      await sql`
        UPDATE company
        SET multi_godown_enabled = true
        WHERE id = ${companyId}::uuid
      `;

      const existingGodowns = await stockMasters.listGodowns(scope);
      leafGodownAName = existingGodowns[0]!.name;

      const container = await stockMasters.createGodown(scope, {
        name: containerName,
        allowDirectStock: false,
        includeInStockReports: false,
      });

      await stockMasters.createGodown(scope, {
        name: leafGodownBName,
        parentId: container.id,
        allowDirectStock: true,
      });

      await txService.createParty(scope, {
        name: "Cipla Wholesale Pharma",
        partyType: "creditor",
        stateCode: "27",
      });
      await txService.createParty(scope, {
        name: "MedPlus Retail Pharmacy",
        partyType: "debtor",
        stateCode: "27",
      });

      const units = await stockMasters.listUnits(scope);
      const nosUnit = units.find((u) => u.symbol === "Nos") ?? units[0]!;
      await stockMasters.createItem(scope, {
        name: "Vitamin D3 60K Sachet",
        unitId: nosUnit.id,
        hsnSac: "30049099",
        gstRate: "18.00",
        buyingPrice: "100.00",
        sellingPrice: "150.00",
        isBatchWise: true,
        trackExpiry: true,
        shelfLifeDays: 180,
        defaultGodownId: existingGodowns[0]!.id,
      });
    } finally {
      await sql.end();
    }

    // 1. Open Purchase Bill entry flow at 1440px
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/vouchers/new?flow=purchase`, {
      waitUntil: "domcontentloaded",
    });

    // Pick Supplier
    await page
      .getByRole("button", { name: "Select a Client or Enter GSTIN" })
      .click();
    await page.getByText("Cipla Wholesale Pharma").first().click();

    // Line 1: select Vitamin D3 60K Sachet, set Mfg 2026-09-01 -> auto-suggests Expiry 2027-02-28 (180d)
    await page.locator("#line-0-desc").click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Vitamin D3 60K Sachet/i })
      .first()
      .click();
    await page.getByLabel("Line 1 batch number").fill("LOT-LATER");
    const mfg0 = page.getByLabel("Line 1 manufacturing date");
    await mfg0.fill("2026-09-01");
    await mfg0.blur();
    await expect(page.getByLabel("Line 1 expiry date")).toHaveValue(
      /28\/02\/2027|2027-02-28/,
    );
    await page.getByLabel("Line 1 expiry date").fill("2027-06-30");
    await page.getByLabel("Line 1 expiry date").blur();
    await page.getByRole("button", { name: "Line 1 quantity" }).click();
    await page.keyboard.type("10");
    await page.keyboard.press("Enter");

    // Pick leafGodownA on line 1, verifying container godown is not directly selectable
    await page.locator("#line-0-godown").click();
    await page.getByPlaceholder("Search godowns…").fill(containerName);
    await expect(
      page.getByRole("option", { name: new RegExp(`^${containerName}$`, "i") }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("option", { name: new RegExp(leafGodownBName, "i") }),
    ).toBeVisible();
    await page.getByPlaceholder("Search godowns…").fill(leafGodownAName);
    await page
      .getByRole("option", { name: new RegExp(leafGodownAName, "i") })
      .first()
      .click();

    // Add Line 2 with earlier expiry in Cold Storage Rack B
    await page.getByRole("button", { name: "Add a Line" }).click();
    await page.locator("#line-1-desc").click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Vitamin D3 60K Sachet/i })
      .first()
      .click();
    await page.getByLabel("Line 2 batch number").fill("LOT-SOONER");
    await page.getByLabel("Line 2 manufacturing date").fill("2026-08-01");
    await page.getByLabel("Line 2 manufacturing date").blur();
    await page.getByLabel("Line 2 expiry date").fill("2027-01-15");
    await page.getByLabel("Line 2 expiry date").blur();
    await page.getByRole("button", { name: "Line 2 quantity" }).click();
    await page.keyboard.type("6");
    await page.keyboard.press("Enter");
    await page.locator("#line-1-godown").click();
    await page.getByPlaceholder("Search godowns…").fill(leafGodownBName);
    await page
      .getByRole("option", { name: new RegExp(leafGodownBName, "i") })
      .first()
      .click();

    await page.getByRole("button", { name: "Reference" }).click();
    await page.keyboard.type("INV-U2-101");
    await page.keyboard.press("Enter");

    await page.screenshot({
      path: "../../docs/workhub/screens/u2/purchase-batch-godown-1440.png",
    });

    // Save/Post Purchase Bill -> PostSuccessModal -> View Entry Details
    await page.getByRole("button", { name: "Post", exact: true }).click();
    await page.getByRole("button", { name: "View Entry Details" }).click();
    await page.waitForURL(/\/vouchers\/[0-9a-f-]+/i, { timeout: 20_000 });

    // Verify voucher detail shows Multiple godowns + per-line batch/mfg/expiry
    await expect(page.getByText("Multiple godowns")).toBeVisible();
    await expect(page.getByText(/Batch: LOT-SOONER/i)).toBeVisible();
    await expect(page.getByText(/Mfg: 2026-08-01/i)).toBeVisible();
    await expect(page.getByText(/Exp: 2027-01-15/i)).toBeVisible();

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText(/Batch: LOT-LATER/i)).toBeVisible();

    // 2. Open Sales Invoice & pick FEFO batch
    await page.goto(`${app}/vouchers/new?flow=sale`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .getByRole("button", { name: "Select a Client or Enter GSTIN" })
      .click();
    await page.getByText("MedPlus Retail Pharmacy").first().click();

    await page.locator("#line-0-desc").click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Vitamin D3 60K Sachet/i })
      .first()
      .click();

    await page.getByRole("button", { name: /Pick batch \(FEFO\)/i }).click();
    await expect(page.getByText("LOT-SOONER")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("LOT-LATER")).toBeVisible();
    await page.screenshot({
      path: "../../docs/workhub/screens/u2/sale-fefo-picker-1440.png",
    });

    await page.getByText("LOT-SOONER").first().click();
    await expect(page.getByLabel("Line 1 batch number")).toHaveValue("LOT-SOONER");
    await expect(page.getByLabel("Line 1 expiry date")).toHaveValue(
      /15\/01\/2027|2027-01-15/,
    );

    // 3. Mobile 390px responsiveness check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${app}/vouchers/new?flow=purchase`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.screenshot({
      path: "../../docs/workhub/screens/u2/purchase-mobile-390.png",
    });
  });
});
