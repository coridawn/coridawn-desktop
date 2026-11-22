import { eq, sql as drizzleSql } from "drizzle-orm";
import type {
  IsoDate,
  ReportScope,
} from "../../../packages/contracts/src/index";
import {
  schema,
  withTenantTx,
  type createSql,
} from "../../../packages/db/src/index";
import {
  setBillTerms,
  verifyBillWiseReconciliation,
} from "../../../packages/services/src/billwise/index";
import {
  convertQuotationToOrder,
  createDeliveryNote,
  createInvoiceFromSalesOrders,
  createSalesOrder,
  createSalesQuotation,
  receiveAdvanceForSalesOrder,
  submitSalesOrder,
} from "../../../packages/services/src/sales-order/index";
import type { ShowcaseFoundationState } from "./foundation";

type Sql = ReturnType<typeof createSql>;
const { account, billReference } = schema;

export interface ShowcaseBillWiseLayerResult {
  quotationsCreated: number;
  salesOrdersCreated: number;
  deliveryNotesCreated: number;
  msmePartiesTagged: number;
  creditControlCustomerId: string;
  reconciled: boolean;
}

export async function seedShowcaseBillWiseAndSalesLayer(
  sql: Sql,
  state: ShowcaseFoundationState,
): Promise<ShowcaseBillWiseLayerResult> {
  const ownerId = state.personasByKey.owner!.userId;
  const scope: ReportScope = {
    companyId: state.companyId,
    userId: ownerId,
    period: {
      key: "this_fy",
      from: state.fyWindow.currentFy.startDate as IsoDate,
      to: state.fyWindow.asOf as IsoDate,
    },
  };

  const partyEntries = Object.values(state.partiesByKey);
  const firstCustomer =
    partyEntries.find((p) => p.side === "debtor") ?? partyEntries[0]!;
  const firstSupplier =
    partyEntries.find((p) => p.side === "creditor") ?? partyEntries[1]!;

  const firstItem = Object.values(state.itemsBySku)[0]!;
  const firstGodown = Object.values(state.godownsByKey)[0]!;
  const firstBank = Object.values(state.bankAccountsByKey)[0]!;
  const salesAccountId =
    state.ledgersByName["Domestic Sales - Goods"] ??
    state.ledgersByName["Domestic Sales"] ??
    Object.entries(state.ledgersByName).find(([name]) =>
      name.toLowerCase().includes("sales"),
    )?.[1];
  if (!salesAccountId) {
    throw new Error(
      "seedShowcaseBillWiseAndSalesLayer: no sales ledger found in state.ledgersByName",
    );
  }

  let msmePartiesTagged = 0;

  await withTenantTx(sql, state.companyId, ownerId, async (tx) => {
    // 1. Tag a customer with a tight credit limit for Credit Control showcase
    await tx
      .update(account)
      .set({
        billWiseEnabled: true,
        creditPeriodDays: 30,
        creditLimit: "250000.00",
      })
      .where(eq(account.id, firstCustomer.id));

    // 2. Tag a supplier as Micro MSME so 43B(h) 45-day tracker highlights risk bills
    if (firstSupplier) {
      await tx
        .update(account)
        .set({
          billWiseEnabled: true,
          msmeCategory: "micro",
          msmeNumber: "UDYAM-HR-05-0019283",
          creditPeriodDays: 45,
        })
        .where(eq(account.id, firstSupplier.id));
      msmePartiesTagged = 1;
    }

    // 3. Tag one open customer bill with 2-instalment terms if any open bill exists
    const openCustBills = await tx
      .select({
        id: billReference.id,
        originalAmountPaise: billReference.originalAmountPaise,
      })
      .from(billReference)
      .where(
        drizzleSql`${billReference.companyId} = ${state.companyId}::uuid
          AND ${billReference.ledgerId} = ${firstCustomer.id}::uuid
          AND ${billReference.status} IN ('open', 'partial')`,
      )
      .limit(1);

    if (openCustBills[0]) {
      const totalPaise = Number(openCustBills[0].originalAmountPaise);
      const firstHalf = Math.floor(totalPaise / 2);
      const secondHalf = totalPaise - firstHalf;
      await setBillTerms(
        scope,
        openCustBills[0].id,
        {
          creditDays: 30,
          dueDate: state.fyWindow.asOf,
          instalments: [
            {
              dueDate: state.fyWindow.currentFy.startDate,
              amountPaise: firstHalf,
            },
            { dueDate: state.fyWindow.asOf, amountPaise: secondHalf },
          ],
        },
        sql,
      ).catch(() => {
        /* ignore if amount already partially settled */
      });
    }
  });

  // 4. Sales Order Cycle showcase: Quotation -> Converted Sales Order -> Partial Delivery -> Partial Invoice -> Advance
  const q1 = await createSalesQuotation(
    scope,
    {
      customerAccountId: firstCustomer.id,
      quoteDate: state.fyWindow.asOf,
      validUntil: state.fyWindow.asOf,
      notes: "Corporate Diwali gifting quotation — Aranya Crafts",
      lines: [
        {
          stockItemId: firstItem.id,
          description: firstItem.name,
          quantity: "20",
          rate: "1500.00",
          gstRate: "18.00",
          godownId: firstGodown.id,
        },
      ],
    },
    sql,
  );

  const convertedOrder = await convertQuotationToOrder(
    scope,
    q1.id,
    undefined,
    sql,
  );
  await submitSalesOrder(scope, convertedOrder.id, undefined, sql);

  const dn = await createDeliveryNote(
    scope,
    {
      customerAccountId: firstCustomer.id,
      deliveryDate: state.fyWindow.asOf,
      godownId: firstGodown.id,
      lines: [
        {
          salesOrderId: convertedOrder.id,
          salesOrderLineId: await withTenantTx(
            sql,
            state.companyId,
            ownerId,
            async (tx) => {
              const rows = await tx.execute<{ id: string }>(drizzleSql`
                SELECT id::text AS id FROM sales_order_line
                WHERE order_id = ${convertedOrder.id}::uuid
                LIMIT 1
              `);
              return rows[0]!.id;
            },
          ),
          quantity: "12",
        },
      ],
    },
    sql,
  );

  const solId = await withTenantTx(
    sql,
    state.companyId,
    ownerId,
    async (tx) => {
      const rows = await tx.execute<{ id: string }>(drizzleSql`
      SELECT id::text AS id FROM sales_order_line
      WHERE order_id = ${convertedOrder.id}::uuid
      LIMIT 1
    `);
      return rows[0]!.id;
    },
  );

  await createInvoiceFromSalesOrders(
    scope,
    {
      customerAccountId: firstCustomer.id,
      invoiceDate: state.fyWindow.asOf,
      salesAccountId,
      creditDays: 30,
      lines: [
        {
          salesOrderId: convertedOrder.id,
          salesOrderLineId: solId,
          quantity: "10",
        },
      ],
    },
    sql,
  );

  await receiveAdvanceForSalesOrder(
    scope,
    {
      orderId: convertedOrder.id,
      cashOrBankAccountId: firstBank.ledgerAccountId,
      amountPaise: 500000,
      date: state.fyWindow.asOf,
    },
    sql,
  );

  // Also create a second open Sales Order awaiting fulfilment
  await createSalesOrder(
    scope,
    {
      customerAccountId: firstCustomer.id,
      orderDate: state.fyWindow.asOf,
      customerPoRef: "PO-CORP-409",
      expectedDeliveryDate: state.fyWindow.asOf,
      creditDays: 30,
      deliveryGodownId: firstGodown.id,
      lines: [
        {
          stockItemId: firstItem.id,
          description: firstItem.name,
          quantity: "15",
          rate: "1500.00",
          gstRate: "18.00",
          godownId: firstGodown.id,
        },
      ],
    },
    sql,
  );

  const recon = await verifyBillWiseReconciliation(scope, undefined, sql);

  return {
    quotationsCreated: 1,
    salesOrdersCreated: 2,
    deliveryNotesCreated: dn ? 1 : 0,
    msmePartiesTagged,
    creditControlCustomerId: firstCustomer.id,
    reconciled: recon.mismatches.length === 0,
  };
}
