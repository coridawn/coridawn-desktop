import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { extractEntity } from "../migration/tally";
import type { VoucherRecord } from "../migration/types";
import { parseXml } from "../migration/xml";

function voucherDrCr(v: VoucherRecord) {
  let dr = new Decimal(0);
  let cr = new Decimal(0);
  for (const e of v.ledgerEntries) {
    if (e.isDeemedPositive) dr = dr.plus(e.amount);
    else cr = cr.plus(e.amount);
  }
  return { dr: dr.toFixed(2), cr: cr.toFixed(2) };
}

describe("Tally Item-Invoice Voucher Balance Extraction", () => {
  it("prefers ALLLEDGERENTRIES.LIST without double-counting LEDGERENTRIES.LIST and handles negative Round-Off/Discount", () => {
    const xml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <VOUCHER VCHTYPE="Sales" OBJVIEW="Invoice Voucher View">
        <DATE>20260601</DATE>
        <GUID>synth-inv-dual-1</GUID>
        <ALTERID>142</ALTERID>
        <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
        <VOUCHERNUMBER>INV-101</VOUCHERNUMBER>
        <ISINVOICE>Yes</ISINVOICE>
        <ALLINVENTORYENTRIES.LIST>
          <STOCKITEMNAME>Synthetic Widget A</STOCKITEMNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <RATE>1000.00/Pcs</RATE>
          <AMOUNT>40000.00</AMOUNT>
          <ACTUALQTY>40 Pcs</ACTUALQTY>
          <BILLEDQTY>40 Pcs</BILLEDQTY>
          <ACCOUNTINGALLOCATIONS.LIST>
            <LEDGERNAME>Sales 18%</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>40000.00</AMOUNT>
          </ACCOUNTINGALLOCATIONS.LIST>
        </ALLINVENTORYENTRIES.LIST>
        <ALLINVENTORYENTRIES.LIST>
          <STOCKITEMNAME>Synthetic Widget B</STOCKITEMNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <RATE>400.00/Pcs</RATE>
          <AMOUNT>4000.00</AMOUNT>
          <ACTUALQTY>10 Pcs</ACTUALQTY>
          <BILLEDQTY>10 Pcs</BILLEDQTY>
          <ACCOUNTINGALLOCATIONS.LIST>
            <LEDGERNAME>Sales 18%</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>4000.00</AMOUNT>
          </ACCOUNTINGALLOCATIONS.LIST>
        </ALLINVENTORYENTRIES.LIST>
        <LEDGERENTRIES.LIST>
          <LEDGERNAME>Synthetic Buyer Co</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>-51919.00</AMOUNT>
        </LEDGERENTRIES.LIST>
        <LEDGERENTRIES.LIST>
          <LEDGERNAME>Output CGST</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>3960.00</AMOUNT>
        </LEDGERENTRIES.LIST>
        <LEDGERENTRIES.LIST>
          <LEDGERNAME>Output SGST</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>3960.00</AMOUNT>
        </LEDGERENTRIES.LIST>
        <LEDGERENTRIES.LIST>
          <LEDGERNAME>Round Off</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>-1.00</AMOUNT>
        </LEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Synthetic Buyer Co</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>-51919.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Sales 18%</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>44000.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Output CGST</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>3960.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Output SGST</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>3960.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Round Off</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>-1.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
      </VOUCHER>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const res = extractEntity(parseXml(xml), "voucher");
    expect(res.records).toHaveLength(1);
    const v = res.records[0]!.payload as VoucherRecord;
    expect(v.ledgerEntries).toHaveLength(5);
    expect(v.stockEntries).toHaveLength(2);
    const totals = voucherDrCr(v);
    expect(totals.dr).toBe("51920.00");
    expect(totals.cr).toBe("51920.00");
    const roundOff = v.ledgerEntries.find((l) => l.ledger === "Round Off")!;
    expect(roundOff.isDeemedPositive).toBe(true);
    expect(roundOff.amount).toBe("1.00");
  });

  it("folds ALLINVENTORYENTRIES.LIST -> ACCOUNTINGALLOCATIONS.LIST when ALLLEDGERENTRIES.LIST is absent", () => {
    const xml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <VOUCHER VCHTYPE="Sales" OBJVIEW="Invoice Voucher View">
        <DATE>20260602</DATE>
        <GUID>synth-inv-fallback-2</GUID>
        <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
        <VOUCHERNUMBER>INV-102</VOUCHERNUMBER>
        <ISINVOICE>Yes</ISINVOICE>
        <ALLINVENTORYENTRIES.LIST>
          <STOCKITEMNAME>Item Alpha</STOCKITEMNAME>
          <AMOUNT>1000.00</AMOUNT>
          <ACTUALQTY>10 Pcs</ACTUALQTY>
          <BILLEDQTY>10 Pcs</BILLEDQTY>
          <ACCOUNTINGALLOCATIONS.LIST>
            <LEDGERNAME>Sales 18%</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>1000.00</AMOUNT>
          </ACCOUNTINGALLOCATIONS.LIST>
        </ALLINVENTORYENTRIES.LIST>
        <ALLINVENTORYENTRIES.LIST>
          <STOCKITEMNAME>Item Beta</STOCKITEMNAME>
          <AMOUNT>500.00</AMOUNT>
          <ACTUALQTY>5 Pcs</ACTUALQTY>
          <BILLEDQTY>5 Pcs</BILLEDQTY>
          <ACCOUNTINGALLOCATIONS.LIST>
            <LEDGERNAME>Sales 18%</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>500.00</AMOUNT>
          </ACCOUNTINGALLOCATIONS.LIST>
        </ALLINVENTORYENTRIES.LIST>
        <LEDGERENTRIES.LIST>
          <LEDGERNAME>Cash Buyer</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>-1470.00</AMOUNT>
        </LEDGERENTRIES.LIST>
        <LEDGERENTRIES.LIST>
          <LEDGERNAME>Discount Allowed</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>-300.00</AMOUNT>
        </LEDGERENTRIES.LIST>
        <LEDGERENTRIES.LIST>
          <LEDGERNAME>Output IGST</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>270.00</AMOUNT>
        </LEDGERENTRIES.LIST>
      </VOUCHER>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const res = extractEntity(parseXml(xml), "voucher");
    expect(res.records).toHaveLength(1);
    const v = res.records[0]!.payload as VoucherRecord;
    expect(v.ledgerEntries).toHaveLength(5);
    const totals = voucherDrCr(v);
    expect(totals.dr).toBe("1770.00");
    expect(totals.cr).toBe("1770.00");
  });
});
