import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  suggestCpcForContext,
  suggestGodownForContext,
  suggestLedgerForLineContext,
  type SmartCentreCandidate,
  type SmartGodownCandidate,
} from "../smart-autofill";

const costCentres: SmartCentreCandidate[] = [
  {
    id: "cc-prod",
    code: "PROD",
    name: "Production Ops",
    fullPathLabel: "Operations › Production Ops",
    type: "production",
    status: "active",
    defaultProfitCentreId: "pc-mfg",
  },
  {
    id: "cc-bhiwandi",
    code: "BHIW",
    name: "Bhiwandi Logistics",
    alias: "West Depot",
    fullPathLabel: "Logistics › Bhiwandi Logistics",
    type: "selling",
    status: "active",
    defaultProfitCentreId: "pc-west",
  },
  {
    id: "cc-blocked",
    code: "BLK",
    name: "Legacy Plant",
    status: "blocked",
  },
  {
    id: "cc-future",
    code: "FUT",
    name: "Upcoming Hub",
    status: "active",
    validFrom: "2027-01-01",
  },
];

const profitCentres: SmartCentreCandidate[] = [
  {
    id: "pc-mfg",
    code: "MFG",
    name: "Manufacturing Unit",
    fullPathLabel: "Manufacturing Unit",
    status: "active",
  },
  {
    id: "pc-west",
    code: "WEST",
    name: "West Zone Retail",
    fullPathLabel: "West Zone Retail",
    status: "active",
  },
  {
    id: "pc-corp",
    code: "CORP",
    name: "Corporate Default",
    fullPathLabel: "Corporate Default",
    status: "active",
  },
];

const godowns: SmartGodownCandidate[] = [
  {
    id: "gd-bhiwandi",
    name: "Bhiwandi Hub",
    city: "Bhiwandi",
    stateCode: "27",
    allowDirectStock: true,
    isActive: true,
    defaultCostCentreId: "cc-bhiwandi",
    defaultProfitCentreId: "pc-west",
  },
  {
    id: "gd-delhi",
    name: "Delhi Depot",
    city: "Delhi",
    stateCode: "07",
    allowDirectStock: true,
    isActive: true,
    isDefault: true,
  },
];

describe("smart-autofill engine", () => {
  it("picks Cost & Profit Centre from item master default first", () => {
    const res = suggestCpcForContext({
      flowType: "purchase",
      postingDate: "2026-06-15",
      costCentres,
      profitCentres,
      stockItem: {
        id: "item-1",
        name: "Copper Rod",
        defaultCostCentreId: "cc-prod",
        defaultProfitCentreId: "pc-mfg",
      },
      godown: godowns[0],
    });
    assert.equal(res.costCentre?.id, "cc-prod");
    assert.equal(res.costCentre?.source, "item");
    assert.equal(res.profitCentre?.id, "pc-mfg");
    assert.equal(res.profitCentre?.source, "item");
  });

  it("picks Cost & Profit Centre from godown and cascades CC -> PC", () => {
    const res = suggestCpcForContext({
      flowType: "sale",
      postingDate: "2026-06-15",
      costCentres,
      profitCentres,
      godown: godowns[0],
    });
    assert.equal(res.costCentre?.id, "cc-bhiwandi");
    assert.equal(res.costCentre?.source, "godown");
    assert.equal(res.profitCentre?.id, "pc-west");
    assert.equal(res.profitCentre?.source, "godown");
  });

  it("picks Cost & Profit Centre from supplier/party master defaults", () => {
    const res = suggestCpcForContext({
      flowType: "purchase",
      postingDate: "2026-06-15",
      costCentres,
      profitCentres,
      party: {
        id: "sup-1",
        name: "Apex Suppliers",
        defaultCostCentreId: "cc-prod",
      },
    });
    assert.equal(res.costCentre?.id, "cc-prod");
    assert.equal(res.costCentre?.source, "party");
    // Cascaded automatically from cc-prod.defaultProfitCentreId
    assert.equal(res.profitCentre?.id, "pc-mfg");
    assert.equal(res.profitCentre?.source, "cost_centre_cascade");
  });

  it("matches godown/party names semantically when no explicit IDs are set", () => {
    const res = suggestCpcForContext({
      flowType: "sale",
      postingDate: "2026-06-15",
      costCentres,
      profitCentres,
      godown: { id: "gd-plain", name: "Bhiwandi Store" },
    });
    assert.equal(res.costCentre?.id, "cc-bhiwandi");
    assert.equal(res.costCentre?.source, "semantic");
    assert.equal(res.profitCentre?.id, "pc-west");
  });

  it("never suggests blocked or not-yet-valid centres", () => {
    const res = suggestCpcForContext({
      flowType: "purchase",
      postingDate: "2026-06-15",
      costCentres,
      profitCentres,
      party: {
        id: "sup-blocked",
        name: "Old Vendor",
        defaultCostCentreId: "cc-blocked",
      },
      ledger: {
        id: "led-future",
        name: "Future Exp",
        defaultCostCentreId: "cc-future",
      },
    });
    assert.notEqual(res.costCentre?.id, "cc-blocked");
    assert.notEqual(res.costCentre?.id, "cc-future");
  });

  it("suggests Godown from item default, then party state, then company default", () => {
    const fromItem = suggestGodownForContext({
      godowns,
      stockItem: { id: "i1", name: "Diya", defaultGodownId: "gd-bhiwandi" },
      party: { stateCode: "07" },
    });
    assert.equal(fromItem?.id, "gd-bhiwandi");
    assert.equal(fromItem?.source, "item");

    const fromPartyState = suggestGodownForContext({
      godowns,
      party: { stateCode: "27" },
    });
    assert.equal(fromPartyState?.id, "gd-bhiwandi");
    assert.equal(fromPartyState?.source, "semantic");

    const fromDefault = suggestGodownForContext({
      godowns,
      party: { stateCode: "33" },
    });
    assert.equal(fromDefault?.id, "gd-delhi");
    assert.equal(fromDefault?.source, "company");
  });

  it("suggests line ledger from item master or description keywords", () => {
    const accounts = [
      { id: "acc-sales", name: "Sales Accounts", nature: "income" },
      { id: "acc-freight", name: "Freight & Forwarding", nature: "expense" },
      {
        id: "acc-saas",
        name: "Software & Cloud Subscriptions",
        nature: "expense",
      },
    ];

    const fromItem = suggestLedgerForLineContext({
      flowType: "sale",
      stockItem: { id: "i1", name: "Widget", incomeAccountId: "acc-sales" },
      accounts,
    });
    assert.equal(fromItem?.id, "acc-sales");

    const fromDesc = suggestLedgerForLineContext({
      flowType: "purchase",
      description: "AWS cloud hosting monthly invoice",
      accounts,
    });
    assert.equal(fromDesc?.id, "acc-saas");
    assert.equal(fromDesc?.source, "semantic");
  });
});
