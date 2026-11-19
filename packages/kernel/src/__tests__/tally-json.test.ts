import { describe, expect, it } from "vitest";
import {
  cleanTallyXml,
  decodeErpBuffer,
  extractEntity,
  extractTallyCompanyProfile,
  extractTallyCompanyProfileFromNodes,
  isBusyDocument,
  isTallyJsonContent,
  isTallyXmlContent,
  parseTallyJsonToXmlNode,
  parseXml,
  type LedgerRecord,
  type StockItemRecord,
  type VoucherRecord,
} from "../index";

describe("ERP buffer decoding, XML sanitizer, and Tally JSON parser", () => {
  it("decodes UTF-16 LE, UTF-16 BE, and UTF-8 BOM buffers accurately", () => {
    const sample =
      "<ENVELOPE><HEADER><TALLYREQUEST>Export</TALLYREQUEST></HEADER></ENVELOPE>";

    const utf16Le = Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from(sample, "utf16le"),
    ]);
    expect(decodeErpBuffer(utf16Le)).toBe(sample);

    const beBody = Buffer.from(sample, "utf16le");
    beBody.swap16();
    const utf16Be = Buffer.concat([Buffer.from([0xfe, 0xff]), beBody]);
    expect(decodeErpBuffer(utf16Be)).toBe(sample);

    const bomLessLe = Buffer.from(sample, "utf16le");
    expect(decodeErpBuffer(bomLessLe)).toBe(sample);

    const utf8Bom = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from(sample, "utf8"),
    ]);
    expect(decodeErpBuffer(utf8Bom)).toBe(sample);

    expect(isTallyXmlContent(decodeErpBuffer(utf16Le))).toBe(true);
  });

  it("cleans illegal Tally control bytes while preserving EOT Primary markers", () => {
    const dirty =
      '<ENVELOPE><DATA><GROUP NAME="A"><PARENT>&#4; Primary</PARENT><NARRATION>Hello\x00\x07\x1B&#7; World</NARRATION></GROUP></DATA></ENVELOPE>';
    const cleaned = cleanTallyXml(dirty);
    expect(cleaned).not.toContain("\u0000");
    expect(cleaned).not.toContain("\u0007");
    expect(cleaned).not.toContain("&#7;");
    const root = parseXml(cleaned);
    const groups = extractEntity(root, "account_group");
    expect(groups.records).toHaveLength(1);
    expect(
      (groups.records[0]!.payload as { parent?: string }).parent,
    ).toBeUndefined();
  });

  it("parses TallyPrime Master.json (ENVELOPE/IMPORTDATA/TALLYMESSAGE) with LANGUAGENAME.LIST and transactions", () => {
    const masterJson = JSON.stringify({
      ENVELOPE: {
        HEADER: { TALLYREQUEST: "Import Data" },
        BODY: {
          IMPORTDATA: {
            REQUESTDESC: {
              STATICVARIABLES: {
                SVCURRENTCOMPANY: "Nav Bharat Trading Corporation- Mundka",
              },
            },
            REQUESTDATA: {
              TALLYMESSAGE: [
                {
                  COMPANY: {
                    NAME: "Nav Bharat Trading Corporation- Mundka",
                    STATENAME: "Delhi",
                    GSTIN: "07AABCN1234F1Z5",
                    STARTINGFROM: "20260401",
                    BOOKSFROM: "20260401",
                  },
                },
                {
                  GROUP: {
                    NAME: "Sundry Debtors",
                    PARENT: "Current Assets",
                    GUID: "grp-001",
                  },
                },
                {
                  LEDGER: {
                    GUID: "led-001",
                    PARENT: "Sundry Debtors",
                    PARTYGSTIN: "07AAACR5055K1Z2",
                    OPENINGBALANCE: "-15000.50",
                    "LANGUAGENAME.LIST": {
                      "NAME.LIST": {
                        NAME: ["Rohan Hardware Pvt Ltd"],
                      },
                    },
                    "ADDRESS.LIST": [
                      "Plot 12, Mundka Industrial Area",
                      "New Delhi",
                    ],
                  },
                },
                {
                  LEDGER: {
                    NAME: "Sales A/c",
                    PARENT: "Sales Accounts",
                    GUID: "led-002",
                  },
                },
                {
                  UNIT: {
                    NAME: "Nos",
                    SYMBOL: "Nos",
                    ISSIMPLEUNIT: "Yes",
                  },
                },
                {
                  STOCKITEM: {
                    NAME: "Copper Winding Coil",
                    BASEUNITS: "Nos",
                    HSNCODE: "8544",
                    OPENINGBALANCE: "100 Nos",
                    OPENINGRATE: "250.00/Nos",
                    OPENINGVALUE: "25000.00",
                    "GSTDETAILS.LIST": [{ GSTRATE: "18" }],
                  },
                },
                {
                  VOUCHER: {
                    VCHTYPE: "Sales",
                    VOUCHERTYPENAME: "Sales",
                    VOUCHERNUMBER: "INV/26-27/001",
                    DATE: "20260415",
                    PARTYLEDGERNAME: "Rohan Hardware Pvt Ltd",
                    "ALLLEDGERENTRIES.LIST": [
                      {
                        LEDGERNAME: "Rohan Hardware Pvt Ltd",
                        ISDEEMEDPOSITIVE: "Yes",
                        AMOUNT: "-1180.00",
                      },
                      {
                        LEDGERNAME: "Sales A/c",
                        ISDEEMEDPOSITIVE: "No",
                        AMOUNT: "1180.00",
                      },
                    ],
                  },
                },
              ],
            },
          },
        },
      },
    });

    expect(isTallyJsonContent(masterJson, "Master.json")).toBe(true);
    expect(isBusyDocument(masterJson, "Master.json")).toBe(false);

    const profile = extractTallyCompanyProfile(masterJson);
    expect(profile.legalName).toBe("Nav Bharat Trading Corporation- Mundka");
    expect(profile.stateCode).toBe("07");
    expect(profile.gstin).toBe("07AABCN1234F1Z5");
    expect(profile.sourceFormat).toBe("json");

    const root = parseTallyJsonToXmlNode(masterJson, "Master.json");

    const groups = extractEntity(root, "account_group");
    expect(groups.records).toHaveLength(1);
    expect(groups.records[0]!.sourceName).toBe("Sundry Debtors");

    const ledgers = extractEntity(root, "account");
    expect(ledgers.records).toHaveLength(2);
    const party = ledgers.records[0]!.payload as LedgerRecord;
    expect(party.name).toBe("Rohan Hardware Pvt Ltd");
    expect(party.gstin).toBe("07AAACR5055K1Z2");
    expect(party.openingBalance).toBe("-15000.50");
    expect(party.addresses).toEqual([
      "Plot 12, Mundka Industrial Area",
      "New Delhi",
    ]);

    const units = extractEntity(root, "unit");
    expect(units.records).toHaveLength(1);

    const items = extractEntity(root, "stock_item");
    expect(items.records).toHaveLength(1);
    const item = items.records[0]!.payload as StockItemRecord;
    expect(item.hsnSac).toBe("8544");
    expect(item.baseUnit).toBe("Nos");

    const vouchers = extractEntity(root, "voucher");
    expect(vouchers.records).toHaveLength(1);
    const vch = vouchers.records[0]!.payload as VoucherRecord;
    expect(vch.number).toBe("INV/26-27/001");
    expect(vch.date).toBe("2026-04-15");
    expect(vch.totalAmount).toBe("1180.00");
  });

  it("parses flat Tally JSON exports while leaving BUSY JSON for BUSY parser", () => {
    const flatTally = JSON.stringify({
      groups: [{ NAME: "Indirect Expenses", PARENT: "Primary" }],
      ledgers: [
        {
          NAME: "Office Rent",
          PARENT: "Indirect Expenses",
          OPENINGBALANCE: "-5000",
        },
      ],
      stockItems: [
        { NAME: "A4 Paper Ream", BASEUNITS: "Nos", HSNCODE: "4802" },
      ],
    });
    expect(isTallyJsonContent(flatTally, "export.json")).toBe(true);
    const root = parseTallyJsonToXmlNode(flatTally);
    expect(extractEntity(root, "account").records).toHaveLength(1);
    expect(extractEntity(root, "stock_item").records).toHaveLength(1);

    const busyJson = JSON.stringify({
      companyName: "Busy Traders",
      accounts: [{ name: "Cash", parent: "Cash-in-Hand", openingDr: "1000" }],
    });
    expect(isTallyJsonContent(busyJson, "busy.json")).toBe(false);
    expect(isBusyDocument(busyJson, "busy.json")).toBe(true);
  });

  it("extracts TallyPrime 3+/4+/5+ Company & TaxUnit profile fields without leaking customer PARTYGSTIN", () => {
    const companyRoot = parseXml(`<ENVELOPE><BODY><DATA><COLLECTION>
      <COMPANY NAME="Nav Bharat Trading Corporation- Mundka">
        <NAME>Nav Bharat Trading Corporation- Mundka</NAME>
        <BASICCOMPANYFORMALNAME>Nav Bharat Trading Corporation</BASICCOMPANYFORMALNAME>
        <ADDRESS.LIST><ADDRESS>Ind Area Vill Mundka Kh No 87/1 Rohtak Road</ADDRESS><ADDRESS>New Delhi-110041</ADDRESS></ADDRESS.LIST>
        <PRIORSTATENAME>Delhi</PRIORSTATENAME>
        <PINCODE>110041</PINCODE>
        <MOBILENUMBER>+91 - 9711599345, 9953001733</MOBILENUMBER>
        <EMAIL>INFO.NAVBHARAT@GMAIL.COM</EMAIL>
        <STARTINGFROM>20260401</STARTINGFROM>
        <BOOKSFROM>20260401</BOOKSFROM>
      </COMPANY>
      <LEDGER NAME="Random Customer"><PARTYGSTIN>27AAACR5055K1Z2</PARTYGSTIN></LEDGER>
    </COLLECTION></DATA></BODY></ENVELOPE>`);

    const taxUnitRoot = parseXml(`<ENVELOPE><BODY><DATA><COLLECTION>
      <TAXUNIT NAME="Default Tax Unit">
        <NAME>Default Tax Unit</NAME>
        <STATENAME>Delhi</STATENAME>
        <GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>
        <GSTREGNUMBER>07AADPA0637L1Z0</GSTREGNUMBER>
      </TAXUNIT>
    </COLLECTION></DATA></BODY></ENVELOPE>`);

    const profile = extractTallyCompanyProfileFromNodes(
      [companyRoot, taxUnitRoot],
      {
        targetCompanyName: "Nav Bharat Trading Corporation- Mundka",
        sourceFormat: "xml",
      },
    );

    expect(profile.legalName).toBe("Nav Bharat Trading Corporation- Mundka");
    expect(profile.tradeName).toBe("Nav Bharat Trading Corporation");
    expect(profile.gstin).toBe("07AADPA0637L1Z0");
    expect(profile.pan).toBe("AADPA0637L");
    expect(profile.gstRegistrationType).toBe("regular");
    expect(profile.stateCode).toBe("07");
    expect(profile.stateName).toBe("Delhi");
    expect(profile.pincode).toBe("110041");
    expect(profile.phone).toBe("+91 - 9711599345, 9953001733");
    expect(profile.email).toBe("info.navbharat@gmail.com");
    expect(profile.address).toContain("Ind Area Vill Mundka");

    // Also verify XML missing GSTIN does NOT steal customer ledger PARTYGSTIN
    const noGstinProfile = extractTallyCompanyProfileFromNodes([companyRoot]);
    expect(noGstinProfile.gstin).toBeUndefined();
    expect(noGstinProfile.stateCode).toBe("07");
  });
});
