import Decimal from "decimal.js";
import { SAMPLE_COLLECTIONS } from "./tally-sample";

/**
 * Builds a synthetic Tally XML Day Book containing 200+ vouchers spanning
 * Sales, Purchases, Receipts, Payments, Credit Notes, and Journals, including
 * Tally's debit-negative sign convention.
 */
export function generate200VouchersXml(): {
  xml: string;
  count: number;
  expectedDebit: string;
  expectedCredit: string;
} {
  const vouchers: string[] = [];
  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);

  let vNum = 1;

  // 1. 50 Sales Vouchers (VCHTYPE="Sales")
  // Alpha Traders (Dr) vs Sales Local (Cr) + Output CGST (Cr) + Output SGST (Cr)
  for (let i = 1; i <= 50; i++) {
    const base = new Decimal(1000 + i * 20);
    const tax = base.times("0.09"); // 9% CGST, 9% SGST
    const total = base.plus(tax).plus(tax);
    totalDebit = totalDebit.plus(total);
    totalCredit = totalCredit.plus(total);

    vouchers.push(`        <VOUCHER VCHTYPE="Sales" ACTION="Create" OBJVIEW="Invoice Voucher View">
          <DATE>20260405</DATE>
          <GUID>bbbbbbbb-0000-4000-8000-${String(vNum).padStart(12, "0")}</GUID>
          <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
          <VOUCHERNUMBER>SL/${String(i).padStart(4, "0")}</VOUCHERNUMBER>
          <PARTYLEDGERNAME>Alpha Traders</PARTYLEDGERNAME>
          <ISINVOICE>Yes</ISINVOICE>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Alpha Traders</LEDGERNAME>
            <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
            <AMOUNT>-${total.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Sales Local</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>${base.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Output CGST</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>${tax.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Output SGST</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>${tax.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>`);
    vNum++;
  }

  // 2. 40 Purchase Vouchers (VCHTYPE="Purchase")
  // Purchase Local (Dr) vs Beta Supplies (Cr)
  for (let i = 1; i <= 40; i++) {
    const amount = new Decimal(500 + i * 15);
    totalDebit = totalDebit.plus(amount);
    totalCredit = totalCredit.plus(amount);

    vouchers.push(`        <VOUCHER VCHTYPE="Purchase" ACTION="Create" OBJVIEW="Invoice Voucher View">
          <DATE>20260410</DATE>
          <GUID>bbbbbbbb-0000-4000-8000-${String(vNum).padStart(12, "0")}</GUID>
          <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
          <VOUCHERNUMBER>PU/${String(i).padStart(4, "0")}</VOUCHERNUMBER>
          <PARTYLEDGERNAME>Beta Supplies</PARTYLEDGERNAME>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Purchase Local</LEDGERNAME>
            <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
            <AMOUNT>-${amount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Beta Supplies</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>${amount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>`);
    vNum++;
  }

  // 3. 40 Receipt Vouchers (VCHTYPE="Receipt")
  // HDFC Bank (Dr) vs Alpha Traders (Cr)
  for (let i = 1; i <= 40; i++) {
    const amount = new Decimal(800 + i * 10);
    totalDebit = totalDebit.plus(amount);
    totalCredit = totalCredit.plus(amount);

    vouchers.push(`        <VOUCHER VCHTYPE="Receipt" ACTION="Create">
          <DATE>20260415</DATE>
          <GUID>bbbbbbbb-0000-4000-8000-${String(vNum).padStart(12, "0")}</GUID>
          <VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME>
          <VOUCHERNUMBER>RC/${String(i).padStart(4, "0")}</VOUCHERNUMBER>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>HDFC Bank</LEDGERNAME>
            <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
            <AMOUNT>-${amount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Alpha Traders</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>${amount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>`);
    vNum++;
  }

  // 4. 35 Payment Vouchers (VCHTYPE="Payment")
  // Beta Supplies (Dr) vs Cash (Cr)
  for (let i = 1; i <= 35; i++) {
    const amount = new Decimal(300 + i * 12);
    totalDebit = totalDebit.plus(amount);
    totalCredit = totalCredit.plus(amount);

    vouchers.push(`        <VOUCHER VCHTYPE="Payment" ACTION="Create">
          <DATE>20260420</DATE>
          <GUID>bbbbbbbb-0000-4000-8000-${String(vNum).padStart(12, "0")}</GUID>
          <VOUCHERTYPENAME>Payment</VOUCHERTYPENAME>
          <VOUCHERNUMBER>PY/${String(i).padStart(4, "0")}</VOUCHERNUMBER>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Beta Supplies</LEDGERNAME>
            <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
            <AMOUNT>-${amount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Cash</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>${amount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>`);
    vNum++;
  }

  // 5. 15 Credit Notes (VCHTYPE="Credit Note")
  // Sales Local (Dr) vs Alpha Traders (Cr)
  for (let i = 1; i <= 15; i++) {
    const amount = new Decimal(100 + i * 5);
    totalDebit = totalDebit.plus(amount);
    totalCredit = totalCredit.plus(amount);

    vouchers.push(`        <VOUCHER VCHTYPE="Credit Note" ACTION="Create">
          <DATE>20260422</DATE>
          <GUID>bbbbbbbb-0000-4000-8000-${String(vNum).padStart(12, "0")}</GUID>
          <VOUCHERTYPENAME>Credit Note</VOUCHERTYPENAME>
          <VOUCHERNUMBER>CN/${String(i).padStart(4, "0")}</VOUCHERNUMBER>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Sales Local</LEDGERNAME>
            <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
            <AMOUNT>-${amount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Alpha Traders</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>${amount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>`);
    vNum++;
  }

  // 6. 20 Journals (VCHTYPE="Journal")
  // Includes debit-negative sign convention cases: ISDEEMEDPOSITIVE=Yes with -amount
  for (let i = 1; i <= 20; i++) {
    const amount = new Decimal(50 + i * 8);
    totalDebit = totalDebit.plus(amount);
    totalCredit = totalCredit.plus(amount);

    vouchers.push(`        <VOUCHER VCHTYPE="Journal" ACTION="Create">
          <DATE>20260424</DATE>
          <GUID>bbbbbbbb-0000-4000-8000-${String(vNum).padStart(12, "0")}</GUID>
          <VOUCHERTYPENAME>Journal</VOUCHERTYPENAME>
          <VOUCHERNUMBER>JR/${String(i).padStart(4, "0")}</VOUCHERNUMBER>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Round Off</LEDGERNAME>
            <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
            <AMOUNT>-${amount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Cash</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>${amount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>`);
    vNum++;
  }

  const xml = `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export Data</TALLYREQUEST>
    <TYPE>Data</TYPE>
    <ID>Day Book</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        <SVCURRENTCOMPANY>Fixture Traders</SVCURRENTCOMPANY>
      </STATICVARIABLES>
    </DESC>
    <DATA>
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
${vouchers.join("\n")}
      </TALLYMESSAGE>
    </DATA>
  </BODY>
</ENVELOPE>`;

  return {
    xml,
    count: vouchers.length, // exactly 200 vouchers
    expectedDebit: totalDebit.toFixed(2),
    expectedCredit: totalCredit.toFixed(2),
  };
}
