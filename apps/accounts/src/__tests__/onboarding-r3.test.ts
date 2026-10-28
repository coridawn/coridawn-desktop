import { describe, it, expect } from "vitest";
import { TallyXmlAdapter } from "../lib/import/tally-xml";
import { CsvTemplateAdapter } from "../lib/import/csv-template";
import { isTallyDataFolder, findMatchingAdapter } from "../lib/import";
import {
  detectImageFormat,
  sanitiseSvg,
  processLogoUpload,
  generateIdenticonSvg,
} from "../lib/logo";
import { validateGstin, derivePanFromGstin } from "@indisoftpro/tax";

describe("R3 Onboarding: Import Adapters", () => {
  const syntheticTallyXml = `
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Export Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <DATA>
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <COMPANY>
          <NAME>Sharma Electricals &amp; Traders</NAME>
          <ADDRESS.LIST>
            <ADDRESS>Shop 42, Lamington Road</ADDRESS>
            <ADDRESS>Grant Road East</ADDRESS>
            <ADDRESS>Mumbai, Maharashtra - 400007</ADDRESS>
          </ADDRESS.LIST>
          <STATENAME>Maharashtra</STATENAME>
          <GSTIN>27AAPFU0939F1ZV</GSTIN>
          <INCOMETAXNUMBER>AAPFU0939F</INCOMETAXNUMBER>
          <STARTINGFROM>20260401</STARTINGFROM>
          <BOOKSFROM>20260401</BOOKSFROM>
          <CURRENCYNAME>INR</CURRENCYNAME>
        </COMPANY>
      </TALLYMESSAGE>
    </DATA>
  </BODY>
</ENVELOPE>
`;

  it("detects and parses valid synthetic Tally XML export", async () => {
    const adapter = new TallyXmlAdapter();
    expect(adapter.detect(syntheticTallyXml)).toBe(true);

    const profile = await adapter.readCompanyProfile(syntheticTallyXml);
    expect(profile.legalName).toBe("Sharma Electricals & Traders");
    expect(profile.stateCode).toBe("27");
    expect(profile.gstin).toBe("27AAPFU0939F1ZV");
    expect(profile.pan).toBe("AAPFU0939F");
    expect(profile.fyStart).toBe("2026-04-01");
    expect(profile.booksBeginDate).toBe("2026-04-01");
    expect(profile.currency).toBe("INR");
  });

  it("rejects non-Tally XML files", () => {
    const adapter = new TallyXmlAdapter();
    const randomXml = "<root><item>Hello</item></root>";
    expect(adapter.detect(randomXml)).toBe(false);
  });

  it("detects and parses CSV template", async () => {
    const csvContent = `legal_name,gstin,state_code,address,fy_start
Acme Solutions Ltd,27AAPFU0939F1ZV,27,Nariman Point Mumbai,2026-04-01`;

    const adapter = new CsvTemplateAdapter();
    expect(adapter.detect(csvContent)).toBe(true);

    const profile = await adapter.readCompanyProfile(csvContent);
    expect(profile.legalName).toBe("Acme Solutions Ltd");
    expect(profile.gstin).toBe("27AAPFU0939F1ZV");
    expect(profile.stateCode).toBe("27");
    expect(profile.pan).toBe("AAPFU0939F");
  });

  it("flags proprietary Tally native data folders with clear guidance", () => {
    expect(isTallyDataFolder("COMPANY.900")).toBe(true);
    expect(isTallyDataFolder("Tally.sav")).toBe(true);
    expect(isTallyDataFolder("data.tsf")).toBe(true);
    expect(isTallyDataFolder("export.xml")).toBe(false);
    expect(isTallyDataFolder("template.csv")).toBe(false);
  });

  it("findMatchingAdapter identifies appropriate adapter by content", () => {
    const xmlBuffer = Buffer.from(syntheticTallyXml, "utf-8");
    const adapter = findMatchingAdapter(xmlBuffer, "tally_export.xml");
    expect(adapter).toBeDefined();
    expect(adapter?.id).toBe("tally_xml");
  });
});

describe("R3 Onboarding: Logo Processing & Magic Bytes", () => {
  it("detects PNG magic bytes", () => {
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect(detectImageFormat(pngHeader)).toBe("png");
  });

  it("detects JPEG magic bytes", () => {
    const jpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    expect(detectImageFormat(jpegHeader)).toBe("jpeg");
  });

  it("detects WebP magic bytes", () => {
    const webpHeader = Buffer.from("RIFF1234WEBPVP8 ");
    expect(detectImageFormat(webpHeader)).toBe("webp");
  });

  it("detects SVG text header", () => {
    const svgHeader = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100"></svg>',
    );
    expect(detectImageFormat(svgHeader)).toBe("svg");
  });

  it("rejects unknown binary formats", () => {
    const exeHeader = Buffer.from([0x4d, 0x5a, 0x90, 0x00]); // MZ header
    expect(detectImageFormat(exeHeader)).toBeNull();
  });

  it("sanitises clean SVGs and rejects malicious script tags", () => {
    const cleanSvg =
      '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" /></svg>';
    const cleanRes = sanitiseSvg(cleanSvg);
    expect(cleanRes.ok).toBe(true);

    const maliciousScript =
      '<svg><script>alert("xss")</script><circle /></svg>';
    const scriptRes = sanitiseSvg(maliciousScript);
    expect(scriptRes.ok).toBe(false);

    const maliciousHandler = '<svg onload="alert(1)"><circle /></svg>';
    const handlerRes = sanitiseSvg(maliciousHandler);
    expect(handlerRes.ok).toBe(false);
  });

  it("rejects images exceeding 1 MB limit", async () => {
    const oversizedBuffer = Buffer.alloc(1024 * 1024 + 10);
    // Add PNG signature so format check passes but size check fails
    oversizedBuffer[0] = 0x89;
    oversizedBuffer[1] = 0x50;
    oversizedBuffer[2] = 0x4e;
    oversizedBuffer[3] = 0x47;

    await expect(processLogoUpload(oversizedBuffer)).rejects.toThrow(
      /exceeds maximum allowed size/,
    );
  });

  it("generates deterministic GitHub-style identicons from a seed", () => {
    const seedA = "company_123";
    const svg1 = generateIdenticonSvg(seedA, 128);
    const svg2 = generateIdenticonSvg(seedA, 128);
    expect(svg1).toBe(svg2); // Deterministic
    expect(svg1).toContain("<svg");
    expect(svg1).toContain('width="128"');

    const seedB = "company_456";
    const svgDifferent = generateIdenticonSvg(seedB, 128);
    expect(svgDifferent).not.toBe(svg1);
  });
});

describe("R3 Onboarding: GSTIN Luhn Mod-36 Checksum & State Validation", () => {
  it("validates verified official GSTIN vectors (AI-verified)", () => {
    const validGstin = "27AAPFU0939F1ZV";
    const res = validateGstin(validGstin);
    expect(res.valid).toBe(true);
    expect(res.stateCode).toBe("27");
    expect(res.stateName).toBe("Maharashtra");
    expect(res.pan).toBe("AAPFU0939F");
  });

  it("rejects invalid checksum character", () => {
    // 27AAPFU0939F1Z0 (changed last char from V to 0)
    const invalidGstin = "27AAPFU0939F1Z0";
    const res = validateGstin(invalidGstin);
    expect(res.valid).toBe(false);
    expect(res.reason?.toLowerCase()).toContain("checksum mismatch");
  });

  it("derives PAN from GSTIN correctly", () => {
    expect(derivePanFromGstin("27AAPFU0939F1ZV")).toBe("AAPFU0939F");
    expect(derivePanFromGstin("29AABCU9603R1ZJ")).toBe("AABCU9603R");
  });
});
