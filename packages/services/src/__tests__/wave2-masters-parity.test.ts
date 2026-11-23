import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import {
  onboardCompanySchema,
  provisionOnboardedCompany,
} from "../accounts/onboarding";
import { createStockMasters } from "../stock/masters";
import { createStockValuation } from "../stock/valuation";
import { createGstService } from "../gst/index";
import { createBankService } from "../bank/index";
import { createPartyService } from "../parties/index";
import { ENTRY_FLOWS } from "../transactions/flows";
import { createTransactionService } from "../transactions/index";

const client = createSql();
const stockMasters = createStockMasters();
const stockValuation = createStockValuation();
const gstService = createGstService();
const bankService = createBankService();
const partyService = createPartyService();
const txService = createTransactionService();

const userId = "wave2_tester";
const stamp = Date.now();

let scope: ReportScope;
let companyId = "";
let onboardedCompanyId = "";
let ledgerIdByName: Record<string, string> = {};

describe("Wave 2: Masters Parity, Onboarding Flags, Stock Reports & Batch Posting", () => {
  beforeAll(async () => {
    const created = (await client`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, state_code, gstin, created_at, updated_at)
      VALUES (${`Wave 2 Parity Co ${stamp}`}, ${userId}, '2026-04-01', '29', '29AAACW1234F1Z5', NOW(), NOW())
      RETURNING id`) as { id: string }[];
    companyId = created[0]!.id;
    scope = {
      companyId,
      userId,
      period: { key: "custom", from: "2026-04-01", to: "2026-04-30" },
    };
    await withTenantTx(client, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
    });
    const accounts = await txService.listAccounts(scope);
    ledgerIdByName = Object.fromEntries(accounts.map((a) => [a.name, a.id]));
  }, 60_000);

  afterAll(async () => {
    if (onboardedCompanyId) {
      await client`DELETE FROM company WHERE id = ${onboardedCompanyId}::uuid`;
    }
    if (companyId) {
      await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await client.end({ timeout: 5 });
  });

  it("validates and provisions all 8 business constitutions + constitutionOther + multiGodownEnabled", async () => {
    for (const constitution of [
      "proprietorship",
      "partnership",
      "llp",
      "pvt_ltd",
      "public_ltd",
      "opc",
      "huf",
    ] as const) {
      const parsed = onboardCompanySchema.safeParse({
        legalName: `Test ${constitution}`,
        stateCode: "29",
        businessType: "trading",
        businessConstitution: constitution,
        enableGodowns: true,
      });
      expect(parsed.success).toBe(true);
    }

    const missingOther = onboardCompanySchema.safeParse({
      legalName: "Test Others Missing",
      stateCode: "29",
      businessType: "trading",
      businessConstitution: "others",
      constitutionOther: "   ",
      enableGodowns: false,
    });
    expect(missingOther.success).toBe(false);

    const parsedOther = onboardCompanySchema.parse({
      legalName: `Wave 2 Trust Co ${stamp}`,
      stateCode: "24",
      businessType: "services",
      businessConstitution: "others",
      constitutionOther: "Charitable Trust",
      gstRegistrationType: "composition",
      enableGodowns: true,
    });

    const onboarded = await provisionOnboardedCompany({
      userId: `${userId}_onboard_${stamp}`,
      input: parsedOther,
    });
    onboardedCompanyId = onboarded.companyId;

    const [row] = await withTenantTx(
      client,
      onboarded.companyId,
      `${userId}_onboard_${stamp}`,
      async (tx) => {
        const res = await tx.execute<{
          business_type: string;
          constitution_other: string | null;
          multi_godown_enabled: boolean;
          gst_registration_type: string;
        }>(sql`
          SELECT business_type, constitution_other, multi_godown_enabled, gst_registration_type
          FROM company
          WHERE id = ${onboarded.companyId}
        `);
        return [...res];
      },
    );
    expect(row?.business_type).toBe("others");
    expect(row?.constitution_other).toBe("Charitable Trust");
    expect(row?.multi_godown_enabled).toBe(true);
    expect(row?.gst_registration_type).toBe("composition");
  });

  it("supports Unit UQC CRUD, Godown code/address/stateCode update, StockGroup alias/parent update, and StockCategory CRUD", async () => {
    const unit = await stockMasters.createUnit(scope, {
      name: "Corrugated Box",
      symbol: "BOXW2",
      uqc: "BOX",
      decimalPlaces: 0,
    });
    expect(unit.uqc).toBe("BOX");

    await stockMasters.updateUnit(scope, unit.id, {
      name: "Heavy Box",
      symbol: "BOXW2",
      uqc: "CTN",
      decimalPlaces: 2,
    });
    const units = await stockMasters.listUnits(scope);
    const updatedUnit = units.find((u) => u.id === unit.id);
    expect(updatedUnit?.uqc).toBe("CTN");
    expect(updatedUnit?.name).toBe("Heavy Box");
    expect(updatedUnit?.decimalPlaces).toBe(2);

    const godown = await stockMasters.createGodown(scope, {
      name: "South Hub",
      code: "SH-01",
      address: "Electronic City, Bengaluru",
      stateCode: "29",
    });
    expect(godown.code).toBe("SH-01");
    expect(godown.stateCode).toBe("29");

    const updatedGodown = await stockMasters.updateGodown(scope, godown.id, {
      name: "South Hub Prime",
      code: "SH-02",
      address: "Whitefield, Bengaluru",
      stateCode: "29",
    });
    expect(updatedGodown.name).toBe("South Hub Prime");
    expect(updatedGodown.code).toBe("SH-02");
    expect(updatedGodown.address).toBe("Whitefield, Bengaluru");

    const parentGroup = await stockMasters.createStockGroup(scope, {
      name: "Pharma Raw",
      alias: "PR-01",
    });
    const childGroup = await stockMasters.createStockGroup(scope, {
      name: "Active Ingredients",
      parentId: parentGroup.id,
      alias: "AI-01",
    });
    expect(childGroup.parentId).toBe(parentGroup.id);

    const updatedGroup = await stockMasters.updateStockGroup(
      scope,
      childGroup.id,
      {
        name: "API Formulations",
        alias: "API-02",
        parentId: null,
      },
    );
    expect(updatedGroup.name).toBe("API Formulations");
    expect(updatedGroup.alias).toBe("API-02");
    expect(updatedGroup.parentId).toBeNull();

    const category = await stockMasters.createStockCategory(scope, {
      name: "Cold Chain",
      parentName: "Temperature Controlled",
      alias: "CC-01",
    });
    expect(category.name).toBe("Cold Chain");
    expect(category.parentName).toBe("Temperature Controlled");
    expect(category.alias).toBe("CC-01");

    const updatedCategory = await stockMasters.updateStockCategory(
      scope,
      category.id,
      {
        name: "Ultra Cold Chain",
        parentName: "Biologics",
        alias: "UCC-01",
      },
    );
    expect(updatedCategory.name).toBe("Ultra Cold Chain");
    expect(updatedCategory.parentName).toBe("Biologics");
    expect(updatedCategory.alias).toBe("UCC-01");

    const deletedCat = await stockMasters.deleteStockCategory(
      scope,
      updatedCategory.id,
    );
    expect(deletedCat.blocked).toBe(false);
    const categoriesAfterDelete = await stockMasters.listStockCategories(scope);
    expect(
      categoriesAfterDelete.some((c) => c.id === updatedCategory.id),
    ).toBe(false);
  });

  it("persists and validates GST tdsDeductorTan/tcsCollectorPan and supports updateRate/deleteRate with usage guard", async () => {
    await gstService.saveSettings(scope, {
      einvoiceApplicable: false,
      einvoiceThreshold: "50000000",
      ewayApplicable: true,
      ewayThreshold: "50000",
      thresholdSource: "cbic",
      tdsDeductorTan: "BLRA12345B",
      tcsCollectorPan: "AAACW1234F",
    });
    const saved = await gstService.getSettings(scope);
    expect(saved.tdsDeductorTan).toBe("BLRA12345B");
    expect(saved.tcsCollectorPan).toBe("AAACW1234F");

    await expect(
      gstService.saveSettings(scope, {
        einvoiceApplicable: false,
        einvoiceThreshold: "50000000",
        ewayApplicable: true,
        ewayThreshold: "50000",
        thresholdSource: "cbic",
        tdsDeductorTan: "INVALIDTAN",
      }),
    ).rejects.toThrow(/TAN/i);

    const createdRate = await gstService.addRate(scope, {
      label: "GST 12% Custom",
      rate: "12",
      cess: "0",
      hsnSac: "3004",
      sourceUrl: null,
      effectiveFrom: "2026-04-01",
    });

    await gstService.updateRate(scope, createdRate.id, {
      label: "GST 18% Custom",
      rate: "18",
      cess: "1",
      hsnSac: "300490",
      isReverseCharge: false,
      isActive: true,
    });
    const ratesAfterUpdate = await gstService.listRates(scope);
    const updatedRate = ratesAfterUpdate.find((r) => r.id === createdRate.id);
    expect(updatedRate?.label).toBe("GST 18% Custom");
    expect(updatedRate?.rate).toBe("18.00");
    expect(updatedRate?.cess).toBe("1.00");

    const delRes = await gstService.deleteRate(scope, createdRate.id);
    expect(delRes.blocked).toBe(false);
    const allRates = await gstService.listRates(scope);
    expect(allRates.some((r) => r.id === createdRate.id)).toBe(false);
  });

  it("supports Bank updateAccount & deleteAccount guard and Party billWiseEnabled persistence", async () => {
    const bankLedgerId =
      ledgerIdByName["HDFC Bank"] ??
      ledgerIdByName["Bank Account"] ??
      Object.values(ledgerIdByName)[0]!;

    const acc = await bankService.createAccount(scope, {
      name: "ICICI Operational",
      bankName: "ICICI Bank",
      accountLast4: "4321",
      ifsc: "ICIC0000001",
      ledgerAccountId: bankLedgerId,
      openingBalance: "15000.00",
      openingOn: "2026-04-01",
    });
    expect(acc.id).toBeTruthy();

    const updatedAcc = await bankService.updateAccount(scope, acc.id, {
      name: "ICICI Treasury",
      bankName: "ICICI Bank Ltd",
      accountLast4: "8765",
      ifsc: "ICIC0000002",
      ledgerAccountId: bankLedgerId,
      openingBalance: "25000.00",
      openingOn: "2026-04-02",
    });
    expect(updatedAcc.name).toBe("ICICI Treasury");
    expect(updatedAcc.accountLast4).toBe("8765");
    expect(updatedAcc.openingBalance).toBe("25000.00");
    expect(updatedAcc.openingOn).toBe("2026-04-02");

    const delAcc = await bankService.deleteAccount(scope, updatedAcc.id);
    expect(delAcc.blocked).toBe(false);

    const party = await partyService.createParty(scope, "creditor", {
      name: `Batch Pharma Supplier ${stamp}`,
      gstin: null,
      pan: null,
      stateCode: "29",
      gstRegistrationType: "unregistered",
      email: null,
      phone: null,
      address: null,
      pincode: null,
      creditLimit: "0",
      creditPeriodDays: 30,
      openingBalance: "0",
      openingBalanceType: "Cr",
      msmeType: null,
      udyamNumber: null,
      tdsApplicable: false,
      defaultTdsSection: null,
      billWiseEnabled: false,
    });
    expect(party.billWiseEnabled).toBe(false);

    const updatedParty = await partyService.updateParty(
      scope,
      party.accountId,
      {
        name: `Batch Pharma Supplier ${stamp}`,
        gstin: null,
        pan: null,
        stateCode: "29",
        gstRegistrationType: "unregistered",
        email: null,
        phone: null,
        address: null,
        pincode: null,
        creditLimit: "0",
        creditPeriodDays: 45,
        openingBalance: "0",
        openingBalanceType: "Cr",
        msmeType: null,
        udyamNumber: null,
        tdsApplicable: false,
        defaultTdsSection: null,
        billWiseEnabled: true,
      },
    );
    expect(updatedParty.billWiseEnabled).toBe(true);
  });

  it("posts batch/expiry stock movements via EntryFlow and populates listBatchExpirySummary, listStockMovements, and listStockAging", async () => {
    const godowns = await stockMasters.listGodowns(scope);
    const mainGodown = godowns[0]!;
    const units = await stockMasters.listUnits(scope);
    const defaultUnit = units[0]!;

    const batchItem = await stockMasters.createItem(scope, {
      name: `Amoxicillin 500mg Strip ${stamp}`,
      unitId: defaultUnit.id,
      baseUnit: defaultUnit.symbol,
      hsnSac: "30041000",
      gstRate: "0.00",
      sellingPrice: "120.00",
      buyingPrice: "80.00",
      isBatchWise: true,
      openingQty: "0",
      openingRate: "0",
    });

    const purchaseFlow = ENTRY_FLOWS.find((f) => f.id === "purchase")!;
    const supplierId =
      ledgerIdByName["Zenith Suppliers"] ??
      (
        await txService.createParty(scope, {
          name: `Pharma Vendor ${stamp}`,
          partyType: "creditor",
          stateCode: "29",
          billWiseEnabled: true,
        })
      ).id;
    const purchaseLedgerId =
      ledgerIdByName["Purchases"] ??
      ledgerIdByName["Purchase Account"] ??
      Object.values(ledgerIdByName)[0]!;

    await txService.postFlow(scope, {
      flow: purchaseFlow,
      partyAccountId: supplierId,
      cashAccountId: ledgerIdByName["Cash"] ?? supplierId,
      toAccountId: ledgerIdByName["Cash"] ?? supplierId,
      date: "2026-04-15",
      narration: "Batch purchase receipt",
      reference: `PUR-BATCH-${stamp}`,
      dueDate: null,
      creditPeriodDays: 30,
      items: [
        {
          key: "l1",
          description: batchItem.name,
          quantity: "50",
          rate: "80.00",
          accountId: purchaseLedgerId,
          stockItemId: batchItem.id,
          taxRateId: null,
          batchName: "BATCH-2026-A",
          expiryDate: "2026-05-01",
        },
      ],
      journal: [],
      amount: "4000.00",
      allocations: [],
      stock: [
        {
          stockItemId: batchItem.id,
          stockItemName: batchItem.name,
          godownId: mainGodown.id,
          godownName: mainGodown.name,
          quantity: "50.0000",
          unitSymbol: defaultUnit.symbol,
          rate: "80.00",
          amount: "4000.00",
          direction: "in",
          batchName: "BATCH-2026-A",
          expiryDate: "2026-05-01",
        },
      ],
    });

    const movements = await stockValuation.listStockMovements(scope, {
      stockItemId: batchItem.id,
    });
    expect(movements.length).toBeGreaterThanOrEqual(1);
    expect(movements[0]?.batchName).toBe("BATCH-2026-A");
    expect(movements[0]?.expiryDate).toBe("2026-05-01");

    const batches = await stockValuation.listBatchExpirySummary(scope, {
      asOf: "2026-04-20",
      expiringWithinDays: 30,
    });
    const matchedBatch = batches.find(
      (b) => b.stockItemId === batchItem.id && b.batchName === "BATCH-2026-A",
    );
    expect(matchedBatch).toBeDefined();
    expect(matchedBatch?.quantity).toBe("50.0000");
    expect(matchedBatch?.status).toBe("expiring_soon");
    expect(matchedBatch?.daysToExpiry).toBe(11);

    const aging = await stockValuation.listStockAging(scope, {
      asOf: "2026-04-20",
    });
    const matchedAging = aging.find((a) => a.stockItemId === batchItem.id);
    expect(matchedAging).toBeDefined();
    expect(matchedAging?.totalQuantity).toBe("50.0000");
    expect(matchedAging?.bucket0To30Qty).toBe("50.0000");
  });
});
