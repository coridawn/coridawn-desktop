import { describe, expect, it } from "vitest";
import { suggestBankReconciliationMatches } from "../recon-matcher";
import type { ParsedStatementLine } from "../statement-parsers";

const mkLine = (
  overrides: Partial<ParsedStatementLine>,
): ParsedStatementLine => ({
  txnDate: "2026-04-20",
  description: "NEFT",
  reference: null,
  debit: "0.00",
  credit: "0.00",
  balance: null,
  rowHash: "hash-1",
  source: "csv",
  ...overrides,
});

describe("suggestBankReconciliationMatches", () => {
  it("matches exact receipt, TDS-netted receipt, split invoices, bank charges, and partial settlement as drafts", () => {
    const suggestions = suggestBankReconciliationMatches(
      [
        mkLine({
          rowHash: "h-exact",
          credit: "10000.00",
          description: "NEFT INV-001",
        }),
        mkLine({
          rowHash: "h-tds",
          credit: "90000.00",
          description: "NEFT CONSULTING",
        }),
        mkLine({
          rowHash: "h-split",
          credit: "35000.00",
          description: "BATCH PAY",
        }),
        mkLine({
          rowHash: "h-charge",
          debit: "118.00",
          description: "IMPS BANK CHARGES",
        }),
        mkLine({
          rowHash: "h-partial",
          credit: "4000.00",
          description: "PARTIAL INV-009",
        }),
      ],
      [
        {
          id: "inv-1",
          docNumber: "INV-001",
          docType: "receivable",
          partyAccountId: "acct-p1",
          partyName: "Alpha",
          docDate: "2026-04-01",
          openAmount: "10000.00",
        },
        {
          id: "inv-tds",
          docNumber: "INV-002",
          docType: "receivable",
          partyAccountId: "acct-p2",
          partyName: "Beta",
          docDate: "2026-04-02",
          openAmount: "100000.00",
        },
        {
          id: "inv-s1",
          docNumber: "INV-003",
          docType: "receivable",
          partyAccountId: "acct-p3",
          partyName: "Gamma",
          docDate: "2026-04-03",
          openAmount: "20000.00",
        },
        {
          id: "inv-s2",
          docNumber: "INV-004",
          docType: "receivable",
          partyAccountId: "acct-p3",
          partyName: "Gamma",
          docDate: "2026-04-04",
          openAmount: "15000.00",
        },
        {
          id: "inv-part",
          docNumber: "INV-009",
          docType: "receivable",
          partyAccountId: "acct-p9",
          partyName: "Delta",
          docDate: "2026-04-05",
          openAmount: "12000.00",
        },
      ],
      "acct-hdfc",
      {
        tdsRateOptions: [
          {
            sectionCode: "194J",
            ratePct: "10",
            tdsReceivableAccountId: "acct-tds-recv",
          },
        ],
        chargeRules: [
          {
            pattern: "bank charges",
            expenseAccountId: "acct-bank-charges",
            label: "Bank Charges",
          },
        ],
      },
    );

    expect(
      suggestions.every(
        (s) => s.draftOnly === true && s.status === "suggested",
      ),
    ).toBe(true);

    expect(suggestions[0]?.kind).toBe("exact");
    expect(suggestions[0]?.matchedInvoiceIds).toEqual(["inv-1"]);

    expect(suggestions[1]?.kind).toBe("tds_netted");
    expect(suggestions[1]?.tdsSectionCode).toBe("194J");
    expect(suggestions[1]?.tdsAmount).toBe("10000.00");

    expect(suggestions[2]?.kind).toBe("split_invoices");
    expect(suggestions[2]?.matchedInvoiceIds).toEqual(["inv-s1", "inv-s2"]);

    expect(suggestions[3]?.kind).toBe("bank_charge_rule");
    expect(suggestions[3]?.draftVoucherLines[0]?.accountId).toBe(
      "acct-bank-charges",
    );

    expect(suggestions[4]?.kind).toBe("partial_settlement");
    expect(suggestions[4]?.matchedInvoiceIds).toEqual(["inv-part"]);
  });
});
