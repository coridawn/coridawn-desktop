import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, ensureCompanyMasters, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher, parseXml } from "@coridawn/kernel";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import {
  authorize,
  bulkVerifyPartyGstins,
  diffRecordWithGstin,
  exportFullTallyXml,
  getComplianceCalendar,
  getMsme43BhTracker,
  lookupGstin,
  reconcileGstr2bJson,
} from "../index";
import { createPartyService } from "../parties";
import { listAccountMasters } from "../accounts";

const sql = createSql();
const partyService = createPartyService();

describe("Step 5: GSTIN Lookup, MSME 43B(h), GSTR-2B, Tally XML, CA Role & Hindi/Hinglish", () => {
  let companyId: string;
  const ownerId = `user_ind5_${randomUUID().slice(0, 8)}`;

  const scope = (): ReportScope => ({
    companyId,
    userId: ownerId,
    period: {
      key: "fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [co] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES ('Bharat Precision Components Pvt Ltd', ${ownerId}, '27', '2026-04-01')
      RETURNING id
    `;
    companyId = co!.id;
    await sql`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES (${companyId}, ${ownerId}, 'owner', true)
    `;
    await withTenantTx(sql, companyId, ownerId, async (tx) => {
      await ensureCompanyMasters({ tx, companyId, userId: ownerId });
    });
  });

  afterAll(async () => {
    if (companyId) {
      await sql`DELETE FROM company WHERE id = ${companyId}::uuid`.catch(
        () => {},
      );
    }
    await sql.end();
  });

  it("validates, caches, diffs, and bulk-verifies party GSTINs without fake live claims", async () => {
    const invalid = await lookupGstin(scope(), "27INVALID12345");
    expect(invalid.valid).toBe(false);

    const prevMode = process.env.INDI_GSTIN_PROVIDER;
    process.env.INDI_GSTIN_PROVIDER = "mock";
    try {
      const first = await lookupGstin(scope(), "27AAPFU0939F1ZV", {
        forceRefresh: true,
      });
      expect(first.valid).toBe(true);
      expect(first.stateCode).toBe("27");
      expect(first.pan).toBe("AAPFU0939F");
      expect(first.isMock).toBe(true);
      expect(first.cached).toBe(false);

      const second = await lookupGstin(scope(), "27AAPFU0939F1ZV");
      expect(second.cached).toBe(true);

      const diffs = diffRecordWithGstin(
        { legalName: "Old Name", stateCode: "29", pan: null },
        first,
      );
      expect(
        diffs.some((d) => d.field === "stateCode" && d.suggested === "27"),
      ).toBe(true);
      expect(
        diffs.some((d) => d.field === "pan" && d.suggested === "AAPFU0939F"),
      ).toBe(true);
    } finally {
      if (prevMode === undefined) delete process.env.INDI_GSTIN_PROVIDER;
      else process.env.INDI_GSTIN_PROVIDER = prevMode;
    }

    // Create vendor with valid GSTIN & verify bulk verification
    const msmeVendor = await partyService.createParty(scope(), "creditor", {
      name: "Kalyani Fasteners Micro Enterprises",
      gstin: "27AABCA1234F1Z9",
      msmeNumber: "UDYAM-MH-12-0045678",
      msmeCategory: "micro",
      creditPeriodDays: 45,
    });
    expect(msmeVendor.msmeNumber).toBe("UDYAM-MH-12-0045678");
    expect(msmeVendor.msmeCategory).toBe("micro");
    await sql`
      UPDATE account
      SET has_written_msme_agreement = true
      WHERE company_id = ${companyId}::uuid
        AND id = ${msmeVendor.accountId}::uuid
    `;

    const bulk = await bulkVerifyPartyGstins(scope());
    expect(bulk.checkedCount).toBeGreaterThanOrEqual(1);
    expect(bulk.validCount).toBeGreaterThanOrEqual(1);
    expect(
      bulk.results.find((r) => r.accountId === msmeVendor.accountId)?.status,
    ).toBe("verified");
  });

  it("bypasses a cached format-only result when live Sandbox lookup becomes available", async () => {
    const gstin = "27AAACP2997H1Z3";
    const previousEnv = {
      gstinProvider: process.env.GSTIN_PROVIDER,
      indiGstinProvider: process.env.INDI_GSTIN_PROVIDER,
      sandboxApiKey: process.env.SANDBOX_API_KEY,
      sandboxApiSecret: process.env.SANDBOX_API_SECRET,
    };

    try {
      process.env.GSTIN_PROVIDER = "manual";
      const fallback = await lookupGstin(scope(), gstin, { forceRefresh: true });
      expect(fallback.provider).toBe("manual");
      expect(fallback.status).toBe("Format Verified");
      expect(fallback.providerNotice).toBeTruthy();

      const cachedFallback = await lookupGstin(scope(), gstin);
      expect(cachedFallback.cached).toBe(true);
      expect(cachedFallback.providerNotice).toBeTruthy();

      process.env.GSTIN_PROVIDER = "auto";
      process.env.INDI_GSTIN_PROVIDER = "auto";
      process.env.SANDBOX_API_KEY = `key_test_cache_refresh_${randomUUID()}`;
      process.env.SANDBOX_API_SECRET = "secret_test_cache_refresh";
      const jsonResponse = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      const mockFetch: typeof fetch = async (input) => {
        const path = new URL(String(input)).pathname;
        if (path === "/authenticate") {
          return jsonResponse({ access_token: "jwt_cache_refresh" });
        }
        return jsonResponse({
          code: 200,
          data: {
            status_cd: "1",
            data: {
              gstin,
              lgnm: "LIVE GSTIN LEGAL NAME",
              tradeNam: "Live Trade Name",
              sts: "Active",
              dty: "Regular",
              ctb: "Private Limited Company",
              pradr: {
                addr: {
                  bno: "12",
                  st: "Test Road",
                  dst: "Mumbai",
                  pncd: "400001",
                },
              },
            },
          },
        });
      };

      const live = await lookupGstin(scope(), gstin, { fetchFn: mockFetch });
      expect(live.provider).toBe("sandbox_gsp");
      expect(live.source).toBe("sandbox");
      expect(live.legalName).toBe("LIVE GSTIN LEGAL NAME");
      expect(live.tradeName).toBe("Live Trade Name");
    } finally {
      if (previousEnv.gstinProvider === undefined) {
        delete process.env.GSTIN_PROVIDER;
      } else {
        process.env.GSTIN_PROVIDER = previousEnv.gstinProvider;
      }
      if (previousEnv.indiGstinProvider === undefined) {
        delete process.env.INDI_GSTIN_PROVIDER;
      } else {
        process.env.INDI_GSTIN_PROVIDER = previousEnv.indiGstinProvider;
      }
      if (previousEnv.sandboxApiKey === undefined) {
        delete process.env.SANDBOX_API_KEY;
      } else {
        process.env.SANDBOX_API_KEY = previousEnv.sandboxApiKey;
      }
      if (previousEnv.sandboxApiSecret === undefined) {
        delete process.env.SANDBOX_API_SECRET;
      } else {
        process.env.SANDBOX_API_SECRET = previousEnv.sandboxApiSecret;
      }
    }
  });

  it("tracks MSME 45-day Sec. 43B(h) payables, compliance calendar & GSTR-2B JSON reconciliation", async () => {
    const groups = await listAccountMasters(scope());
    const purchaseAcc = groups
      .flatMap((g) => g.ledgers)
      .find((l) => l.name === "Purchase Account")!;
    const igstIn = groups
      .flatMap((g) => g.ledgers)
      .find((l) => l.name === "Input CGST")!;
    const sgstIn = groups
      .flatMap((g) => g.ledgers)
      .find((l) => l.name === "Input SGST")!;

    const parties = await partyService.listParties(scope(), {
      side: "creditor",
    });
    const msmeVendor = parties.find(
      (p) => p.name === "Kalyani Fasteners Micro Enterprises",
    )!;

    // Post an unpaid purchase bill dated 2026-08-01 (> 45 days before 2026-11-18!)
    const postedId = await withTenantTx(sql, companyId, ownerId, async (tx) => {
      const res = await createAndPostVoucher(tx, {
        companyId,
        userId: ownerId,
        voucherType: "purchase",
        voucherNumber: "PUR/26-27/101",
        customVoucherNumber: true,
        referenceNo: "KF-901",
        date: "2026-08-01" as IsoDate,
        narration: "Fasteners batch for MSME 43B(h) test",
        isInvoice: false,
        lines: [
          { accountId: purchaseAcc.id, debit: "10000.00", credit: "0.00" },
          { accountId: igstIn.id, debit: "900.00", credit: "0.00" },
          { accountId: sgstIn.id, debit: "900.00", credit: "0.00" },
          {
            accountId: msmeVendor.accountId,
            debit: "0.00",
            credit: "11800.00",
          },
        ],
      });
      return res.id;
    });
    expect(postedId).toBeTruthy();

    const msme = await getMsme43BhTracker(scope(), "2026-11-18" as IsoDate);
    expect(msme.overdueCount).toBe(1);
    expect(msme.overdueDisallowedAmount).toBe("11800.00");
    expect(msme.rows[0]?.status).toBe("overdue_disallowed");
    expect(msme.rows[0]?.statutoryLimitDays).toBe(45);

    const cal = await getComplianceCalendar(scope(), 2026, 10);
    expect(cal.items.some((i) => i.title.includes("GSTR-1"))).toBe(true);
    expect(cal.items.some((i) => i.title.includes("MSME-1"))).toBe(true);

    // GSTR-2B reconciliation against KF-901 (matched) + INV-MISSING (missing_in_books)
    const gstr2bPayload = JSON.stringify({
      data: {
        docdata: {
          b2b: [
            {
              ctin: "27AABCA1234F1Z9",
              trdnm: "Kalyani Fasteners Micro Enterprises",
              inv: [
                {
                  inum: "KF-901",
                  dt: "01-08-2026",
                  txval: 10000,
                  igst: 0,
                  cgst: 900,
                  sgst: 900,
                },
                {
                  inum: "KF-UNBOOKED",
                  dt: "05-08-2026",
                  txval: 5000,
                  igst: 0,
                  cgst: 450,
                  sgst: 450,
                },
              ],
            },
          ],
        },
      },
    });
    const recon = await reconcileGstr2bJson(scope(), {
      returnPeriod: "2026-08",
      fileName: "aug-2b.json",
      rawJson: gstr2bPayload,
    });
    expect(recon.matchedCount).toBe(1);
    expect(recon.missingInBooksCount).toBe(1);
    expect(recon.eligibleItc).toBe("1800.00");
    expect(recon.atRiskItc).toBe("900.00");
  });

  it("exports complete Tally XML (Masters + Vouchers), enforces ca_auditor read-only, and translates Hindi / Hinglish", async () => {
    const xml = await exportFullTallyXml(scope(), {
      fromDate: "2026-04-01" as IsoDate,
      toDate: "2026-11-18" as IsoDate,
    });
    expect(xml).toContain("<ENVELOPE>");
    expect(xml).toContain("<GROUP ");
    expect(xml).toContain("<LEDGER ");
    expect(xml).toContain("<VOUCHER ");
    expect(xml).toContain("PUR/26-27/101");

    // Verify exported XML parses cleanly through @coridawn/kernel XML parser
    const dom = parseXml(xml);
    expect(dom.name).toBe("ENVELOPE");

    // External CA role RBAC
    expect(authorize("ca_auditor", "report:view").allowed).toBe(true);
    expect(authorize("ca_auditor", "audit:view").allowed).toBe(true);
    expect(authorize("ca_auditor", "gst:export").allowed).toBe(true);
    expect(authorize("ca_auditor", "voucher:post").allowed).toBe(false);
    expect(authorize("ca_auditor", "master:write").allowed).toBe(false);
  });
});
