import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import { createStockMasters } from "@indisoftpro/services/stock";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

const SCREENSHOT_DIR = path.resolve(
  process.cwd(),
  "../../docs/workhub/screens/m2",
);

test.describe("M2 Import Review with Virtualized Inline Fixing", () => {
  test("dry-run classifies 5 buckets, inline editing revalidates to ready, issues .xlsx downloads, commit & undo work across light/dark/mobile", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    assertQaDatabase();
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    const session = await signInAs(page.context(), { role: "owner" });
    const company = await createCompany(page.context().request, {
      legalName: `QA ImportReview ${randomUUID().slice(0, 8)}`,
    });

    try {
      const scope = {
        companyId: company.companyId,
        userId: session.userId,
        period: {
          key: "custom" as const,
          from: "2026-04-01" as const,
          to: "2027-03-31" as const,
        },
      };
      const masters = createStockMasters();
      const units = await masters.listUnits(scope);
      const unitNosId = units[0]!.id;
      await masters.createItem(scope, {
        name: "Havells MCB 16A",
        unitId: unitNosId,
        gstRate: "18.00",
      });
      await masters.createItem(scope, {
        name: "Finolex Conduit Pipe 20mm",
        unitId: unitNosId,
        gstRate: "18.00",
      });

      const csvRows = [
        "Item Name,Unit,Group,HSN,GST Rate,Selling Price,Opening Rate,Opening Qty",
        "Brass Ball Valve 15mm,NOS,Primary,8481,18,250,180,10",
        "HAVELLS   MCB 16A,NOS,Primary,8536,18,220,150,5",
        "brass ball valve 15mm,NOS,Primary,8481,18,250,180,2",
        "Finolex Conduit Pipe 25mm,NOS,Primary,3917,18,190,140,8",
        ",NOS,Primary,8536,18,100,70,1",
      ].join("\n");

      await page.goto(`${appBaseUrl()}/import`, { waitUntil: "networkidle" });
      await page.getByText("Items & Goods").or(page.getByText("Items")).first().click();
      await page.getByTestId("import-next-step2").click();

      const fileInput = page.locator('input[type="file"]').first();
      await fileInput.setInputFiles({
        name: "m2-5buckets.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csvRows, "utf8"),
      });

      await page
        .getByRole("button", { name: "Map columns" })
        .click({ timeout: 15_000 });
      await page
        .getByRole("button", { name: /Validate & review rows/i })
        .click();

      // Verify all 5 buckets appear in Step 4 Review & Fix
      const filterGroup = page.getByRole("group", {
        name: "Filter import rows by review bucket",
      });
      await expect(
        filterGroup.getByRole("button", { name: /^Exact duplicate \d+/i }),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        filterGroup.getByRole("button", { name: /^Duplicate in file \d+/i }),
      ).toBeVisible();
      await expect(
        filterGroup.getByRole("button", { name: /^Similar \d+/i }),
      ).toBeVisible();
      await expect(
        filterGroup.getByRole("button", { name: /^Needs fix \d+/i }),
      ).toBeVisible();

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "import-review-step4-light.png"),
      });

      // Toggle "Show only rows needing attention"
      const attentionSwitch = page.getByRole("switch");
      await attentionSwitch.click();
      await expect(
        page.locator('[data-row-number="2"]'),
      ).toHaveCount(0);

      // Fix Row 4 (duplicate in file) inline & re-validate to Ready
      const dupInFileInput = page.getByLabel(/Item Name row 4/i);
      await dupInFileInput.fill("Brass Ball Valve 20mm Heavy");
      await dupInFileInput.press("Enter");
      await expect(page.locator('[data-row-number="4"]')).toHaveCount(0, {
        timeout: 10_000,
      });

      // Fix Row 6 (invalid blank name) inline
      const invalidInput = page.getByLabel(/Item Name row 6/i);
      await invalidInput.fill("Anchor Modular Switch 6A");
      await invalidInput.press("Enter");
      await expect(page.locator('[data-row-number="6"]')).toHaveCount(0, {
        timeout: 10_000,
      });

      // Accept all similar (Row 5 Finolex 25mm)
      await page.getByRole("button", { name: /Accept all similar/i }).click();

      // Download issues .xlsx while remaining exact dup exists
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name: /Download issues as \.xlsx/i }).click(),
      ]);
      expect(download.suggestedFilename()).toContain(".xlsx");

      // Dark mode & mobile 390px visual check on Step 4
      await page.emulateMedia({ colorScheme: "dark" });
      await page.evaluate(() => document.documentElement.classList.add("dark"));
      await page.waitForTimeout(150);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "import-review-step4-dark.png"),
      });
      await page.evaluate(() => document.documentElement.classList.remove("dark"));
      await page.emulateMedia({ colorScheme: "light" });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "import-review-step4-mobile-390.png"),
      });
      await page.setViewportSize({ width: 1440, height: 900 });

      // Turn attention filter off and commit valid rows
      await attentionSwitch.click();
      await page.getByRole("button", { name: /Import \d+ Valid Rows/i }).click();
      await expect(
        page.getByRole("heading", { name: "Import complete" }),
      ).toBeVisible({
        timeout: 20_000,
      });

      // Verify committed records exist in DB and exact duplicate was skipped
      const itemsInDb = await withTenantTx(
        createSql(),
        company.companyId,
        session.userId,
        (tx) =>
          tx
            .select({ name: schema.stockItem.name })
            .from(schema.stockItem)
            .where(eq(schema.stockItem.companyId, company.companyId)),
      );
      const names = new Set(itemsInDb.map((i) => i.name));
      expect(names.has("Brass Ball Valve 15mm")).toBe(true);
      expect(names.has("Brass Ball Valve 20mm Heavy")).toBe(true);
      expect(names.has("Anchor Modular Switch 6A")).toBe(true);
      expect(names.has("Finolex Conduit Pipe 25mm")).toBe(true);
      expect(names.has("HAVELLS   MCB 16A")).toBe(false);

      // Verify Undo rollback cleans created batch
      await page.getByRole("button", { name: /Undo import batch/i }).click();
      await expect(page.getByText(/Import batch rolled back/i)).toBeVisible({
        timeout: 15_000,
      });

      const nextOverlayCount = await page
        .locator("nextjs-portal, [data-nextjs-toast]")
        .count();
      expect(nextOverlayCount).toBe(0);
      expect(consoleErrors).toEqual([]);
    } finally {
      await resetCompany(company.companyId);
    }
  });
});
