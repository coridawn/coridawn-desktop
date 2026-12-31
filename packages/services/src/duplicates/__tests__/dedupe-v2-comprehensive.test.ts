import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { calculateGstinChecksum } from "@coridawn/tax";
import { authorize } from "../../security/rbac";
import {
  DuplicateOverrideForbiddenError,
  detectRowAnomalies,
  buildPriceMedianStats,
  enforceDuplicatesInTx,
  evaluateDuplicateRows,
  reviewImportRowsPure,
  scoreNameSimilarity,
  type ExistingImportEntityRecord,
  type ImportReviewInputRow,
} from "../index";
import type { RawDuplicateCandidateRow } from "../guard";

function rawRec(
  id: string,
  name: string,
  extra?: Partial<RawDuplicateCandidateRow>,
): RawDuplicateCandidateRow {
  return {
    id,
    name,
    sku: null,
    alias: null,
    barcode: null,
    symbol: null,
    code: null,
    gstin: null,
    pan: null,
    parent_id: null,
    is_active: true,
    ...extra,
  };
}

function impRec(
  id: string,
  name: string,
  extra?: Partial<ExistingImportEntityRecord>,
): ExistingImportEntityRecord {
  return {
    id,
    name,
    sku: null,
    alias: null,
    barcode: null,
    symbol: null,
    code: null,
    gstin: null,
    pan: null,
    parentId: null,
    parentName: null,
    ...extra,
  };
}

describe("Dedupe V2 — False-Positive Guardrails, Near-Duplicates, Anomalies, RBAC & Scale", () => {
  describe("False-positive guardrails (MUST NOT flag as duplicates)", () => {
    const nonDupPairs: Array<[string, string, string]> = [
      ["capacity variant", 'MacBook Pro 13" 256GB', 'MacBook Pro 13" 512GB'],
      ["dosage variant", "Paracetamol 500mg Strip", "Paracetamol 650mg Strip"],
      ["dimension variant", "PVC Pipe 2 inch", "PVC Pipe 4 inch"],
      ["apparel size variant", "Cotton Shirt Blue M", "Cotton Shirt Blue L"],
      ["short strings < 4 chars", "Pen", "Pan"],
    ];

    it.each(nonDupPairs)("%s: %s vs %s passes silently", (_label, a, b) => {
      const sim = scoreNameSimilarity(a, b, { entity: "stock_item" });
      expect(sim.score).toBeLessThan(0.7);
      const res = evaluateDuplicateRows("stock_item", { name: b }, [
        rawRec("ex-1", a),
      ]);
      expect(res.hard).toHaveLength(0);
      expect(res.soft).toHaveLength(0);
    });

    it("multi-branch party with same legal name & different valid GSTINs is ADVISORY_WARNING, never hard-blocked", () => {
      const mhPrefix = "27SYNTH0000A1Z";
      const dlPrefix = "07SYNTH0000A1Z";
      const mhGstin = `${mhPrefix}${calculateGstinChecksum(mhPrefix)}`;
      const dlGstin = `${dlPrefix}${calculateGstinChecksum(dlPrefix)}`;
      const res = evaluateDuplicateRows(
        "party",
        {
          name: "Acme Logistics Pvt Ltd",
          gstin: dlGstin,
        },
        [
          rawRec("party-mh", "Acme Logistics Pvt Ltd", {
            gstin: mhGstin,
          }),
        ],
      );
      expect(res.hard).toHaveLength(0);
      expect(res.soft).toHaveLength(1);
      expect(res.soft[0]!.tierClass).toBe("ADVISORY_WARNING");
      expect(res.soft[0]!.isMultiBranch).toBe(true);
      expect(res.soft[0]!.overridable).toBe(true);
      expect(res.soft[0]!.reasons[0]).toMatch(/different gst branch/i);
    });

    it("purchase bill BILL-101 from Vendor A vs Vendor B NEVER collides", () => {
      const res = evaluateDuplicateRows(
        "voucher",
        {
          name: "Vendor Beta Suppliers",
          partyId: "party-b",
          voucherType: "purchase",
          supplierBillNo: "BILL-101",
          financialYear: "2026-27",
          voucherDate: "2026-08-10",
          totalAmount: "15000.00",
        },
        [
          rawRec("v-1", "Vendor Alpha Enterprises", {
            party_id: "party-a",
            voucher_type: "purchase",
            voucher_number: "PUR-001",
            reference_no: "BILL-101",
            fy_key: "2026-27",
            voucher_date: "2026-08-10",
            total_amount: "15000.00",
          }),
        ],
      );
      expect(res.hard).toHaveLength(0);
      expect(res.soft).toHaveLength(0);
    });
  });

  describe("True-positive & near-duplicate detection (MUST catch accurately)", () => {
    it("catches Indian honorific, transliteration & legal suffix variant as LIKELY_DUPLICATE", () => {
      const sim = scoreNameSimilarity(
        "Shree Ganesh Traders Pvt. Ltd.",
        "Sri Ganesh Traders Private Limited",
        { entity: "party" },
      );
      expect(sim.score).toBeGreaterThanOrEqual(0.9);
      const res = evaluateDuplicateRows(
        "party",
        { name: "Sri Ganesh Traders Private Limited" },
        [rawRec("p-1", "Shree Ganesh Traders Pvt. Ltd.")],
      );
      expect(res.hard.length + res.soft.length).toBe(1);
    });

    it("catches token reordering + equivalent unit specs: USB-C Cable 1m vs 1 Meter USB C Cable", () => {
      const sim = scoreNameSimilarity("USB-C Cable 1m", "1 Meter USB C Cable", {
        entity: "stock_item",
      });
      expect(sim.score).toBeGreaterThanOrEqual(0.9);
      const res = evaluateDuplicateRows(
        "stock_item",
        { name: "1 Meter USB C Cable" },
        [rawRec("i-1", "USB-C Cable 1m")],
      );
      expect(res.soft).toHaveLength(1);
      expect(res.soft[0]!.tierClass).toBe("LIKELY_DUPLICATE");
    });

    it("catches close typo in product name: Samung Galaxy S24 vs Samsung Galaxy S24", () => {
      const res = evaluateDuplicateRows(
        "stock_item",
        { name: "Samung Galaxy S24" },
        [rawRec("i-1", "Samsung Galaxy S24")],
      );
      expect(res.soft).toHaveLength(1);
      expect(res.soft[0]!.tierClass).toBe("LIKELY_DUPLICATE");
    });

    it("catches unit symbol case conflict Nos vs NOS as HARD_BLOCK", () => {
      const res = evaluateDuplicateRows(
        "unit",
        { name: "Custom Count", symbol: "NOS" },
        [rawRec("u-1", "Numbers", { symbol: "Nos" })],
      );
      expect(res.hard).toHaveLength(1);
      expect(res.hard[0]!.tierClass).toBe("HARD_BLOCK");
      expect(res.hard[0]!.overridable).toBe(false);
    });

    it("catches formatted supplier bill INV-0042 vs INV/0042 for same vendor in same FY", () => {
      const res = evaluateDuplicateRows(
        "voucher",
        {
          name: "Metro Packaging",
          partyId: "party-1",
          voucherType: "purchase",
          supplierBillNo: "INV/0042",
          financialYear: "2026-27",
        },
        [
          rawRec("v-1", "Metro Packaging", {
            party_id: "party-1",
            voucher_type: "purchase",
            voucher_number: "PUR-10",
            reference_no: "INV-0042",
            fy_key: "2026-27",
          }),
        ],
      );
      expect(res.soft).toHaveLength(1);
      expect(res.soft[0]!.tierClass).toBe("LIKELY_DUPLICATE");
    });

    it("catches double-entry voucher: same vendor + ₹25,000 + 1 day apart with different bill #", () => {
      const res = evaluateDuplicateRows(
        "voucher",
        {
          name: "Metro Packaging",
          partyId: "party-1",
          voucherType: "purchase",
          supplierBillNo: "BILL-NEW-99",
          financialYear: "2026-27",
          voucherDate: "2026-09-15",
          totalAmount: "25000.00",
        },
        [
          rawRec("v-1", "Metro Packaging", {
            party_id: "party-1",
            voucher_type: "purchase",
            voucher_number: "PUR-10",
            reference_no: "BILL-OLD-98",
            fy_key: "2026-27",
            voucher_date: "2026-09-14",
            total_amount: "25000.00",
          }),
        ],
      );
      expect(res.soft).toHaveLength(1);
      expect(res.soft[0]!.tierClass).toBe("LIKELY_DUPLICATE");
      expect(res.soft[0]!.reasons[0]).toMatch(/double entry/i);
    });

    it("catches intra-batch collision inside CSV before any DB write", () => {
      const rows: ImportReviewInputRow[] = [
        {
          rowIndex: 0,
          rowNumber: 5,
          values: { name: "Kajaria Floor Tile 600mm" },
          rawCells: ["Kajaria Floor Tile 600mm"],
          errors: [],
        },
        {
          rowIndex: 1,
          rowNumber: 84,
          values: { name: "kajaria floor tile 600 mm" },
          rawCells: ["kajaria floor tile 600 mm"],
          errors: [],
        },
      ];
      const review = reviewImportRowsPure({
        entity: "stock_item",
        existingRecords: [],
        rows,
      });
      expect(review.rows[1]!.bucket).toBe("duplicate_in_file");
      expect(review.rows[1]!.duplicateInFileOfRowNumber).toBe(5);
    });
  });

  describe("Anomaly detection (GSTIN, State, Outlier >= 5 rows, Journal Dr != Cr)", () => {
    it("flags invalid GSTIN checksum as HARD_BLOCK and state mismatch as ADVISORY_WARNING", () => {
      const validMhPrefix = "27SYNTH0000A1Z";
      const validMhCheck = calculateGstinChecksum(validMhPrefix);
      const validMhGstin = `${validMhPrefix}${validMhCheck}`;
      const wrongCheckChar = validMhCheck === "Z" ? "A" : "Z";
      const invalidMhGstin = `${validMhPrefix}${wrongCheckChar}`;

      const badChecksum = detectRowAnomalies({
        entityKind: "party",
        values: { gstin: invalidMhGstin, state: "Maharashtra" },
      });
      expect(
        badChecksum.some(
          (a) => a.code === "INVALID_GSTIN_CHECKSUM" && !a.overridable,
        ),
      ).toBe(true);

      const mismatch = detectRowAnomalies({
        entityKind: "party",
        values: { gstin: validMhGstin, state: "Delhi" },
      });
      expect(
        mismatch.some(
          (a) => a.code === "GSTIN_STATE_MISMATCH" && a.overridable,
        ),
      ).toBe(true);
    });

    it("flags 15x rate outlier when >= 5 samples exist, but stays silent on 2-row datasets", () => {
      const smallStats = buildPriceMedianStats([
        { category: "Hardware", price: "100" },
        { category: "Hardware", price: "120" },
      ]);
      expect(smallStats.globalMedian).toBeNull();
      const smallOutlier = detectRowAnomalies({
        entityKind: "stock_item",
        values: {
          stockGroup: "Hardware",
          hsnSac: "7318",
          sellingPrice: "1500",
        },
        medianStats: smallStats,
      });
      expect(smallOutlier.some((a) => a.code === "RATE_OUTLIER_HIGH")).toBe(
        false,
      );

      const richStats = buildPriceMedianStats([
        { category: "Hardware", price: "100" },
        { category: "Hardware", price: "105" },
        { category: "Hardware", price: "110" },
        { category: "Hardware", price: "115" },
        { category: "Hardware", price: "120" },
      ]);
      const flagged = detectRowAnomalies({
        entityKind: "stock_item",
        values: {
          stockGroup: "Hardware",
          hsnSac: "7318",
          sellingPrice: "1650",
        },
        medianStats: richStats,
      });
      expect(flagged.some((a) => a.code === "RATE_OUTLIER_HIGH")).toBe(true);
    });

    it("flags unbalanced Journal (Dr != Cr) as non-overridable HARD_BLOCK", () => {
      const anomalies = detectRowAnomalies({
        entityKind: "voucher",
        values: { debitTotal: "5000.00", creditTotal: "4900.00" },
      });
      expect(anomalies).toHaveLength(1);
      expect(anomalies[0]!.code).toBe("UNBALANCED_JOURNAL");
      expect(anomalies[0]!.overridable).toBe(false);
    });
  });

  describe("RBAC permissions & audit logging enforcement", () => {
    it("grants duplicates.override & imports.override_duplicates only to owner/accountant/admin", () => {
      expect(authorize("owner", "duplicates.override").allowed).toBe(true);
      expect(authorize("admin", "imports.override_duplicates").allowed).toBe(
        true,
      );
      expect(
        authorize("accountant", "imports.override_duplicates").allowed,
      ).toBe(true);
      expect(authorize("staff", "duplicates.override").allowed).toBe(false);
      expect(authorize("staff", "imports.override_duplicates").allowed).toBe(
        false,
      );
      expect(authorize("viewer", "duplicates.override").allowed).toBe(false);
      expect(authorize("ca_auditor", "duplicates.override").allowed).toBe(
        false,
      );
    });

    it("throws DuplicateOverrideForbiddenError (403) when staff tries to override a soft match, succeeds & writes audit log when accountant overrides", async () => {
      const insertedTables: string[] = [];
      const mockTx = {
        execute: async (queryObj: unknown) => {
          const text = JSON.stringify(queryObj);
          if (text.includes("pg_extension")) return [{ ok: 1 }];
          if (text.includes("FROM stock_item")) {
            return [
              rawRec(
                "22222222-2222-4222-8222-222222222222",
                "Samsung Galaxy S24",
              ),
            ];
          }
          if (text.includes("INSERT INTO duplicate_override_log")) {
            insertedTables.push("duplicate_override_log");
          }
          return [];
        },
        insert: () => ({
          values: async () => {
            insertedTables.push("audit_log");
            return [];
          },
        }),
      };

      // Staff rejected with 403
      await expect(
        enforceDuplicatesInTx(
          mockTx as unknown as Parameters<typeof enforceDuplicatesInTx>[0],
          {
            companyId: "11111111-1111-4111-8111-111111111111",
            userId: "staff-1",
          },
          "stock_item",
          { name: "Samung Galaxy S24" },
          {
            enforceSoftAck: true,
            acknowledgeSimilar: true,
            userRole: "staff",
          },
        ),
      ).rejects.toBeInstanceOf(DuplicateOverrideForbiddenError);

      // Accountant allowed + writes both override log & immutable audit log
      const ok = await enforceDuplicatesInTx(
        mockTx as unknown as Parameters<typeof enforceDuplicatesInTx>[0],
        { companyId: "11111111-1111-4111-8111-111111111111", userId: "acct-1" },
        "stock_item",
        { name: "Samung Galaxy S24" },
        {
          enforceSoftAck: true,
          overridePolicy: {
            allowDuplicate: true,
            reason: "Authorized promo batch",
          },
          userRole: "accountant",
          createdRecordId: "33333333-3333-4333-8333-333333333333",
        },
      );
      expect(ok.checkResult.soft).toHaveLength(1);
      expect(insertedTables).toContain("duplicate_override_log");
      expect(insertedTables).toContain("audit_log");
    });
  });

  describe("Scale Benchmark: 2,000 incoming rows vs 20,000 existing records", () => {
    it("scans 2,000 rows against 20,000 DB tuples in < 1,500ms", () => {
      const existing: ExistingImportEntityRecord[] = Array.from(
        { length: 20_000 },
        (_, i) =>
          impRec(`ex-${i}`, `Industrial Copper Lug ${i}M Size`, {
            sku: `ICL-${30000 + i}`,
          }),
      );
      const rows: ImportReviewInputRow[] = Array.from(
        { length: 2_000 },
        (_, i) => ({
          rowIndex: i,
          rowNumber: i + 2,
          values: {
            name:
              i % 10 === 0
                ? `Industrial Copper Lug ${i % 2000}M Size`
                : `Precision Terminal Nut ${i}`,
            sku: `PTN-${90000 + i}`,
            hsnSac: "8536",
            sellingPrice: "120",
          },
          rawCells: [`Precision Terminal Nut ${i}`],
          errors: [],
        }),
      );

      const t0 = performance.now();
      const result = reviewImportRowsPure({
        entity: "stock_item",
        existingRecords: existing,
        rows,
      });
      const elapsedMs = performance.now() - t0;
      console.log(
        `[Dedupe V2 Benchmark] 2,000 incoming rows vs 20,000 existing records completed in ${elapsedMs.toFixed(1)}ms`,
      );
      expect(result.counts.total).toBe(2_000);
      expect(elapsedMs).toBeLessThan(1_500);
    });
  });
});

// Keep sql referenced for strict unused-import lint
void sql;
