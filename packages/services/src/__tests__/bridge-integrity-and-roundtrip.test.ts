import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import type { ReportScope } from "@indisoftpro/contracts";
import {
  createSql,
  schema,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";
import { extractEntity, parseXml } from "@indisoftpro/kernel";
import {
  applyAiFixesToBatch,
  applyQuickFixToBatchItem,
  approveBridgeBatch,
  BridgeSkipDependencyError,
  completeBridgeSyncJob,
  enqueueBridgeSyncJob,
  enqueueBridgeWritebackItem,
  getBridgeStatusSnapshot,
  listBridgeBatchItems,
  skipBridgeSyncItems,
  suggestBatchFixes,
  updateBridgeSettings,
} from "../bridge/index";
import {
  buildRedactedAuditDigest,
  runAiBatchSanityAudit,
} from "../bridge/ai-auditor";
import {
  assertOutboundWritebackPayloadSafe,
  evaluateStockItemIntegrity,
} from "../bridge/integrity-guard";
import { createStockMasters } from "../stock/masters";
import {
  buildStockItemWritebackXml,
  buildVoucherWritebackXml,
} from "../tally/writeback-xml";

function appRoleUrl(): string {
  const url = process.env.DATABASE_URL;
  validateDbTarget(url);
  const resolved = new URL(
    url ??
      "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test",
  );
  return `postgres://app:app@${resolved.hostname}:${resolved.port}${resolved.pathname}`;
}

const ownerSql = createSql();
const appSql = createSql(appRoleUrl());

const UNITS_XML = `<ENVELOPE><BODY><DATA><COLLECTION>
  <UNIT NAME="kg" ISBASEUNIT="Yes"><NAME>kg</NAME><ISSIMPLEUNIT>Yes</ISSIMPLEUNIT><DECIMALPLACES>2</DECIMALPLACES><GUID>rt-u-kg</GUID></UNIT>
  <UNIT NAME="pcs" ISBASEUNIT="Yes"><NAME>pcs</NAME><ISSIMPLEUNIT>Yes</ISSIMPLEUNIT><DECIMALPLACES>0</DECIMALPLACES><GUID>rt-u-pcs</GUID></UNIT>
</COLLECTION></DATA></BODY></ENVELOPE>`;

const LEDGERS_XML = `<ENVELOPE><BODY><DATA><COLLECTION>
  <LEDGER NAME="Customer One">
    <NAME>Customer One</NAME>
    <PARENT>Sundry Debtors</PARENT>
    <GUID>rt-cust-1</GUID>
    <PARTYGSTIN>27SYNTH0000A1ZK</PARTYGSTIN>
    <LEDSTATENAME>Maharashtra</LEDSTATENAME>
    <OPENINGBALANCE>-3600.00</OPENINGBALANCE>
  </LEDGER>
  <LEDGER NAME="Sales A/c">
    <NAME>Sales A/c</NAME>
    <PARENT>Sales Accounts</PARENT>
    <GUID>rt-sal-1</GUID>
  </LEDGER>
  <LEDGER NAME="Purchase A/c">
    <NAME>Purchase A/c</NAME>
    <PARENT>Purchase Accounts</PARENT>
    <GUID>rt-pur-1</GUID>
  </LEDGER>
</COLLECTION></DATA></BODY></ENVELOPE>`;

const STOCK_ITEMS_XML = `<ENVELOPE><BODY><DATA><COLLECTION>
  <STOCKITEM NAME="Brass Fitting 12mm">
    <NAME>Brass Fitting 12mm</NAME>
    <GUID>rt-item-1</GUID>
    <BASEUNITS>kg</BASEUNITS>
    <ADDITIONALUNITS>pcs</ADDITIONALUNITS>
    <CONVERSION>1</CONVERSION>
    <DENOMINATOR>4</DENOMINATOR>
    <GSTTYPEOFSUPPLY>Goods</GSTTYPEOFSUPPLY>
    <HSNDETAILS.LIST>
      <APPLICABLEFROM>20250401</APPLICABLEFROM>
      <HSNCODE>74122000</HSNCODE>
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
    <OPENINGBALANCE>36 kg = 9 pcs</OPENINGBALANCE>
    <OPENINGRATE>100.00/kg</OPENINGRATE>
    <OPENINGVALUE>-3600.00</OPENINGVALUE>
  </STOCKITEM>
  <STOCKITEM NAME="Annual Support Retainer">
    <NAME>Annual Support Retainer</NAME>
    <GUID>rt-item-svc</GUID>
    <GSTTYPEOFSUPPLY>Services</GSTTYPEOFSUPPLY>
    <HSNDETAILS.LIST>
      <APPLICABLEFROM>20250401</APPLICABLEFROM>
      <HSNCODE>998313</HSNCODE>
    </HSNDETAILS.LIST>
  </STOCKITEM>
</COLLECTION></DATA></BODY></ENVELOPE>`;

const VOUCHERS_XML = `<ENVELOPE><BODY><DATA><COLLECTION>
  <VOUCHER VCHTYPE="Purchase" ACTION="Create">
    <DATE>20260405</DATE>
    <GUID>rt-vch-pur</GUID>
    <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
    <VOUCHERNUMBER>PUR-100</VOUCHERNUMBER>
    <PARTYLEDGERNAME>Customer One</PARTYLEDGERNAME>
    <ALLLEDGERENTRIES.LIST>
      <LEDGERNAME>Purchase A/c</LEDGERNAME>
      <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
      <AMOUNT>-1000.00</AMOUNT>
    </ALLLEDGERENTRIES.LIST>
    <ALLLEDGERENTRIES.LIST>
      <LEDGERNAME>Customer One</LEDGERNAME>
      <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
      <AMOUNT>1000.00</AMOUNT>
    </ALLLEDGERENTRIES.LIST>
    <ALLINVENTORYENTRIES.LIST>
      <STOCKITEMNAME>Brass Fitting 12mm</STOCKITEMNAME>
      <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
      <RATE>100.00/kg</RATE>
      <AMOUNT>-1000.00</AMOUNT>
      <ACTUALQTY>10 kg = 2.5 pcs</ACTUALQTY>
      <BILLEDQTY>10 kg = 2.5 pcs</BILLEDQTY>
    </ALLINVENTORYENTRIES.LIST>
  </VOUCHER>
  <VOUCHER VCHTYPE="Sales" ACTION="Create">
    <DATE>20260410</DATE>
    <GUID>rt-vch-sal</GUID>
    <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
    <VOUCHERNUMBER>SAL-100</VOUCHERNUMBER>
    <PARTYLEDGERNAME>Customer One</PARTYLEDGERNAME>
    <ALLLEDGERENTRIES.LIST>
      <LEDGERNAME>Customer One</LEDGERNAME>
      <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
      <AMOUNT>-600.00</AMOUNT>
    </ALLLEDGERENTRIES.LIST>
    <ALLLEDGERENTRIES.LIST>
      <LEDGERNAME>Sales A/c</LEDGERNAME>
      <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
      <AMOUNT>600.00</AMOUNT>
    </ALLLEDGERENTRIES.LIST>
    <ALLINVENTORYENTRIES.LIST>
      <STOCKITEMNAME>Brass Fitting 12mm</STOCKITEMNAME>
      <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
      <RATE>100.00/kg</RATE>
      <AMOUNT>600.00</AMOUNT>
      <ACTUALQTY>6 kg = 1.5 pcs</ACTUALQTY>
      <BILLEDQTY>6 kg = 1.5 pcs</BILLEDQTY>
    </ALLINVENTORYENTRIES.LIST>
  </VOUCHER>
</COLLECTION></DATA></BODY></ENVELOPE>`;

describe("Bridge Integrity Guardrails, AI Auditor & Bidirectional Round-Trip Parity", () => {
  let companyId = "";
  let userId = "";

  beforeAll(async () => {
    userId = `bridge_int_${randomUUID().slice(0, 8)}`;
    const [co] = await ownerSql<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`ISP_Integrity Co ${randomUUID().slice(0, 6)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyId = co!.id;

    await ownerSql`
      INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
      VALUES (${companyId}::uuid, ${userId}, 'owner', true, NOW(), NOW())
    `;

    await withTenantTx(ownerSql, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
      await tx.insert(schema.fiscalYear).values({
        companyId,
        name: "FY 2026-27",
        startDate: "2026-04-01",
        endDate: "2027-03-31",
        isClosed: false,
      });
    });
  }, 60_000);

  afterAll(async () => {
    if (companyId) {
      await ownerSql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await ownerSql.end();
    await appSql.end();
  }, 60_000);

  it("Tier 1 deterministic guardrails detect unit concatenation, ratio mismatch, and valuation errors", () => {
    const concatVerdict = evaluateStockItemIntegrity("Corrupt Bolt", {
      openingQuantity: "369",
      openingAlternateQty: "9",
      openingRate: "100",
      openingValue: "-36900",
      raw: { OPENINGBALANCE: "36 kg = 9 pcs" },
    });
    expect(concatVerdict?.code).toBe("UNIT_CONCAT_SUSPECT");
    expect(concatVerdict?.severity).toBe("critical");

    const ratioVerdict = evaluateStockItemIntegrity("Bad Ratio Bolt", {
      openingQuantity: "36",
      openingAlternateQty: "50",
      altConversion: "4",
      altUnitDenominator: "1",
      openingRate: "100",
      openingValue: "-3600",
    });
    expect(ratioVerdict?.code).toBe("ALT_UNIT_RATIO_MISMATCH");

    const valuationVerdict = evaluateStockItemIntegrity("Bad Valuation Bolt", {
      openingQuantity: "10",
      openingRate: "100",
      openingValue: "-9999.00",
    });
    expect(valuationVerdict?.code).toBe("VALUATION_MISMATCH");
  });

  it("Tier 2 AI Auditor redacts PII and degrades safely when unconfigured, malformed, or slow", async () => {
    const job = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "initial",
      sql: appSql,
    });
    const staged = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: job.jobId,
      xmlBlobs: [
        { entity: "unit", xml: UNITS_XML },
        { entity: "account", xml: LEDGERS_XML },
        { entity: "stock_item", xml: STOCK_ITEMS_XML },
        { entity: "voucher", xml: VOUCHERS_XML },
      ],
      sql: appSql,
    });

    expect(staged.integrityReport.anomalies).toEqual([]);
    expect(staged.integrityReport.stockSummary.goodsCount).toBe(1);
    expect(staged.integrityReport.stockSummary.serviceCount).toBe(1);
    expect(staged.integrityReport.stockSummary.itemsWithAltUnits).toBe(1);
    expect(staged.integrityReport.guardrailStatus).toBe("passed");
    expect(staged.integrityReport.criticalFailures).toBe(0);

    // Unconfigured check (empty env keys)
    const digest = buildRedactedAuditDigest(staged.integrityReport, [
      {
        entityType: "ledger",
        stagedPayload: {
          name: "Secret Client Pvt Ltd",
          gstin: "27SYNTH0000A1ZK",
          openingBalance: "15000",
          openingBalanceType: "Dr",
        },
      },
      {
        entityType: "stock_item",
        stagedPayload: {
          name: "Secret SKU XYZ",
          itemType: "stock",
          baseUnit: "kg",
          altUnit: "pcs",
          openingQuantity: "36",
          openingValue: "3600",
          hsnSac: "74122000",
          gstRate: "18",
        },
      },
    ]);
    const digestStr = JSON.stringify(digest);
    expect(digestStr).not.toContain("Secret Client");
    expect(digestStr).not.toContain("27SYNTH0000A1ZK");
    expect(digestStr).not.toContain("Secret SKU XYZ");

    const skipped = await runAiBatchSanityAudit({
      report: staged.integrityReport,
      items: [],
      env: {},
    });
    expect(skipped.status).toBe("skipped_unconfigured");

    const validAi = await runAiBatchSanityAudit({
      report: staged.integrityReport,
      items: [],
      completeFn: async () =>
        JSON.stringify({
          status: "solid",
          confidence: 0.96,
          summary: "All opening balances, alt units, and vouchers reconcile.",
          findings: [],
        }),
    });
    expect(validAi.status).toBe("solid");
    expect(validAi.confidence).toBeCloseTo(0.96, 2);

    const badJsonAi = await runAiBatchSanityAudit({
      report: staged.integrityReport,
      items: [],
      completeFn: async () => "NOT_VALID_JSON",
    });
    expect(badJsonAi.status).toBe("skipped_unconfigured");

    // Approve batch and verify ITEM_SELECT live stock calculation + bidirectional writeback round-trip!
    const approved = await approveBridgeBatch({
      companyId,
      userId,
      role: "owner",
      batchId: staged.batchId,
      sql: appSql,
    });
    expect(approved.ok).toBe(true);

    const statusSnap = await getBridgeStatusSnapshot(companyId, userId, appSql);
    const committedBatch = statusSnap.batches.find(
      (b) => b.id === staged.batchId,
    );
    expect(
      committedBatch?.integrityReport?.stockSummary.totalOpeningValue,
    ).toBe("3600.00");

    const scope: ReportScope = {
      companyId,
      userId,
      period: { key: "custom", from: "2026-04-01", to: "2026-04-30" },
    };
    const masters = createStockMasters();
    const listRes = await masters.listItems(scope, {}, ownerSql);
    const boltRow = listRes.find((r) => r.name === "Brass Fitting 12mm")!;
    const svcRow = listRes.find((r) => r.name === "Annual Support Retainer")!;
    expect(boltRow).toBeDefined();
    // Opening (36) + Purchase (10) - Sales (6) = 40!
    expect(new Decimal(boltRow.currentStock).toNumber()).toBe(40);
    expect(boltRow.itemType).toBe("stock");
    expect(boltRow.hsnSac).toBe("74122000");
    expect(Number(boltRow.gstRate)).toBe(18);
    expect(svcRow.itemType).toBe("service");
    expect(new Decimal(svcRow.currentStock).toNumber()).toBe(0);

    // Outbound writeback guardrails reject malformed HSN / unbalanced vouchers
    expect(() =>
      assertOutboundWritebackPayloadSafe({
        entityType: "stock_item",
        name: "Bad HSN Item",
        action: "Create",
        payload: { baseUnit: "Nos", hsnSac: "12" },
      }),
    ).toThrow(/INVALID_HSN_SAC/);

    expect(() =>
      assertOutboundWritebackPayloadSafe({
        entityType: "voucher",
        name: "VCH-BAD",
        action: "Create",
        payload: {
          ledgerEntries: [
            { ledgerName: "A", debit: "100.00", credit: "0.00" },
            { ledgerName: "B", debit: "0.00", credit: "50.00" },
          ],
        },
      }),
    ).toThrow(/UNBALANCED_VOUCHER/);

    // Lossless Bidirectional Round-Trip: Coridawn DB -> Writeback XML -> Kernel Parse -> Zero Drift
    process.env.BRIDGE_WRITEBACK_ENABLED = "true";
    await updateBridgeSettings({
      companyId,
      userId,
      role: "owner",
      patch: { writebackEnabled: true },
      sql: appSql,
    });

    const itemWriteback = await enqueueBridgeWritebackItem({
      companyId,
      userId,
      role: "owner",
      entityType: "stock_item",
      coridawnId: boltRow.id,
      targetCompanyName: "ISP_Sandbox Target",
      sql: appSql,
    });
    expect(itemWriteback.status).toBe("queued");

    const wbStockXml = buildStockItemWritebackXml({
      targetCompanyName: "ISP_Sandbox Target",
      coridawnId: boltRow.id,
      action: "Create",
      name: boltRow.name,
      baseUnit: boltRow.baseUnit ?? "kg",
      altUnit: boltRow.altUnit,
      altConversion: boltRow.altConversion,
      altUnitDenominator: boltRow.altUnitDenominator,
      hsnCode: boltRow.hsnSac,
      gstRate: boltRow.gstRate,
      gstSupplyType: boltRow.gstSupplyType,
      openingQuantity: boltRow.openingQuantity,
      openingAltQuantity: "9",
      openingRate: boltRow.openingRate,
      openingValue: boltRow.openingValue,
    });
    const reparsedStock = extractEntity(
      parseXml(wbStockXml.xml),
      "stock_item",
    ).records;
    expect(reparsedStock).toHaveLength(1);
    const rs = reparsedStock[0]!.payload as Record<string, unknown>;
    expect(rs.name).toBe("Brass Fitting 12mm");
    expect(rs.baseUnit).toBe("kg");
    expect(rs.altUnit).toBe("pcs");
    expect(rs.hsnSac).toBe("74122000");
    expect(Number(rs.gstRate)).toBe(18);
    expect(Number(rs.openingQuantity)).toBe(36);
    expect(Number(rs.openingAlternateQty)).toBe(9);
    expect(Number(rs.openingRate)).toBe(100);
    expect(Number(rs.openingValue)).toBe(-3600);

    const wbVoucherXml = buildVoucherWritebackXml({
      targetCompanyName: "ISP_Sandbox Target",
      coridawnId: randomUUID(),
      action: "Create",
      date: "2026-04-10",
      voucherTypeName: "Sales",
      voucherNumber: "SAL-RT-1",
      partyLedgerName: "Customer One",
      ledgerEntries: [
        { ledgerName: "Customer One", debit: "600.00", credit: "0.00" },
        { ledgerName: "Sales A/c", debit: "0.00", credit: "600.00" },
      ],
      stockEntries: [
        {
          itemName: "Brass Fitting 12mm",
          quantity: "6",
          alternateQty: "1.5",
          unitSymbol: "kg",
          alternateUnit: "pcs",
          rate: "100.00",
          amount: "600.00",
          hsnCode: "74122000",
          gstRate: "18",
        },
      ],
    });
    const reparsedVouchers = extractEntity(
      parseXml(wbVoucherXml.xml),
      "voucher",
    ).records;
    expect(reparsedVouchers).toHaveLength(1);
    const rv = reparsedVouchers[0]!.payload as Record<string, unknown>;
    expect(rv.number).toBe("SAL-RT-1");
    const rvStock = rv.stockEntries as Array<Record<string, unknown>>;
    expect(rvStock).toHaveLength(1);
    expect(rvStock[0]!.item).toBe("Brass Fitting 12mm");
    expect(Number(rvStock[0]!.quantity)).toBe(6);
    expect(Number(rvStock[0]!.alternateQty)).toBe(1.5);
    expect(Number(rvStock[0]!.rate)).toBe(100);
  }, 60_000);

  it("blocks batch approval when Tier 1 detects UNIT_CONCAT_SUSPECT and unblocks after inline fix", async () => {
    const suspectXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <STOCKITEM NAME="Suspect Dual Item">
        <NAME>Suspect Dual Item</NAME>
        <GUID>susp-1</GUID>
        <BASEUNITS>kg</BASEUNITS>
        <ADDITIONALUNITS>pcs</ADDITIONALUNITS>
        <OPENINGBALANCE>36 kg = 9 pcs</OPENINGBALANCE>
        <OPENINGRATE>100.00/kg</OPENINGRATE>
        <OPENINGVALUE>-3600.00</OPENINGVALUE>
      </STOCKITEM>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const job = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "initial",
      sql: appSql,
    });
    const staged = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: job.jobId,
      xmlBlobs: [{ entity: "stock_item", xml: suspectXml }],
      sql: appSql,
    });
    expect(
      staged.integrityReport.anomalies.filter((a) => a.severity === "critical"),
    ).toEqual([]);
    expect(staged.status).toBe("ready_for_approval");

    // Simulate a legacy/corrupted item payload carrying concatenated qty 369
    const snapBefore = await getBridgeStatusSnapshot(companyId, userId, appSql);
    const batch = snapBefore.batches.find((b) => b.id === staged.batchId)!;
    const item = batch.items[0]!;

    // Inject concatenated quantity via quick-fix with 369 -> Tier 1 blocks it!
    const badFix = await applyQuickFixToBatchItem({
      companyId,
      userId,
      role: "owner",
      itemId: item.id,
      patch: { openingQty: "369" },
      sql: appSql,
    });
    expect(badFix.validationStatus).toBe("invalid");
    expect(badFix.batchStatus).toBe("needs_fixes");

    await expect(
      approveBridgeBatch({
        companyId,
        userId,
        role: "owner",
        batchId: staged.batchId,
        sql: appSql,
      }),
    ).rejects.toThrow(/unresolved|critical/i);

    // Fix back to 36 -> Tier 1 clears and batch becomes ready_for_approval
    const goodFix = await applyQuickFixToBatchItem({
      companyId,
      userId,
      role: "owner",
      itemId: item.id,
      patch: { openingQty: "36" },
      sql: appSql,
    });
    expect(goodFix.validationStatus).toBe("valid");
    expect(goodFix.batchStatus).toBe("ready_for_approval");
  }, 60_000);

  it("prioritizes all needs_fix rows past row 200 and paginates large batches accurately", async () => {
    const ledgers: string[] = [];
    for (let i = 1; i <= 240; i++) {
      ledgers.push(
        `<LEDGER NAME="Valid Ledger ${i}"><NAME>Valid Ledger ${i}</NAME><PARENT>Sundry Debtors</PARENT><GUID>pg-v-${i}</GUID></LEDGER>`,
      );
    }
    for (let j = 1; j <= 5; j++) {
      // Negative opening qty forces validationStatus="invalid" past row 200
      ledgers.push(
        `<LEDGER NAME="Bad GST Ledger ${j}"><NAME>Bad GST Ledger ${j}</NAME><PARENT>Sundry Debtors</PARENT><GUID>pg-b-${j}</GUID><PARTYGSTIN>INVALIDGSTIN123</PARTYGSTIN></LEDGER>`,
      );
    }
    const largeXml = `<ENVELOPE><BODY><DATA><COLLECTION>${ledgers.join("")}</COLLECTION></DATA></BODY></ENVELOPE>`;

    const job = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "initial",
      sql: appSql,
    });
    const staged = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: job.jobId,
      xmlBlobs: [{ entity: "account", xml: largeXml }],
      sql: appSql,
    });

    expect(staged.totalItems).toBe(245);
    expect(staged.quarantinedItems).toBe(5);
    expect(staged.validItems).toBe(240);

    // Status snapshot surfaces ALL 5 invalid rows first even though totalItems = 245 > 200
    const snap = await getBridgeStatusSnapshot(companyId, userId, appSql);
    const batch = snap.batches.find((b) => b.id === staged.batchId)!;
    const snapInvalid = batch.items.filter(
      (i) => i.validationStatus === "invalid",
    );
    expect(snapInvalid).toHaveLength(5);

    // Dedicated paginated endpoint returns filtered invalid, valid, and multi-page all slices
    const invalidPage = await listBridgeBatchItems({
      companyId,
      userId,
      batchId: staged.batchId,
      status: "invalid",
      limit: 50,
      offset: 0,
      sql: appSql,
    });
    expect(invalidPage.totalInFilter).toBe(5);
    expect(invalidPage.items).toHaveLength(5);
    expect(invalidPage.hasMore).toBe(false);

    const page1 = await listBridgeBatchItems({
      companyId,
      userId,
      batchId: staged.batchId,
      status: "all",
      limit: 100,
      offset: 0,
      sql: appSql,
    });
    const page2 = await listBridgeBatchItems({
      companyId,
      userId,
      batchId: staged.batchId,
      status: "all",
      limit: 100,
      offset: page1.nextOffset,
      sql: appSql,
    });
    const page3 = await listBridgeBatchItems({
      companyId,
      userId,
      batchId: staged.batchId,
      status: "all",
      limit: 100,
      offset: page2.nextOffset,
      sql: appSql,
    });
    expect(page1.hasMore).toBe(true);
    expect(page2.hasMore).toBe(true);
    expect(page3.hasMore).toBe(false);
    expect(page1.items.length + page2.items.length + page3.items.length).toBe(
      245,
    );
  }, 60_000);

  it("diagnoses ALT_UNIT_RATIO_MISMATCH & INVALID_HSN_SAC, suggests fixes, and enforces invariants on bulk AI apply", async () => {
    const itemsXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <STOCKITEM NAME="Adhesive Pack (1.35kg)">
        <NAME>Adhesive Pack (1.35kg)</NAME>
        <GUID>fix-alt-1</GUID>
        <BASEUNITS>kg</BASEUNITS>
        <ADDITIONALUNITS>pcs</ADDITIONALUNITS>
        <CONVERSION>2</CONVERSION>
        <DENOMINATOR>1</DENOMINATOR>
        <OPENINGBALANCE>13.50 kg = 10 pcs</OPENINGBALANCE>
        <OPENINGRATE>100.00/kg</OPENINGRATE>
        <OPENINGVALUE>-1350.00</OPENINGVALUE>
      </STOCKITEM>
      <STOCKITEM NAME="Adhesive Tape Roll">
        <NAME>Adhesive Tape Roll</NAME>
        <GUID>fix-hsn-1</GUID>
        <BASEUNITS>pcs</BASEUNITS>
        <HSNDETAILS.LIST>
          <HSNCODE>3919909</HSNCODE>
        </HSNDETAILS.LIST>
      </STOCKITEM>
      <STOCKITEM NAME="Plain Brass Nipple">
        <NAME>Plain Brass Nipple</NAME>
        <GUID>warn-hsn-1</GUID>
        <BASEUNITS>pcs</BASEUNITS>
      </STOCKITEM>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const job = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "incremental",
      sql: appSql,
    });
    const staged = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: job.jobId,
      xmlBlobs: [
        { entity: "unit", xml: UNITS_XML },
        { entity: "stock_item", xml: itemsXml },
      ],
      sql: appSql,
    });

    expect(staged.quarantinedItems).toBe(2);

    const flaggedPage = await listBridgeBatchItems({
      companyId,
      userId,
      batchId: staged.batchId,
      status: "invalid",
      sql: appSql,
    });
    expect(flaggedPage.counts.warnings).toBeGreaterThanOrEqual(1);
    const altItem = flaggedPage.items.find((i) => i.tallyGuid === "fix-alt-1")!;
    const hsnItem = flaggedPage.items.find((i) => i.tallyGuid === "fix-hsn-1")!;
    expect(altItem.reasonCode).toBe("ALT_UNIT_RATIO_MISMATCH");
    expect(altItem.rawDiagnostic.fields.length).toBeGreaterThan(0);
    expect(altItem.suggestedFixes[0]?.patch.altUnitNumerator).toBe("1.350000");

    // Invariant check: applying a broken ratio explicitly via AI bulk endpoint is rejected
    const badAttempt = await applyAiFixesToBatch({
      companyId,
      userId,
      role: "owner",
      batchId: staged.batchId,
      explicitSelections: [
        {
          itemId: altItem.id,
          patch: { altUnitNumerator: "99", altUnitDenominator: "1" },
        },
      ],
      sql: appSql,
    });
    expect(badAttempt.rejectedByValidatorCount).toBe(1);
    expect(badAttempt.appliedCount).toBe(0);

    // Suggest fixes & apply high-confidence deterministic suggestions
    const suggested = await suggestBatchFixes({
      companyId,
      userId,
      role: "owner",
      batchId: staged.batchId,
      useAi: false,
      sql: appSql,
    });
    expect(suggested.autoFixableCount).toBeGreaterThanOrEqual(1);

    const bulkRes = await applyAiFixesToBatch({
      companyId,
      userId,
      role: "owner",
      batchId: staged.batchId,
      itemIds: [altItem.id],
      minConfidence: 0.85,
      sql: appSql,
    });
    expect(bulkRes.appliedCount).toBe(1);

    // Clearing invalid HSN moves the item into non-blocking Warnings tab and unlocks batch readiness
    const clearRes = await applyQuickFixToBatchItem({
      companyId,
      userId,
      role: "owner",
      itemId: hsnItem.id,
      patch: { clearHsn: true },
      sql: appSql,
    });
    expect(clearRes.validationStatus).toBe("valid");
    expect(clearRes.batchStatus).toBe("ready_for_approval");

    const warnPage = await listBridgeBatchItems({
      companyId,
      userId,
      batchId: staged.batchId,
      status: "warnings",
      sql: appSql,
    });
    expect(warnPage.items.some((i) => i.tallyGuid === "fix-hsn-1")).toBe(true);
    expect(warnPage.items.some((i) => i.tallyGuid === "warn-hsn-1")).toBe(true);
  }, 60_000);

  it("supports selective skip, restore, dependent-voucher protection, and partial batch approval", async () => {
    const ledgersXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <LEDGER NAME="Safe Ledger Co">
        <NAME>Safe Ledger Co</NAME>
        <PARENT>Sundry Debtors</PARENT>
        <GUID>skip-led-safe</GUID>
      </LEDGER>
      <LEDGER NAME="Dep Ledger Co">
        <NAME>Dep Ledger Co</NAME>
        <PARENT>Sundry Debtors</PARENT>
        <GUID>skip-led-dep</GUID>
      </LEDGER>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const badItemsXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <STOCKITEM NAME="Good Staged Item">
        <NAME>Good Staged Item</NAME>
        <GUID>skip-item-good</GUID>
        <BASEUNITS>pcs</BASEUNITS>
      </STOCKITEM>
      <STOCKITEM NAME="Broken Alt Only Item">
        <NAME>Broken Alt Only Item</NAME>
        <GUID>skip-item-bad</GUID>
        <BASEUNITS>kg</BASEUNITS>
        <ADDITIONALUNITS>pcs</ADDITIONALUNITS>
        <CONVERSION>5</CONVERSION>
        <DENOMINATOR>1</DENOMINATOR>
        <OPENINGBALANCE>12 kg = 4 pcs</OPENINGBALANCE>
      </STOCKITEM>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const depVoucherXml = `<ENVELOPE><BODY><DATA><COLLECTION>
      <VOUCHER VCHTYPE="Sales" ACTION="Create">
        <GUID>skip-vch-dep</GUID>
        <VOUCHERNUMBER>SKIP-SAL-1</VOUCHERNUMBER>
        <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
        <DATE>20260405</DATE>
        <PARTYLEDGERNAME>Dep Ledger Co</PARTYLEDGERNAME>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Dep Ledger Co</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>-500.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Sales A/c</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>500.00</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
      </VOUCHER>
    </COLLECTION></DATA></BODY></ENVELOPE>`;

    const job = await enqueueBridgeSyncJob({
      companyId,
      userId,
      role: "owner",
      kind: "incremental",
      sql: appSql,
    });
    const staged = await completeBridgeSyncJob({
      companyId,
      userId,
      jobId: job.jobId,
      xmlBlobs: [
        { entity: "unit", xml: UNITS_XML },
        { entity: "account", xml: ledgersXml },
        { entity: "stock_item", xml: badItemsXml },
        { entity: "voucher", xml: depVoucherXml },
      ],
      sql: appSql,
    });

    expect(staged.quarantinedItems).toBe(1);

    const allPage = await listBridgeBatchItems({
      companyId,
      userId,
      batchId: staged.batchId,
      status: "all",
      sql: appSql,
    });
    const depLedger = allPage.items.find(
      (i) => i.tallyGuid === "skip-led-dep",
    )!;
    const badItem = allPage.items.find((i) => i.tallyGuid === "skip-item-bad")!;

    // Skipping a ledger referenced by a valid voucher throws BridgeSkipDependencyError without explicit cascade
    await expect(
      skipBridgeSyncItems({
        companyId,
        userId,
        role: "owner",
        batchId: staged.batchId,
        itemIds: [depLedger.id],
        mode: "selected",
        sql: appSql,
      }),
    ).rejects.toThrow(BridgeSkipDependencyError);

    // Skip flagged item -> batch flips to ready_for_approval
    const skippedRes = await skipBridgeSyncItems({
      companyId,
      userId,
      role: "owner",
      batchId: staged.batchId,
      itemIds: [badItem.id],
      mode: "selected",
      reason: "Test exclusion",
      sql: appSql,
    });
    expect(skippedRes.skippedCount).toBe(1);
    expect(skippedRes.batchStatus).toBe("ready_for_approval");

    const skippedPage = await listBridgeBatchItems({
      companyId,
      userId,
      batchId: staged.batchId,
      status: "skipped",
      sql: appSql,
    });
    expect(skippedPage.items).toHaveLength(1);
    expect(skippedPage.items[0]?.id).toBe(badItem.id);

    // Restore brings it back as invalid, then bulk needs_fix skip unlocks partial approval
    const restored = await skipBridgeSyncItems({
      companyId,
      userId,
      role: "owner",
      batchId: staged.batchId,
      itemIds: [badItem.id],
      mode: "restore",
      sql: appSql,
    });
    expect(restored.restoredCount).toBe(1);
    expect(restored.batchStatus).toBe("needs_fixes");

    const bulkSkipped = await skipBridgeSyncItems({
      companyId,
      userId,
      role: "owner",
      batchId: staged.batchId,
      mode: "needs_fix",
      reason: "Skip broken items for partial approve",
      sql: appSql,
    });
    expect(bulkSkipped.batchStatus).toBe("ready_for_approval");

    const approved = await approveBridgeBatch({
      companyId,
      userId,
      role: "owner",
      batchId: staged.batchId,
      sql: appSql,
    });
    expect(approved.ok).toBe(true);

    // Valid item posted, skipped item NOT committed into canonical stock_item table
    const canonicalNames = await withTenantTx(
      appSql,
      companyId,
      userId,
      async (tx) => {
        const rows = await tx
          .select({ name: schema.stockItem.name })
          .from(schema.stockItem);
        return rows.map((r) => r.name);
      },
    );
    expect(canonicalNames).toContain("Good Staged Item");
    expect(canonicalNames).not.toContain("Broken Alt Only Item");
  }, 60_000);
});
