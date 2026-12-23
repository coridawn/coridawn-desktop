import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Decimal from "decimal.js";
import { parseDemoCliArgs } from "../cli";
import {
  generateThreeCompanyDemoDataset,
  verifyThreeCompanyDataset,
} from "../companies/index";
import {
  assertBalancedLines,
  buildTrailingMonthWindows,
  computeGstBreakdown,
  computeTdsDetail,
} from "../companies/ledger-math";

const FIXED_AS_OF = "2026-11-21";
const FIXED_SEED = 20250401;

describe("P2-01 18-Month 3-Company Indian Demo Seeder", () => {
  it("generates an exact 18-month trailing window ending on asOf", () => {
    const windows = buildTrailingMonthWindows(FIXED_AS_OF, 18);
    assert.equal(windows.length, 18);
    assert.equal(windows[0]!.monthKey, "2025-06");
    assert.equal(windows[17]!.monthKey, "2026-11");
    assert.equal(windows[17]!.lastDay, FIXED_AS_OF);
  });

  it("computes intra-state CGST+SGST and inter-state IGST with odd-paisa precision", () => {
    const intra = computeGstBreakdown({
      supplyType: "b2b",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      hsnSac: "1904",
      gstRatePercent: "5",
      taxableValue: "100.02",
    });
    assert.equal(intra.isInterState, false);
    assert.equal(intra.igst, "0.00");
    // 100.02 * 5% = 5.001 -> 5.00 -> 2.50 + 2.50
    assert.equal(
      new Decimal(intra.cgst).plus(intra.sgst).toFixed(2),
      intra.totalTax,
    );

    const odd = computeGstBreakdown({
      supplyType: "b2b",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      hsnSac: "1904",
      gstRatePercent: "5",
      taxableValue: "100.25",
    });
    // 100.25 * 5% = 5.0125 -> 5.01 -> CGST 2.51, SGST 2.50 (exact sum)
    assert.equal(
      new Decimal(odd.cgst).plus(odd.sgst).toFixed(2),
      odd.totalTax,
    );

    const inter = computeGstBreakdown({
      supplyType: "b2b",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "29",
      hsnSac: "1904",
      gstRatePercent: "18",
      taxableValue: "1000.00",
    });
    assert.equal(inter.isInterState, true);
    assert.equal(inter.cgst, "0.00");
    assert.equal(inter.sgst, "0.00");
    assert.equal(inter.igst, "180.00");
  });

  it("computes TDS 194C and 194J deductions accurately", () => {
    const tds194j = computeTdsDetail({
      section: "194J",
      deducteePan: "ABCPV8821K",
      baseAmount: "75000.00",
      ratePercent: "10",
    });
    assert.equal(tds194j.tdsAmount, "7500.00");
    assert.equal(tds194j.netPayable, "67500.00");

    const tds194c = computeTdsDetail({
      section: "194C",
      deducteePan: "AACCA4102M",
      baseAmount: "42000.00",
      ratePercent: "2",
    });
    assert.equal(tds194c.tdsAmount, "840.00");
    assert.equal(tds194c.netPayable, "41160.00");
  });

  it("rejects unbalanced double-entry voucher lines", () => {
    assert.throws(
      () =>
        assertBalancedLines("TEST/001", [
          {
            accountCode: "1000",
            accountName: "Cash",
            debit: "100.00",
            credit: "0.00",
            narration: "dr",
          },
          {
            accountCode: "4000",
            accountName: "Sales",
            debit: "0.00",
            credit: "99.99",
            narration: "cr",
          },
        ]),
      /Zero-sum invariant failed/,
    );
  });

  it("builds 3 deterministic 18-month companies passing all verification checks", () => {
    const ds1 = generateThreeCompanyDemoDataset({
      asOf: FIXED_AS_OF,
      seed: FIXED_SEED,
      months: 18,
    });
    const ds2 = generateThreeCompanyDemoDataset({
      asOf: FIXED_AS_OF,
      seed: FIXED_SEED,
      months: 18,
    });

    const report = verifyThreeCompanyDataset(ds1);
    assert.equal(
      report.passed,
      true,
      `Expected all checks to pass: ${JSON.stringify(report.checks.filter((c) => !c.passed))}`,
    );

    // Determinism check: identical totals & voucher counts across runs
    assert.deepEqual(
      ds1.companies.map((c) => ({ slug: c.slug, summary: c.summary })),
      ds2.companies.map((c) => ({ slug: c.slug, summary: c.summary })),
    );

    const fmcg = ds1.companies.find((c) => c.key === "fmcg_distributor")!;
    assert.equal(fmcg.godowns.length, 3);
    assert.equal(fmcg.gstr2bMismatches?.length, 3);

    const mfg = ds1.companies.find((c) => c.key === "manufacturing_sme")!;
    assert.ok((mfg.bomRecipes?.length ?? 0) >= 2);
    assert.ok((mfg.msmeVendors?.length ?? 0) >= 3);

    const svc = ds1.companies.find((c) => c.key === "services_agency")!;
    assert.equal(svc.summary.draftCount, 2);
    assert.ok(svc.vouchers.some((v) => v.gst?.supplyType === "rcm"));
    assert.ok(svc.vouchers.some((v) => v.tds?.section === "194J"));
    assert.ok(svc.vouchers.some((v) => v.tds?.section === "194C"));
  });

  it("parses legacy and new CLI flags without breaking existing commands", () => {
    const legacy = parseDemoCliArgs(["verify", "--company=showcase", "--json"]);
    assert.equal(legacy.command, "verify");
    assert.equal(legacy.company, "showcase");
    assert.equal(legacy.months, 18);
    assert.equal(legacy.json, true);

    const trio = parseDemoCliArgs([
      "preview-trio",
      "--company=trio",
      "--months=18",
      "--dry-run",
      "--as-of=2026-11-21",
    ]);
    assert.equal(trio.command, "preview-trio");
    assert.equal(trio.company, "trio");
    assert.equal(trio.months, 18);
    assert.equal(trio.dryRun, true);
    assert.equal(trio.asOf, "2026-11-21");
  });
});
