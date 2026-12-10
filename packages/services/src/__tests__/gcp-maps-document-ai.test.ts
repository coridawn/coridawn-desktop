import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mapDocumentAiEntitiesToDraft } from "../capture/document-ai";
import {
  _resetMapsWarningCacheForTests,
  autocompleteIndianAddress,
  buildStaticMapServerUrl,
  calculateEwayDistanceKm,
  checkAndConsumeMapsBudget,
  GEO_COORDS_TTL_DAYS,
  getGoogleMapsServerKey,
  isGeoCoordinateExpired,
  resolveGstStateCodeFromName,
} from "../integrations/google-maps";

describe("Google Maps & GST State Code helpers", () => {
  const prevServerKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  const prevPublicKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  const prevKillSwitch = process.env.MAPS_KILL_SWITCH;
  const prevBudget = process.env.MAPS_DAILY_BUDGET_CALLS;

  beforeEach(() => {
    delete process.env.GOOGLE_MAPS_SERVER_API_KEY;
    delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    delete process.env.MAPS_KILL_SWITCH;
    delete process.env.MAPS_DAILY_BUDGET_CALLS;
    _resetMapsWarningCacheForTests();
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
    if (prevKillSwitch !== undefined) {
      process.env.MAPS_KILL_SWITCH = prevKillSwitch;
    } else {
      delete process.env.MAPS_KILL_SWITCH;
    }
    if (prevBudget !== undefined) {
      process.env.MAPS_DAILY_BUDGET_CALLS = prevBudget;
    } else {
      delete process.env.MAPS_DAILY_BUDGET_CALLS;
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

  it("never falls back to NEXT_PUBLIC_GOOGLE_MAPS_API_KEY for server calls", () => {
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY = "AIza-public-key-only";
    expect(getGoogleMapsServerKey()).toBeNull();

    process.env.GOOGLE_MAPS_SERVER_API_KEY = "AIza-server-key";
    expect(getGoogleMapsServerKey()).toBe("AIza-server-key");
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

  it("requests lightweight prediction-only field masks on autocomplete (1 call, no N+1 details)", async () => {
    process.env.GOOGLE_MAPS_SERVER_API_KEY = "AIza-test-maps-key";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          suggestions: [
            {
              placePrediction: {
                placeId: "ChIJ-test-1",
                text: { text: "Nariman Point, Mumbai, Maharashtra" },
                structuredFormat: {
                  mainText: { text: "Nariman Point" },
                  secondaryText: { text: "Mumbai, Maharashtra" },
                },
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const res = await autocompleteIndianAddress("Nariman Point", "sess-123");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toBe("https://places.googleapis.com/v1/places:autocomplete");
    const headers = init?.headers as Record<string, string>;
    expect(headers["X-Goog-FieldMask"]).toContain("suggestions.placePrediction.placeId");
    expect(res.suggestions).toEqual([
      {
        placeId: "ChIJ-test-1",
        description: "Nariman Point, Mumbai, Maharashtra",
        mainText: "Nariman Point",
        secondaryText: "Mumbai, Maharashtra",
      },
    ]);
  });

  it("calculates rounded E-Way km via Decimal and requests distanceMeters only by default", async () => {
    process.env.GOOGLE_MAPS_SERVER_API_KEY = "AIza-test-maps-key";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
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
    const headers = fetchSpy.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(headers["X-Goog-FieldMask"]).toBe("routes.distanceMeters");
  });

  it("builds bounded muted server-only Static Maps URLs without markers", () => {
    const url1 = buildStaticMapServerUrl({
      latitude: "19.076090",
      longitude: "72.877426",
      width: 900,
      height: 500,
      dpr: 1,
      apiKey: "server-secret-key",
    });
    expect(url1).toContain("https://maps.googleapis.com/maps/api/staticmap");
    expect(url1).toContain("size=480x270");
    expect(url1).toContain("zoom=14");
    expect(url1).toContain("scale=1");
    expect(url1).toContain("key=server-secret-key");
    expect(url1).toContain("style=");
    expect(url1).not.toContain("markers=");

    const url2 = buildStaticMapServerUrl({
      latitude: "19.076090",
      longitude: "72.877426",
      dpr: 2,
      apiKey: "server-secret-key",
    });
    expect(url2).toContain("size=360x200");
    expect(url2).toContain("scale=2");

    expect(() =>
      buildStaticMapServerUrl({
        latitude: "999",
        longitude: "72.8",
        apiKey: "k",
      }),
    ).toThrow("Invalid map coordinates.");
  });

  it("enforces 30-day coordinate TTL and kill-switch / budget degrade guards", async () => {
    expect(GEO_COORDS_TTL_DAYS).toBe(30);
    const now = new Date("2026-12-10T00:00:00.000Z");
    expect(isGeoCoordinateExpired("2026-11-25T00:00:00.000Z", now)).toBe(false);
    expect(isGeoCoordinateExpired("2026-11-01T00:00:00.000Z", now)).toBe(true);
    expect(isGeoCoordinateExpired(null, now)).toBe(true);

    process.env.MAPS_KILL_SWITCH = "true";
    const killed = await checkAndConsumeMapsBudget(
      "00000000-0000-0000-0000-000000000001",
    );
    expect(killed.allowed).toBe(false);
    if (!killed.allowed) expect(killed.reason).toBe("kill_switch");

    delete process.env.MAPS_KILL_SWITCH;
    process.env.MAPS_DAILY_BUDGET_CALLS = "0";
    const zeroBudget = await checkAndConsumeMapsBudget(
      "00000000-0000-0000-0000-000000000001",
    );
    expect(zeroBudget.allowed).toBe(false);
    if (!zeroBudget.allowed) expect(zeroBudget.reason).toBe("budget_exceeded");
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
