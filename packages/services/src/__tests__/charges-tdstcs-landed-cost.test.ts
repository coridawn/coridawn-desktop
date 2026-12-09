import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { createSql, ensureCompanyMasters, withTenantTx } from "@coridawn/db";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import { checkDuplicateName } from "@coridawn/contracts";
import { computeChargeGst, computeTdsOrTcs } from "@coridawn/tax";
import {
  createChargeService,
  createGstService,
  createTransactionService,
  ENTRY_FLOWS,
} from "../index";
import { createStockMasters, createStockValuation } from "../stock";
import { createPartyService } from "../parties";
import { createLedger } from "../accounts";

const sql = createSql();
const chargeService = createChargeService();
const gstService = createGstService();
const txService = createTransactionService();
const stockMasters = createStockMasters();
const stockValuation = createStockValuation();
const partyService = createPartyService();

describe("Charges, Duplicate Safety, Statutory TDS/TCS, Service Vouchers & Landed Cost", () => {
  let companyId: string;
  const ownerId = `user_chg_owner_${randomUUID().slice(0, 8)}`;
  let supplierWithPanId: string;
  let supplierNoPanId: string;
  let customerWithPanId: string;
  let itemId: string;
  let secondItemId: string;
  let godownId: string;
  let rate18Id: string;
  let purchaseAccId: string;
  let salesAccId: string;

  const scope = (): ReportScope => ({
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
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES ('Charges & TDS Test Co', ${ownerId}, '27', '2026-04-01')
      RETURNING id
    `;
    companyId = co!.id;
    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyId}, ${ownerId}, 'owner', true)`;

    await withTenantTx(sql, companyId, ownerId, async (tx) => {
      await ensureCompanyMasters({ tx, companyId, userId: ownerId });
    });

    const rates = await gstService.listRates(scope());
    rate18Id = rates.find((r) => Number(r.rate) === 18)?.id ?? rates[0]!.id;

    const supPan = await partyService.createParty(scope(), "creditor", {
      name: "Apex Logistics Pvt. Ltd.",
      gstin: "27AABCA1234F1Z9",
      stateCode: "27",
      creditPeriodDays: 30,
    });
    supplierWithPanId = supPan.accountId;

    const supNoPan = await partyService.createParty(scope(), "creditor", {
      name: "Shree Transport Agency",
      stateCode: "27",
      creditPeriodDays: 15,
    });
    supplierNoPanId = supNoPan.accountId;

    const cust = await partyService.createParty(scope(), "debtor", {
      name: "Metro Infra Corporation",
      gstin: "27AAPFU0939F1ZV",
      stateCode: "27",
    });
    customerWithPanId = cust.accountId;

    const units = await stockMasters.listUnits(scope());
    const nos = units.find((u) => u.symbol === "Nos") ?? units[0]!;
    const godowns = await stockMasters.listGodowns(scope());
    godownId = godowns[0]!.id;

    const i1 = await stockMasters.createItem(scope(), {
      name: "Industrial Pump 5HP",
      unitId: nos.id,
      hsnSac: "84137010",
      gstRate: "18.00",
      buyingPrice: "1000.00",
    });
    itemId = i1.id;

    const i2 = await stockMasters.createItem(scope(), {
      name: "Cast Iron Flange 4in",
      unitId: nos.id,
      hsnSac: "73071900",
      gstRate: "18.00",
      buyingPrice: "500.00",
    });
    secondItemId = i2.id;

    const accs = await txService.listAccounts(scope());
    purchaseAccId = accs.find((a) => a.reservedKey === "purchase_accounts")!.id;
    salesAccId = accs.find((a) => a.reservedKey === "sales_accounts")!.id;
  });

  afterAll(async () => {
    if (companyId) {
      await sql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await sql.end();
  });

  it("blocks exact normalized duplicates and surfaces 'Did you mean' suggestions across masters", async () => {
    const res = checkDuplicateName("Apex Logistics", [
      { id: supplierWithPanId, name: "Apex Logistics Pvt. Ltd." },
    ]);
    expect(res.exact?.id).toBe(supplierWithPanId);

    await expect(
      partyService.createParty(scope(), "creditor", {
        name: "apex logistics limited",
      }),
    ).rejects.toThrow(/already exists/i);

    await expect(
      stockMasters.createItem(scope(), { name: "  industrial   pump 5hp " }),
    ).rejects.toThrow(/already exists/i);

    await expect(
      createLedger(scope(), {
        name: "  freight - charges ",
        groupId: (
          await sql<{ id: string }>`
          SELECT id FROM account_group WHERE company_id = ${companyId}::uuid AND reserved_key = 'direct_expenses' LIMIT 1
        `
        )[0]!.id,
      }),
    ).rejects.toThrow(/already exists/i);

    const similar = await chargeService.checkDuplicates(scope(), {
      entity: "charge",
      name: "Freight Forwarding",
    });
    expect(similar.exact?.name).toBe("Freight & Forwarding");
  });

  it("computes composite supply GST, TDS/TCS with 20% missing-PAN override, Service/RCM GSTR-3B & balanced landed cost", async () => {
    // Verify pure statutory calculations
    const compGst = computeChargeGst(
      { amount: "1000.00", gstHandling: "follow_principal" },
      [{ taxableValue: "10000.00", gstRatePercent: "18.00" }],
      false,
    );
    expect(compGst.cgst).toBe("90.00");
    expect(compGst.sgst).toBe("90.00");

    const noPanTds = computeTdsOrTcs({
      kind: "tds",
      sectionCode: "194C_OTH",
      baseAmount: "50000.00",
      partyPan: null,
    });
    expect(noPanTds.panMissing).toBe(true);
    expect(noPanTds.ratePercent).toBe("20.00");
    expect(noPanTds.taxAmount).toBe("10000.00");

    const repealed = computeTdsOrTcs({
      kind: "tcs",
      sectionCode: "206C_1H",
      baseAmount: "100000.00",
    });
    expect(repealed.taxAmount).toBe("0.00");
    expect(repealed.warning).toMatch(/omitted|withdrawn/i);

    // 1. Purchase Bill with Landed-Cost Freight (value-allocated) across 2 items + Composite 18% GST
    const charges = await chargeService.listCharges(scope(), {
      direction: "purchase",
    });
    const freight = charges.find((c) => c.name === "Freight & Forwarding")!;
    expect(freight.affectsLandedCost).toBe(true);

    const purchaseFlow = ENTRY_FLOWS.find((f) => f.id === "purchase")!;
    const purPosted = await txService.postFlow(scope(), {
      flow: purchaseFlow,
      partyAccountId: supplierWithPanId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-11-17" as IsoDate,
      narration: "Pump & flange purchase with landed freight",
      reference: "BILL-LC-001",
      dueDate: "2026-12-17" as IsoDate,
      creditPeriodDays: 30,
      items: [
        {
          key: "p1",
          accountId: purchaseAccId,
          stockItemId: itemId,
          description: "Industrial Pump 5HP",
          quantity: "2",
          rate: "1000.00",
          discount: "0.00",
          taxRateId: rate18Id,
        },
        {
          key: "p2",
          accountId: purchaseAccId,
          stockItemId: secondItemId,
          description: "Cast Iron Flange 4in",
          quantity: "2",
          rate: "500.00",
          discount: "0.00",
          taxRateId: rate18Id,
        },
      ],
      charges: [
        {
          chargeMasterId: freight.id,
          label: freight.name,
          accountId: freight.accountId,
          amount: "300.00",
          gstHandling: "follow_principal",
          affectsLandedCost: true,
          landedCostBasis: "value",
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [
        {
          stockItemId: itemId,
          stockItemName: "Industrial Pump 5HP",
          godownId,
          godownName: "Main Location",
          quantity: "2",
          unitSymbol: "Nos",
          rate: "1000.00",
          amount: "2000.00",
          direction: "in",
        },
        {
          stockItemId: secondItemId,
          stockItemName: "Cast Iron Flange 4in",
          godownId,
          godownName: "Main Location",
          quantity: "2",
          unitSymbol: "Nos",
          rate: "500.00",
          amount: "1000.00",
          direction: "in",
        },
      ],
    });
    expect(purPosted.voucherId).toBeTruthy();

    // Base stock = 2000 + 1000 = 3000; Landed freight = 300 -> Total Stock Value MUST be 3300.00 & RECONCILED!
    const reconcile = await stockValuation.reconcile(scope(), {
      asOf: "2026-11-17" as IsoDate,
    });
    expect(reconcile.stockValue).toBe("3300.00");
    expect(reconcile.ledgerBalance).toBe("3300.00");
    expect(reconcile.isBalanced).toBe(true);

    // Check individual landed item valuations: 2000 + 200 = 2200 (1100/unit), 1000 + 100 = 1100 (550/unit)
    const levels = await stockValuation.getLevels(scope(), {
      asOf: "2026-11-17" as IsoDate,
    });
    const pumpLevel = levels.find((l) => l.stockItemId === itemId)!;
    const flangeLevel = levels.find((l) => l.stockItemId === secondItemId)!;
    expect(new Decimal(pumpLevel.value).toFixed(2)).toBe("2200.00");
    expect(new Decimal(flangeLevel.value).toFixed(2)).toBe("1100.00");

    // 2. Service Purchase Voucher (isServiceVoucher = true) with No-PAN 20% TDS Override & RCM
    const svcPosted = await txService.postFlow(scope(), {
      flow: purchaseFlow,
      partyAccountId: supplierNoPanId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-11-17" as IsoDate,
      narration: "GTA freight service under RCM without PAN",
      reference: "GTA-009",
      dueDate: "2026-11-30" as IsoDate,
      creditPeriodDays: 13,
      isServiceVoucher: true,
      isReverseCharge: true,
      serviceBillingMode: "milestone",
      serviceMilestoneLabel: "Phase 1 Haulage",
      items: [
        {
          key: "s1",
          accountId: purchaseAccId,
          stockItemId: null,
          sacCode: "996511",
          description: "GTA Freight Contract Service",
          quantity: "1",
          rate: "10000.00",
          discount: "0.00",
          taxRateId: rate18Id,
        },
      ],
      tds: { sectionCode: "194C_OTH", applyThreshold: false }, // Explicit manual deduction (PAN missing -> 20% = 2000.00!)
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });
    expect(svcPosted.voucherId).toBeTruthy();

    // Verify no stock_movement created for Service Voucher
    const svcMovements = await sql`
      SELECT id FROM stock_movement WHERE company_id = ${companyId}::uuid AND voucher_id = ${svcPosted.voucherId}::uuid
    `;
    expect(svcMovements.length).toBe(0);

    // 3. Sales Invoice with Customer-Deducted TDS Receivable (194C 2%) + TCS Payable (206C Scrap 1%)
    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    await txService.postFlow(scope(), {
      flow: saleFlow,
      partyAccountId: customerWithPanId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-11-17" as IsoDate,
      narration: "B2B contract supply with customer TDS & scrap TCS",
      reference: "",
      dueDate: "2026-12-17" as IsoDate,
      creditPeriodDays: 30,
      isServiceVoucher: true,
      items: [
        {
          key: "sale1",
          accountId: salesAccId,
          stockItemId: null,
          sacCode: "998719",
          description: "Annual Maintenance Service",
          quantity: "1",
          rate: "50000.00",
          discount: "0.00",
          taxRateId: rate18Id,
        },
      ],
      tds: { sectionCode: "194C_OTH" }, // 2% of 50000 = 1000.00 TDS Receivable
      tcs: { sectionCode: "206C_SCRAP" }, // 1% of 59000 = 590.00 TCS Payable
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    // Verify TDS/TCS Register & GSTR-3B RCM Table 3.1(d)
    const reg = await chargeService.listTdsTcsRegister(scope(), {
      from: "2026-04-01",
      to: "2027-03-31",
    });
    expect(reg.totals.tdsPayable).toBe("2000.00");
    expect(reg.totals.tdsReceivable).toBe("1000.00");
    expect(reg.totals.tcsPayable).toBe("590.00");
    expect(reg.totals.panMissingCount).toBe(1);

    const gstr3b = await gstService.exportGstr3bJson(
      scope(),
      "2026-11-01",
      "2026-11-30",
    );
    expect(gstr3b.sup_details.osup_rev.txval).toBe("10000.00");
    expect(gstr3b.sup_details.osup_rev.camt).toBe("900.00");
    expect(gstr3b.sup_details.osup_rev.samt).toBe("900.00");
  });
});
