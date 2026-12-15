import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatHierarchicalClosedParts } from "../../components/ui/hierarchical-combobox";

describe("formatHierarchicalClosedParts", () => {
  it("renders just the leaf name for root nodes without a parent", () => {
    assert.deepEqual(
      formatHierarchicalClosedParts([{ label: "Trading Business" }]),
      {
        leaf: "Trading Business",
        parent: null,
        fullPath: "Trading Business",
      },
    );
  });

  it("renders two-level hierarchy as leaf + parent", () => {
    assert.deepEqual(
      formatHierarchicalClosedParts([
        { label: "Trading Business" },
        { label: "Industrial & Technical Products" },
      ]),
      {
        leaf: "Industrial & Technical Products",
        parent: "Trading Business",
        fullPath: "Trading Business › Industrial & Technical Products",
      },
    );
  });

  it("renders three or more levels with immediate parent only (no chained > in closed label)", () => {
    const res = formatHierarchicalClosedParts([
      { label: "Trading Business" },
      { label: "Industrial & Technical Products" },
      { label: "Industrial Consumables" },
    ]);
    assert.equal(res.leaf, "Industrial Consumables");
    assert.equal(res.parent, "Industrial & Technical Products");
    assert.equal(
      res.fullPath,
      "Trading Business › Industrial & Technical Products › Industrial Consumables",
    );
  });

  it("filters empty segments and raw UUID strings", () => {
    assert.deepEqual(
      formatHierarchicalClosedParts([
        { label: "   " },
        { label: "550e8400-e29b-41d4-a716-446655440000" },
        { label: "Electronics" },
        { label: "Laptops" },
      ]),
      {
        leaf: "Laptops",
        parent: "Electronics",
        fullPath: "Electronics › Laptops",
      },
    );
  });

  it("returns empty parts when path is empty", () => {
    assert.deepEqual(formatHierarchicalClosedParts([]), {
      leaf: "",
      parent: null,
      fullPath: "",
    });
  });
});
