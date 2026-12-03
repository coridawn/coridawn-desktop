import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import {
  createSql,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
  withUserTx,
} from "@indisoftpro/db";
import {
  parseTallyQuantity,
  parseTallyRate,
  runImport,
  stageTallyXml,
} from "../index";
import { extractEntity } from "../migration/tally";
import { parseXml } from "../migration/xml";

const url = process.env.DATABASE_URL;
const owner = `tally-overhaul-${Date.now()}`;

let ownerSql: ReturnType<typeof createSql>;
let appSql: ReturnType<typeof createSql>;
let companyId = "";
let jobId = "";

describe("TallyPrime Integrity Overhaul: Alt Units, HSN/GST, Inherited Tax, Stock Movements", () => {
  beforeAll(async () => {
    validateDbTarget(url);
    ownerSql = createSql(url);
    appSql = createSql(url!.replace(/\/\/[^:]+:[^@]+@/, "//app:app@"));

    await ownerSql.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${owner}, true)`;
      const [co] = await tx`
        INSERT INTO company (legal_name, owner_user_id, books_begin_date)
        VALUES (${`Tally Overhaul Test ${owner}`}, ${owner}, '2026-04-01'::date)
        RETURNING id
      `;
      companyId = String(co!.id);
      await tx`
        INSERT INTO membership (company_id, user_id, role, is_active)
        VALUES (${companyId}::uuid, ${owner}, 'owner', true)
      `;
      await tx`
        INSERT INTO fiscal_year (company_id, name, start_date, end_date, is_closed)
        VALUES (${companyId}::uuid, 'FY 2026-27', '2026-04-01'::date, '2027-03-31'::date, false)
      `;
    });

    await withTenantTx(ownerSql, companyId, owner, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
    });

    jobId = await withUserTx(appSql, owner, async (tx) => {
      const rows = (await tx.execute(sql`
        INSERT INTO import_job (user_id, company_id, source_type, stage, source_company, tally_meta, expires_at)
        VALUES (${owner}, ${companyId}::uuid, 'tally_bridge', 'receiving', 'Overhaul Co', '{}'::jsonb, NOW() + interval '1 day')
        RETURNING id
      `)) as unknown as Array<{ id: string }>;
      return String(rows[0]!.id);
    });
  }, 60_000);

  afterAll(async () => {
    if (companyId) {
      await ownerSql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await ownerSql.end();
    await appSql.end();
  }, 60_000);

  it("never concatenates digits across dual/alternate units or unit suffixes", () => {
    for (const sample of [
      "36 kg = 9 pcs",
      "36 kg + 9 pcs",
      "36 kg (9 pcs)",
      "36 kg 9 pcs",
    ]) {
      const parsed = parseTallyQuantity(sample);
      expect(parsed).not.toBeNull();
      expect(parsed!.quantity).toBe("36.0000");
      expect(parsed!.unit.toLowerCase()).toBe("kg");
      expect(parsed!.alternateQty).toBe("9.0000");
      expect(parsed!.alternateUnit?.toLowerCase()).toBe("pcs");
    }

    const m2 = parseTallyQuantity("36.00 m2");
    expect(m2).not.toBeNull();
    expect(m2!.quantity).toBe("36.0000");
    expect(m2!.unit).toBe("m2");

    const perTen = parseTallyRate("100.00/10 nos");
    expect(perTen).not.toBeNull();
    expect(perTen!.rate).toBe("100.00");
    expect(perTen!.perQty).toBe("10");
    expect(perTen!.perBaseRate).toBe("10.00");
    expect(perTen!.unit?.toLowerCase()).toBe("nos");
  });

  it("parses TallyPrime 3.x/4.x HSN/GST details, compound units, cost centres, batches & movements end-to-end", async () => {
    const unitsXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <UNIT NAME="kg" ISBASEUNIT="Yes"><NAME>kg</NAME><ORIGINALNAME>Kilograms</ORIGINALNAME><ISSIMPLEUNIT>Yes</ISSIMPLEUNIT><DECIMALPLACES>2</DECIMALPLACES><GUID>u-kg</GUID></UNIT>
      <UNIT NAME="pcs" ISBASEUNIT="Yes"><NAME>pcs</NAME><ORIGINALNAME>Pieces</ORIGINALNAME><ISSIMPLEUNIT>Yes</ISSIMPLEUNIT><DECIMALPLACES>0</DECIMALPLACES><GUID>u-pcs</GUID></UNIT>
      <UNIT NAME="kg of 4 pcs"><NAME>kg of 4 pcs</NAME><ISSIMPLEUNIT>No</ISSIMPLEUNIT><BASEUNITS>kg</BASEUNITS><ADDITIONALUNITS>pcs</ADDITIONALUNITS><CONVERSION>4</CONVERSION><GUID>u-cmp</GUID></UNIT>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const stockGroupsXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <STOCKGROUP NAME="Steel Fasteners">
        <NAME>Steel Fasteners</NAME>
        <GUID>sg-steel-1</GUID>
        <COSTINGMETHOD>Avg. Cost</COSTINGMETHOD>
        <HSNDETAILS.LIST>
          <APPLICABLEFROM>20240401</APPLICABLEFROM>
          <HSNCODE>73180000</HSNCODE>
        </HSNDETAILS.LIST>
        <HSNDETAILS.LIST>
          <APPLICABLEFROM>20250401</APPLICABLEFROM>
          <HSNCODE>73181500</HSNCODE>
          <HSNDESCRIPTION>Screws bolts and nuts</HSNDESCRIPTION>
        </HSNDETAILS.LIST>
        <GSTDETAILS.LIST>
          <APPLICABLEFROM>20250401</APPLICABLEFROM>
          <TAXABILITY>Taxable</TAXABILITY>
          <STATEWISEDETAILS.LIST>
            <STATENAME>Any</STATENAME>
            <RATEDETAILS.LIST><GSTRATEDUTYHEAD>CGST</GSTRATEDUTYHEAD><GSTRATE>9</GSTRATE></RATEDETAILS.LIST>
            <RATEDETAILS.LIST><GSTRATEDUTYHEAD>SGST/UTGST</GSTRATEDUTYHEAD><GSTRATE>9</GSTRATE></RATEDETAILS.LIST>
            <RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD><GSTRATE>18</GSTRATE></RATEDETAILS.LIST>
            <RATEDETAILS.LIST><GSTRATEDUTYHEAD>Cess</GSTRATEDUTYHEAD><GSTRATE>0</GSTRATE></RATEDETAILS.LIST>
          </STATEWISEDETAILS.LIST>
        </GSTDETAILS.LIST>
      </STOCKGROUP>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const costCentresXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <COSTCENTRE NAME="North Region">
        <NAME>North Region</NAME>
        <GUID>cc-north</GUID>
        <CATEGORY>Sales Channels</CATEGORY>
      </COSTCENTRE>
      <COSTCENTRE NAME="Delhi Hub">
        <NAME>Delhi Hub</NAME>
        <PARENT>North Region</PARENT>
        <GUID>cc-delhi</GUID>
      </COSTCENTRE>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const godownsXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <GODOWN NAME="Warehouse A"><NAME>Warehouse A</NAME><GUID>gd-a</GUID></GODOWN>
      <GODOWN NAME="Warehouse B"><NAME>Warehouse B</NAME><GUID>gd-b</GUID></GODOWN>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const ledgersXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <LEDGER NAME="Apex Traders">
        <NAME>Apex Traders</NAME>
        <PARENT>Sundry Debtors</PARENT>
        <GUID>ld-apex</GUID>
        <LEDGERGSTREGDETAILS.LIST>
          <APPLICABLEFROM>20250401</APPLICABLEFROM>
          <GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>
          <GSTIN>27SYNTH0000A1ZK</GSTIN>
          <STATE>Maharashtra</STATE>
        </LEDGERGSTREGDETAILS.LIST>
        <OPENINGBALANCE>-11800.00</OPENINGBALANCE>
      </LEDGER>
      <LEDGER NAME="GST Sales">
        <NAME>GST Sales</NAME>
        <PARENT>Sales Accounts</PARENT>
        <GUID>ld-sales</GUID>
      </LEDGER>
      <LEDGER NAME="GST Purchase">
        <NAME>GST Purchase</NAME>
        <PARENT>Purchase Accounts</PARENT>
        <GUID>ld-purch</GUID>
      </LEDGER>
      <LEDGER NAME="Vendor Corp">
        <NAME>Vendor Corp</NAME>
        <PARENT>Sundry Creditors</PARENT>
        <GUID>ld-vendor</GUID>
        <PARTYGSTIN>27DUMMY0000B1Z3</PARTYGSTIN>
        <LEDSTATENAME>Maharashtra</LEDSTATENAME>
        <OPENINGBALANCE>5000.00</OPENINGBALANCE>
      </LEDGER>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const stockItemsXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <STOCKITEM NAME="Hex Bolt M12">
        <NAME>Hex Bolt M12</NAME>
        <PARENT>Steel Fasteners</PARENT>
        <GUID>si-bolt</GUID>
        <BASEUNITS>kg</BASEUNITS>
        <ADDITIONALUNITS>pcs</ADDITIONALUNITS>
        <CONVERSION>1</CONVERSION>
        <DENOMINATOR>4</DENOMINATOR>
        <GSTTYPEOFSUPPLY>Goods</GSTTYPEOFSUPPLY>
        <OPENINGBALANCE>36 kg = 9 pcs</OPENINGBALANCE>
        <OPENINGRATE>100.00/kg</OPENINGRATE>
        <OPENINGVALUE>-3600.00</OPENINGVALUE>
        <BATCHALLOCATIONS.LIST>
          <GODOWNNAME>Warehouse A</GODOWNNAME>
          <BATCHNAME>B-01</BATCHNAME>
          <OPENINGBALANCE>20 kg = 5 pcs</OPENINGBALANCE>
          <OPENINGRATE>100.00/kg</OPENINGRATE>
          <OPENINGVALUE>-2000.00</OPENINGVALUE>
        </BATCHALLOCATIONS.LIST>
        <BATCHALLOCATIONS.LIST>
          <GODOWNNAME>Warehouse B</GODOWNNAME>
          <BATCHNAME>B-02</BATCHNAME>
          <OPENINGBALANCE>16 kg = 4 pcs</OPENINGBALANCE>
          <OPENINGRATE>100.00/kg</OPENINGRATE>
          <OPENINGVALUE>-1600.00</OPENINGVALUE>
        </BATCHALLOCATIONS.LIST>
      </STOCKITEM>
      <STOCKITEM NAME="CAD Consulting Fee">
        <NAME>CAD Consulting Fee</NAME>
        <GUID>si-svc</GUID>
        <GSTTYPEOFSUPPLY>Services</GSTTYPEOFSUPPLY>
        <HSNDETAILS.LIST>
          <APPLICABLEFROM>20250401</APPLICABLEFROM>
          <HSNCODE>998314</HSNCODE>
        </HSNDETAILS.LIST>
        <GSTDETAILS.LIST>
          <APPLICABLEFROM>20250401</APPLICABLEFROM>
          <TAXABILITY>Taxable</TAXABILITY>
          <STATEWISEDETAILS.LIST>
            <STATENAME>Any</STATENAME>
            <RATEDETAILS.LIST><GSTRATEDUTYHEAD>CGST</GSTRATEDUTYHEAD><GSTRATE>9</GSTRATE></RATEDETAILS.LIST>
            <RATEDETAILS.LIST><GSTRATEDUTYHEAD>SGST/UTGST</GSTRATEDUTYHEAD><GSTRATE>9</GSTRATE></RATEDETAILS.LIST>
            <RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD><GSTRATE>18</GSTRATE></RATEDETAILS.LIST>
          </STATEWISEDETAILS.LIST>
        </GSTDETAILS.LIST>
      </STOCKITEM>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const vouchersXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <VOUCHER VCHTYPE="Purchase" ACTION="Create">
        <DATE>20260405</DATE>
        <GUID>vch-pur-1</GUID>
        <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
        <VOUCHERNUMBER>PUR-001</VOUCHERNUMBER>
        <PARTYLEDGERNAME>Vendor Corp</PARTYLEDGERNAME>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>GST Purchase</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>-1000.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Vendor Corp</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>1000.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLINVENTORYENTRIES.LIST>
          <STOCKITEMNAME>Hex Bolt M12</STOCKITEMNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <RATE>100.00/kg</RATE>
          <AMOUNT>-1000.00</AMOUNT>
          <ACTUALQTY>10 kg = 2.5 pcs</ACTUALQTY>
          <BILLEDQTY>10 kg = 2.5 pcs</BILLEDQTY>
        </ALLINVENTORYENTRIES.LIST>
      </VOUCHER>
      <VOUCHER VCHTYPE="Sales" ACTION="Create">
        <DATE>20260410</DATE>
        <GUID>vch-sal-1</GUID>
        <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
        <VOUCHERNUMBER>SAL-001</VOUCHERNUMBER>
        <PARTYLEDGERNAME>Apex Traders</PARTYLEDGERNAME>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Apex Traders</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>-400.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>GST Sales</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>400.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLINVENTORYENTRIES.LIST>
          <STOCKITEMNAME>Hex Bolt M12</STOCKITEMNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <RATE>100.00/kg</RATE>
          <AMOUNT>400.00</AMOUNT>
          <ACTUALQTY>4 kg = 1 pcs</ACTUALQTY>
          <BILLEDQTY>4 kg = 1 pcs</BILLEDQTY>
        </ALLINVENTORYENTRIES.LIST>
      </VOUCHER>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    // Verify raw XML parse shapes directly
    const parsedItems = extractEntity(
      parseXml(stockItemsXml),
      "stock_item",
    ).records;
    expect(parsedItems).toHaveLength(2);
    const boltParsed = parsedItems[0]!.payload as Record<string, unknown>;
    expect(Number(boltParsed.openingQuantity)).toBe(36);
    expect(Number(boltParsed.openingAlternateQty)).toBe(9);
    expect(boltParsed.baseUnit).toBe("kg");
    expect(boltParsed.altUnit).toBe("pcs");
    expect(boltParsed.itemType).toBe("stock");
    const svcParsed = parsedItems[1]!.payload as Record<string, unknown>;
    expect(svcParsed.itemType).toBe("service");
    expect(svcParsed.hsnSac).toBe("998314");
    expect(Number(svcParsed.gstRate)).toBe(18);

    const parsedLedgers = extractEntity(
      parseXml(ledgersXml),
      "account",
    ).records;
    const apexPayload = parsedLedgers.find(
      (l) => (l.payload as Record<string, unknown>).name === "Apex Traders",
    )?.payload as Record<string, unknown>;
    expect(apexPayload.gstin).toBe("27SYNTH0000A1ZK");
    expect(Number(apexPayload.openingBalance)).toBe(-11800);

    for (const [hint, xml] of [
      ["unit", unitsXml],
      ["stock_group", stockGroupsXml],
      ["cost_centre", costCentresXml],
      ["godown", godownsXml],
      ["ledger", ledgersXml],
      ["stock_item", stockItemsXml],
      ["voucher", vouchersXml],
    ] as const) {
      await withTenantTx(appSql, companyId, owner, (tx) =>
        stageTallyXml(tx, {
          jobId,
          userId: owner,
          companyId,
          entityHint: hint,
          xml,
        }),
      );
    }

    const summary = await withTenantTx(appSql, companyId, owner, (tx) =>
      runImport(tx, {
        companyId,
        userId: owner,
        jobId,
        commitMode: "atomic",
      }),
    );
    expect(summary.quarantined).toBe(0);

    // Check DB persisted state via ownerSql
    const items = await ownerSql<
      Array<{
        id: string;
        name: string;
        item_type: string;
        base_unit: string;
        alt_unit: string | null;
        hsn_sac: string | null;
        gst_rate: string | null;
        opening_quantity: string;
        opening_rate: string;
        opening_value: string;
      }>
    >`
      SELECT id, name, item_type, base_unit, alt_unit, hsn_sac, gst_rate::text,
             opening_quantity::text, opening_rate::text, opening_value::text
      FROM stock_item
      WHERE company_id = ${companyId}::uuid
    `;
    const bolt = items.find((i) => i.name === "Hex Bolt M12")!;
    const svc = items.find((i) => i.name === "CAD Consulting Fee")!;

    expect(bolt).toBeDefined();
    expect(bolt.item_type).toBe("stock");
    expect(bolt.base_unit).toBe("kg");
    expect(bolt.alt_unit).toBe("pcs");
    expect(bolt.hsn_sac).toBe("73181500"); // inherited from StockGroup!
    expect(Number(bolt.gst_rate)).toBe(18); // inherited from StockGroup!
    expect(Number(bolt.opening_quantity)).toBe(36);
    expect(Number(bolt.opening_rate)).toBe(100);
    expect(Number(bolt.opening_value)).toBe(3600);

    expect(svc.item_type).toBe("service");
    expect(svc.hsn_sac).toBe("998314");
    expect(Number(svc.gst_rate)).toBe(18);

    // Verify opening (36 across 2 batches) + purchase (10) - sales (4) == 42!
    const movements = await ownerSql<
      Array<{
        kind: string;
        direction: string;
        quantity: string;
        value: string;
      }>
    >`
      SELECT kind, direction, quantity::text, value::text
      FROM stock_movement
      WHERE company_id = ${companyId}::uuid AND stock_item_id = ${bolt.id}::uuid
    `;
    const openingMoves = movements.filter((m) => m.kind === "opening");
    expect(openingMoves).toHaveLength(2);
    const totalIn = movements
      .filter((m) => m.direction === "in")
      .reduce((acc, m) => acc + Number(m.quantity), 0);
    const totalOut = movements
      .filter((m) => m.direction === "out")
      .reduce((acc, m) => acc + Number(m.quantity), 0);
    expect(totalIn - totalOut).toBe(42); // 36 + 10 - 4 = 42!

    // Cost centre hierarchy linked properly
    const costCentres = await ownerSql<
      Array<{ name: string; parent_id: string | null }>
    >`
      SELECT name, parent_id::text FROM cost_centre WHERE company_id = ${companyId}::uuid
    `;
    const delhi = costCentres.find((c) => c.name === "Delhi Hub");
    expect(delhi?.parent_id).not.toBeNull();
  }, 60_000);

  it("never misclassifies physical goods as Service when GSTTYPEOFSUPPLY or BASEUNITS is omitted", () => {
    const itemsXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <STOCKITEM NAME="Tile Grout 50kg">
        <NAME>Tile Grout 50kg</NAME>
        <GUID>cls-1</GUID>
        <BASEUNITS>kg</BASEUNITS>
        <HSNDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM><HSNCODE>32141000</HSNCODE></HSNDETAILS.LIST>
      </STOCKITEM>
      <STOCKITEM NAME="Adhesive Tape 24mmx10mtr">
        <NAME>Adhesive Tape 24mmx10mtr</NAME>
        <GUID>cls-2</GUID>
        <BASEUNITS>mtr</BASEUNITS>
        <HSNCODE>39199090</HSNCODE>
      </STOCKITEM>
      <STOCKITEM NAME="Glass Cleaner 500ml Omitted SupplyAndUnit">
        <NAME>Glass Cleaner 500ml Omitted SupplyAndUnit</NAME>
        <GUID>cls-3</GUID>
        <HSNCODE>3402</HSNCODE>
      </STOCKITEM>
      <STOCKITEM NAME="AMC Annual Service">
        <NAME>AMC Annual Service</NAME>
        <GUID>cls-4</GUID>
        <GSTTYPEOFSUPPLY>Services</GSTTYPEOFSUPPLY>
        <HSNCODE>998719</HSNCODE>
      </STOCKITEM>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const parsed = extractEntity(parseXml(itemsXml), "stock_item").records;
    expect(parsed).toHaveLength(4);
    const byName = new Map(
      parsed.map((r) => {
        const p = r.payload as Record<string, unknown>;
        return [String(p.name), p];
      }),
    );
    expect(byName.get("Tile Grout 50kg")?.itemType).toBe("stock");
    expect(byName.get("Adhesive Tape 24mmx10mtr")?.itemType).toBe("stock");
    expect(
      byName.get("Glass Cleaner 500ml Omitted SupplyAndUnit")?.itemType,
    ).toBe("stock");
    expect(byName.get("AMC Annual Service")?.itemType).toBe("service");
  });
});
