import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isServiceItem,
  isLowStock,
  isOutOfStock,
} from "../item-predicates";

describe("item-predicates", () => {
  describe("isServiceItem", () => {
    it("returns true when HSN starts with 99", () => {
      assert.equal(
        isServiceItem({ hsnSac: "998311", unitId: "unit-1" }),
        true,
      );
    });

    it("returns true when item has no unitId", () => {
      assert.equal(isServiceItem({ hsnSac: "8471", unitId: null }), true);
      assert.equal(isServiceItem({ hsnSac: null, unitId: null }), true);
    });

    it("returns false for goods with valid unit and non-99 HSN", () => {
      assert.equal(
        isServiceItem({ hsnSac: "84713010", unitId: "unit-pcs" }),
        false,
      );
    });
  });

  describe("isLowStock", () => {
    it("returns true when quantity is at or below reorder level and positive", () => {
      assert.equal(
        isLowStock({ openingQuantity: "5", reorderLevel: "10" }),
        true,
      );
      assert.equal(
        isLowStock({ openingQuantity: "10", reorderLevel: "10" }),
        true,
      );
    });

    it("returns false when quantity is greater than reorder level", () => {
      assert.equal(
        isLowStock({ openingQuantity: "15", reorderLevel: "10" }),
        false,
      );
    });

    it("returns false when quantity is zero or negative", () => {
      assert.equal(
        isLowStock({ openingQuantity: "0", reorderLevel: "10" }),
        false,
      );
      assert.equal(
        isLowStock({ openingQuantity: "-2", reorderLevel: "10" }),
        false,
      );
    });

    it("returns false when reorderLevel is not set or zero", () => {
      assert.equal(
        isLowStock({ openingQuantity: "5", reorderLevel: "0" }),
        false,
      );
      assert.equal(
        isLowStock({ openingQuantity: "5", reorderLevel: null }),
        false,
      );
    });
  });

  describe("isOutOfStock", () => {
    it("returns true when opening quantity is zero or negative for physical goods", () => {
      assert.equal(
        isOutOfStock({
          openingQuantity: "0",
          hsnSac: "8471",
          unitId: "unit-pcs",
        }),
        true,
      );
      assert.equal(
        isOutOfStock({
          openingQuantity: "-5",
          hsnSac: "8471",
          unitId: "unit-pcs",
        }),
        true,
      );
    });

    it("returns false for positive quantity goods", () => {
      assert.equal(
        isOutOfStock({
          openingQuantity: "10",
          hsnSac: "8471",
          unitId: "unit-pcs",
        }),
        false,
      );
    });

    it("returns false for service items even if quantity is 0", () => {
      assert.equal(
        isOutOfStock({
          openingQuantity: "0",
          hsnSac: "998311",
          unitId: "unit-1",
        }),
        false,
      );
      assert.equal(
        isOutOfStock({
          openingQuantity: "0",
          hsnSac: null,
          unitId: null,
        }),
        false,
      );
    });
  });
});
