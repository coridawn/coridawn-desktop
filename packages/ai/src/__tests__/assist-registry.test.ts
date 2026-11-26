import { describe, expect, it } from "vitest";
import {
  ASSIST_FIELD_REGISTRY,
  getLocalAssistHint,
  isFieldDenylisted,
  redactPiiForAssist,
} from "../assist-registry";

describe("Sidekick Pal Assist Registry, Denylist & PII Redaction", () => {
  it("denylists sensitive fields and password input types unconditionally", () => {
    expect(isFieldDenylisted("auth.password")).toBe(true);
    expect(isFieldDenylisted("user.secret")).toBe(true);
    expect(isFieldDenylisted("verify.otp")).toBe(true);
    expect(isFieldDenylisted("api.token")).toBe(true);
    expect(isFieldDenylisted("party.bankAccount")).toBe(true);
    expect(isFieldDenylisted("party.ifsc")).toBe(true);
    expect(isFieldDenylisted("party.pan")).toBe(true);
    expect(isFieldDenylisted("party.aadhaar")).toBe(true);
    expect(isFieldDenylisted("item.name", "password")).toBe(true);
    expect(isFieldDenylisted("item.name", "text", "secret_key")).toBe(true);

    expect(isFieldDenylisted("item.name", "text", "name")).toBe(false);
    expect(isFieldDenylisted("item.hsnSac", "text", "hsnSac")).toBe(false);
    expect(isFieldDenylisted("party.gstin", "text", "gstin")).toBe(false);
  });

  it("redacts emails, Indian phone numbers, PAN, GSTIN, Aadhaar and account numbers", () => {
    const raw =
      "Call +91 9876543210 or mail accounts@acme.in, PAN ABCDE1234F, GSTIN 27AABCU9603R1ZN, Aadhaar 1234 5678 9012, Acct 123456789012";
    const redacted = redactPiiForAssist(raw);
    expect(redacted).not.toContain("9876543210");
    expect(redacted).not.toContain("accounts@acme.in");
    expect(redacted).not.toContain("ABCDE1234F");
    expect(redacted).not.toContain("27AABCU9603R1ZN");
    expect(redacted).not.toContain("9012");
    expect(redacted).not.toContain("123456789012");
    expect(redacted).toContain("[REDACTED_EMAIL]");
    expect(redacted).toContain("[REDACTED_PHONE]");
  });

  it("provides deterministic CBIC HSN and description hints with zero LLM calls", () => {
    const sampleCatalog = [
      {
        code: "4901",
        description:
          "Printed books, brochures, leaflets and educational textbooks",
        isService: false,
        gstRate: "0",
        unit: "PCS",
        category: "Office Supplies",
        notificationRef: "CBIC Notif 02/2017-CT(Rate)",
      },
    ];
    expect(ASSIST_FIELD_REGISTRY["item.name"]?.supportsDuplicateCheck).toBe(
      true,
    );
    const hsnHint = getLocalAssistHint({
      fieldKey: "item.hsnSac",
      value: "",
      context: { itemName: "Printed educational textbooks" },
      hsnDirectory: sampleCatalog,
    });
    expect(hsnHint?.suggestedValue).toBe("4901");
    expect(hsnHint?.confidence).toBe("deterministic");

    const gstHint = getLocalAssistHint({
      fieldKey: "item.gstRate",
      value: "",
      context: { hsnSac: "4901" },
      hsnDirectory: sampleCatalog,
    });
    expect(gstHint?.suggestedValue).toBe("0");

    const descHint = getLocalAssistHint({
      fieldKey: "item.description",
      value: "",
      context: { itemName: "Printed books" },
      hsnDirectory: sampleCatalog,
    });
    expect(descHint?.suggestedValue).toContain("Printed books");
  });
});
