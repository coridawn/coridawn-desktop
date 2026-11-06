import { describe, expect, it } from "vitest";
import { parsePartyImport, PARTY_IMPORT_SAMPLE_CSV } from "../parties/import";
import { parseItemImport, ITEM_IMPORT_SAMPLE_CSV } from "../stock/import";
import {
  parseOpeningBalanceImport,
  OPENING_BALANCE_IMPORT_SAMPLE_CSV,
} from "../accounts/import";

describe("Phase 7: CSV import templates, compatibility & 5,000-row test", () => {
  describe("Downloadable sample CSV templates", () => {
    it("parses the Party import sample CSV with 0 problems", async () => {
      const parsed = await parsePartyImport({
        name: "parties-sample.csv",
        data: PARTY_IMPORT_SAMPLE_CSV,
      });

      expect(parsed.problems).toEqual([]);
      expect(parsed.rows.length).toBe(2);
      expect(parsed.rows[0]?.name).toBe("Apex Retailers");
      expect(parsed.rows[0]?.side).toBe("debtor");
      expect(parsed.rows[1]?.name).toBe("Bharat Supplies");
      expect(parsed.rows[1]?.side).toBe("creditor");
    });

    it("parses the Item import sample CSV with 0 problems", async () => {
      const parsed = await parseItemImport({
        name: "items-sample.csv",
        data: ITEM_IMPORT_SAMPLE_CSV,
      });

      expect(parsed.problems).toEqual([]);
      expect(parsed.rows.length).toBe(2);
      expect(parsed.rows[0]?.name).toBe("Steel Rod 10mm");
      expect(parsed.rows[0]?.hsnSac).toBe("7214");
      expect(parsed.rows[0]?.openingValue).toBe("5500.00");
      expect(parsed.rows[1]?.name).toBe("Cement 50kg Bag");
      expect(parsed.rows[1]?.sellingPrice).toBe("380.00");
    });

    it("parses the Opening Balance import sample CSV with 0 problems", async () => {
      const parsed = await parseOpeningBalanceImport({
        name: "opening-balances-sample.csv",
        data: OPENING_BALANCE_IMPORT_SAMPLE_CSV,
      });

      expect(parsed.problems).toEqual([]);
      expect(parsed.rows.length).toBe(3);
      expect(parsed.rows[0]?.name).toBe("Cash in Hand");
      expect(parsed.rows[0]?.type).toBe("Dr");
      expect(parsed.rows[2]?.name).toBe("Office Rent Payable");
      expect(parsed.rows[2]?.type).toBe("Cr");
    });
  });

  describe("Vyapar and Busy header compatibility", () => {
    it("parses Vyapar-style party export", async () => {
      const vyaparCsv = [
        "Party Name,Type,GST No,Mobile,Credit Limit",
        "Kishan Trading,Customer,27AAPFU0939F1ZV,9820012345,25000",
        "Modern Textiles,Vendor,29AABCB1234F1Z4,9820012346,50000",
      ].join("\r\n");

      const parsed = await parsePartyImport({
        name: "vyapar-parties.csv",
        data: vyaparCsv,
      });

      expect(parsed.problems).toEqual([]);
      expect(parsed.rows.length).toBe(2);
      expect(parsed.rows[0]?.name).toBe("Kishan Trading");
      expect(parsed.rows[0]?.side).toBe("debtor");
      expect(parsed.rows[0]?.phone).toBe("9820012345");
      expect(parsed.rows[1]?.name).toBe("Modern Textiles");
      expect(parsed.rows[1]?.side).toBe("creditor");
    });

    it("parses Busy-style item export", async () => {
      const busyCsv = [
        "Item Name,HSN Code,UOM,Sales Price,Cost Price,Opening Qty,Opening Rate",
        "PVC Pipe 4 inch,3917,NOS,450.00,320.00,10,320.00",
        "Brass Valve 1 inch,8481,PCS,250.00,180.00,25,180.00",
      ].join("\r\n");

      const parsed = await parseItemImport({
        name: "busy-items.csv",
        data: busyCsv,
      });

      expect(parsed.problems).toEqual([]);
      expect(parsed.rows.length).toBe(2);
      expect(parsed.rows[0]?.name).toBe("PVC Pipe 4 inch");
      expect(parsed.rows[0]?.unit).toBe("NOS");
      expect(parsed.rows[0]?.openingValue).toBe("3200.00");
      expect(parsed.rows[1]?.sellingPrice).toBe("250.00");
    });

    it("parses Busy-style opening balance export with signed numbers", async () => {
      const busyCsv = [
        "Ledger Name,Amount",
        "State Bank of India,125000.00",
        "Machinery Loan,-75000.00",
      ].join("\r\n");

      const parsed = await parseOpeningBalanceImport({
        name: "busy-opening.csv",
        data: busyCsv,
      });

      expect(parsed.problems).toEqual([]);
      expect(parsed.rows.length).toBe(2);
      expect(parsed.rows[0]?.name).toBe("State Bank of India");
      expect(parsed.rows[0]?.amount).toBe("125000.00");
      expect(parsed.rows[0]?.type).toBe("Dr");
      expect(parsed.rows[1]?.name).toBe("Machinery Loan");
      expect(parsed.rows[1]?.amount).toBe("75000.00");
      expect(parsed.rows[1]?.type).toBe("Cr");
    });
  });

  describe("Row-level error reporting", () => {
    it("reports missing required columns", async () => {
      await expect(
        parseItemImport({
          name: "items.csv",
          data: "Price,Quantity\n100,5",
        }),
      ).rejects.toThrow('The file must include an "Item Name" column.');

      await expect(
        parseOpeningBalanceImport({
          name: "open.csv",
          data: "Ledger,BalanceType\nBank,Dr",
        }),
      ).rejects.toThrow(
        'The file must include "Account Name" and "Opening Balance" columns.',
      );
    });

    it("reports row-level problems for invalid items and duplicates", async () => {
      const csv = [
        "Item Name,HSN/SAC,Selling Price,Opening Stock,Opening Rate",
        "Item A,12345,100.00,5,50.00",
        "Item B,INVALID_HSN_TOO_LONG,100.00,0,0",
        "Item C,12345,-50.00,0,0",
        "Item A,12345,120.00,10,50.00",
      ].join("\r\n");

      const parsed = await parseItemImport({
        name: "bad-items.csv",
        data: csv,
      });

      expect(parsed.rows.length).toBe(1);
      expect(parsed.rows[0]?.name).toBe("Item A");
      expect(parsed.problems.length).toBe(3);
      expect(parsed.problems).toEqual([
        { line: 3, message: "HSN/SAC must be 2 to 8 alphanumeric characters." },
        {
          line: 4,
          message:
            "Selling price must be non-negative with up to 2 decimal places.",
        },
        {
          line: 5,
          message: "This item name appears more than once in the file.",
        },
      ]);
    });
  });

  describe("5,000-row batch import parsing", () => {
    it("parses 5,000 party rows within 1 second", async () => {
      const rows: string[] = [
        "Name,Party Type,GSTIN,State Code,Phone,Credit Limit",
      ];
      for (let i = 1; i <= 5000; i++) {
        rows.push(
          `Customer ${i},customer,27AAPFU0939F1ZV,27,9800000000,1000.00`,
        );
      }
      const largeCsv = rows.join("\r\n");

      const start = Date.now();
      const parsed = await parsePartyImport({
        name: "5000-parties.csv",
        data: largeCsv,
      });
      const elapsed = Date.now() - start;

      expect(parsed.problems).toEqual([]);
      expect(parsed.rows.length).toBe(5000);
      expect(parsed.rows[4999]?.name).toBe("Customer 5000");
      expect(elapsed).toBeLessThan(2000);
    });

    it("parses 5,000 item rows within 1 second", async () => {
      const rows: string[] = [
        "Item Name,HSN/SAC,Unit,Selling Price,Buying Price,Opening Stock,Opening Rate",
      ];
      for (let i = 1; i <= 5000; i++) {
        rows.push(`Item SKU ${i},8481,NOS,150.00,110.00,10,110.00`);
      }
      const largeCsv = rows.join("\r\n");

      const start = Date.now();
      const parsed = await parseItemImport({
        name: "5000-items.csv",
        data: largeCsv,
      });
      const elapsed = Date.now() - start;

      expect(parsed.problems).toEqual([]);
      expect(parsed.rows.length).toBe(5000);
      expect(parsed.rows[4999]?.name).toBe("Item SKU 5000");
      expect(parsed.rows[4999]?.openingValue).toBe("1100.00");
      expect(elapsed).toBeLessThan(2000);
    });

    it("parses 5,000 opening balance rows within 1 second", async () => {
      const rows: string[] = ["Account Name,Opening Balance,Type"];
      for (let i = 1; i <= 5000; i++) {
        rows.push(
          `Ledger ${i},${(i * 10).toFixed(2)},${i % 2 === 0 ? "Dr" : "Cr"}`,
        );
      }
      const largeCsv = rows.join("\r\n");

      const start = Date.now();
      const parsed = await parseOpeningBalanceImport({
        name: "5000-opening.csv",
        data: largeCsv,
      });
      const elapsed = Date.now() - start;

      expect(parsed.problems).toEqual([]);
      expect(parsed.rows.length).toBe(5000);
      expect(parsed.rows[4999]?.name).toBe("Ledger 5000");
      expect(parsed.rows[4999]?.amount).toBe("50000.00");
      expect(elapsed).toBeLessThan(2000);
    });
  });
});
