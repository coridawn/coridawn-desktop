import { describe, expect, it } from "vitest";
import {
  isGenuineImportTransaction,
  isImportPurchaseLedger,
  isReturnPurchaseLedger,
  resolveDefaultFlowLedger,
  type FlowLedgerCandidate,
} from "../transactions/flows";

describe("Workstream 1B — Import Purchase Ledger isolation", () => {
  const coaWithImportFirst: FlowLedgerCandidate[] = [
    {
      id: "acc-import",
      name: "Import Purchases",
      code: "PUR_IMPORT",
      isParty: false,
      reservedKey: "purchase_accounts",
      nature: "expense",
    },
    {
      id: "acc-local",
      name: "Purchase Account",
      code: "PUR01",
      isParty: false,
      reservedKey: "purchase_accounts",
      nature: "expense",
    },
    {
      id: "acc-ret",
      name: "Purchase Return",
      code: "PUR_RET",
      isParty: false,
      reservedKey: "purchase_accounts",
      nature: "expense",
    },
    {
      id: "acc-sales",
      name: "Sales Account",
      code: "SAL01",
      isParty: false,
      reservedKey: "sales_accounts",
      nature: "income",
    },
    {
      id: "acc-exp-sales",
      name: "Export Sales",
      code: "SAL_EXPORT",
      isParty: false,
      reservedKey: "sales_accounts",
      nature: "income",
    },
  ];

  it("identifies Import Purchase and Purchase Return ledgers accurately", () => {
    expect(
      isImportPurchaseLedger({ name: "Import Purchases", code: "PUR_IMPORT" }),
    ).toBe(true);
    expect(
      isImportPurchaseLedger({ name: "Purchases - Imports", code: null }),
    ).toBe(true);
    expect(
      isImportPurchaseLedger({ name: "Overseas Stock", code: "IMPORT_01" }),
    ).toBe(true);
    expect(
      isImportPurchaseLedger({ name: "Purchase Account", code: "PUR01" }),
    ).toBe(false);
    expect(
      isImportPurchaseLedger({ name: "Important Supplies", code: "SUP01" }),
    ).toBe(false);

    expect(
      isReturnPurchaseLedger({ name: "Purchase Return", code: "PUR_RET" }),
    ).toBe(true);
    expect(
      isReturnPurchaseLedger({ name: "Purchase Returns", code: null }),
    ).toBe(true);
    expect(
      isReturnPurchaseLedger({ name: "Purchase Account", code: "PUR01" }),
    ).toBe(false);
  });

  it("detects genuine import transactions strictly", () => {
    expect(isGenuineImportTransaction(undefined)).toBe(false);
    expect(isGenuineImportTransaction({ isImport: false })).toBe(false);
    expect(isGenuineImportTransaction({ supplyType: "INTRASTATE" })).toBe(
      false,
    );
    expect(isGenuineImportTransaction({ supplyType: "INTERSTATE" })).toBe(
      false,
    );
    expect(isGenuineImportTransaction({ supplierCountry: "IN" })).toBe(false);
    expect(isGenuineImportTransaction({ supplierCountry: "India" })).toBe(
      false,
    );
    expect(isGenuineImportTransaction({ billOfEntryNumber: "   " })).toBe(
      false,
    );

    expect(isGenuineImportTransaction({ isImport: true })).toBe(true);
    expect(isGenuineImportTransaction({ supplyType: "IMPORT" })).toBe(true);
    expect(isGenuineImportTransaction({ supplyType: "import_services" })).toBe(
      true,
    );
    expect(isGenuineImportTransaction({ supplierCountry: "US" })).toBe(true);
    expect(
      isGenuineImportTransaction({ supplierGstRegistrationType: "overseas" }),
    ).toBe(true);
    expect(isGenuineImportTransaction({ billOfEntryNumber: "BOE-99102" })).toBe(
      true,
    );
  });

  it("NEVER selects Import Purchases for domestic intrastate or interstate purchases even when first alphabetically", () => {
    expect(resolveDefaultFlowLedger(coaWithImportFirst, "purchase")).toBe(
      "acc-local",
    );
    expect(
      resolveDefaultFlowLedger(coaWithImportFirst, "purchase", {
        supplyType: "INTRASTATE",
        supplierCountry: "IN",
      }),
    ).toBe("acc-local");
    expect(
      resolveDefaultFlowLedger(coaWithImportFirst, "purchase", {
        supplyType: "INTERSTATE",
        supplierCountry: "IN",
      }),
    ).toBe("acc-local");
  });

  it("falls back to domestic purchase ledger (never Import Purchases) even when Purchase Account is renamed", () => {
    const renamedCoa: FlowLedgerCandidate[] = [
      {
        id: "acc-import",
        name: "Import Purchases",
        code: "PUR_IMPORT",
        isParty: false,
        reservedKey: "purchase_accounts",
        nature: "expense",
      },
      {
        id: "acc-ret",
        name: "Purchase Return",
        code: "PUR_RET",
        isParty: false,
        reservedKey: "purchase_accounts",
        nature: "expense",
      },
      {
        id: "acc-custom-local",
        name: "Local Material Purchases",
        code: "MAT01",
        isParty: false,
        reservedKey: "purchase_accounts",
        nature: "expense",
      },
    ];
    expect(resolveDefaultFlowLedger(renamedCoa, "purchase")).toBe(
      "acc-custom-local",
    );
    expect(
      resolveDefaultFlowLedger(renamedCoa, "purchase", {
        supplyType: "INTERSTATE",
      }),
    ).toBe("acc-custom-local");
  });

  it("selects Import Purchases ONLY for genuine import transactions", () => {
    expect(
      resolveDefaultFlowLedger(coaWithImportFirst, "purchase", {
        supplyType: "IMPORT",
      }),
    ).toBe("acc-import");
    expect(
      resolveDefaultFlowLedger(coaWithImportFirst, "purchase", {
        supplierCountry: "DE",
      }),
    ).toBe("acc-import");
    expect(
      resolveDefaultFlowLedger(coaWithImportFirst, "purchase", {
        billOfEntryNumber: "BOE/2026/001",
      }),
    ).toBe("acc-import");
  });

  it("excludes Export Sales / Sales Returns when resolving domestic sales default ledger", () => {
    const exportFirst: FlowLedgerCandidate[] = [
      {
        id: "acc-exp",
        name: "Export Sales",
        code: "SAL_EXPORT",
        isParty: false,
        reservedKey: "sales_accounts",
        nature: "income",
      },
      {
        id: "acc-ret",
        name: "Sales Return",
        code: "SAL_RET",
        isParty: false,
        reservedKey: "sales_accounts",
        nature: "income",
      },
      {
        id: "acc-dom",
        name: "Domestic Revenue",
        code: "REV01",
        isParty: false,
        reservedKey: "sales_accounts",
        nature: "income",
      },
    ];
    expect(resolveDefaultFlowLedger(exportFirst, "sale")).toBe("acc-dom");
  });
});
