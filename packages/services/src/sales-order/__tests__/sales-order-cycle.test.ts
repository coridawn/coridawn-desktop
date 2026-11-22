import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import {
  createSql,
  schema,
  seedCompanyMasters,
  withTenantTx,
} from "@indisoftpro/db";
import {
  actOnSalesOrderApproval,
  cancelSalesOrder,
  convertQuotationToOrder,
  createDeliveryNote,
  createInvoiceFromSalesOrders,
  createSalesOrder,
  createSalesQuotation,
  getPendingSalesOrdersReport,
  getSalesOrderDetails,
  receiveAdvanceForSalesOrder,
  submitSalesOrder,
} from "../index";
import { listOpenCredits } from "../../billwise";

const { account, godown, stockItem } = schema;
const ownerSql = createSql(process.env.DATABASE_URL);
const stamp = Date.now();
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };
const userId = `so-user-${stamp}`;

let companyId: string;
let otherCompanyId: string;
let customerId: string;
let salesAccId: string;
let cashAccId: string;
let itemId: string;
let godownId: string;

function scope(): ReportScope {
  return { companyId, userId, period };
}

describe("Phase 5: Sales Order Cycle (Quotation -> Order -> Approval -> Reserve -> Deliver -> Invoice -> Advance)", () => {
  beforeAll(async () => {
    const [co] = (await ownerSql`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`SO Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
      RETURNING id::text AS id
    `) as Array<{ id: string }>;
    companyId = co!.id;

    const [coB] = (await ownerSql`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`SO Co B ${stamp}`}, ${`so-b-${stamp}`}, '2026-04-01', NOW(), NOW())
      RETURNING id::text AS id
    `) as Array<{ id: string }>;
    otherCompanyId = coB!.id;

    // Ensure Scale plan for feature entitlements
    const [scalePlan] = (await ownerSql`
      SELECT id::text AS id FROM plan WHERE name = 'scale' LIMIT 1
    `) as Array<{ id: string }>;
    if (scalePlan) {
      await ownerSql`
        INSERT INTO subscription (company_id, plan_id, status, current_period_start, current_period_end, created_at, updated_at)
        VALUES (${companyId}::uuid, ${scalePlan.id}::uuid, 'active', NOW() - interval '1 day', NOW() + interval '30 days', NOW(), NOW())
      `;
    }

    await withTenantTx(ownerSql, companyId, userId, (tx) =>
      seedCompanyMasters({ tx, companyId }),
    );

    await withTenantTx(ownerSql, companyId, userId, async (tx) => {
      const [debtorGrp] = (await tx.execute<{ id: string }>(
        `SELECT id::text AS id FROM account_group WHERE company_id = '${companyId}'::uuid AND reserved_key = 'sundry_debtors' LIMIT 1`,
      )) as Array<{ id: string }>;
      const [sales] = (await tx.execute<{ id: string }>(
        `SELECT a.id::text AS id FROM account a JOIN account_group ag ON ag.id = a.account_group_id WHERE a.company_id = '${companyId}'::uuid AND ag.reserved_key = 'sales_accounts' LIMIT 1`,
      )) as Array<{ id: string }>;
      const [cash] = (await tx.execute<{ id: string }>(
        `SELECT id::text AS id FROM account WHERE company_id = '${companyId}'::uuid AND name = 'Cash' LIMIT 1`,
      )) as Array<{ id: string }>;

      salesAccId = sales!.id;
      cashAccId = cash!.id;

      const [cust] = await tx
        .insert(account)
        .values({
          companyId,
          accountGroupId: debtorGrp!.id,
          name: `SO Customer ${stamp}`,
          ledgerKind: "customer",
          isParty: true,
          partyType: "debtor",
          billWiseEnabled: true,
          creditPeriodDays: 30,
        })
        .returning({ id: account.id });
      customerId = cust!.id;

      const [gd] = await tx
        .insert(godown)
        .values({ companyId, name: "Main Warehouse" })
        .returning({ id: godown.id });
      godownId = gd!.id;

      const [it] = await tx
        .insert(stockItem)
        .values({
          companyId,
          name: `Brass Lamp ${stamp}`,
          hsnSac: "9405",
          openingQuantity: "100.0000",
          openingRate: "500.00",
        })
        .returning({ id: stockItem.id });
      itemId = it!.id;
    });
  });

  afterAll(async () => {
    for (const cid of [companyId, otherCompanyId]) {
      if (cid) {
        await ownerSql`DELETE FROM subscription WHERE company_id = ${cid}::uuid`.catch(
          () => undefined,
        );
        await ownerSql`DELETE FROM company WHERE id = ${cid}::uuid`.catch(
          () => undefined,
        );
      }
    }
    await ownerSql.end({ timeout: 2 });
  });

  it("executes full Quotation -> Sales Order -> Approval -> Reservation -> Partial Delivery (6/10) -> Partial Invoice (4/10) -> Advance + Cancellation & RLS", async () => {
    // 1. Quotation -> Convert to Sales Order
    const quote = await createSalesQuotation(
      scope(),
      {
        customerAccountId: customerId,
        quoteDate: "2026-04-05",
        validUntil: "2026-04-25",
        lines: [
          {
            stockItemId: itemId,
            description: "Brass Lamp",
            quantity: "10",
            rate: "12000.00",
            gstRate: "0",
            godownId,
          },
        ],
      },
      ownerSql,
    );
    expect(quote.status).toBe("draft");

    const so = await convertQuotationToOrder(
      scope(),
      quote.id,
      { deliveryGodownId: godownId },
      ownerSql,
    );
    expect(so.status).toBe("draft");

    // 2. Submit (>= ₹1,00,000 -> pending_approval) -> Approve -> Confirmed + Reserved (10)
    const submitted = await submitSalesOrder(
      scope(),
      so.id,
      { requireApprovalAbovePaise: 10_000_000 },
      ownerSql,
    );
    expect(submitted.order.status).toBe("pending_approval");

    const approved = await actOnSalesOrderApproval(
      scope(),
      { orderId: so.id, decision: "approve", remarks: "Approved by MD" },
      ownerSql,
    );
    expect(approved.status).toBe("confirmed");

    let details = await getSalesOrderDetails(scope(), so.id, ownerSql);
    expect(Number(details.lines[0]!.reservedQty)).toBe(10);

    // 3. Receive advance against SO
    await receiveAdvanceForSalesOrder(
      scope(),
      {
        orderId: so.id,
        cashOrBankAccountId: cashAccId,
        amountPaise: 4_000_000, // ₹40,000
        date: "2026-04-06",
      },
      ownerSql,
    );
    const credits = await listOpenCredits(scope(), customerId, ownerSql);
    expect(credits.some((c) => c.refNo === so.orderNumber)).toBe(true);

    // 4. Golden Case (f): Deliver 6 of 10, Invoice 4 of 10
    await createDeliveryNote(
      scope(),
      {
        customerAccountId: customerId,
        deliveryDate: "2026-04-08",
        godownId,
        lines: [
          {
            salesOrderId: so.id,
            salesOrderLineId: details.lines[0]!.id,
            quantity: "6",
            godownId,
          },
        ],
      },
      ownerSql,
    );

    await createInvoiceFromSalesOrders(
      scope(),
      {
        customerAccountId: customerId,
        invoiceDate: "2026-04-09",
        salesAccountId: salesAccId,
        creditDays: 30,
        lines: [
          {
            salesOrderId: so.id,
            salesOrderLineId: details.lines[0]!.id,
            quantity: "4",
          },
        ],
      },
      ownerSql,
    );

    details = await getSalesOrderDetails(scope(), so.id, ownerSql);
    expect(Number(details.lines[0]!.orderedQty)).toBe(10);
    expect(Number(details.lines[0]!.deliveredQty)).toBe(6);
    expect(Number(details.lines[0]!.invoicedQty)).toBe(4);
    expect(Number(details.lines[0]!.reservedQty)).toBe(4);

    const pending = await getPendingSalesOrdersReport(scope(), ownerSql);
    const row = pending.find((p) => p.orderId === so.id)!;
    expect(row.openToDeliverQty).toBe(4);
    expect(row.reservedQty).toBe(4);

    // 5. Cancel a second SO and verify reservation release
    const so2 = await createSalesOrder(
      scope(),
      {
        customerAccountId: customerId,
        orderDate: "2026-04-10",
        deliveryGodownId: godownId,
        lines: [
          {
            stockItemId: itemId,
            quantity: "5",
            rate: "1000.00",
            godownId,
          },
        ],
      },
      ownerSql,
    );
    await submitSalesOrder(
      scope(),
      so2.id,
      { requireApprovalAbovePaise: 99_999_999 },
      ownerSql,
    );
    const cancelled = await cancelSalesOrder(
      scope(),
      { orderId: so2.id, reason: "Customer postponed" },
      ownerSql,
    );
    expect(cancelled.status).toBe("cancelled");
    const d2 = await getSalesOrderDetails(scope(), so2.id, ownerSql);
    expect(Number(d2.lines[0]!.reservedQty)).toBe(0);

    // 6. RLS check from Company B
    const pendingB = await getPendingSalesOrdersReport(
      { companyId: otherCompanyId, userId: `so-b-${stamp}` },
      ownerSql,
    );
    expect(pendingB).toHaveLength(0);
  });
});
