import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseValidCoordinates } from "@/components/integrations/real-vector-map";
import { IndianAddressAutocomplete } from "@/components/integrations/indian-address-autocomplete";
import { LocationCornerMap } from "@/components/integrations/location-mini-map-card";

const readGateMock = vi.fn();
const checkAndConsumeMapsBudgetMock = vi.fn();
const getEntityGeocodeTargetMock = vi.fn();
const getGoogleMapsServerKeyMock = vi.fn();
const isMapsKillSwitchedMock = vi.fn();

vi.mock("@/lib/tenant-gate", () => ({
  readGate: (...args: unknown[]) => readGateMock(...args),
}));

vi.mock("@coridawn/services/integrations", () => ({
  STATIC_MAP_DEFAULT_WIDTH: 360,
  STATIC_MAP_DEFAULT_HEIGHT: 200,
  STATIC_MAP_MAX_WIDTH: 480,
  STATIC_MAP_MAX_HEIGHT: 270,
  buildStaticMapServerUrl: ({
    latitude,
    longitude,
    apiKey,
  }: {
    latitude: string;
    longitude: string;
    apiKey: string;
  }) =>
    `https://maps.googleapis.com/maps/api/staticmap?center=${latitude},${longitude}&zoom=14&size=360x200&scale=1&key=${apiKey}`,
  checkAndConsumeMapsBudget: (...args: unknown[]) =>
    checkAndConsumeMapsBudgetMock(...args),
  getEntityGeocodeTarget: (...args: unknown[]) =>
    getEntityGeocodeTargetMock(...args),
  getGoogleMapsServerKey: () => getGoogleMapsServerKeyMock(),
  isMapsKillSwitched: () => isMapsKillSwitchedMock(),
  isGeoCoordinateExpired: (ts: string | null | undefined) => !ts,
}));

describe("Corner Map vector determinism & /api/integrations/maps/static proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readGateMock.mockResolvedValue({
      ok: true,
      tenant: {
        companyId: "11111111-1111-4111-8111-111111111111",
        userId: "u-1",
      },
      scope: {
        companyId: "11111111-1111-4111-8111-111111111111",
        userId: "u-1",
      },
    });
    isMapsKillSwitchedMock.mockReturnValue(false);
    getGoogleMapsServerKeyMock.mockReturnValue("AIza-server-key");
    getEntityGeocodeTargetMock.mockResolvedValue({
      id: "22222222-2222-4222-8222-222222222222",
      addressText: "Nariman Point, Mumbai, 400021",
      placeId: "place-1",
      latitude: "18.925573",
      longitude: "72.824222",
      geoRefreshedAt: "2026-12-09T00:00:00.000Z",
    });
    checkAndConsumeMapsBudgetMock.mockResolvedValue({
      allowed: true,
      used: 1,
      limit: 200,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("validates real coordinates strictly and never uses fake SVG street rendering", () => {
    expect(parseValidCoordinates("18.925573", "72.824222")).toEqual({
      lat: 18.925573,
      lng: 72.824222,
    });
    expect(parseValidCoordinates(null, "72.824222")).toBeNull();
    expect(parseValidCoordinates("0", "0")).toBeNull();
    expect(parseValidCoordinates("999", "72.8")).toBeNull();

    const cornerMapSrc = readFileSync(
      resolve(
        __dirname,
        "../../../../apps/app/src/components/integrations/location-mini-map-card.tsx",
      ),
      "utf8",
    );
    expect(cornerMapSrc).not.toContain("DeterministicVectorMap");
    expect(cornerMapSrc).toContain("RealVectorCornerMap");
  });

  it("hides corner map artwork on missing/coarse precision and renders vector map on ROOFTOP/PLACE_ID", () => {
    const freshDate = new Date().toISOString();

    const coarseHtml = renderToStaticMarkup(
      React.createElement(
        LocationCornerMap,
        {
          title: "Coarse Vendor",
          address: "Main Market, Shakarpur",
          city: "Delhi",
          pincode: "110092",
          latitude: "28.6279",
          longitude: "77.2786",
          geoRefreshedAt: freshDate,
          geocodePrecision: "APPROXIMATE",
        },
        React.createElement("div", null, "Coarse Vendor"),
      ),
    );
    expect(coarseHtml).toContain('data-map-mode="hidden"');
    expect(coarseHtml).not.toContain("map-corner-layer");
    expect(coarseHtml).not.toContain("map-corner-dot");
    expect(coarseHtml).toContain("Open in Google Maps");

    const rooftopHtml = renderToStaticMarkup(
      React.createElement(
        LocationCornerMap,
        {
          title: "Exact Vendor",
          address: "42 Nariman Point",
          city: "Mumbai",
          pincode: "400021",
          latitude: "18.925573",
          longitude: "72.824222",
          geoRefreshedAt: freshDate,
          geocodePrecision: "ROOFTOP",
        },
        React.createElement("div", null, "Exact Vendor"),
      ),
    );
    expect(rooftopHtml).toContain('data-map-mode="vector"');
    expect(rooftopHtml).toContain("map-corner-layer");
    expect(rooftopHtml).toContain("map-corner-dot");
    expect(rooftopHtml).toContain("map-corner-ring-outer");
    expect(rooftopHtml).toContain('data-testid="real-vector-map"');
  });

  it("rejects unauthenticated requests to GET /api/integrations/maps/static with 401", async () => {
    readGateMock.mockResolvedValueOnce({
      ok: false,
      error: "You are signed out.",
    });
    const { GET } = await import("@/app/api/integrations/maps/static/route");
    const res = await GET(
      new Request(
        "https://app.coridawn.com/api/integrations/maps/static?entityType=party&entityId=22222222-2222-4222-8222-222222222222",
      ),
    );
    expect(res.status).toBe(401);
  });

  it("degrades cleanly to 204 when kill-switched or daily budget exhausted", async () => {
    const { GET } = await import("@/app/api/integrations/maps/static/route");
    const url =
      "https://app.coridawn.com/api/integrations/maps/static?entityType=party&entityId=22222222-2222-4222-8222-222222222222";

    isMapsKillSwitchedMock.mockReturnValueOnce(true);
    const killRes = await GET(new Request(url));
    expect(killRes.status).toBe(204);

    checkAndConsumeMapsBudgetMock.mockResolvedValueOnce({
      allowed: false,
      reason: "budget_exceeded",
      used: 200,
      limit: 200,
    });
    const budgetRes = await GET(new Request(url));
    expect(budgetRes.status).toBe(204);
    expect(checkAndConsumeMapsBudgetMock).toHaveBeenCalledTimes(1);
  });

  it("streams PNG bytes with Cache-Control: private, max-age=86400 when fresh & permitted", async () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(pngBytes, {
        status: 200,
        headers: { "Content-Type": "image/png" },
      }),
    );

    const { GET } = await import("@/app/api/integrations/maps/static/route");
    const res = await GET(
      new Request(
        "https://app.coridawn.com/api/integrations/maps/static?entityType=godown&entityId=22222222-2222-4222-8222-222222222222",
      ),
    );

    expect(getEntityGeocodeTargetMock).toHaveBeenCalledTimes(1);
    expect(checkAndConsumeMapsBudgetMock).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=86400");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("renders ephemeral IndianAddressAutocomplete without state-code footer, resets session tokens, and isolates Address search in EditPartyDialog", () => {
    const html = renderToStaticMarkup(
      React.createElement(IndianAddressAutocomplete, {
        value: "",
        onChange: () => {},
      }),
    );
    expect(html).toContain(
      "Search building, street, or business on Google Maps...",
    );
    expect(html).not.toContain("Auto-fills Indian GST State Code");

    const autocompleteSrc = readFileSync(
      resolve(
        __dirname,
        "../../../../apps/app/src/components/integrations/indian-address-autocomplete.tsx",
      ),
      "utf8",
    );
    expect(autocompleteSrc).toContain(
      'fields: ["addressComponents", "formattedAddress", "location"]',
    );
    expect(autocompleteSrc).toContain("resetSessionTokens()");
    expect(autocompleteSrc).not.toContain("Auto-fills Indian GST State Code");

    const partiesSrc = readFileSync(
      resolve(
        __dirname,
        "../../../../apps/app/src/modules/parties/parties-screen.tsx",
      ),
      "utf8",
    );
    expect(partiesSrc).toContain('title="Identity & tax"');
    expect(partiesSrc).toContain('title="Billing address"');
    expect(partiesSrc).toContain('title="Commercial terms"');
    expect(partiesSrc).toContain("extractGstinAddressLines");
    expect(partiesSrc).toContain('fetch("/api/integrations/maps/geocode"');
    expect(partiesSrc).toContain("Location pinned");
    expect(partiesSrc).toContain("Filled from Google Maps");
    expect(partiesSrc).not.toContain(
      'aiSuggested={aiAutofill.isAiField("stateCode")}',
    );
  });
});
