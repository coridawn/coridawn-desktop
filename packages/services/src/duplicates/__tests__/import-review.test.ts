import { describe, expect, it } from "vitest";
import {
  revalidateImportRowPure,
  reviewImportRowsPure,
  type ExistingImportEntityRecord,
  type ImportReviewInputRow,
} from "../import-review";

function rec(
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

describe("M2 import-review dry-run engine & 20k benchmark", () => {
  it("classifies all 5 buckets deterministically", () => {
    const existing: ExistingImportEntityRecord[] = [
      rec("ex-1", "Havells MCB 16A", { sku: "HAV-16A" }),
      rec("ex-2", "Havells Modular Switch 6A"),
      rec("ex-3", "PVC Pipe 20mm"),
    ];

    const rows: ImportReviewInputRow[] = [
      {
        rowIndex: 0,
        rowNumber: 2,
        values: { name: "Brand New Brass Valve" },
        rawCells: ["Brand New Brass Valve"],
        errors: [],
      },
      {
        rowIndex: 1,
        rowNumber: 3,
        values: { name: "HAVELLS   MCB 16A" },
        rawCells: ["HAVELLS   MCB 16A"],
        errors: [],
      },
      {
        rowIndex: 2,
        rowNumber: 4,
        values: { name: "brand new brass valve" },
        rawCells: ["brand new brass valve"],
        errors: [],
      },
      {
        rowIndex: 3,
        rowNumber: 5,
        values: { name: "Havells MCB Box Heavy" },
        rawCells: ["Havells MCB Box Heavy"],
        errors: [],
      },
      {
        rowIndex: 4,
        rowNumber: 6,
        values: { name: "" },
        rawCells: [""],
        errors: ["Item name is required."],
      },
      {
        rowIndex: 5,
        rowNumber: 7,
        values: { name: "Havells Modular Swtch 6A" },
        rawCells: ["Havells Modular Swtch 6A"],
        errors: [],
      },
    ];

    const result = reviewImportRowsPure({
      entity: "stock_item",
      existingRecords: existing,
      rows,
    });

    expect(result.rows.map((r) => r.bucket)).toEqual([
      "ready",
      "exact_duplicate_existing",
      "duplicate_in_file",
      "ready",
      "invalid",
      "similar_existing",
    ]);

    expect(result.counts).toMatchObject({
      total: 6,
      ready: 2,
      exact_duplicate_existing: 1,
      duplicate_in_file: 1,
      similar_existing: 1,
      invalid: 1,
    });

    expect(result.rows[1]!.allowedResolutions).toEqual([
      "skip",
      "update_existing",
      "create_anyway",
    ]);
    expect(result.rows[2]!.duplicateInFileOfRowNumber).toBe(2);
    expect(result.rows[5]!.allowedResolutions).toEqual([
      "skip",
      "create_anyway",
    ]);
  });

  it("re-validates a single edited row cleanly into ready", () => {
    const existing = [rec("ex-1", "Havells MCB 16A")];
    const edited = revalidateImportRowPure({
      entity: "stock_item",
      existingRecords: existing,
      row: {
        rowIndex: 1,
        rowNumber: 3,
        values: { name: "Siemens RCBO 32A" },
        rawCells: ["Siemens RCBO 32A"],
        errors: [],
      },
      peerRows: [{ rowNumber: 2, values: { name: "Schneider MCB 10A" } }],
    });

    expect(edited.bucket).toBe("ready");
    expect(edited.defaultResolution).toBe("create");
  });

  it("validates 20,000 rows against 2,000 existing items well under 10s", () => {
    const existing: ExistingImportEntityRecord[] = Array.from(
      { length: 2000 },
      (_, i) =>
        rec(`db-${i}`, `Industrial Valve Type-${i} 20mm`, {
          sku: `VLV-${10000 + i}`,
        }),
    );

    const rows: ImportReviewInputRow[] = Array.from(
      { length: 20_000 },
      (_, i): ImportReviewInputRow => {
        if (i % 50 === 1) {
          return {
            rowIndex: i,
            rowNumber: i + 2,
            values: { name: `Industrial Valve Type-${i % 2000} 20mm` },
            rawCells: [`Industrial Valve Type-${i % 2000} 20mm`],
            errors: [],
          };
        }
        if (i % 50 === 2) {
          return {
            rowIndex: i,
            rowNumber: i + 2,
            values: { name: `Industrial Valv Type-${i % 2000} 20mm` },
            rawCells: [`Industrial Valv Type-${i % 2000} 20mm`],
            errors: [],
          };
        }
        if (i % 50 === 3) {
          return {
            rowIndex: i,
            rowNumber: i + 2,
            values: { name: "" },
            rawCells: [""],
            errors: ["Name is required"],
          };
        }
        return {
          rowIndex: i,
          rowNumber: i + 2,
          values: {
            name: `Custom Fastener Bolt-${i}M`,
            sku: `CF-${20000 + i}`,
          },
          rawCells: [`Custom Fastener Bolt-${i}M`],
          errors: [],
        };
      },
    );

    const t0 = performance.now();
    const res = reviewImportRowsPure({
      entity: "stock_item",
      existingRecords: existing,
      rows,
    });
    const elapsedMs = performance.now() - t0;
    console.log(
      `[M2 benchmark] 20,000 rows validated against 2,000 existing records in ${elapsedMs.toFixed(1)}ms`,
    );

    expect(res.counts.total).toBe(20_000);
    expect(elapsedMs).toBeLessThan(10_000);
    expect(res.counts.exact_duplicate_existing).toBeGreaterThan(0);
    expect(res.counts.similar_existing).toBeGreaterThan(0);
    expect(res.counts.invalid).toBeGreaterThan(0);
    expect(res.counts.ready).toBeGreaterThan(15_000);
  });
});
