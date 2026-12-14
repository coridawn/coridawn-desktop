import { describe, expect, it } from "vitest";
import { calculateGstinChecksum } from "@coridawn/tax";
import { createScoutSdkTools } from "../sdk-tools";
import { computeStagedDiff, toUiStagedStatus } from "../staged-changes";
import { validateStagedProposal } from "../staged-validator";

const COMPANY_A = "00000000-0000-4000-8000-000000000001";
const COMPANY_B = "00000000-0000-4000-8000-000000000002";

function makeValidGstin(prefix14 = "27SYNTH0000A1Z"): string {
  return `${prefix14}${calculateGstinChecksum(prefix14)}`;
}

describe("Staged Proposal Accounting Invariant Validator & Lifecycle", () => {
  it("validates MacBook Air stock item with opening qty and warns when opening rate is omitted", () => {
    const okWithRate = validateStagedProposal(
      "stock_item",
      {
        name: "Apple MacBook Air",
        itemType: "stock",
        hsnSac: "8471",
        gstRate: "18",
        unitSymbol: "PCS",
        openingQuantity: "10",
        openingRate: "84000.00",
        sellingPrice: "89900.00",
      },
      { companyId: COMPANY_A, companyStateCode: "27" },
    );
    expect(okWithRate.valid).toBe(true);
    expect(okWithRate.hardErrors).toEqual([]);
    expect(okWithRate.warnings).toEqual([]);

    const missingRate = validateStagedProposal(
      "stock_item",
      {
        name: "Apple MacBook Air",
        itemType: "stock",
        hsnSac: "8471",
        gstRate: "18",
        openingQuantity: "10",
      },
      { companyId: COMPANY_A },
    );
    expect(missingRate.valid).toBe(true);
    expect(
      missingRate.warnings.some((w) => /opening valuation rate/i.test(w)),
    ).toBe(true);

    const badSacOnGoods = validateStagedProposal(
      "stock_item",
      {
        name: "MacBook Air",
        itemType: "stock",
        hsnSac: "998314",
        gstRate: "18",
      },
      { companyId: COMPANY_A },
    );
    expect(badSacOnGoods.valid).toBe(false);
    expect(badSacOnGoods.hardErrors[0]).toMatch(/SAC 99xxxx/i);
  });

  it("rejects unbalanced double-entry vouchers, bad GST splits, and closed-FY/finalized mutations", () => {
    const unbalanced = validateStagedProposal(
      "draft_invoice",
      {
        kind: "sale",
        partyName: "Acme Traders",
        itemName: "MacBook Air",
        quantity: "1",
        rate: "89900.00",
        gstRate: "18",
        lines: [
          { debit: "106082.00", credit: "0.00" },
          { debit: "0.00", credit: "100000.00" },
        ],
      },
      { companyId: COMPANY_A, companyStateCode: "27" },
    );
    expect(unbalanced.valid).toBe(false);
    expect(
      unbalanced.hardErrors.some((e) => /Double-entry imbalance/i.test(e)),
    ).toBe(true);

    const badIntraIgst = validateStagedProposal(
      "draft_invoice",
      {
        kind: "sale",
        partyName: "Mumbai Buyer",
        itemName: "MacBook Air",
        quantity: "1",
        rate: "89900.00",
        gstRate: "18",
        placeOfSupplyStateCode: "27",
        igstAmount: "16182.00",
      },
      { companyId: COMPANY_A, companyStateCode: "27" },
    );
    expect(badIntraIgst.valid).toBe(false);
    expect(badIntraIgst.hardErrors[0]).toMatch(/CGST \+ SGST, not IGST/i);

    const closedFy = validateStagedProposal(
      "draft_invoice",
      {
        kind: "sale",
        partyName: "Historical",
        itemName: "MacBook Air",
        quantity: "1",
        rate: "89900.00",
        gstRate: "18",
        date: "2025-11-15",
        isFinalized: true,
        markAsPaid: true,
      },
      {
        companyId: COMPANY_A,
        closedFiscalYears: [
          {
            name: "FY 2025-26",
            startDate: "2025-04-01",
            endDate: "2026-03-31",
            isClosed: true,
          },
        ],
      },
    );
    expect(closedFy.valid).toBe(false);
    expect(closedFy.hardErrors).toHaveLength(3);
  });

  it("validates GSTIN Mod-36 checksums, state prefixes, and cross-tenant isolation", () => {
    const validGstin = makeValidGstin("27SYNTH0000A1Z");
    const okParty = validateStagedProposal(
      "party",
      {
        name: "Synthetic Retail",
        role: "customer",
        gstin: validGstin,
        stateCode: "27",
      },
      { companyId: COMPANY_A },
    );
    expect(okParty.valid).toBe(true);

    const badChecksum = validateStagedProposal(
      "party",
      { name: "Bad GSTIN", gstin: "27SYNTH0000A1Z0" },
      { companyId: COMPANY_A },
    );
    expect(badChecksum.valid).toBe(false);

    const crossTenant = validateStagedProposal(
      "party",
      { name: "Cross Tenant", companyId: COMPANY_B },
      { companyId: COMPANY_A },
    );
    expect(crossTenant.valid).toBe(false);
    expect(crossTenant.hardErrors[0]).toMatch(/Cross-tenant/i);
  });

  it("validates Cost/Profit Centre allocation sums and computes edit diffs", () => {
    const badPct = validateStagedProposal(
      "ledger_allocation",
      {
        voucherLineId: "00000000-0000-4000-8000-000000000011",
        ledgerName: "Office Rent",
        lineAmount: "50000.00",
        allocations: [
          {
            costCentreId: "00000000-0000-4000-8000-000000000021",
            percent: "60",
          },
          {
            costCentreId: "00000000-0000-4000-8000-000000000022",
            percent: "30",
          },
        ],
      },
      { companyId: COMPANY_A },
    );
    expect(badPct.valid).toBe(false);
    expect(badPct.hardErrors[0]).toMatch(/100%/);

    const diff = computeStagedDiff(
      { name: "MacBook Air", gstRate: "18", sellingPrice: "89900.00" },
      { name: "Apple MacBook Air", gstRate: "18", sellingPrice: "84000.00" },
    );
    expect(diff).toEqual({
      name: { before: "MacBook Air", after: "Apple MacBook Air" },
      sellingPrice: { before: "89900.00", after: "84000.00" },
    });

    expect(toUiStagedStatus("pending_review")).toBe("ready");
    expect(toUiStagedStatus("in_review")).toBe("in_review");
    expect(toUiStagedStatus("published")).toBe("saved");
    expect(toUiStagedStatus("discarded")).toBe("discarded");
  });

  it("stages MacBook Air proposal & live update cleanly through createScoutSdkTools without mutating DB", async () => {
    const scope = {
      companyId: COMPANY_A,
      userId: "user-1",
      period: {
        key: "this_fy" as const,
        from: "2026-04-01" as const,
        to: "2027-03-31" as const,
      },
    };
    const tools = createScoutSdkTools(scope, { role: "owner" });
    const ctx = { toolCallId: "tc-stg-1", messages: [], context: {} };

    const staged = (await tools.stage_draft_item.execute!(
      {
        name: "Apple MacBook Air",
        itemType: "stock",
        hsnSac: "8471",
        gstRate: "18",
        unitSymbol: "PCS",
        openingQuantity: "10",
        openingRate: "84000",
        sellingPrice: "89900",
      },
      ctx,
    )) as {
      kind: string;
      entityType: string;
      status: string;
      fields: Record<string, unknown>;
    };

    expect(staged.kind).toBe("staged_workspace_change");
    expect(staged.entityType).toBe("stock_item");
    expect(staged.status).toBe("ready");
    expect(staged.fields.openingQuantity).toBe("10");
    expect(staged.fields.openingRate).toBe("84000.00");

    const updated = (await tools.update_staged_change.execute!(
      {
        stagedId: "chg-test-1",
        entityType: "stock_item",
        fields: { gstRate: "18", sellingPrice: "92900.00" },
      },
      ctx,
    )) as { kind: string; fields: Record<string, unknown> };
    expect(updated.kind).toBe("staged_workspace_update");
    expect(updated.fields.sellingPrice).toBe("92900.00");
  });
});
