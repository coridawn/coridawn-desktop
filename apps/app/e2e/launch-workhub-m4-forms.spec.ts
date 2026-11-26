import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, test, type Page } from "@playwright/test";
import { createSql, schema, withTenantTx } from "@indisoftpro/db";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

const SCREENSHOT_DIR = path.resolve(
  process.cwd(),
  "../../docs/workhub/screens/m4",
);

async function setColorScheme(page: Page, scheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: scheme });
  await page.evaluate((mode) => {
    const root = document.documentElement;
    if (mode === "dark") {
      root.classList.add("dark");
      root.style.colorScheme = "dark";
    } else {
      root.classList.remove("dark");
      root.style.colorScheme = "light";
    }
  }, scheme);
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
}

test.describe("M4 Polaris v2 Form System — Item Pilot & Master Rollout", () => {
  test("verifies ContextualSaveBar, Discard, Cmd/Ctrl+S, M3 InlineTable alt conversions, master forms, and captures 1440/1024/390 light/dark screenshots", async ({
    page,
  }) => {
    test.setTimeout(150_000);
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
      legalName: `QA M4 Polaris ${randomUUID().slice(0, 8)}`,
    });

    const dbSql = createSql();
    try {
      await withTenantTx(dbSql, company.companyId, session.userId, async (tx) => {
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
      });

      // 1. /items/new — Multi-viewport light + dark screenshots & Discard / ContextualSaveBar flow
      await page.goto(`${appBaseUrl()}/items/new`, { waitUntil: "networkidle" });
      await expect(
        page.getByRole("heading", { name: "New item" }),
      ).toBeVisible();

      const nameInput = page.getByLabel(/Item title/i);
      await nameInput.fill("Draft Temp Item");
      const saveBar = page.locator('[data-slot="contextual-save-bar"]');
      await expect(saveBar).toBeVisible();
      await expect(saveBar.getByText(/Unsaved changes/i)).toBeVisible();

      // Discard resets name and hides save bar
      await saveBar.getByRole("button", { name: "Discard" }).click();
      await expect(nameInput).toHaveValue("");
      await expect(saveBar).toBeHidden();

      // Capture /items/new at 1440, 1024, 390 in light & dark
      await setColorScheme(page, "light");
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "items-new-1440-light.png"),
        fullPage: true,
      });

      await setColorScheme(page, "dark");
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "items-new-1440-dark.png"),
        fullPage: true,
      });

      await page.setViewportSize({ width: 1024, height: 900 });
      await setColorScheme(page, "light");
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "items-new-1024-light.png"),
        fullPage: true,
      });

      await setColorScheme(page, "dark");
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "items-new-1024-dark.png"),
        fullPage: true,
      });

      await page.setViewportSize({ width: 390, height: 844 });
      await setColorScheme(page, "light");
      await assertNoHorizontalOverflow(page);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "items-new-390-light.png"),
        fullPage: true,
      });

      await setColorScheme(page, "dark");
      await assertNoHorizontalOverflow(page);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "items-new-390-dark.png"),
        fullPage: true,
      });

      // Reset to 1440 light for functional persistence checks
      await page.setViewportSize({ width: 1440, height: 900 });
      await setColorScheme(page, "light");

      // 2. Fill full item form + Stock group + Base unit + M3 InlineTable alt conversion + Ctrl+S
      await nameInput.fill("M4 Copper Tube 18mm");
      await page.getByLabel(/SKU \/ Alias/i).fill("M4-CT-18");

      // Pick seeded "Primary" stock group via HierarchicalCombobox
      await page.locator("#item-group").click();
      await page
        .locator('[data-slot="popover-content"]')
        .getByText("Primary", { exact: true })
        .first()
        .click();

      // Pick base unit ("Numbers") via MasterPickerCombobox
      const unitTrigger = page.locator("#item-unit");
      await unitTrigger.click();
      await page
        .locator('[data-slot="popover-content"]')
        .getByText(/Numbers/i)
        .first()
        .click();

      // Add M3 alternate unit conversion row via InlineTable
      await page.getByRole("button", { name: /Add alternate unit/i }).click();
      const factorInput = page.getByLabel("Conversion factor row 1");
      await expect(factorInput).toBeVisible();
      await factorInput.fill("12.500000");

      await page.getByLabel(/Selling price/i).fill("520.00");
      await page.locator("#item-hsn").fill("74111000");
      await page.locator("#item-hsn").press("Escape");
      await page.getByRole("button", { name: "18%", exact: true }).click();

      // Save via Ctrl+S shortcut
      await page.keyboard.press("Control+s");
      await expect(page).toHaveURL(/\/items\/[0-9a-f-]+$/i, {
        timeout: 20_000,
      });
      const createdUrl = page.url();
      const createdItemId = createdUrl.split("/").pop()!.split("?")[0]!;

      // Navigate to edit view and confirm M3 conversion & fields survived reload
      await page.goto(`${appBaseUrl()}/items/${createdItemId}?edit=true`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByLabel(/Item title/i)).toHaveValue(
        "M4 Copper Tube 18mm",
      );
      await expect(page.getByLabel("Conversion factor row 1")).toHaveValue(
        "12.500000",
      );
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "items-edit-1440-light.png"),
        fullPage: true,
      });

      // Verify item_unit_conversion persisted in Postgres
      const convRows = await withTenantTx(
        dbSql,
        company.companyId,
        session.userId,
        (tx) =>
          tx
            .select()
            .from(schema.itemUnitConversion)
            .where(eq(schema.itemUnitConversion.itemId, createdItemId)),
      );
      expect(convRows).toHaveLength(1);
      expect(convRows[0]?.factor).toBe("12.500000");

      // 3. Live DuplicateHint check on /items/new
      await page.goto(`${appBaseUrl()}/items/new`, { waitUntil: "networkidle" });
      await page.getByLabel(/Item title/i).fill("m4 copper tube 18mm");
      await expect(page.getByText("Already exists in your books")).toBeVisible({
        timeout: 8_000,
      });

      // 4. Party Form rollout check & screenshot
      await page.goto(`${appBaseUrl()}/parties`, { waitUntil: "networkidle" });
      const partyDialog = page.getByRole("dialog");
      await expect(async () => {
        await page
          .getByRole("button", { name: /New party|Add party/i })
          .first()
          .click();
        await expect(partyDialog).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });
      await expect(
        partyDialog.getByText("Identity & classification"),
      ).toBeVisible();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "party-form-1440-light.png"),
      });
      await partyDialog.getByRole("button", { name: "Cancel" }).click();

      // 5. Inventory Masters rollout check & screenshot
      await page.goto(`${appBaseUrl()}/inventory/groups`, {
        waitUntil: "networkidle",
      });
      const groupDialog = page.getByRole("dialog");
      await expect(async () => {
        await page
          .getByRole("button", { name: /Add stock group|Add group|New stock group/i })
          .first()
          .click();
        await expect(groupDialog).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });
      await expect(
        groupDialog.getByText("Group identity & hierarchy"),
      ).toBeVisible();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "inventory-groups-1440-light.png"),
      });
      await groupDialog.getByRole("button", { name: "Cancel" }).click();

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
