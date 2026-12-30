import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { IsoDate, Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createLedger, listAccountMasters } from "../accounts";
import {
  computeWeightedSettlementAnalysisRatios,
  createCostCategory,
  createCostCentre,
  createInternalOrder,
  createProfitCentre,
  listBillableSalesSources,
  rescaleCostCentreAllocations,
  updateAccountGroupAnalysisModes,
  updateCentreGovernance,
  updateCpcSettings,
  validateCentresForDateInTx,
} from "../cpc";
import { createPartyService } from "../parties";
import {
  approvePurchaseOrder,
  createGrn,
  createPurchaseOrder,
  listBillableProcurementSources,
} from "../procurement";
import {
  actOnSalesOrderApproval,
  convertQuotationToOrder,
  createDeliveryNote,
  createInvoiceFromSalesOrders,
  createSalesQuotation,
  submitSalesOrder,
} from "../sales-order";
import { createStockMasters } from "../stock";
import { recordStockMovementInTx } from "../stock/postings";
import { createTransactionService } from "../transactions";
import { ENTRY_FLOWS } from "../transactions/flows";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-pickup-user-${stamp}`;
const period: Period = {
  key: "custom",
  from: "2026-12-01" as IsoDate,
  to: "2026-12-31" as IsoDate,
};

const txService = createTransactionService();
const partyService = createPartyService();
const stockMasters = createStockMasters();

let companyId = "";
let scope: ReportScope;
let primaryCatId = "";
let ccSalesAId = "";
let ccSalesBId = "";
let ccMarketingId = "";
let ccOpsId = "";
let ccExpiredId = "";
let pcOfficeId = "";
let pcIndustrialId = "";
let internalOrderId = "";
let internalOrder2Id = "";
let mainGodownId = "";
let eastGodownId = "";
let customerId = "";
let supplierId = "";
let salesLedgerId = "";
let purchaseLedgerId = "";
let consultingExpenseLedgerId = "";
let resaleItemId = "";
let industrialItemId = "";
let serviceItemId = "";

const flowPurchase = ENTRY_FLOWS.find((f) => f.id === "purchase")!;
const flowSaleReturn = ENTRY_FLOWS.find((f) => f.id === "sale-return")!;

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (
      legal_name, owner_user_id, books_begin_date, state_code, is_demo,
      multi_godown_enabled, created_at, updated_at
    )
    VALUES (
      ${`CPC Pickup AutoFetch Co ${stamp}`}, ${userId}, '2026-04-01', '07', true,
      true, NOW(), NOW()
    )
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
    allowMultiCentreSplits: true,
    cpcApplyFromDate: "2026-04-01",
  });

  const cats = await withTenantTx(client, companyId, userId, (tx) =>
    tx.execute<{ id: string; is_primary: boolean }>(sql`
      SELECT id::text, is_primary FROM cost_category WHERE company_id = ${companyId}::uuid
    `),
  );
  primaryCatId =
    cats.find((cat) => cat.is_primary)?.id ??
    (
      await createCostCategory(scope, {
        code: "PRIMARY",
        name: "Primary",
      })
    ).id;

  ccSalesAId = (
    await createCostCentre(scope, {
      code: "SLS-A",
      name: "Delhi Sales Team A",
      type: "selling",
      categoryId: primaryCatId,
    })
  ).id;

  ccSalesBId = (
    await createCostCentre(scope, {
      code: "SLS-B",
      name: "Noida Sales Team B",
      type: "selling",
      categoryId: primaryCatId,
    })
  ).id;

  ccMarketingId = (
    await createCostCentre(scope, {
      code: "MKT",
      name: "Marketing & Campaigns",
      type: "selling",
      categoryId: primaryCatId,
    })
  ).id;

  ccOpsId = (
    await createCostCentre(scope, {
      code: "OPS-DIR",
      name: "Facility Maintenance Ops",
      type: "administration",
      categoryId: primaryCatId,
    })
  ).id;

  ccExpiredId = (
    await createCostCentre(scope, {
      code: "EXP-CC",
      name: "Retired Q1 Promotion",
      type: "selling",
      categoryId: primaryCatId,
      validFrom: "2026-04-01",
      validTo: "2026-09-30",
    })
  ).id;
  await updateCentreGovernance(scope, "cost_centre", ccExpiredId, {
    lifecycleState: "LOCKED",
    lockActualPrimaryCosts: true,
  });

  pcOfficeId = (
    await createProfitCentre(scope, {
      code: "OFF-SUP",
      name: "Office & Facility Supplies",
    })
  ).id;

  pcIndustrialId = (
    await createProfitCentre(scope, {
      code: "IND-CON",
      name: "Industrial Consumables",
    })
  ).id;

  internalOrderId = (
    await createInternalOrder(scope, {
      code: "IO-EXPO-26",
      name: "Annual Trade Expo Build",
      orderType: "expo",
      settlementRules: [
        {
          receiverType: "profit_centre",
          receiverId: pcOfficeId,
          percent: "100",
        },
      ],
    })
  ).id;

  internalOrder2Id = (
    await createInternalOrder(scope, {
      code: "IO-PLANT-26",
      name: "Industrial Line Refit",
      orderType: "overhaul",
      settlementRules: [
        {
          receiverType: "profit_centre",
          receiverId: pcIndustrialId,
          percent: "100",
        },
      ],
    })
  ).id;

  const groups = await listAccountMasters(scope);
  const salesGrp = groups.find((g) => g.reservedKey === "sales_accounts")!;
  const purGrp = groups.find((g) => g.reservedKey === "purchase_accounts")!;
  const dirExpGrp = groups.find((g) => g.reservedKey === "direct_expenses")!;
  const indExpGrp = groups.find((g) => g.reservedKey === "indirect_expenses")!;

  salesLedgerId = salesGrp.ledgers[0]!.id;
  purchaseLedgerId = purGrp.ledgers[0]!.id;
  consultingExpenseLedgerId = (
    await createLedger(scope, {
      name: "Contractual Facility Services",
      groupId: dirExpGrp.id,
    })
  ).id;

  // Enforce Real Indian CoA settings: purchase_accounts = cc not_applicable, direct_expenses = required
  await client`
    UPDATE account_group
    SET cc_applicability = 'not_applicable', pc_applicability = 'required'
    WHERE id = ${purGrp.id}::uuid AND company_id = ${companyId}::uuid
  `;
  await client`
    UPDATE account_group
    SET cc_applicability = 'required', pc_applicability = 'optional'
    WHERE id IN (${dirExpGrp.id}::uuid, ${indExpGrp.id}::uuid)
      AND company_id = ${companyId}::uuid
  `;
  await updateAccountGroupAnalysisModes(scope, [
    {
      groupId: salesGrp.id,
      costCentreMode: "optional",
      profitCentreMode: "required",
    },
  ]);

  const godowns = await stockMasters.listGodowns(scope);
  mainGodownId = godowns[0]!.id;
  eastGodownId = (
    await stockMasters.createGodown(scope, {
      name: "Noida East Hub",
      code: "NOIDA-WH",
      allowDirectStock: true,
    })
  ).id;

  const sup = await partyService.createParty(scope, "creditor", {
    name: "Apex Paper & Mill Distributors",
    stateCode: "07",
    creditPeriodDays: 30,
  });
  supplierId = sup.accountId;

  const cust = await partyService.createParty(scope, "debtor", {
    name: "Metro Enterprise Buyer",
    stateCode: "07",
    creditPeriodDays: 15,
  });
  customerId = cust.accountId;

  // Configure Tier 0 Party defaults (customer salesperson + vendor godown)
  await client`
    UPDATE account
    SET default_salesperson = 'Riya Sharma',
        default_godown_id = ${eastGodownId}::uuid,
        default_cost_centre_id = ${ccSalesAId}::uuid
    WHERE id = ${customerId}::uuid AND company_id = ${companyId}::uuid
  `;

  const units = await stockMasters.listUnits(scope);
  const unitId = units[0]?.id ?? null;

  resaleItemId = (
    await stockMasters.createItem(scope, {
      name: "A4 Copier Paper 75 GSM",
      unitId,
      itemType: "stock",
      incomeAccountId: salesLedgerId,
      expenseAccountId: purchaseLedgerId,
      defaultProfitCentreId: pcOfficeId,
      gstRate: "0",
    })
  ).id;

  industrialItemId = (
    await stockMasters.createItem(scope, {
      name: "CNC Coolant 20L Drum",
      unitId,
      itemType: "stock",
      incomeAccountId: salesLedgerId,
      expenseAccountId: purchaseLedgerId,
      defaultProfitCentreId: pcIndustrialId,
      gstRate: "0",
    })
  ).id;

  serviceItemId = (
    await stockMasters.createItem(scope, {
      name: "Booth Fabrication Service",
      unitId,
      itemType: "service",
      incomeAccountId: salesLedgerId,
      expenseAccountId: consultingExpenseLedgerId,
      defaultProfitCentreId: pcOfficeId,
      gstRate: "0",
    })
  ).id;

  // Seed opening stock so delivery note / sales invoice pickup can issue inventory
  await withTenantTx(client, companyId, userId, (tx) =>
    recordStockMovementInTx(
      tx,
      scope,
      {
        companyId,
        stockItemId: resaleItemId,
        godownId: mainGodownId,
        voucherId: null,
        voucherLineId: null,
        direction: "in",
        quantity: "200.0000",
        rate: "200.00",
        amount: "40000.00",
        date: "2026-12-01",
        kind: "opening",
        idempotencyKey: `opening-${companyId}-${resaleItemId}`,
      },
      {
        inflowContraAccountId: purchaseLedgerId,
        itemLabel: "A4 Copier Paper 75 GSM",
      },
    ),
  );
});

afterAll(async () => {
  await client`DELETE FROM period_lock WHERE company_id = ${companyId}::uuid`;
  await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  await client.end();
});

describe("CPC Reference Pick-Up & Master Auto-Fetch", () => {
  it("carries 60%/40% CC splits, PC, godown, salesperson across Quotation -> SO -> Challan -> Invoice -> Partial Credit Note", async () => {
    const quote = await createSalesQuotation(scope, {
      customerAccountId: customerId,
      quoteDate: "2026-12-02",
      validUntil: "2026-12-20",
      salesperson: "Riya Sharma",
      deliveryGodownId: mainGodownId,
      profitCentreId: pcOfficeId,
      internalOrderId,
      lines: [
        {
          stockItemId: resaleItemId,
          quantity: "100",
          rate: "1000.00",
          gstRate: "0",
          godownId: mainGodownId,
          profitCentreId: pcOfficeId,
          internalOrderId,
          allocationsJson: [
            {
              costCentreId: ccSalesAId,
              costCentreName: "Delhi Sales Team A",
              percent: "60",
              shareBasis: "percent",
            },
            {
              costCentreId: ccSalesBId,
              costCentreName: "Noida Sales Team B",
              percent: "40",
              shareBasis: "percent",
            },
          ],
        },
      ],
    });

    const so = await convertQuotationToOrder(scope, quote.id);
    expect(so.salesperson).toBe("Riya Sharma");
    expect(so.profitCentreId).toBe(pcOfficeId);
    expect(so.internalOrderId).toBe(internalOrderId);
    const submittedSo = await submitSalesOrder(scope, so.id);
    if (submittedSo.order.status === "pending_approval") {
      await actOnSalesOrderApproval(scope, {
        orderId: so.id,
        decision: "approve",
      });
    }

    const dn = await createDeliveryNote(scope, {
      customerAccountId: customerId,
      deliveryDate: "2026-12-03",
      lines: [
        {
          salesOrderId: so.id,
          salesOrderLineId: so.lines[0]!.id,
          quantity: "40",
        },
      ],
    });
    expect(dn.salesperson).toBe("Riya Sharma");
    expect(dn.profitCentreId).toBe(pcOfficeId);
    expect(dn.lines[0]!.profitCentreId).toBe(pcOfficeId);
    const dnScaled = dn.lines[0]!.allocationsJson as Array<{
      amountPaise: number;
    }>;
    expect(dnScaled.reduce((s, a) => s + a.amountPaise, 0)).toBe(4000000);
    expect(dnScaled[0]!.amountPaise).toBe(2400000);
    expect(dnScaled[1]!.amountPaise).toBe(1600000);

    const salesSources = await listBillableSalesSources(scope, customerId);
    expect(salesSources.length).toBeGreaterThanOrEqual(2);
    const dnSrc = salesSources.find((s) => s.id === dn.id)!;
    expect(dnSrc.salesperson).toBe("Riya Sharma");
    expect(dnSrc.lines[0]!.godownId).toBe(mainGodownId);

    // Invoice 100 qty from SO (₹1,00,000 -> ₹60,000 + ₹40,000 split)
    const inv = await createInvoiceFromSalesOrders(scope, {
      customerAccountId: customerId,
      invoiceDate: "2026-12-04",
      salesAccountId: salesLedgerId,
      lines: [
        {
          salesOrderId: so.id,
          salesOrderLineId: so.lines[0]!.id,
          quantity: "100",
        },
      ],
    });

    const invAllocs = (await client`
      SELECT vl.profit_centre_id::text, cca.cost_centre_id::text, cca.amount_paise::int AS amount_paise, cca.share_percent::text
      FROM voucher_line vl
      JOIN cost_centre_allocation cca ON cca.voucher_line_id = vl.id
      WHERE vl.voucher_id = ${inv.id}::uuid
        AND cca.superseded_by IS NULL
      ORDER BY cca.amount_paise DESC
    `) as Array<{
      profit_centre_id: string | null;
      cost_centre_id: string;
      amount_paise: number;
      share_percent: string;
    }>;
    expect(invAllocs).toHaveLength(2);
    expect(invAllocs[0]!.profit_centre_id).toBe(pcOfficeId);
    expect(invAllocs[0]!.cost_centre_id).toBe(ccSalesAId);
    expect(invAllocs[0]!.amount_paise).toBe(6000000);
    expect(invAllocs[1]!.amount_paise).toBe(4000000);

    // Partial Credit Note (₹25,000 against ₹1,00,000 invoice) inherits & scales to ₹15,000 + ₹10,000 exact paise
    const cnPost = await txService.postFlow(
      scope,
      {
        flow: flowSaleReturn,
        partyAccountId: customerId,
        cashAccountId: "",
        toAccountId: "",
        date: "2026-12-05",
        reference: "",
        narration: "Partial return 25 units",
        dueDate: null,
        creditPeriodDays: null,
        originalVoucherId: inv.id,
        originalInvoices: [
          {
            invoiceNumber: inv.voucherNumber,
            invoiceDate: "2026-12-04",
            invoiceValue: "100000.00",
          },
        ],
        reasonCode: "sales_return",
        items: [
          {
            key: "cn-1",
            accountId: salesLedgerId,
            description: "A4 Copier Paper 75 GSM",
            quantity: "25",
            rate: "1000.00",
            discount: "0.00",
            stockItemId: resaleItemId,
            taxRateId: null,
            godownId: mainGodownId,
          },
        ],
        journal: [],
        amount: "25000.00",
        allocations: [
          {
            billType: "against_ref",
            billName: inv.voucherNumber,
            amount: "25000.00",
          },
        ],
        stock: [
          {
            stockItemId: resaleItemId,
            stockItemName: "A4 Copier Paper 75 GSM",
            godownId: mainGodownId,
            godownName: "Main Warehouse",
            quantity: "25.0000",
            unitSymbol: "Nos",
            rate: "1000.00",
            amount: "25000.00",
            direction: "in",
          },
        ],
      },
      { referenceId: inv.id },
    );

    const cnAllocs = (await client`
      SELECT vl.profit_centre_id::text, cca.cost_centre_id::text, cca.amount_paise::int AS amount_paise
      FROM voucher_line vl
      JOIN cost_centre_allocation cca ON cca.voucher_line_id = vl.id
      WHERE vl.voucher_id = ${cnPost.voucherId}::uuid
        AND cca.superseded_by IS NULL
      ORDER BY cca.amount_paise DESC
    `) as Array<{
      profit_centre_id: string | null;
      cost_centre_id: string;
      amount_paise: number;
    }>;
    expect(cnAllocs).toHaveLength(2);
    expect(cnAllocs[0]!.profit_centre_id).toBe(pcOfficeId);
    expect(cnAllocs[0]!.cost_centre_id).toBe(ccSalesAId);
    expect(cnAllocs[0]!.amount_paise).toBe(1500000);
    expect(cnAllocs[1]!.cost_centre_id).toBe(ccSalesBId);
    expect(cnAllocs[1]!.amount_paise).toBe(1000000);
  });

  it("enforces resale vs expense P2P guard and preserves distinct multi-GRN PC, godown & IO lines", async () => {
    // 1. Resale Stock PO + GRN -> even with ccMarketingId on PO, Purchase Bill keeps Real CC = NULL
    const poResale1 = await createPurchaseOrder(scope, {
      poDate: "2026-12-06",
      supplierAccountId: supplierId,
      deliveryGodownId: mainGodownId,
      costCentreId: ccMarketingId,
      profitCentreId: pcOfficeId,
      internalOrderId,
      lines: [
        {
          stockItemId: resaleItemId,
          itemName: "A4 Copier Paper 75 GSM",
          orderedQty: "50",
          rate: "200.00",
          gstRate: "0",
          godownId: mainGodownId,
          costCentreId: ccMarketingId,
          profitCentreId: pcOfficeId,
          internalOrderId,
        },
      ],
    });
    if (poResale1.status !== "approved")
      await approvePurchaseOrder(scope, poResale1.id);

    const grn1 = await createGrn(scope, {
      grnDate: "2026-12-07",
      purchaseOrderId: poResale1.id,
      supplierAccountId: supplierId,
      godownId: mainGodownId,
      lines: [
        {
          purchaseOrderId: poResale1.id,
          purchaseOrderLineId: poResale1.lines[0]!.id,
          stockItemId: resaleItemId,
          itemName: "A4 Copier Paper 75 GSM",
          godownId: mainGodownId,
          receivedQty: "50",
          acceptedQty: "50",
          rejectedQty: "0",
          rate: "200.00",
        },
      ],
    });

    // 2. Second GRN with DIFFERENT Profit Centre (Industrial Consumables), DIFFERENT Godown (Noida East), DIFFERENT IO
    const poResale2 = await createPurchaseOrder(scope, {
      poDate: "2026-12-06",
      supplierAccountId: supplierId,
      deliveryGodownId: eastGodownId,
      profitCentreId: pcIndustrialId,
      internalOrderId: internalOrder2Id,
      lines: [
        {
          stockItemId: industrialItemId,
          itemName: "CNC Coolant 20L Drum",
          orderedQty: "10",
          rate: "500.00",
          gstRate: "0",
          godownId: eastGodownId,
          profitCentreId: pcIndustrialId,
          internalOrderId: internalOrder2Id,
        },
      ],
    });
    if (poResale2.status !== "approved")
      await approvePurchaseOrder(scope, poResale2.id);

    const grn2 = await createGrn(scope, {
      grnDate: "2026-12-07",
      purchaseOrderId: poResale2.id,
      supplierAccountId: supplierId,
      godownId: eastGodownId,
      lines: [
        {
          purchaseOrderId: poResale2.id,
          purchaseOrderLineId: poResale2.lines[0]!.id,
          stockItemId: industrialItemId,
          itemName: "CNC Coolant 20L Drum",
          godownId: eastGodownId,
          receivedQty: "10",
          acceptedQty: "10",
          rejectedQty: "0",
          rate: "500.00",
        },
      ],
    });

    const billable = await listBillableProcurementSources(scope, supplierId);
    const b1 = billable.find((s) => s.id === grn1.id)!;
    const b2 = billable.find((s) => s.id === grn2.id)!;
    expect(b1.lines[0]!.ccApplicability).toBe("not_applicable");
    expect(b1.lines[0]!.godownId).toBe(mainGodownId);
    expect(b2.lines[0]!.profitCentreId).toBe(pcIndustrialId);
    expect(b2.lines[0]!.godownId).toBe(eastGodownId);
    expect(b2.lines[0]!.internalOrderId).toBe(internalOrder2Id);

    // Combine BOTH GRNs into ONE Purchase Bill -> verify Real CC = 0 rows and both PCs retained!
    const multiGrnBill = await txService.postFlow(scope, {
      flow: flowPurchase,
      partyAccountId: supplierId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-12-08",
      reference: "SUP-MULTI-01",
      supplierInvoiceNumber: "SUP-MULTI-01",
      narration: "Multi-GRN stock purchase",
      dueDate: "2027-01-07",
      creditPeriodDays: 30,
      items: [
        {
          key: "mg-1",
          accountId: purchaseLedgerId,
          description: "A4 Copier Paper 75 GSM",
          quantity: "50",
          rate: "200.00",
          discount: "0.00",
          stockItemId: resaleItemId,
          taxRateId: null,
          godownId: mainGodownId,
          profitCentreId: pcOfficeId,
        },
        {
          key: "mg-2",
          accountId: purchaseLedgerId,
          description: "CNC Coolant 20L Drum",
          quantity: "10",
          rate: "500.00",
          discount: "0.00",
          stockItemId: industrialItemId,
          taxRateId: null,
          godownId: eastGodownId,
          profitCentreId: pcIndustrialId,
        },
      ],
      journal: [],
      amount: "15000.00",
      allocations: [],
      stock: [
        {
          stockItemId: resaleItemId,
          stockItemName: "A4 Copier Paper 75 GSM",
          godownId: mainGodownId,
          godownName: "Main Warehouse",
          quantity: "50.0000",
          unitSymbol: "Nos",
          rate: "200.00",
          amount: "10000.00",
          direction: "in",
        },
        {
          stockItemId: industrialItemId,
          stockItemName: "CNC Coolant 20L Drum",
          godownId: eastGodownId,
          godownName: "Noida East Hub",
          quantity: "10.0000",
          unitSymbol: "Nos",
          rate: "500.00",
          amount: "5000.00",
          direction: "in",
        },
      ],
      procurement: {
        purchaseOrderId: poResale1.id,
        grnIds: [grn1.id, grn2.id],
        lines: [
          {
            itemKey: "mg-1",
            stockItemId: resaleItemId,
            itemName: "A4 Copier Paper 75 GSM",
            purchaseOrderLineId: poResale1.lines[0]!.id,
            grnLineId: grn1.lines[0]!.id,
            billedQty: "50",
            billedRate: "200.00",
          },
          {
            itemKey: "mg-2",
            stockItemId: industrialItemId,
            itemName: "CNC Coolant 20L Drum",
            purchaseOrderLineId: poResale2.lines[0]!.id,
            grnLineId: grn2.lines[0]!.id,
            billedQty: "10",
            billedRate: "500.00",
          },
        ],
      },
    });

    const resaleAllocs = (await client`
      SELECT cca.id FROM cost_centre_allocation cca
      WHERE cca.voucher_id = ${multiGrnBill.voucherId}::uuid
        AND cca.cost_centre_id IS NOT NULL
        AND COALESCE(cca.posting_type, 'REAL') = 'REAL'
        AND cca.superseded_by IS NULL
    `) as Array<{ id: string }>;
    expect(resaleAllocs).toHaveLength(0);

    const multiLines = (await client`
      SELECT vl.profit_centre_id::text, GREATEST(vl.debit, vl.credit)::text AS amt
      FROM voucher_line vl
      WHERE vl.voucher_id = ${multiGrnBill.voucherId}::uuid
        AND vl.account_id = ${purchaseLedgerId}::uuid
      ORDER BY GREATEST(vl.debit, vl.credit) DESC
    `) as Array<{ profit_centre_id: string | null; amt: string }>;
    expect(multiLines.map((l) => l.profit_centre_id)).toEqual([
      pcOfficeId,
      pcIndustrialId,
    ]);

    // 3. Service/Expense PO carries Real CC + IO onto Purchase Bill!
    const poExpense = await createPurchaseOrder(scope, {
      poDate: "2026-12-08",
      supplierAccountId: supplierId,
      deliveryGodownId: mainGodownId,
      costCentreId: ccOpsId,
      profitCentreId: pcOfficeId,
      internalOrderId,
      lines: [
        {
          stockItemId: serviceItemId,
          itemName: "Booth Fabrication Service",
          orderedQty: "1",
          rate: "12000.00",
          gstRate: "0",
          costCentreId: ccOpsId,
          profitCentreId: pcOfficeId,
          internalOrderId,
        },
      ],
    });
    if (poExpense.status !== "approved")
      await approvePurchaseOrder(scope, poExpense.id);

    const expenseBill = await txService.postFlow(scope, {
      flow: flowPurchase,
      partyAccountId: supplierId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-12-09",
      reference: "SUP-EXP-01",
      supplierInvoiceNumber: "SUP-EXP-01",
      narration: "Expo booth service bill",
      dueDate: "2027-01-08",
      creditPeriodDays: 30,
      isServiceVoucher: true,
      items: [
        {
          key: "exp-1",
          accountId: consultingExpenseLedgerId,
          description: "Booth Fabrication Service",
          quantity: "1",
          rate: "12000.00",
          discount: "0.00",
          stockItemId: serviceItemId,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "12000.00",
      allocations: [],
      stock: [],
      procurement: {
        purchaseOrderId: poExpense.id,
        grnIds: [],
        lines: [
          {
            itemKey: "exp-1",
            stockItemId: serviceItemId,
            itemName: "Booth Fabrication Service",
            purchaseOrderLineId: poExpense.lines[0]!.id,
            grnLineId: null,
            billedQty: "1",
            billedRate: "12000.00",
          },
        ],
      },
    });

    const expAllocs = (await client`
      SELECT v.internal_order_id::text, vl.profit_centre_id::text, cca.cost_centre_id::text, cca.amount_paise::int AS amount_paise
      FROM voucher v
      JOIN voucher_line vl ON vl.voucher_id = v.id
      JOIN cost_centre_allocation cca ON cca.voucher_line_id = vl.id
      WHERE v.id = ${expenseBill.voucherId}::uuid
        AND cca.superseded_by IS NULL
    `) as Array<{
      internal_order_id: string | null;
      profit_centre_id: string | null;
      cost_centre_id: string;
      amount_paise: number;
    }>;
    expect(expAllocs).toHaveLength(1);
    expect(expAllocs[0]!.cost_centre_id).toBe(ccOpsId);
    expect(expAllocs[0]!.profit_centre_id).toBe(pcOfficeId);
    expect(expAllocs[0]!.amount_paise).toBe(1200000);
    expect(expAllocs[0]!.internal_order_id).toBe(internalOrderId);
  });

  it("computes Tier 0 party defaults, weighted settlement ratios, and zero-UUID clone warnings", async () => {
    const flowAccounts = await txService.listAccounts(scope);
    const custAcct = flowAccounts.find((a) => a.id === customerId)!;
    expect(custAcct.defaultSalesperson).toBe("Riya Sharma");
    expect(custAcct.defaultGodownId).toBe(eastGodownId);
    expect(custAcct.defaultCostCentreId).toBe(ccSalesAId);

    const purAcct = flowAccounts.find((a) => a.id === purchaseLedgerId)!;
    expect(purAcct.ccApplicability).toBe("not_applicable");

    // Weighted settlement ratios across multi-invoice receipt without LLM calls
    const vList = (await client`
      SELECT id::text, voucher_number, total_amount::text
      FROM voucher
      WHERE company_id = ${companyId}::uuid
        AND voucher_type = 'sales'
        AND status = 'posted'
      ORDER BY created_at DESC
      LIMIT 1
    `) as Array<{ id: string; voucher_number: string; total_amount: string }>;
    expect(vList.length).toBe(1);

    const settleRatios = await computeWeightedSettlementAnalysisRatios(scope, [
      {
        voucherId: vList[0]!.id,
        voucherNumber: vList[0]!.voucher_number,
        allocatedAmount: "20000.00",
      },
    ]);
    expect(settleRatios.defaultProfitCentreId).toBe(pcOfficeId);
    expect(settleRatios.costCentreRatios).toHaveLength(2);
    const byCc = new Map(
      settleRatios.costCentreRatios.map((r) => [r.costCentreId, r]),
    );
    expect(byCc.get(ccSalesAId)?.amountPaise).toBe(1200000);
    expect(byCc.get(ccSalesBId)?.amountPaise).toBe(800000);
    expect(settleRatios.provenanceLabel).toContain(vList[0]!.voucher_number);
    expect(settleRatios.provenanceLabel).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-/i,
    );

    // Clone date validity & lock warning returns human centre name with ZERO raw UUIDs
    const cloneCheck = await withTenantTx(client, companyId, userId, (tx) =>
      validateCentresForDateInTx(
        tx,
        companyId,
        "2026-12-14",
        [
          { dimension: "cost_centre", id: ccExpiredId },
          { dimension: "cost_centre", id: ccSalesAId },
          { dimension: "profit_centre", id: pcOfficeId },
        ],
        "expense",
      ),
    );
    expect(cloneCheck.validCostCentreIds.has(ccSalesAId)).toBe(true);
    expect(cloneCheck.validCostCentreIds.has(ccExpiredId)).toBe(false);
    expect(cloneCheck.warnings).toHaveLength(1);
    expect(cloneCheck.warnings[0]!.centreName).toBe("Retired Q1 Promotion");
    expect(cloneCheck.warnings[0]!.reason).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-/i,
    );

    // Odd-paise rescale check
    const scaledOdd = rescaleCostCentreAllocations({
      allocations: [
        { costCentreId: ccSalesAId, costCentreName: "A", percent: "60" },
        { costCentreId: ccSalesBId, costCentreName: "B", percent: "40" },
      ],
      targetAmountPaise: 10001,
    });
    expect(scaledOdd.reduce((s, r) => s + r.amountPaise, 0)).toBe(10001);
  });
});
