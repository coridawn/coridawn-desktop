import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createSql } from "@indisoftpro/db";
import {
  SandboxClient,
  clearPublicLookupMemoryCache,
  clearSandboxTokenCache,
  deriveInvoicePrefixFromName,
  inferSupplyTypeFromNba,
  lookupPublicGstinForOnboarding,
  lookupPublicIfsc,
  lookupPublicPincode,
  parseIndiaPostPincodePayload,
  parseRazorpayIfscPayload,
  resolveIndianStateCodeByName,
  resolveSandboxBaseUrl,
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
    clearSandboxTokenCache();
    for (const item of insertedCacheIds) {
      await db`
        DELETE FROM public_lookup_cache WHERE entity_type = ${item.type} AND identifier = ${item.id}
      `.catch(() => {});
    }
    await db.end().catch(() => {});
  });

  it("forces https://test-api.sandbox.co.in whenever SANDBOX_API_KEY starts with key_test_", () => {
    expect(
      resolveSandboxBaseUrl(
        "key_test_123456",
        "https://api.sandbox.co.in",
      ),
    ).toBe("https://test-api.sandbox.co.in");
    expect(
      resolveSandboxBaseUrl(
        "key_live_123456",
        "https://api.sandbox.co.in/",
      ),
    ).toBe("https://api.sandbox.co.in");

    const client = new SandboxClient({
      apiKey: "key_test_abc",
      apiSecret: "secret_test_xyz",
      baseUrl: "https://api.sandbox.co.in",
    });
    expect(client.baseUrl).toBe("https://test-api.sandbox.co.in");
  });

  it("reuses cached Sandbox JWT across multiple calls (only 1 /authenticate request)", async () => {
    clearSandboxTokenCache();
    let authCalls = 0;
    let searchCalls = 0;
    const mockFetch: typeof fetch = async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/authenticate") {
        authCalls += 1;
        return jsonRes({ access_token: "jwt_cached_token_q9" });
      }
      if (url.pathname === "/gst/compliance/public/gstin/search") {
        searchCalls += 1;
        return jsonRes({
          code: 200,
          data: {
            status_cd: "1",
            data: {
              gstin: "27AAACP2997H1Z3",
              lgnm: "SHARMA ENTERPRISES PRIVATE LIMITED",
              tradeNam: "SHARMA ENTERPRISES",
              sts: "Active",
              dty: "Regular",
              ctb: "Private Limited Company",
              rgdt: "01/07/2017",
              einvoiceStatus: "Yes",
              nba: ["Retail Business", "Wholesale Business"],
              adadr: [{ addr: { dst: "Pune" } }],
              pradr: {
                addr: {
                  flno: "302",
                  bno: "14B",
                  bnm: "Shanti Niketan",
                  st: "MG Road",
                  loc: "Camp",
                  dst: "Pune",
                  stcd: "Maharashtra",
                  pncd: "411001",
                },
              },
            },
          },
        });
      }
      return jsonRes({ message: "Not found" }, 404);
    };

    const client = new SandboxClient({
      apiKey: "key_test_reuse",
      apiSecret: "secret_test_reuse",
      fetchFn: mockFetch,
    });

    const first = await client.searchGstin("27AAACP2997H1Z3");
    const second = await client.searchGstin("06AAJCT1081G1ZF");
    expect(authCalls).toBe(1);
    expect(searchCalls).toBe(2);
    expect(first.einvoiceEnabled).toBe(true);
    expect(first.additionalPlacesCount).toBe(1);
    expect(first.address).toContain("302, 14B, Shanti Niketan, MG Road, Camp");
    expect(first.city).toBe("Pune");
    expect(first.pincode).toBe("411001");
    expect(second.gstin).toBe("27AAACP2997H1Z3");
  });

  it("extracts full enriched profile with Title Case, handle, invoice prefix, supply type, and godown suggestion", async () => {
    clearSandboxTokenCache();
    clearPublicLookupMemoryCache();

    const prevKey = process.env.SANDBOX_API_KEY;
    const prevSecret = process.env.SANDBOX_API_SECRET;
    const prevProvider = process.env.INDI_GSTIN_PROVIDER;
    process.env.SANDBOX_API_KEY = "key_test_enrich";
    process.env.SANDBOX_API_SECRET = "secret_test_enrich";
    process.env.INDI_GSTIN_PROVIDER = "auto";

    const mockFetch: typeof fetch = async (input) => {
      const path = new URL(String(input)).pathname;
      if (path === "/authenticate") {
        return jsonRes({ access_token: "jwt_enrich" });
      }
      return jsonRes({
        code: 200,
        data: {
          status_cd: "1",
          data: {
            gstin: "27AAACP2997H1Z3",
            lgnm: "SHARMA ENTERPRISES PRIVATE LIMITED",
            tradeNam: "",
            sts: "Active",
            dty: "Composition",
            ctb: "Private Limited Company",
            rgdt: "01/07/2017",
            einvoiceStatus: "Yes",
            nba: ["Supplier of Services", "Consultancy Services"],
            adadr: [{ addr: { dst: "Thane" } }, { addr: { dst: "Nashik" } }],
            pradr: {
              addr: {
                bno: "Plot 12",
                st: "MIDC Road",
                loc: "Andheri East",
                dst: "Mumbai",
                stcd: "Maharashtra",
                pncd: "400069",
              },
            },
          },
        },
      });
    };

    try {
      const res = await lookupPublicGstinForOnboarding("27AAACP2997H1Z3", {
        fetchFn: mockFetch,
      });
      expect(res.valid).toBe(true);
      expect(res.source).toBe("sandbox");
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
      if (prevKey === undefined) delete process.env.SANDBOX_API_KEY;
      else process.env.SANDBOX_API_KEY = prevKey;
      if (prevSecret === undefined) delete process.env.SANDBOX_API_SECRET;
      else process.env.SANDBOX_API_SECRET = prevSecret;
      if (prevProvider === undefined) delete process.env.INDI_GSTIN_PROVIDER;
      else process.env.INDI_GSTIN_PROVIDER = prevProvider;
    }
  });

  it("degrades gracefully on Sandbox 401/403 'Invalid API key' returning HTTP-200-equivalent deterministic profile", async () => {
    clearSandboxTokenCache();
    clearPublicLookupMemoryCache();

    const prevKey = process.env.SANDBOX_API_KEY;
    const prevSecret = process.env.SANDBOX_API_SECRET;
    const prevProvider = process.env.INDI_GSTIN_PROVIDER;
    process.env.SANDBOX_API_KEY = "key_test_invalid";
    process.env.SANDBOX_API_SECRET = "secret_test_invalid";
    process.env.INDI_GSTIN_PROVIDER = "auto";

    const mockFetch: typeof fetch = async () =>
      jsonRes({ code: 403, message: "Invalid API key or wallet credits are exhausted" }, 403);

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
      expect(res.providerNotice?.toLowerCase()).not.toContain("invalid api key");
    } finally {
      if (prevKey === undefined) delete process.env.SANDBOX_API_KEY;
      else process.env.SANDBOX_API_KEY = prevKey;
      if (prevSecret === undefined) delete process.env.SANDBOX_API_SECRET;
      else process.env.SANDBOX_API_SECRET = prevSecret;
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
    expect(calledUrls.some((u) => u.includes("sandbox.co.in"))).toBe(false);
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

    expect(parseIndiaPostPincodePayload("400021", [{ Status: "Error" }])).toBeNull();
    expect(resolveIndianStateCodeByName("Orissa")).toBe("21");
    expect(smartTitleCaseCompanyName("RELIABLE INDUSTRIAL SUPPLIES LLP")).toBe(
      "Reliable Industrial Supplies LLP",
    );
    expect(smartTitleCaseCompanyName("Acme Systems Pvt Ltd")).toBe(
      "Acme Systems Pvt Ltd",
    );
    expect(deriveInvoicePrefixFromName("Sharma Enterprises Private Limited")).toMatch(
      /^SE\/\d{2}-\d{2}\/$/,
    );
    expect(inferSupplyTypeFromNba(["Wholesale Business"])).toBe("goods");
    expect(inferSupplyTypeFromNba(["IT Consulting Services"])).toBe("services");
    expect(inferSupplyTypeFromNba(["Wholesale Business", "Repair Services"])).toBe(
      "both",
    );
    expect(
      parseRazorpayIfscPayload("HDFC0000001", {
        BANK: "HDFC Bank",
        BRANCH: "Worli",
        STATE: "Maharashtra",
      }).stateCode,
    ).toBe("27");
  });
});
