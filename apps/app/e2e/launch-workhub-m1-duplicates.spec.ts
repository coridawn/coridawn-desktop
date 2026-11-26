import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

const SCREENSHOT_DIR = path.resolve(
  process.cwd(),
  "../../docs/workhub/screens/m1",
);

test.describe("M1 Duplicate Guard Live UI & Enforcement", () => {
  test("quick item, full item editor, party GSTIN soft override & /settings/duplicates work across light/dark/mobile with zero errors", async ({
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
    await signInAs(page.context(), { role: "owner" });
    const company = await createCompany(page.context().request, {
      legalName: `QA DupGuard ${randomUUID().slice(0, 8)}`,
    });

    try {
      // 1. /items Quick Create Item -> create seed item
      await page.goto(`${appBaseUrl()}/items`, { waitUntil: "networkidle" });
      await expect(
        page.getByRole("heading", { name: "Items", exact: true }),
      ).toBeVisible();

      const openQuickDialog = async () => {
        const quickDialog = page.getByRole("dialog");
        await expect(async () => {
          await page.getByRole("button", { name: "Quick add" }).click();
          await expect(quickDialog).toBeVisible({ timeout: 2_000 });
        }).toPass({ timeout: 15_000 });
        return quickDialog;
      };

      let quickDialog = await openQuickDialog();
      await quickDialog
        .getByLabel(/Item name/i)
        .fill("Copper Busbar 20mm Pipe");
      await quickDialog.getByRole("button", { name: "18%" }).click();
      await quickDialog.getByRole("button", { name: "Save to catalog" }).click();
      await expect(quickDialog).toBeHidden({ timeout: 15_000 });

      // 2. Quick Create -> Hard block (normalized whitespace/case)
      quickDialog = await openQuickDialog();
      await quickDialog
        .getByLabel(/Item name/i)
        .fill("copper   busbar 20mm Pipe");
      await expect(
        quickDialog.getByText("Already exists in your books"),
      ).toBeVisible({ timeout: 8_000 });
      await expect(
        quickDialog.getByRole("button", { name: "Save to catalog" }),
      ).toBeDisabled();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "quick-item-hard-block-light.png"),
      });

      // 3. Quick Create -> Soft size-variant warning + Keep both checkbox
      await quickDialog
        .getByLabel(/Item name/i)
        .fill("Copper Busbar 25mm Pipe");
      await expect(
        quickDialog.getByText(/Possible size or variant sibling|Similar record found/i),
      ).toBeVisible({ timeout: 8_000 });
      await expect(
        quickDialog.getByRole("button", { name: "Save to catalog" }),
      ).toBeDisabled();

      await quickDialog
        .getByRole("checkbox", {
          name: /Yes, this is a distinct item — keep both/i,
        })
        .click();
      await expect(
        quickDialog.getByRole("button", { name: "Save to catalog" }),
      ).toBeEnabled();
      await quickDialog.getByRole("button", { name: "Save to catalog" }).click();
      await expect(quickDialog).toBeHidden({ timeout: 15_000 });

      // 4. Full item editor /items/new -> hard duplicate block + dark mode screenshot
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto(`${appBaseUrl()}/items/new`, { waitUntil: "networkidle" });
      await page.getByLabel(/Item title/i).fill("Copper Busbar 20mm Pipe");
      await expect(
        page.getByText("Already exists in your books"),
      ).toBeVisible({ timeout: 8_000 });
      await expect(
        page.getByRole("button", { name: "Save & Publish" }),
      ).toBeDisabled();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "item-editor-hard-block-dark.png"),
      });

      // 5. /parties -> soft duplicate GSTIN warning + Keep both succeeds
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(`${appBaseUrl()}/parties`, { waitUntil: "networkidle" });
      const sharedGstin = "27AABCU9603R1ZN";

      const openPartyDialog = async () => {
        const dialog = page.getByRole("dialog");
        await expect(async () => {
          await page.getByRole("button", { name: /New party|Add party/i }).first().click();
          await expect(dialog).toBeVisible({ timeout: 2_000 });
        }).toPass({ timeout: 15_000 });
        return dialog;
      };

      let partyDialog = await openPartyDialog();
      await partyDialog.getByLabel("Name", { exact: true }).fill("Apex Components Pune");
      await partyDialog.getByLabel("GSTIN", { exact: true }).fill(sharedGstin);
      await partyDialog.getByRole("button", { name: "Create party" }).click();
      await expect(partyDialog).toBeHidden({ timeout: 15_000 });

      partyDialog = await openPartyDialog();
      await partyDialog.getByLabel("Name", { exact: true }).fill("Apex Components Mumbai");
      await partyDialog.getByLabel("GSTIN", { exact: true }).fill(sharedGstin);
      await expect(
        partyDialog.getByText(/Similar record found/i),
      ).toBeVisible({ timeout: 8_000 });
      await expect(
        partyDialog.getByRole("button", { name: "Create party" }),
      ).toBeDisabled();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "party-gstin-soft-light.png"),
      });
      await partyDialog
        .getByRole("checkbox", {
          name: /Yes, this is a distinct item — keep both/i,
        })
        .click();
      await partyDialog.getByRole("button", { name: "Create party" }).click();
      await expect(partyDialog).toBeHidden({ timeout: 15_000 });

      // 6. /settings/duplicates -> Light, Dark, and Mobile 390px
      await page.goto(`${appBaseUrl()}/settings/duplicates`, {
        waitUntil: "networkidle",
      });
      await expect(
        page.getByRole("heading", { name: "Resolve Duplicates" }),
      ).toBeVisible();
      await expect(page.getByText("Unique Index Status")).toBeVisible();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "resolve-duplicates-light.png"),
      });

      await page.emulateMedia({ colorScheme: "dark" });
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "resolve-duplicates-dark.png"),
      });

      await page.emulateMedia({ colorScheme: "light" });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(200);
      const hasOverflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(hasOverflow).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "resolve-duplicates-mobile-390.png"),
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
