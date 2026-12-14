import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createSql,
  ensureCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@coridawn/db";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import { validateVoucherCandidate } from "@coridawn/validation";
import {
  GstinApiClient,
  GstinApiError,
  gstinApiEInvoiceProvider,
  gstinApiEwayProvider,
  lookupBankIfsc,
  lookupGstin,
  trackVendorGstrCompliance,
  verifyBeneficiaryBankAccount,
  verifyPartyPan,
  verifyPartyUdyam,
} from "../gst";

const sql = createSql();
function appRoleUrl(): string {
  const url = process.env.DATABASE_URL;
  validateDbTarget(url);
  const { hostname, port, pathname } = new URL(url!);
  return `postgres://app:app@${hostname}:${port}${pathname}`;
}
const appRole = createSql(appRoleUrl());

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("gstinapi.in Statutory Verification, Caching, RLS & Guardrails", () => {
  let companyA: string;
  let companyB: string;
  const userA = `user_sb_a_${randomUUID().slice(0, 8)}`;
  const userB = `user_sb_b_${randomUUID().slice(0, 8)}`;

  const scopeA = (): ReportScope => ({
    companyId: companyA,
    userId: userA,
    period: {
      key: "fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [coA] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, address, city, pincode, gstin)
      VALUES ('Apex Precision Engineering Pvt Ltd', ${userA}, '27', '2026-04-01', 'Plot 12 MIDC Pune', 'Pune', '411019', '27AAPFU0939F1ZV')
      RETURNING id
    `;
    companyA = coA!.id;
    await sql`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES (${companyA}, ${userA}, 'owner', true)
    `;

    const [coB] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES ('Beta Traders LLP', ${userB}, '29', '2026-04-01')
      RETURNING id
    `;
    companyB = coB!.id;
    await sql`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES (${companyB}, ${userB}, 'owner', true)
    `;

    await withTenantTx(sql, companyA, userA, async (tx) => {
      await ensureCompanyMasters({ tx, companyId: companyA, userId: userA });
    });
  });

  afterAll(async () => {
    for (const id of [companyA, companyB]) {
      if (id) {
        await sql`DELETE FROM company WHERE id = ${id}::uuid`.catch(() => {});
      }
    }
    await appRole.end().catch(() => {});
    await sql.end();
  });

  it("authenticates with x-api-key header, validates Mod-36/PAN pre-flight, and maps v1 REST endpoints", async () => {
    const calls: Array<{
      url: string;
      method: string;
      key: string | null;
    }> = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      calls.push({
        url,
        method: init?.method ?? "GET",
        key: headers.get("x-api-key"),
      });

      if (url.endsWith("/v1/gstin/00AAAAA0000A1ZT")) {
        return jsonResponse({
          success: true,
          data: {
            gstin: "00AAAAA0000A1ZT",
            legal_name: "NARMADA PRECISION WORKS",
            trade_name: "Narmada Works",
            status: "Active",
            taxpayer_type: "Composition",
            business_constitution: "Proprietorship",
            registration_date: "01/07/2017",
            address: "MIDC Ambad, Nashik, Maharashtra, 422010",
            city: "Nashik",
            pincode: "422010",
            state_code: "27",
          },
        });
      }
      if (url.endsWith("/v1/pan/AAAAA0000A/gstins")) {
        return jsonResponse({
          success: true,
          data: {
            pan: "AAAAA0000A",
            gstins: [
              { gstin: "00AAAAA0000A1ZT", state_code: "27", status: "Active" },
            ],
          },
        });
      }
      if (url.endsWith("/v1/hsn/7318")) {
        return jsonResponse({
          success: true,
          data: {
            code: "7318",
            description: "Screws, bolts, nuts, coach-screws, rivets",
            gst_rate: 18,
            type: "HSN",
          },
        });
      }
      if (url.endsWith("/v1/watchlists")) {
        return jsonResponse({
          success: true,
          data: { watchlist_id: "wl_123", active: true },
        });
      }
      return jsonResponse({ success: false, error: "Not found" }, 404);
    };

    const client = new GstinApiClient({
      apiKey: "gstinapi_test_1234",
      baseUrl: "https://gstinapi.mock.local",
      fetchFn: mockFetch,
    });

    const result = await client.searchGstin("00AAAAA0000A1ZT");
    expect(result.legalName).toBe("NARMADA PRECISION WORKS");
    expect(result.taxpayerType).toBe("Composition");
    expect(result.status).toBe("Active");

    const panDiscovery = await client.discoverPanGstins("AAAAA0000A");
    expect(panDiscovery[0]?.gstin).toBe("00AAAAA0000A1ZT");

    const hsn = await client.lookupHsnSac("7318");
    expect(hsn.code).toBe("7318");
    expect(hsn.gstRate).toBe("18");

    const wl = await client.createVendorWatchlist({
      gstins: ["00AAAAA0000A1ZT"],
      name: "Top Vendors",
    });
    expect(wl.watchlistId).toBe("wl_123");

    expect(calls.every((c) => c.key === "gstinapi_test_1234")).toBe(true);
    await expect(client.searchGstin("INVALID")).rejects.toBeInstanceOf(
      GstinApiError,
    );
  });

  it("caches GSTIN lookups in statutory_verification_cache with 24h TTL and enforces tenant RLS", async () => {
    let remoteCalls = 0;
    const prevKey = process.env.GSTINAPI_API_KEY;
    process.env.GSTINAPI_API_KEY = "gstinapi_test_rls";

    const mockFetch: typeof fetch = async () => {
      remoteCalls += 1;
      return jsonResponse({
        success: true,
        data: {
          gstin: "27AAPFU0939F1ZV",
          legal_name: "RELIABLE INDUSTRIAL SUPPLIES LLP",
          trade_name: "Reliable Supplies",
          status: "Active",
          taxpayer_type: "Regular",
          business_constitution: "Limited Liability Partnership",
          city: "Pune",
          pincode: "411001",
          state_code: "27",
        },
      });
    };

    try {
      const first = await lookupGstin(scopeA(), "27AAPFU0939F1ZV", {
        forceRefresh: true,
        fetchFn: mockFetch,
      });
      expect(first.valid).toBe(true);
      expect(first.provider).toBe("gstinapi");
      expect(first.legalName).toBe("RELIABLE INDUSTRIAL SUPPLIES LLP");
      expect(first.constitution).toBe("Limited Liability Partnership");
      expect(first.cached).toBe(false);
      expect(remoteCalls).toBe(1);

      // Cached read in company A avoids remote fetch
      const cached = await lookupGstin(scopeA(), "27AAPFU0939F1ZV", {
        fetchFn: mockFetch,
      });
      expect(cached.cached).toBe(true);
      expect(remoteCalls).toBe(1);

      // Cross-tenant RLS check under non-BYPASSRLS `app` role: Company B cannot see Company A's statutory cache row
      const visibleToB = await withTenantTx(
        appRole,
        companyB,
        userB,
        async (tx) => {
          return tx.execute<{ id: string }>(
            `SELECT id FROM statutory_verification_cache WHERE entity_type = 'gstin' AND identifier = '27AAPFU0939F1ZV'`,
          );
        },
      );
      expect(visibleToB.length).toBe(0);

      // Same query under companyA via `appRole` DOES see the cached row
      const visibleToA = await withTenantTx(
        appRole,
        companyA,
        userA,
        async (tx) => {
          return tx.execute<{ id: string }>(
            `SELECT id FROM statutory_verification_cache WHERE entity_type = 'gstin' AND identifier = '27AAPFU0939F1ZV'`,
          );
        },
      );
      expect(visibleToA.length).toBe(1);
    } finally {
      if (prevKey === undefined) delete process.env.GSTINAPI_API_KEY;
      else process.env.GSTINAPI_API_KEY = prevKey;
    }
  });

  it("tracks GSTR-1/3B vendor filing compliance (Sec. 16(2)(aa)), PAN (Sec. 194C/206AA), Udyam 43B(h), IFSC & Bank Account", async () => {
    const prevKey = process.env.GSTINAPI_API_KEY;
    process.env.GSTINAPI_API_KEY = "gstinapi_test_ver";

    const mockFetch: typeof fetch = async (input) => {
      const path = new URL(String(input)).pathname;
      if (path === "/v1/gstin/27AABCA1234F1Z9/complete") {
        return jsonResponse({
          success: true,
          data: {
            gstin: "27AABCA1234F1Z9",
            profile: {
              filing_frequency: "Quarterly (QRMP)",
              gstr1_filed_till: "062026",
              gstr3b_filed_till: "062026",
              status: "Active",
            },
            returns: [
              {
                return_type: "GSTR1",
                financial_year: "FY 2026-27",
                tax_period: "062026",
                date_of_filing: "13/07/2026",
                status: "Filed",
              },
              {
                return_type: "GSTR1",
                financial_year: "FY 2026-27",
                tax_period: "092026",
                status: "Not Filed",
              },
            ],
          },
        });
      }
      if (
        path === "/v1/pan/ABCPZ1234N/gstins" ||
        path === "/v1/pan/ABCPZ1234N/gstin-list"
      ) {
        return jsonResponse({
          success: true,
          data: {
            pan: "ABCPZ1234N",
            gstins: [],
          },
        });
      }
      if (String(input).startsWith("https://ifsc.razorpay.com/HDFC0000001")) {
        return jsonResponse({
          IFSC: "HDFC0000001",
          BANK: "HDFC Bank",
          BRANCH: "Sandoz House Worli",
          CITY: "Mumbai",
          STATE: "Maharashtra",
          MICR: "400240002",
          NEFT: true,
          RTGS: true,
          IMPS: true,
          UPI: true,
        });
      }
      return jsonResponse(
        { success: false, error: "Unexpected URL: " + path },
        404,
      );
    };

    try {
      const gstr = await trackVendorGstrCompliance(
        scopeA(),
        "27AABCA1234F1Z9",
        {
          financialYear: "FY 2026-27",
          forceRefresh: true,
          fetchFn: mockFetch,
        },
      );
      expect(gstr.itcRiskStatus).toBe("itc_at_risk");
      expect(gstr.filingFrequency).toBe("Quarterly (QRMP)");

      const pan = await verifyPartyPan(scopeA(), {
        pan: "ABCPZ1234N",
        nameAsPerPan: "Ramesh Kumar",
        forceRefresh: true,
        fetchFn: mockFetch,
      });
      expect(pan.tdsSectionSuggestion).toBe("194C_1%");

      const udyamMicro = await verifyPartyUdyam(scopeA(), {
        udyamNumber: "UDYAM-MH-18-0001234",
        claimedCategory: "micro",
        forceRefresh: true,
      });
      expect(udyamMicro.sec43BhApplies).toBe(true);

      const udyamMedium = await verifyPartyUdyam(scopeA(), {
        udyamNumber: "UDYAM-MH-18-0009999",
        claimedCategory: "medium",
        forceRefresh: true,
      });
      expect(udyamMedium.sec43BhApplies).toBe(false);

      const ifsc = await lookupBankIfsc(scopeA(), "HDFC0000001", {
        forceRefresh: true,
        fetchFn: mockFetch,
      });
      expect(ifsc.bank).toBe("HDFC Bank");
      expect(ifsc.micr).toBe("400240002");

      const bankAcc = await verifyBeneficiaryBankAccount(scopeA(), {
        ifsc: "HDFC0000001",
        accountNumber: "123456789012",
        expectedName: "Apex Precision Components",
        forceRefresh: true,
        fetchFn: mockFetch,
      });
      expect(bankAcc.accountExists).toBe(true);
      expect(bankAcc.accountNumberLast4).toBe("9012");
    } finally {
      if (prevKey === undefined) delete process.env.GSTINAPI_API_KEY;
      else process.env.GSTINAPI_API_KEY = prevKey;
    }
  });

  it("raises statutory guardrails on Composition suppliers, cancelled GSTINs, pending GSTR-1, and inoperative PANs", () => {
    const check = validateVoucherCandidate({
      flowId: "purchase",
      date: "2026-11-18",
      party: {
        id: "party-1",
        name: "Composition Supplier Co",
        partyType: "creditor",
        gstin: "27AABCA1234F1Z9",
        gstinStatus: "Cancelled",
        gstTaxpayerType: "Composition",
        gstRegistrationType: "composition",
        aadhaarSeedingStatus: "N",
        gstReturnStatus: { itcRiskStatus: "itc_at_risk" },
        stateCode: "27",
      },
      items: [
        {
          stockItemId: "item-1",
          description: "Steel",
          quantity: "1",
          rate: "1000",
        },
      ],
      grandTotal: "1000.00",
    });

    const codes = new Set(check.issues.map((i) => i.code));
    expect(codes.has("GSTIN_INACTIVE")).toBe(true);
    expect(codes.has("COMPOSITION_ITC_BLOCKED")).toBe(true);
    expect(codes.has("VENDOR_ITC_AT_RISK")).toBe(true);
    expect(codes.has("INOPERATIVE_PAN_TDS")).toBe(true);
  });

  it("submits live NIC e-Invoice (IRN) & E-Way Bill requests via GstinApiClient", async () => {
    const prevKey = process.env.GSTINAPI_API_KEY;
    process.env.GSTINAPI_API_KEY = "gstinapi_irp_key";

    const mockFetch: typeof fetch = async (input) => {
      const path = new URL(String(input)).pathname;
      if (path === "/v1/einvoice") {
        return jsonResponse({
          success: true,
          data: {
            irn: "a".repeat(64),
            ack_no: "112010012345678",
            ack_dt: "2026-11-18 10:00:00",
            signed_qr_code: "signed.qr.jwt",
          },
        });
      }
      if (path === "/v1/ewaybill") {
        return jsonResponse({
          success: true,
          data: {
            ewb_no: "171010315489",
            ewb_dt: "2026-11-18 10:05:00",
            ewb_valid_till: "2026-11-19 23:59:00",
          },
        });
      }
      return jsonResponse({ success: false, error: "Not found" }, 404);
    };

    try {
      const irpProvider = gstinApiEInvoiceProvider(
        {
          username: "API_USER",
          password: "API_PASSWORD",
          gstin: "27AAPFU0939F1ZV",
        },
        { fetchFn: mockFetch },
      );
      const irnRes = await irpProvider.generate({
        companyId: companyA,
        voucherId: randomUUID(),
        invoiceNumber: "INV/26-27/001",
        documentType: "sales",
        date: "2026-11-18",
        seller: {
          legalName: "Apex Precision Engineering Pvt Ltd",
          gstin: "27AAPFU0939F1ZV",
          stateCode: "27",
          address: "Plot 12 MIDC Pune",
          city: "Pune",
          pincode: "411019",
        },
        buyer: {
          name: "Reliable Buyer",
          gstin: "27AABCA1234F1Z9",
          stateCode: "27",
          address: "Andheri East Mumbai",
          city: "Mumbai",
          pincode: "400069",
        },
        totals: {
          taxable: "1000.00",
          cgst: "90.00",
          sgst: "90.00",
          igst: "0.00",
          cess: "0.00",
          total: "1180.00",
        },
        lines: [
          { hsnSac: "7318", rate: "18", taxable: "1000.00", quantity: "10" },
        ],
      });
      expect(irnRes.irn).toBe("a".repeat(64));
      expect(irnRes.ackNo).toBe("112010012345678");

      const ewayProvider = gstinApiEwayProvider(
        {
          username: "API_USER",
          password: "API_PASSWORD",
          gstin: "27AAPFU0939F1ZV",
        },
        { fetchFn: mockFetch },
      );
      const ewbRes = await ewayProvider.generate({
        companyId: companyA,
        voucherId: randomUUID(),
        date: "2026-11-18",
        invoiceNumber: "INV/26-27/001",
        sellerGstin: "27AAPFU0939F1ZV",
        buyerGstin: "27AABCA1234F1Z9",
        total: "1180.00",
        transporterName: "Blue Dart",
        vehicleNumber: "MH12AB1234",
        irn: irnRes.irn,
        distanceKm: 120,
      });
      expect(ewbRes.ewbNo).toBe("171010315489");
    } finally {
      if (prevKey === undefined) delete process.env.GSTINAPI_API_KEY;
      else process.env.GSTINAPI_API_KEY = prevKey;
    }
  });
});
