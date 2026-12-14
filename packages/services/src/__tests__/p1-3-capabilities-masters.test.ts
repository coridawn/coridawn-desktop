import { describe, expect, it, vi } from "vitest";
import {
  ALL_DOC_VOUCHER_TYPES,
  CREDIT_DEBIT_NOTE_REASON_CODES,
  DOC_TYPE_CAPABILITIES_REGISTRY,
  evaluateCreditNoteSec34Deadline,
  generateVoucherEffectExplanation,
  getDocTypeCapabilities,
  validateCreditDebitNoteLinking,
} from "@coridawn/contracts";
import { resolvePaperCompanyHeader } from "../transactions/document-viewmodel";
import { parseAndMigratePartyAddressContact } from "../parties/index";
import { resolveDefaultGodown } from "../stock/masters";
import { isCrossGstinTransfer } from "../stock/postings";
import { generateGstr1PortalJson } from "../gst/portal-json";
import type { GstSummary } from "../gst/index";

describe("Phase 1.3 Document Capabilities, Explanations, Notes, Identity & Masters", () => {
  it("defines capabilities for every core voucher type and enforces CN/DN & purchase field rules (D8, DEC-06)", () => {
    expect(ALL_DOC_VOUCHER_TYPES.length).toBeGreaterThanOrEqual(13);
    for (const vt of ALL_DOC_VOUCHER_TYPES) {
      const caps = DOC_TYPE_CAPABILITIES_REGISTRY[vt];
      expect(caps).toBeDefined();
      expect(caps.voucherType).toBe(vt);
    }

    const cnCaps = getDocTypeCapabilities("credit_note");
    expect(cnCaps.fields.dueDate.visible).toBe(false);
    expect(cnCaps.fields.ewayBill.visible).toBe(false);
    expect(cnCaps.fields.vehicleNumber.visible).toBe(false);
    expect(cnCaps.fields.bankDetails.visible).toBe(false);
    expect(cnCaps.fields.upiQr.visible).toBe(false);
    expect(cnCaps.fields.termsAndConditions.visible).toBe(false);
    expect(cnCaps.dueDate.enabled).toBe(false);
    expect(cnCaps.eWay.enabled).toBe(false);
    expect(cnCaps.bankAndUpiBlock.showBankDetails).toBe(false);
    expect(cnCaps.bankAndUpiBlock.showUpiQr).toBe(false);
    expect(cnCaps.defaultTerms.allowSuggestTermsAction).toBe(false);
    expect(cnCaps.gst.originalInvoiceLinkRequired).toBe(true);
    expect(cnCaps.fields.reasonCode.required).toBe(true);

    const dnCaps = getDocTypeCapabilities("debit_note");
    expect(dnCaps.fields.dueDate.visible).toBe(false);
    expect(dnCaps.fields.ewayBill.visible).toBe(false);
    expect(dnCaps.dueDate.enabled).toBe(false);
    expect(dnCaps.eWay.enabled).toBe(false);
    expect(dnCaps.bankAndUpiBlock.showBankDetails).toBe(false);
    expect(dnCaps.bankAndUpiBlock.showUpiQr).toBe(false);
    expect(dnCaps.defaultTerms.allowSuggestTermsAction).toBe(false);
    expect(dnCaps.gst.originalInvoiceLinkRequired).toBe(true);
    expect(dnCaps.fields.reasonCode.required).toBe(true);

    const purchaseCaps = getDocTypeCapabilities("purchase");
    expect(purchaseCaps.fields.supplierInvoiceNumber.required).toBe(true);
    expect(purchaseCaps.fields.supplierInvoiceDate.visible).toBe(true);
  });

  it("enforces mandatory original invoice linking & Sec. 34(2) deadline -> commercial_only (DEC-06)", () => {
    expect(CREDIT_DEBIT_NOTE_REASON_CODES.map((r) => r.code)).toContain(
      "consolidated_post_sale_discount",
    );

    const unlinkedRes = validateCreditDebitNoteLinking({
      voucherType: "credit_note",
      noteDate: "2026-11-15",
      reasonCode: "sales_return",
      originalInvoices: [],
    });
    expect(unlinkedRes.ok).toBe(false);
    expect(unlinkedRes.error).toMatch(/original invoice/i);

    const preNovRes = validateCreditDebitNoteLinking({
      voucherType: "credit_note",
      noteDate: "2026-10-31",
      reasonCode: "consolidated_post_sale_discount",
      originalInvoices: [
        {
          invoiceNumber: "INV/26-27/0010",
          invoiceDate: "2026-06-01",
          invoiceValue: "50000.00",
        },
      ],
    });
    expect(preNovRes.ok).toBe(false);

    const postNovRes = validateCreditDebitNoteLinking({
      voucherType: "credit_note",
      noteDate: "2026-11-01",
      reasonCode: "consolidated_post_sale_discount",
      originalInvoices: [
        {
          invoiceNumber: "INV/26-27/0010",
          invoiceDate: "2026-06-01",
          invoiceValue: "50000.00",
        },
      ],
    });
    expect(postNovRes.ok).toBe(true);
    expect(postNovRes.recipientMustReverseItc).toBe(true);

    // Sec. 34(2): FY 2025-26 invoice (2025-08-10) -> Nov 30 deadline is 2026-11-30;
    // credit note dated 2026-12-05 is past deadline -> commercial_only
    const lateSec34 = evaluateCreditNoteSec34Deadline({
      voucherType: "credit_note",
      noteDate: "2026-12-05",
      originalInvoiceDates: ["2025-08-10"],
      gstr9FilingDate: null,
    });
    expect(lateSec34.treatment).toBe("commercial_only");
    expect(lateSec34.recipientMustReverseItc).toBe(false);

    // Earlier GSTR-9 filing date caps Sec. 34(2) deadline
    const gstr9Capped = evaluateCreditNoteSec34Deadline({
      voucherType: "credit_note",
      noteDate: "2026-10-20",
      originalInvoiceDates: ["2025-08-10"],
      gstr9FilingDate: "2026-10-15",
    });
    expect(gstr9Capped.effectiveDeadline).toBe("2026-10-15");
    expect(gstr9Capped.treatment).toBe("commercial_only");

    // Debit notes have no Sec. 34(2) deadline cut-off
    const dnSec34 = evaluateCreditNoteSec34Deadline({
      voucherType: "debit_note",
      noteDate: "2026-12-10",
      originalInvoiceDates: ["2025-08-10"],
      gstr9FilingDate: "2026-10-15",
    });
    expect(dnSec34.treatment).toBe("gst_adjusted");
  });

  it("generates accurate accounting explanations without hardcoded 'Income increases' or 'AS 9' on purchase/credit_note (D7)", () => {
    const purchaseExp = generateVoucherEffectExplanation({
      voucherType: "purchase",
      partyName: "Bharat Steel Co.",
      lines: [
        {
          accountName: "Raw Materials Purchase",
          nature: "expense",
          debit: "1000.00",
          credit: "0.00",
        },
        {
          accountName: "Input IGST",
          nature: "asset",
          debit: "180.00",
          credit: "0.00",
          isTax: true,
        },
        {
          accountName: "Bharat Steel Co.",
          nature: "liability",
          debit: "0.00",
          credit: "1180.00",
          isParty: true,
        },
      ],
    });
    const combinedPurchaseText = JSON.stringify(purchaseExp);
    expect(combinedPurchaseText.toLowerCase()).not.toContain("income");
    expect(combinedPurchaseText).not.toContain("AS 9");
    expect(
      purchaseExp.cards.some(
        (c) => c.role === "party" && c.effect === "increases",
      ),
    ).toBe(true);

    const cnExp = generateVoucherEffectExplanation({
      voucherType: "credit_note",
      partyName: "Shakti Hardware",
      isCommercialOnlyNote: false,
      lines: [
        {
          accountName: "Sales Return",
          nature: "income",
          debit: "500.00",
          credit: "0.00",
        },
        {
          accountName: "Shakti Hardware",
          nature: "asset",
          debit: "0.00",
          credit: "500.00",
          isParty: true,
        },
      ],
    });
    const combinedCnText = JSON.stringify(cnExp);
    expect(combinedCnText).not.toContain("Income increases");
    expect(combinedCnText).not.toContain("Revenue increases");
    expect(cnExp.lines.find((l) => l.nature === "income")?.effect).toBe(
      "decreases",
    );

    const commercialCnExp = generateVoucherEffectExplanation({
      voucherType: "credit_note",
      partyName: "Shakti Hardware",
      isCommercialOnlyNote: true,
      lines: [
        {
          accountName: "Sales Return",
          nature: "income",
          debit: "500.00",
          credit: "0.00",
        },
        {
          accountName: "Shakti Hardware",
          nature: "asset",
          debit: "0.00",
          credit: "500.00",
          isParty: true,
        },
      ],
    });
    const taxCard = commercialCnExp.cards.find((c) => c.role === "tax");
    expect(taxCard?.explanation).toMatch(/commercial/i);
  });

  it("excludes commercial-only credit notes and includes outward debit notes in GSTR-1 portal JSON (DEC-06)", async () => {
    const companyId = "00000000-0000-0000-0000-000000000001";
    const mockTx = {
      execute: vi.fn(async (query: unknown) => {
        const q = JSON.stringify(query);
        if (q.includes("FROM company")) {
          return [{ gstin: "27SYNTH0000A1Z5", state_code: "27" }];
        }
        if (q.includes("v.voucher_number")) {
          return [
            {
              voucher_number: "CN/26-27/0001",
              document_type: "credit_note",
              document_date: "2026-10-10",
              party_gstin: "27DUMMY0000B1Z9",
              party_state_code: "27",
              place_of_supply: "intra_state",
              place_of_supply_state_code: "27",
              supply_type: "regular",
              is_reverse_charge: false,
              grand_total: "1180.00",
              rate: "18",
              taxable_value: "1000.00",
              cgst: "90.00",
              sgst: "90.00",
              igst: "0.00",
              cess: "0.00",
            },
            {
              voucher_number: "DN/26-27/0001",
              document_type: "debit_note",
              document_date: "2026-10-12",
              party_gstin: "27DUMMY0000B1Z9",
              party_state_code: "27",
              place_of_supply: "intra_state",
              place_of_supply_state_code: "27",
              supply_type: "regular",
              is_reverse_charge: false,
              grand_total: "590.00",
              rate: "18",
              taxable_value: "500.00",
              cgst: "45.00",
              sgst: "45.00",
              igst: "0.00",
              cess: "0.00",
            },
          ];
        }
        return [];
      }),
    };

    const gstr1 = await generateGstr1PortalJson(
      mockTx as unknown as Parameters<typeof generateGstr1PortalJson>[0],
      { companyId, userId: "u1" },
      "2026-10-01",
      "2026-10-31",
      {} as GstSummary,
    );

    const notes = gstr1.cdnr[0]?.nt ?? [];
    expect(notes.find((n) => n.nt_num === "CN/26-27/0001")?.ntty).toBe("C");
    expect(notes.find((n) => n.nt_num === "DN/26-27/0001")?.ntty).toBe("D");

    const queryTexts = mockTx.execute.mock.calls.map(([q]) =>
      JSON.stringify(q),
    );
    expect(
      queryTexts.some(
        (t) => t.includes("FROM gst_document") && t.includes("commercial_only"),
      ),
    ).toBe(true);
    expect(
      queryTexts.some(
        (t) =>
          t.includes("FROM gst_document_line") && t.includes("commercial_only"),
      ),
    ).toBe(true);
  });

  it("renders separate paper headers for two tenants preferring tradeName with secondary legalName and branch GSTIN (DEC-09, D9)", () => {
    const headerA = resolvePaperCompanyHeader(
      {
        legalName: "Sunrise Foods Private Limited",
        tradeName: "Sunrise Fresh",
        gstin: "27SYNTH0000A1Z5",
        stateCode: "27",
        email: "accounts@sunrisefresh.example.com",
        phone: "022-40001234",
      },
      { gstin: "29SYNTH0000A1Z9", stateCode: "29" },
    );

    const headerB = resolvePaperCompanyHeader({
      legalName: "Vanguard Tools LLP",
      tradeName: null,
      gstin: "07DUMMY0000C1Z1",
      stateCode: "07",
      email: "finance@vanguardtools.example.com",
    });

    expect(headerA.primaryName).toBe("Sunrise Fresh");
    expect(headerA.secondaryLegalName).toBe("Sunrise Foods Private Limited");
    expect(headerA.gstin).toBe("29SYNTH0000A1Z9");
    expect(headerA.stateCode).toBe("29");

    expect(headerB.primaryName).toBe("Vanguard Tools LLP");
    expect(headerB.secondaryLegalName).toBeNull();
    expect(headerB.gstin).toBe("07DUMMY0000C1Z1");
    expect(headerA.primaryName).not.toBe(headerB.primaryName);
  });

  it("extracts phone & pincode from unstructured party address and flags phoneExtractedReview (D15, DEC-12)", () => {
    const migrated = parseAndMigratePartyAddressContact({
      address:
        "Plot 12, Industrial Estate, Nashik - 422010, Mob: +91 9823012345",
      email: "ap@nashiksteel.example.com",
    });
    expect(migrated.pincode).toBe("422010");
    expect(migrated.phone).toBe("+91 9823012345");
    expect(migrated.email).toBe("ap@nashiksteel.example.com");
    expect(migrated.phoneExtractedReview).toBe(true);
    expect(migrated.addressLine1).toContain("Plot 12");

    const alreadyClean = parseAndMigratePartyAddressContact({
      address: "100 Anna Salai",
      addressLine1: "100 Anna Salai",
      city: "Chennai",
      pincode: "600002",
      phone: "9840011223",
    });
    expect(alreadyClean.phoneExtractedReview).toBe(false);
    expect(alreadyClean.city).toBe("Chennai");
  });

  it("resolves default godown deterministically and detects cross-GSTIN taxable stock transfers (D16, DEC-12)", () => {
    expect(
      resolveDefaultGodown([
        { id: "g1", isDefault: false, isActive: true, allowDirectStock: true },
        { id: "g2", isDefault: true, isActive: true, allowDirectStock: true },
      ])?.id,
    ).toBe("g2");

    expect(
      resolveDefaultGodown([
        { id: "g-inactive", isDefault: false, isActive: false },
        {
          id: "g-only",
          isDefault: false,
          isActive: true,
          allowDirectStock: true,
        },
      ])?.id,
    ).toBe("g-only");

    expect(
      resolveDefaultGodown([
        { id: "g1", isDefault: false, isActive: true },
        { id: "g2", isDefault: false, isActive: true },
      ]),
    ).toBeNull();

    expect(isCrossGstinTransfer("27SYNTH0000A1Z5", "29SYNTH0000A1Z9")).toBe(
      true,
    );
    expect(isCrossGstinTransfer("27SYNTH0000A1Z5", "27SYNTH0000A1Z5")).toBe(
      false,
    );
    expect(isCrossGstinTransfer("27SYNTH0000A1Z5", null)).toBe(false);
  });
});
