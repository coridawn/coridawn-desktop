import { describe, expect, it } from "vitest";
import {
  GST_POS_STATES,
  GST_STATES,
  indiaTaxProvider,
  parseGstEinvoiceQr,
  verifyGstEinvoiceQrWithNodeCrypto,
} from "../index";

// Official NIC sample SignedQRCode from https://einvoice1.gst.gov.in/Documents/Qrcode_procedure.pdf (fetched 2026-11-29)
const OFFICIAL_NIC_DOC_SAMPLE_QR =
  "eyJhbGciOiJSUzI1NiIsImtpZCI6IjRERTE1NDRBRTY5NUJEQzg0RUM3QkMxMkYyRjU3RjgxM0Y0NEUzMDEiLCJ4NXQiOiJUZUZVU3VhVnZjaE94N3dTOHZWX2dUOUU0d0UiLCJ0eXAiOiJKV1QifQ." +
  "eyJpc3MiOiJOSUMiLCJkYXRhIjoie1wiU2VsbGVyR3N0aW5cIjpcIjM3QVJaUFQ0Mzg0UTFNVFwiLFwiQnV5ZXJHc3RpblwiOlwiMjlBV0dQVjcxMDdCMVoxXCIsXCJEb2NOb1wiOlwiVGVzdC0wMGRmMVwiLFwiRG9jVHlwXCI6XCJJTlZcIixcIkRvY0R0XCI6XCIxNC8wNy8yMDI1XCIsXCJUb3RJbnZWYWxcIjoyLFwiSXRlbUNudFwiOjEsXCJNYWluSHNuQ29kZVwiOlwiMDEwMTkwXCIsXCJJcm5cIjpcImQ5NDc2ODA3ZjU0OTZkZWE5ZmM2NWM2YTk1NDg4N2RiMTU2MDIyYmE0YjBkMTdhMzY4N2Q0MzU3NmJlYjhlMTdcIixcIklybkR0XCI6XCIyMDI1LTA3LTE0IDEyOjQ0OjAwXCJ9In0." +
  "4D9-uAC-SzNtgNDQVWUSNyqJbTrt4vz7nqYE_i1tOFYtI7sZPz-5q8gc4Lq409kC2lrc4f481YWvolgDpJRs3wk0sCw_a6ORfnFPjSvJsr7SW5lgq8Wl13hyi3QBObnQgFxxhPcT9fKZ6PJ4zM6JCwTz6cromylNQ51BXIKAqugBWi5YKx-cjdN6z2x3Zm3NnJhUbPI6331oxviqinlFZe3rUm_QjWoZ1Y3TRWKm23TtAws52xmLPJRd3L6wDdtOArjez9lqtM65pCiM0dc0T3kigGSh3skjnW9PRHOzsrP_LRwoHxjbr4PP-ZK64XDYecvIgDLvluT1nI9IvXuGOA";

function toB64Url(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
}

describe("CountryTaxProvider & GST e-Invoice QR decoder", () => {
  it("keeps GST_STATES at 39 domestic codes and provides 40-row CAS-002 GST_POS_STATES including code 99", () => {
    expect(GST_STATES).toHaveLength(39);
    expect(GST_POS_STATES).toHaveLength(40);
    expect(
      GST_POS_STATES.some((s) => s.code === "99" && s.name === "Other Country"),
    ).toBe(true);

    const withoutForeign = indiaTaxProvider.listJurisdictions();
    const withForeign = indiaTaxProvider.listJurisdictions({
      includeForeign: true,
    });
    expect(withoutForeign).toHaveLength(39);
    expect(withForeign).toHaveLength(40);

    const check = indiaTaxProvider.validateTaxRegistrationId("27AAPFU0939F1ZV");
    expect(check.valid).toBe(true);
    expect(check.statusLabel).toBe("Format valid");
    expect(check.derivedSecondaryId).toBe("AAPFU0939F");
  });

  it("decodes the official NIC sample QR and defaults signature to unverified without a key registry", () => {
    const res = parseGstEinvoiceQr(OFFICIAL_NIC_DOC_SAMPLE_QR);
    expect(res.ok).toBe(true);
    expect(res.signature).toBe("unverified");
    expect(res.signatureLabel).toBe("Decoded from QR — signature not verified");
    expect(res.data?.sellerTaxRegistrationId).toBe("37ARZPT4384Q1MT");
    expect(res.data?.buyerTaxRegistrationId).toBe("29AWGPV7107B1Z1");
    expect(res.data?.documentNumber).toBe("Test-00df1");
    expect(res.data?.documentType).toBe("INV");
    expect(res.data?.documentDateIso).toBe("2025-07-14");
    expect(res.data?.totalValue).toBe("2.00");
    expect(res.data?.itemCount).toBe(1);
    expect(res.data?.primaryClassificationCode).toBe("010190");
    expect(res.data?.officialReferenceId).toBe(
      "d9476807f5496dea9fc65c6a954887db156022ba4b0d17a3687d43576beb8e17",
    );
  });

  it("cryptographically verifies the official NIC sample QR when the NIC sample public key is enabled, and rejects tampering", () => {
    const verified = verifyGstEinvoiceQrWithNodeCrypto(
      OFFICIAL_NIC_DOC_SAMPLE_QR,
      {
        includeDocSampleKey: true,
      },
    );
    expect(verified.ok).toBe(true);
    expect(verified.signature).toBe("verified");
    expect(verified.signatureLabel).toContain("Signature verified");

    // Production mode without doc sample key fails closed to unverified
    const prodDefault = verifyGstEinvoiceQrWithNodeCrypto(
      OFFICIAL_NIC_DOC_SAMPLE_QR,
    );
    expect(prodDefault.ok).toBe(true);
    expect(prodDefault.signature).toBe("unverified");

    // Tampered signature byte must fail with signature: invalid
    const tampered = OFFICIAL_NIC_DOC_SAMPLE_QR.slice(0, -4) + "AAAA";
    const invalid = verifyGstEinvoiceQrWithNodeCrypto(tampered, {
      includeDocSampleKey: true,
    });
    expect(invalid.ok).toBe(false);
    expect(invalid.signature).toBe("invalid");
  });

  it("handles SYNTHETIC QR edge cases (non-NIC issuer warning, bad GSTIN warning)", () => {
    const syntheticJwt = [
      toB64Url({ alg: "RS256", typ: "JWT", kid: "SYNTHETIC-KID" }),
      toB64Url({
        iss: "OTHER",
        data: JSON.stringify({
          SellerGstin: "27AAPFU0939F1ZA", // bad checksum
          BuyerGstin: "URP",
          DocNo: "SYNTH-001",
          DocTyp: "CRN",
          DocDt: "31/03/2026",
          TotInvVal: "1234.50",
          ItemCnt: 2,
          MainHsnCode: "8517",
          Irn: "a".repeat(64),
        }),
      }),
      "syntheticSigSegment",
    ].join(".");

    const res = parseGstEinvoiceQr(syntheticJwt);
    expect(res.ok).toBe(true);
    expect(res.signature).toBe("unverified");
    expect(res.data?.documentDateIso).toBe("2026-03-31");
    expect(res.data?.totalValue).toBe("1234.50");
    expect(res.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it("fuzzes garbage, oversize, truncated, and unicode inputs without throwing", () => {
    const adversarial = [
      "",
      "   ",
      "not-a-jwt",
      "a.b",
      "a.b.c.d",
      "...",
      "eyJ.eyJ.sig",
      "!".repeat(9000),
      "x".repeat(8193),
      `${toB64Url({ alg: "RS256" })}.${toB64Url({ iss: "NIC", data: "{bad json" })}.sig`,
      `${toB64Url({ alg: "RS256" })}.${toB64Url({ iss: "NIC", data: { SellerGstin: "short" } })}.sig`,
      "नमस्ते.🔥.🇮🇳",
    ];
    for (const input of adversarial) {
      const res = parseGstEinvoiceQr(input);
      expect(res.ok).toBe(false);
    }

    // 200 deterministic pseudo-random fuzz strings
    let seed = 1337;
    for (let i = 0; i < 200; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const len = seed % 512;
      let s = "";
      for (let j = 0; j < len; j++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        s += String.fromCharCode(32 + (seed % 95));
      }
      const res = parseGstEinvoiceQr(s);
      expect(typeof res.ok).toBe("boolean");
    }
  });
});
