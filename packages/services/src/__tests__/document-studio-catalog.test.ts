import { describe, expect, it } from "vitest";
import { compileAndVerifyBlueprint } from "@coridawn/kernel/document-type-compiler";
import {
  STUDIO_STARTER_BLUEPRINTS,
  SYSTEM_DOCUMENT_BLUEPRINTS,
} from "../custom-document-types/system-catalog";

describe("Document Studio System & Starter Blueprints", () => {
  it("contains all 13 built-in Indian document types", () => {
    expect(SYSTEM_DOCUMENT_BLUEPRINTS.length).toBe(13);
    const codes = new Set(SYSTEM_DOCUMENT_BLUEPRINTS.map((b) => b.code));
    for (const expected of [
      "sales-invoice",
      "purchase-bill",
      "payment-voucher",
      "receipt-voucher",
      "journal-voucher",
      "contra-voucher",
      "credit-note",
      "debit-note",
      "purchase-order",
      "goods-receipt-note",
      "delivery-challan",
      "expense-voucher",
      "stock-transfer",
    ]) {
      expect(codes.has(expected)).toBe(true);
    }
  });

  it("verifies every system & starter blueprint is acyclic and zero-sum balanced", () => {
    for (const item of [
      ...SYSTEM_DOCUMENT_BLUEPRINTS,
      ...STUDIO_STARTER_BLUEPRINTS,
    ]) {
      const res = compileAndVerifyBlueprint(item.blueprint, {
        sampleValues: item.blueprint.sampleValues,
        companyStateCode: "27",
        partyStateCode: "27",
        verifyAllBranches: true,
      });
      expect(
        res.ok,
        `${item.code} failed: ${res.errors.map((e) => e.message).join("; ")}`,
      ).toBe(true);
      expect(res.isBalanced, `${item.code} imbalanced`).toBe(true);
    }
  });
});
