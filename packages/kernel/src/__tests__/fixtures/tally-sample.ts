/**
 * Synthetic TallyPrime export fixtures.
 *
 * Shapes follow Tally's documented XML export (see docs/import-tally.md):
 *   ENVELOPE > BODY > DATA > TALLYMESSAGE > <ENTITY>
 * Numbers, dates and flags mirror what TallyPrime 5.x actually writes
 * (`YYYYMMDD` dates, negative credit amounts with `ISDEEMEDPOSITIVE`, `Yes`/`No`
 * flags, `NAME.LIST` wrappers for multi-value fields).
 *
 * These are fixtures, not customer data: the company below does not exist.
 */

export interface FixtureCollection {
  entity: string;
  xml: string;
}

const envelope = (id: string, body: string) => `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export Data</TALLYREQUEST>
    <TYPE>Data</TYPE>
    <ID>${id}</ID>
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
${body}
      </TALLYMESSAGE>
    </DATA>
  </BODY>
</ENVELOPE>`;

// ---------------------------------------------------------------------------
// Groups — the primary groups plus the sub-groups the ledgers hang off.
// ---------------------------------------------------------------------------

const GROUPS = envelope(
  "List of Groups",
  `        <GROUP NAME="Current Assets" RESERVEDNAME="">
          <PARENT></PARENT>
          <ISPRIMARY>Yes</ISPRIMARY>
        </GROUP>
        <GROUP NAME="Current Liabilities" RESERVEDNAME="">
          <PARENT></PARENT>
          <ISPRIMARY>Yes</ISPRIMARY>
        </GROUP>
        <GROUP NAME="Sales Accounts" RESERVEDNAME="">
          <PARENT></PARENT>
          <ISPRIMARY>Yes</ISPRIMARY>
        </GROUP>
        <GROUP NAME="Purchase Accounts" RESERVEDNAME="">
          <PARENT></PARENT>
          <ISPRIMARY>Yes</ISPRIMARY>
        </GROUP>
        <GROUP NAME="Indirect Expenses" RESERVEDNAME="">
          <PARENT></PARENT>
          <ISPRIMARY>Yes</ISPRIMARY>
        </GROUP>
        <GROUP NAME="Bank Accounts" RESERVEDNAME="">
          <PARENT>Current Assets</PARENT>
        </GROUP>
        <GROUP NAME="Cash-in-hand" RESERVEDNAME="">
          <PARENT>Current Assets</PARENT>
        </GROUP>
        <GROUP NAME="Sundry Debtors" RESERVEDNAME="">
          <PARENT>Current Assets</PARENT>
          <GUID>aaaaaaaa-0000-4000-8000-000000000001</GUID>
        </GROUP>
        <GROUP NAME="Sundry Creditors" RESERVEDNAME="">
          <PARENT>Current Liabilities</PARENT>
        </GROUP>
        <GROUP NAME="Duties &amp; Taxes" RESERVEDNAME="">
          <PARENT>Current Liabilities</PARENT>
        </GROUP>`,
);

// ---------------------------------------------------------------------------
// Ledgers — opening and closing balances use Tally's signed convention
// (negative = Dr, positive = Cr), verified live on TallyPrime 2026-10-29:
// a 1,000 Dr posting arrives as -1000.00 and the matching credit as +1000.00.
// ---------------------------------------------------------------------------

const LEDGERS = envelope(
  "List of Ledgers",
  `        <LEDGER NAME="Cash" RESERVEDNAME="">
          <PARENT>Cash-in-hand</PARENT>
          <GUID>bbbbbbbb-0000-4000-8000-000000000001</GUID>
          <OPENINGBALANCE>-20000.00</OPENINGBALANCE>
          <CLOSINGBALANCE>-19500.00</CLOSINGBALANCE>
          <ISBILLWISEON>No</ISBILLWISEON>
        </LEDGER>
        <LEDGER NAME="HDFC Bank" RESERVEDNAME="">
          <PARENT>Bank Accounts</PARENT>
          <GUID>bbbbbbbb-0000-4000-8000-000000000002</GUID>
          <OPENINGBALANCE>-50000.00</OPENINGBALANCE>
          <CLOSINGBALANCE>-51180.00</CLOSINGBALANCE>
          <BANKDETAILS.LIST>
            <BANKNAME>HDFC Bank</BANKNAME>
            <ACCOUNTNUMBER>50100012345678</ACCOUNTNUMBER>
            <IFSCCODE>HDFC0000123</IFSCCODE>
            <BRANCHNAME>Andheri West</BRANCHNAME>
          </BANKDETAILS.LIST>
        </LEDGER>
        <LEDGER NAME="Alpha Traders" RESERVEDNAME="">
          <PARENT>Sundry Debtors</PARENT>
          <GUID>bbbbbbbb-0000-4000-8000-000000000003</GUID>
          <OPENINGBALANCE>-12500.00</OPENINGBALANCE>
          <CLOSINGBALANCE>-12500.00</CLOSINGBALANCE>
          <PARTYGSTIN>27AAPFU0939F1ZV</PARTYGSTIN>
          <GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>
          <LEDSTATENAME>Maharashtra</LEDSTATENAME>
          <ISBILLWISEON>Yes</ISBILLWISEON>
          <CREDITPERIOD>30 Days</CREDITPERIOD>
          <ADDRESS.LIST>
            <ADDRESS>12, MIDC Road</ADDRESS>
            <ADDRESS>Andheri East, Mumbai</ADDRESS>
          </ADDRESS.LIST>
          <EMAIL>accounts@alphatraders.example</EMAIL>
          <LEDGERPHONE>022-4000-1234</LEDGERPHONE>
          <CONTACTNAME>R. Mehta</CONTACTNAME>
          <BILLALLOCATIONS.LIST>
            <NAME>INV-2025-014</NAME>
            <BILLTYPE>New Ref</BILLTYPE>
            <AMOUNT>12500.00</AMOUNT>
            <CREDITPERIOD>30 Days</CREDITPERIOD>
          </BILLALLOCATIONS.LIST>
        </LEDGER>
        <LEDGER NAME="Beta Supplies" RESERVEDNAME="">
          <PARENT>Sundry Creditors</PARENT>
          <GUID>bbbbbbbb-0000-4000-8000-000000000004</GUID>
          <OPENINGBALANCE>8400.00</OPENINGBALANCE>
          <CLOSINGBALANCE>8400.00</CLOSINGBALANCE>
          <PARTYGSTIN>27AACCB1234C1Z8</PARTYGSTIN>
        </LEDGER>
        <LEDGER NAME="Sales Local" RESERVEDNAME="">
          <PARENT>Sales Accounts</PARENT>
          <GUID>bbbbbbbb-0000-4000-8000-000000000005</GUID>
          <OPENINGBALANCE>0.00</OPENINGBALANCE>
          <CLOSINGBALANCE>1000.00</CLOSINGBALANCE>
        </LEDGER>
        <LEDGER NAME="Purchase Local" RESERVEDNAME="">
          <PARENT>Purchase Accounts</PARENT>
          <GUID>bbbbbbbb-0000-4000-8000-000000000006</GUID>
          <OPENINGBALANCE>0.00</OPENINGBALANCE>
          <CLOSINGBALANCE>-500.00</CLOSINGBALANCE>
        </LEDGER>
        <LEDGER NAME="Output CGST" RESERVEDNAME="">
          <PARENT>Duties &amp; Taxes</PARENT>
          <GUID>bbbbbbbb-0000-4000-8000-000000000007</GUID>
          <OPENINGBALANCE>0.00</OPENINGBALANCE>
          <CLOSINGBALANCE>90.00</CLOSINGBALANCE>
        </LEDGER>
        <LEDGER NAME="Output SGST" RESERVEDNAME="">
          <PARENT>Duties &amp; Taxes</PARENT>
          <GUID>bbbbbbbb-0000-4000-8000-000000000008</GUID>
          <OPENINGBALANCE>0.00</OPENINGBALANCE>
          <CLOSINGBALANCE>90.00</CLOSINGBALANCE>
        </LEDGER>
        <LEDGER NAME="Round Off" RESERVEDNAME="">
          <PARENT>Indirect Expenses</PARENT>
          <OPENINGBALANCE>0.00</OPENINGBALANCE>
          <CLOSINGBALANCE>0.00</CLOSINGBALANCE>
        </LEDGER>`,
);

const UNITS = envelope(
  "List of Units",
  `        <UNIT NAME="Nos" RESERVEDNAME="">
          <SYMBOL>nos</SYMBOL>
          <ISSIMPLEUNIT>Yes</ISSIMPLEUNIT>
          <DECIMALPLACES>0</DECIMALPLACES>
        </UNIT>
        <UNIT NAME="Kilogram" RESERVEDNAME="">
          <SYMBOL>Kg</SYMBOL>
          <ISSIMPLEUNIT>Yes</ISSIMPLEUNIT>
          <DECIMALPLACES>3</DECIMALPLACES>
        </UNIT>
        <UNIT NAME="Dozen" RESERVEDNAME="">
          <SYMBOL>Dz</SYMBOL>
          <ISSIMPLEUNIT>No</ISSIMPLEUNIT>
          <BASEUNITS>Nos</BASEUNITS>
          <ADDITIONALUNITS>Dozen</ADDITIONALUNITS>
          <CONVERSION>12</CONVERSION>
        </UNIT>`,
);

const CURRENCIES = envelope(
  "List of Currencies",
  `        <CURRENCY NAME="INR" RESERVEDNAME="">
          <SYMBOL>&#8377;</SYMBOL>
          <FORMALNAME>Indian Rupees</FORMALNAME>
          <DECIMALPLACES>2</DECIMALPLACES>
          <ISBASE>Yes</ISBASE>
        </CURRENCY>
        <CURRENCY NAME="USD" RESERVEDNAME="">
          <SYMBOL>$</SYMBOL>
          <FORMALNAME>US Dollar</FORMALNAME>
          <DECIMALPLACES>2</DECIMALPLACES>
          <ISBASE>No</ISBASE>
        </CURRENCY>`,
);

const STOCK_GROUPS = envelope(
  "List of Stock Groups",
  `        <STOCKGROUP NAME="Electronics" RESERVEDNAME="">
          <PARENT></PARENT>
        </STOCKGROUP>
        <STOCKGROUP NAME="Accessories" RESERVEDNAME="">
          <PARENT>Electronics</PARENT>
        </STOCKGROUP>`,
);

const STOCK_CATEGORIES = envelope(
  "List of Stock Categories",
  `        <STOCKCATEGORY NAME="Primary" RESERVEDNAME="">
          <PARENT></PARENT>
        </STOCKCATEGORY>`,
);

const GODOWNS = envelope(
  "List of Godowns",
  `        <GODOWN NAME="Main Location" RESERVEDNAME="">
          <PARENT></PARENT>
        </GODOWN>
        <GODOWN NAME="Shop Floor" RESERVEDNAME="">
          <PARENT>Main Location</PARENT>
        </GODOWN>`,
);

const COST_CENTRES = envelope(
  "List of Cost Centres",
  `        <COSTCENTRE NAME="Marketing" RESERVEDNAME="">
          <PARENT></PARENT>
        </COSTCENTRE>`,
);

const VOUCHER_TYPES = envelope(
  "List of Voucher Types",
  `        <VOUCHERTYPE NAME="Sales" RESERVEDNAME="">
          <PARENT></PARENT>
          <BASETYPE>Sales</BASETYPE>
          <VCHPREFIX>SL/</VCHPREFIX>
          <VCHSTARTINGNUMBER>1</VCHSTARTINGNUMBER>
          <VCHNUMBERINGPADDING>4</VCHNUMBERINGPADDING>
        </VOUCHERTYPE>
        <VOUCHERTYPE NAME="Purchase" RESERVEDNAME="">
          <PARENT></PARENT>
          <BASETYPE>Purchase</BASETYPE>
        </VOUCHERTYPE>
        <VOUCHERTYPE NAME="Receipt" RESERVEDNAME="">
          <PARENT></PARENT>
          <BASETYPE>Receipt</BASETYPE>
        </VOUCHERTYPE>
        <VOUCHERTYPE NAME="Payment" RESERVEDNAME="">
          <PARENT></PARENT>
          <BASETYPE>Payment</BASETYPE>
        </VOUCHERTYPE>
        <VOUCHERTYPE NAME="Journal" RESERVEDNAME="">
          <PARENT></PARENT>
          <BASETYPE>Journal</BASETYPE>
        </VOUCHERTYPE>`,
);

const STOCK_ITEMS = envelope(
  "List of Stock Items",
  `        <STOCKITEM NAME="LED Bulb 9W" RESERVEDNAME="">
          <PARENT>Electronics</PARENT>
          <CATEGORY>Primary</CATEGORY>
          <BASEUNITS>Nos</BASEUNITS>
          <GSTDETAILS.LIST>
            <HSNCODE>8539</HSNCODE>
            <GSTRATE>18</GSTRATE>
          </GSTDETAILS.LIST>
          <OPENINGBALANCE>100</OPENINGBALANCE>
          <OPENINGRATE>80.00</OPENINGRATE>
          <OPENINGVALUE>8000.00</OPENINGVALUE>
          <REORDERLEVEL>20</REORDERLEVEL>
          <STANDARDSELLINGPRICE>115.00</STANDARDSELLINGPRICE>
        </STOCKITEM>
        <STOCKITEM NAME="Extension Board" RESERVEDNAME="">
          <PARENT>Accessories</PARENT>
          <CATEGORY>Primary</CATEGORY>
          <BASEUNITS>Nos</BASEUNITS>
          <GSTDETAILS.LIST>
            <HSNCODE>8536</HSNCODE>
            <GSTRATE>18</GSTRATE>
          </GSTDETAILS.LIST>
          <OPENINGBALANCE>0</OPENINGBALANCE>
          <OPENINGRATE>0.00</OPENINGRATE>
          <OPENINGVALUE>0.00</OPENINGVALUE>
        </STOCKITEM>`,
);

// ---------------------------------------------------------------------------
// Vouchers — the six committed ones, plus one cancelled and two that must be
// quarantined (unbalanced, unknown ledger).
// ---------------------------------------------------------------------------

const voucher = (
  inner: string,
) => `        <VOUCHER VCHTYPE="Sales" ACTION="Create" OBJVIEW="Invoice Voucher View">
${inner}
        </VOUCHER>`;

const ledgerEntry = (
  ledger: string,
  amount: string,
  isDebit: boolean,
) => `          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${ledger}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isDebit ? "Yes" : "No"}</ISDEEMEDPOSITIVE>
            <AMOUNT>${isDebit ? `-${amount}` : amount}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>`;

const inventoryEntry = (
  item: string,
  quantity: string,
  rate: string,
  amount: string,
) => `          <ALLINVENTORYENTRIES.LIST>
            <STOCKITEMNAME>${item}</STOCKITEMNAME>
            <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
            <RATE>${rate}/nos</RATE>
            <AMOUNT>${amount}</AMOUNT>
            <ACTUALQTY>${quantity} nos</ACTUALQTY>
            <BILLEDQTY>${quantity} nos</BILLEDQTY>
            <HSNCODE>8539</HSNCODE>
            <GSTDETAILS.LIST>
              <GSTRATE>18</GSTRATE>
            </GSTDETAILS.LIST>
            <BATCHALLOCATIONS.LIST>
              <GODOWNNAME>Main Location</GODOWNNAME>
              <BATCHNAME>Primary Batch</BATCHNAME>
              <ACTUALQTY>${quantity} nos</ACTUALQTY>
              <BILLEDQTY>${quantity} nos</BILLEDQTY>
              <RATE>${rate}/nos</RATE>
              <AMOUNT>${amount}</AMOUNT>
            </BATCHALLOCATIONS.LIST>
          </ALLINVENTORYENTRIES.LIST>`;

const VOUCHERS = envelope(
  "Day Book",
  [
    voucher(`          <DATE>20260405</DATE>
          <GUID>cccccccc-0000-4000-8000-000000000001</GUID>
          <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
          <VOUCHERNUMBER>SL/0001</VOUCHERNUMBER>
          <NARRATION>Sale of 10 LED bulbs to Alpha Traders</NARRATION>
          <PARTYLEDGERNAME>Alpha Traders</PARTYLEDGERNAME>
          <PARTYGSTIN>27AAPFU0939F1ZV</PARTYGSTIN>
          <PLACEOFSUPPLY>Maharashtra</PLACEOFSUPPLY>
          <ISINVOICE>Yes</ISINVOICE>
${ledgerEntry("Alpha Traders", "1180.00", true)}
${ledgerEntry("Sales Local", "1000.00", false)}
${ledgerEntry("Output CGST", "90.00", false)}
${ledgerEntry("Output SGST", "90.00", false)}
${inventoryEntry("LED Bulb 9W", "10", "100.00", "1000.00")}`),
    voucher(`          <DATE>20260410</DATE>
          <GUID>cccccccc-0000-4000-8000-000000000002</GUID>
          <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
          <VOUCHERNUMBER>PU/0001</VOUCHERNUMBER>
          <NARRATION>Purchase of 5 LED bulbs</NARRATION>
          <PARTYLEDGERNAME>Beta Supplies</PARTYLEDGERNAME>
${ledgerEntry("Purchase Local", "500.00", true)}
${ledgerEntry("Beta Supplies", "500.00", false)}
${inventoryEntry("LED Bulb 9W", "5", "100.00", "500.00")}`),
    voucher(`          <DATE>20260415</DATE>
          <GUID>cccccccc-0000-4000-8000-000000000003</GUID>
          <VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME>
          <VOUCHERNUMBER>RC/0001</VOUCHERNUMBER>
          <NARRATION>Receipt from Alpha Traders</NARRATION>
${ledgerEntry("HDFC Bank", "1180.00", true)}
${ledgerEntry("Alpha Traders", "1180.00", false)}`),
    voucher(`          <DATE>20260420</DATE>
          <GUID>cccccccc-0000-4000-8000-000000000004</GUID>
          <VOUCHERTYPENAME>Payment</VOUCHERTYPENAME>
          <VOUCHERNUMBER>PY/0001</VOUCHERNUMBER>
          <NARRATION>Payment to Beta Supplies</NARRATION>
${ledgerEntry("Beta Supplies", "500.00", true)}
${ledgerEntry("Cash", "500.00", false)}`),
    // Cancelled: stored with is_cancelled = true, excluded from projections.
    voucher(`          <DATE>20260422</DATE>
          <GUID>cccccccc-0000-4000-8000-000000000005</GUID>
          <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
          <VOUCHERNUMBER>SL/0002</VOUCHERNUMBER>
          <NARRATION>Cancelled sale</NARRATION>
          <ISCANCELLED>Yes</ISCANCELLED>
${ledgerEntry("Alpha Traders", "236.00", true)}
${ledgerEntry("Sales Local", "200.00", false)}
${ledgerEntry("Output CGST", "18.00", false)}
${ledgerEntry("Output SGST", "18.00", false)}`),
    // Unbalanced → quarantined.
    voucher(`          <DATE>20260425</DATE>
          <GUID>cccccccc-0000-4000-8000-000000000006</GUID>
          <VOUCHERTYPENAME>Journal</VOUCHERTYPENAME>
          <VOUCHERNUMBER>JR/0001</VOUCHERNUMBER>
          <NARRATION>Deliberately unbalanced fixture</NARRATION>
${ledgerEntry("Round Off", "100.00", true)}
${ledgerEntry("Cash", "90.00", false)}`),
    // Unknown ledger → quarantined.
    voucher(`          <DATE>20260426</DATE>
          <GUID>cccccccc-0000-4000-8000-000000000007</GUID>
          <VOUCHERTYPENAME>Journal</VOUCHERTYPENAME>
          <VOUCHERNUMBER>JR/0002</VOUCHERNUMBER>
          <NARRATION>References a ledger that was not imported</NARRATION>
${ledgerEntry("Ghost Ledger", "50.00", true)}
${ledgerEntry("Cash", "50.00", false)}`),
  ].join("\n"),
);

/** Every collection, in bridge upload order (parents before children). */
export const SAMPLE_COLLECTIONS: FixtureCollection[] = [
  { entity: "account_group", xml: GROUPS },
  { entity: "account", xml: LEDGERS },
  { entity: "unit", xml: UNITS },
  { entity: "currency", xml: CURRENCIES },
  { entity: "stock_group", xml: STOCK_GROUPS },
  { entity: "stock_category", xml: STOCK_CATEGORIES },
  { entity: "godown", xml: GODOWNS },
  { entity: "cost_centre", xml: COST_CENTRES },
  { entity: "voucher_type", xml: VOUCHER_TYPES },
  { entity: "stock_item", xml: STOCK_ITEMS },
  { entity: "voucher", xml: VOUCHERS },
];

export const EXPECTED = {
  groups: 10,
  ledgers: 9,
  units: 3,
  currencies: 2,
  stockGroups: 2,
  stockCategories: 1,
  godowns: 2,
  costCentres: 1,
  voucherTypes: 5,
  stockItems: 2,
  vouchers: 7,
  quarantinedVouchers: 2,
  committedVouchers: 5,
  /** Committed (non-cancelled) debit and credit totals. */
  debit: "3360.00",
  credit: "3360.00",
  /** Debit total including the cancelled voucher, which Tally still lists. */
  debitIncludingCancelled: "3596.00",
  stockLines: 2,
} as const;

/** Per-ledger closing balances as Tally reports them (Dr positive, Cr negative). */
export const EXPECTED_CLOSING: Record<string, string> = {
  Cash: "19500.00",
  "HDFC Bank": "51180.00",
  "Alpha Traders": "12500.00",
  "Beta Supplies": "-8400.00",
  "Sales Local": "-1000.00",
  "Purchase Local": "500.00",
  "Output CGST": "-90.00",
  "Output SGST": "-90.00",
  "Round Off": "0.00",
};
