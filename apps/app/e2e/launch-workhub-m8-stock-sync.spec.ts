import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

const SCREENSHOT_DIR = path.resolve(
  process.cwd(),
  "../../docs/workhub/screens/m8",
);

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
}

test.describe("M8 Stock Item Architecture Hardening — Hydration Parity, Opening Distribution, FEFO & Reorder Engine", () => {
  test("verifies full create->edit hydration parity, multi-godown batch/expiry opening stock, consecutive saves without STALE_DATA, FEFO batches, and /stock quick-adjust", async ({
    page,
  }) => {
    test.setTimeout(180_000);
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
      legalName: `QA M8 Stock Sync ${randomUUID().slice(0, 8)}`,
    });

    const dbSql = createSql();
    try {
      await withTenantTx(
        dbSql,
        company.companyId,
        session.userId,
        async (tx) => {
          await tx
            .insert(schema.unit)
            .values([
              {
                companyId: company.companyId,
                name: "Numbers",
                symbol: "NOS",
                uqc: "NOS",
                isSimple: true,
                decimalPlaces: 0,
              },
              {
                companyId: company.companyId,
                name: "Box Pack",
                symbol: "BOX",
                uqc: "BOX",
                isSimple: true,
                decimalPlaces: 0,
              },
            ])
            .onConflictDoNothing();

          const [westBranch] = await tx
            .insert(schema.godown)
            .values({
              companyId: company.companyId,
              name: "West Region Branch",
              godownType: "sub_godown_group",
              allowDirectStock: false,
              isActive: true,
            })
            .returning({ id: schema.godown.id });

          await tx
            .insert(schema.godown)
            .values([
              {
                companyId: company.companyId,
                name: "Mumbai Bay",
                parentId: westBranch!.id,
                godownType: "standard",
                allowDirectStock: true,
                isDefault: true,
                isActive: true,
              },
              {
                companyId: company.companyId,
                name: "Delhi Depot",
                godownType: "standard",
                allowDirectStock: true,
                isActive: true,
              },
            ])
            .onConflictDoNothing();
        },
      );

      // 1. /items/new — Create complete item with M8 fields & 2 opening rows
      await page.goto(`${appBaseUrl()}/items/new`, {
        waitUntil: "networkidle",
      });
      await expect(
        page.getByRole("heading", { name: "New item" }),
      ).toBeVisible();

      await page.locator("#item-name").fill("M8 Sterile Reagent 500ml");
      await page.locator("#item-sku").fill("M8-SR-500");
      await page.locator("#item-alias").fill("SR500");
      await page
        .locator("#item-description")
        .fill(
          "Batch-tracked medical reagent with FEFO expiry & reorder policy",
        );

      // Group & Unit
      await page.locator("#item-group").click();
      await page
        .locator('[data-slot="popover-content"]')
        .getByText("Primary", { exact: true })
        .first()
        .click();

      await page.locator("#item-unit").click();
      await page
        .locator('[data-slot="popover-content"]')
        .getByText(/Numbers/i)
        .first()
        .click();

      // Add alternate unit conversion
      await page.getByRole("button", { name: /Add alternate unit/i }).click();
      await page.getByLabel("Conversion factor row 1").fill("12");

      // Pricing & MRP
      await page.locator("#item-selling-price").fill("850.00");
      await page.locator("#item-buying-price").fill("600.00");
      await page.locator("#item-mrp").fill("950.00");

      // HSN & GST
      await page.locator("#item-hsn").fill("30021500");
      await page.locator("#item-hsn").press("Escape");
      await page.getByRole("button", { name: "12%", exact: true }).click();

      // Switch to Inventory tab to configure Reorder Policy & Batch/Expiry
      await page
        .locator('nav[aria-label="Item details sections"]')
        .getByRole("button", { name: /^Inventory/i })
        .click();

      await page.locator("#item-reorder-level").fill("50");
      await page.locator("#item-reorder-min").fill("20");
      await page.locator("#item-reorder-max").fill("100");

      await page
        .getByRole("switch", { name: /Track manufacturing & expiry dates/i })
        .click();
      await page.locator("#item-shelf-life").fill("365");
      await page.locator("#item-expiry-alert").fill("45");

      // Back to Overview to add 2 opening balance rows (Batch + Mfg + Auto-Expiry + Weighted Avg Rate)
      await page
        .locator('nav[aria-label="Item details sections"]')
        .getByRole("button", { name: /^Overview/i })
        .click();

      const openingCard = page.locator("#card-opening-stock");
      await openingCard
        .getByRole("button", { name: /Add opening balance row/i })
        .click();

      const rows = openingCard.locator("tbody tr");
      await expect(rows).toHaveCount(1);

      // Row 1: Mumbai Bay, Batch B-M8-01, Mfg 2026-04-01 -> auto Expiry 2027-04-01 (01/04/2027), Qty 10, Rate 600
      await rows.nth(0).getByLabel(/Batch/i).fill("B-M8-01");
      await rows
        .nth(0)
        .getByLabel(/Mfg date/i)
        .fill("2026-04-01");
      await expect(rows.nth(0).getByLabel(/Expiry date/i)).toHaveValue(
        "01/04/2027",
      );
      await rows
        .nth(0)
        .getByLabel(/Opening quantity/i)
        .fill("10");
      await rows
        .nth(0)
        .getByLabel(/Opening rate/i)
        .fill("600");
      await rows
        .nth(0)
        .getByLabel(/Opening rate/i)
        .press("Tab");

      // Row 2: Delhi Depot, Batch B-M8-02, earlier expiry 2026-12-05 (first in FEFO), Qty 5, Rate 620
      await openingCard
        .getByRole("button", { name: /Add godown opening balance/i })
        .click();
      await expect(rows).toHaveCount(2);

      // Pick Delhi Depot on Row 2
      await rows
        .nth(1)
        .getByLabel(/Godown/i)
        .click();
      await page.getByRole("option", { name: /Delhi Depot/i }).click();
      await rows.nth(1).getByLabel(/Batch/i).fill("B-M8-02");
      await rows
        .nth(1)
        .getByLabel(/Mfg date/i)
        .fill("2026-03-01");
      await rows
        .nth(1)
        .getByLabel(/Expiry date/i)
        .fill("2026-12-05");
      await rows
        .nth(1)
        .getByLabel(/Opening quantity/i)
        .fill("5");
      await rows
        .nth(1)
        .getByLabel(/Opening rate/i)
        .fill("620");
      await rows
        .nth(1)
        .getByLabel(/Opening rate/i)
        .press("Tab");

      await expect(openingCard.getByText(/15\.0000\s+Nos/i)).toBeVisible();
      await expect(openingCard.getByText("₹9100.00")).toBeVisible();

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "items-new-opening-1440-light.png"),
        fullPage: true,
      });

      // Save via ContextualSaveBar
      const saveBar = page.locator('[data-slot="contextual-save-bar"]');
      await saveBar.getByRole("button", { name: /^Save( item)?$/i }).click();
      await expect(page).toHaveURL(/\/items\/[0-9a-f-]+$/i, {
        timeout: 25_000,
      });
      const createdId = page.url().split("/").pop()!.split("?")[0]!;

      // 2. Detail Page (/items/[id]) — Godowns, FEFO Batch Grid, Reorder Health + Create PO
      await expect(
        page.getByText("Batch & expiry breakdown (FEFO)"),
      ).toBeVisible();
      await expect(page.getByText("B-M8-02", { exact: true })).toBeVisible();
      await expect(page.getByText("B-M8-01", { exact: true })).toBeVisible();
      await expect(
        page.getByRole("link", { name: /Create PO \(35\.0000\)/i }),
      ).toBeVisible();

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "item-detail-1440-light.png"),
        fullPage: true,
      });

      // 3. /items list -> Edit button routes directly to /items/[id]?edit=true (no drawer)
      await page.goto(`${appBaseUrl()}/items`, { waitUntil: "networkidle" });
      const itemRow = page
        .locator("tr")
        .filter({ hasText: "M8 Sterile Reagent 500ml" })
        .first();
      await expect(itemRow).toBeVisible();
      await itemRow
        .getByRole("button", { name: /Actions for M8 Sterile Reagent 500ml/i })
        .click();
      await page.getByRole("menuitem", { name: /Edit details/i }).click();
      await expect(page).toHaveURL(
        new RegExp(`/items/${createdId}\\?edit=true$`),
        { timeout: 15_000 },
      );

      // 4. 100% Edit Hydration Parity Check
      await expect(page.locator("#item-name")).toHaveValue(
        "M8 Sterile Reagent 500ml",
      );
      await expect(page.locator("#item-sku")).toHaveValue("M8-SR-500");
      await expect(page.locator("#item-alias")).toHaveValue("SR500");
      await expect(page.locator("#item-description")).toHaveValue(
        "Batch-tracked medical reagent with FEFO expiry & reorder policy",
      );
      await expect(page.locator("#item-selling-price")).toHaveValue(
        /^850(\.00)?$/,
      );
      await expect(page.locator("#item-buying-price")).toHaveValue(
        /^600(\.00)?$/,
      );
      await expect(page.locator("#item-mrp")).toHaveValue(/^950(\.00)?$/);
      await expect(page.locator("#card-opening-stock tbody tr")).toHaveCount(2);

      // Switch to Inventory tab and verify Reorder + Batch/Expiry hydration
      await page
        .locator('nav[aria-label="Item details sections"]')
        .getByRole("button", { name: /^Inventory/i })
        .click();

      await expect(page.locator("#item-reorder-level")).toHaveValue(
        /^50(\.0+)?$/,
      );
      await expect(page.locator("#item-reorder-min")).toHaveValue(
        /^20(\.0+)?$/,
      );
      await expect(page.locator("#item-reorder-max")).toHaveValue(
        /^100(\.0+)?$/,
      );
      await expect(page.locator("#item-shelf-life")).toHaveValue("365");
      await expect(page.locator("#item-expiry-alert")).toHaveValue("45");

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "item-edit-inventory-1440-light.png"),
        fullPage: true,
      });

      // 5. Two consecutive saves on Edit page without reload (zero STALE_DATA)
      await page.locator("#item-reorder-level").fill("55");
      await page.locator("#item-reorder-level").press("Tab");
      await saveBar.getByRole("button", { name: /^Save$/i }).click();
      await expect(saveBar).toBeHidden({ timeout: 20_000 });
      await expect(page.getByText(/STALE_DATA|version/i)).toHaveCount(0);

      await page.locator("#item-reorder-max").fill("120");
      await page.locator("#item-reorder-max").press("Tab");
      await saveBar.getByRole("button", { name: /^Save$/i }).click();
      await expect(saveBar).toBeHidden({ timeout: 20_000 });
      await expect(page.getByText(/STALE_DATA|version/i)).toHaveCount(0);

      await page.reload({ waitUntil: "networkidle" });
      await page
        .locator('nav[aria-label="Item details sections"]')
        .getByRole("button", { name: /^Inventory/i })
        .click();
      await expect(page.locator("#item-reorder-level")).toHaveValue(
        /^55(\.0+)?$/,
      );
      await expect(page.locator("#item-reorder-max")).toHaveValue(
        /^120(\.0+)?$/,
      );

      // Responsive viewports (1024px & 390px) — zero horizontal overflow
      await page.setViewportSize({ width: 1024, height: 900 });
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "item-edit-1024-light.png"),
        fullPage: true,
      });

      await page.setViewportSize({ width: 390, height: 844 });
      await assertNoHorizontalOverflow(page);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "item-edit-390-light.png"),
        fullPage: true,
      });

      await page.setViewportSize({ width: 1440, height: 900 });

      // 6. /inventory/batches — FEFO & Mfg Date & Branch/Godown sync
      await page.goto(`${appBaseUrl()}/inventory/batches`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByText("B-M8-02")).toBeVisible();
      await expect(page.getByText("Delhi Depot")).toBeVisible();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "batches-1440-light.png"),
        fullPage: true,
      });

      // 7. /stock Low Stock tab + inline Adjust Reorder Policy Dialog
      await page.goto(`${appBaseUrl()}/stock`, { waitUntil: "networkidle" });
      await page.getByRole("tab", { name: /Low stock/i }).click();
      const lowRow = page
        .locator("tr")
        .filter({ hasText: "M8 Sterile Reagent 500ml" })
        .first();
      await expect(lowRow).toBeVisible();
      await expect(lowRow.getByText(/40(\.0+)?\s*Nos/i)).toBeVisible();

      await lowRow.getByRole("button", { name: /Adjust reorder/i }).click();
      const adjustDialog = page.getByRole("dialog");
      await expect(adjustDialog).toBeVisible();
      await adjustDialog.locator("#adjust-reorder-min").fill("60");
      await adjustDialog.locator("#adjust-reorder-min").press("Tab");
      await adjustDialog.getByRole("button", { name: /Save policy/i }).click();
      await expect(adjustDialog).toBeHidden({ timeout: 15_000 });

      await expect(
        page
          .locator("tr")
          .filter({ hasText: "M8 Sterile Reagent 500ml" })
          .first()
          .getByText(/60(\.0+)?\s*Nos/i),
      ).toBeVisible({ timeout: 15_000 });

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "stock-low-1440-light.png"),
        fullPage: true,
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
