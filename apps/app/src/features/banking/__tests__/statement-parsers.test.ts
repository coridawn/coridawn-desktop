import { describe, expect, it } from "vitest";
import { parseBankCsv, parseBankOfx } from "../statement-parsers";
import { mapAaDepositTxnToStatementLine } from "../sahamati-aa-adapter";

describe("statement parsers", () => {
  it("parses CSV with Indian comma formatting and separate debit/credit columns", () => {
    const csv = [
      "Txn Date,Narration,Ref No,Debit,Credit,Balance",
      '15/04/2026,"NEFT FROM ACME CORP",UTR12345,,"1,25,000.50","5,25,000.50"',
      '16/04/2026,"SMS CHARGES",CHG001,"29.50",,"5,24,971.00"',
    ].join("\n");

    const res = parseBankCsv(csv);
    expect(res.errors).toEqual([]);
    expect(res.skippedRows).toBe(0);
    expect(res.lines).toHaveLength(2);
    expect(res.lines[0]?.txnDate).toBe("2026-04-15");
    expect(res.lines[0]?.credit).toBe("125000.50");
    expect(res.lines[0]?.debit).toBe("0.00");
    expect(res.lines[0]?.balance).toBe("525000.50");
    expect(res.lines[1]?.debit).toBe("29.50");
    expect(res.lines[0]?.rowHash).toBeTruthy();

    // Idempotent re-parse produces identical row hashes
    const res2 = parseBankCsv(csv);
    expect(res2.lines[0]?.rowHash).toBe(res.lines[0]?.rowHash);
  });

  it("parses OFX SGML/XML STMTTRN blocks", () => {
    const ofx = `
<OFX>
  <BANKMSGSRSV1>
    <STMTTRNRS>
      <STMTRS>
        <BANKTRANLIST>
          <STMTTRN>
            <TRNTYPE>CREDIT
            <DTPOSTED>20260418120000
            <TRNAMT>45000.00
            <FITID>FIT-001
            <NAME>ACME LTD
            <MEMO>INV-101
          </STMTTRN>
          <STMTTRN>
            <TRNTYPE>DEBIT
            <DTPOSTED>20260419</DTPOSTED>
            <TRNAMT>-1500.25</TRNAMT>
            <FITID>FIT-002</FITID>
            <NAME>BANK FEE</NAME>
          </STMTTRN>
        </BANKTRANLIST>
      </STMTRS>
    </STMTTRNRS>
  </BANKMSGSRSV1>
</OFX>`;

    const res = parseBankOfx(ofx);
    expect(res.errors).toEqual([]);
    expect(res.lines).toHaveLength(2);
    expect(res.lines[0]?.credit).toBe("45000.00");
    expect(res.lines[0]?.reference).toBe("FIT-001");
    expect(res.lines[1]?.debit).toBe("1500.25");
  });

  it("maps Sahamati AA deposit transaction to normalized statement line", () => {
    const mapped = mapAaDepositTxnToStatementLine({
      txnId: "aa-txn-99",
      type: "CREDIT",
      mode: "UPI",
      amount: "10000.00",
      currentBalance: "90000.00",
      transactionTimestamp: "2026-04-20T10:30:00Z",
      valueDate: "2026-04-20",
      narration: "UPI/ACME",
    });

    expect(mapped.source).toBe("aa");
    expect(mapped.txnDate).toBe("2026-04-20");
    expect(mapped.credit).toBe("10000.00");
    expect(mapped.balance).toBe("90000.00");
    expect(mapped.reference).toBe("aa-txn-99");
  });
});
