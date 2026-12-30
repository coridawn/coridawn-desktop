import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher, reverseVoucher } from "@coridawn/kernel";
import { createLedger, listAccountMasters } from "../accounts";
import {
  CAUSAL_EVENT_SEQ,
  createAllocationCycle,
  createCostCentre,
  createProfitCentre,
  getCentreTimeline,
  getGlobalControllingTimeline,
  getVoucherCausalTimeline,
  listCostCategories,
  reclassifyVoucherLineAnalysis,
  recordCpcTimelineEventInTx,
  reverseAllocationCycleRun,
  runAllocationCycle,
  updateCentreGovernance,
  updateCpcSettings,
} from "../cpc";
import { createPartyService } from "../parties";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-timeline-${stamp}`;
const period: Period = { key: "custom", from: "2026-12-01", to: "2026-12-31" };
const partyService = createPartyService();

let companyId = "";
let scope: ReportScope;
let primaryCatId = "";
let pcOfficeId = "";
let ccSalesId = "";
let ccOpsId = "";
let ccAdminId = "";
let salesVoucherId = "";
let salesLineId = "";
let purchaseVoucherId = "";
let supplierId = "";
let customerId = "";

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`Causal Timeline Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyId = c!.id;
  scope = { companyId, userId, period };

  await client`
    INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
    VALUES (${companyId}::uuid, ${userId}, 'owner', true, NOW(), NOW())
  `;

  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });

  await updateCpcSettings(scope, {
    costProfitCentresEnabled: true,
    trackCostCentres: true,
    trackProfitCentres: true,
    trackCostCategories: true,
    cpcApplyFromDate: "2026-04-01",
  });

  primaryCatId = (await listCostCategories(scope)).find((x) => x.isPrimary)!.id;
  pcOfficeId = (
    await createProfitCentre(scope, {
      code: "PC-OFF",
      name: "Office & Facility Supplies",
      status: "active",
    })
  ).id;

  ccOpsId = (
    await createCostCentre(scope, {
      code: "OPS",
      name: "Operations",
      type: "administration",
      status: "active",
    })
  ).id;

  ccSalesId = (
    await createCostCentre(scope, {
      parentId: ccOpsId,
      code: "PHG-SLS",
      name: "Paharganj Sales Team",
      type: "selling",
      defaultProfitCentreId: pcOfficeId,
      status: "active",
    })
  ).id;

  ccAdminId = (
    await createCostCentre(scope, {
      parentId: ccOpsId,
      code: "HQ-ADM",
      name: "HQ Admin",
      type: "administration",
      status: "active",
    })
  ).id;

  const masters = await listAccountMasters(scope);
  const salesGrp = masters.find((g) => g.reservedKey === "sales_accounts")!;
  const purchGrp = masters.find((g) => g.reservedKey === "purchase_accounts")!;
  const dirExpGrp = masters.find((g) => g.reservedKey === "direct_expenses")!;
  const indExpGrp = masters.find((g) => g.reservedKey === "indirect_expenses")!;
  const invGrp =
    masters.find((g) => g.reservedKey === "stock_in_hand") ??
    masters.find((g) => g.nature === "asset")!;
  const cashGrp =
    masters.find((g) => g.reservedKey === "cash_in_hand") ??
    masters.find((g) => g.reservedKey === "bank_accounts")!;

  const salesLedgerId = salesGrp.ledgers[0]!.id;
  const purchaseLedgerId = purchGrp.ledgers[0]!.id;
  const inventoryLedgerId =
    invGrp.ledgers[0]?.id ??
    (await createLedger(scope, { name: "Stock Asset", groupId: invGrp.id })).id;
  const cogsLedgerId =
    dirExpGrp.ledgers.find((l) => /cost of goods/i.test(l.name))?.id ??
    (
      await createLedger(scope, {
        name: "Cost of goods sold",
        groupId: dirExpGrp.id,
      })
    ).id;
  const rentLedgerId = (
    await createLedger(scope, {
      name: "Office Utilities",
      groupId: indExpGrp.id,
    })
  ).id;

  customerId = (
    await partyService.createParty(scope, "debtor", {
      name: `Timeline Customer ${stamp}`,
    })
  ).accountId;
  supplierId = (
    await partyService.createParty(scope, "creditor", {
      name: `Timeline Supplier ${stamp}`,
    })
  ).accountId;

  const [gd] = (await client`
    INSERT INTO godown (company_id, name, code, is_active)
    VALUES (${companyId}::uuid, 'Paharganj Warehouse', 'PHG-WH', true)
    RETURNING id::text
  `) as { id: string }[];

  const [po] = (await client`
    INSERT INTO purchase_order (
      company_id, po_number, po_date, supplier_account_id, supplier_name,
      delivery_godown_id, status, created_by
    ) VALUES (
      ${companyId}::uuid, 'PO/26-27/0001', '2026-12-01', ${supplierId}::uuid,
      'Timeline Supplier', ${gd!.id}::uuid, 'approved', ${userId}
    )
    RETURNING id::text
  `) as { id: string }[];

  const [grn] = (await client`
    INSERT INTO goods_receipt_note (
      company_id, grn_number, grn_date, purchase_order_id, supplier_account_id,
      supplier_name, godown_id, created_by
    ) VALUES (
      ${companyId}::uuid, 'GRN/26-27/0001', '2026-12-01', ${po!.id}::uuid,
      ${supplierId}::uuid, 'Timeline Supplier', ${gd!.id}::uuid, ${userId}
    )
    RETURNING id::text
  `) as { id: string }[];

  // Purchase + same-day Inventory Reclassification chain linked via reference_id/PO/GRN
  await withTenantTx(client, companyId, userId, async (tx) => {
    const pur = await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "purchase",
      voucherNumber: "PUR/26-27/0001",
      date: "2026-12-01",
      isInvoice: true,
      partyName: "Timeline Supplier",
      lines: [
        {
          accountId: purchaseLedgerId,
          debit: "22500.00",
          credit: "0.00",
          profitCentreId: pcOfficeId,
        },
        {
          accountId: supplierId,
          debit: "0.00",
          credit: "22500.00",
        },
      ],
    });
    purchaseVoucherId = pur.id;
    await tx.execute(sql`
      UPDATE voucher
      SET purchase_order_id = ${po!.id}::uuid, grn_id = ${grn!.id}::uuid
      WHERE id = ${purchaseVoucherId}::uuid
    `);

    const invReclass = await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "journal",
      voucherNumber: "JRN/26-27/0031",
      date: "2026-12-01",
      referenceId: purchaseVoucherId,
      referenceNo: "PUR/26-27/0001",
      lines: [
        {
          accountId: inventoryLedgerId,
          debit: "22500.00",
          credit: "0.00",
          profitCentreId: pcOfficeId,
        },
        {
          accountId: purchaseLedgerId,
          debit: "0.00",
          credit: "22500.00",
          profitCentreId: pcOfficeId,
        },
      ],
    });
    await tx.execute(sql`
      UPDATE voucher SET voucher_subtype = 'stock_perpetual_journal'
      WHERE id = ${invReclass.id}::uuid
    `);
  });

  // Sales + COGS + Reclassification + Reversal chain sharing identical date (2026-12-05)
  await withTenantTx(client, companyId, userId, async (tx) => {
    const st = await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "sales",
      voucherNumber: "ST/26-27/0001",
      date: "2026-12-05",
      isInvoice: true,
      partyName: "Timeline Customer",
      lines: [
        { accountId: customerId, debit: "11400.00", credit: "0.00" },
        {
          accountId: salesLedgerId,
          debit: "0.00",
          credit: "11400.00",
          profitCentreId: pcOfficeId,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccSalesId,
              costCentreName: "Paharganj Sales Team",
              amount: "11400.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
      ],
    });
    salesVoucherId = st.id;

    const vlRows = await tx.execute<{ id: string }>(sql`
      SELECT id::text FROM voucher_line
      WHERE voucher_id = ${salesVoucherId}::uuid AND account_id = ${salesLedgerId}::uuid
      LIMIT 1
    `);
    salesLineId = vlRows[0]!.id;

    const cogs = await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "journal",
      voucherNumber: "JRN/26-27/0032",
      date: "2026-12-05",
      referenceId: salesVoucherId,
      referenceNo: "ST/26-27/0001",
      lines: [
        {
          accountId: cogsLedgerId,
          debit: "9000.00",
          credit: "0.00",
          profitCentreId: pcOfficeId,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccSalesId,
              costCentreName: "Paharganj Sales Team",
              amount: "9000.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
        {
          accountId: inventoryLedgerId,
          debit: "0.00",
          credit: "9000.00",
        },
      ],
    });
    await tx.execute(sql`
      UPDATE voucher SET voucher_subtype = 'stock_perpetual_journal'
      WHERE id = ${cogs.id}::uuid
    `);

    // Expense on HQ Admin so Allocation Cycle runs cleanly
    await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "payment",
      voucherNumber: "PMT/26-27/0010",
      date: "2026-12-05",
      isInvoice: false,
      lines: [
        {
          accountId: rentLedgerId,
          debit: "10000.00",
          credit: "0.00",
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccAdminId,
              costCentreName: "HQ Admin",
              amount: "10000.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
        {
          accountId: cashGrp.ledgers[0]!.id,
          debit: "0.00",
          credit: "10000.00",
        },
      ],
    });

    // Inject explicit same-millisecond persisted events using the exact voucher tx timestamp
    // verifying deterministic causal ordering (`causal_seq`) when timestamps are identical
    const [stTs] = await tx.execute<{ created_at: string }>(sql`
      SELECT created_at::text FROM voucher WHERE id = ${salesVoucherId}::uuid LIMIT 1
    `);
    const sameTs = stTs!.created_at;
    await recordCpcTimelineEventInTx(
      tx,
      { companyId, userId },
      {
        correlationId: `voucher:${salesVoucherId}`,
        eventType: "VOUCHER_DRAFT_CREATED",
        category: "transaction",
        eventAt: sameTs,
        eventDate: "2026-12-05",
        voucherId: salesVoucherId,
        costCentreId: ccSalesId,
        profitCentreId: pcOfficeId,
        summary: "Draft created for ST/26-27/0001",
      },
    );
    await recordCpcTimelineEventInTx(
      tx,
      { companyId, userId },
      {
        correlationId: `voucher:${salesVoucherId}`,
        eventType: "BUDGET_THRESHOLD_TRIGGERED",
        category: "budget",
        eventAt: sameTs,
        eventDate: "2026-12-05",
        voucherId: salesVoucherId,
        costCentreId: ccSalesId,
        summary: "Budget check passed (65% utilized)",
      },
    );

    // Also reverse one non-sales expense voucher for VOUCHER_REVERSED lineage coverage
    const tempV = await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "journal",
      voucherNumber: "JRN/26-27/0099",
      date: "2026-12-05",
      referenceId: salesVoucherId,
      lines: [
        { accountId: rentLedgerId, debit: "500.00", credit: "0.00" },
        { accountId: cashGrp.ledgers[0]!.id, debit: "0.00", credit: "500.00" },
      ],
    });
    await reverseVoucher(
      tx,
      companyId,
      userId,
      tempV.id,
      "Test causal reversal order",
      { date: "2026-12-05" },
    );
  });

  // Reclassification + AI suggestion acceptance + Governance + Allocation Cycle + Reversal
  await reclassifyVoucherLineAnalysis(
    scope,
    {
      voucherLineId: salesLineId,
      reason: "Verify causal reclassification order",
      profitCentreId: pcOfficeId,
    },
    client,
  );
  await withTenantTx(client, companyId, userId, async (tx) => {
    await recordCpcTimelineEventInTx(
      tx,
      { companyId, userId },
      {
        correlationId: `voucher:${salesVoucherId}`,
        eventType: "AI_SUGGESTION_ACCEPTED",
        category: "intelligence",
        eventDate: "2026-12-05",
        voucherId: salesVoucherId,
        costCentreId: ccSalesId,
        profitCentreId: pcOfficeId,
        summary: "Accepted Office & Facility Supplies PC suggestion",
        actorType: "ai",
      },
    );
  });

  await updateCentreGovernance(scope, "cost_centre", ccSalesId, {
    validTo: "2027-03-31",
    effectiveFromDate: "2026-12-06",
  });

  const cycle = await createAllocationCycle(
    scope,
    {
      name: "Admin Allocation Cycle",
      senderCostCentreIds: [ccAdminId],
      receivers: [
        {
          costCentreId: ccSalesId,
          driverType: "fixed_percent",
          weight: "100",
        },
      ],
    },
    client,
  );
  const run = await runAllocationCycle(
    scope,
    {
      cycleId: cycle.id,
      periodMonth: "2026-12",
      idempotencyKey: `tl-${stamp}`,
    },
    client,
  );
  await reverseAllocationCycleRun(
    scope,
    run.id,
    "Clean test cycle reversal",
    client,
  );
});

afterAll(async () => {
  if (companyId) {
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  }
  await client.end({ timeout: 5 });
});

describe("Unified Causal Event Tracking & Timeline Ordering", () => {
  it("orders PO -> GRN -> Purchase -> Inventory Reclass (Excluded from P&L) strictly by causal sequence", async () => {
    const chain = await getVoucherCausalTimeline(
      scope,
      purchaseVoucherId,
      client,
    );
    expect(chain.events.length).toBeGreaterThanOrEqual(4);

    const types = chain.events.map((e) => e.eventType);
    const poIdx = types.indexOf("PO_CREATED");
    const grnIdx = types.indexOf("GRN_RECEIVED");
    const purIdx = types.indexOf("VOUCHER_POSTED");
    const reclassIdx = types.indexOf("INVENTORY_RECLASS_POSTED");

    expect(poIdx).toBeGreaterThanOrEqual(0);
    expect(grnIdx).toBeGreaterThan(poIdx);
    expect(purIdx).toBeGreaterThan(grnIdx);
    expect(reclassIdx).toBeGreaterThan(purIdx);

    const invEv = chain.events[reclassIdx]!;
    expect(invEv.pnlImpactStatus).toBe("EXCLUDED_INVENTORY_RECLASS");
    expect(invEv.badgeLabel).toBe("Excluded from P&L");
  });

  it("orders same-millisecond Sales -> COGS -> Budget -> Reversal -> Reclassification -> AI Acceptance deterministically", async () => {
    const chain = await getVoucherCausalTimeline(scope, salesVoucherId, client);
    const types = chain.events.map((e) => e.eventType);

    const draftIdx = types.indexOf("VOUCHER_DRAFT_CREATED");
    const postedIdx = types.indexOf("VOUCHER_POSTED");
    const cogsIdx = types.indexOf("COGS_AUTO_POSTED");
    const budgetIdx = types.indexOf("BUDGET_THRESHOLD_TRIGGERED");
    const reclassIdx = types.indexOf("RECLASSIFICATION_POSTED");
    const aiIdx = types.indexOf("AI_SUGGESTION_ACCEPTED");

    expect(draftIdx).toBeGreaterThanOrEqual(0);
    expect(postedIdx).toBeGreaterThan(draftIdx);
    expect(cogsIdx).toBeGreaterThan(postedIdx);
    expect(budgetIdx).toBeGreaterThan(cogsIdx);
    expect(reclassIdx).toBeGreaterThan(budgetIdx);
    expect(aiIdx).toBeGreaterThan(reclassIdx);
    expect(CAUSAL_EVENT_SEQ.COGS_AUTO_POSTED).toBeLessThan(
      CAUSAL_EVENT_SEQ.VOUCHER_REVERSED,
    );
  });

  it("aggregates Centre Timeline & Global Controlling Timeline with category filters and pagination", async () => {
    const centreTl = await getCentreTimeline(
      scope,
      { dimension: "cost_centre", centreId: ccSalesId, category: "all" },
      client,
    );
    expect(centreTl.events.length).toBeGreaterThanOrEqual(3);

    const allocOnly = await getCentreTimeline(
      scope,
      { dimension: "cost_centre", centreId: ccSalesId, category: "allocation" },
      client,
    );
    expect(allocOnly.events.every((e) => e.category === "allocation")).toBe(
      true,
    );
    expect(
      allocOnly.events.some((e) => e.eventType === "ALLOCATION_CYCLE_EXECUTED"),
    ).toBe(true);
    expect(
      allocOnly.events.some((e) => e.eventType === "ALLOCATION_CYCLE_REVERSED"),
    ).toBe(true);

    const govOnly = await getCentreTimeline(
      scope,
      { dimension: "cost_centre", centreId: ccSalesId, category: "governance" },
      client,
    );
    expect(govOnly.events.some((e) => e.category === "governance")).toBe(true);

    const page1 = await getGlobalControllingTimeline(
      scope,
      { limit: 3, offset: 0 },
      client,
    );
    expect(page1.events.length).toBe(3);
    expect(page1.totalCount).toBeGreaterThan(3);
    expect(page1.hasMore).toBe(true);

    const page2 = await getGlobalControllingTimeline(
      scope,
      { limit: 3, offset: 3 },
      client,
    );
    expect(page2.events.length).toBeGreaterThan(0);
    expect(page2.events[0]!.id).not.toBe(page1.events[0]!.id);
  });
});
