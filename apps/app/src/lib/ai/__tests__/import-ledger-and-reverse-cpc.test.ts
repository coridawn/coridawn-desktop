import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  suggestCpcForContext,
  suggestLedgerForLineContext,
} from "../smart-autofill";

describe("Workstream 1 — Smart autofill reverse-entry CPC & Import ledger guards", () => {
  const costCentres = [
    {
      id: "cc-prod",
      name: "Production Floor",
      type: "production",
      status: "active",
      lockActualPrimaryCosts: false,
    },
    {
      id: "cc-locked",
      name: "Frozen Department",
      type: "production",
      status: "active",
      lockActualPrimaryCosts: true,
    },
  ];
  const profitCentres = [
    {
      id: "pc-north",
      name: "North Division",
      status: "active",
    },
  ];

  it("marks resale stock items on purchase-return (Debit Note) as Cost Centre N/A and keeps Profit Centre", () => {
    const res = suggestCpcForContext({
      flowType: "purchase-return",
      postingDate: "2026-12-29",
      costCentres,
      profitCentres,
      stockItem: {
        id: "item-1",
        name: "Steel Bolts",
        itemType: "stock",
        defaultProfitCentreId: "pc-north",
      },
      ledger: {
        id: "acc-pur",
        name: "Purchase Account",
        nature: "expense",
      },
    });
    assert.equal(res.recommendedCostCentreNa, true);
    assert.equal(res.costCentre, null);
    assert.equal(res.profitCentre?.id, "pc-north");
  });

  it("excludes locked primary-cost centres on purchase-return flows for service lines", () => {
    const res = suggestCpcForContext({
      flowType: "purchase-return",
      postingDate: "2026-12-29",
      costCentres,
      profitCentres,
      stockItem: {
        id: "svc-1",
        name: "Audit Advisory",
        itemType: "service",
        defaultCostCentreId: "cc-locked",
        defaultProfitCentreId: "pc-north",
      },
      ledger: {
        id: "acc-exp",
        name: "Professional Fees",
        nature: "expense",
      },
    });
    assert.notEqual(res.costCentre?.id, "cc-locked");
    assert.equal(res.profitCentre?.id, "pc-north");
  });

  it("blocks item expenseAccountId pointing to Import Purchases on domestic bills, allows on genuine import", () => {
    const accounts = [
      {
        id: "acc-import",
        name: "Import Purchases",
        nature: "expense",
        isParty: false,
      },
      {
        id: "acc-local",
        name: "Purchase Account",
        nature: "expense",
        isParty: false,
      },
    ];
    const stockItem = {
      id: "item-1",
      name: "Widget",
      itemType: "stock",
      expenseAccountId: "acc-import",
    };

    const domestic = suggestLedgerForLineContext({
      flowType: "purchase",
      stockItem,
      accounts,
      supplyType: "INTRASTATE",
    });
    assert.equal(domestic, null);

    const genuineImport = suggestLedgerForLineContext({
      flowType: "purchase",
      stockItem,
      accounts,
      supplyType: "IMPORT",
    });
    assert.equal(genuineImport?.id, "acc-import");
  });
});
