import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  recordAuditLogInTx,
  schema,
  withTenantTx,
  type createSql,
} from "../../../packages/db/src/index";
import {
  buildPartyGstin,
  DENSE_COMPANY_CATALOGS,
  INDIA_ROOFTOP_COORDS,
  type DenseCompanyCatalog,
} from "./dense-catalogs";
import { MoneyDecimal, type DemoCompanyDataset } from "./types";

type Sql = ReturnType<typeof createSql>;

export interface DenseLayerCounts {
  parties: number;
  stockGroups: number;
  stockCategories: number;
  stockItems: number;
  altUnitConversions: number;
  bomLines: number;
  batches: number;
  profitCentres: number;
  costCentres: number;
  budgets: number;
  salesQuotations: number;
  salesOrders: number;
  deliveryNotes: number;
  purchaseOrders: number;
  grns: number;
  threeWayMatches: number;
  bankAccounts: number;
  bankStatementRows: number;
  bankRules: number;
  eInvoices: number;
  eWayBills: number;
  gstr2bLines: number;
  workTasks: number;
  automations: number;
  captureDocs: number;
  customDocTypes: number;
  aiChats: number;
  aiNotes: number;
  aiStagedDrafts: number;
  notifications: number;
  auditLogs: number;
}

function addDaysIso(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function toPaiseInt(decimalStr: string): number {
  const paiseStr = new MoneyDecimal(decimalStr).times("100").toFixed(0);
  return Number.parseInt(paiseStr, 10);
}

function hashKey(input: string): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 32);
}

function makeIrn(seedStr: string): string {
  return createHash("sha256").update(`irn:${seedStr}`).digest("hex");
}

function currentFyLabel(asOfIso: string): string {
  const y = Number(asOfIso.slice(0, 4));
  const m = Number(asOfIso.slice(5, 7));
  const start = m >= 4 ? y : y - 1;
  return `FY ${start}-${String(start + 1).slice(2)}`;
}

function currentReturnPeriod(asOfIso: string): string {
  return `${asOfIso.slice(5, 7)}${asOfIso.slice(0, 4)}`;
}

export async function seedDenseFeatureLayers(params: {
  sqlClient: Sql;
  companyId: string;
  ownerUserId: string;
  dataset: DemoCompanyDataset;
  asOfIso: string;
  godownsByCode: Map<string, string>;
  accountsByKey: Map<string, string>;
  groupsByKey: Map<string, string>;
}): Promise<DenseLayerCounts> {
  const {
    sqlClient,
    companyId,
    ownerUserId,
    dataset,
    asOfIso,
    godownsByCode,
    accountsByKey,
    groupsByKey,
  } = params;

  const catalog: DenseCompanyCatalog = DENSE_COMPANY_CATALOGS[dataset.key];
  const nowDate = new Date(`${asOfIso}T10:00:00+05:30`);
  const fyLabel = currentFyLabel(asOfIso);
  const companyCoord = INDIA_ROOFTOP_COORDS[catalog.companyCoordKey]!;
  const primaryGodownId = Array.from(godownsByCode.values())[0] ?? null;
  const secondaryGodownId =
    Array.from(godownsByCode.values())[1] ?? primaryGodownId;
  const tertiaryGodownId =
    Array.from(godownsByCode.values())[2] ?? primaryGodownId;

  const counts: DenseLayerCounts = {
    parties: 0,
    stockGroups: 0,
    stockCategories: 0,
    stockItems: 0,
    altUnitConversions: 0,
    bomLines: 0,
    batches: 0,
    profitCentres: 0,
    costCentres: 0,
    budgets: 0,
    salesQuotations: 0,
    salesOrders: 0,
    deliveryNotes: 0,
    purchaseOrders: 0,
    grns: 0,
    threeWayMatches: 0,
    bankAccounts: 0,
    bankStatementRows: 0,
    bankRules: 0,
    eInvoices: 0,
    eWayBills: 0,
    gstr2bLines: 0,
    workTasks: 0,
    automations: 0,
    captureDocs: 0,
    customDocTypes: 0,
    aiChats: 0,
    aiNotes: 0,
    aiStagedDrafts: 0,
    notifications: 0,
    auditLogs: 0,
  };

  await withTenantTx(sqlClient, companyId, ownerUserId, async (tx) => {
    // 0. Enrich company rooftop coordinates + city/pincode for map layer
    await tx.execute(sql`
      UPDATE company
      SET
        address = ${companyCoord.city + " Headquarters"},
        city = ${companyCoord.city},
        pincode = ${companyCoord.pincode},
        cost_profit_centres_enabled = true,
        track_cost_centres = true,
        track_profit_centres = true,
        po_approval_enabled = true,
        grn_accrual_enabled = true,
        updated_at = NOW()
      WHERE id = ${companyId}::uuid
    `);

    const debtorsGroupId =
      groupsByKey.get("sundry_debtors") ?? Array.from(groupsByKey.values())[0]!;
    const creditorsGroupId =
      groupsByKey.get("sundry_creditors") ?? debtorsGroupId;
    const bankGroupId = groupsByKey.get("bank_accounts") ?? debtorsGroupId;
    const salesGroupId = groupsByKey.get("sales_accounts") ?? debtorsGroupId;
    const expenseGroupId =
      groupsByKey.get("indirect_expenses") ?? debtorsGroupId;

    // 1. Rich Parties with valid Mod-36 GSTINs, MSME Udyam, credit limits, remarks & ROOFTOP geocodes
    const partyAccountByKey = new Map<
      string,
      { id: string; name: string; gstin: string | null; stateCode: string }
    >();
    const customerIds: Array<{
      id: string;
      name: string;
      stateCode: string;
      gstin: string | null;
    }> = [];
    const supplierIds: Array<{
      id: string;
      name: string;
      stateCode: string;
      gstin: string | null;
    }> = [];

    for (const p of catalog.parties) {
      const coord = INDIA_ROOFTOP_COORDS[p.cityKey]!;
      const gstin = buildPartyGstin(p);
      const pan = gstin ? gstin.slice(2, 12) : null;
      const groupId = p.role === "supplier" ? creditorsGroupId : debtorsGroupId;
      const partyType = p.role === "supplier" ? "creditor" : "debtor";
      const ledgerKind = p.role === "supplier" ? "supplier" : "customer";

      const existing = await tx.execute<{ id: string }>(sql`
        SELECT id::text FROM account
        WHERE company_id = ${companyId}::uuid AND LOWER(name) = LOWER(${p.name})
        LIMIT 1
      `);
      let accId: string;
      if (existing[0]) {
        accId = existing[0].id;
      } else {
        const [ins] = await tx
          .insert(schema.account)
          .values({
            companyId,
            accountGroupId: groupId,
            name: p.name,
            ledgerKind,
            isParty: true,
            partyType,
            gstin,
            pan,
            gstinStatus: gstin ? "Active" : null,
            gstinVerifiedAt: gstin ? nowDate : null,
            gstRegistrationType: p.registrationType,
            stateCode: coord.stateCode,
            creditPeriodDays: p.creditPeriodDays,
            creditLimit: p.creditLimit,
            billWiseEnabled: true,
            msmeNumber: p.msmeNumber ?? null,
            msmeCategory: p.msmeCategory ?? null,
            hasWrittenMsmeAgreement: Boolean(p.msmeNumber),
            defaultTdsSection: p.tdsSection ?? null,
            address: `${p.addressLine}, ${coord.city} ${coord.pincode}`,
            addressLine1: p.addressLine,
            city: coord.city,
            pincode: coord.pincode,
            country: "India",
            latitude: coord.lat,
            longitude: coord.lng,
            geocodePrecision: "ROOFTOP",
            geoRefreshedAt: nowDate,
            phone: p.phone,
            email: p.email,
            description: p.remarks ?? null,
            createdAt: nowDate,
            updatedAt: nowDate,
          })
          .returning({ id: schema.account.id });
        accId = ins!.id;
      }
      partyAccountByKey.set(p.key, {
        id: accId,
        name: p.name,
        gstin,
        stateCode: coord.stateCode,
      });
      if (p.role === "customer" || p.role === "both") {
        customerIds.push({
          id: accId,
          name: p.name,
          stateCode: coord.stateCode,
          gstin,
        });
      }
      if (p.role === "supplier" || p.role === "both") {
        supplierIds.push({
          id: accId,
          name: p.name,
          stateCode: coord.stateCode,
          gstin,
        });
      }
      counts.parties += 1;
    }

    // 2. Units, Stock Groups, Categories, Stock Items, Alt Unit Conversions, BOMs & Batches
    const unitBySymbol = new Map<string, string>();
    const existingUnits = await tx.execute<{
      id: string;
      symbol: string | null;
      name: string;
    }>(sql`
      SELECT id::text, symbol, name FROM unit WHERE company_id = ${companyId}::uuid
    `);
    for (const u of existingUnits) {
      if (u.symbol) unitBySymbol.set(u.symbol.toUpperCase(), u.id);
      unitBySymbol.set(u.name.toUpperCase(), u.id);
    }

    const ensureUnit = async (
      symbol: string,
      name: string,
      uqc: string,
    ): Promise<string> => {
      const key = symbol.toUpperCase();
      const found = unitBySymbol.get(key);
      if (found) return found;
      const [ins] = await tx
        .insert(schema.unit)
        .values({
          companyId,
          name,
          symbol,
          uqc,
          isSimple: true,
          decimalPlaces: key === "KG" ? 2 : 0,
          isActive: true,
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .returning({ id: schema.unit.id });
      unitBySymbol.set(key, ins!.id);
      return ins!.id;
    };

    const groupIdsByName = new Map<string, string>();
    for (const g of catalog.stockGroups) {
      const [ins] = await tx
        .insert(schema.stockGroup)
        .values({
          companyId,
          name: g.name,
          hierarchyPath: g.name,
          depth: 1,
          isPrimary: true,
          defaultHsnSac: g.defaultHsn,
          defaultGstRate: g.defaultGst,
          defaultGodownId: primaryGodownId,
          isActive: true,
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .returning({ id: schema.stockGroup.id });
      groupIdsByName.set(g.name, ins!.id);
      counts.stockGroups += 1;
    }

    const catIdsByName = new Map<string, string>();
    for (const c of catalog.stockCategories) {
      const [ins] = await tx
        .insert(schema.stockCategory)
        .values({
          companyId,
          name: c.name,
          description: c.description,
          hierarchyPath: c.name,
          depth: 1,
          isActive: true,
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .returning({ id: schema.stockCategory.id });
      catIdsByName.set(c.name, ins!.id);
      counts.stockCategories += 1;
    }

    const itemBySku = new Map<
      string,
      {
        id: string;
        name: string;
        hsnSac: string;
        gstRate: string;
        unit: string;
        buyingPrice: string;
        sellingPrice: string;
      }
    >();
    const existingItemRows = await tx.execute<{
      id: string;
      sku: string | null;
    }>(sql`
      SELECT id::text, sku FROM stock_item WHERE company_id = ${companyId}::uuid AND sku IS NOT NULL
    `);
    const existingSkuMap = new Map<string, string>();
    for (const r of existingItemRows) {
      if (r.sku) existingSkuMap.set(r.sku, r.id);
    }

    for (const it of catalog.items) {
      const baseUnitId = await ensureUnit(
        it.baseUnit,
        it.baseUnit,
        it.baseUnit.slice(0, 3),
      );
      const altUnitId = it.altUnit
        ? await ensureUnit(it.altUnit.symbol, it.altUnit.name, it.altUnit.uqc)
        : null;
      const openQty = new MoneyDecimal(it.openingQty);
      const buyRate = new MoneyDecimal(it.buyingPrice);
      const openVal = openQty.times(buyRate).toFixed(2);

      let itemId = existingSkuMap.get(it.sku);
      if (!itemId) {
        const [ins] = await tx
          .insert(schema.stockItem)
          .values({
            companyId,
            name: it.name,
            sku: it.sku,
            description: `${it.brand ? `${it.brand} — ` : ""}${it.name}`,
            stockGroupId: groupIdsByName.get(it.groupName) ?? null,
            stockGroupName: it.groupName,
            stockCategoryId: catIdsByName.get(it.categoryName) ?? null,
            stockCategoryName: it.categoryName,
            defaultGodownId: primaryGodownId,
            unitId: baseUnitId,
            baseUnit: it.baseUnit,
            altUnit: it.altUnit?.symbol ?? null,
            alternateUnitId: altUnitId,
            altConversion: it.altUnit?.factor ?? null,
            hsnSac: it.hsnSac,
            gstRate: it.gstRate,
            cessRate: it.cessRate ?? "0.00",
            mrp: it.mrp ?? null,
            standardCost: it.buyingPrice,
            standardSellingPrice: it.sellingPrice,
            reorderLevel: it.reorderLevel,
            openingQuantity: it.openingQty,
            openingRate: it.buyingPrice,
            openingValue: openVal,
            openingDate: dataset.fromDate,
            isBatchWise: Boolean(it.isBatchWise),
            trackExpiry: Boolean(it.trackExpiry),
            shelfLifeDays: it.shelfLifeDays ?? null,
            expiryAlertDays: 30,
            barcode: it.barcode ?? null,
            eanUpc: it.barcode ?? null,
            brand: it.brand ?? null,
            itemType: it.itemType,
            status: "active",
            isActive: true,
            createdAt: nowDate,
            updatedAt: nowDate,
          })
          .returning({ id: schema.stockItem.id });
        itemId = ins!.id;
      }

      itemBySku.set(it.sku, {
        id: itemId,
        name: it.name,
        hsnSac: it.hsnSac,
        gstRate: it.gstRate,
        unit: it.baseUnit,
        buyingPrice: it.buyingPrice,
        sellingPrice: it.sellingPrice,
      });
      counts.stockItems += 1;

      if (altUnitId && it.altUnit) {
        await tx
          .insert(schema.itemUnitConversion)
          .values({
            companyId,
            itemId,
            altUnitId,
            baseUnitId,
            factor: it.altUnit.factor,
            role: "both",
            sortOrder: 0,
            createdAt: nowDate,
            updatedAt: nowDate,
          })
          .onConflictDoNothing();
        counts.altUnitConversions += 1;
      }

      // Seed physical stock_movement batch/expiry ledger for tracked items
      if (it.itemType === "stock" && openQty.gt(0)) {
        const movements: Array<{
          batchName: string;
          qty: string;
          godownId: string | null;
          mfg?: string;
          exp?: string;
          kind: "document" | "opening" | "transfer" | "count";
          note: string;
        }> = [];
        if (it.trackExpiry && dataset.key === "fmcg_distributor") {
          const isJuiceOrCoffee =
            it.sku === "FMCG-JUC-1L" || it.sku === "FMCG-COF-200";
          const halfQty = openQty.div("2").toFixed(0);
          const remQty = openQty.minus(halfQty).toFixed(0);
          if (isJuiceOrCoffee) {
            // Expired lot + expiring-soon (<30d) lot!
            movements.push({
              batchName: `${it.sku.slice(-3)}-EXP-01`,
              qty: "8",
              godownId: tertiaryGodownId,
              mfg: addDaysIso(asOfIso, -120),
              exp: addDaysIso(asOfIso, -14),
              kind: "opening",
              note: "Expired batch — quarantine in Nagpur Cold Storage",
            });
            movements.push({
              batchName: `${it.sku.slice(-3)}-SOON-02`,
              qty: halfQty,
              godownId: secondaryGodownId,
              mfg: addDaysIso(asOfIso, -70),
              exp: addDaysIso(asOfIso, 18),
              kind: "opening",
              note: "Expiring within 30 days — clearance alert",
            });
            movements.push({
              batchName: `${it.sku.slice(-3)}-OK-03`,
              qty: remQty,
              godownId: primaryGodownId,
              mfg: addDaysIso(asOfIso, -15),
              exp: addDaysIso(asOfIso, 160),
              kind: "opening",
              note: "Healthy stock lot",
            });
          } else {
            movements.push({
              batchName: `${it.sku.slice(-3)}-B26A`,
              qty: halfQty,
              godownId: primaryGodownId,
              mfg: addDaysIso(asOfIso, -40),
              exp: addDaysIso(asOfIso, 220),
              kind: "opening",
              note: "Primary hub healthy batch",
            });
            movements.push({
              batchName: `${it.sku.slice(-3)}-B26B`,
              qty: remQty,
              godownId: secondaryGodownId,
              mfg: addDaysIso(asOfIso, -20),
              exp: addDaysIso(asOfIso, 25),
              kind: "opening",
              note: "Expiring within 30 days",
            });
          }
        } else {
          movements.push({
            batchName: it.isBatchWise
              ? `${it.sku.slice(-3)}-LOT-01`
              : "PRIMARY",
            qty: it.openingQty,
            godownId: primaryGodownId,
            mfg: it.trackExpiry ? addDaysIso(asOfIso, -30) : undefined,
            exp: it.trackExpiry ? addDaysIso(asOfIso, 180) : undefined,
            kind: "opening",
            note: "Initial batch balance",
          });
        }

        for (let mIdx = 0; mIdx < movements.length; mIdx += 1) {
          const mv = movements[mIdx]!;
          const mvVal = new MoneyDecimal(mv.qty).times(buyRate).toFixed(2);
          await tx
            .insert(schema.stockMovement)
            .values({
              companyId,
              stockItemId: itemId,
              godownId: mv.godownId,
              direction: "in",
              kind: mv.kind,
              quantity: mv.qty,
              rate: it.buyingPrice,
              value: mvVal,
              occurredOn: addDaysIso(asOfIso, -20 + mIdx),
              batchName: mv.batchName,
              manufacturingDate: mv.mfg ?? null,
              expiryDate: mv.exp ?? null,
              referenceNote: mv.note,
              idempotencyKey: `demo-mv-${dataset.slug}-${it.sku}-${mIdx}`,
              createdAt: nowDate,
            })
            .onConflictDoNothing();
          counts.batches += 1;
        }
      }
    }

    // BOM Recipes (Kora Precision Manufacturing)
    for (const bom of catalog.bomLines ?? []) {
      const parent = itemBySku.get(bom.parentSku);
      const comp = itemBySku.get(bom.componentSku);
      if (!parent || !comp) continue;
      await tx.insert(schema.itemBomLine).values({
        companyId,
        parentItemId: parent.id,
        componentItemId: comp.id,
        quantity: bom.qty,
        scrapPercent: bom.scrapPct,
        unitName: bom.unit,
        notes: "Standard manufacturing BOM recipe",
        createdAt: nowDate,
      });
      await tx.execute(sql`
        UPDATE stock_item SET is_bom_active = true WHERE id = ${parent.id}::uuid
      `);
      counts.bomLines += 1;
    }

    // 3. Multi-Level Cost & Profit Centres + 12-Month Budgets
    const segByCode = new Map<string, string>();
    for (const s of catalog.segments) {
      const [ins] = await tx
        .insert(schema.reportingSegment)
        .values({
          companyId,
          code: s.code,
          name: s.name,
          description: s.description,
          active: true,
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .onConflictDoNothing()
        .returning({ id: schema.reportingSegment.id });
      if (ins) segByCode.set(s.code, ins.id);
    }

    const pcByCode = new Map<string, string>();
    for (const pc of catalog.profitCentres) {
      const [ins] = await tx
        .insert(schema.profitCentre)
        .values({
          companyId,
          code: pc.code,
          name: pc.name,
          segmentId: segByCode.get(pc.segmentCode) ?? null,
          status: "active",
          path: pc.code,
          depth: 1,
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .onConflictDoNothing()
        .returning({ id: schema.profitCentre.id });
      if (ins) {
        pcByCode.set(pc.code, ins.id);
        counts.profitCentres += 1;
      }
    }

    const [catIns] = await tx
      .insert(schema.costCategory)
      .values({
        companyId,
        code: "PRIMARY",
        name: "Primary Cost Centres",
        isPrimary: true,
        active: true,
        createdAt: nowDate,
        updatedAt: nowDate,
      })
      .onConflictDoNothing()
      .returning({ id: schema.costCategory.id });
    const costCategoryId = catIns?.id ?? null;

    const ccByCode = new Map<string, string>();
    for (const cc of catalog.costCentres) {
      const [ins] = await tx
        .insert(schema.costCentre)
        .values({
          companyId,
          categoryId: costCategoryId,
          code: cc.code,
          name: cc.name,
          type: cc.type,
          defaultProfitCentreId: pcByCode.get(cc.pcCode) ?? null,
          status: "active",
          path: cc.code,
          depth: 1,
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .returning({ id: schema.costCentre.id });
      ccByCode.set(cc.code, ins!.id);
      counts.costCentres += 1;
    }

    // Seed Profit Centre & Cost Centre budgets with 12 monthly targets in integer paise
    const [pcBudget] = await tx
      .insert(schema.budget)
      .values({
        companyId,
        fiscalYearName: fyLabel,
        name: `${fyLabel} Annual Operating Budget`,
        dimension: "profit_centre",
        version: 1,
        versionLabel: "Approved",
        status: "approved",
        approvedBy: ownerUserId,
        approvedAt: nowDate,
        createdBy: ownerUserId,
        createdAt: nowDate,
        updatedAt: nowDate,
      })
      .returning({ id: schema.budget.id });
    counts.budgets += 1;

    const pcList = Array.from(pcByCode.entries());
    for (let idx = 0; idx < pcList.length; idx += 1) {
      const [, pcId] = pcList[idx]!;
      const monthlyStr = new MoneyDecimal("250000")
        .plus(new MoneyDecimal(idx).times("75000"))
        .toFixed(2);
      const mPaise = toPaiseInt(monthlyStr);
      await tx.insert(schema.budgetLine).values({
        companyId,
        budgetId: pcBudget!.id,
        dimensionId: pcId,
        accountGroupId: salesGroupId,
        m01Paise: mPaise,
        m02Paise: mPaise,
        m03Paise: mPaise,
        m04Paise: mPaise,
        m05Paise: mPaise,
        m06Paise: mPaise,
        m07Paise: mPaise,
        m08Paise: mPaise,
        m09Paise: mPaise,
        m10Paise: mPaise,
        m11Paise: mPaise,
        m12Paise: mPaise,
        totalPaise: toPaiseInt(
          new MoneyDecimal(monthlyStr).times("12").toFixed(2),
        ),
        notes: "Annual revenue target across 12 Indian fiscal months",
        createdAt: nowDate,
        updatedAt: nowDate,
      });
    }

    // 4. O2C Workflow: Quotations -> Sales Orders -> Delivery Notes
    const stockItemList = Array.from(itemBySku.values());
    const firstItem = stockItemList[0];
    const secondItem = stockItemList[1] ?? firstItem;
    const firstCust = customerIds[0];
    const secondCust = customerIds[1] ?? firstCust;
    const firstSup = supplierIds[0];
    const secondSup = supplierIds[1] ?? firstSup;
    const defaultPcId = Array.from(pcByCode.values())[0] ?? null;
    const defaultCcId = Array.from(ccByCode.values())[0] ?? null;

    if (firstCust && firstItem) {
      const qStatuses = ["draft", "sent", "accepted", "converted"] as const;
      for (let i = 0; i < qStatuses.length; i += 1) {
        const cust = customerIds[i % customerIds.length] ?? firstCust;
        const item = stockItemList[i % stockItemList.length] ?? firstItem;
        const qty = new MoneyDecimal(String(10 + i * 5));
        const rate = new MoneyDecimal(item.sellingPrice);
        const gst = new MoneyDecimal(item.gstRate);
        const taxable = qty.times(rate);
        const total = taxable.plus(taxable.times(gst).div("100")).toFixed(2);
        const [q] = await tx
          .insert(schema.salesQuotation)
          .values({
            companyId,
            quotationNumber: `QT/${dataset.slug.slice(0, 3).toUpperCase()}/${101 + i}`,
            customerAccountId: cust.id,
            quoteDate: addDaysIso(asOfIso, -18 + i * 4),
            validUntil: addDaysIso(asOfIso, 12 + i * 5),
            status: qStatuses[i]!,
            placeOfSupply: cust.stateCode,
            deliveryGodownId: primaryGodownId,
            profitCentreId: defaultPcId,
            costCentreId: defaultCcId,
            totalAmount: total,
            notes: `Demo quotation (${qStatuses[i]})`,
            createdBy: ownerUserId,
            createdAt: nowDate,
            updatedAt: nowDate,
          })
          .returning({ id: schema.salesQuotation.id });
        await tx.insert(schema.salesQuotationLine).values({
          companyId,
          quotationId: q!.id,
          lineNo: 1,
          stockItemId: item.id,
          description: item.name,
          hsnCode: item.hsnSac,
          quantity: qty.toFixed(6),
          unitName: item.unit,
          rate: rate.toFixed(6),
          gstRate: item.gstRate,
          lineTotal: total,
          godownId: primaryGodownId,
          profitCentreId: defaultPcId,
          costCentreId: defaultCcId,
        });
        counts.salesQuotations += 1;
      }

      const soStatuses = [
        "confirmed",
        "partially_delivered",
        "fulfilled",
      ] as const;
      for (let i = 0; i < soStatuses.length; i += 1) {
        const cust = customerIds[i % customerIds.length] ?? secondCust!;
        const item = stockItemList[i % stockItemList.length] ?? secondItem!;
        const qty = new MoneyDecimal(String(12 + i * 4));
        const delivered =
          soStatuses[i] === "fulfilled"
            ? qty
            : soStatuses[i] === "partially_delivered"
              ? qty.div("2").floor()
              : new MoneyDecimal("0");
        const rate = new MoneyDecimal(item.sellingPrice);
        const total = qty
          .times(rate)
          .times(
            new MoneyDecimal("1").plus(
              new MoneyDecimal(item.gstRate).div("100"),
            ),
          )
          .toFixed(2);
        const [so] = await tx
          .insert(schema.salesOrder)
          .values({
            companyId,
            orderNumber: `SO/${dataset.slug.slice(0, 3).toUpperCase()}/${201 + i}`,
            customerAccountId: cust.id,
            orderDate: addDaysIso(asOfIso, -14 + i * 3),
            expectedDeliveryDate: addDaysIso(asOfIso, 5 + i * 2),
            status: soStatuses[i]!,
            placeOfSupply: cust.stateCode,
            deliveryGodownId: primaryGodownId,
            profitCentreId: defaultPcId,
            costCentreId: defaultCcId,
            totalAmount: total,
            notes: `Sales order lifecycle sample (${soStatuses[i]})`,
            createdBy: ownerUserId,
            createdAt: nowDate,
            updatedAt: nowDate,
          })
          .returning({ id: schema.salesOrder.id });
        const [soLine] = await tx
          .insert(schema.salesOrderLine)
          .values({
            companyId,
            orderId: so!.id,
            lineNo: 1,
            stockItemId: item.id,
            description: item.name,
            hsnCode: item.hsnSac,
            orderedQty: qty.toFixed(6),
            deliveredQty: delivered.toFixed(6),
            invoicedQty:
              soStatuses[i] === "fulfilled" ? qty.toFixed(6) : "0.000000",
            unitName: item.unit,
            rate: rate.toFixed(6),
            gstRate: item.gstRate,
            lineTotal: total,
            godownId: primaryGodownId,
            profitCentreId: defaultPcId,
            costCentreId: defaultCcId,
          })
          .returning({ id: schema.salesOrderLine.id });
        counts.salesOrders += 1;

        if (delivered.gt(0)) {
          const [dn] = await tx
            .insert(schema.deliveryNote)
            .values({
              companyId,
              deliveryNumber: `DC/${dataset.slug.slice(0, 3).toUpperCase()}/${301 + i}`,
              customerAccountId: cust.id,
              deliveryDate: addDaysIso(asOfIso, -5 + i),
              godownId: primaryGodownId,
              transporterName: "SafeExpress Cold Cargo",
              vehicleNo: "MH-12-TR-4409",
              status: "posted",
              notes: "Dispatched against confirmed sales order",
              createdBy: ownerUserId,
              createdAt: nowDate,
            })
            .returning({ id: schema.deliveryNote.id });
          await tx.insert(schema.deliveryNoteLine).values({
            companyId,
            deliveryNoteId: dn!.id,
            salesOrderId: so!.id,
            salesOrderLineId: soLine!.id,
            stockItemId: item.id,
            godownId: primaryGodownId,
            quantity: delivered.toFixed(6),
            invoicedQty:
              soStatuses[i] === "fulfilled" ? delivered.toFixed(6) : "0.000000",
            rate: rate.toFixed(6),
          });
          await tx.insert(schema.documentLinks).values({
            companyId,
            sourceType: "sales_order",
            sourceId: so!.id,
            sourceLineId: soLine!.id,
            targetType: "delivery_note",
            targetId: dn!.id,
            quantity: delivered.toFixed(4),
          });
          counts.deliveryNotes += 1;
        }
      }
    }

    // 5. P2P 3-Way Match: POs across all 6 lifecycle states + GRNs + bill match records
    if (firstSup && firstItem) {
      const poStates = [
        "draft",
        "pending_approval",
        "approved",
        "partially_received",
        "fully_received",
        "cancelled",
      ] as const;
      for (let i = 0; i < poStates.length; i += 1) {
        const sup = supplierIds[i % supplierIds.length] ?? secondSup!;
        const item = stockItemList[i % stockItemList.length] ?? firstItem;
        const qty = new MoneyDecimal(String(20 + i * 5));
        const rate = new MoneyDecimal(item.buyingPrice || "100.00");
        const subtotal = qty.times(rate);
        const tax = subtotal.times(new MoneyDecimal(item.gstRate)).div("100");
        const total = subtotal.plus(tax);
        const recvQty =
          poStates[i] === "fully_received"
            ? qty
            : poStates[i] === "partially_received"
              ? qty.div("2").floor()
              : new MoneyDecimal("0");

        const [po] = await tx
          .insert(schema.purchaseOrder)
          .values({
            companyId,
            poNumber: `PO/${dataset.slug.slice(0, 3).toUpperCase()}/${501 + i}`,
            poDate: addDaysIso(asOfIso, -22 + i * 3),
            expectedDeliveryDate: addDaysIso(asOfIso, 4 + i),
            supplierAccountId: sup.id,
            supplierName: sup.name,
            supplierGstin: sup.gstin,
            placeOfSupply: sup.stateCode,
            deliveryGodownId: primaryGodownId,
            status: poStates[i]!,
            approvalRequired: poStates[i] === "pending_approval",
            approvedBy: [
              "approved",
              "partially_received",
              "fully_received",
            ].includes(poStates[i]!)
              ? ownerUserId
              : null,
            approvedAt: [
              "approved",
              "partially_received",
              "fully_received",
            ].includes(poStates[i]!)
              ? nowDate
              : null,
            cancelReason:
              poStates[i] === "cancelled" ? "Vendor lead time exceeded" : null,
            subtotal: subtotal.toFixed(2),
            taxTotal: tax.toFixed(2),
            totalAmount: total.toFixed(2),
            creditDays: 30,
            costCentreId: defaultCcId,
            profitCentreId: defaultPcId,
            createdBy: ownerUserId,
            createdAt: nowDate,
            updatedAt: nowDate,
          })
          .returning({ id: schema.purchaseOrder.id });
        const [poLine] = await tx
          .insert(schema.purchaseOrderLine)
          .values({
            companyId,
            purchaseOrderId: po!.id,
            lineNo: 1,
            stockItemId: item.id,
            itemName: item.name,
            hsnSac: item.hsnSac,
            unitSymbol: item.unit,
            orderedQty: qty.toFixed(6),
            receivedQty: recvQty.toFixed(6),
            billedQty:
              poStates[i] === "fully_received"
                ? recvQty.toFixed(6)
                : "0.000000",
            rate: rate.toFixed(6),
            gstRate: item.gstRate,
            taxAmount: tax.toFixed(2),
            lineTotal: total.toFixed(2),
            godownId: primaryGodownId,
          })
          .returning({ id: schema.purchaseOrderLine.id });
        counts.purchaseOrders += 1;

        if (recvQty.gt(0)) {
          const [grn] = await tx
            .insert(schema.goodsReceiptNote)
            .values({
              companyId,
              grnNumber: `GRN/${dataset.slug.slice(0, 3).toUpperCase()}/${601 + i}`,
              grnDate: addDaysIso(asOfIso, -6 + i),
              purchaseOrderId: po!.id,
              supplierAccountId: sup.id,
              supplierName: sup.name,
              godownId: primaryGodownId,
              supplierChallanNo: `CHL-${880 + i}`,
              status: "posted",
              subtotal: recvQty.times(rate).toFixed(2),
              createdBy: ownerUserId,
              idempotencyKey: `demo-grn-${dataset.slug}-${i}`,
              createdAt: nowDate,
              updatedAt: nowDate,
            })
            .returning({ id: schema.goodsReceiptNote.id });
          await tx.insert(schema.grnLine).values({
            companyId,
            grnId: grn!.id,
            purchaseOrderId: po!.id,
            purchaseOrderLineId: poLine!.id,
            lineNo: 1,
            stockItemId: item.id,
            itemName: item.name,
            unitSymbol: item.unit,
            godownId: primaryGodownId,
            receivedQty: recvQty.toFixed(6),
            acceptedQty:
              poStates[i] === "partially_received"
                ? recvQty.minus("1").toFixed(6)
                : recvQty.toFixed(6),
            rejectedQty:
              poStates[i] === "partially_received" ? "1.000000" : "0.000000",
            rejectionReason:
              poStates[i] === "partially_received"
                ? "Transit packaging damage"
                : null,
            rate: rate.toFixed(6),
          });
          counts.grns += 1;
        }
      }
    }

    // 6. Bank Accounts, Statement Rows (Matched + Unmatched) & Bank Rules
    const bankAccIds: string[] = [];
    for (const b of catalog.banks) {
      const [ledger] = await tx
        .insert(schema.account)
        .values({
          companyId,
          accountGroupId: bankGroupId,
          name: b.name,
          bankName: b.bankName,
          bankIfsc: b.ifsc,
          openingBalance: b.openingBalance,
          openingBalanceType: "Dr",
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .returning({ id: schema.account.id });

      const [bank] = await tx
        .insert(schema.bankAccount)
        .values({
          companyId,
          name: b.name,
          bankName: b.bankName,
          accountLast4: b.last4,
          ifsc: b.ifsc,
          ledgerAccountId: ledger!.id,
          openingBalance: b.openingBalance,
          openingOn: dataset.fromDate,
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .onConflictDoNothing()
        .returning({ id: schema.bankAccount.id });

      if (bank) {
        bankAccIds.push(bank.id);
        counts.bankAccounts += 1;

        let running = new MoneyDecimal(b.openingBalance);
        const stmtSamples = [
          {
            desc: `NEFT CR ${customerIds[0]?.name ?? "CUSTOMER"} INV-COLLECTION`,
            ref: `NEFT${b.last4}01`,
            dr: "0.00",
            cr: "125000.00",
            status: "matched",
            days: -18,
          },
          {
            desc: `RTGS DR ${supplierIds[0]?.name ?? "SUPPLIER"} BILL-PMT`,
            ref: `RTGS${b.last4}02`,
            dr: "84000.00",
            cr: "0.00",
            status: "matched",
            days: -14,
          },
          {
            desc: `UPI CR RETAIL COUNTER BATCH`,
            ref: `UPI${b.last4}03`,
            dr: "0.00",
            cr: "32450.00",
            status: "unmatched",
            days: -9,
          },
          {
            desc: `NEFT CR ${customerIds[1]?.name ?? "DEALER"} PART-SETTLE`,
            ref: `NEFT${b.last4}04`,
            dr: "0.00",
            cr: "68500.00",
            status: "unmatched",
            days: -6,
          },
          {
            desc: `IMPS DR FREIGHT & LOGISTICS CHARGES`,
            ref: `IMPS${b.last4}05`,
            dr: "14800.00",
            cr: "0.00",
            status: "unmatched",
            days: -4,
          },
          {
            desc: `ACH DR OFFICE LEASE / UTILITY`,
            ref: `ACH${b.last4}06`,
            dr: "42000.00",
            cr: "0.00",
            status: "unmatched",
            days: -2,
          },
        ];
        for (const row of stmtSamples) {
          running = running.plus(row.cr).minus(row.dr);
          await tx
            .insert(schema.bankStatementRow)
            .values({
              companyId,
              bankAccountId: bank.id,
              txnDate: addDaysIso(asOfIso, row.days),
              description: row.desc,
              reference: row.ref,
              debit: row.dr,
              credit: row.cr,
              balance: running.toFixed(2),
              rowHash: hashKey(`${dataset.slug}:${b.last4}:${row.ref}`),
              status: row.status,
              importedAt: nowDate,
            })
            .onConflictDoNothing();
          counts.bankStatementRows += 1;
        }
      }
    }

    for (const rule of catalog.bankRules) {
      const targetId =
        accountsByKey.get(rule.targetAccountHint.toLowerCase()) ??
        Array.from(accountsByKey.values())[0];
      if (!targetId) continue;
      await tx.insert(schema.bankRule).values({
        companyId,
        pattern: rule.pattern,
        accountId: targetId,
        createdBy: ownerUserId,
        hitCount: 4,
        createdAt: nowDate,
      });
      counts.bankRules += 1;
    }

    // 7. Tax & GST: e-Invoice IRN, e-Way Bills & GSTR-2B Reconciliation Runs/Lines
    const postedSales = await tx.execute<{
      id: string;
      voucher_number: string;
      date: string;
      total_amount: string;
    }>(sql`
      SELECT id::text, voucher_number, date::text, total_amount::text
      FROM voucher
      WHERE company_id = ${companyId}::uuid AND voucher_type = 'sales' AND status = 'posted'
      ORDER BY date DESC
      LIMIT 8
    `);
    for (let i = 0; i < postedSales.length; i += 1) {
      const v = postedSales[i]!;
      await tx
        .insert(schema.eInvoice)
        .values({
          companyId,
          voucherId: v.id,
          status: "generated",
          provider: "mock",
          irn: makeIrn(`${dataset.slug}-${v.voucher_number}`),
          ackNo: `1126${String(1000450 + i)}`,
          ackDate: v.date,
          qrPayload: `CORIDAWN-DEMO-IRN:${v.voucher_number}:INR:${v.total_amount}`,
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .onConflictDoNothing();
      counts.eInvoices += 1;

      if (i < 4) {
        await tx
          .insert(schema.eWayBill)
          .values({
            companyId,
            voucherId: v.id,
            status: "generated",
            provider: "mock",
            ewbNo: `24126${String(890120 + i)}`,
            validUntil: addDaysIso(v.date, 3),
            transporterName: "SafeExpress Logistics",
            vehicleNumber:
              dataset.stateCode === "24"
                ? "GJ-03-BT-7120"
                : dataset.stateCode === "07"
                  ? "DL-01-GC-4490"
                  : "MH-04-JK-8821",
            createdAt: nowDate,
            updatedAt: nowDate,
          })
          .onConflictDoNothing();
        counts.eWayBills += 1;
      }
    }

    const [gstrRun] = await tx
      .insert(schema.gstr2bReconciliationRun)
      .values({
        companyId,
        returnPeriod: currentReturnPeriod(asOfIso),
        gstin: dataset.gstin,
        fileName: `GSTR2B_${currentReturnPeriod(asOfIso)}_${dataset.slug}.json`,
        totalRecords: 8,
        matchedCount: 3,
        mismatchCount: 2,
        missingInBooksCount: 2,
        missingIn2bCount: 1,
        eligibleItc: "84620.00",
        atRiskItc: "31240.00",
        createdBy: ownerUserId,
        createdAt: nowDate,
      })
      .returning({ id: schema.gstr2bReconciliationRun.id });

    const gstrLines = [
      {
        inv: "SUP-26-101",
        status: "matched",
        taxable: "120000.00",
        igst: "0.00",
        cgst: "10800.00",
        sgst: "10800.00",
        booksTax: "21600.00",
        diff: "0.00",
      },
      {
        inv: "SUP-26-102",
        status: "matched",
        taxable: "185000.00",
        igst: "33300.00",
        cgst: "0.00",
        sgst: "0.00",
        booksTax: "33300.00",
        diff: "0.00",
      },
      {
        inv: "SUP-26-103",
        status: "matched",
        taxable: "165000.00",
        igst: "29700.00",
        cgst: "0.00",
        sgst: "0.00",
        booksTax: "29700.00",
        diff: "0.00",
      },
      {
        inv: "MIS-2B-201",
        status: "value_mismatch",
        taxable: "74000.00",
        igst: "0.00",
        cgst: "6660.00",
        sgst: "6660.00",
        booksTax: "16200.00",
        diff: "2880.00",
      },
      {
        inv: "MIS-2B-202",
        status: "value_mismatch",
        taxable: "48000.00",
        igst: "8640.00",
        cgst: "0.00",
        sgst: "0.00",
        booksTax: "5760.00",
        diff: "2880.00",
      },
      {
        inv: "NBK-2B-301",
        status: "missing_in_books",
        taxable: "52000.00",
        igst: "9360.00",
        cgst: "0.00",
        sgst: "0.00",
        booksTax: null,
        diff: "9360.00",
      },
      {
        inv: "NBK-2B-302",
        status: "missing_in_books",
        taxable: "31000.00",
        igst: "0.00",
        cgst: "2790.00",
        sgst: "2790.00",
        booksTax: null,
        diff: "5580.00",
      },
      {
        inv: "N2B-BK-401",
        status: "missing_in_2b",
        taxable: "58500.00",
        igst: "0.00",
        cgst: "5265.00",
        sgst: "5265.00",
        booksTax: "10530.00",
        diff: "10530.00",
      },
    ];
    for (let i = 0; i < gstrLines.length; i += 1) {
      const l = gstrLines[i]!;
      const sup = supplierIds[i % supplierIds.length];
      await tx.insert(schema.gstr2bReconciliationLine).values({
        companyId,
        runId: gstrRun!.id,
        supplierGstin: sup?.gstin ?? dataset.gstin,
        supplierName: sup?.name ?? "Verified Supplier",
        invoiceNo: l.inv,
        invoiceDate: addDaysIso(asOfIso, -12 + i),
        taxableValue: l.taxable,
        igst: l.igst,
        cgst: l.cgst,
        sgst: l.sgst,
        booksTaxableValue: l.booksTax ? l.taxable : null,
        booksTaxTotal: l.booksTax,
        differenceAmount: l.diff,
        matchStatus: l.status,
        docType: "B2B",
        createdAt: nowDate,
      });
      counts.gstr2bLines += 1;
    }

    // 8. Work Hub Tasks, Comments, Business Score Snapshot & Notifications
    for (let i = 0; i < catalog.workTasks.length; i += 1) {
      const t = catalog.workTasks[i]!;
      const [task] = await tx
        .insert(schema.workTask)
        .values({
          companyId,
          title: t.title,
          description: t.description,
          status: t.status,
          priority: t.priority,
          assigneeId: ownerUserId,
          assigneeRole: "owner",
          dueDate: addDaysIso(asOfIso, t.daysFromToday),
          labels: t.labels,
          source: "manual",
          position: `${(i + 1) * 1000}.000000`,
          createdBy: ownerUserId,
          completedAt: t.status === "done" ? nowDate : null,
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .returning({ id: schema.workTask.id });
      if (t.comment) {
        await tx.insert(schema.workTaskComment).values({
          companyId,
          taskId: task!.id,
          authorId: ownerUserId,
          body: t.comment,
          createdAt: nowDate,
          updatedAt: nowDate,
        });
      }
      counts.workTasks += 1;

      if (t.priority === "urgent" || t.priority === "high") {
        await tx
          .insert(schema.notification)
          .values({
            companyId,
            recipientUserId: ownerUserId,
            kind: "action_required",
            category: "compliance",
            severity: t.priority === "urgent" ? "warning" : "info",
            title: t.title,
            body: t.description,
            link: "/work",
            dedupeKey: `demo-notif-${dataset.slug}-${i}`,
            createdAt: nowDate,
          })
          .onConflictDoNothing();
        counts.notifications += 1;
      }
    }

    await tx.insert(schema.workHealthSnapshot).values({
      companyId,
      formulaVersion: "v1",
      score: catalog.score.overall,
      band: catalog.score.band,
      isBuildingHistory: false,
      isGstRegistered: true,
      pillars: catalog.score.pillars,
      opportunities: catalog.score.opportunities,
      computedAt: nowDate,
    });

    // 9. Automations & Job Run History + Reminder Rule
    for (let i = 0; i < catalog.automations.length; i += 1) {
      const a = catalog.automations[i]!;
      const [job] = await tx
        .insert(schema.scheduledJob)
        .values({
          companyId,
          name: a.name,
          kind: a.kind,
          schedule: { frequency: "recurring", label: a.cronDesc },
          template: { summary: a.name, mode: a.mode },
          mode: a.mode,
          status: a.status,
          nextRunAt: new Date(`${addDaysIso(asOfIso, i + 1)}T09:00:00+05:30`),
          lastRunAt: new Date(`${addDaysIso(asOfIso, -1)}T09:00:00+05:30`),
          createdBy: ownerUserId,
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .onConflictDoNothing()
        .returning({ id: schema.scheduledJob.id });
      if (job) {
        await tx
          .insert(schema.jobRun)
          .values({
            companyId,
            jobId: job.id,
            dueOn: addDaysIso(asOfIso, -1),
            attempt: 1,
            status: "success",
            dedupeKey: `demo-run-${dataset.slug}-${i}`,
            detail: { message: `Completed dry-run preview for ${a.name}` },
            createdAt: nowDate,
            finishedAt: nowDate,
          })
          .onConflictDoNothing();
        counts.automations += 1;
      }
      if (a.kind === "reminder_sweep" && a.daysAfterDue) {
        await tx.insert(schema.reminderRule).values({
          companyId,
          name: a.name,
          daysAfterDue: a.daysAfterDue,
          channel: "email",
          subject: `Payment follow-up — ${dataset.tradeName}`,
          body: `Gentle reminder regarding your pending invoice with ${dataset.tradeName}.`,
          isActive: a.status === "active",
          createdBy: ownerUserId,
          createdAt: nowDate,
          updatedAt: nowDate,
        });
      }
    }

    // 10. Capture Inbox OCR Documents
    for (let i = 0; i < catalog.captureDocs.length; i += 1) {
      const doc = catalog.captureDocs[i]!;
      await tx.insert(schema.captureDocuments).values({
        companyId,
        sourceChannel: i % 2 === 0 ? "upload" : "share_target",
        sourceRef: doc.invoiceNo,
        sourceConfidence: doc.confidence,
        status: doc.status,
        documentKind: doc.kind,
        fileName: doc.fileName,
        mime: doc.fileName.endsWith(".pdf") ? "application/pdf" : "image/jpeg",
        extractedJson: {
          vendorName: doc.vendorName,
          vendorGstin: doc.vendorGstin,
          invoiceNumber: doc.invoiceNo,
          invoiceDate: addDaysIso(asOfIso, -5 + i),
          taxableAmount: doc.taxable,
          gstAmount: doc.gst,
          totalAmount: doc.total,
        },
        draftJson: {
          partyName: doc.vendorName,
          referenceNo: doc.invoiceNo,
          totalAmount: doc.total,
        },
        itcRiskFlagsJson: doc.riskFlag ? [{ label: doc.riskFlag }] : [],
        createdBy: ownerUserId,
        createdAt: nowDate,
        updatedAt: nowDate,
      });
      counts.captureDocs += 1;
    }

    // 11. Custom Document Types (Document Studio flagship)
    for (const dt of catalog.customDocTypes) {
      await tx
        .insert(schema.customDocumentType)
        .values({
          companyId,
          code: dt.code,
          name: dt.name,
          description: dt.description,
          category: dt.category,
          baseVoucherType: dt.baseVoucherType,
          prefix: dt.prefix,
          numberingFormat: `${dt.prefix}-{FY}-{SEQ:4}`,
          iconName: "file-text",
          layoutJson: { columns: 12, fields: dt.fields },
          postingRulesJson: {
            mode: "double_entry",
            defaultDebitAccountId:
              Array.from(accountsByKey.values())[0] ?? null,
            defaultCreditAccountId: expenseGroupId
              ? (Array.from(accountsByKey.values())[1] ?? null)
              : null,
            allowAccountOverride: true,
            amountFieldKey: "amount",
          },
          isSystem: false,
          aiGenerated: true,
          status: "active",
          createdBy: ownerUserId,
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .onConflictDoNothing();
      counts.customDocTypes += 1;
    }

    // 12. Scout AI Showcase: Multi-Turn Chats, Tool Calls, Business Notes & Staged Drafts
    for (const note of catalog.aiNotes) {
      await tx.insert(schema.companyAiNotes).values({
        companyId,
        text: note.text,
        sourceMessage: note.source,
        confirmedBy: ownerUserId,
        createdAt: nowDate,
        updatedAt: nowDate,
      });
      counts.aiNotes += 1;
    }

    let firstChatId: string | null = null;
    for (const chat of catalog.aiChats) {
      const [cRow] = await tx
        .insert(schema.aiChat)
        .values({
          companyId,
          userId: ownerUserId,
          scope: "company",
          title: chat.title,
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .returning({ id: schema.aiChat.id });
      if (!firstChatId) firstChatId = cRow!.id;

      await tx.insert(schema.aiMessage).values({
        companyId,
        userId: ownerUserId,
        chatId: cRow!.id,
        role: "user",
        content: chat.userPrompt,
        mode: "hosted",
        outcome: "exact",
        parts: [{ type: "text", text: chat.userPrompt }],
        createdAt: nowDate,
      });

      const assistantParts: unknown[] = [
        { type: "text", text: chat.assistantReply },
      ];
      if (chat.todoItems?.length) {
        assistantParts.push({
          type: "data-scout-todo",
          data: {
            kind: "todo_plan",
            title: "Action Plan",
            items: chat.todoItems.map((ti, idx) => ({
              id: `step-${idx + 1}`,
              label: ti.label,
              status: ti.status,
            })),
          },
        });
      }

      const [aMsg] = await tx
        .insert(schema.aiMessage)
        .values({
          companyId,
          userId: ownerUserId,
          chatId: cRow!.id,
          role: "assistant",
          content: chat.assistantReply,
          mode: "hosted",
          outcome: "exact",
          modelId: "gemini-3.8-flash",
          parts: assistantParts,
          ttftMs: 420,
          totalMs: 1180,
          createdAt: nowDate,
        })
        .returning({ id: schema.aiMessage.id });

      await tx.insert(schema.aiToolCall).values({
        companyId,
        userId: ownerUserId,
        messageId: aMsg!.id,
        tool: chat.toolName,
        input: { period: "this_month" },
        status: "ok",
        output: { summary: "Verified live books data" },
        createdAt: nowDate,
      });
      counts.aiChats += 1;
    }

    for (let i = 0; i < catalog.stagedDrafts.length; i += 1) {
      const sd = catalog.stagedDrafts[i]!;
      await tx
        .insert(schema.aiStagedChanges)
        .values({
          companyId,
          userId: ownerUserId,
          chatId: firstChatId,
          idempotencyKey: `demo-staged-${dataset.slug}-${i}`,
          entityType: sd.entityType,
          status: "pending_review",
          label: sd.label,
          summary: sd.summary,
          routeHint: sd.routeHint,
          stagedPayload: sd.payload,
          validationWarnings: [],
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .onConflictDoNothing();
      counts.aiStagedDrafts += 1;
    }

    // 13. Human-readable MCA Audit Trail (zero raw UUID leaks)
    const auditEvents = [
      {
        action: "create",
        entityType: "sales_invoice",
        note: `Generated B2B e-Invoice IRN batch for ${dataset.tradeName}`,
      },
      {
        action: "reconcile",
        entityType: "gstr2b_run",
        note: `Imported GSTR-2B return ${currentReturnPeriod(asOfIso)} and flagged ITC mismatches`,
      },
      {
        action: "import",
        entityType: "bank_statement",
        note: `Imported bank statement feed with matched & pending reconciliation lines`,
      },
      {
        action: "stage",
        entityType: "ai_draft",
        note: `Scout prepared ${catalog.stagedDrafts.length} draft entries awaiting human review`,
      },
    ];
    for (const ev of auditEvents) {
      await recordAuditLogInTx(tx, {
        companyId,
        userId: ownerUserId,
        action: ev.action,
        entityType: ev.entityType,
        entityId: dataset.slug,
        changes: { summary: ev.note },
      });
      counts.auditLogs += 1;
    }
  });

  return counts;
}
