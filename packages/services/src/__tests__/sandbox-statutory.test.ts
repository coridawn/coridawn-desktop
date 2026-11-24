import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createSql,
  ensureCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import { validateVoucherCandidate } from "@indisoftpro/validation";
import {
  clearSandboxTokenCache,
  lookupBankIfsc,
  lookupGstin,
  sandboxEInvoiceProvider,
  sandboxEwayProvider,
  SandboxClient,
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

describe("Sandbox.co.in Statutory Verification, Caching, RLS & Guardrails", () => {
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
    clearSandboxTokenCache();
    for (const id of [companyA, companyB]) {
      if (id) {
        await sql`DELETE FROM company WHERE id = ${id}::uuid`.catch(() => {});
      }
    }
    await appRole.end().catch(() => {});
    await sql.end();
  });

  it("authenticates once, sends raw Authorization token (no Bearer), and retries once on 401", async () => {
    clearSandboxTokenCache();
    const calls: Array<{
      url: string;
      auth: string | null;
      key: string | null;
    }> = [];
    let authCount = 0;
    let searchCount = 0;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      calls.push({
        url,
        auth: headers.get("Authorization"),
        key: headers.get("x-api-key"),
      });

      if (url.endsWith("/authenticate")) {
        authCount += 1;
        return jsonResponse({
          code: 200,
          data: { access_token: `jwt_token_${authCount}` },
        });
      }
      if (url.endsWith("/gst/compliance/public/gstin/search")) {
        searchCount += 1;
        if (searchCount === 1) {
          return jsonResponse({ code: 401, message: "Expired token" }, 401);
        }
        return jsonResponse({
          code: 200,
          data: {
            status_cd: "1",
            data: {
              gstin: "27AABCA1234F1Z9",
              lgnm: "NARMADA PRECISION WORKS",
              tradeNam: "Narmada Works",
              sts: "Active",
              dty: "Composition",
              ctb: "Proprietorship",
              rgdt: "01/07/2017",
              pradr: {
                adr: "MIDC Ambad, Nashik, Maharashtra, 422010",
              },
            },
          },
        });
      }
      return jsonResponse({ message: "Not found" }, 404);
    };

    const client = new SandboxClient({
      apiKey: "key_test_1234",
      apiSecret: "secret_test_5678",
      baseUrl: "https://sandbox.mock.local",
      fetchFn: mockFetch,
    });

    const result = await client.searchGstin("27AABCA1234F1Z9");
    expect(result.legalName).toBe("NARMADA PRECISION WORKS");
    expect(result.taxpayerType).toBe("Composition");
    expect(result.status).toBe("Active");
    expect(authCount).toBe(2); // initial auth + single retry after 401
    expect(searchCount).toBe(2);

    // Next call reuses cached jwt_token_2 without hitting /authenticate
    await client.searchGstin("27AABCA1234F1Z9");
    expect(authCount).toBe(2);

    const searchCall = calls.find((c) => c.url.endsWith("/gstin/search"));
    expect(searchCall?.auth).toBe("jwt_token_1"); // raw token, NO Bearer prefix
    expect(searchCall?.key).toBe("key_test_1234");
  });

  it("caches GSTIN lookups in statutory_verification_cache with 7d TTL and enforces tenant RLS", async () => {
    clearSandboxTokenCache();
    let remoteCalls = 0;
    const prevKey = process.env.SANDBOX_API_KEY;
    const prevSecret = process.env.SANDBOX_API_SECRET;
    process.env.SANDBOX_API_KEY = "key_test_rls";
    process.env.SANDBOX_API_SECRET = "secret_test_rls";

    const mockFetch: typeof fetch = async (input) => {
      const path = new URL(String(input)).pathname;
      if (path === "/authenticate") {
        return jsonResponse({ access_token: "jwt_rls" });
      }
      remoteCalls += 1;
      return jsonResponse({
        code: 200,
        data: {
          status_cd: "1",
          data: {
            gstin: "27AAPFU0939F1ZV",
            lgnm: "RELIABLE INDUSTRIAL SUPPLIES LLP",
            tradeNam: "Reliable Supplies",
            sts: "Active",
            dty: "Regular",
            ctb: "Limited Liability Partnership",
            pradr: {
              addr: { dst: "Pune", pncd: "411001", stcd: "Maharashtra" },
            },
          },
        },
      });
    };

    try {
      const first = await lookupGstin(scopeA(), "27AAPFU0939F1ZV", {
        forceRefresh: true,
        fetchFn: mockFetch,
      });
      expect(first.valid).toBe(true);
      expect(first.provider).toBe("sandbox_gsp");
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
      process.env.SANDBOX_API_KEY = prevKey;
      process.env.SANDBOX_API_SECRET = prevSecret;
    }
  });

  it("tracks GSTR-1/3B vendor filing compliance (Sec. 16(2)(aa)), PAN (Sec. 194C/206AA), Udyam 43B(h), IFSC & Bank Account", async () => {
    clearSandboxTokenCache();
    const prevKey = process.env.SANDBOX_API_KEY;
    const prevSecret = process.env.SANDBOX_API_SECRET;
    process.env.SANDBOX_API_KEY = "key_test_ver";
    process.env.SANDBOX_API_SECRET = "secret_test_ver";

    const mockFetch: typeof fetch = async (input) => {
      const path = new URL(String(input)).pathname;
      if (path === "/authenticate") {
        return jsonResponse({ access_token: "jwt_ver" });
      }
      if (path === "/gst/compliance/public/gstrs/track") {
        return jsonResponse({
          code: 200,
          data: {
            EFiledlist: [
              {
                rtntype: "GSTR1",
                fy: "FY 2026-27",
                ret_prd: "062026",
                dof: "13/07/2026",
                status: "Filed",
              },
              {
                rtntype: "GSTR1",
                fy: "FY 2026-27",
                ret_prd: "092026",
                status: "Not Filed",
              },
            ],
          },
        });
      }
      if (path === "/kyc/pan/verify") {
        return jsonResponse({
          code: 200,
          data: {
            category: "individual",
            status: "valid",
            aadhaar_seeding_status: "N",
            name_as_per_pan_match: true,
          },
        });
      }
      if (
        path.includes(
          "/bank/HDFC0000001/accounts/123456789012/penniless-verify",
        )
      ) {
        return jsonResponse({
          code: 200,
          data: {
            account_exists: true,
            name_at_bank: "APEX PRECISION COMPONENTS LLP",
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
      return jsonResponse({ message: "Unexpected URL: " + path }, 404);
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
      expect(pan.isInoperative).toBe(true);
      expect(pan.tdsSectionSuggestion).toBe("206AA_20%");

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
      expect(bankAcc.nameMatch.matched).toBe(true);
      expect(bankAcc.accountNumberLast4).toBe("9012");
    } finally {
      process.env.SANDBOX_API_KEY = prevKey;
      process.env.SANDBOX_API_SECRET = prevSecret;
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

  it("submits live NIC e-Invoice (IRN) & E-Way Bill requests via SandboxClient", async () => {
    clearSandboxTokenCache();
    const prevKey = process.env.SANDBOX_API_KEY;
    const prevSecret = process.env.SANDBOX_API_SECRET;
    process.env.SANDBOX_API_KEY = "key_irp";
    process.env.SANDBOX_API_SECRET = "secret_irp";

    const mockFetch: typeof fetch = async (input) => {
      const path = new URL(String(input)).pathname;
      if (path === "/authenticate") {
        return jsonResponse({ access_token: "platform_jwt" });
      }
      if (path === "/gst/compliance/e-invoice/tax-payer/authenticate") {
        return jsonResponse({
          code: 200,
          data: { access_token: "taxpayer_jwt" },
        });
      }
      if (path === "/gst/compliance/e-invoice/tax-payer/invoice") {
        return jsonResponse({
          code: 200,
          data: {
            Status: 1,
            Data: {
              Irn: "a".repeat(64),
              AckNo: "112010012345678",
              AckDt: "2026-11-18 10:00:00",
              SignedQRCode: "signed.qr.jwt",
            },
          },
        });
      }
      if (
        path ===
        `/gst/compliance/e-invoice/tax-payer/invoice/${"a".repeat(64)}/e-way-bill`
      ) {
        return jsonResponse({
          code: 200,
          data: {
            Status: 1,
            Data: {
              EwbNo: "171010315489",
              EwbDt: "2026-11-18 10:05:00",
              EwbValidTill: "2026-11-19 23:59:00",
            },
          },
        });
      }
      return jsonResponse({ message: "Not found" }, 404);
    };

    try {
      const irpProvider = sandboxEInvoiceProvider(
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

      const ewayProvider = sandboxEwayProvider(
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
      process.env.SANDBOX_API_KEY = prevKey;
      process.env.SANDBOX_API_SECRET = prevSecret;
    }
  });
});
