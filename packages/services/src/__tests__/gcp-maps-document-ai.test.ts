import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  extractGstinAddressLines,
  extractIndianPlaceAddress,
  isGooglePlusCode,
  stripPlusCodesFromText,
} from "@coridawn/contracts";
import { mapDocumentAiEntitiesToDraft } from "../capture/document-ai";
import {
  _resetMapsWarningCacheForTests,
  autocompleteIndianAddress,
  buildStaticMapServerUrl,
  calculateEwayDistanceKm,
  checkAndConsumeMapsBudget,
  DEFAULT_MAPS_DAILY_BUDGETS,
  GEO_COORDS_TTL_DAYS,
  geocodeIndianAddress,
  getGoogleMapsServerKey,
  getMapsDailyBudgetLimit,
  isGeoCoordinateExpired,
  isHighPrecisionGeocode,
  normalizeIndianAddressForGeocode,
  resolveGstStateCodeFromName,
  resolveIndianPlaceDetails,
} from "../integrations/google-maps";

describe("Google Maps & GST State Code helpers", () => {
  const prevServerKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  const prevKillSwitch = process.env.MAPS_KILL_SWITCH;
  const prevBudget = process.env.MAPS_DAILY_BUDGET_CALLS;
  const prevBudgetAuto = process.env.MAPS_DAILY_BUDGET_AUTOCOMPLETE;
  const prevBudgetStatic = process.env.MAPS_DAILY_BUDGET_STATIC;
  const prevBudgetDetails = process.env.MAPS_DAILY_BUDGET_DETAILS;
  const prevBudgetRoutes = process.env.MAPS_DAILY_BUDGET_ROUTES;
  const prevBudgetGeocode = process.env.MAPS_DAILY_BUDGET_GEOCODE;

  beforeEach(() => {
    delete process.env.GOOGLE_MAPS_SERVER_API_KEY;
    delete process.env.MAPS_KILL_SWITCH;
    delete process.env.MAPS_DAILY_BUDGET_CALLS;
    delete process.env.MAPS_DAILY_BUDGET_AUTOCOMPLETE;
    delete process.env.MAPS_DAILY_BUDGET_STATIC;
    delete process.env.MAPS_DAILY_BUDGET_DETAILS;
    delete process.env.MAPS_DAILY_BUDGET_ROUTES;
    delete process.env.MAPS_DAILY_BUDGET_GEOCODE;
    _resetMapsWarningCacheForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (prevServerKey !== undefined) {
      process.env.GOOGLE_MAPS_SERVER_API_KEY = prevServerKey;
    } else {
      delete process.env.GOOGLE_MAPS_SERVER_API_KEY;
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
    const restoreVar = (key: string, prev: string | undefined) => {
      if (prev !== undefined) process.env[key] = prev;
      else delete process.env[key];
    };
    restoreVar("MAPS_DAILY_BUDGET_AUTOCOMPLETE", prevBudgetAuto);
    restoreVar("MAPS_DAILY_BUDGET_STATIC", prevBudgetStatic);
    restoreVar("MAPS_DAILY_BUDGET_DETAILS", prevBudgetDetails);
    restoreVar("MAPS_DAILY_BUDGET_ROUTES", prevBudgetRoutes);
    restoreVar("MAPS_DAILY_BUDGET_GEOCODE", prevBudgetGeocode);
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

  it("reads only GOOGLE_MAPS_SERVER_API_KEY (never client-exposed keys)", () => {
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
    expect(String(url)).toBe(
      "https://places.googleapis.com/v1/places:autocomplete",
    );
    const headers = init?.headers as Record<string, string>;
    expect(headers["X-Goog-FieldMask"]).toContain(
      "suggestions.placePrediction.placeId",
    );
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
    const headers = fetchSpy.mock.calls[0]?.[1]?.headers as Record<
      string,
      string
    >;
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

  it("enforces 30-day coordinate TTL, per-type budgets, session dedup, and kill-switch", async () => {
    expect(GEO_COORDS_TTL_DAYS).toBe(30);
    expect(DEFAULT_MAPS_DAILY_BUDGETS).toEqual({
      autocomplete: 100,
      static: 200,
      details: 100,
      routes: 50,
      geocode: 50,
    });
    expect(getMapsDailyBudgetLimit("autocomplete")).toBe(100);
    expect(getMapsDailyBudgetLimit("static")).toBe(200);
    expect(getMapsDailyBudgetLimit("details")).toBe(100);
    expect(getMapsDailyBudgetLimit("routes")).toBe(50);
    expect(getMapsDailyBudgetLimit("geocode")).toBe(50);

    process.env.MAPS_DAILY_BUDGET_ROUTES = "25";
    expect(getMapsDailyBudgetLimit("routes")).toBe(25);

    const now = new Date("2026-12-10T00:00:00.000Z");
    expect(isGeoCoordinateExpired("2026-11-25T00:00:00.000Z", now)).toBe(false);
    expect(isGeoCoordinateExpired("2026-11-01T00:00:00.000Z", now)).toBe(true);
    expect(isGeoCoordinateExpired(null, now)).toBe(true);

    // Autocomplete deduplicates keystrokes by sessionToken -> charged once per session
    let dbCount = 0;
    const incrementFn = vi.fn(async () => {
      dbCount += 1;
      return dbCount;
    });
    const firstKeystroke = await checkAndConsumeMapsBudget(
      "00000000-0000-0000-0000-000000000001",
      {
        operation: "autocomplete",
        sessionToken: "sess-del-01",
        usageDate: "2026-12-10",
        _incrementFn: incrementFn,
      },
    );
    const secondKeystroke = await checkAndConsumeMapsBudget(
      "00000000-0000-0000-0000-000000000001",
      {
        operation: "autocomplete",
        sessionToken: "sess-del-01",
        usageDate: "2026-12-10",
        _incrementFn: incrementFn,
      },
    );
    const newSession = await checkAndConsumeMapsBudget(
      "00000000-0000-0000-0000-000000000001",
      {
        operation: "autocomplete",
        sessionToken: "sess-del-02",
        usageDate: "2026-12-10",
        _incrementFn: incrementFn,
      },
    );
    expect(firstKeystroke).toEqual({ allowed: true, used: 1, limit: 100 });
    expect(secondKeystroke).toEqual({ allowed: true, used: 1, limit: 100 });
    expect(newSession).toEqual({ allowed: true, used: 2, limit: 100 });
    expect(incrementFn).toHaveBeenCalledTimes(2);

    process.env.MAPS_KILL_SWITCH = "true";
    const killed = await checkAndConsumeMapsBudget(
      "00000000-0000-0000-0000-000000000001",
    );
    expect(killed.allowed).toBe(false);
    if (!killed.allowed) expect(killed.reason).toBe("kill_switch");

    delete process.env.MAPS_KILL_SWITCH;
    process.env.MAPS_DAILY_BUDGET_STATIC = "0";
    const zeroBudget = await checkAndConsumeMapsBudget(
      "00000000-0000-0000-0000-000000000001",
      { operation: "static" },
    );
    expect(zeroBudget.allowed).toBe(false);
    if (!zeroBudget.allowed) expect(zeroBudget.reason).toBe("budget_exceeded");
  });

  it("normalizes noisy Indian GSTIN addresses and escalates progressive fallback queries cleanly", async () => {
    const norm = normalizeIndianAddressForGeocode(
      "GROUND FLOOR, WA 52, MAIN MARKET, SHAKARPUR, East Delhi, Delhi, Delhi, 110092, 110092",
    );
    expect(norm.pincode).toBe("110092");
    expect(norm.normalized).toBe(
      "GROUND FLOOR, WA 52, MAIN MARKET, SHAKARPUR, East Delhi, Delhi, 110092, India",
    );
    expect(norm.strippedForRetry).toBe(
      "WA 52, MAIN MARKET, SHAKARPUR, East Delhi, Delhi, 110092, India",
    );

    expect(isHighPrecisionGeocode("ROOFTOP")).toBe(true);
    expect(isHighPrecisionGeocode("RANGE_INTERPOLATED")).toBe(true);
    expect(isHighPrecisionGeocode("PLACE_ID")).toBe(true);
    expect(isHighPrecisionGeocode("GEOMETRIC_CENTER")).toBe(false);
    expect(isHighPrecisionGeocode("APPROXIMATE")).toBe(false);
    expect(isHighPrecisionGeocode(null)).toBe(false);

    process.env.GOOGLE_MAPS_SERVER_API_KEY = "AIza-test-geocode";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "OK",
            results: [
              {
                place_id: "coarse-1",
                geometry: {
                  location: { lat: 28.6279, lng: 77.2786 },
                  location_type: "APPROXIMATE",
                },
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "OK",
            results: [
              {
                place_id: "street-2",
                geometry: {
                  location: { lat: 28.6315, lng: 77.2772 },
                  location_type: "ROOFTOP",
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );

    const res = await geocodeIndianAddress(
      "GROUND FLOOR, WA 52, MAIN MARKET, SHAKARPUR, East Delhi, Delhi, 110092, 110092",
    );
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(res.geocodePrecision).toBe("ROOFTOP");
    expect(res.placeId).toBe("street-2");
    expect(res.latitude).toBe("28.631500");
  });

  it("strips Google Plus Codes and extracts clean Indian Places Essentials & GSTIN address lines", async () => {
    expect(isGooglePlusCode("G7QR+83X")).toBe(true);
    expect(isGooglePlusCode("7JWVG7QR+83")).toBe(true);
    expect(isGooglePlusCode("Plot 42")).toBe(false);
    expect(
      stripPlusCodesFromText(
        "G7QR+83X, Shakarpur, New Delhi, Delhi 110092, India",
      ),
    ).toBe("Shakarpur, New Delhi, Delhi 110092, India");

    const extracted = extractIndianPlaceAddress({
      placeId: "place-xyz",
      formattedAddress:
        "G7QR+83X, WA 52, Main Market Road, Shakarpur, New Delhi, Delhi 110092, India",
      fallbackMainText: "G7QR+83X",
      addressComponents: [
        { longText: "G7QR+83X", types: ["plus_code"] },
        { longText: "Ground Floor", types: ["subpremise"] },
        { longText: "WA 52", types: ["premise"] },
        { longText: "Main Market Road", types: ["route"] },
        {
          longText: "Shakarpur",
          types: ["sublocality_level_1", "sublocality"],
        },
        { longText: "New Delhi", types: ["locality"] },
        { longText: "East Delhi", types: ["administrative_area_level_2"] },
        { longText: "Delhi", types: ["administrative_area_level_1"] },
        { longText: "110092", types: ["postal_code"] },
      ],
    });
    expect(extracted.addressLine1).toBe(
      "Ground Floor, WA 52, Main Market Road",
    );
    expect(extracted.addressLine1).not.toContain("G7QR+83X");
    expect(extracted.addressLine2).toBe("Shakarpur");
    expect(extracted.city).toBe("New Delhi");
    expect(extracted.gstStateCode).toBe("07");
    expect(extracted.pincode).toBe("110092");
    expect(extracted.formattedAddress).not.toContain("G7QR+83X");

    process.env.GOOGLE_MAPS_SERVER_API_KEY = "AIza-test-places-details";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            suggestions: [
              {
                placePrediction: {
                  placeId: "p-1",
                  text: { text: "G7QR+83X, Nariman Point, Mumbai 400021" },
                  structuredFormat: {
                    mainText: { text: "G7QR+83X, Maker Chambers" },
                    secondaryText: { text: "Nariman Point, Mumbai" },
                  },
                },
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "p-1",
            formattedAddress:
              "G7QR+83X, Maker Chambers, Nariman Point, Mumbai, Maharashtra 400021",
            location: { latitude: 18.925573, longitude: 72.824222 },
            addressComponents: [
              { longText: "G7QR+83X", types: ["plus_code"] },
              { longText: "Maker Chambers", types: ["premise"] },
              { longText: "Nariman Point", types: ["sublocality_level_1"] },
              { longText: "Mumbai", types: ["locality"] },
              {
                longText: "Maharashtra",
                types: ["administrative_area_level_1"],
              },
              { longText: "400021", types: ["postal_code"] },
            ],
          }),
          { status: 200 },
        ),
      );

    const autoRes = await autocompleteIndianAddress("Maker Chambers", "tok-1", {
      stateCode: "27",
      pincode: "400021",
    });
    expect(autoRes.suggestions[0]?.mainText).toBe("Maker Chambers");
    expect(autoRes.suggestions[0]?.description).not.toContain("G7QR+83X");
    const autoBody = JSON.parse(
      String(fetchSpy.mock.calls[0]?.[1]?.body ?? "{}"),
    ) as { locationBias?: { circle?: { center?: unknown } } };
    expect(autoBody.locationBias?.circle?.center).toBeDefined();

    const detailsRes = await resolveIndianPlaceDetails("p-1", "tok-1");
    expect(detailsRes.place?.addressLine1).toBe("Maker Chambers");
    expect(detailsRes.place?.addressLine2).toBe("Nariman Point");
    expect(detailsRes.place?.gstStateCode).toBe("27");
    const detailHeaders = fetchSpy.mock.calls[1]?.[1]?.headers as Record<
      string,
      string
    >;
    expect(detailHeaders["X-Goog-FieldMask"]).toBe(
      "id,formattedAddress,addressComponents,location",
    );

    const gstinAddr = extractGstinAddressLines({
      address:
        "GROUND FLOOR, WA 52, MAIN MARKET, SHAKARPUR, East Delhi, Delhi, 110092",
      city: "East Delhi",
      stateName: "Delhi",
      pincode: "110092",
    });
    expect(gstinAddr.addressLine1).toBe("GROUND FLOOR, WA 52, MAIN MARKET");
    expect(gstinAddr.addressLine2).toBe("SHAKARPUR");
    expect(gstinAddr.city).toBe("East Delhi");
    expect(gstinAddr.pincode).toBe("110092");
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
