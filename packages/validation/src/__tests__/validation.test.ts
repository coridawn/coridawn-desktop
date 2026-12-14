import { describe, expect, it } from "vitest";
import {
  buildScoutDraftFixPlan,
  checkGstinExtended,
  checkHsnSacFormat,
  checkIfscFormat,
  checkPanFormat,
  checkPinCodeMatch,
  checkTanFormat,
  checkUdyamFormat,
  checkUpiVpaFormat,
  validateOpeningBalancesCandidate,
  validatePartyCandidate,
  validateSettingsCandidate,
  validateVoucherCandidate,
} from "../index";

describe("@coridawn/validation shared rules", () => {
  it("validates Indian statutory identifiers and cross-field state/PAN consistency", () => {
    expect(checkPanFormat("AAPFU0939F")).toEqual({
      valid: true,
      entityHint: "Firm" in {} ? "Partnership / LLP" : "Partnership / LLP",
    });
    expect(checkPanFormat("BADPAN").valid).toBe(false);

    const gst = checkGstinExtended("27AAPFU0939F1ZV", {
      expectedStateCode: "29",
      expectedPan: "AAPFU0939F",
    });
    expect(gst.valid).toBe(true);
    expect(gst.stateMismatch).toBe(true);
    expect(gst.panMismatch).toBe(false);

    expect(checkPinCodeMatch("400001", "27").stateMatches).toBe(true);
    expect(checkPinCodeMatch("400001", "29").stateMatches).toBe(false);
    expect(checkIfscFormat("HDFC0001234")).toBe(true);
    expect(checkIfscFormat("HDFC1001234")).toBe(false);
    expect(checkUpiVpaFormat("biz@okicici")).toBe(true);
    expect(checkTanFormat("MUMS12345A")).toBe(true);
    expect(checkUdyamFormat("UDYAM-MH-27-0012345")).toBe(true);
    expect(checkHsnSacFormat("998314", { isService: true }).valid).toBe(true);
    expect(
      checkHsnSacFormat("8413", { isService: false, turnoverAbove5Cr: true })
        .valid,
    ).toBe(false);
  });

  it("evaluates voucher pre-post checklist & produces draft-only Fix with Scout plan", () => {
    const summary = validateVoucherCandidate({
      flowId: "purchase",
      date: "2026-11-17",
      lockedUptoDate: "2026-11-10",
      fyFrom: "2026-04-01",
      fyTo: "2027-03-31",
      voucherNumber: "INV/26-27/001",
      voucherNumberUnique: true,
      supplierBillNumber: "SUP-99",
      supplierDuplicateBillFound: true,
      isServiceVoucher: true,
      party: {
        name: "Kiran Tech LLP",
        partyType: "creditor",
        isMsme: true,
        creditPeriodDays: 60,
        pan: null,
      },
      creditPeriodDays: 60,
      grandTotal: "60000.00",
      roundOff: "12.50",
      items: [
        {
          description: "AMC Service",
          quantity: "1",
          rate: "50000.00",
          hsnSac: "8413", // wrong: non-99 SAC in service mode
        },
      ],
    });

    expect(
      summary.issues.some((i) => i.code === "DUPLICATE_SUPPLIER_BILL"),
    ).toBe(true);
    expect(summary.issues.some((i) => i.code === "LARGE_ROUND_OFF")).toBe(true);
    expect(summary.issues.some((i) => i.code === "MSME_43BH_RISK")).toBe(true);
    expect(summary.issues.some((i) => i.code === "TDS_SECTION_HINT")).toBe(
      true,
    );
    expect(summary.issues.some((i) => i.code === "HSN_SAC_CHECK")).toBe(true);

    const plan = buildScoutDraftFixPlan(summary.issues);
    expect(plan.mode).toBe("draft");
    expect(plan.requiresConfirmation).toBe(true);
    expect(plan.fixes.length).toBeGreaterThanOrEqual(3);
  });

  it("validates party, opening balances, and company settings", () => {
    const pRes = validatePartyCandidate({
      name: "Test Co",
      gstin: "27AAPFU0939F1ZV",
      stateCode: "29",
      pinCode: "400001",
      bankIfsc: "BADIFSC",
    });
    expect(pRes.issues.some((i) => i.code === "GSTIN_STATE_MISMATCH")).toBe(
      true,
    );
    expect(pRes.issues.some((i) => i.code === "INVALID_IFSC")).toBe(true);

    const ob = validateOpeningBalancesCandidate([
      { balance: "1000.00", type: "Dr" },
      { balance: "700.00", type: "Cr" },
    ]);
    expect(ob.issues[0]?.code).toBe("UNBALANCED_OPENING_BALANCES");

    const set = validateSettingsCandidate({
      tan: "BADTAN",
      udyamNumber: "BAD",
    });
    expect(set.issues.map((i) => i.code)).toContain("INVALID_TAN");
    expect(set.issues.map((i) => i.code)).toContain("INVALID_UDYAM");
  });
});
