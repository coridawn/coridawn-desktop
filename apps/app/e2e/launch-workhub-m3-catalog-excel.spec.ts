import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import {
  generateCatalogWorkbookXlsx,
  setCatalogWorkbookItemsCellValues,
  tamperCatalogWorkbookMeta,
} from "@coridawn/importers";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

test.describe("M3 Dynamic ExcelJS Catalog Workbook & Stock Structure Round-Trip", () => {
  test("downloads dynamic catalog workbook, exports catalog, rejects tampered _meta, imports nested ' > ' group + alt-unit conversion through M2 review grid", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    assertQaDatabase();
    await page.setViewportSize({ width: 1440, height: 900 });

    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const session = await signInAs(page.context(), { role: "owner" });
    const company = await createCompany(page.context().request, {
      legalName: `QA M3 Catalog ${randomUUID().slice(0, 8)}`,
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
                name: "Box M3",
                symbol: "BOX3",
                uqc: "BOX",
                isSimple: true,
                decimalPlaces: 0,
              },
            ])
            .onConflictDoNothing();
        },
      );

      // 1. Export catalog (.xlsx) from /items page
      await page.goto(`${appBaseUrl()}/items`, { waitUntil: "networkidle" });
      await expect(
        page.getByRole("heading", { name: "Items", exact: true }),
      ).toBeVisible();

      const [itemsExport] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name: /Export catalog/i }).click(),
      ]);
      expect(itemsExport.suggestedFilename()).toContain(
        "-catalog-advanced.xlsx",
      );

      // 2. Navigate to /import and download dynamic blank catalog template
      await page.goto(`${appBaseUrl()}/import`, { waitUntil: "networkidle" });
      await page
        .getByText("Items & Goods")
        .or(page.getByText("Items"))
        .first()
        .click();
      await page.getByRole("button", { name: /Advanced Mode/i }).click();

      const [blankDownload] = await Promise.all([
        page.waitForEvent("download"),
        page
          .getByRole("button", { name: /Download Blank Template \(\.xlsx\)/i })
          .click(),
      ]);
      expect(blankDownload.suggestedFilename()).toContain(
        "catalog-advanced-template.xlsx",
      );

      // 3. Build edited Advanced workbook for this company with nested ' > ' group path & alt-unit conversion
      const catalogOut = await generateCatalogWorkbookXlsx({
        companyId: company.companyId,
        companyName: "QA M3 Catalog",
        mode: "advanced",
        populated: false,
        units: [
          { name: "Numbers", symbol: "NOS", uqc: "NOS", decimalPlaces: 0 },
          { name: "Box M3", symbol: "BOX3", uqc: "BOX", decimalPlaces: 0 },
        ],
        stockGroups: [
          { name: "Primary", parentName: null, fullPath: "Primary" },
        ],
        stockCategories: [
          { name: "Commercial", parentName: null, fullPath: "Commercial" },
        ],
        godowns: [
          {
            name: "Main Location",
            godownType: "standard",
            allowDirectStock: true,
          },
        ],
      });

      // First test tampered _meta rejection
      const tamperedBuf = await tamperCatalogWorkbookMeta(
        catalogOut.buffer,
        "FOREIGN_TAMPERED",
      );

      await page.getByTestId("import-next-step2").click();
      const fileInput = page.locator('input[type="file"]').first();
      await fileInput.setInputFiles({
        name: "tampered-catalog.xlsx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer: tamperedBuf,
      });
      await expect(
        page.getByText(/Foreign or tampered workbook signature/i),
      ).toBeVisible({
        timeout: 15_000,
      });

      // Now edit valid workbook cleanly and upload
      const validEditedBuf = await setCatalogWorkbookItemsCellValues(
        catalogOut.buffer,
        3,
        {
          1: "Schneider RCBO 32A M3",
          2: "goods",
          3: "Electrical > Protection > RCBO",
          4: "Commercial > Heavy",
          5: "NOS",
          6: 1450,
          7: 1100,
          8: "8536",
          9: "18",
          13: "M3-RCBO-32",
          17: "BOX3",
          18: 12.25,
        },
      );

      await fileInput.setInputFiles({
        name: catalogOut.filename,
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer: validEditedBuf,
      });

      await page
        .getByRole("button", { name: "Map columns" })
        .click({ timeout: 15_000 });
      await page
        .getByRole("button", { name: /Validate & review rows/i })
        .click();
      await expect(
        page.getByRole("button", { name: /Import \d+ Valid Rows/i }),
      ).toBeVisible({ timeout: 15_000 });
      await page
        .getByRole("button", { name: /Import \d+ Valid Rows/i })
        .click();
      await expect(
        page.getByRole("heading", { name: "Import complete" }),
      ).toBeVisible({ timeout: 20_000 });

      // 4. Verify Postgres persistence: item, 3-level ' > ' group path, and item_unit_conversion factor
      const [persistedItem, persistedGroups, persistedConvs] =
        await withTenantTx(
          dbSql,
          company.companyId,
          session.userId,
          async (tx) => [
            await tx
              .select()
              .from(schema.stockItem)
              .where(eq(schema.stockItem.companyId, company.companyId)),
            await tx
              .select()
              .from(schema.stockGroup)
              .where(eq(schema.stockGroup.companyId, company.companyId)),
            await tx
              .select()
              .from(schema.itemUnitConversion)
              .where(
                eq(schema.itemUnitConversion.companyId, company.companyId),
              ),
          ],
        );

      expect(
        persistedItem.some((i) => i.name === "Schneider RCBO 32A M3"),
      ).toBe(true);
      expect(
        persistedGroups.some((g) => g.name === "RCBO" && g.depth === 3),
      ).toBe(true);
      expect(persistedConvs).toHaveLength(1);
      expect(persistedConvs[0]?.factor).toBe("12.250000");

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
