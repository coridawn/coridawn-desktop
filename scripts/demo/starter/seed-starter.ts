import { randomBytes, scryptSync } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type {
  IsoDate,
  ReportScope,
} from "../../../packages/contracts/src/index";
import {
  createDb,
  ensureCompanyMasters,
  recordAuditLogInTx,
  schema,
  seedHsnSacMaster,
  withTenantTx,
} from "../../../packages/db/src/index";
import type { createSql } from "../../../packages/db/src/index";
import {
  createLedger,
  setLedgerOpeningBalance,
} from "../../../packages/services/src/accounts/index";
import { createBankService } from "../../../packages/services/src/bank/index";
import { createPartyService } from "../../../packages/services/src/parties/index";
import { createStockMasters } from "../../../packages/services/src/stock/index";
import { flowById } from "../../../packages/services/src/transactions/flows";
import { createTransactionService } from "../../../packages/services/src/transactions/index";
import { withBusinessDate } from "../framework/clock";
import { createPrng, deterministicUuid } from "../framework/prng";
import {
  hasIncompleteDemoSeed,
  removeDemoCompany,
  resolveDemoOutputDir,
} from "../framework/safety";
import type { DemoCompanySpec, DemoFyWindow } from "../framework/types";

type Sql = ReturnType<typeof createSql>;

export interface StarterSeedResult {
  companyId: string;
  companyName: string;
  ownerUserId: string;
  ownerEmail: string;
  itemCount: number;
  partyCount: number;
  voucherCount: number;
}

function hashDemoPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const key = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${key}`;
}

function resolveStarterPassword(): string {
  const envPw = process.env.DEMO_PASSWORD?.trim();
  if (envPw && envPw.length >= 8) return envPw;
  return `Sharma!${randomBytes(8).toString("base64url")}`;
}

export async function seedStarterCompany(
  sqlClient: Sql,
  spec: DemoCompanySpec,
  fyWindow: DemoFyWindow,
  seed = 20250401,
): Promise<StarterSeedResult> {
  const db = createDb();
  const prng = createPrng(seed, spec.slug);
  const stockMasters = createStockMasters();
  const partyService = createPartyService();
  const bankService = createBankService();
  const txService = createTransactionService();

  if (await hasIncompleteDemoSeed(sqlClient, spec.companyId)) {
    await removeDemoCompany(sqlClient, spec);
  }
  const existingCompany = await sqlClient<{ id: string }[]>`
    SELECT id::text FROM company WHERE id = ${spec.companyId}::uuid LIMIT 1
  `;
  if (existingCompany[0]) {
    await removeDemoCompany(sqlClient, spec);
  }

  const startDate = fyWindow.currentFy.startDate;
  const asOf = fyWindow.asOf;

  return withBusinessDate(startDate, async () => {
    const nowDate = new Date(`${startDate}T09:00:00+05:30`);
    const ownerUserId = spec.ownerUserId;
    const ownerPassword = resolveStarterPassword();

    const existingUser = await sqlClient<{ id: string }[]>`
      SELECT id FROM "user" WHERE LOWER(email) = LOWER(${spec.ownerEmail}) LIMIT 1
    `;
    const resolvedUserId = existingUser[0]?.id ?? ownerUserId;
    if (!existingUser[0]) {
      await db.insert(schema.user).values({
        id: resolvedUserId,
        name: "Mohan Sharma",
        email: spec.ownerEmail,
        emailVerified: nowDate,
        createdAt: nowDate,
        updatedAt: nowDate,
      });
      await db.insert(schema.authAccount).values({
        id: deterministicUuid("auth_account", spec.ownerEmail),
        userId: resolvedUserId,
        accountId: spec.ownerEmail,
        providerId: "credential",
        password: hashDemoPassword(ownerPassword),
        createdAt: nowDate,
        updatedAt: nowDate,
      });
    }

    const demoDir = resolveDemoOutputDir();
    mkdirSync(demoDir, { recursive: true });
    writeFileSync(
      resolve(demoDir, ".starter-credentials.local.json"),
      JSON.stringify(
        {
          companySlug: spec.slug,
          companyId: spec.companyId,
          companyName: spec.companyName,
          email: spec.ownerEmail,
          password: ownerPassword,
          userId: resolvedUserId,
        },
        null,
        2,
      ),
      "utf8",
    );

    const companyId = spec.companyId;
    await sqlClient`
      INSERT INTO plan (name, display_name)
      VALUES ('starter', 'Starter Plan')
      ON CONFLICT (name) DO NOTHING
    `;

    await db.insert(schema.company).values({
      id: companyId,
      legalName: spec.companyName,
      tradeName: "Sharma Tiffin & Catering",
      ownerUserId: resolvedUserId,
      businessType: "proprietorship",
      multiGodownEnabled: false,
      gstin: spec.gstin,
      stateCode: "07",
      address: "Shop 18, Lajpat Nagar Market",
      city: "New Delhi",
      pincode: "110024",
      email: "orders@sharma-tiffin.demo.example",
      phone: "+919800030100",
      currency: "INR",
      numberFormat: "indian",
      booksBeginDate: startDate,
      isDemo: true,
      gstRegistrationType: "composition",
      poApprovalEnabled: false,
      grnAccrualEnabled: false,
      costProfitCentresEnabled: false,
      createdAt: nowDate,
      updatedAt: nowDate,
    });

    await db.insert(schema.membership).values({
      companyId,
      userId: resolvedUserId,
      role: "owner",
      isActive: true,
      createdAt: nowDate,
      updatedAt: nowDate,
    });

    await seedHsnSacMaster(sqlClient);

    let fyId = "";
    await withTenantTx(sqlClient, companyId, resolvedUserId, async (tx) => {
      const [fy] = await tx
        .insert(schema.fiscalYear)
        .values({
          companyId,
          name: fyWindow.currentFy.name,
          startDate: fyWindow.currentFy.startDate,
          endDate: fyWindow.currentFy.endDate,
          isClosed: false,
          createdAt: nowDate,
          updatedAt: nowDate,
        })
        .returning({ id: schema.fiscalYear.id });
      fyId = fy!.id;

      await ensureCompanyMasters({ tx, companyId, userId: resolvedUserId });

      const fyShort = `${startDate.slice(2, 4)}-${fyWindow.currentFy.endDate.slice(2, 4)}`;
      for (const [vType, pref] of [
        ["sales", "BILL"],
        ["purchase", "PUR"],
        ["receipt", "RCT"],
        ["payment", "PMT"],
        ["journal", "JRN"],
        ["contra", "CTR"],
      ] as const) {
        await tx
          .insert(schema.numberingSequence)
          .values({
            companyId,
            fiscalYearId: fyId,
            voucherType: vType,
            prefix: `${pref}/${fyShort}/`,
            currentValue: 0,
            padding: 4,
          })
          .onConflictDoNothing();
      }

      await recordAuditLogInTx(tx, {
        companyId,
        userId: resolvedUserId,
        action: "DEMO_SEED_STARTED",
        entityType: "demo_seed",
        entityId: companyId,
        changes: { slug: spec.slug, asOf, seed },
      });
    });

    const scope: ReportScope = {
      companyId,
      userId: resolvedUserId,
      period: { key: "custom", from: startDate, to: asOf },
    };

    const groupsByKey: Record<string, string> = {};
    const ledgersByName: Record<string, string> = {};
    await withTenantTx(sqlClient, companyId, resolvedUserId, async (tx) => {
      const gRows = await tx.execute<{
        id: string;
        reserved_key: string | null;
      }>(sql`
        SELECT id::text, reserved_key FROM account_group WHERE company_id = ${companyId}::uuid
      `);
      for (const g of gRows)
        if (g.reserved_key) groupsByKey[g.reserved_key] = g.id;
      const aRows = await tx.execute<{ id: string; name: string }>(sql`
        SELECT id::text, name FROM account WHERE company_id = ${companyId}::uuid
      `);
      for (const a of aRows) ledgersByName[a.name] = a.id;
    });

    // Simple opening balances: Cash ₹45,000 + Bank ₹2,25,000 + Kitchen Equip ₹1,80,000 = ₹4,50,000 Capital
    const bankLedger = await createLedger(scope, {
      name: "Demo Bank Savings A/c",
      groupId: groupsByKey.bank_accounts!,
      openingBalance: "225000.00",
      openingBalanceType: "Dr",
    });
    await createLedger(scope, {
      name: "Kitchen Equipments & Utensils",
      groupId: groupsByKey.fixed_assets!,
      openingBalance: "180000.00",
      openingBalanceType: "Dr",
    });
    await setLedgerOpeningBalance(scope, {
      accountId: ledgersByName["Cash"]!,
      amount: "45000.00",
      type: "Dr",
    });
    await setLedgerOpeningBalance(scope, {
      accountId: (ledgersByName["Proprietor Capital"] ??
        ledgersByName["Owner / Proprietor"])!,
      amount: "450000.00",
      type: "Cr",
    });

    const tiffinSales = await createLedger(scope, {
      name: "Tiffin & Catering Sales",
      groupId: groupsByKey.sales_accounts!,
    });
    const groceryPur = await createLedger(scope, {
      name: "Groceries & Kitchen Purchases",
      groupId: groupsByKey.purchase_accounts!,
    });
    const kitchenRent = await createLedger(scope, {
      name: "Kitchen Rent & Gas",
      groupId: groupsByKey.indirect_expenses!,
    });

    await bankService.createAccount(scope, {
      name: "Demo Bank Savings A/c",
      bankName: "Demo Bank Ltd",
      accountLast4: "7120",
      ifsc: "DEMO0000712",
      ledgerAccountId: bankLedger.id,
      openingBalance: "225000.00",
      openingOn: startDate,
    });

    const unitRows = await stockMasters.listUnits(scope);
    const nosUnit =
      unitRows.find((u) => u.symbol?.toLowerCase() === "nos") ?? unitRows[0]!;
    const kgUnit =
      unitRows.find((u) => u.symbol?.toLowerCase() === "kg") ?? nosUnit;

    const itemDefs = [
      ["Special Dal Makhani Tiffin", "TIF-01", 90, 140, 40],
      ["Executive North Indian Thali", "TIF-02", 120, 190, 35],
      ["Mini Ghar-Ka-Khana Box", "TIF-03", 70, 110, 50],
      ["Corporate Office Lunch Pack", "TIF-04", 150, 240, 25],
      ["Rajma Chawal Bowl", "TIF-05", 65, 105, 45],
      ["Paneer Butter Masala Meal", "TIF-06", 110, 175, 30],
      ["South Indian Idli Sambar Box", "TIF-07", 55, 95, 40],
      ["Evening Samosa & Chai Tray (10 Pax)", "CAT-01", 320, 550, 15],
      ["Festival Sweet & Namkeen Box", "CAT-02", 220, 380, 20],
      ["Basmati Rice 25Kg Bag", "GRO-01", 1900, 2200, 10],
      ["Desi Ghee 15L Tin", "GRO-02", 7800, 8400, 4],
      ["Whole Wheat Atta 50Kg Sack", "GRO-03", 1750, 1950, 8],
      ["Eco Biodegradable 5-Comp Meal Box (Pack 50)", "PKG-S1", 280, 360, 25],
      ["Foil Container 500ml (Pack 100)", "PKG-S2", 210, 290, 20],
      ["Packaged Mineral Water 500ml (Case 24)", "BEV-01", 190, 260, 18],
    ] as const;

    const godowns = await stockMasters.listGodowns(scope);
    const mainGodownId = godowns[0]?.id ?? null;

    const items: Array<{
      id: string;
      name: string;
      buy: string;
      sell: string;
      qty: number;
    }> = [];
    for (const [idx, [name, sku, buy, sell, qty]] of itemDefs.entries()) {
      const saved = await stockMasters.createItem(scope, {
        name,
        sku,
        unitId: idx >= 9 && idx <= 11 ? kgUnit.id : nosUnit.id,
        hsnSac: "2106",
        gstRate: "0.00",
        buyingPrice: buy.toFixed(2),
        sellingPrice: sell.toFixed(2),
        itemType: "stock",
        openingDate: startDate,
        openingBalances: [
          {
            godownId: mainGodownId,
            quantity: String(qty),
            rate: buy.toFixed(2),
          },
        ],
      });
      items.push({
        id: saved.id,
        name: saved.name,
        buy: buy.toFixed(2),
        sell: sell.toFixed(2),
        qty,
      });
    }

    // Offset Stock opening against Owner / Proprietor so Stock opening nets to ₹0.00
    const stockOpeningRows = await sqlClient<
      { opening_account_id: string | null }[]
    >`
      SELECT opening_account_id::text FROM stock_config WHERE company_id = ${companyId}::uuid LIMIT 1
    `;
    const stockOpenId = stockOpeningRows[0]?.opening_account_id;
    if (stockOpenId) {
      const totalOpenStock = itemDefs.reduce(
        (acc, [, , buy, , qty]) => acc.plus(new Decimal(buy).times(qty)),
        new Decimal(0),
      );
      await setLedgerOpeningBalance(scope, {
        accountId: stockOpenId,
        amount: totalOpenStock.toFixed(2),
        type: "Dr",
      });
      await setLedgerOpeningBalance(scope, {
        accountId: (ledgersByName["Proprietor Capital"] ??
          ledgersByName["Owner / Proprietor"])!,
        amount: totalOpenStock.plus("450000.00").toFixed(2),
        type: "Cr",
      });
    }

    const customerNames = [
      "Lajpat Coaching Centre",
      "Nehru Place IT Park Cafeteria",
      "Aarav PG & Hostel",
      "Verma Dental Clinic Staff",
      "Kiran Boutique & Tailors",
      "Saket Co-Working Hub",
      "Green Park Tuition Academy",
      "Delhi Law Associates",
      "Metro Electronics Service Staff",
      "South Ex Opticals Team",
    ];
    const customers: Array<{ id: string; name: string }> = [];
    for (const [i, cname] of customerNames.entries()) {
      const p = await partyService.createParty(scope, "debtor", {
        name: cname,
        stateCode: "07",
        phone: `+919800031${String(i + 1).padStart(3, "0")}`,
        creditPeriodDays: 15,
      });
      customers.push({ id: p.accountId, name: p.name });
    }

    const supplierNames = [
      "Azadpur Mandi Fresh Veg",
      "Gupta Wholesale Kirana",
      "Bikaner Dairy & Ghee Depot",
      "Delhi Eco-Pack Disposables",
      "Indraprastha Gas & Cylinder Agency",
    ];
    const suppliers: Array<{ id: string; name: string }> = [];
    for (const [i, sname] of supplierNames.entries()) {
      const p = await partyService.createParty(scope, "creditor", {
        name: sname,
        stateCode: "07",
        phone: `+919800032${String(i + 1).padStart(3, "0")}`,
        creditPeriodDays: 15,
      });
      suppliers.push({ id: p.accountId, name: p.name });
    }

    // ~40 current-FY transactions across months up to asOf
    const activeDates: IsoDate[] = [];
    let cur = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${asOf}T00:00:00Z`);
    while (cur <= end && activeDates.length < 15) {
      activeDates.push(cur.toISOString().slice(0, 10) as IsoDate);
      cur.setUTCDate(cur.getUTCDate() + 14);
    }

    const cashId = ledgersByName["Cash"]!;
    for (const [idx, d] of activeDates.entries()) {
      const purItem = items[9 + (idx % 5)]!;
      const purQty = 4;
      const sup = suppliers[idx % suppliers.length]!;
      await withBusinessDate(d, () =>
        txService.postFlow(scope, {
          flow: flowById("purchase"),
          partyAccountId: sup.id,
          cashAccountId: bankLedger.id,
          toAccountId: "",
          date: d,
          narration: `Kitchen stock replenishment`,
          reference: `ST-PUR-${idx + 1}`,
          dueDate: d,
          creditPeriodDays: 15,
          settlement: {
            mode: "paid_full",
            cashAccountId: bankLedger.id,
            reference: `UPI-P${idx + 1}`,
          },
          items: [
            {
              key: "p1",
              accountId: groceryPur.id,
              description: purItem.name,
              quantity: String(purQty),
              rate: purItem.buy,
              discount: "0.00",
              stockItemId: purItem.id,
              taxRateId: null,
            },
          ],
          journal: [],
          amount: "0.00",
          allocations: [],
          stock: [
            {
              stockItemId: purItem.id,
              stockItemName: purItem.name,
              godownId: null,
              godownName: null,
              quantity: String(purQty),
              unitSymbol: null,
              rate: purItem.buy,
              amount: new Decimal(purQty).times(purItem.buy).toFixed(2),
              direction: "in",
            },
          ],
        }),
      );

      // 2 Sales per slice (one credit tiffin customer, one cash counter)
      const saleItem = items[idx % 7]!;
      const cust = customers[idx % customers.length]!;
      await withBusinessDate(d, () =>
        txService.postFlow(scope, {
          flow: flowById("sale"),
          partyAccountId: cust.id,
          cashAccountId: bankLedger.id,
          toAccountId: "",
          date: d,
          narration: `Monthly tiffin order — ${cust.name}`,
          reference: `TIF-INV-${idx + 1}`,
          dueDate: d,
          creditPeriodDays: 15,
          settlement:
            idx % 2 === 0
              ? {
                  mode: "paid_full",
                  cashAccountId: bankLedger.id,
                  reference: `UPI-S${idx + 1}`,
                }
              : { mode: "on_credit" },
          items: [
            {
              key: "s1",
              accountId: tiffinSales.id,
              description: saleItem.name,
              quantity: "5",
              rate: saleItem.sell,
              discount: "0.00",
              stockItemId: saleItem.id,
              taxRateId: null,
            },
          ],
          journal: [],
          amount: "0.00",
          allocations: [],
          stock: [
            {
              stockItemId: saleItem.id,
              stockItemName: saleItem.name,
              godownId: null,
              godownName: null,
              quantity: "5",
              unitSymbol: null,
              rate: saleItem.sell,
              amount: new Decimal(5).times(saleItem.sell).toFixed(2),
              direction: "out",
            },
          ],
        }),
      );

      if (idx % 3 === 0) {
        await withBusinessDate(d, () =>
          txService.postFlow(scope, {
            flow: flowById("adjustment"),
            partyAccountId: "",
            cashAccountId: "",
            toAccountId: "",
            date: d,
            narration: `Kitchen LPG cylinder & shop rent`,
            reference: `EXP-ST-${idx + 1}`,
            dueDate: null,
            creditPeriodDays: null,
            items: [],
            journal: [
              { accountId: kitchenRent.id, debit: "8500.00", credit: "0.00" },
              { accountId: cashId, debit: "0.00", credit: "8500.00" },
            ],
            amount: "8500.00",
            allocations: [],
            stock: [],
          }),
        );
      }
      void prng.next();
    }

    const vRows = await sqlClient<{ cnt: string }[]>`
      SELECT COUNT(*)::text AS cnt FROM voucher WHERE company_id = ${companyId}::uuid
    `;

    return {
      companyId,
      companyName: spec.companyName,
      ownerUserId: resolvedUserId,
      ownerEmail: spec.ownerEmail,
      itemCount: items.length,
      partyCount: customers.length + suppliers.length,
      voucherCount: Number(vRows[0]?.cnt ?? 0),
    };
  });
}
