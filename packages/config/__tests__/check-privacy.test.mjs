import { describe, expect, it } from "vitest";
import { scanContentForPrivacyViolations } from "../../../scripts/check-privacy.mjs";

describe("scripts/check-privacy", () => {
  it("flags an unapproved valid GSTIN, PAN, real company name, email, phone, and .900 file in bridge scope", () => {
    const sample = [
      "<ENVELOPE>",
      `  <COMPANY>${"Nav " + "Bharat Trading Corporation"}</COMPANY>`,
      `  <PARTYGSTIN>${"27AABCU" + "9603R1ZM"}</PARTYGSTIN>`,
      `  <INCOMETAXNUMBER>${"AABCU" + "9603R"}</INCOMETAXNUMBER>`,
      `  <EMAIL>${"owner@" + "clientdomain.co.in"}</EMAIL>`,
      `  <LEDGERMOBILE>${"98112" + "23344"}</LEDGERMOBILE>`,
      "</ENVELOPE>",
    ].join("\n");
    const hits = scanContentForPrivacyViolations(
      "apps/tally-bridge/internal/simulator/bad_test.go",
      sample,
    );
    const kinds = new Set(hits.map((h) => h.kind));
    expect(kinds.has("REAL_COMPANY_NAME")).toBe(true);
    expect(kinds.has("UNAPPROVED_GSTIN")).toBe(true);
    expect(kinds.has("UNAPPROVED_PAN")).toBe(true);
    expect(kinds.has("UNAPPROVED_EMAIL")).toBe(true);
    expect(kinds.has("UNAPPROVED_PHONE")).toBe(true);

    const binaryHits = scanContentForPrivacyViolations(
      "apps/tally-bridge/testdata/TranMgr.900",
      "",
    );
    expect(binaryHits.map((h) => h.kind)).toContain("RAW_TALLY_900_FILE");
  });

  it("allows synthetic SYNTH0000A placeholders and @example.com emails", () => {
    const clean = `
      <ENVELOPE>
        <COMPANY>Synthetic Alpha Mfg Pvt Ltd</COMPANY>
        <PARTYGSTIN>27SYNTH0000A1Z5</PARTYGSTIN>
        <INCOMETAXNUMBER>SYNTH0000A</INCOMETAXNUMBER>
        <EMAIL>ap@synthetic-alpha.example.com</EMAIL>
        <LEDGERMOBILE>9000000000</LEDGERMOBILE>
      </ENVELOPE>
    `;
    const hits = scanContentForPrivacyViolations(
      "apps/tally-bridge/internal/simulator/fixtures.go",
      clean,
    );
    expect(hits).toEqual([]);
  });
});
