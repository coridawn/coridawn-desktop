import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FlowLine } from "@indisoftpro/services/transactions/flows";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import type { TaxRateOption } from "../../../types";
import {
  getStockItemOptionState,
  getStockItemSelection,
} from "./stock-item-options";

const stockItem: StockItemOption = {
  id: "stock-1",
  name: "Industrial Valve",
  itemType: "stock",
  baseUnit: "Nos",
  hsnSac: "8481",
  gstRate: "18.00",
  standardSellingPrice: "1450.00",
  standardCost: "1200.00",
  incomeAccountId: "sales",
  expenseAccountId: "purchases",
  allowNegativeStock: false,
  currentStock: "2.00",
  isActive: true,
  reorderLevel: "5.00",
};

const line: FlowLine = {
  key: "line-1",
  accountId: "",
  description: "",
  quantity: "1",
  rate: "0.00",
  discount: "0.00",
  stockItemId: null,
  taxRateId: null,
};

const taxRates: TaxRateOption[] = [
  {
    id: "gst-18",
    label: "GST 18%",
    rate: "18.00",
    cess: "0",
    verified: true,
    devPlaceholder: false,
  },
];

describe("transaction stock item options", () => {
  it("keeps low-stock items selectable and marks them for attention", () => {
    assert.deepEqual(getStockItemOptionState(stockItem, "sale"), {
      disabled: false,
      badge: { label: "Low stock", variant: "warning-light" },
    });
  });

  it("shows inactive and sold-out items but prevents selection", () => {
    assert.equal(
      getStockItemOptionState({ ...stockItem, isActive: false }, "sale")
        .disabled,
      true,
    );
    assert.deepEqual(
      getStockItemOptionState(
        { ...stockItem, currentStock: "0.00", reorderLevel: null },
        "sale",
      ),
      {
        disabled: true,
        badge: { label: "Out of stock", variant: "destructive-light" },
      },
    );
    assert.equal(
      getStockItemOptionState(
        { ...stockItem, currentStock: "0.00", reorderLevel: null },
        "purchase",
      ).disabled,
      false,
    );
  });

  it("autofills the sale or purchase price, ledger, tax, HSN and unit", () => {
    assert.deepEqual(
      getStockItemSelection(
        stockItem,
        "purchase",
        line,
        "default-expense",
        taxRates,
      ),
      {
        line: {
          stockItemId: "stock-1",
          description: "Industrial Valve",
          rate: "1200.00",
          accountId: "purchases",
          taxRateId: "gst-18",
        },
        meta: { hsnSac: "8481", unit: "Nos" },
      },
    );
    assert.deepEqual(
      getStockItemSelection(stockItem, "sale", line, "default-income", taxRates)
        .line,
      {
        stockItemId: "stock-1",
        description: "Industrial Valve",
        rate: "1450.00",
        accountId: "sales",
        taxRateId: "gst-18",
      },
    );
  });

  it("prefers defaultPurchaseUnit / defaultSalesUnit when configured", () => {
    const withDefaults: StockItemOption = {
      ...stockItem,
      defaultPurchaseUnit: "CTN",
      defaultSalesUnit: "BOX",
    };
    const purSel = getStockItemSelection(
      withDefaults,
      "purchase",
      line,
      "default-expense",
      taxRates,
    );
    const saleSel = getStockItemSelection(
      withDefaults,
      "sale",
      line,
      "default-income",
      taxRates,
    );
    assert.equal(purSel.meta.unit, "CTN");
    assert.equal(saleSel.meta.unit, "BOX");
  });
});
