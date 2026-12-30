import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Decimal from "decimal.js";
import {
  createDraftVoucher,
  postVoucher,
  previewVoucher,
  reverseVoucher,
} from "../../src/index";
import { cleanTallyXml, parseXml } from "../../src/migration/xml";
import { extractEntity } from "../../src/migration/tally";
import type { StockItemRecord } from "../../src/migration/types";

const ROOT = resolve(import.meta.dirname, "../../../..");

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), "utf8");
}

function extractSingleStockItemFromXml(xmlBody: string): StockItemRecord {
  const xml = `<ENVELOPE><BODY><DATA><COLLECTION>${xmlBody}</COLLECTION></DATA></BODY></ENVELOPE>`;
  const parsed = parseXml(cleanTallyXml(xml));
  const extracted = extractEntity(parsed, "stock_item");
  const item = extracted.records[0]?.payload as StockItemRecord | undefined;
  if (!item) throw new Error("Failed to extract stock_item from XML");
  return item;
}

describe("Forensic Accounting Audit — Kernel & Migration", () => {
  it("KNOWN_DEFECT_D1: Tally runImport/commitStockItems posts opening stock to stock_opening and stock_movement without creating a GL Stock-in-Hand opening voucher", async () => {
    const commitSrc = readRepoFile("packages/kernel/src/migration/commit.ts");
    const stockFnStart = commitSrc.indexOf("async function commitStockItems");
    const stockFnEnd = commitSrc.indexOf("async function commitPriceLists");
    const stockFnBody = commitSrc.slice(stockFnStart, stockFnEnd);

    expect(stockFnBody).toContain("INSERT INTO stock_opening");
    expect(stockFnBody).toContain("INSERT INTO stock_movement");
    // Expected: opening stock import must also create/post a GL Stock-in-Hand opening voucher.
    expect(stockFnBody).toContain("INSERT INTO voucher");
  });

  it("KNOWN_DEFECT_D2: extractEntity(stock_item) truncates opening rate from 4dp perBaseRate to 2dp, making qty * rate != openingValue", () => {
    const mapped = extractSingleStockItemFromXml(`
      <STOCKITEM NAME="33 BAG Item">
        <BASEUNITS>BAG</BASEUNITS>
        <OPENINGBALANCE>33 BAG</OPENINGBALANCE>
        <OPENINGRATE>1147.9979/BAG</OPENINGRATE>
        <OPENINGVALUE>-37883.93</OPENINGVALUE>
      </STOCKITEM>
    `);

    const qty = new Decimal(mapped.openingQuantity ?? "0");
    const rate = new Decimal(mapped.openingRate ?? "0");
    const value = new Decimal(mapped.openingValue ?? "0").abs();

    expect(qty.toFixed(4)).toBe("33.0000");
    expect(value.toFixed(2)).toBe("37883.93");
    // Defect: openingRate is rounded to "1148.00", so 33 * 1148.00 = 37884.00 != 37883.93
    expect(
      qty.times(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    ).toBe(value.toFixed(2));
  });

  it("KNOWN_DEFECT_D3: extractEntity(stock_item) allows positive openingQuantity with zero openingRate and zero openingValue", () => {
    const mapped = extractSingleStockItemFromXml(`
      <STOCKITEM NAME="1 PCS Sheet Item">
        <BASEUNITS>Pcs</BASEUNITS>
        <OPENINGBALANCE>1 Pcs</OPENINGBALANCE>
        <OPENINGRATE>0/Pcs</OPENINGRATE>
        <OPENINGVALUE>0</OPENINGVALUE>
      </STOCKITEM>
    `);

    const qty = new Decimal(mapped.openingQuantity ?? "0");
    const rate = new Decimal(mapped.openingRate ?? "0");
    expect(qty.gt(0)).toBe(true);
    // Positive stock opening without valid valuation must either carry non-zero cost or be flagged via openingCostMissing.
    expect(rate.gt(0) || mapped.openingCostMissing === true).toBe(true);
  });

  it("KNOWN_DEFECT_D5: extractEntity(stock_item) collapses num/den to a 6-decimal altConversion ratio causing conversion drift (1/3 * 33 != 11)", () => {
    const mapped = extractSingleStockItemFromXml(`
      <STOCKITEM NAME="Packaged Item">
        <BASEUNITS>BAG</BASEUNITS>
        <ADDITIONALUNITS>Kgs</ADDITIONALUNITS>
        <CONVERSION>1</CONVERSION>
        <DENOMINATOR>3</DENOMINATOR>
      </STOCKITEM>
    `);

    expect(mapped.altConversion).toBe("0.333333");
    // Exact rational ratio must preserve lossless round-trip (33 * 3 / 1 = 99.000000)
    expect(mapped.altRatioNumerator).toBe("1");
    expect(mapped.altRatioDenominator).toBe("3");
    const qty = new Decimal("33");
    const roundTrip = qty
      .times(new Decimal(mapped.altRatioDenominator ?? "1"))
      .div(new Decimal(mapped.altRatioNumerator ?? "1"));
    expect(roundTrip.toFixed(6)).toBe("99.000000");
  });

  it("KNOWN_DEFECT_D6: createDraftVoucher permits allocating a GST-style custom voucher number directly on a draft", async () => {
    const companyUuid = "11111111-1111-4111-8111-111111111111";
    const custUuid = "22222222-2222-4222-8222-222222222222";
    const salesUuid = "33333333-3333-4333-8333-333333333333";

    const fakeTx = {
      select: () => ({
        from: () => ({
          where: () =>
            Object.assign(Promise.resolve([]), { limit: async () => [] }),
        }),
      }),
      insert: () => ({
        values: (vals: Record<string, unknown>) => {
          const rows = [
            {
              id: "11111111-1111-4111-8111-999999999999",
              ...vals,
            },
          ];
          return Object.assign(Promise.resolve(rows), {
            returning: async () => rows,
          });
        },
      }),
      execute: async () => [],
    };

    const res = await createDraftVoucher(
      fakeTx as unknown as Parameters<typeof createDraftVoucher>[0],
      {
        companyId: companyUuid,
        userId: "user-1",
        voucherType: "sales",
        date: "2026-05-01",
        voucherNumber: "NBTC/26-27/0001",
        lines: [
          {
            accountId: custUuid,
            debit: "118.00",
            credit: "0.00",
            isParty: true,
          },
          {
            accountId: salesUuid,
            debit: "0.00",
            credit: "118.00",
            isParty: false,
          },
        ],
      },
    );

    // Expected: a draft must never hold a final Rule-46 serial number ("DRAFT" / draft-prefixed only).
    expect((res.voucher as { voucherNumber: string }).voucherNumber).toBe(
      "DRAFT",
    );
  });

  it("KNOWN_DEFECT_D16: commitGodowns migration drops godown city, state, and address during import", () => {
    const commitSrc = readRepoFile("packages/kernel/src/migration/commit.ts");
    const godownFnStart = commitSrc.indexOf("async function commitGodowns");
    const godownFnEnd = commitSrc.indexOf("async function commitCostCentres");
    const godownInsertBlock = commitSrc.slice(godownFnStart, godownFnEnd);
    expect(godownInsertBlock).toContain("state");
    expect(godownInsertBlock).toContain("city");
  });

  it("KNOWN_DEFECT_S0_04: stock_journal skips balance validation in previewVoucher/postVoucher yet still mutates account_balance", () => {
    const preview = previewVoucher({
      companyId: "11111111-1111-4111-8111-111111111111",
      userId: "user-1",
      voucherType: "stock_journal",
      date: "2026-05-01",
      lines: [
        {
          accountId: "22222222-2222-4222-8222-222222222222",
          debit: "1000.00",
          credit: "0.00",
        },
        {
          accountId: "33333333-3333-4333-8333-333333333333",
          debit: "0.00",
          credit: "100.00",
        },
      ],
    });

    // Defect: unbalanced stock_journal (Dr 1000 != Cr 100) reports isBalanced = true!
    expect(preview.isBalanced).toBe(false);

    const kernelSrc = readRepoFile("packages/kernel/src/index.ts");
    expect(kernelSrc).toContain('v.voucherType !== "stock_journal"');
    expect(typeof postVoucher).toBe("function");
  });

  it("KNOWN_DEFECT_S0_05: kernel reverseVoucher does not reverse stock_movement, bill_allocation, or gst_document rows", () => {
    expect(typeof reverseVoucher).toBe("function");
    const kernelSrc = readRepoFile("packages/kernel/src/index.ts");
    const revFnStart = kernelSrc.indexOf(
      "export async function reverseVoucher",
    );
    const revFnEnd = kernelSrc.indexOf("export async function amendVoucher");
    const revBody = kernelSrc.slice(revFnStart, revFnEnd);

    expect(revBody).toContain("stock_movement");
    expect(revBody).toContain("bill_allocation");
    expect(revBody).toContain("gst_document");
  });
});
