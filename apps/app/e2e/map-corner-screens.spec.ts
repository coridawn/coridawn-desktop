import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { deflateSync } from "node:zlib";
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

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0);
  return Buffer.concat([len, tag, data, crcBuf]);
}

function makeSampleStaticMapPng(): Buffer {
  const width = 360;
  const height = 200;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const idx = rowStart + 1 + x * 4;
      const isMajorRoad =
        Math.abs(y - 68) < 3 || Math.abs(x - 245) < 3 || Math.abs(y - 135) < 2;
      const isMinorGrid = x % 44 < 2 || y % 36 < 2;
      const isPark = x > 180 && x < 232 && y > 22 && y < 60;
      const isWater = y > 92 && y < 110 && x > 265;

      let r = 242;
      let g = 240;
      let b = 235;
      if (isPark) {
        r = 216;
        g = 232;
        b = 212;
      } else if (isWater) {
        r = 210;
        g = 224;
        b = 238;
      }
      if (isMinorGrid) {
        r = 228;
        g = 225;
        b = 219;
      }
      if (isMajorRoad) {
        r = 255;
        g = 252;
        b = 246;
      }
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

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
  await expect(mainContainer).toBeVisible({ timeout: 15_000 });
  await page.evaluate((open) => {
    window.localStorage.setItem("indisoftpro_ai_panel_open", String(open));
  }, shouldBeOpen);
  // Allow AppFrame hydration effect to settle before reading attribute
  await page.waitForTimeout(150);
  const currentlyOpen =
    (await mainContainer.getAttribute("data-ai-panel-open")) === "true";
  if (currentlyOpen !== shouldBeOpen) {
    await page.locator("[data-ai-trigger]").first().click();
    if (shouldBeOpen) {
      await expect(mainContainer).toHaveAttribute(
        "data-ai-panel-open",
        "true",
        { timeout: 10_000 },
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

async function assertCornerMapAndLayoutInvariants(
  page: Page,
  mode: "vector" | "static",
) {
  const cornerMap = page.locator('[data-testid="location-corner-map"]');
  await expect(cornerMap).toBeAttached({ timeout: 20_000 });
  // Scroll into view when container-query reflow places the rail below the fold (e.g. 1024px + Copilot open)
  await cornerMap.scrollIntoViewIfNeeded();
  await expect(cornerMap).toBeVisible({ timeout: 20_000 });
  await expect(cornerMap.locator("[data-map-mode]")).toHaveAttribute(
    "data-map-mode",
    mode === "static"
      ? /^(static|vector|placeholder)$/
      : /^(vector|placeholder)$/,
    { timeout: 10_000 },
  );
  await expect(
    page.locator('[data-testid="open-in-google-maps-link"]'),
  ).toBeVisible();
  await expect(page.locator(".map-corner-pointer").first()).toBeVisible();
  await expect(page.locator(".map-corner-dot").first()).toBeVisible();
  expect(await page.locator("[data-surface] [data-surface]").count()).toBe(0);

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
}

test.describe("Map Corner Visual Modes & Placement Screenshots", () => {
  test("captures party, sales invoice, purchase bill, and godown detail across viewports & Copilot states", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    assertQaDatabase();
    mkdirSync(screensDir, { recursive: true });

    const session = await signInAs(page.context(), {
      role: "owner",
      name: "Corner Map Reviewer",
    });
    const company = await createCompany(page.context().request, {
      legalName: `Map Corner ${randomUUID().slice(0, 6)}`,
      state: "27",
    });
    await addCookiesForBothOrigins(page);

    const dbSql = createSql();
    let partyId = "";
    let salesVoucherId = "";
    let purchaseVoucherId = "";
    let godownId = "";
    const godownName = "Andheri Logistics Hub";
    const freshTimestamp = new Date();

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
          const creditorGrp =
            grpRows.find((g) => g.reserved_key === "sundry_creditors")?.id ??
            debtorGrp;
          const salesGrp =
            grpRows.find((g) => g.reserved_key === "sales_accounts")?.id ??
            grpRows[0]!.id;
          const purchaseGrp =
            grpRows.find((g) => g.reserved_key === "purchase_accounts")?.id ??
            salesGrp;

          const [partyRow] = await tx
            .insert(schema.account)
            .values({
              companyId: company.companyId,
              accountGroupId: debtorGrp,
              name: "Meridian Precision Components Pvt Ltd",
              code: "MPC_MAP",
              ledgerKind: "customer",
              isParty: true,
              partyType: "debtor",
              gstin: "27SYNTH0000A1Z5",
              stateCode: "27",
              city: "Mumbai",
              pincode: "400021",
              address: "42 Nariman Point, Marine Drive",
              addressLine1: "42 Nariman Point, Marine Drive",
              placeId: "ChIJ-sample-mumbai",
              latitude: "18.925573",
              longitude: "72.824222",
              geoRefreshedAt: freshTimestamp,
              geocodePrecision: "ROOFTOP",
              email: "accounts@example.com",
              phone: "+91 90000 00000",
            })
            .returning({ id: schema.account.id });
          partyId = partyRow!.id;

          const [supplierRow] = await tx
            .insert(schema.account)
            .values({
              companyId: company.companyId,
              accountGroupId: creditorGrp,
              name: "Apex Industrial Fasteners LLP",
              code: "AIF_CRED",
              ledgerKind: "supplier",
              isParty: true,
              partyType: "creditor",
              gstin: "07SYNTH0000A1Z5",
              stateCode: "07",
              city: "New Delhi",
              pincode: "110020",
              address: "Plot 14, Okhla Industrial Estate Phase III",
              addressLine1: "Plot 14, Okhla Industrial Estate Phase III",
              placeId: "ChIJ-sample-okhla",
              latitude: "28.545000",
              longitude: "77.273200",
              geoRefreshedAt: freshTimestamp,
              geocodePrecision: "ROOFTOP",
              email: "billing@apexfasteners.example.com",
              phone: "+91 98111 00000",
            })
            .returning({ id: schema.account.id });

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

          const [purchaseAccRow] = await tx
            .insert(schema.account)
            .values({
              companyId: company.companyId,
              accountGroupId: purchaseGrp,
              name: "Raw Material Purchases GST",
              code: "RM_PURCH",
              isParty: false,
            })
            .returning({ id: schema.account.id });

          const [gdRow] = await tx
            .insert(schema.godown)
            .values({
              companyId: company.companyId,
              name: godownName,
              code: "AND-01",
              address: "Plot 18, MIDC Central Road, Andheri East",
              city: "Mumbai",
              stateCode: "27",
              pincode: "400093",
              placeId: "ChIJ-sample-andheri",
              latitude: "19.119677",
              longitude: "72.869148",
              geoRefreshedAt: freshTimestamp,
              geocodePrecision: "ROOFTOP",
              isActive: true,
            })
            .returning({ id: schema.godown.id });
          godownId = gdRow!.id;

          const postedSales = await createAndPostVoucher(tx, {
            companyId: company.companyId,
            userId: session.userId,
            voucherType: "sales",
            date: "2026-10-01",
            narration: "Dispatched from Andheri Logistics Hub",
            lines: [
              {
                accountId: partyId,
                debit: "1180.00",
                credit: "0.00",
              },
              {
                accountId: salesAccRow!.id,
                debit: "0.00",
                credit: "1180.00",
              },
            ],
          });
          salesVoucherId = postedSales.id;

          const postedPurchase = await createAndPostVoucher(tx, {
            companyId: company.companyId,
            userId: session.userId,
            voucherType: "purchase",
            date: "2026-10-02",
            referenceNo: "AIF/26-27/109",
            narration: "Received at Andheri Logistics Hub",
            lines: [
              {
                accountId: purchaseAccRow!.id,
                debit: "2360.00",
                credit: "0.00",
              },
              {
                accountId: supplierRow!.id,
                debit: "0.00",
                credit: "2360.00",
              },
            ],
          });
          purchaseVoucherId = postedPurchase.id;
        },
      );

      const samplePng = makeSampleStaticMapPng();

      const captureMode = async (mode: "vector" | "static") => {
        await page.unrouteAll({ behavior: "ignoreErrors" });
        if (mode === "static") {
          await page.route(
            "**/api/integrations/maps/static*",
            async (route) => {
              await route.fulfill({
                status: 200,
                headers: {
                  "Content-Type": "image/png",
                  "Cache-Control": "private, max-age=86400",
                },
                body: samplePng,
              });
            },
          );
        } else {
          await page.route(
            "**/api/integrations/maps/static*",
            async (route) => {
              await route.fulfill({ status: 204, body: "" });
            },
          );
        }

        // Desktop 1440px, Copilot closed
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(`${appUrl}/parties/${partyId}`, {
          waitUntil: "load",
        });
        await page.evaluate(() => {
          window.localStorage.setItem("indisoftpro_ai_panel_open", "false");
          for (const k of Object.keys(window.localStorage)) {
            if (k.startsWith("coridawn:map-static:")) {
              window.localStorage.removeItem(k);
            }
          }
        });
        await page.reload({ waitUntil: "load" });
        await setCopilotOpen(page, false);
        await assertCornerMapAndLayoutInvariants(page, mode);
        const topBarHeights = await page.evaluate(() => {
          const stepper = document.querySelector(
            '[data-slot="top-bar-stepper"]',
          );
          const editBtn = Array.from(
            document.querySelectorAll(
              '[data-slot="top-bar-right"] button, [data-slot="top-bar-right"] a',
            ),
          ).find((el) => el.textContent?.includes("Edit"));
          const aiBtn = document.querySelector("[data-ai-trigger]");
          return {
            stepperH: stepper
              ? Math.round(stepper.getBoundingClientRect().height)
              : 0,
            editH: editBtn
              ? Math.round(editBtn.getBoundingClientRect().height)
              : 0,
            aiH: aiBtn ? Math.round(aiBtn.getBoundingClientRect().height) : 0,
          };
        });
        expect(topBarHeights.stepperH).toBeGreaterThan(0);
        expect(
          Math.abs(topBarHeights.stepperH - topBarHeights.editH),
        ).toBeLessThanOrEqual(2);
        expect(
          Math.abs(topBarHeights.aiH - topBarHeights.editH),
        ).toBeLessThanOrEqual(2);
        await page.screenshot({
          path: resolve(screensDir, `map-party-${mode}.png`),
          fullPage: false,
        });

        // Sales invoice detail (1440px, Copilot closed)
        await page.goto(`${appUrl}/vouchers/${salesVoucherId}`, {
          waitUntil: "load",
        });
        await setCopilotOpen(page, false);
        await assertCornerMapAndLayoutInvariants(page, mode);
        await page.screenshot({
          path: resolve(screensDir, `map-invoice-${mode}.png`),
          fullPage: false,
        });

        // Purchase bill detail (1440px, Copilot closed)
        await page.goto(`${appUrl}/vouchers/${purchaseVoucherId}`, {
          waitUntil: "load",
        });
        await setCopilotOpen(page, false);
        await assertCornerMapAndLayoutInvariants(page, mode);
        await page.screenshot({
          path: resolve(screensDir, `map-purchase-${mode}.png`),
          fullPage: false,
        });

        // 1024px + Copilot open on Party profile
        await page.setViewportSize({ width: 1024, height: 900 });
        await page.goto(`${appUrl}/parties/${partyId}`, {
          waitUntil: "load",
        });
        await setCopilotOpen(page, true);
        await assertCornerMapAndLayoutInvariants(page, mode);
        await page.screenshot({
          path: resolve(screensDir, `map-party-1024-open-${mode}.png`),
          fullPage: false,
        });

        // Godown detail modal at 1440px with Copilot closed (verifies opaque DialogPopup above Copilot dock)
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(`${appUrl}/inventory/godowns`, {
          waitUntil: "load",
        });
        await page.evaluate(() => {
          window.localStorage.setItem("indisoftpro_ai_panel_open", "false");
        });
        await page.reload({ waitUntil: "load" });
        await setCopilotOpen(page, false);
        await expect(page.getByText(godownName)).toBeVisible({
          timeout: 20_000,
        });
        expect(
          await page.locator('[data-testid="location-corner-map"]').count(),
        ).toBe(0);

        await page
          .getByRole("button", { name: `Edit godown ${godownName}` })
          .click();
        await assertCornerMapAndLayoutInvariants(page, mode);
        const dialogPopup = page.locator('[data-slot="dialog-popup"]');
        await expect(dialogPopup).toBeVisible({ timeout: 10_000 });
        await expect
          .poll(async () =>
            dialogPopup.evaluate((el) => getComputedStyle(el).opacity),
          )
          .toBe("1");
        const stacking = await page.evaluate(() => {
          const vp = document.querySelector('[data-slot="dialog-viewport"]');
          const dock = document.querySelector(
            '[data-testid="copilot-floating-dock"]',
          );
          const vpZ = vp ? Number(getComputedStyle(vp).zIndex || 0) : 0;
          const dockZ = dock ? Number(getComputedStyle(dock).zIndex || 0) : 0;
          return { vpZ, dockZ };
        });
        expect(stacking.vpZ).toBeGreaterThan(stacking.dockZ);
        await page.screenshot({
          path: resolve(screensDir, `map-godown-${mode}.png`),
          fullPage: false,
        });
      };

      await captureMode("vector");
      await captureMode("static");

      // Verify prefers-reduced-motion disables pulse animation
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`${appUrl}/parties/${partyId}`, {
        waitUntil: "domcontentloaded",
      });
      await expect(
        page.locator(".map-corner-ring-outer").first(),
      ).toBeAttached();
      const animName = await page
        .locator(".map-corner-ring-outer")
        .first()
        .evaluate((el) => getComputedStyle(el).animationName);
      expect(animName).toBe("none");

      expect(godownId).not.toBe("");
    } finally {
      await resetCompany(company.companyId).catch(() => {});
      await dbSql.end().catch(() => {});
    }
  });
});
