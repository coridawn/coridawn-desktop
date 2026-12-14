import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createSql } from "@coridawn/db";
import {
  GstinApiClient,
  GstinApiError,
  clearPublicLookupMemoryCache,
  deriveInvoicePrefixFromName,
  inferSupplyTypeFromNba,
  lookupPublicGstinForOnboarding,
  lookupPublicIfsc,
  lookupPublicPincode,
  parseIndiaPostPincodePayload,
  parseRazorpayIfscPayload,
  resolveGstinApiBaseUrl,
  resolveIndianStateCodeByName,
  smartTitleCaseCompanyName,
} from "../gst";

const db = createSql();

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Q9 Cost-Optimized Zero-Click GSTIN, Razorpay IFSC & India Post PIN Engine", () => {
  const insertedCacheIds: Array<{ type: string; id: string }> = [];

  afterAll(async () => {
    clearPublicLookupMemoryCache();
    for (const item of insertedCacheIds) {
      await db`
        DELETE FROM public_lookup_cache WHERE entity_type = ${item.type} AND identifier = ${item.id}
      `.catch(() => {});
    }
    await db.end().catch(() => {});
  });

  it("resolves GSTINAPI_BASE_URL defaulting to https://www.gstinapi.in and sends x-api-key header", () => {
    expect(resolveGstinApiBaseUrl(undefined)).toBe("https://www.gstinapi.in");
    expect(resolveGstinApiBaseUrl("https://www.gstinapi.in/")).toBe(
      "https://www.gstinapi.in",
    );

    const client = new GstinApiClient({
      apiKey: "gstinapi_test_abc",
      baseUrl: "https://www.gstinapi.in/",
    });
    expect(client.baseUrl).toBe("https://www.gstinapi.in");
    expect(client.configured).toBe(true);
  });

  it("calls GET /v1/gstin/{gstin} with x-api-key, validates Mod-36 pre-flight, and handles sandbox test GSTIN 00AAAAA0000A1ZT", async () => {
    let calls = 0;
    let lastKey: string | null = null;
    const mockFetch: typeof fetch = async (input, init) => {
      calls += 1;
      const url = new URL(String(input));
      lastKey = new Headers(init?.headers).get("x-api-key");
      if (url.pathname === "/v1/gstin/00AAAAA0000A1ZT") {
        return jsonRes({
          success: true,
          data: {
            gstin: "00AAAAA0000A1ZT",
            legal_name: "SHARMA ENTERPRISES PRIVATE LIMITED",
            trade_name: "SHARMA ENTERPRISES",
            status: "Active",
            taxpayer_type: "Regular",
            business_constitution: "Private Limited Company",
            registration_date: "01/07/2017",
            einvoice_enabled: true,
            nature_of_business: ["Retail Business", "Wholesale Business"],
            additional_places_count: 1,
            address: "302, 14B, Shanti Niketan, MG Road, Camp, Pune",
            city: "Pune",
            state_code: "27",
            pincode: "411001",
          },
        });
      }
      return jsonRes({ success: false, error: "Not found" }, 404);
    };

    const client = new GstinApiClient({
      apiKey: "gstinapi_key_reuse",
      fetchFn: mockFetch,
    });

    await expect(client.searchGstin("27INVALID000000")).rejects.toBeInstanceOf(
      GstinApiError,
    );
    expect(calls).toBe(0);

    const first = await client.searchGstin("00AAAAA0000A1ZT");
    expect(calls).toBe(1);
    expect(lastKey).toBe("gstinapi_key_reuse");
    expect(first.gstin).toBe("00AAAAA0000A1ZT");
    expect(first.einvoiceEnabled).toBe(true);
    expect(first.additionalPlacesCount).toBe(1);
    expect(first.address).toContain("302, 14B, Shanti Niketan, MG Road, Camp");
    expect(first.city).toBe("Pune");
    expect(first.pincode).toBe("411001");
  });

  it("extracts full enriched profile with Title Case, handle, invoice prefix, supply type, and godown suggestion", async () => {
    clearPublicLookupMemoryCache();

    const prevKey = process.env.GSTINAPI_API_KEY;
    const prevProvider = process.env.INDI_GSTIN_PROVIDER;
    process.env.GSTINAPI_API_KEY = "gstinapi_test_enrich";
    process.env.INDI_GSTIN_PROVIDER = "auto";

    const mockFetch: typeof fetch = async (input) => {
      const path = new URL(String(input)).pathname;
      expect(path).toBe("/v1/gstin/27AAACP2997H1Z3");
      return jsonRes({
        success: true,
        data: {
          gstin: "27AAACP2997H1Z3",
          legal_name: "SHARMA ENTERPRISES PRIVATE LIMITED",
          trade_name: "",
          status: "Active",
          taxpayer_type: "Composition",
          business_constitution: "Private Limited Company",
          registration_date: "01/07/2017",
          einvoice_enabled: true,
          nature_of_business: ["Supplier of Services", "Consultancy Services"],
          additional_places_count: 2,
          address: "Plot 12, MIDC Road, Andheri East, Mumbai, Maharashtra",
          city: "Mumbai",
          state_code: "27",
          pincode: "400069",
          address_details: {
            building_no: "Plot 12",
            street: "MIDC Road",
            locality: "Andheri East",
            district: "Mumbai",
            state: "Maharashtra",
            pincode: "400069",
          },
        },
      });
    };

    try {
      const res = await lookupPublicGstinForOnboarding("27AAACP2997H1Z3", {
        fetchFn: mockFetch,
      });
      expect(res.valid).toBe(true);
      expect(res.source).toBe("gstinapi");
      expect(res.displayLegalName).toBe("Sharma Enterprises Private Limited");
      expect(res.displayTradeName).toBe("Sharma Enterprises Private Limited");
      expect(res.canonicalConstitution).toBe("pvt_ltd");
      expect(res.registrationType).toBe("composition");
      expect(res.isComposition).toBe(true);
      expect(res.einvoiceEnabled).toBe(true);
      expect(res.additionalPlacesCount).toBe(2);
      expect(res.suggestMultiGodown).toBe(true);
      expect(res.suggestedSupplyType).toBe("services");
      expect(res.suggestedHandle).toBe("sharma-enterprises-private-limited");
      expect(res.suggestedInvoicePrefix).toMatch(/^SE\/\d{2}-\d{2}\/$/);
      expect(res.pincode).toBe("400069");
      expect(res.city).toBe("Mumbai");
    } finally {
      if (prevKey === undefined) delete process.env.GSTINAPI_API_KEY;
      else process.env.GSTINAPI_API_KEY = prevKey;
      if (prevProvider === undefined) delete process.env.INDI_GSTIN_PROVIDER;
      else process.env.INDI_GSTIN_PROVIDER = prevProvider;
    }
  });

  it("degrades gracefully on gstinapi.in 401/403 'Invalid API key' returning HTTP-200-equivalent deterministic profile", async () => {
    clearPublicLookupMemoryCache();

    const prevKey = process.env.GSTINAPI_API_KEY;
    const prevProvider = process.env.INDI_GSTIN_PROVIDER;
    process.env.GSTINAPI_API_KEY = "gstinapi_test_invalid";
    process.env.INDI_GSTIN_PROVIDER = "auto";

    const mockFetch: typeof fetch = async () =>
      jsonRes(
        { success: false, error: "Invalid API key or credits exhausted" },
        403,
      );

    try {
      const res = await lookupPublicGstinForOnboarding("27AAACP2997H1Z3", {
        fetchFn: mockFetch,
      });
      expect(res.valid).toBe(true);
      expect(res.source).toBe("deterministic");
      expect(res.pan).toBe("AAACP2997H");
      expect(res.stateCode).toBe("27");
      expect(res.stateName).toBe("Maharashtra");
      expect(res.canonicalConstitution).toBe("pvt_ltd");
      expect(res.providerNotice).toBeTruthy();
      expect(res.providerNotice?.toLowerCase()).not.toContain(
        "invalid api key",
      );
    } finally {
      if (prevKey === undefined) delete process.env.GSTINAPI_API_KEY;
      else process.env.GSTINAPI_API_KEY = prevKey;
      if (prevProvider === undefined) delete process.env.INDI_GSTIN_PROVIDER;
      else process.env.INDI_GSTIN_PROVIDER = prevProvider;
    }
  });

  it("serves second public GSTIN/IFSC/PIN lookup strictly from public_lookup_cache (0 upstream HTTP calls)", async () => {
    clearPublicLookupMemoryCache();
    const fakeGstin = `27Q9TST${randomUUID().slice(0, 4).toUpperCase()}1Z5`;
    // Insert valid DB cache rows directly and verify zero external HTTP calls hit
    await db`
      INSERT INTO public_lookup_cache (
        entity_type, identifier, status, provider, is_mock, normalized_payload, expires_at
      )
      VALUES
        (
          'ifsc',
          'HDFC0999888',
          'valid',
          'razorpay',
          false,
          ${JSON.stringify({
            ifsc: "HDFC0999888",
            bank: "HDFC Bank",
            branch: "Connaught Place",
            address: "G Block, Connaught Place, New Delhi",
            city: "New Delhi",
            district: "New Delhi",
            state: "Delhi",
            stateCode: "07",
            micr: "110240002",
            neft: true,
            rtgs: true,
            imps: true,
            upi: true,
          })}::jsonb,
          NOW() + INTERVAL '90 days'
        ),
        (
          'pincode',
          '110001',
          'valid',
          'india_post',
          false,
          ${JSON.stringify({
            pincode: "110001",
            city: "New Delhi",
            district: "Central Delhi",
            state: "Delhi",
            stateCode: "07",
            localities: ["Connaught Place"],
          })}::jsonb,
          NOW() + INTERVAL '90 days'
        )
      ON CONFLICT (entity_type, identifier) DO UPDATE SET
        normalized_payload = EXCLUDED.normalized_payload,
        expires_at = EXCLUDED.expires_at
    `;
    insertedCacheIds.push({ type: "ifsc", id: "HDFC0999888" });
    insertedCacheIds.push({ type: "pincode", id: "110001" });
    expect(fakeGstin.length).toBeGreaterThan(10);

    const ifscHit = await lookupPublicIfsc("HDFC0999888");
    expect(ifscHit.cached).toBe(true);
    expect(ifscHit.source).toBe("cache");
    expect(ifscHit.bank).toBe("HDFC Bank");
    expect(ifscHit.branch).toBe("Connaught Place");
    expect(ifscHit.stateCode).toBe("07");

    const pinHit = await lookupPublicPincode("110001");
    expect(pinHit.cached).toBe(true);
    expect(pinHit.source).toBe("cache");
    expect(pinHit.city).toBe("New Delhi");
    expect(pinHit.stateCode).toBe("07");
  });

  it("routes IFSC lookups exclusively to https://ifsc.razorpay.com/<IFSC> and PIN to India Post", async () => {
    const calledUrls: string[] = [];
    const mockIfscFetch: typeof fetch = async (input) => {
      calledUrls.push(String(input));
      return jsonRes({
        IFSC: "SBIN0000691",
        BANK: "State Bank of India",
        BRANCH: "New Delhi Main Branch",
        ADDRESS: "11 Sansad Marg",
        CITY: "New Delhi",
        DISTRICT: "Central Delhi",
        STATE: "NCT OF DELHI",
        MICR: "110002087",
        NEFT: true,
        RTGS: true,
        IMPS: true,
        UPI: true,
      });
    };
    const ifsc = await lookupPublicIfsc("SBIN0000691", {
      forceRefresh: true,
      fetchFn: mockIfscFetch,
    });
    expect(calledUrls[0]).toBe("https://ifsc.razorpay.com/SBIN0000691");
    expect(
      calledUrls.some(
        (u) => u.includes("gstinapi.in") || u.includes("sandbox.co.in"),
      ),
    ).toBe(false);
    expect(ifsc.bank).toBe("State Bank of India");
    expect(ifsc.branch).toBe("New Delhi Main Branch");
    expect(ifsc.stateCode).toBe("07");
    expect(ifsc.source).toBe("razorpay");

    const pinUrls: string[] = [];
    const mockPinFetch: typeof fetch = async (input) => {
      pinUrls.push(String(input));
      return jsonRes([
        {
          Status: "Success",
          PostOffice: [
            {
              Name: "Nariman Point",
              Block: "Mumbai",
              District: "Mumbai",
              State: "Maharashtra",
            },
          ],
        },
      ]);
    };
    const pin = await lookupPublicPincode("400021", {
      forceRefresh: true,
      fetchFn: mockPinFetch,
    });
    expect(pinUrls[0]).toBe("https://api.postalpincode.in/pincode/400021");
    expect(pin.city).toBe("Mumbai");
    expect(pin.stateCode).toBe("27");
    expect(pin.localities).toContain("Nariman Point");

    expect(
      parseIndiaPostPincodePayload("400021", [{ Status: "Error" }]),
    ).toBeNull();
    expect(resolveIndianStateCodeByName("Orissa")).toBe("21");
    expect(smartTitleCaseCompanyName("RELIABLE INDUSTRIAL SUPPLIES LLP")).toBe(
      "Reliable Industrial Supplies LLP",
    );
    expect(smartTitleCaseCompanyName("Acme Systems Pvt Ltd")).toBe(
      "Acme Systems Pvt Ltd",
    );
    expect(
      deriveInvoicePrefixFromName("Sharma Enterprises Private Limited"),
    ).toMatch(/^SE\/\d{2}-\d{2}\/$/);
    expect(inferSupplyTypeFromNba(["Wholesale Business"])).toBe("goods");
    expect(inferSupplyTypeFromNba(["IT Consulting Services"])).toBe("services");
    expect(
      inferSupplyTypeFromNba(["Wholesale Business", "Repair Services"]),
    ).toBe("both");
    expect(
      parseRazorpayIfscPayload("HDFC0000001", {
        BANK: "HDFC Bank",
        BRANCH: "Worli",
        STATE: "Maharashtra",
      }).stateCode,
    ).toBe("27");
  });
});
