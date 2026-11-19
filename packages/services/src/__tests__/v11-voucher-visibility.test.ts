import { describe, expect, it } from "vitest";
import {
  getVoucherSectionVisibility,
  VOUCHER_SECTION_VISIBILITY,
} from "@indisoftpro/contracts";

describe("v11 Phase 5: VOUCHER_SECTION_VISIBILITY matrix (S6, S7)", () => {
  it("hides godown, ewayBill, placeOfSupply, supplyCategory, rcm, and taxInclusive on receipt/payment/journal/contra", () => {
    for (const type of ["receipt", "payment", "journal", "contra"] as const) {
      const vis = getVoucherSectionVisibility(type);
      expect(vis.godown).toBe(false);
      expect(vis.ewayBill).toBe(false);
      expect(vis.placeOfSupply).toBe(false);
      expect(vis.supplyCategory).toBe(false);
      expect(vis.rcm).toBe(false);
      expect(vis.taxInclusive).toBe(false);
      expect(vis.documentCopy).toBe(false);
      expect(vis.roundOff).toBe(false);
    }
    expect(VOUCHER_SECTION_VISIBILITY.receipt.billAllocations).toBe(true);
    expect(VOUCHER_SECTION_VISIBILITY.payment.billAllocations).toBe(true);
    expect(VOUCHER_SECTION_VISIBILITY.journal.billAllocations).toBe(false);
    expect(VOUCHER_SECTION_VISIBILITY.contra.billAllocations).toBe(false);
  });

  it("enables tax and inventory sections on sales, purchase, credit_note, and debit_note", () => {
    for (const type of [
      "sales",
      "purchase",
      "credit_note",
      "debit_note",
    ] as const) {
      const vis = getVoucherSectionVisibility(type);
      expect(vis.godown).toBe(true);
      expect(vis.ewayBill).toBe(true);
      expect(vis.placeOfSupply).toBe(true);
      expect(vis.supplyCategory).toBe(true);
      expect(vis.rcm).toBe(true);
      expect(vis.taxInclusive).toBe(true);
      expect(vis.billAllocations).toBe(true);
    }
  });
});
