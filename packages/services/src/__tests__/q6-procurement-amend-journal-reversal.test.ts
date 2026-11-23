import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as drizzleSql } from "drizzle-orm";
import { createSql, ensureCompanyMasters, withTenantTx } from "@indisoftpro/db";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import {
  approvePurchaseOrder,
  computeAnalyticsOverview,
  createGrn,
  createPurchaseOrder,
  createTransactionService,
  ENTRY_FLOWS,
  getGrn,
} from "../index";
import { createStockMasters } from "../stock";

const sql = createSql();
const txService = createTransactionService();
const stockMasters = createStockMasters();

describe("Q6 DEF-02: Purchase Bill amendment reverses GRN stock-booking journals", () => {
  let companyId: string;
  const ownerId = `user_q6_def02_${randomUUID().slice(0, 8)}`;
  let supplierId: string;
  let itemId: string;
  let godownId: string;
  let poId: string;
  let poLineId: string;
  let grnId: string;
  let grnLineId: string;

  const ownerScope = (): ReportScope => ({
    companyId,
    userId: ownerId,
    period: {
      key: "fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [co] = await sql`
      INSERT INTO company (
        legal_name, owner_user_id, state_code, books_begin_date,
        po_approval_enabled, po_approval_threshold, grn_accrual_enabled,
        three_way_match_qty_tolerance_pct, three_way_match_rate_tolerance_pct
      )
      VALUES (
        'Q6 DEF-02 Procurement Co', ${ownerId}, '27', '2026-04-01',
        true, '10000.00', false,
        '0.00', '5.00'
      )
      RETURNING id
    `;
    companyId = co!.id;

    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyId}, ${ownerId}, 'owner', true)`;
    await withTenantTx(sql, companyId, ownerId, async (tx) => {
      await ensureCompanyMasters({ tx, companyId, userId: ownerId });
    });

    const party = await txService.createParty(ownerScope(), {
      name: "Super Sani Fix",
      partyType: "creditor",
      gstin: "27AABCS1234F1ZR",
      stateCode: "27",
      creditPeriodDays: 30,
    });
    supplierId = party.id;

    const item = await stockMasters.createItem(ownerScope(), {
      name: "ESAB Nozzle A-16",
      unitSymbol: "Nos",
      openingQty: "0",
      openingRate: "0",
      hsnSac: "84669390",
      gstRate: "18.00",
    });
    itemId = item.id;

    const godown = await stockMasters.createGodown(ownerScope(), {
      name: "Main Warehouse",
      isDefault: true,
    });
    godownId = godown.id;

    const po = await createPurchaseOrder(ownerScope(), {
      poDate: "2026-11-20" as IsoDate,
      supplierAccountId: supplierId,
      deliveryGodownId: godownId,
      lines: [
        {
          stockItemId: itemId,
          itemName: "ESAB Nozzle A-16",
          unitSymbol: "Nos",
          orderedQty: "10",
          rate: "1000.00",
          gstRate: "18.00",
          godownId,
        },
      ],
    });
    poId = po.id;
    poLineId = po.lines[0]!.id;
    await approvePurchaseOrder(ownerScope(), poId);

    const grn = await createGrn(ownerScope(), {
      grnDate: "2026-11-21" as IsoDate,
      purchaseOrderId: poId,
      supplierAccountId: supplierId,
      godownId,
      lines: [
        {
          purchaseOrderLineId: poLineId,
          stockItemId: itemId,
          itemName: "ESAB Nozzle A-16",
          unitSymbol: "Nos",
          receivedQty: "10",
          acceptedQty: "10",
          rejectedQty: "0",
          rate: "1000.00",
        },
      ],
    });
    grnId = grn.id;
    grnLineId = grn.lines[0]!.id;
  });

  afterAll(async () => {
    if (companyId) {
      await sql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await sql.end();
  });

  it("reverses the 'Book stock against GRN' journal cleanly when amending a Purchase Bill so Purchase Account & Net Profit never go negative", async () => {
    const purchaseFlow = ENTRY_FLOWS.find((f) => f.id === "purchase")!;
    const accounts = await txService.listAccounts(ownerScope());
    const purchaseAcc = accounts.find((a) => a.name === "Purchase Account")!;
    const [rate18] = await withTenantTx(sql, companyId, ownerId, (tx) =>
      tx.execute<{ id: string }>(
        drizzleSql`SELECT id::text FROM tax_rate WHERE company_id = ${companyId}::uuid AND rate = 18 LIMIT 1`,
      ),
    );

    const bill1 = await txService.postFlow(ownerScope(), {
      flow: purchaseFlow,
      partyAccountId: supplierId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-11-23" as IsoDate,
      narration: "Purchase against GRN #1",
      reference: "SSF/26-27/001",
      dueDate: "2026-12-23" as IsoDate,
      creditPeriodDays: 30,
      items: [
        {
          key: "line-1",
          description: "ESAB Nozzle A-16",
          stockItemId: itemId,
          taxRateId: rate18!.id,
          quantity: "10",
          rate: "1000.00",
          discount: "0",
          accountId: purchaseAcc.id,
        },
      ],
      journal: [],
      amount: "10000.00",
      allocations: [],
      stock: [
        {
          stockItemId: itemId,
          stockItemName: "ESAB Nozzle A-16",
          godownId,
          godownName: null,
          quantity: "10",
          unitSymbol: "Nos",
          rate: "1000.00",
          amount: "10000.00",
          direction: "in",
        },
      ],
      procurement: {
        purchaseOrderId: poId,
        grnIds: [grnId],
        lines: [
          {
            stockItemId: itemId,
            itemName: "ESAB Nozzle A-16",
            purchaseOrderLineId: poLineId,
            grnLineId,
            billedQty: "10",
            billedRate: "1000.00",
          },
        ],
      },
    });

    // Verify Book stock against GRN journal was created and linked to bill1
    const preAmendJournals = await sql`
      SELECT id::text, status, total_amount::text, narration, reference_id::text, voucher_subtype
      FROM voucher
      WHERE company_id = ${companyId}::uuid
        AND voucher_type = 'journal'
        AND voucher_subtype = 'procurement_stock_journal'
    `;
    expect(preAmendJournals).toHaveLength(1);
    expect(preAmendJournals[0]!.reference_id).toBe(bill1.voucherId);
    expect(preAmendJournals[0]!.total_amount).toBe("10000.00");

    // Amend bill1 -> bill2 with 4 qty @ 1000
    const bill2 = await txService.amendFlow(ownerScope(), bill1.voucherId, {
      flow: purchaseFlow,
      partyAccountId: supplierId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-11-23" as IsoDate,
      narration: "Amended Purchase Bill",
      reference: "SSF/26-27/001-A",
      dueDate: "2026-12-23" as IsoDate,
      creditPeriodDays: 30,
      items: [
        {
          key: "line-1",
          description: "ESAB Nozzle A-16",
          stockItemId: itemId,
          taxRateId: rate18!.id,
          quantity: "4",
          rate: "1000.00",
          discount: "0",
          accountId: purchaseAcc.id,
        },
      ],
      journal: [],
      amount: "4000.00",
      allocations: [],
      stock: [
        {
          stockItemId: itemId,
          stockItemName: "ESAB Nozzle A-16",
          godownId,
          godownName: null,
          quantity: "4",
          unitSymbol: "Nos",
          rate: "1000.00",
          amount: "4000.00",
          direction: "in",
        },
      ],
    });
    expect(bill2.voucherId).not.toBe(bill1.voucherId);

    // The procurement stock journal from bill1 MUST now be marked reversed
    const afterAmendOrigJournal = await sql`
      SELECT id::text, status
      FROM voucher
      WHERE id = ${preAmendJournals[0]!.id}::uuid
    `;
    expect(afterAmendOrigJournal[0]!.status).toBe("reversed");

    // GRN status must roll back to 'posted' since bill1's match was rolled back
    const grnAfterAmend = await getGrn(ownerScope(), grnId);
    expect(grnAfterAmend?.status).toBe("posted");

    // Purchase Account must net to 0.00 and Total Expenses / Net Profit must NOT be skewed by orphaned CR 10,000
    const overview = await computeAnalyticsOverview(ownerScope());
    expect(overview.reconciliation.pnlTotalExpenses).toBe("0.00");
    expect(overview.reconciliation.pnlNetProfit).toBe("0.00");

    // Trial balance Stock-in-hand debit must equal 4000.00 (from bill2) and Super Sani Fix payable = 4720.00
    const balances = await sql`
      SELECT a.name,
        (COALESCE(SUM(vl.debit::numeric), 0) - COALESCE(SUM(vl.credit::numeric), 0))::numeric(18,2)::text AS net
      FROM account a
      JOIN voucher_line vl ON vl.account_id = a.id
      JOIN voucher v ON v.id = vl.voucher_id
      WHERE a.company_id = ${companyId}::uuid
        AND v.status IN ('posted', 'amended', 'reversed')
        AND v.is_cancelled = false
      GROUP BY a.name
    `;
    const byName = new Map(balances.map((b) => [b.name, b.net]));
    expect(byName.get("Purchase Account")).toBe("0.00");
    expect(byName.get("Stock-in-hand")).toBe("4000.00");
    expect(byName.get("Super Sani Fix")).toBe("-4720.00");
  });
});
