import { describe, expect, it } from "vitest";
import {
  computeTdsOrTcs,
  evaluateMsme43BhBills,
  evaluateSec34CreditNoteDeadline,
  findTdsTcsRule,
  resolveStatutoryRegimeForDate,
  validateCreditDebitNoteLinks,
} from "../index";

describe("P1-10 DEC-01 TDS/TCS Golden Vectors", () => {
  it("applies 194C_OTH cumulative FY aggregate catching up prior untaxed bills when crossing Rs 1,00,000", () => {
    const bill1 = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194C_OTH",
      date: "2026-04-10",
      baseAmount: "25000.00",
      partyPan: "SYNTH0000A",
      cumulativeFyPaid: "0.00",
      priorFyTaxDeducted: "0.00",
    });
    expect(bill1.thresholdCrossed).toBe(false);
    expect(bill1.taxAmount).toBe("0.00");

    const bill2 = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194C_OTH",
      date: "2026-05-10",
      baseAmount: "25000.00",
      partyPan: "SYNTH0000A",
      cumulativeFyPaid: "25000.00",
      priorFyTaxDeducted: "0.00",
    });
    expect(bill2.thresholdCrossed).toBe(false);
    expect(bill2.taxAmount).toBe("0.00");

    const bill3 = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194C_OTH",
      date: "2026-06-10",
      baseAmount: "25000.00",
      partyPan: "SYNTH0000A",
      cumulativeFyPaid: "50000.00",
      priorFyTaxDeducted: "0.00",
    });
    expect(bill3.thresholdCrossed).toBe(false);
    expect(bill3.taxAmount).toBe("0.00");

    // 4th bill crosses Rs 1,00,000 annual aggregate (75,000 + 26,000 = 1,01,000) -> 2% on entire 1,01,000 = 2,020.00
    const bill4 = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194C_OTH",
      date: "2026-07-10",
      baseAmount: "26000.00",
      partyPan: "SYNTH0000A",
      cumulativeFyPaid: "75000.00",
      priorFyTaxDeducted: "0.00",
    });
    expect(bill4.thresholdCrossed).toBe(true);
    expect(bill4.taxableBase).toBe("101000.00");
    expect(bill4.taxAmount).toBe("2020.00");

    // 5th bill after aggregate crossed deducts only on current 20,000 -> 400.00
    const bill5 = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194C_OTH",
      date: "2026-08-10",
      baseAmount: "20000.00",
      partyPan: "SYNTH0000A",
      cumulativeFyPaid: "101000.00",
      priorFyTaxDeducted: "2020.00",
    });
    expect(bill5.thresholdCrossed).toBe(true);
    expect(bill5.taxableBase).toBe("20000.00");
    expect(bill5.taxAmount).toBe("400.00");
  });

  it("enforces 194I_LB Rs 50,000 per-month threshold (49,999 vs 50,000 vs 50,001 & split monthly bills)", () => {
    const r49999 = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194I_LB",
      date: "2026-05-05",
      baseAmount: "49999.00",
      partyPan: "SYNTH0000B",
      cumulativeMonthPaid: "0.00",
      priorMonthTaxDeducted: "0.00",
    });
    expect(r49999.thresholdCrossed).toBe(false);
    expect(r49999.taxAmount).toBe("0.00");

    // Exactly 50,000 does NOT exceed Rs 50,000/month
    const r50000 = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194I_LB",
      date: "2026-05-05",
      baseAmount: "50000.00",
      partyPan: "SYNTH0000B",
      cumulativeMonthPaid: "0.00",
      priorMonthTaxDeducted: "0.00",
    });
    expect(r50000.thresholdCrossed).toBe(false);
    expect(r50000.taxAmount).toBe("0.00");

    // 50,001 exceeds Rs 50,000 -> 10% on 50,001 = 5,000.10
    const r50001 = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194I_LB",
      date: "2026-05-05",
      baseAmount: "50001.00",
      partyPan: "SYNTH0000B",
      cumulativeMonthPaid: "0.00",
      priorMonthTaxDeducted: "0.00",
    });
    expect(r50001.thresholdCrossed).toBe(true);
    expect(r50001.taxAmount).toBe("5000.10");

    // Same-month split: 25,000 + 26,000 = 51,000 > 50,000 -> catches up 10% on 51,000 = 5,100.00
    const rSplit2 = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194I_LB",
      date: "2026-05-20",
      baseAmount: "26000.00",
      partyPan: "SYNTH0000B",
      cumulativeMonthPaid: "25000.00",
      priorMonthTaxDeducted: "0.00",
    });
    expect(rSplit2.thresholdCrossed).toBe(true);
    expect(rSplit2.taxableBase).toBe("51000.00");
    expect(rSplit2.taxAmount).toBe("5100.00");
  });

  it("enforces 194Q Rs 50L excess-only deduction and > Rs 10 Cr prior-FY turnover gate", () => {
    const belowTurnover = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194Q",
      date: "2026-06-01",
      baseAmount: "6000000.00",
      partyPan: "SYNTH0000C",
      payerPriorFyTurnover: "100000000.00", // exactly Rs 10 Cr (does not exceed Rs 10 Cr)
    });
    expect(belowTurnover.taxAmount).toBe("0.00");
    expect(belowTurnover.exemptReason).toBe("turnover_below_194q_gate");

    const at50L = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194Q",
      date: "2026-06-01",
      baseAmount: "5000000.00",
      partyPan: "SYNTH0000C",
      payerPriorFyTurnover: "150000000.00",
      cumulativeFyPaid: "0.00",
    });
    expect(at50L.thresholdCrossed).toBe(false);
    expect(at50L.taxAmount).toBe("0.00");

    // Rs 60L total purchase when prior FY turnover = Rs 15 Cr -> 0.1% on Rs 10L excess = Rs 1,000.00
    const at60L = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194Q",
      date: "2026-06-15",
      baseAmount: "1000000.00",
      partyPan: "SYNTH0000C",
      payerPriorFyTurnover: "150000000.00",
      cumulativeFyPaid: "5000000.00",
    });
    expect(at60L.thresholdCrossed).toBe(true);
    expect(at60L.taxableBase).toBe("1000000.00");
    expect(at60L.ratePercent).toBe("0.10");
    expect(at60L.taxAmount).toBe("1000.00");
  });

  it("supports 194T (Rs 20k), 194A tiers, no-PAN 20%/5%, Sec 197 LDC (0.5% with cap), and small-payer exemption", () => {
    // 194T at Rs 20,000 vs Rs 21,000
    expect(
      computeTdsOrTcs({
        kind: "tds",
        sectionCode: "194T",
        date: "2026-06-01",
        baseAmount: "20000.00",
        partyPan: "SYNTH0000D",
      }).taxAmount,
    ).toBe("0.00");
    expect(
      computeTdsOrTcs({
        kind: "tds",
        sectionCode: "194T",
        date: "2026-06-01",
        baseAmount: "21000.00",
        partyPan: "SYNTH0000D",
      }).taxAmount,
    ).toBe("2100.00");

    // 194A bank (50k), senior (100k), non-bank (10k)
    expect(
      computeTdsOrTcs({
        kind: "tds",
        sectionCode: "194A_BANK",
        date: "2026-06-01",
        baseAmount: "50000.00",
        partyPan: "SYNTH0000E",
      }).taxAmount,
    ).toBe("0.00");
    expect(
      computeTdsOrTcs({
        kind: "tds",
        sectionCode: "194A_SENIOR",
        date: "2026-06-01",
        baseAmount: "100000.00",
        partyPan: "SYNTH0000E",
      }).taxAmount,
    ).toBe("0.00");
    expect(
      computeTdsOrTcs({
        kind: "tds",
        sectionCode: "194A",
        date: "2026-06-01",
        baseAmount: "12000.00",
        partyPan: "SYNTH0000E",
      }).taxAmount,
    ).toBe("1200.00");

    // No PAN -> 20% on 194J_PROF
    const noPan = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194J_PROF",
      date: "2026-06-01",
      baseAmount: "60000.00",
      partyPan: null,
    });
    expect(noPan.panMissing).toBe(true);
    expect(noPan.ratePercent).toBe("20.00");
    expect(noPan.taxAmount).toBe("12000.00");

    // Sec. 197 LDC at 0.50% with remaining cap split (1,00,000 covered @ 0.5%, 50,000 @ normal 10%)
    const ldcFull = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194J_PROF",
      date: "2026-06-01",
      baseAmount: "100000.00",
      partyPan: "SYNTH0000F",
      sec197Certificate: {
        certificateNumber: "LDC-2026-001",
        lowerRatePercent: "0.50",
        maxAmount: "500000.00",
        utilizedAmount: "0.00",
        validFrom: "2026-04-01",
        validTo: "2027-03-31",
      },
    });
    expect(ldcFull.sec197Applied).toBe(true);
    expect(ldcFull.sec197CertificateNo).toBe("LDC-2026-001");
    expect(ldcFull.ratePercent).toBe("0.50");
    expect(ldcFull.taxAmount).toBe("500.00");

    const ldcPartialCap = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194J_PROF",
      date: "2026-06-15",
      baseAmount: "150000.00",
      partyPan: "SYNTH0000F",
      cumulativeFyPaid: "100000.00",
      priorFyTaxDeducted: "500.00",
      sec197Certificate: {
        certificateNumber: "LDC-2026-001",
        lowerRatePercent: "0.50",
        maxAmount: "200000.00",
        utilizedAmount: "100000.00", // 100k left -> 50k excess taxed at 10% = 500 + 5000 = 5500
        validFrom: "2026-04-01",
        validTo: "2027-03-31",
      },
    });
    expect(ldcPartialCap.taxAmount).toBe("5500.00");

    // Small-payer Individual/HUF exemption applies to 194C/H/I/J/A, NOT to 194IB/194M
    expect(
      computeTdsOrTcs({
        kind: "tds",
        sectionCode: "194C_OTH",
        date: "2026-06-01",
        baseAmount: "50000.00",
        partyPan: "SYNTH0000G",
        smallPayerExempt: true,
      }).taxAmount,
    ).toBe("0.00");
    expect(
      computeTdsOrTcs({
        kind: "tds",
        sectionCode: "194IB",
        date: "2026-06-01",
        baseAmount: "60000.00",
        partyPan: "SYNTH0000G",
        smallPayerExempt: true,
      }).taxAmount,
    ).toBe("1200.00");
    expect(
      computeTdsOrTcs({
        kind: "tds",
        sectionCode: "194M",
        date: "2026-06-01",
        baseAmount: "5500000.00",
        partyPan: "SYNTH0000G",
        smallPayerExempt: true,
      }).taxAmount,
    ).toBe("110000.00");

    // 206C(1H) omitted w.e.f. 2025-04-01
    const withdrawnTcs = computeTdsOrTcs({
      kind: "tcs",
      sectionCode: "206C_1H",
      date: "2026-06-01",
      baseAmount: "7000000.00",
      partyPan: "SYNTH0000H",
    });
    expect(withdrawnTcs.exemptReason).toBe("section_withdrawn");
    expect(withdrawnTcs.taxAmount).toBe("0.00");
  });

  it("switches statutory references across 2026-03-31 (ITA 1961) vs 2026-04-01 (ITA 2025) with identical rupee tax amounts", () => {
    expect(resolveStatutoryRegimeForDate("2026-03-31")).toBe("ita1961");
    expect(resolveStatutoryRegimeForDate("2026-04-01")).toBe("ita2025");

    const pre = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194J_PROF",
      date: "2026-03-31",
      baseAmount: "100000.00",
      partyPan: "SYNTH0000J",
    });
    const post = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194J_PROF",
      date: "2026-04-01",
      baseAmount: "100000.00",
      partyPan: "SYNTH0000J",
    });

    expect(pre.regime).toBe("ita1961");
    expect(pre.statutoryRef).toContain("ITA 1961");
    expect(post.regime).toBe("ita2025");
    expect(post.statutoryRef).toContain("Sec. 393");
    expect(post.statutoryRef).toContain("ITA 2025");
    expect(pre.taxAmount).toBe("10000.00");
    expect(post.taxAmount).toBe(pre.taxAmount);
    expect(findTdsTcsRule("194T", "2026-04-01")?.paymentCode).toBeNull();
    expect(findTdsTcsRule("194T", "2026-04-01")?.verificationStatus).toBe(
      "pending-source",
    );
  });
});

describe("P1-10 DEC-06 Credit Note Sec. 34(2) & Linking, DEC-11 MSME 43B(h)", () => {
  it("validates CN/DN linking and marks post-deadline credit notes commercial_only (while keeping debit notes gst_adjusted)", () => {
    const missingLink = validateCreditDebitNoteLinks({
      voucherType: "credit_note",
      noteDate: "2026-09-01",
      originalInvoices: [],
      reasonCode: "sales_return",
    });
    expect(missingLink.ok).toBe(false);

    const earlyConsolidated = validateCreditDebitNoteLinks({
      voucherType: "credit_note",
      noteDate: "2026-10-31",
      originalInvoices: [],
      reasonCode: "consolidated_post_sale_discount",
    });
    expect(earlyConsolidated.ok).toBe(false);

    const novConsolidated = validateCreditDebitNoteLinks({
      voucherType: "credit_note",
      noteDate: "2026-11-01",
      originalInvoices: [],
      reasonCode: "consolidated_post_sale_discount",
    });
    expect(novConsolidated.ok).toBe(true);
    expect(novConsolidated.recipientMustReverseItc).toBe(true);

    // FY 2025-26 invoice (2025-10-15) -> Sec. 34(2) deadline = 2026-11-30
    const onDeadline = evaluateSec34CreditNoteDeadline({
      voucherType: "credit_note",
      noteDate: "2026-11-30",
      originalInvoiceDates: ["2025-10-15"],
      reasonCode: "sales_return",
    });
    expect(onDeadline.treatment).toBe("gst_adjusted");

    const afterDeadline = evaluateSec34CreditNoteDeadline({
      voucherType: "credit_note",
      noteDate: "2026-12-01",
      originalInvoiceDates: ["2025-10-15"],
      reasonCode: "sales_return",
    });
    expect(afterDeadline.treatment).toBe("commercial_only");
    expect(afterDeadline.effectiveDeadline).toBe("2026-11-30");

    // Earlier GSTR-9 filing date pulls deadline earlier
    const gstr9Early = evaluateSec34CreditNoteDeadline({
      voucherType: "credit_note",
      noteDate: "2026-09-20",
      originalInvoiceDates: ["2025-10-15"],
      gstr9FilingDate: "2026-09-15",
      reasonCode: "sales_return",
    });
    expect(gstr9Early.effectiveDeadline).toBe("2026-09-15");
    expect(gstr9Early.treatment).toBe("commercial_only");

    // Debit notes have no Sec. 34(2) time limit
    const lateDebitNote = evaluateSec34CreditNoteDeadline({
      voucherType: "debit_note",
      noteDate: "2027-02-01",
      originalInvoiceDates: ["2025-10-15"],
      reasonCode: "rate_difference",
    });
    expect(lateDebitNote.treatment).toBe("gst_adjusted");
  });

  it("evaluates MSME 43B(h) strictly for micro/small suppliers with 15-day vs 45-day limits and excludes medium", () => {
    const summary = evaluateMsme43BhBills(
      [
        {
          voucherId: "v-micro",
          voucherNumber: "PUR-001",
          billDate: "2026-02-01",
          supplierId: "sup-1",
          supplierName: "Micro Vendor",
          msmeNumber: "UDYAM-MH-01-0000001",
          msmeCategory: "micro",
          creditPeriodDays: 30,
          hasWrittenAgreement: false, // capped at 15 days -> due 2026-02-16
          billAmount: "100000.00",
          settledAmount: "0.00",
        },
        {
          voucherId: "v-small-agreed",
          voucherNumber: "PUR-002",
          billDate: "2026-03-01",
          supplierId: "sup-2",
          supplierName: "Small Agreed Vendor",
          msmeNumber: "UDYAM-MH-01-0000002",
          msmeCategory: "small",
          creditPeriodDays: 60,
          hasWrittenAgreement: true, // capped at 45 days -> due 2026-04-15 (within limit on 2026-03-31)
          billAmount: "50000.00",
          settledAmount: "0.00",
        },
        {
          voucherId: "v-medium",
          voucherNumber: "PUR-003",
          billDate: "2026-01-01",
          supplierId: "sup-3",
          supplierName: "Medium Vendor",
          msmeNumber: "UDYAM-MH-01-0000003",
          msmeCategory: "medium", // excluded from 43B(h)
          creditPeriodDays: 15,
          hasWrittenAgreement: false,
          billAmount: "80000.00",
          settledAmount: "0.00",
        },
      ],
      "2026-03-31",
    );

    expect(summary.rows).toHaveLength(2);
    expect(summary.overdueCount).toBe(1);
    expect(summary.overdueDisallowedAmount).toBe("100000.00");
    expect(summary.withinLimitAmount).toBe("50000.00");
    expect(summary.rows[0]?.statutoryLimitDays).toBe(15);
    expect(summary.rows[0]?.disallowedAtYearEnd).toBe("100000.00");
    expect(summary.rows[1]?.statutoryLimitDays).toBe(45);
    expect(summary.rows[1]?.status).toBe("within_limit");
  });
});
