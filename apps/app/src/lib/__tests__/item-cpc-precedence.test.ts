import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { suggestCpcForContext } from "../ai/smart-autofill";

const PROFIT_CENTRES = [
  { id: "pc-office", name: "Office & Facility Supplies", status: "active" },
  { id: "pc-industrial", name: "Industrial Hardware", status: "active" },
  { id: "pc-company", name: "HO Shared", status: "active" },
];

const COST_CENTRES = [
  {
    id: "cc-ops",
    name: "Operations",
    status: "active",
    defaultProfitCentreId: "pc-industrial",
  },
  {
    id: "cc-service",
    name: "AMC Support",
    status: "active",
    defaultProfitCentreId: "pc-office",
  },
];

describe("Deterministic Stock Item -> Stock Group -> Category CPC Precedence", () => {
  it("Case A: resolves Stock Item defaultProfitCentreId strictly before header, godown, or AI fallback, and enforces N/A CC on resale inventory", () => {
    const res = suggestCpcForContext({
      flowType: "purchase",
      postingDate: "2026-12-15",
      costCentres: COST_CENTRES,
      profitCentres: PROFIT_CENTRES,
      stockItem: {
        id: "item-1",
        name: "A4 Copier Paper 75 GSM 500 Sheets",
        itemType: "stock",
        defaultProfitCentreId: "pc-office",
        defaultCostCentreId: "cc-ops",
        resolvedGroupProfitCentreId: "pc-industrial",
        resolvedGroupProfitCentreName: "Industrial",
      },
      godown: {
        id: "gd-1",
        name: "Industrial Hub",
        defaultProfitCentreId: "pc-industrial",
        defaultCostCentreId: "cc-ops",
      },
      documentDefaultProfitCentreId: "pc-industrial",
      companyDefaultProfitCentreId: "pc-company",
    });

    assert.equal(res.profitCentre?.id, "pc-office");
    assert.equal(res.profitCentre?.source, "item");
    assert.equal(res.profitCentre?.reason, "From item master");
    assert.equal(res.recommendedCostCentreNa, true);
    assert.equal(res.costCentre, null);
  });

  it("Case B: inherits Stock Group hierarchy Profit Centre strictly before document header or semantic fallback", () => {
    const res = suggestCpcForContext({
      flowType: "purchase",
      postingDate: "2026-12-15",
      costCentres: COST_CENTRES,
      profitCentres: PROFIT_CENTRES,
      stockItem: {
        id: "item-2",
        name: "Industrial Copier Paper",
        itemType: "stock",
        defaultProfitCentreId: null,
        stockGroupId: "grp-stationery",
        stockGroupName: "Stationery",
        resolvedGroupProfitCentreId: "pc-office",
        resolvedGroupProfitCentreName: "Office & Packaging",
      },
      documentDefaultProfitCentreId: "pc-industrial",
      companyDefaultProfitCentreId: "pc-company",
    });

    assert.equal(res.profitCentre?.id, "pc-office");
    assert.equal(res.profitCentre?.source, "stock_group");
    assert.equal(
      res.profitCentre?.reason,
      "From stock group: Office & Packaging",
    );
    assert.equal(res.recommendedCostCentreNa, true);
    assert.equal(res.costCentre, null);
  });

  it("Case C: resolves Stock Category Profit Centre cleanly before header default, and resolves Cost Centre for service items", () => {
    const res = suggestCpcForContext({
      flowType: "purchase",
      postingDate: "2026-12-15",
      costCentres: COST_CENTRES,
      profitCentres: PROFIT_CENTRES,
      stockItem: {
        id: "item-svc",
        name: "Annual Printer Maintenance",
        itemType: "service",
        defaultProfitCentreId: null,
        defaultCostCentreId: null,
        stockCategoryId: "cat-it",
        stockCategoryName: "IT AMC",
        resolvedCategoryProfitCentreId: "pc-office",
        resolvedCategoryProfitCentreName: "IT AMC",
        resolvedGroupCostCentreId: "cc-service",
        resolvedGroupCostCentreName: "IT Support Group",
      },
      documentDefaultProfitCentreId: "pc-industrial",
      documentDefaultCostCentreId: "cc-ops",
    });

    assert.equal(res.profitCentre?.id, "pc-office");
    assert.equal(res.profitCentre?.source, "stock_category");
    assert.equal(res.profitCentre?.reason, "From category: IT AMC");
    assert.equal(res.recommendedCostCentreNa, false);
    assert.equal(res.costCentre?.id, "cc-service");
    assert.equal(res.costCentre?.source, "stock_group");
  });
});
