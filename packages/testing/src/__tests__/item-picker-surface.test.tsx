import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  formatPickerInr,
  ItemPicker,
  type PickerStockItem,
} from "@/components/patterns/item-picker";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => "/purchases/orders/new",
  useSearchParams: () => new URLSearchParams(),
}));

describe("ItemPicker pricing, full-catalog preservation & trigger surface", () => {
  it("formats stored numeric(18,6) rates into 2-decimal INR strings without floating-point arithmetic", () => {
    expect(formatPickerInr("225.000000")).toBe("₹225.00");
    expect(formatPickerInr("5.500000")).toBe("₹5.50");
    expect(formatPickerInr("125000.5")).toBe("₹1,25,000.50");
    expect(formatPickerInr(null)).toBeNull();
    expect(formatPickerInr("")).toBeNull();
  });

  it("renders selected item cleanly without overflowing trigger or exposing raw 6-decimal rates", () => {
    const items: PickerStockItem[] = Array.from({ length: 120 }, (_, idx) => ({
      id: `item-${idx + 1}`,
      name:
        idx === 0
          ? "A4 Copier Paper 75 GSM 500 Sheets"
          : `Catalog Item ${idx + 1}`,
      unitSymbol: "Pcs",
      hsnSac: "480256",
      gstRate: "12.00",
      buyingPrice: idx === 0 ? "225.000000" : "100.000000",
      itemType: "stock",
      isBatchWise: false,
      isSerialWise: false,
      defaultProfitCentreId: "pc-office",
      stockGroupId: "grp-stationery",
      stockGroupName: "Stationery",
      resolvedGroupProfitCentreId: "pc-office",
      resolvedGroupProfitCentreName: "Office & Packaging",
      isActive: true,
    }));

    const html = renderToStaticMarkup(
      <ItemPicker
        id="test-item-picker"
        context="purchase"
        items={items}
        value="item-1"
        onValueChange={() => {}}
      />,
    );

    expect(html).toContain("A4 Copier Paper 75 GSM 500 Sheets");
    expect(html).not.toContain("225.000000");
    expect(html).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);
  });
});
