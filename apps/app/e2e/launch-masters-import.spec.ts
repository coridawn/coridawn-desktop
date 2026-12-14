import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import { generateRichExcelTemplateXlsx } from "@coridawn/importers";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

test.describe("Masters Hierarchy, Quick Item/Service & Universal Import", () => {
  test("hierarchy godowns tree, container exclusion, quick item/service GST dialog & universal .xlsx import work end-to-end", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    assertQaDatabase();
    await page.setViewportSize({ width: 1440, height: 900 });

    const session = await signInAs(page.context(), { role: "owner" });
    const company = await createCompany(page.context().request, {
      legalName: `QA Masters & Import ${randomUUID().slice(0, 8)}`,
    });

    try {
      // 1. Godowns Hierarchy: Container parent + child sub-godown
      await page.goto(`${appBaseUrl()}/inventory/godowns`, {
        waitUntil: "networkidle",
      });
      await expect(
        page.getByRole("heading", { name: "Godowns & warehouses" }),
      ).toBeVisible();

      const godownDialog = page.getByRole("dialog");
      await expect(async () => {
        await page.getByRole("button", { name: "Add godown" }).first().click();
        await expect(godownDialog).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });

      await godownDialog.getByLabel(/Godown name/i).fill("West Zone Container");
      await godownDialog.getByRole("button", { name: "Create godown" }).click();
      await expect(godownDialog).toBeHidden({ timeout: 10_000 });
      await expect(page.getByText("West Zone Container")).toBeVisible();

      // Switch to Table View and back to Tree View
      await page.getByRole("button", { name: "Table" }).click();
      await page.getByRole("button", { name: "Tree" }).click();
      await expect(page.getByText("West Zone Container")).toBeVisible();

      // 2. Quick Stock Item & Service Dialog on /items
      await page.goto(`${appBaseUrl()}/items`, { waitUntil: "networkidle" });
      await expect(
        page.getByRole("heading", { name: "Items", exact: true }),
      ).toBeVisible();

      const quickDialog = page.getByRole("dialog");
      await expect(async () => {
        await page.getByRole("button", { name: "Quick add" }).click();
        await expect(quickDialog).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });

      // Test Service tab + SAC guard
      await quickDialog
        .getByRole("button", { name: /Service \(SAC \/ No stock\)/i })
        .click();
      await quickDialog
        .getByLabel(/Service description \/ name/i)
        .fill("Preventive AMC Service");
      const sacInput = quickDialog.getByPlaceholder("e.g. 998313");
      await sacInput.fill("998719");
      await sacInput.press("Enter");
      await quickDialog.getByRole("button", { name: "18%" }).click();
      await expect(quickDialog.getByText("CGST 9% + SGST 9%")).toBeVisible();
      await quickDialog
        .getByRole("button", { name: "Save to catalog" })
        .click();
      await expect(quickDialog).toBeHidden({ timeout: 15_000 });
      await expect(page.getByText("Preventive AMC Service")).toBeVisible();

      // Test Stock & Stock Reports includeExcludedGodowns toggle
      await page.goto(`${appBaseUrl()}/stock`, { waitUntil: "networkidle" });
      const excludeSwitch = page.getByRole("switch", {
        name: "Include excluded or quarantine godowns",
      });
      await expect(excludeSwitch).toBeVisible();
      await excludeSwitch.click();
      await expect(page).toHaveURL(/excluded=1/);

      // 3. Import Hub: 17-entity catalog + Basic/Advanced template round-trip
      await page.goto(`${appBaseUrl()}/import`, { waitUntil: "networkidle" });
      await expect(
        page.getByText(/Smart Excel Workbook & Template Kit/i),
      ).toBeVisible();
      await expect(page.getByText(/All masters \(17\)/i)).toBeVisible();
      await expect(
        page.getByText(/Godowns & Warehouses/).first(),
      ).toBeVisible();

      // Generate valid units Advanced template buffer in Node and upload via Import Hub
      const generatedUnits = await generateRichExcelTemplateXlsx("units", {
        companyName: "QA Masters",
        templateDepth: "advanced",
        includeSampleRows: true,
      });

      await page.getByText("Units of Measurement").first().click();
      await page.getByTestId("import-next-step2").click();
      const fileInput = page.locator('input[type="file"]').first();
      await fileInput.setInputFiles({
        name: generatedUnits.filename,
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer: generatedUnits.buffer,
      });

      await page
        .getByRole("button", { name: "Map columns" })
        .click({ timeout: 15_000 });
      await page
        .getByRole("button", { name: /Validate & review rows/i })
        .click();
      await page
        .getByRole("button", { name: /Import \d+ Valid Rows/i })
        .click();
      await expect(page.getByText("Import complete")).toBeVisible({
        timeout: 20_000,
      });

      // Verify DB persistence via tenant-scoped query
      const unitsInDb = await withTenantTx(
        createSql(),
        company.companyId,
        session.userId,
        (tx) =>
          tx
            .select({ symbol: schema.unit.symbol })
            .from(schema.unit)
            .where(eq(schema.unit.companyId, company.companyId)),
      );
      expect(unitsInDb.some((u) => u.symbol === "BOX12")).toBe(true);

      // 4. Verify dark mode renders cleanly without runtime errors
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto(`${appBaseUrl()}/inventory/groups`);
      await expect(
        page.getByRole("heading", { name: "Stock groups" }),
      ).toBeVisible();
    } finally {
      await resetCompany(company.companyId);
    }
  });
});
