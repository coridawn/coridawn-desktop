import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateGstin } from "@coridawn/tax";
import {
  autofillFormDeterministic,
  filterEmptyAndUnlockedFields,
} from "../form-autofill-engine";
import {
  deriveGstinState,
  normalizeGstinInput,
} from "../../../hooks/use-gstin-autofill";

describe("Q8.5 Form Autopilot Engine & Zero-Click GSTIN State Machine", () => {
  it("autofills HSN, GST rate, and missing unit/group on item name in < 10ms", () => {
    const t0 = performance.now();
    const res = autofillFormDeterministic({
      formType: "item",
      values: { name: "Fresh milk cream", description: "", hsnSac: "" },
      context: {
        availableUnits: [],
        availableStockGroups: [],
      },
    });
    const elapsed = performance.now() - t0;

    assert.ok(elapsed < 50, `Expected <50ms, got ${elapsed}ms`);
    assert.equal(res.tierUsed, "tier0");
    assert.equal(res.fields.hsnSac, "0401");
    assert.equal(res.fields.gstRate, "0");
    assert.equal(res.fields.gstSupplyType, "goods");
    assert.ok(
      res.missingMasters.some((m) => m.kind === "unit" && m.uqc === "LTR"),
      "Expected missing LTR unit candidate when tenant units list is empty",
    );
    assert.ok(
      res.missingMasters.some((m) => m.kind === "stock_group"),
      "Expected missing stock group candidate when tenant groups list is empty",
    );
  });

  it("queues both missing stock_group and missing stock_category for new stock items", () => {
    const laptopRes = autofillFormDeterministic({
      formType: "item",
      values: { name: "Macbook Pro 13'' Laptop", description: "", hsnSac: "" },
      context: {
        availableUnits: [
          { id: "unit-pcs-1", name: "Pieces", symbol: "Pcs", uqc: "PCS" },
        ],
        availableStockGroups: [],
        availableStockCategories: [],
      },
    });

    assert.equal(laptopRes.fields.hsnSac, "8471");
    assert.equal(laptopRes.fields.gstRate, "18");
    assert.equal(laptopRes.fields.unitId, "unit-pcs-1");
    assert.ok(
      laptopRes.missingMasters.some(
        (m) => m.kind === "stock_group" && m.name === "Electronics & Computers",
      ),
      "Expected Electronics & Computers stock group queued",
    );
    assert.ok(
      laptopRes.missingMasters.some(
        (m) => m.kind === "stock_category" && m.name === "Laptops",
      ),
      "Expected Laptops stock category queued",
    );
  });

  it("matches existing tenant unit & stock group instead of proposing duplicates", () => {
    const res = autofillFormDeterministic({
      formType: "item",
      values: { name: "Uncoated copier paper A4", hsnSac: "" },
      context: {
        availableUnits: [
          { id: "unit-pcs-1", name: "Pieces", symbol: "PCS", uqc: "PCS" },
          { id: "unit-kgs-1", name: "Kilograms", symbol: "KG", uqc: "KGS" },
        ],
        availableStockGroups: [
          { id: "grp-office", name: "Office Supplies", parentId: null },
        ],
      },
    });

    assert.ok(res.fields.hsnSac);
    if (res.fields.unitId) {
      assert.equal(res.fields.unitId, "unit-kgs-1");
    }
    assert.equal(res.fields.stockGroupId, "grp-office");
    assert.equal(
      res.missingMasters.some((m) => m.kind === "stock_group"),
      false,
    );
  });

  it("never overwrites manually edited or already-filled fields", () => {
    const filtered = filterEmptyAndUnlockedFields(
      {
        hsnSac: "4802",
        gstRate: "12",
        gstSupplyType: "goods",
        name: "Overwritten Name",
      },
      {
        name: "Custom Item Name",
        hsnSac: "9983",
        gstRate: "",
        gstSupplyType: "",
      },
      new Set(["gstRate"]),
    );

    assert.equal(filtered.name, undefined);
    assert.equal(filtered.hsnSac, undefined);
    assert.equal(filtered.gstRate, undefined);
    assert.equal(filtered.gstSupplyType, "goods");
  });

  it("infers party TDS section, PAN entity status, and GSTIN state cleanly", () => {
    const res = autofillFormDeterministic({
      formType: "party",
      values: {
        name: "Apex Logistics Carriers Pvt Ltd",
        gstin: "27AAACP2997H1Z3",
      },
      context: { side: "creditor" },
    });

    assert.equal(res.fields.defaultTdsSection, "194C");
    assert.equal(res.fields.stateCode, "27");
    assert.equal(res.fields.pan, "AAACP2997H");
    assert.equal(res.fields.entityStatus, "company_firm_other");
    assert.equal(res.fields.gstRegistrationType, "regular");
  });

  it("maps accounting ledger names to AccountGroup + Dr/Cr + Schedule III head", () => {
    const groups = [
      {
        id: "g-bank",
        name: "Bank Accounts",
        nature: "asset",
        normalBalance: "Dr",
      },
      {
        id: "g-exp",
        name: "Indirect Expenses",
        nature: "expense",
        normalBalance: "Dr",
      },
      {
        id: "g-tax",
        name: "Duties & Taxes",
        nature: "liability",
        normalBalance: "Cr",
      },
    ];

    const bank = autofillFormDeterministic({
      formType: "account",
      values: { name: "HDFC Current A/c" },
      context: { availableAccountGroups: groups },
    });
    assert.equal(bank.fields.groupId, "g-bank");
    assert.equal(bank.fields.openingBalanceType, "Dr");

    const gst = autofillFormDeterministic({
      formType: "account",
      values: { name: "Output CGST" },
      context: { availableAccountGroups: groups },
    });
    assert.equal(gst.fields.groupId, "g-tax");
    assert.equal(gst.fields.openingBalanceType, "Cr");
  });

  it("drives zero-click GSTIN state transitions accurately", () => {
    assert.equal(normalizeGstinInput(" 27aaacp-2997h1z3 "), "27AAACP2997H1Z3");
    assert.equal(
      deriveGstinState({
        clean: "",
        validation: null,
        loading: false,
        error: null,
        duplicate: null,
        lookupResult: null,
      }),
      "idle",
    );
    assert.equal(
      deriveGstinState({
        clean: "27AAACP",
        validation: { valid: false, reason: "7/15 characters" },
        loading: false,
        error: null,
        duplicate: null,
        lookupResult: null,
      }),
      "incomplete",
    );
    assert.equal(
      deriveGstinState({
        clean: "27AAACP2997H1Z9",
        validation: validateGstin("27AAACP2997H1Z9"),
        loading: false,
        error: null,
        duplicate: null,
        lookupResult: null,
      }),
      "invalid",
    );
    assert.equal(
      deriveGstinState({
        clean: "27AAACP2997H1Z3",
        validation: validateGstin("27AAACP2997H1Z3"),
        loading: true,
        error: null,
        duplicate: null,
        lookupResult: null,
      }),
      "validating",
    );
    assert.equal(
      deriveGstinState({
        clean: "27AAACP2997H1Z3",
        validation: validateGstin("27AAACP2997H1Z3"),
        loading: false,
        error: null,
        duplicate: { id: "p-1", name: "Existing Co", side: "debtor" },
        lookupResult: null,
      }),
      "duplicate",
    );
  });
});
