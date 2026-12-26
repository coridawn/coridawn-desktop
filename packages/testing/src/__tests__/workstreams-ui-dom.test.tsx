import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { applyFilters } from "@coridawn/ui/components/data-grid/filter-utils";
import {
  AdornedInput,
  CurrencyInput,
  DiscountField,
} from "@coridawn/ui";
import {
  isNonStockItem,
  isServiceItem,
  tracksInventory,
} from "../../../../apps/app/src/modules/stock/item-predicates";

describe("workstreams UI & Decimal.js regressions", () => {
  it("filters Indian-formatted currency and decimal strings accurately via Decimal.js", () => {
    const rows = [
      { id: "1", amount: "1,25,000.50", ratio: "0.30" },
      { id: "2", amount: "99,999.99", ratio: "0.20" },
      { id: "3", amount: "₹1,50,000.00", ratio: "0.50" },
    ];
    const gt = rows.filter((r) =>
      applyFilters(r, [{ id: "amount", operator: "greaterThan", value: "100000" }]),
    );
    expect(gt.map((r) => r.id)).toEqual(["1", "3"]);

    const between = rows.filter((r) =>
      applyFilters(r, [
        { id: "amount", operator: "between", value: ["99999.99", "125000.50"] },
      ]),
    );
    expect(between.map((r) => r.id)).toEqual(["1", "2"]);

    const gte = rows.filter((r) =>
      applyFilters(r, [
        { id: "ratio", operator: "greaterThanOrEqual", value: "0.3" },
      ]),
    );
    expect(gte.map((r) => r.id)).toEqual(["1", "3"]);
  });

  it("classifies services with billing units accurately and excludes non-stock from inventory tracking", () => {
    const serviceWithUnit = {
      itemType: "service",
      unitId: "unit-hrs",
      baseUnit: "Hrs",
      hsnSac: "998311",
      openingQuantity: "0",
    };
    expect(isServiceItem(serviceWithUnit)).toBe(true);
    expect(tracksInventory(serviceWithUnit)).toBe(false);

    const nonStock = {
      itemType: "non-stock",
      unitId: "unit-nos",
      baseUnit: "Nos",
      hsnSac: "4820",
      openingQuantity: "0",
    };
    expect(isServiceItem(nonStock)).toBe(false);
    expect(isNonStockItem(nonStock)).toBe(true);
    expect(tracksInventory(nonStock)).toBe(false);

    const physicalStock = {
      itemType: "stock",
      unitId: "unit-nos",
      baseUnit: "Nos",
      hsnSac: "8471",
      openingQuantity: "10",
    };
    expect(isServiceItem(physicalStock)).toBe(false);
    expect(tracksInventory(physicalStock)).toBe(true);
  });

  it("renders AdornedInput, CurrencyInput, and DiscountField cleanly", () => {
    const html = renderToStaticMarkup(
      <div>
        <AdornedInput
          aria-label="Credit period"
          suffix="days"
          caption="Auto-calculated"
          defaultValue="30"
        />
        <CurrencyInput
          aria-label="Rate"
          value="125000.5"
          onChange={() => {}}
        />
        <DiscountField
          aria-label="Line discount"
          mode="free_qty"
          value="2"
          onChange={() => {}}
        />
      </div>,
    );
    expect(html).toContain("days");
    expect(html).toContain("₹");
    expect(html).toContain("+2 free");
    expect(html).toContain("1,25,000.50");
  });
});
