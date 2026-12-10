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
        Math.abs(y - 68) < 3 ||
        Math.abs(x - 245) < 3 ||
        Math.abs(y - 135) < 2;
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

test.describe("Map Corner Visual Modes & Placement Screenshots", () => {
  test("captures party, sales invoice, and godown detail without key (vector) and with key (static proxy)", async ({
    page,
  }) => {
    test.setTimeout(240_000);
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
    let voucherId = "";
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
          const salesGrp =
            grpRows.find((g) => g.reserved_key === "sales_accounts")?.id ??
            grpRows[0]!.id;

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
              isActive: true,
            })
            .returning({ id: schema.godown.id });
          godownId = gdRow!.id;

          const posted = await createAndPostVoucher(tx, {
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
          voucherId = posted.id;
        },
      );

      await page.setViewportSize({ width: 1440, height: 900 });
      const samplePng = makeSampleStaticMapPng();

      const captureMode = async (mode: "vector" | "static") => {
        await page.unrouteAll({ behavior: "ignoreErrors" });
        if (mode === "static") {
          await page.route("**/api/integrations/maps/static*", async (route) => {
            await route.fulfill({
              status: 200,
              headers: {
                "Content-Type": "image/png",
                "Cache-Control": "private, max-age=86400",
              },
              body: samplePng,
            });
          });
        } else {
          await page.route("**/api/integrations/maps/static*", async (route) => {
            await route.fulfill({ status: 204, body: "" });
          });
        }

        // Clear daily localStorage cache before each mode pass
        await page.goto(`${appUrl}/parties/${partyId}`, {
          waitUntil: "domcontentloaded",
        });
        await page.evaluate(() => {
          for (const k of Object.keys(window.localStorage)) {
            if (k.startsWith("coridawn:map-static:")) {
              window.localStorage.removeItem(k);
            }
          }
        });
        await page.reload({ waitUntil: "domcontentloaded" });

        await expect(
          page.locator('[data-testid="location-corner-map"]'),
        ).toBeVisible({ timeout: 20_000 });
        await expect(
          page.locator(`[data-map-mode="${mode}"]`),
        ).toBeVisible({ timeout: 10_000 });
        await expect(
          page.locator('[data-testid="open-in-google-maps-link"]'),
        ).toBeVisible();
        expect(
          await page.locator("[data-surface] [data-surface]").count(),
        ).toBe(0);
        await page.screenshot({
          path: resolve(screensDir, `map-party-${mode}.png`),
          fullPage: false,
        });

        // Sales invoice detail rail
        await page.goto(`${appUrl}/vouchers/${voucherId}`, {
          waitUntil: "domcontentloaded",
        });
        await expect(
          page.locator('[data-testid="location-corner-map"]'),
        ).toBeVisible({ timeout: 20_000 });
        await expect(
          page.locator(`[data-map-mode="${mode}"]`),
        ).toBeVisible({ timeout: 10_000 });
        expect(
          await page.locator("[data-surface] [data-surface]").count(),
        ).toBe(0);
        await page.screenshot({
          path: resolve(screensDir, `map-invoice-${mode}.png`),
          fullPage: false,
        });

        // Godown detail modal (must NOT appear on list row, only inside detail edit dialog)
        await page.goto(`${appUrl}/inventory/godowns`, {
          waitUntil: "domcontentloaded",
        });
        await expect(page.getByText(godownName)).toBeVisible({
          timeout: 20_000,
        });
        expect(
          await page.locator('[data-testid="location-corner-map"]').count(),
        ).toBe(0);

        await page
          .getByRole("button", { name: `Edit godown ${godownName}` })
          .click();
        await expect(
          page.locator('[data-testid="location-corner-map"]'),
        ).toBeVisible({ timeout: 15_000 });
        await expect(
          page.locator(`[data-map-mode="${mode}"]`),
        ).toBeVisible({ timeout: 10_000 });
        await page.screenshot({
          path: resolve(screensDir, `map-godown-${mode}.png`),
          fullPage: false,
        });
      };

      await captureMode("vector");
      await captureMode("static");
      expect(godownId).not.toBe("");
    } finally {
      await resetCompany(company.companyId).catch(() => {});
      await dbSql.end().catch(() => {});
    }
  });
});
