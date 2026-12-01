import { describe, expect, it } from "vitest";
import {
  applyRecommendedPatchSafe,
  evaluateRecommendedFields,
  inferStateCodeFromPin,
  partyFormSchema,
  stockItemFormSchema,
} from "../index";

describe("Recommended-Optional Field Engine (non-blocking guarantee)", () => {
  it("allows saving minimal Party, Item, Company, Voucher, and GRN records when all recommended fields are blank", () => {
    const partySchemaCheck = partyFormSchema.safeParse({
      name: "Asha Traders",
      partyType: "debtor",
      gstin: "",
      pan: "",
      stateCode: "",
      phone: "",
      email: "",
    });
    expect(partySchemaCheck.success).toBe(true);

    const itemSchemaCheck = stockItemFormSchema.safeParse({
      name: "USB-C Cable",
      itemType: "stock",
      hsnSac: "",
      gstRate: "",
      reorderLevel: "",
      sellingPrice: "",
    });
    expect(itemSchemaCheck.success).toBe(true);

    const evaluations = [
      evaluateRecommendedFields("party", { name: "Asha Traders" }),
      evaluateRecommendedFields("item", { name: "USB-C Cable", gstRate: "" }),
      evaluateRecommendedFields("company", { legalName: "Asha Demo Co" }),
      evaluateRecommendedFields("voucher", { flowId: "sale" }),
      evaluateRecommendedFields("grn", { supplierAccountId: "sup-1" }),
    ];

    for (const ev of evaluations) {
      expect(ev.blocking).toBe(false);
      expect(ev.canSave).toBe(true);
      expect(ev.missingCount).toBeGreaterThan(0);
      for (const finding of ev.findings) {
        expect(finding.blocking).toBe(false);
        expect(["info", "warning"]).toContain(finding.severity);
      }
    }
  });

  it("produces deterministic suggestions for GSTIN->State/PAN, PIN->State, and Item Name->HSN+GST", () => {
    const partyEval = evaluateRecommendedFields("party", {
      name: "Kiran Infotech",
      gstin: "27AAPFU0939F1ZV",
      stateCode: "",
      pan: "",
    });
    expect(partyEval.suggestedPatch.stateCode).toBe("27");
    expect(partyEval.suggestedPatch.pan).toBe("AAPFU0939F");

    expect(inferStateCodeFromPin("411001")).toBe("27");
    const companyEval = evaluateRecommendedFields("company", {
      legalName: "Pune Retail",
      pincode: "411001",
      stateCode: "",
    });
    expect(companyEval.suggestedPatch.stateCode).toBe("27");

    const itemEval = evaluateRecommendedFields("item", {
      name: "Fresh milk 1 Ltr",
      itemType: "stock",
      hsnSac: "",
      gstRate: "",
    });
    expect(itemEval.suggestedPatch.hsnSac).toBe("0401");
    expect(itemEval.suggestedPatch.gstRate).toBe("0");
    expect(itemEval.suggestedPatch.reorderLevel).toBe("5");
  });

  it("never overwrites user-entered values and supports exact 1-click Undo", () => {
    const current = {
      name: "Kiran Infotech",
      gstin: "27AAPFU0939F1ZV",
      stateCode: "29", // user explicitly chose 29
      pan: "",
      phone: "9820011223", // user explicitly entered phone
    };
    const { nextRecord, appliedFields, skippedUserFields, undoPatch } =
      applyRecommendedPatchSafe(current, {
        stateCode: "27",
        pan: "AAPFU0939F",
        phone: "9000000000",
        email: "accounts@kiran.in",
      });

    expect(appliedFields).toEqual(["pan", "email"]);
    expect(skippedUserFields).toEqual(["stateCode", "phone"]);
    expect(nextRecord.stateCode).toBe("29");
    expect(nextRecord.phone).toBe("9820011223");
    expect(nextRecord.pan).toBe("AAPFU0939F");
    expect(nextRecord.email).toBe("accounts@kiran.in");

    const undone = applyRecommendedPatchSafe(nextRecord, undoPatch, {
      isUndo: true,
    });
    expect(undone.nextRecord.pan).toBe("");
    expect(undone.nextRecord.email).toBeNull();
    expect(undone.nextRecord.stateCode).toBe("29");
  });
});
