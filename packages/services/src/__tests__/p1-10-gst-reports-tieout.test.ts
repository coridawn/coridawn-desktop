import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { ReportScope } from "@coridawn/contracts";
import {
  buildFlowLines,
  buildRcmPaymentFlowLines,
  resolveEntryFlow,
} from "../transactions/flows";
import {
  buildNicEInvoicePayload,
  internalValidation,
  validateEInvoiceCancelWindow,
  validateEInvoiceReportingWindow,
  type EInvoiceRequest,
} from "../gst/einvoice";
import {
  buildGstr1DocIssueTable,
  generateGstr1PortalJson,
  generateGstr3bPortalJson,
} from "../gst/portal-json";
import type { GstSummary } from "../gst";
import {
  activePostedVoucherSql,
  dayBookIncludedVoucherSql,
  glIncludedVoucherSql,
} from "../reports/active-voucher-filter";

const COMPANY_ID = "00000000-0000-0000-0000-000000000101";
const USER_ID = "00000000-0000-0000-0000-000000000201";

const SCOPE: ReportScope = {
  companyId: COMPANY_ID,
  userId: USER_ID,
  period: {
    from: "2026-04-01",
    to: "2026-04-30",
    label: "Apr 2026",
  },
};

function renderSqlText(fragment: SQL): string {
  return new PgDialect().sqlToQuery(fragment).sql;
}

function emptySummary(): GstSummary {
  return {
    from: "2026-04-01",
    to: "2026-04-30",
    outward: [
      {
        rate: "18",
        taxable: "10000.00",
        cgst: "900.00",
        sgst: "900.00",
        igst: "0.00",
        cess: "0.00",
      },
    ],
    inward: [],
    creditNotes: [
      {
        rate: "18",
        taxable: "2000.00",
        cgst: "180.00",
        sgst: "180.00",
        igst: "0.00",
        cess: "0.00",
      },
    ],
    debitNotes: [
      {
        rate: "18",
        taxable: "1000.00",
        cgst: "0.00",
        sgst: "0.00",
        igst: "180.00",
        cess: "0.00",
      },
    ],
    hsn: [],
    b2b: { count: 1, taxable: "10000.00", tax: "1800.00" },
    b2c: { count: 0, taxable: "0.00", tax: "0.00" },
    net: {
      cgst: "720.00",
      sgst: "720.00",
      igst: "180.00",
      cess: "0.00",
      payable: "1620.00",
    },
    hasUnverifiedRates: false,
    unresolved: [],
  };
}

describe("P1-10 DEC-04 RCM Deferred ITC & Payment Settlement", () => {
  it("posts RCM purchase Input GST to RCM ITC Deferred on_payment and settles cleanly via gst_payment", () => {
    const purchaseFlow = resolveEntryFlow("purchase");
    if (!purchaseFlow) throw new Error("Missing purchase entry flow");

    const purchasePosting = buildFlowLines({
      flow: purchaseFlow,
      accounts: {
        partyAccountId: "acct-sup",
        partyName: "Freight Vendor",
        valueAccountId: "acct-pur",
        names: {
          "acct-sup": "Freight Vendor",
          "acct-pur": "Freight Inward",
          "acct-cgst-in": "Input CGST",
          "acct-sgst-in": "Input SGST",
          "acct-rcm-pay": "RCM Payable",
          "acct-rcm-def": "RCM ITC Deferred",
        },
      },
      items: [
        {
          id: "line-1",
          description: "GTA Freight",
          amount: "10000.00",
        },
      ],
      tax: [
        { accountName: "Input CGST", amount: "900.00" },
        { accountName: "Input SGST", amount: "900.00" },
      ],
      journal: [],
      amount: "11800.00",
      allocations: [],
      isReverseCharge: true,
      rcmPayableAccountId: "acct-rcm-pay",
      rcmItcDeferredAccountId: "acct-rcm-def",
      rcmItcRecognition: "on_payment",
    });

    // No immediate Input CGST/SGST debit; deferred ITC ledger debited instead
    const inputGstDebits = purchasePosting.lines.filter(
      (l) =>
        (l.accountId === "acct-cgst-in" || l.accountId === "acct-sgst-in") &&
        new Decimal(l.debit).gt(0),
    );
    expect(inputGstDebits).toHaveLength(0);

    const deferredDebits = purchasePosting.lines.filter(
      (l) => l.accountId === "acct-rcm-def",
    );
    expect(deferredDebits).toHaveLength(2);
    const totalDeferred = deferredDebits.reduce(
      (s, l) => s.plus(l.debit),
      new Decimal(0),
    );
    expect(totalDeferred.toFixed(2)).toBe("1800.00");

    // Dr = Cr invariant holds
    const drSum = purchasePosting.lines.reduce(
      (s, l) => s.plus(l.debit),
      new Decimal(0),
    );
    const crSum = purchasePosting.lines.reduce(
      (s, l) => s.plus(l.credit),
      new Decimal(0),
    );
    expect(drSum.toFixed(2)).toBe(crSum.toFixed(2));

    // Settle RCM tax in cash via PMT-06 (`gst_payment`)
    const paymentLines = buildRcmPaymentFlowLines({
      challanNo: "CHL-2026-0001",
      challanDate: "2026-05-15",
      rcmPayableAccountId: "acct-rcm-pay",
      electronicCashLedgerId: "acct-ecash",
      rcmItcDeferredAccountId: "acct-rcm-def",
      heads: [
        { headLabel: "CGST", inputAccountId: "acct-cgst-in", amount: "900.00" },
        { headLabel: "SGST", inputAccountId: "acct-sgst-in", amount: "900.00" },
      ],
      recognizeItc: true,
    });

    const payDr = paymentLines.reduce(
      (s, l) => s.plus(l.debit),
      new Decimal(0),
    );
    const payCr = paymentLines.reduce(
      (s, l) => s.plus(l.credit),
      new Decimal(0),
    );
    expect(payDr.toFixed(2)).toBe(payCr.toFixed(2));
    expect(
      paymentLines.find((l) => l.accountId === "acct-rcm-def")?.credit,
    ).toBe("1800.00");
    expect(
      paymentLines.find((l) => l.accountId === "acct-cgst-in")?.debit,
    ).toBe("900.00");
  });

  it("recognizes GSTR-3B 4(A)(3) ISRC only from posted gst_payment vouchers under on_payment mode", async () => {
    const buildTx = (
      recognitionMode: "on_payment" | "on_posting",
      paidCgst: string,
    ) => ({
      execute: async (query: SQL) => {
        const text = renderSqlText(query);
        if (text.includes("FROM company")) {
          return [{ gstin: "27SYNTH0000A1ZK" }];
        }
        if (text.includes("FROM gst_settings")) {
          return [{ rcm_itc_recognition: recognitionMode }];
        }
        if (text.includes("v.voucher_subtype = 'gst_payment'")) {
          return [
            { iamt: "0.00", camt: paidCgst, samt: paidCgst, csamt: "0.00" },
          ];
        }
        if (text.includes("is_reverse_charge = true")) {
          return [
            {
              txval: "10000.00",
              iamt: "0.00",
              camt: "900.00",
              samt: "900.00",
              csamt: "0.00",
            },
          ];
        }
        return [];
      },
    });

    // Unpaid in April under on_payment -> ISRC is 0.00, meta.rcmDeferredItc is 1800.00
    const gstr3bDeferred = await generateGstr3bPortalJson(
      buildTx("on_payment", "0.00"),
      SCOPE,
      "2026-04-01",
      "2026-04-30",
      emptySummary(),
    );
    expect(gstr3bDeferred.sup_details.osup_rev.camt).toBe("900.00");
    expect(gstr3bDeferred.sup_details.osup_rev.samt).toBe("900.00");
    const isrcDeferred = gstr3bDeferred.itc_elg.itc_avl.find(
      (r) => r.ty === "ISRC",
    );
    expect(isrcDeferred?.camt).toBe("0.00");
    expect(isrcDeferred?.samt).toBe("0.00");
    expect(gstr3bDeferred.meta.rcmItcRecognition).toBe("on_payment");
    expect(gstr3bDeferred.meta.rcmDeferredItc).toEqual({
      iamt: "0.00",
      camt: "900.00",
      samt: "900.00",
      csamt: "0.00",
    });

    // Partial/full gst_payment posted -> ISRC recognizes exact paid tax
    const gstr3bPaid = await generateGstr3bPortalJson(
      buildTx("on_payment", "900.00"),
      SCOPE,
      "2026-04-01",
      "2026-04-30",
      emptySummary(),
    );
    const isrcPaid = gstr3bPaid.itc_elg.itc_avl.find((r) => r.ty === "ISRC");
    expect(isrcPaid?.camt).toBe("900.00");
    expect(isrcPaid?.samt).toBe("900.00");
    expect(gstr3bPaid.meta.rcmDeferredItc).toEqual({
      iamt: "0.00",
      camt: "0.00",
      samt: "0.00",
      csamt: "0.00",
    });

    // Legacy on_posting recognizes ISRC on purchase date
    const gstr3bOnPosting = await generateGstr3bPortalJson(
      buildTx("on_posting", "0.00"),
      SCOPE,
      "2026-04-01",
      "2026-04-30",
      emptySummary(),
    );
    const isrcOnPosting = gstr3bOnPosting.itc_elg.itc_avl.find(
      (r) => r.ty === "ISRC",
    );
    expect(isrcOnPosting?.camt).toBe("900.00");
    expect(isrcOnPosting?.samt).toBe("900.00");
  });
});

describe("P1-10 DEC-10 e-Invoice CN/DN Support & 30-Day IRP Limit", () => {
  const baseRequest = (
    docType: "credit_note" | "debit_note",
  ): EInvoiceRequest => ({
    companyId: COMPANY_ID,
    voucherId: "00000000-0000-0000-0000-000000000301",
    invoiceNumber: docType === "credit_note" ? "CN-2026-01" : "DN-2026-01",
    documentType: docType,
    date: "2026-04-10",
    supplyType: "b2b",
    isReverseCharge: false,
    aatoBand: "10cr_and_above",
    seller: {
      legalName: "Coridawn Demo Pvt Ltd",
      gstin: "27SYNTH0000A1ZK",
      stateCode: "27",
      address: "Plot 10, MIDC",
      city: "Mumbai",
      pincode: "400001",
    },
    buyer: {
      name: "Buyer Enterprises",
      gstin: "29SYNTH0000A1ZG",
      stateCode: "29",
      address: "MG Road",
      city: "Bengaluru",
      pincode: "560001",
    },
    totals: {
      taxable: "5000.00",
      cgst: "0.00",
      sgst: "0.00",
      igst: "900.00",
      cess: "0.00",
      total: "5900.00",
    },
    lines: [
      {
        description: "Steel Rods",
        hsnSac: "7214",
        rate: "18.00",
        taxable: "5000.00",
        quantity: "10",
        unitSymbol: "KGS",
        igst: "900.00",
      },
    ],
  });

  it("allows credit_note (CRN) and debit_note (DBN) in NIC payload & internalValidation", () => {
    const cnReq = baseRequest("credit_note");
    expect(
      internalValidation(cnReq, "27", { reportDate: "2026-04-20" }),
    ).toEqual([]);
    expect(buildNicEInvoicePayload(cnReq).DocDtls.Typ).toBe("CRN");

    const dnReq = baseRequest("debit_note");
    expect(
      internalValidation(dnReq, "27", { reportDate: "2026-04-20" }),
    ).toEqual([]);
    expect(buildNicEInvoicePayload(dnReq).DocDtls.Typ).toBe("DBN");
  });

  it("enforces 30-day IRP limit when aatoBand >= 10 Cr and 24-hour cancel limit", () => {
    const day30 = validateEInvoiceReportingWindow({
      documentDate: "2026-04-01",
      reportDate: "2026-05-01",
      aatoBand: "10cr_and_above",
    });
    expect(day30.ok).toBe(true);
    expect(day30.ageDays).toBe(30);

    const day31Blocked = validateEInvoiceReportingWindow({
      documentDate: "2026-04-01",
      reportDate: "2026-05-02",
      aatoBand: "10cr_and_above",
    });
    expect(day31Blocked.ok).toBe(false);
    expect(day31Blocked.ageDays).toBe(31);

    // Lower AATO bands not restricted by 30-day rule
    expect(
      validateEInvoiceReportingWindow({
        documentDate: "2026-04-01",
        reportDate: "2026-06-15",
        aatoBand: "5cr_to_10cr",
      }).ok,
    ).toBe(true);

    // 24h cancellation window check
    expect(
      validateEInvoiceCancelWindow({
        acknowledgedAtIso: "2026-04-10T10:00:00.000Z",
        cancelAtIso: "2026-04-11T09:59:00.000Z",
      }).ok,
    ).toBe(true);
    expect(
      validateEInvoiceCancelWindow({
        acknowledgedAtIso: "2026-04-10T10:00:00.000Z",
        cancelAtIso: "2026-04-11T10:05:00.000Z",
      }).ok,
    ).toBe(false);
  });
});

describe("P1-10 DEC-05 GSTR-1 Portal JSON (CDNR/CDNUR DN, HSN, Table 13 Cancelled Series)", () => {
  it("emits outward debit_note in CDNR/CDNUR, nets CN/DN in Table 12 HSN, and retains cancelled serials in Table 13", async () => {
    const table13Direct = buildGstr1DocIssueTable([
      {
        voucherType: "sales",
        voucherNumber: "INV-001",
        status: "posted",
        isCancelled: false,
      },
      {
        voucherType: "sales",
        voucherNumber: "INV-002",
        status: "cancelled",
        isCancelled: true,
      },
      {
        voucherType: "debit_note",
        voucherNumber: "DN-001",
        status: "posted",
        isCancelled: false,
      },
      {
        voucherType: "credit_note",
        voucherNumber: "CN-001",
        status: "posted",
        isCancelled: false,
      },
    ]);
    expect(table13Direct.doc_det).toHaveLength(3);
    const invSeries = table13Direct.doc_det.find((d) => d.doc_num === 1);
    expect(invSeries?.docs[0]).toMatchObject({
      from: "INV-001",
      to: "INV-002",
      totnum: 2,
      cancel: 1,
      net_issue: 1,
    });

    const mockedTx = {
      execute: async (query: SQL) => {
        const text = renderSqlText(query);
        if (text.includes("FROM company")) {
          return [{ gstin: "27SYNTH0000A1ZK", state_code: "27" }];
        }
        if (text.includes("FROM gst_document d")) {
          return [
            {
              voucher_number: "INV-001",
              document_type: "sales",
              document_date: "2026-04-05",
              party_gstin: "27AAAAA0000A1Z2",
              party_state_code: "27",
              place_of_supply: "Maharashtra",
              place_of_supply_state_code: "27",
              supply_type: "b2b",
              is_reverse_charge: false,
              grand_total: "11800.00",
              rate: "18.00",
              taxable_value: "10000.00",
              cgst: "900.00",
              sgst: "900.00",
              igst: "0.00",
              cess: "0.00",
            },
            {
              voucher_number: "CN-001",
              document_type: "credit_note",
              document_date: "2026-04-12",
              party_gstin: "27AAAAA0000A1Z2",
              party_state_code: "27",
              place_of_supply: "Maharashtra",
              place_of_supply_state_code: "27",
              supply_type: "b2b",
              is_reverse_charge: false,
              grand_total: "2360.00",
              rate: "18.00",
              taxable_value: "2000.00",
              cgst: "180.00",
              sgst: "180.00",
              igst: "0.00",
              cess: "0.00",
            },
            {
              voucher_number: "DN-001",
              document_type: "debit_note",
              document_date: "2026-04-18",
              party_gstin: "29SYNTH0000A1ZG",
              party_state_code: "29",
              place_of_supply: "Karnataka",
              place_of_supply_state_code: "29",
              supply_type: "b2b",
              is_reverse_charge: false,
              grand_total: "1180.00",
              rate: "18.00",
              taxable_value: "1000.00",
              cgst: "0.00",
              sgst: "0.00",
              igst: "180.00",
              cess: "0.00",
            },
            {
              // Unregistered large outward DN (> 2.5L inter-state) -> CDNUR
              voucher_number: "DN-002",
              document_type: "debit_note",
              document_date: "2026-04-20",
              party_gstin: null,
              party_state_code: "29",
              place_of_supply: "Karnataka",
              place_of_supply_state_code: "29",
              supply_type: "b2cl",
              is_reverse_charge: false,
              grand_total: "354000.00",
              rate: "18.00",
              taxable_value: "300000.00",
              cgst: "0.00",
              sgst: "0.00",
              igst: "54000.00",
              cess: "0.00",
            },
          ];
        }
        if (text.includes("FROM gst_document_line l")) {
          // Net HSN after sales +10000, CN -2000, DN +1000
          return [
            {
              hsn_sac: "8471",
              unit_symbol: "NOS",
              qty: "9",
              taxable: "9000.00",
              cgst: "720.00",
              sgst: "720.00",
              igst: "180.00",
              cess: "0.00",
            },
          ];
        }
        if (text.includes("FROM voucher v")) {
          return [
            {
              voucher_type: "sales",
              voucher_number: "INV-001",
              status: "posted",
              is_cancelled: false,
            },
            {
              voucher_type: "sales",
              voucher_number: "INV-002",
              status: "cancelled",
              is_cancelled: true,
            },
            {
              voucher_type: "credit_note",
              voucher_number: "CN-001",
              status: "posted",
              is_cancelled: false,
            },
            {
              voucher_type: "debit_note",
              voucher_number: "DN-001",
              status: "posted",
              is_cancelled: false,
            },
          ];
        }
        return [];
      },
    };

    const gstr1 = await generateGstr1PortalJson(
      mockedTx,
      SCOPE,
      "2026-04-01",
      "2026-04-30",
      emptySummary(),
    );

    expect(gstr1.b2b).toHaveLength(1);
    // CDNR holds registered CN (ntty: "C") AND outward DN (ntty: "D")
    const cdnrNotes = gstr1.cdnr.flatMap((c) => c.nt);
    expect(cdnrNotes).toHaveLength(2);
    expect(cdnrNotes.find((n) => n.nt_num === "CN-001")?.ntty).toBe("C");
    expect(cdnrNotes.find((n) => n.nt_num === "DN-001")?.ntty).toBe("D");

    // CDNUR holds unregistered B2CL outward DN (ntty: "D")
    expect(gstr1.cdnur.find((n) => n.nt_num === "DN-002")?.ntty).toBe("D");

    // Table 12 HSN reflects net sales - CN + DN taxable & taxes
    expect(gstr1.hsn.data[0]?.txval).toBe("9000.00");
    expect(gstr1.hsn.data[0]?.camt).toBe("720.00");
    expect(gstr1.hsn.data[0]?.samt).toBe("720.00");
    expect(gstr1.hsn.data[0]?.iamt).toBe("180.00");

    // Table 13 doc_issue retains cancelled serial INV-002
    const t13Inv = gstr1.doc_issue?.doc_det.find((d) => d.doc_num === 1);
    expect(t13Inv?.docs[0]?.cancel).toBe(1);
    expect(t13Inv?.docs[0]?.net_issue).toBe(1);
  });
});

describe("P1-10 S1-05 Shared Active-Voucher Predicate Consistency", () => {
  it("excludes cancelled, optional, post-dated, and memorandum vouchers uniformly across document & GL predicates", () => {
    const docSql = renderSqlText(activePostedVoucherSql("v"));
    const glSql = renderSqlText(glIncludedVoucherSql("v"));
    const dayBookSql = renderSqlText(dayBookIncludedVoucherSql(""));

    for (const rendered of [docSql, glSql, dayBookSql]) {
      expect(rendered).toContain("is_cancelled");
      expect(rendered).toContain("is_optional");
      expect(rendered).toContain("is_post_dated");
      expect(rendered).toContain("<> 'memorandum'");
    }

    expect(docSql).toContain("v.status = 'posted'");
    expect(glSql).toContain("v.status IN ('posted', 'reversed', 'amended')");
    expect(dayBookSql).toContain(
      "status IN ('draft', 'posted', 'reversed', 'amended')",
    );
  });
});
