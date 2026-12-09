import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mapDocumentAiEntitiesToDraft } from "../capture/document-ai";
import {
  autocompleteIndianAddress,
  calculateEwayDistanceKm,
  resolveGstStateCodeFromName,
} from "../integrations/google-maps";

describe("Google Maps & GST State Code helpers", () => {
  const prevServerKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  const prevPublicKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  beforeEach(() => {
    delete process.env.GOOGLE_MAPS_SERVER_API_KEY;
    delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (prevServerKey !== undefined) {
      process.env.GOOGLE_MAPS_SERVER_API_KEY = prevServerKey;
    } else {
      delete process.env.GOOGLE_MAPS_SERVER_API_KEY;
    }
    if (prevPublicKey !== undefined) {
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY = prevPublicKey;
    } else {
      delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    }
  });

  it("maps Indian state and UT names cleanly to official 2-digit GST codes", () => {
    expect(resolveGstStateCodeFromName("Delhi")).toBe("07");
    expect(resolveGstStateCodeFromName("NCT of Delhi")).toBe("07");
    expect(resolveGstStateCodeFromName("Maharashtra")).toBe("27");
    expect(resolveGstStateCodeFromName("Karnataka")).toBe("29");
    expect(resolveGstStateCodeFromName("Tamil Nadu")).toBe("33");
    expect(resolveGstStateCodeFromName("Telangana")).toBe("36");
    expect(resolveGstStateCodeFromName("Andhra Pradesh")).toBe("37");
    expect(resolveGstStateCodeFromName("Ladakh")).toBe("38");
    expect(
      resolveGstStateCodeFromName("Dadra and Nagar Haveli and Daman and Diu"),
    ).toBe("26");
    expect(resolveGstStateCodeFromName("  Uttar   Pradesh ")).toBe("09");
    expect(resolveGstStateCodeFromName("Unknown State")).toBeNull();
    expect(resolveGstStateCodeFromName(null)).toBeNull();
  });

  it("falls back safely when Google Maps API keys are absent", async () => {
    const autoEmpty = await autocompleteIndianAddress("Connaught Place, Delhi");
    expect(autoEmpty).toEqual({ configured: false, suggestions: [] });

    const autoShort = await autocompleteIndianAddress("ab");
    expect(autoShort).toEqual({ configured: false, suggestions: [] });

    const distUnconfigured = await calculateEwayDistanceKm("110001", "400001");
    expect(distUnconfigured).toEqual({
      configured: false,
      distanceKm: null,
      durationText: null,
    });

    const distMissing = await calculateEwayDistanceKm("", "400001");
    expect(distMissing.distanceKm).toBeNull();
    expect(distMissing.error).toContain("required");
  });

  it("calculates rounded E-Way km via Decimal without JS float arithmetic", async () => {
    process.env.GOOGLE_MAPS_SERVER_API_KEY = "AIza-test-maps-key";
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          routes: [{ distanceMeters: 1418620, duration: "79200s" }],
        }),
        { status: 200 },
      ),
    );

    const dist = await calculateEwayDistanceKm("110001", "400001");
    expect(dist).toEqual({
      configured: true,
      distanceKm: "1419",
      durationText: "22h 0m",
    });
  });
});

describe("Google Cloud Document AI Invoice Parser mapper", () => {
  it("extracts GSTIN, invoice metadata, and exact Decimal CGST/SGST totals", () => {
    const draft = mapDocumentAiEntitiesToDraft([
      { type: "supplier_name", mentionText: "Acme Synthetic Suppliers" },
      { type: "supplier_tax_id", mentionText: "07 synth0000a1z5" },
      { type: "receiver_tax_id", mentionText: "27dummy0000a1z5" },
      { type: "invoice_id", mentionText: "INV-2026-041" },
      {
        type: "invoice_date",
        normalizedValue: { dateValue: { year: 2026, month: 12, day: 5 } },
      },
      {
        type: "net_amount",
        normalizedValue: { moneyValue: { units: "10000", nanos: 500000000 } },
      },
      {
        type: "tax_amount",
        mentionText: "CGST 9% 900.05",
        normalizedValue: { moneyValue: { units: "900", nanos: 50000000 } },
      },
      {
        type: "tax_amount",
        mentionText: "SGST 9% 900.05",
        normalizedValue: { moneyValue: { units: "900", nanos: 50000000 } },
      },
      {
        type: "total_amount",
        normalizedValue: { moneyValue: { units: "11800", nanos: 600000000 } },
      },
    ]);

    expect(draft).toEqual({
      supplierName: "Acme Synthetic Suppliers",
      supplierGstin: "07SYNTH0000A1Z5",
      buyerGstin: "27DUMMY0000A1Z5",
      invoiceNumber: "INV-2026-041",
      invoiceDate: "2026-12-05",
      taxableValue: "10000.50",
      cgstAmount: "900.05",
      sgstAmount: "900.05",
      totalAmount: "11800.60",
    });
  });

  it("maps unlabelled total_tax_amount cleanly to IGST fallback", () => {
    const draft = mapDocumentAiEntitiesToDraft([
      { type: "net_amount", mentionText: "5000.00" },
      { type: "total_tax_amount", mentionText: "900.00" },
      { type: "total_amount", mentionText: "5900.00" },
    ]);

    expect(draft.taxableValue).toBe("5000.00");
    expect(draft.igstAmount).toBe("900.00");
    expect(draft.cgstAmount).toBeUndefined();
    expect(draft.totalAmount).toBe("5900.00");
  });
});
