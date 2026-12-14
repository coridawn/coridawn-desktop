import { beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import type { IsoDate, Period, ReportScope } from "@coridawn/contracts";
import { calculateGstinChecksum } from "@coridawn/tax";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { ENTRY_FLOWS, buildFlowLines } from "../transactions/flows";
import { createTransactionService } from "../transactions/index";
import { computeDocument } from "../transactions/document-engine";
import {
  buildNicEInvoicePayload,
  createGstService,
  reconcileGstr2bJson,
} from "../gst/index";
import { createChargeService } from "../charges/index";

const client = createSql();
const txService = createTransactionService();
const gstService = createGstService();
const chargeService = createChargeService();

const userId = "wave1c_gst_tester";
const stamp = Date.now();
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

function makeGstin(state: string, pan: string, entity = "1"): string {
  const base = `${state}${pan}${entity}Z`;
  return base + calculateGstinChecksum(base);
}

let companyId = "";
let scope: ReportScope;
let accByName: Record<string, string>;
let rate18Id = "";
let rate5Id = "";
let itemKgId = "";
let ineligibleItemId = "";

beforeAll(async () => {
  const created = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, gstin, state_code, gst_registration_type)
    VALUES (${`Wave1C Statutory ${stamp}`}, ${userId}, '2026-04-01', ${makeGstin("27", "AABCU1234F")}, '27', 'regular')
    RETURNING id
  `) as { id: string }[];
  companyId = created[0]!.id;
  scope = { companyId, userId, period };

  await withTenantTx(client, companyId, userId, (tx) =>
    seedCompanyMasters({ tx, companyId }),
  );
  await client`
    INSERT INTO membership (company_id, user_id, role, is_active)
    VALUES (${companyId}::uuid, ${userId}, 'owner', true)
  `;

  await txService.createParty(scope, {
    name: "B2B MH Buyer",
    partyType: "debtor",
    gstin: makeGstin("27", "AABCA1111B"),
    stateCode: "27",
  });
  await txService.createParty(scope, {
    name: "Inter KA Unreg Buyer",
    partyType: "debtor",
    stateCode: "29",
  });
  await txService.createParty(scope, {
    name: "Export Foreign Buyer",
    partyType: "debtor",
    stateCode: "97",
  });
  await txService.createParty(scope, {
    name: "KA Regular Supplier",
    partyType: "creditor",
    gstin: makeGstin("29", "AABCS2222C"),
    stateCode: "29",
    pan: "AABCS2222C",
    gstRegistrationType: "regular",
  });
  await txService.createParty(scope, {
    name: "Comp Supplier MH",
    partyType: "creditor",
    gstin: makeGstin("27", "AABCP3333D"),
    stateCode: "27",
    gstRegistrationType: "composition",
  });

  const list = await txService.listAccounts(scope);
  accByName = Object.fromEntries(list.map((a) => [a.name, a.id]));

  const rates = await gstService.listRates(scope);
  const r18 = rates.find((r) => new Decimal(r.rate).eq(18));
  if (r18) {
    rate18Id = r18.id;
  } else {
    const added = await gstService.addRate(scope, {
      label: "GST 18%",
      rate: "18.00",
      cess: "0.00",
      hsnSac: "7208",
      sourceUrl: "https://cbic-gst.gov.in/",
      effectiveFrom: "2026-04-01",
    });
    rate18Id = added.id;
  }
  await gstService.markVerified(scope, rate18Id, true);

  const r5 = await gstService.addRate(scope, {
    label: "GST 5%",
    rate: "5.00",
    cess: "0.00",
    hsnSac: "9965",
    sourceUrl: "https://cbic-gst.gov.in/",
    effectiveFrom: "2026-04-01",
  });
  rate5Id = r5.id;
  await gstService.markVerified(scope, rate5Id, true);

  const insertedItems = await client<{ id: string }[]>`
    INSERT INTO stock_item (company_id, name, item_type, base_unit, hsn_sac, gst_rate, itc_eligibility)
    VALUES
      (${companyId}::uuid, 'Steel Plate', 'stock', 'Kg', '7208', 18.00, 'eligible'),
      (${companyId}::uuid, 'Executive Car Hire', 'stock', 'Nos', '8703', 18.00, 'ineligible')
    RETURNING id
  `;
  itemKgId = insertedItems[0]!.id;
  ineligibleItemId = insertedItems[1]!.id;
});

describe("Wave 1C: GST Statutory, TDS/TCS Credit/Debit Note, RCM, GSTR-1/2B/3B & e-Invoice Regressions", () => {
  it("balances Credit Note & Debit Note with TDS & TCS without 2x tax imbalance", async () => {
    const saleReturnFlow = ENTRY_FLOWS.find((f) => f.id === "sale-return")!;
    const cn = await txService.postFlow(scope, {
      flow: saleReturnFlow,
      partyAccountId: accByName["B2B MH Buyer"]!,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-10" as IsoDate,
      narration: "Credit note with TDS & TCS",
      reference: "CN-101",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "cn1",
          accountId: accByName["Sales Account"]!,
          description: "Returned Steel",
          quantity: "2",
          rate: "5000.00",
          discount: "0.00",
          stockItemId: itemKgId,
          sacCode: "7208",
          taxRateId: rate18Id,
        },
      ],
      tds: { sectionCode: "194C_OTH", partyPan: "AABCA1111B" }, // 2% of 10000 = 200.00
      tcs: { sectionCode: "206C_SCRAP", partyPan: "AABCA1111B" }, // 1% of 11800 = 118.00
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const lines = await client<
      { name: string; debit: string; credit: string }[]
    >`
      SELECT a.name, vl.debit::text, vl.credit::text
      FROM voucher_line vl
      JOIN account a ON a.id = vl.account_id
      WHERE vl.voucher_id = ${cn.voucherId}::uuid
    `;
    let dr = new Decimal(0);
    let cr = new Decimal(0);
    for (const l of lines) {
      dr = dr.plus(l.debit);
      cr = cr.plus(l.credit);
    }
    expect(dr.toFixed(2)).toBe(cr.toFixed(2));
    expect(lines.find((l) => l.name === "TDS Receivable")?.credit).toBe(
      "200.00",
    );
    expect(lines.find((l) => l.name === "TCS Payable")?.debit).toBe("118.00");

    const prFlow = ENTRY_FLOWS.find((f) => f.id === "purchase-return")!;
    const dn = await txService.postFlow(scope, {
      flow: prFlow,
      partyAccountId: accByName["KA Regular Supplier"]!,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-11" as IsoDate,
      narration: "Debit note with TDS & TCS",
      reference: "DN-101",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "dn1",
          accountId: accByName["Purchase Account"]!,
          description: "Returned Raw",
          quantity: "1",
          rate: "10000.00",
          discount: "0.00",
          stockItemId: itemKgId,
          sacCode: "7208",
          taxRateId: rate18Id,
        },
      ],
      tds: { sectionCode: "194C_OTH" },
      tcs: { sectionCode: "206C_SCRAP" },
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });
    const dnLines = await client<
      { name: string; debit: string; credit: string }[]
    >`
      SELECT a.name, vl.debit::text, vl.credit::text
      FROM voucher_line vl
      JOIN account a ON a.id = vl.account_id
      WHERE vl.voucher_id = ${dn.voucherId}::uuid
    `;
    let dnDr = new Decimal(0);
    let dnCr = new Decimal(0);
    for (const l of dnLines) {
      dnDr = dnDr.plus(l.debit);
      dnCr = dnCr.plus(l.credit);
    }
    expect(dnDr.toFixed(2)).toBe(dnCr.toFixed(2));
    expect(dnLines.find((l) => l.name === "TDS Payable")?.debit).toBe("200.00");
    expect(dnLines.find((l) => l.name === "TCS Receivable")?.credit).toBe(
      "118.00",
    );

    const reg = await chargeService.listTdsTcsRegister(scope, {
      from: "2026-04-01",
      to: "2026-04-30",
    });
    expect(new Decimal(reg.totals.tdsReceivable).toFixed(2)).toBe("-200.00");
    expect(new Decimal(reg.totals.tcsPayable).toFixed(2)).toBe("-118.00");
  });

  it("blocks RCM purchase if RCM Payable ledger is missing and rejects unmapped/missing-state tax requests", async () => {
    const purchaseFlow = ENTRY_FLOWS.find((f) => f.id === "purchase")!;
    expect(() =>
      buildFlowLines({
        flow: purchaseFlow,
        accounts: {
          partyAccountId: "acc-supp",
          partyName: "GTA Vendor",
          cashAccountId: "",
          cashAccountName: "",
          toAccountId: "",
          toAccountName: "",
          names: {
            "acc-supp": "GTA Vendor",
            "acc-pur": "Purchase Account",
            "acc-cgst-in": "Input CGST",
            "acc-sgst-in": "Input SGST",
          },
        },
        items: [
          {
            key: "i1",
            accountId: "acc-pur",
            description: "GTA Service",
            quantity: "1",
            rate: "1000.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: null,
          },
        ],
        tax: [
          {
            taxRateId: "cgst",
            accountName: "Input CGST",
            amount: "25.00",
            ratePercent: "2.5",
          },
          {
            taxRateId: "sgst",
            accountName: "Input SGST",
            amount: "25.00",
            ratePercent: "2.5",
          },
        ],
        isReverseCharge: true,
        rcmPayableAccountId: null,
        journal: [],
        amount: "0.00",
        billName: "GTA-MISS-RCM",
        dueDate: null,
        creditPeriodDays: null,
        allocations: [],
        narration: null,
      }),
    ).toThrow(/RCM Payable/i);

    // Substring collision / unmapped tax ledger MUST throw rather than drop or match wrong ledger
    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    expect(() =>
      buildFlowLines({
        flow: saleFlow,
        accounts: {
          partyAccountId: "acc-cust",
          partyName: "Buyer",
          cashAccountId: "",
          cashAccountName: "",
          toAccountId: "",
          toAccountName: "",
          names: {
            "acc-cust": "Buyer",
            "acc-sales": "Sales Account",
            "acc-cgst-partial": "CGST", // must NOT match "Output CGST"
          },
        },
        items: [
          {
            key: "s1",
            accountId: "acc-sales",
            description: "Item",
            quantity: "1",
            rate: "100.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: null,
          },
        ],
        tax: [
          {
            taxRateId: "cgst",
            accountName: "Output CGST",
            amount: "9.00",
            ratePercent: "9",
          },
        ],
        journal: [],
        amount: "0.00",
        billName: "SUBSTR-1",
        dueDate: null,
        creditPeriodDays: null,
        allocations: [],
        narration: null,
      }),
    ).toThrow(/Output CGST/i);

    // Company without state_code & gstin rejects taxed sale and GSTR-1 export (no silent "27" fallback)
    const noState = (await client`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date)
      VALUES (${`NoStateCo ${stamp}`}, ${userId}, '2026-04-01')
      RETURNING id
    `) as { id: string }[];
    const noStateId = noState[0]!.id;
    const noStateScope: ReportScope = { companyId: noStateId, userId, period };
    await withTenantTx(client, noStateId, userId, (tx) =>
      seedCompanyMasters({ tx, companyId: noStateId }),
    );
    await txService.createParty(noStateScope, {
      name: "MH Buyer",
      partyType: "debtor",
      stateCode: "27",
    });
    const noStateRate = await gstService.addRate(noStateScope, {
      label: "GST 18%",
      rate: "18.00",
      cess: "0.00",
      hsnSac: "8413",
      sourceUrl: "https://cbic-gst.gov.in/",
      effectiveFrom: "2026-04-01",
    });
    await gstService.markVerified(noStateScope, noStateRate.id, true);
    const nsAccs = await txService.listAccounts(noStateScope);
    const nsMap = Object.fromEntries(nsAccs.map((a) => [a.name, a.id]));

    await expect(
      txService.postFlow(noStateScope, {
        flow: saleFlow,
        partyAccountId: nsMap["MH Buyer"]!,
        cashAccountId: "",
        toAccountId: "",
        date: "2026-04-12" as IsoDate,
        narration: null,
        reference: "NS-1",
        dueDate: null,
        creditPeriodDays: null,
        items: [
          {
            key: "i1",
            accountId: nsMap["Sales Account"]!,
            description: "Taxed Item",
            quantity: "1",
            rate: "1000.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: noStateRate.id,
          },
        ],
        journal: [],
        amount: "0.00",
        allocations: [],
        stock: [],
      }),
    ).rejects.toThrow(/state is missing/i);

    await expect(
      gstService.exportGstr1Json(noStateScope, "2026-04-01", "2026-04-30"),
    ).rejects.toThrow(/state code or GSTIN is required/i);
  });

  it("excludes cancelled vouchers from GST Summary/GSTR-1/3B and emits B2CL, EXP, CDNR, UQC/qty & Sec 17(5) blocked ITC", async () => {
    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const purchaseFlow = ENTRY_FLOWS.find((f) => f.id === "purchase")!;

    // 1. Cancelled invoice MUST be excluded from GSTR-1/3B/Summary
    const toCancel = await txService.postFlow(scope, {
      flow: saleFlow,
      partyAccountId: accByName["B2B MH Buyer"]!,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-12" as IsoDate,
      narration: null,
      reference: "INV-CANCEL-1",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "c1",
          accountId: accByName["Sales Account"]!,
          description: "Cancelled Sale",
          quantity: "1",
          rate: "50000.00",
          discount: "0.00",
          stockItemId: itemKgId,
          sacCode: "7208",
          taxRateId: rate18Id,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });
    await client`
      UPDATE voucher SET is_cancelled = true WHERE id = ${toCancel.voucherId}::uuid
    `;

    // 2. B2B intra-state invoice with 2 lines at same 18% rate -> deduplicated into 1 itms row, RCM = N
    await txService.postFlow(scope, {
      flow: saleFlow,
      partyAccountId: accByName["B2B MH Buyer"]!,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-14" as IsoDate,
      narration: null,
      reference: "INV-B2B-2L",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "s1",
          accountId: accByName["Sales Account"]!,
          description: "Steel Plate 1",
          quantity: "3",
          rate: "1000.00",
          discount: "0.00",
          stockItemId: itemKgId,
          sacCode: "7208",
          taxRateId: rate18Id,
        },
        {
          key: "s2",
          accountId: accByName["Sales Account"]!,
          description: "Steel Plate 2",
          quantity: "2",
          rate: "1000.00",
          discount: "0.00",
          stockItemId: itemKgId,
          sacCode: "7208",
          taxRateId: rate18Id,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    // 3. B2CL inter-state unregistered > 1,00,000
    await txService.postFlow(scope, {
      flow: saleFlow,
      partyAccountId: accByName["Inter KA Unreg Buyer"]!,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-15" as IsoDate,
      narration: null,
      reference: "INV-B2CL-1",
      dueDate: null,
      creditPeriodDays: null,
      placeOfSupplyStateCode: "29",
      items: [
        {
          key: "b1",
          accountId: accByName["Sales Account"]!,
          description: "Large Steel Order",
          quantity: "1",
          rate: "120000.00",
          discount: "0.00",
          stockItemId: itemKgId,
          sacCode: "7208",
          taxRateId: rate18Id,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    // 4. Export under LUT (export_wop -> 0% tax, inter-state exp WOPAY & GSTR-3B osup_zero)
    await txService.postFlow(scope, {
      flow: saleFlow,
      partyAccountId: accByName["Export Foreign Buyer"]!,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-16" as IsoDate,
      narration: null,
      reference: "EXP-LUT-1",
      dueDate: null,
      creditPeriodDays: null,
      supplyType: "export_wop",
      items: [
        {
          key: "e1",
          accountId: accByName["Sales Account"]!,
          description: "Export Plates",
          quantity: "10",
          rate: "2000.00",
          discount: "0.00",
          stockItemId: itemKgId,
          sacCode: "7208",
          taxRateId: rate18Id,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    // 5. Blocked ITC Sec. 17(5) purchase (Executive Car Hire ineligible)
    await txService.postFlow(scope, {
      flow: purchaseFlow,
      partyAccountId: accByName["KA Regular Supplier"]!,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-17" as IsoDate,
      narration: null,
      reference: "BILL-BLK-1",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "p1",
          accountId: accByName["Purchase Account"]!,
          description: "Executive Car Hire",
          quantity: "1",
          rate: "10000.00",
          discount: "0.00",
          stockItemId: ineligibleItemId,
          taxRateId: rate18Id,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    // 6. Purchase from Composition Supplier -> 0% forward ITC
    await txService.postFlow(scope, {
      flow: purchaseFlow,
      partyAccountId: accByName["Comp Supplier MH"]!,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-18" as IsoDate,
      narration: null,
      reference: "BILL-COMP-1",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "pc1",
          accountId: accByName["Purchase Account"]!,
          description: "Comp Goods",
          quantity: "1",
          rate: "4000.00",
          discount: "0.00",
          stockItemId: itemKgId,
          taxRateId: rate18Id,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const gstr1 = await gstService.exportGstr1Json(
      scope,
      "2026-04-01",
      "2026-04-30",
    );
    const allB2bInums = gstr1.b2b.flatMap((c) => c.inv.map((i) => i.inum));
    expect(allB2bInums).not.toContain("INV-CANCEL-1");
    expect(gstr1.b2b[0]!.inv[0]!.itms).toHaveLength(1); // deduplicated per rate
    expect(gstr1.b2b[0]!.inv[0]!.itms[0]!.itm_det.txval).toBe("5000.00");
    expect(gstr1.b2cl).toHaveLength(1);
    expect(gstr1.b2cl[0]!.pos).toBe("29");
    expect(gstr1.exp).toHaveLength(1);
    expect(gstr1.exp[0]!.exp_typ).toBe("WOPAY");
    expect(gstr1.cdnr).toHaveLength(1);
    const hsnKg = gstr1.hsn.data.find((h) => h.hsn_sc === "7208");
    expect(hsnKg?.uqc).toBe("KGS");
    expect(Number(hsnKg?.qty)).toBeGreaterThan(0);

    const gstr3b = await gstService.exportGstr3bJson(
      scope,
      "2026-04-01",
      "2026-04-30",
    );
    expect(gstr3b.sup_details.osup_zero.txval).toBe("20000.00");
    // Sec 17(5) blocked 1800 IGST on ineligible purchase subtracted from OTH
    const inelg = gstr3b.itc_elg.itc_inelg?.find((r) => r.ty === "RUL");
    expect(inelg?.iamt).toBe("1800.00");
  });

  it("scopes GSTR-2B reconciliation to return period, ignores TDS/TCS ledgers, parses CDNR & stores real IGST/CGST/SGST splits", async () => {
    const supplierGstin = makeGstin("29", "AABCS2222C");
    const purchaseFlow = ENTRY_FLOWS.find((f) => f.id === "purchase")!;

    await txService.postFlow(scope, {
      flow: purchaseFlow,
      partyAccountId: accByName["KA Regular Supplier"]!,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-19" as IsoDate,
      narration: "Eligible purchase with TDS",
      reference: "SUP-2B-APR",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "p2b1",
          accountId: accByName["Purchase Account"]!,
          description: "Plates",
          quantity: "1",
          rate: "10000.00",
          discount: "0.00",
          stockItemId: itemKgId,
          taxRateId: rate18Id,
        },
      ],
      tds: { sectionCode: "194C_OTH" }, // MUST NOT pollute books_tax_total!
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    // Different month purchase (May) should NOT appear in 2026-04 run
    await txService.postFlow(scope, {
      flow: purchaseFlow,
      partyAccountId: accByName["KA Regular Supplier"]!,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-05-05" as IsoDate,
      narration: "Next month purchase",
      reference: "SUP-2B-MAY",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "p2b2",
          accountId: accByName["Purchase Account"]!,
          description: "Next Month",
          quantity: "1",
          rate: "5000.00",
          discount: "0.00",
          stockItemId: itemKgId,
          taxRateId: rate18Id,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const gstr2bJson = JSON.stringify({
      data: {
        docdata: {
          b2b: [
            {
              ctin: supplierGstin,
              trdnm: "KA Regular Supplier",
              inv: [
                {
                  inum: "SUP-2B-APR",
                  dt: "19-04-2026",
                  txval: 10000,
                  igst: 1800,
                  cgst: 0,
                  sgst: 0,
                },
              ],
            },
          ],
          cdnr: [
            {
              ctin: supplierGstin,
              trdnm: "KA Regular Supplier",
              nt: [
                {
                  ntnum: "DN-101",
                  ntty: "D",
                  dt: "11-04-2026",
                  txval: 10000,
                  igst: 1800,
                  cgst: 0,
                  sgst: 0,
                },
              ],
            },
          ],
        },
      },
    });

    const recon = await reconcileGstr2bJson(scope, {
      returnPeriod: "042026",
      fileName: "apr26-2b.json",
      rawJson: gstr2bJson,
    });
    expect(
      recon.lines.find((l) => l.invoiceNo === "SUP-2B-APR")?.matchStatus,
    ).toBe("matched");
    expect(recon.lines.some((l) => l.invoiceNo === "SUP-2B-MAY")).toBe(false);
    expect(recon.lines.some((l) => l.docType === "CDNR")).toBe(true);

    const savedRows = await client<
      { invoice_no: string; igst: string; doc_type: string }[]
    >`
      SELECT invoice_no, igst::text, doc_type
      FROM gstr2b_reconciliation_line
      WHERE run_id = ${recon.runId}::uuid
    `;
    const aprRow = savedRows.find((r) => r.invoice_no === "SUP-2B-APR");
    expect(Number(aprRow?.igst)).toBe(1800);
    expect(aprRow?.doc_type).toBe("B2B");
  });

  it("blocks missing HSN in buildNicEInvoicePayload instead of inventing '9983' and requires state code", () => {
    expect(() =>
      buildNicEInvoicePayload({
        companyId,
        voucherId: "00000000-0000-4000-8000-000000000101",
        invoiceNumber: "INV-01",
        documentType: "sales",
        date: "2026-04-15",
        seller: {
          legalName: "Seller",
          gstin: makeGstin("27", "AABCU1234F"),
          stateCode: "27",
        },
        buyer: {
          name: "Buyer",
          gstin: makeGstin("27", "AABCA1111B"),
          stateCode: "27",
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
          {
            description: "No HSN Item",
            hsnSac: null,
            rate: "18.00",
            taxable: "1000.00",
            quantity: "1",
          },
        ],
      }),
    ).toThrow(/HSN\/SAC/i);

    const previewPurchase = computeDocument({
      documentType: "purchase",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      isReverseCharge: true,
      charges: "100.00",
      lines: [
        {
          key: "l1",
          description: "Freight",
          qty: "1",
          rate: "1000.00",
          taxRatePct: "5.00",
        },
      ],
    });
    expect(previewPurchase.totals.totalTax).toBe("50.00");
    expect(previewPurchase.totals.grandTotal).toBe("1100.00");
    let dr = new Decimal(0);
    let cr = new Decimal(0);
    for (const j of previewPurchase.journal) {
      dr = dr.plus(j.debit);
      cr = cr.plus(j.credit);
    }
    expect(dr.toFixed(2)).toBe(cr.toFixed(2));
  });
});
