import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Decimal from "decimal.js";
import {
  formatInr,
  formatIsoToDdMmYyyy,
  parseNaturalDate,
  validateGstinChecksum,
} from "../components/entry-flow/indian-states";
import {
  getAccessibleCustomAccentColor,
  toHexColor,
} from "../components/entry-flow/accent-color";
import { parseSpreadsheetLines } from "../components/entry-flow/sections/items-section";
import { allocateOldestFirst } from "../components/entry-flow/sections/payment-section";
import { verifyFileMagicBytes } from "../components/entry-flow/sections/notes-attachments-section";
import { verifyCashfreeSignature } from "../../../app/api/vouchers/webhook/cashfree/route";
import { FLOW_TITLES, getFlowCopy } from "../components/entry-flow/copy";
import type { OpenBill } from "@indisoftpro/services/transactions";
import type { TaxRateOption } from "../components/entry-flow/types";

describe("Voucher Entry Studio Unit Tests", () => {
  describe("validateGstinChecksum", () => {
    it("validates correct Indian GSTINs with mod-36 checksum", () => {
      const maharashtra = validateGstinChecksum("27AAPFU0939F1ZV");
      assert.equal(maharashtra.valid, true);
      assert.equal(maharashtra.stateCode, "27");
      assert.equal(maharashtra.pan, "AAPFU0939F");

      const karnataka = validateGstinChecksum("29AABCU9603R1ZJ");
      assert.equal(karnataka.valid, true);
      assert.equal(karnataka.stateCode, "29");
      assert.equal(karnataka.pan, "AABCU9603R");

      const delhi = validateGstinChecksum("07AAAAA0000A1Z4");
      assert.equal(delhi.valid, true);
      assert.equal(delhi.stateCode, "07");
    });

    it("rejects invalid GSTINs with wrong checksum or bad state code", () => {
      const badChecksum = validateGstinChecksum("27AAPFU0939F1ZZ");
      assert.equal(badChecksum.valid, false);
      assert.match(badChecksum.error ?? "", /checksum/i);

      const invalidState = validateGstinChecksum("99AAPFU0939F1ZV");
      assert.equal(invalidState.valid, false);

      const short = validateGstinChecksum("27AAPFU0939F1");
      assert.equal(short.valid, false);

      // Empty GSTIN is allowed for unregistered B2C clients
      const empty = validateGstinChecksum("");
      assert.equal(empty.valid, true);
      assert.equal(empty.stateCode, null);
    });
  });

  describe("parseNaturalDate & formatInr", () => {
    it("parses natural shortcut tokens 't', 'y', '+7'", () => {
      const ref = "2026-04-01";
      assert.equal(parseNaturalDate("t", ref), "2026-04-01");
      assert.equal(parseNaturalDate("y", ref), "2026-03-31");
      assert.equal(parseNaturalDate("+7", ref), "2026-04-08");
      assert.equal(parseNaturalDate("+15", ref), "2026-04-16");
    });

    it("parses Indian date format DD/MM/YYYY into ISO YYYY-MM-DD", () => {
      assert.equal(parseNaturalDate("15/08/2026"), "2026-08-15");
      assert.equal(parseNaturalDate("01/04/2026"), "2026-04-01");
    });

    it("formats Indian Rupees with currency symbol, lakh/crore grouping and 2 decimal places", () => {
      assert.equal(formatInr("1000"), "₹1,000.00");
      assert.equal(formatInr("100000"), "₹1,00,000.00");
      assert.equal(formatInr("12345678.50"), "₹1,23,45,678.50");
      assert.equal(formatInr(new Decimal("50000.75").toString()), "₹50,000.75");
    });

    it("formats ISO date to Indian DD/MM/YYYY", () => {
      assert.equal(formatIsoToDdMmYyyy("2026-08-15"), "15/08/2026");
    });
  });

  describe("custom invoice accent contrast", () => {
    it("keeps a custom accent that already meets the paper contrast minimum", () => {
      const passingHex = toHexColor({ red: 25, green: 90, blue: 232 });
      const accent = getAccessibleCustomAccentColor(passingHex);

      assert.ok(accent);
      assert.equal(accent.color, passingHex);
      assert.equal(accent.adjusted, false);
      assert.ok(accent.contrastRatio >= 3);
    });

    it("darkens a low-contrast custom accent to the minimum", () => {
      const lowContrastHex = toHexColor({ red: 255, green: 255, blue: 0 });
      const accent = getAccessibleCustomAccentColor(lowContrastHex);

      assert.ok(accent);
      assert.equal(accent.adjusted, true);
      assert.notEqual(accent.color, lowContrastHex);
      assert.ok(accent.contrastRatio >= 3);
    });

    it("rejects malformed custom accent values", () => {
      assert.equal(getAccessibleCustomAccentColor("yellow"), null);
      assert.equal(getAccessibleCustomAccentColor(`${"#"}fff`), null);
    });
  });

  describe("parseSpreadsheetLines (TSV / CSV paste)", () => {
    const taxRates: TaxRateOption[] = [
      {
        id: "tax-18",
        label: "GST 18%",
        rate: "18",
        cess: "0",
        verified: true,
        devPlaceholder: false,
      },
      {
        id: "tax-5",
        label: "GST 5%",
        rate: "5",
        cess: "0",
        verified: true,
        devPlaceholder: false,
      },
    ];

    const stockItems = [
      {
        id: "stock-valve",
        name: "Industrial Valve 2 inch",
        baseUnit: "Nos",
        hsnSac: "8481",
        sellingPrice: "1450.00",
        purchasePrice: "1200.00",
        taxRateId: "tax-18",
      },
      {
        id: "stock-pipe",
        name: "Copper Pipe 15mm",
        baseUnit: "Mtr",
        hsnSac: "7411",
        sellingPrice: "620.00",
        purchasePrice: "500.00",
        taxRateId: "tax-5",
      },
    ];

    it("parses tab-separated spreadsheet lines into structured items", () => {
      const tsv = `Industrial Valve 2 inch\t10\t1450.00\t50.00\t18\nCopper Pipe 15mm\t25\t620.00\t0.00\t5`;
      const { lines, meta } = parseSpreadsheetLines(
        tsv,
        "ledger-sales",
        taxRates,
        stockItems,
        0,
      );

      assert.equal(lines.length, 2);
      assert.equal(lines[0]?.description, "Industrial Valve 2 inch");
      assert.equal(lines[0]?.quantity, "10");
      assert.equal(lines[0]?.rate, "1450.00");
      assert.equal(lines[0]?.discount, "50.00");
      assert.equal(lines[0]?.stockItemId, "stock-valve");
      assert.equal(lines[0]?.taxRateId, "tax-18");

      assert.equal(lines[1]?.description, "Copper Pipe 15mm");
      assert.equal(lines[1]?.quantity, "25");
      assert.equal(lines[1]?.rate, "620.00");
      assert.equal(lines[1]?.taxRateId, "tax-5");

      const metaKey0 = lines[0]?.key ?? "";
      assert.equal(meta[metaKey0]?.hsnSac, "8481");
      assert.equal(meta[metaKey0]?.unit, "Nos");
    });
  });

  describe("allocateOldestFirst (FIFO Open Bill Settlement)", () => {
    const openBills: OpenBill[] = [
      {
        billName: "INV-0001",
        voucherId: "v-001",
        voucherNumber: "INV-0001",
        voucherDate: "2026-04-01",
        dueDate: "2026-04-15",
        billed: "10000.00",
        settled: "0.00",
        outstanding: "10000.00",
      },
      {
        billName: "INV-0002",
        voucherId: "v-002",
        voucherNumber: "INV-0002",
        voucherDate: "2026-04-10",
        dueDate: "2026-04-25",
        billed: "5000.00",
        settled: "0.00",
        outstanding: "5000.00",
      },
    ];

    it("settles oldest bill first on partial receipt", () => {
      const allocations = allocateOldestFirst(openBills, "7000.00");
      assert.equal(allocations["INV-0001"], "7000.00");
      assert.equal(allocations["INV-0002"], "0.00");
    });

    it("settles first bill fully and remainder on second bill", () => {
      const allocations = allocateOldestFirst(openBills, "13000.00");
      assert.equal(allocations["INV-0001"], "10000.00");
      assert.equal(allocations["INV-0002"], "3000.00");
    });
  });

  describe("verifyFileMagicBytes", () => {
    it("detects and validates PDF files by header magic bytes", () => {
      const pdfBytes = new Uint8Array([
        0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37,
      ]);
      const res = verifyFileMagicBytes(pdfBytes);
      assert.equal(res.valid, true);
      assert.equal(res.detectedMime, "application/pdf");
    });

    it("detects and validates PNG files", () => {
      const pngBytes = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);
      const res = verifyFileMagicBytes(pngBytes);
      assert.equal(res.valid, true);
      assert.equal(res.detectedMime, "image/png");
    });

    it("rejects malicious or spoofed file headers", () => {
      const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]); // MZ DOS/PE header
      const res = verifyFileMagicBytes(exeBytes);
      assert.equal(res.valid, false);
      assert.equal(res.detectedMime, null);
    });
  });

  describe("verifyCashfreeSignature", () => {
    it("verifies authentic HMAC-SHA256 signatures", () => {
      const secret = "test_cashfree_secret_key_12345";
      const timestamp = "1778900000";
      const rawBody = JSON.stringify({ data: { link_id: "cf_123" } });
      const signature = crypto
        .createHmac("sha256", secret)
        .update(`${timestamp}${rawBody}`)
        .digest("base64");

      const valid = verifyCashfreeSignature(
        rawBody,
        timestamp,
        signature,
        secret,
      );
      assert.equal(valid, true);

      const invalid = verifyCashfreeSignature(
        rawBody,
        timestamp,
        "tampered_signature",
        secret,
      );
      assert.equal(invalid, false);
    });
  });

  describe("getFlowCopy plain language dictionary", () => {
    it("returns correct customer terminology for sale", () => {
      const copy = getFlowCopy("sale");
      assert.equal(copy.defaultTitle, "Tax Invoice");
      assert.equal(copy.partyLabel, "Billed To (Customer)");
      assert.equal(copy.amountLabel, "Amount Due");
      assert.equal(copy.booksSummaryParty, "Customer owes you");
    });

    it("returns correct supplier terminology for purchase", () => {
      const copy = getFlowCopy("purchase");
      assert.equal(copy.defaultTitle, "Purchase Bill");
      assert.equal(copy.partyLabel, "Vendor / Supplier");
      assert.equal(copy.amountLabel, "Amount Payable");
      assert.equal(copy.booksSummaryParty, "You owe vendor");
    });

    it("covers all 8 supported entry flows", () => {
      const flowIds = [
        "sale",
        "purchase",
        "sale-return",
        "purchase-return",
        "money-in",
        "money-out",
        "transfer",
        "adjustment",
      ] as const;

      for (const flowId of flowIds) {
        assert.ok(FLOW_TITLES[flowId], `Missing flow copy for ${flowId}`);
        assert.ok(FLOW_TITLES[flowId].defaultTitle);
        assert.ok(FLOW_TITLES[flowId].partyLabel);
      }
    });
  });

  describe("Design token hygiene & banned raw controls", () => {
    function findTsxFiles(dir: string): string[] {
      const results: string[] = [];
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...findTsxFiles(full));
        } else if (entry.isFile() && entry.name.endsWith(".tsx")) {
          results.push(full);
        }
      }
      return results;
    }

    it("verifies zero banned raw HTML tags in entry-flow components", () => {
      const entryFlowDir = path.resolve(
        process.cwd(),
        "src/modules/transactions/components/entry-flow",
      );
      assert.ok(
        fs.existsSync(entryFlowDir),
        `Directory not found: ${entryFlowDir}`,
      );
      const files = findTsxFiles(entryFlowDir);
      assert.ok(files.length > 5, "Expected entry-flow components to exist");

      const bannedPatterns = ["<input ", "<select ", "<textarea ", "<table "];

      const violations: string[] = [];

      for (const file of files) {
        const code = fs.readFileSync(file, "utf8");
        for (const pattern of bannedPatterns) {
          if (code.includes(pattern)) {
            violations.push(
              `${path.basename(file)} contains raw tag '${pattern.trim()}'`,
            );
          }
        }
      }

      assert.deepEqual(
        violations,
        [],
        `Found banned raw HTML tags: ${violations.join(", ")}`,
      );
    });
  });
});
