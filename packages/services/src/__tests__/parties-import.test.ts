import { describe, expect, it } from "vitest";
import { parsePartyImport } from "../parties/import";

// Minimal inline-string workbook fixture for the XLSX reader.
const XLSX_FIXTURE =
  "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";

describe("party import", () => {
  it("reads a valid .xlsx worksheet", async () => {
    const parsed = await parsePartyImport({
      name: "parties.xlsx",
      data: Buffer.from(XLSX_FIXTURE, "base64"),
    });

    expect(parsed.rows).toEqual([
      {
        line: 2,
        name: "Excel Customer",
        side: "debtor",
        gstin: "27AAPFU0939F1ZV",
        stateCode: null,
        email: null,
        phone: null,
        creditLimit: null,
        creditPeriodDays: null,
      },
    ]);
    expect(parsed.problems).toEqual([]);
  });

  it("normalises party data and reports invalid rows by source line", async () => {
    const parsed = await parsePartyImport({
      name: "parties.csv",
      data: [
        "Name,Party Type,GSTIN,State Code,Email,Phone,Credit Limit,Credit Days",
        '"A, customer",customer,27AAPFU0939F1ZV,27,qa@example.test,9876543210,125.5,30',
        "",
        "Invalid GSTIN,supplier,27AAPFU0939F1ZA,,,,,",
        "Duplicate customer,debtor,,,,,,",
        "Duplicate customer,supplier,,,,,,",
      ].join("\r\n"),
    });

    expect(parsed.rows).toEqual([
      {
        line: 2,
        name: "A, customer",
        side: "debtor",
        gstin: "27AAPFU0939F1ZV",
        stateCode: "27",
        email: "qa@example.test",
        phone: "9876543210",
        creditLimit: "125.50",
        creditPeriodDays: 30,
      },
      {
        line: 5,
        name: "Duplicate customer",
        side: "debtor",
        gstin: null,
        stateCode: null,
        email: null,
        phone: null,
        creditLimit: null,
        creditPeriodDays: null,
      },
    ]);
    expect(parsed.problems).toEqual([
      {
        line: 4,
        message: "GSTIN checksum mismatch: expected 'V', got 'A'",
      },
      {
        line: 6,
        message: "This party name appears more than once in the file.",
      },
    ]);
  });

  it("requires the party name and type columns and rejects invalid credit values", async () => {
    await expect(
      parsePartyImport({
        name: "parties.csv",
        data: "Name,Email\nCustomer,qa@example.test",
      }),
    ).rejects.toThrow('The file must include "Name" and "Party Type" columns.');

    const parsed = await parsePartyImport({
      name: "parties.csv",
      data: "Name,Party Type,Credit Limit,Credit Days\nCustomer,customer,-1,1.5",
    });
    expect(parsed.rows).toEqual([]);
    expect(parsed.problems).toEqual([
      {
        line: 2,
        message:
          "Credit Limit must be non-negative with up to 2 decimal places. Credit Days must be a non-negative whole number.",
      },
    ]);
  });
});
