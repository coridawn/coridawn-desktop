import { describe, expect, it } from "vitest";
import {
  computeDocumentDiscount,
  computeLineDiscount,
  evaluateInlineMathExpression,
} from "../discounts";
import {
  isNonStockItemType,
  isServiceItemType,
  isStockTrackedItem,
  normalizeItemType,
} from "../item-registry";

describe("item-type helpers", () => {
  it("normalizes canonical and legacy item_type values", () => {
    expect(normalizeItemType("stock")).toBe("stock");
    expect(normalizeItemType("goods")).toBe("stock");
    expect(normalizeItemType("service")).toBe("service");
    expect(normalizeItemType("non-stock")).toBe("non-stock");
    expect(normalizeItemType("non_stock")).toBe("non-stock");
    expect(normalizeItemType(null)).toBe("stock");
  });

  it("gates inventory tracking strictly to stock items", () => {
    expect(isStockTrackedItem("stock")).toBe(true);
    expect(isStockTrackedItem("service")).toBe(false);
    expect(isStockTrackedItem("non-stock")).toBe(false);
    expect(isStockTrackedItem("non_stock")).toBe(false);
    expect(isServiceItemType("service")).toBe(true);
    expect(isNonStockItemType("non-stock")).toBe(true);
  });
});

describe("computeLineDiscount", () => {
  it("computes percent discount", () => {
    const res = computeLineDiscount({
      qty: "10",
      rate: "250.00",
      discountType: "percent",
      discountValue: "10",
    });
    expect(res.grossAmount).toBe("2500.00");
    expect(res.discountAmount).toBe("250.00");
    expect(res.taxableBase).toBe("2250.00");
    expect(res.billedQty).toBe("10.0000");
    expect(res.stockQty).toBe("10.0000");
    expect(res.effectiveDiscountPercent).toBe("10.00");
  });

  it("computes flat discount capped at line gross", () => {
    const res = computeLineDiscount({
      qty: "2",
      rate: "100.00",
      discountType: "flat",
      discountValue: "500.00",
    });
    expect(res.grossAmount).toBe("200.00");
    expect(res.discountAmount).toBe("200.00");
    expect(res.taxableBase).toBe("0.00");
    expect(res.effectiveDiscountPercent).toBe("100.00");
  });

  it("computes per_unit discount", () => {
    const res = computeLineDiscount({
      qty: "12",
      rate: "100.00",
      discountType: "per_unit",
      discountValue: "15.50",
    });
    expect(res.grossAmount).toBe("1200.00");
    expect(res.discountAmount).toBe("186.00");
    expect(res.taxableBase).toBe("1014.00");
  });

  it("computes free_qty scheme discount (moves stock qty, bills paid qty)", () => {
    const res = computeLineDiscount({
      qty: "10",
      rate: "100.00",
      discountType: "free_qty",
      freeQty: "2",
    });
    expect(res.grossAmount).toBe("1000.00");
    expect(res.discountAmount).toBe("0.00");
    expect(res.taxableBase).toBe("1000.00");
    expect(res.billedQty).toBe("10.0000");
    expect(res.stockQty).toBe("12.0000");
    expect(res.effectiveDiscountPercent).toBe("16.67");
  });
});

describe("computeDocumentDiscount (CGST Sec. 15)", () => {
  it("applies pre-tax trade discount and post-tax cash discount separately", () => {
    const res = computeDocumentDiscount({
      subtotal: "1000.00",
      taxTotal: "162.00",
      tradeDiscountMode: "percent",
      tradeDiscountValue: "10",
      cashDiscountMode: "flat",
      cashDiscountValue: "50",
    });
    expect(res.tradeDiscountAmount).toBe("100.00");
    expect(res.taxableSubtotal).toBe("900.00");
    expect(res.cashDiscountAmount).toBe("50.00");
    expect(res.netPayable).toBe("1012.00");
  });
});

describe("evaluateInlineMathExpression", () => {
  it("evaluates inline expressions and Indian shorthands exactly", () => {
    expect(evaluateInlineMathExpression("=12*45")).toBe("540.00");
    expect(evaluateInlineMathExpression("1180/1.18")).toBe("1000.00");
    expect(evaluateInlineMathExpression("2.5L")).toBe("250000.00");
    expect(evaluateInlineMathExpression("0.1+0.2")).toBe("0.30");
    expect(evaluateInlineMathExpression("10/0")).toBeNull();
    expect(evaluateInlineMathExpression("alert(1)")).toBeNull();
  });
});
