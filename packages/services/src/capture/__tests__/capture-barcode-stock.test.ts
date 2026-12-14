import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sql as drizzleSql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import {
  assertTestDbReachable,
  createSql,
  ensureCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@coridawn/db";
import { createAiConfigStore } from "../../ai/config";
import { createStockMasters } from "../../stock/masters";
import { resolveBarcode, validateGs1Barcode } from "../barcode";
import { extractProductLabel } from "../label-extract";
import {
  confirmStockCountSession,
  createStockCountSession,
  getStockCountSession,
  recordStockCountScan,
} from "../stock-count";

const url = process.env.DATABASE_URL;
const dbReachable = await assertTestDbReachable(url);

describe("Wave 3 GS1 & Product Label Pure/Unit Guards", () => {
  it("validates GS1 check digits for EAN-13, UPC-A, EAN-8, and GTIN-14", () => {
    expect(validateGs1Barcode("8901058000115")).toMatchObject({
      valid: true,
      isGs1Candidate: true,
      format: "EAN-13",
    });
    expect(validateGs1Barcode("036000291452")).toMatchObject({
      valid: true,
      isGs1Candidate: true,
      format: "UPC-A",
    });
    expect(validateGs1Barcode("96385074")).toMatchObject({
      valid: true,
      isGs1Candidate: true,
      format: "EAN-8",
    });
    expect(validateGs1Barcode("10890105800011")).toMatchObject({
      valid: true,
      isGs1Candidate: true,
      format: "GTIN-14",
    });

    const invalid = validateGs1Barcode("8901058000119");
    expect(invalid.valid).toBe(false);
    expect(invalid.expectedCheckDigit).toBe("5");
    expect(invalid.hint).toContain("expected '5'");

    // Internal non-GS1 alphanumeric SKUs remain allowed
    expect(validateGs1Barcode("INT-SKU-42")).toMatchObject({
      valid: true,
      isGs1Candidate: false,
    });
  });

  it("extracts recorded fixture safely without ever assigning GST rates and drops unknown HSN", async () => {
    const scope: ReportScope = {
      companyId: randomUUID(),
      userId: "u-fixture",
      period: {
        key: "this_fy",
        from: "2026-04-01" as IsoDate,
        to: "2027-03-31" as IsoDate,
      },
    };
    const res = await extractProductLabel(scope, {
      barcodeHint: "8901491101837",
    });
    expect(res.mode).toBe("fixture");
    expect(res.suggestion?.mrp).toBe("10.00");
    expect(res.suggestion?.suggestedHsn).toBe("1905");
    expect("gstRate" in (res.suggestion ?? {})).toBe(false);

    const badHsn = await extractProductLabel(scope, {
      fixtureOverride: {
        name: "Custom Pack",
        mrpRaw: "₹ 99.50",
        suggestedHsn: "99999999",
      },
    });
    expect(badHsn.suggestion?.suggestedHsn).toBeNull();
    expect(
      badHsn.warnings.some((w) => w.includes("not found in local HSN master")),
    ).toBe(true);
  });

  it("R1 architecture property: no capture service or API route directly writes posted ledger/stock/bill tables", () => {
    const captureServicesDir = join(process.cwd(), "src/capture");
    const serviceFiles = readdirSync(captureServicesDir).filter((f) =>
      f.endsWith(".ts"),
    );
    const captureApiDir = join(
      process.cwd(),
      "../../apps/app/src/app/api/capture",
    );

    const collectTs = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...collectTs(p));
        else if (entry.name.endsWith(".ts")) out.push(p);
      }
      return out;
    };

    const files = [
      ...serviceFiles.map((f) => join(captureServicesDir, f)),
      ...collectTs(captureApiDir),
    ];
    expect(files.length).toBeGreaterThanOrEqual(8);

    const forbiddenWritePattern =
      /\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:public\.)?(ledger_entry|stock_movement|bill_allocation)\b/i;

    for (const filePath of files) {
      const src = readFileSync(filePath, "utf8");
      expect(
        src,
        `${filePath} must not directly write posted kernel tables`,
      ).not.toMatch(forbiddenWritePattern);
    }
  });
});

describe.runIf(dbReachable)(
  "Wave 3 Barcode, Label AI Gate & Stock Count (Real Postgres 17)",
  () => {
    const sql = dbReachable
      ? createSql(url)
      : (null as unknown as ReturnType<typeof createSql>);
    const masters = createStockMasters();
    let companyA: string;
    let companyB: string;
    const userA = `w3_user_a_${randomUUID().slice(0, 8)}`;
    const userB = `w3_user_b_${randomUUID().slice(0, 8)}`;
    let unitPcsId: string;
    let unitBoxId: string;
    let godownId: string;
    let itemSingleId: string;
    let itemMulti1Id: string;
    let itemMulti2Id: string;

    const scopeA = (): ReportScope => ({
      companyId: companyA,
      userId: userA,
      period: {
        key: "this_fy",
        from: "2026-04-01" as IsoDate,
        to: "2027-03-31" as IsoDate,
      },
    });
    const scopeB = (): ReportScope => ({
      companyId: companyB,
      userId: userB,
      period: {
        key: "this_fy",
        from: "2026-04-01" as IsoDate,
        to: "2027-03-31" as IsoDate,
      },
    });

    beforeAll(async () => {
      validateDbTarget(url!);
      const [a] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES (${"W3 Alpha " + randomUUID()}, ${userA}, '27', '2026-04-01')
      RETURNING id
    `;
      const [b] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES (${"W3 Beta " + randomUUID()}, ${userB}, '29', '2026-04-01')
      RETURNING id
    `;
      companyA = a!.id;
      companyB = b!.id;
      await sql`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES (${companyA}, ${userA}, 'owner', true), (${companyB}, ${userB}, 'owner', true)
    `;

      await withTenantTx(sql, companyA, userA, (tx) =>
        ensureCompanyMasters({ tx, companyId: companyA, userId: userA }),
      );
      await withTenantTx(sql, companyB, userB, (tx) =>
        ensureCompanyMasters({ tx, companyId: companyB, userId: userB }),
      );

      const pcs = await masters.createUnit(scopeA(), {
        name: "W3 Piece",
        symbol: "W3PCS",
        uqc: "PCS",
        isSimple: true,
        decimalPlaces: 2,
      });
      unitPcsId = pcs.id;
      const box = await masters.createUnit(scopeA(), {
        name: "W3 Box",
        symbol: "W3BOX",
        uqc: "BOX",
        isSimple: true,
        decimalPlaces: 2,
      });
      unitBoxId = box.id;

      const gd = await masters.createGodown(scopeA(), {
        name: "W3 Main Store",
        godownType: "standard",
        allowDirectStock: true,
        stateCode: "27",
        city: "Pune",
      });
      godownId = gd.id;

      const single = await masters.createItem(scopeA(), {
        name: "Parle-G Gold 100g",
        sku: "PG-100",
        unitId: unitPcsId,
        defaultGodownId: godownId,
        hsnSac: "1905",
        gstRate: "18.00",
        taxability: "taxable",
        buyingPrice: "8.00",
        sellingPrice: "10.00",
        mrp: "10.00",
        openingDate: "2026-04-01",
        openingBalances: [
          {
            godownId,
            quantity: "10.0000",
            rate: "8.00",
          },
        ],
      });
      itemSingleId = single.id;

      const multi1 = await masters.createItem(scopeA(), {
        name: "Cola Can 330ml Variant A",
        sku: "COLA-A",
        unitId: unitPcsId,
        defaultGodownId: godownId,
        hsnSac: "2202",
        gstRate: "28.00",
        taxability: "taxable",
      });
      itemMulti1Id = multi1.id;

      const multi2 = await masters.createItem(scopeA(), {
        name: "Cola Can 330ml Variant B",
        sku: "COLA-B",
        unitId: unitPcsId,
        defaultGodownId: godownId,
        hsnSac: "2202",
        gstRate: "28.00",
        taxability: "taxable",
      });
      itemMulti2Id = multi2.id;

      await withTenantTx(sql, companyA, userA, async (tx) => {
        await tx.execute(drizzleSql`
        UPDATE public.stock_item SET barcode = '8901491101837'
        WHERE id = ${itemSingleId}::uuid AND company_id = ${companyA}::uuid
      `);
        await tx.execute(drizzleSql`
        UPDATE public.stock_item SET barcode = '8901234567890'
        WHERE id = ${itemMulti1Id}::uuid
          AND company_id = ${companyA}::uuid
      `);
        await tx.execute(drizzleSql`
        UPDATE public.stock_item SET sku = '8901234567890'
        WHERE id = ${itemMulti2Id}::uuid
          AND company_id = ${companyA}::uuid
      `);
        await tx.execute(drizzleSql`
        INSERT INTO public.item_unit_conversion (
          company_id, item_id, base_unit_id, alt_unit_id, factor, role, barcode
        ) VALUES (
          ${companyA}::uuid, ${itemSingleId}::uuid, ${unitPcsId}::uuid, ${unitBoxId}::uuid,
          24.000000, 'purchase', '18901491101834'
        )
      `);
      });
    });

    afterAll(async () => {
      if (sql && companyA && companyB) {
        await sql`DELETE FROM company WHERE id IN (${companyA}::uuid, ${companyB}::uuid)`;
        await sql.end();
      }
    });

    it("resolves single barcode, alt-pack barcode, multi-item chooser, and meets p95 < 100ms locally", async () => {
      const single = await resolveBarcode(scopeA(), "8901491101837", {
        sqlClient: sql,
      });
      expect(single.matchType).toBe("local");
      expect(single.items[0]?.stockItemId).toBe(itemSingleId);
      expect(single.items[0]?.conversionFactor).toBe("1.000000");

      const pack = await resolveBarcode(scopeA(), "18901491101834", {
        sqlClient: sql,
      });
      expect(pack.matchType).toBe("local");
      expect(pack.items[0]?.matchedVia).toBe("unit_conversion");
      expect(pack.items[0]?.conversionFactor).toBe("24.000000");
      expect(pack.items[0]?.unitRole).toBe("purchase");

      const multi = await resolveBarcode(scopeA(), "8901234567890", {
        sqlClient: sql,
      });
      expect(multi.matchType).toBe("multiple");
      expect(multi.items.length).toBe(2);

      // Cross-tenant isolation: company B cannot see company A's item barcode
      const tenantIsolated = await resolveBarcode(scopeB(), "8901491101837", {
        sqlClient: sql,
      });
      expect(tenantIsolated.matchType).toBe("unknown");

      // Performance check: 25 local queries p95 < 100ms
      const durations: number[] = [];
      for (let i = 0; i < 25; i++) {
        const r = await resolveBarcode(scopeA(), "8901491101837", {
          sqlClient: sql,
        });
        durations.push(r.provenance.durationMs);
      }
      durations.sort((a, b) => a - b);
      const p95 = durations[Math.floor(durations.length * 0.95)]!;
      expect(p95).toBeLessThan(100);
    });

    it("fetches Open Food Facts only on opt-in with ODbL attribution and degrades cleanly on timeout", async () => {
      const offBlocked = await resolveBarcode(scopeA(), "3017620422003", {
        allowExternalCatalog: false,
        sqlClient: sql,
      });
      expect(offBlocked.matchType).toBe("unknown");

      const offAllowed = await resolveBarcode(scopeA(), "3017620422003", {
        allowExternalCatalog: true,
        sqlClient: sql,
        fetcher: async () =>
          new Response(
            JSON.stringify({
              status: 1,
              product: {
                product_name: "Nutella 350g",
                brands: "Ferrero",
                quantity: "350 g",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      });
      expect(offAllowed.matchType).toBe("suggested");
      expect(offAllowed.suggestion?.name).toBe("Nutella 350g");
      expect(offAllowed.suggestion?.attribution).toContain("ODbL");

      // Simulated timeout/abort falls back cleanly to unknown without throwing
      const offTimeout = await resolveBarcode(scopeA(), "3017620422010", {
        allowExternalCatalog: true,
        sqlClient: sql,
        fetcher: async () => {
          throw new DOMException("Timed out", "AbortError");
        },
      });
      expect(offTimeout.matchType).toBe("unknown");
    });

    it("enforces BLK-004 consent gate and masks GSTIN/PAN/phone before hosted label extractor", async () => {
      const offRes = await extractProductLabel(scopeA(), {
        barcodeHint: "8909999999999",
        ocrTextHint: "Seller 27AAACP1234A1Z5 phone 9876543210",
      });
      expect(offRes.mode).toBe("manual_entry");
      expect(offRes.consentRequired).toBe(true);

      // Enable consent temporarily in DB & verify masking runs before hostedExtractor sees hint
      await createAiConfigStore().consent(scopeA(), { hostedEnabled: true });
      const prevKey = process.env.GEMINI_API_KEY;
      process.env.GEMINI_API_KEY = "test-placeholder-for-mocked-unit";
      let receivedHint = "";
      try {
        const aiRes = await extractProductLabel(scopeA(), {
          barcodeHint: "8909999999999",
          ocrTextHint:
            "Invoice from 27AAACP1234A1Z5, PAN AAACP1234A, MRP ₹ 55.00",
          hostedExtractor: async (masked) => {
            receivedHint = masked;
            return {
              name: "Scanned Bakery Pack",
              mrpRaw: "₹ 55.00",
              suggestedHsn: "1905",
            };
          },
        });
        expect(receivedHint).not.toContain("27AAACP1234A1Z5");
        expect(receivedHint).not.toContain("AAACP1234A");
        expect(aiRes.mode).toBe("hosted_ai");
        expect(aiRes.suggestion?.mrp).toBe("55.00");
        expect(aiRes.suggestion?.suggestedHsn).toBe("1905");
      } finally {
        if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = prevKey;
        await createAiConfigStore().consent(scopeA(), { hostedEnabled: false });
      }
    });

    it("R15 stock count draft computes variance without touching stock_movement until confirmStockCountSession", async () => {
      const sess = await createStockCountSession(
        scopeA(),
        { godownId, notes: "Shelf A" },
        sql,
      );
      // Expected opening qty = 10.0000 @ 8.00
      await recordStockCountScan(
        scopeA(),
        sess.id,
        {
          stockItemId: itemSingleId,
          deltaQty: "7",
          asOfDate: "2026-11-29" as IsoDate,
        },
        sql,
      );
      const updated = await recordStockCountScan(
        scopeA(),
        sess.id,
        {
          stockItemId: itemSingleId,
          deltaQty: "1",
          asOfDate: "2026-11-29" as IsoDate,
        },
        sql,
      );

      expect(updated.status).toBe("draft");
      expect(updated.lines[0]?.expectedQty).toBe("10.0000");
      expect(updated.lines[0]?.countedQty).toBe("8.0000");
      expect(updated.lines[0]?.varianceQty).toBe("-2.0000");
      expect(updated.lines[0]?.varianceValue).toBe("-16.00");

      // Verify zero count stock movements before confirmation
      const beforeMv = await sql`
      SELECT COUNT(*)::int AS c FROM public.stock_movement
      WHERE company_id = ${companyA}::uuid AND kind = 'count'
    `;
      expect(beforeMv[0]?.c).toBe(0);

      // Cross-tenant RLS prevents companyB from reading session
      await expect(
        getStockCountSession(scopeB(), sess.id, sql),
      ).rejects.toThrow();

      const confirmed = await confirmStockCountSession(scopeA(), sess.id, {
        date: "2026-11-29" as IsoDate,
        sqlClient: sql,
      });
      expect(confirmed.postedCount).toBe(1);
      expect(confirmed.session.status).toBe("posted");

      const afterMv = await sql`
      SELECT COUNT(*)::int AS c FROM public.stock_movement
      WHERE company_id = ${companyA}::uuid AND kind = 'count'
    `;
      expect(afterMv[0]?.c).toBe(1);

      // Double confirmation rejected
      await expect(
        confirmStockCountSession(scopeA(), sess.id, {
          date: "2026-11-29" as IsoDate,
          sqlClient: sql,
        }),
      ).rejects.toThrow(/finalized/);
    });
  },
);
