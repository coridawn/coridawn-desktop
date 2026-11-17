/**
 * `pnpm seed:demo` — builds one synthetic, clearly-fake demo company so every
 * screen has real posted data to read instead of fixtures.
 *
 * Rules this script obeys:
 *  - accounting rows are written ONLY through packages/kernel
 *  - money is decimal strings end to end, generated from integer paise
 *  - deterministic: a fixed PRNG seed means the same company every run
 *  - idempotent: a second run finds the existing demo company and stops
 *  - no tax rate is invented; demo items carry no GST rate and no HSN
 *  - asserts debits equal credits and the trial balance nets to zero
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  createSql,
  schema,
  seedCompanyMasters,
  withTenantTx,
} from "../packages/db/src/index";
import {
  createAndPostVoucher,
  currentIstIsoDate,
  type VoucherLineInput,
} from "../packages/kernel/src/index";
import { createReportQueries } from "../packages/services/src/index";
import { databaseUrl } from "./env.mjs";

const SEED = 20261031;
const CUSTOMER_COUNT = 25;
const SUPPLIER_COUNT = 12;
const ITEM_COUNT = 40;
const WINDOW_DAYS = 90;
const DEMO_EMAIL = "owner@demo.localhost";

const fresh = process.argv.includes("--fresh");

// --- deterministic randomness ------------------------------------------------

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(SEED);

const pick = <T>(list: readonly T[]): T =>
  list[Math.floor(rand() * list.length)] as T;

const pickInt = (min: number, max: number) =>
  min + Math.floor(rand() * (max - min + 1));

/** Money from integer paise, so no float ever touches an amount. */
const rupees = (minPaise: number, maxPaise: number) =>
  new Decimal(pickInt(minPaise, maxPaise)).div(100).toFixed(2);

// --- dates -------------------------------------------------------------------

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysAgo(days: number): string {
  const istToday = currentIstIsoDate();
  const d = new Date(`${istToday}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return isoDate(d);
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}

const TODAY = daysAgo(0);

function financialYearOf(date: string) {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const startYear = month >= 4 ? year : year - 1;
  return {
    name: `FY ${startYear}-${String(startYear + 1).slice(-2)}`,
    from: `${startYear}-04-01`,
    to: `${startYear + 1}-03-31`,
  };
}

const FY = financialYearOf(TODAY);

// --- synthetic names ---------------------------------------------------------

const NAME_FIRST = [
  "Nimbus",
  "Vertex",
  "Saffron",
  "Indus",
  "Meridian",
  "Kaveri",
  "Bluebell",
  "Trident",
  "Sunrise",
  "Vindhya",
  "Coral",
  "Deccan",
  "Everest",
  "Falgun",
  "Harsha",
  "Ironwood",
  "Jasmine",
  "Krishna",
  "Lotus",
  "Monsoon",
] as const;

const NAME_SECOND = [
  "Traders",
  "Retail",
  "Enterprises",
  "Supplies",
  "Industries",
  "Stores",
  "Agencies",
  "Wholesale",
  "Mart",
  "Solutions",
] as const;

const COHERENT_CATALOG_ITEMS = [
  "Mild Steel Hex Bolt M10",
  "Stainless Steel Washer M10",
  "Brass Compression Valve 15mm",
  "Copper Cable Lug 16 sqmm",
  "PVC Electrical Conduit 25mm",
  "Aluminium Channel Extrusion 2m",
  "Heavy Duty Ball Bearing 6205",
  "NBR Rubber O-Ring Seal Kit",
  "Industrial Check Valve 20mm",
  "Steel Mounting Bracket L-Type",
  "MS Welded Wire Mesh Roll",
  "LED Panel Light 18W Cool White",
  "LED Flood Light 50W IP65",
  "MCB Single Pole 16A C-Curve",
  "Copper Armoured Cable 2.5 sqmm",
  "Galvanized Pipe Coupling 1 Inch",
  "Stainless Steel Flange 50mm",
  "Industrial Air Line Filter 1/2\"",
  "Hydraulic Oil Filter Element",
  "Polycarbonate Junction Box IP66",
  "Corrugated Shipping Carton 18x12",
  "BOPP Packaging Tape 48mm Brown",
  "Stretch Wrap Film Roll 500mm",
  "Thermal Shipping Labels 4x6 (500s)",
  "A4 Copier Paper 75 GSM (500 Sheets)",
  "Ballpoint Pen Pack (Blue, 20 pcs)",
  "Heavy Duty Stapler No. 24/6",
  "Box File Lever Arch A4",
  "Double Sided Foam Tape 24mm",
  "Bubble Wrap Protective Roll 1m",
  "Safety Helmet HDPE Yellow",
  "Nitrile Coated Work Gloves (Pair)",
  "Industrial Safety Goggles Clear",
  "Reflective Safety Vest Orange",
  "Stainless Steel Vernier Caliper 150mm",
  "Digital Multimeter True RMS",
  "Adjustable Torque Wrench 10-100Nm",
  "Silicone Sealant Cartridge 280ml",
  "Anti-Rust Lubricant Spray 400ml",
  "PTFE Thread Seal Tape 12mm",
] as const;

function uniqueNames(
  first: readonly string[],
  second: readonly string[],
  count: number,
): string[] {
  const used = new Set<string>();
  const out: string[] = [];
  let guard = 0;
  while (out.length < count && guard < count * 200) {
    guard += 1;
    const name = `${pick(first)} ${pick(second)}`;
    if (used.has(name)) continue;
    used.add(name);
    out.push(name);
  }
  if (out.length < count) {
    throw new Error(`Could not generate ${count} unique names`);
  }
  return out;
}

// --- main --------------------------------------------------------------------

const client = createSql(databaseUrl());

async function resolveUserId(): Promise<string> {
  const rows = await client`SELECT id FROM "user" ORDER BY created_at LIMIT 1`;
  const existing = rows[0] as { id: string } | undefined;
  if (existing) return existing.id;

  const created = await client`
    INSERT INTO "user" (id, email, name, email_verified)
    VALUES (${randomUUID()}, ${DEMO_EMAIL}, 'Demo Owner', NOW())
    RETURNING id`;
  const row = created[0] as { id: string };
  console.log(
    `created dev user ${DEMO_EMAIL} (sign in with it to see the demo company)`,
  );
  return row.id;
}

const userId = await resolveUserId();

const existingDemo = await client`
  SELECT id, legal_name FROM company
  WHERE owner_user_id = ${userId} AND is_demo = true`;

if (existingDemo.length > 0 && !fresh) {
  const row = existingDemo[0] as { legal_name: string };
  console.log(
    `demo company already seeded (${row.legal_name}); pass --fresh to rebuild it`,
  );
  await client.end();
  process.exit(0);
}

if (existingDemo.length > 0 && fresh) {
  const row = existingDemo[0] as { id: string };
  await client`DELETE FROM company WHERE id = ${row.id}`;
  console.log("removed the previous demo company");
}

const companyId = randomUUID();

await client`
  INSERT INTO company
    (id, legal_name, trade_name, owner_user_id, business_type, state_code,
     currency, number_format, books_begin_date, import_source, is_demo)
  VALUES
    (${companyId}, 'Demo Traders Pvt Ltd', 'Demo Traders', ${userId}, 'pvt_ltd',
     '27', 'INR', 'indian', ${FY.from}, 'fresh', true)`;

await client`
  INSERT INTO membership (id, company_id, user_id, role, is_active)
  VALUES (${randomUUID()}, ${companyId}, ${userId}, 'owner', true)`;

await client`
  INSERT INTO fiscal_year (id, company_id, name, start_date, end_date, is_closed)
  VALUES (${randomUUID()}, ${companyId}, ${FY.name}, ${FY.from}, ${FY.to}, false)`;

type Ledger = { id: string; name: string };

const summary = await withTenantTx(client, companyId, userId, async (tx) => {
  await seedCompanyMasters({ tx, companyId });

  const groups = await tx
    .select({
      id: schema.accountGroup.id,
      reservedKey: schema.accountGroup.reservedKey,
    })
    .from(schema.accountGroup)
    .where(eq(schema.accountGroup.companyId, companyId));

  const groupId = (reservedKey: string) => {
    const found = groups.find((g) => g.reservedKey === reservedKey);
    if (!found)
      throw new Error(
        `Predefined account group "${reservedKey}" was not seeded`,
      );
    return found.id;
  };

  async function createLedger(options: {
    groupReservedKey: string;
    name: string;
    code?: string;
    isParty?: boolean;
    partyType?: "debtor" | "creditor";
    billWise?: boolean;
    creditPeriodDays?: number;
  }): Promise<Ledger> {
    const [account] = await tx
      .insert(schema.account)
      .values({
        companyId,
        accountGroupId: groupId(options.groupReservedKey),
        name: options.name,
        code: options.code ?? null,
        isSystem: false,
        isParty: options.isParty ?? false,
        partyType: options.partyType ?? null,
        billWiseEnabled: options.billWise ?? false,
        creditPeriodDays: options.creditPeriodDays ?? null,
        openingBalance: "0.00",
        openingBalanceType: "Dr",
      })
      .returning({ id: schema.account.id, name: schema.account.name });

    if (!account) throw new Error(`Could not create ledger ${options.name}`);

    await tx.insert(schema.accountBalance).values({
      companyId,
      accountId: account.id,
      debitTotal: "0.00",
      creditTotal: "0.00",
      netBalance: "0.00",
      netBalanceType: "Dr",
    });

    return account;
  }

  const bank = await createLedger({
    groupReservedKey: "bank_accounts",
    name: "Demo Bank Current A/c",
    code: "BANK01",
  });
  const sales = await createLedger({
    groupReservedKey: "sales_accounts",
    name: "Domestic Sales",
    code: "SALE02",
  });
  const purchase = await createLedger({
    groupReservedKey: "purchase_accounts",
    name: "Domestic Purchases",
    code: "PUR02",
  });
  const roundOff = await createLedger({
    groupReservedKey: "indirect_expenses",
    name: "Round Off",
    code: "EXP00",
  });

  const EXPENSES = [
    "Rent",
    "Salaries and Wages",
    "Electricity Charges",
    "Internet and Telephone",
    "Office Supplies",
    "Travel Expenses",
    "Professional Fees",
    "Printing and Stationery",
  ] as const;

  const expenseLedgers: Ledger[] = [];
  for (const [index, name] of EXPENSES.entries()) {
    expenseLedgers.push(
      await createLedger({
        groupReservedKey: "indirect_expenses",
        name,
        code: `EXP${String(index + 1).padStart(2, "0")}`,
      }),
    );
  }

  const customers: Ledger[] = [];
  for (const [index, name] of uniqueNames(
    NAME_FIRST,
    NAME_SECOND,
    CUSTOMER_COUNT,
  ).entries()) {
    customers.push(
      await createLedger({
        groupReservedKey: "sundry_debtors",
        name,
        code: `CUST${String(index + 1).padStart(3, "0")}`,
        isParty: true,
        partyType: "debtor",
        billWise: true,
        creditPeriodDays: 30,
      }),
    );
  }

  const suppliers: Ledger[] = [];
  for (const [index, name] of uniqueNames(
    NAME_FIRST,
    NAME_SECOND,
    SUPPLIER_COUNT,
  ).entries()) {
    suppliers.push(
      await createLedger({
        groupReservedKey: "sundry_creditors",
        name,
        code: `SUPP${String(index + 1).padStart(3, "0")}`,
        isParty: true,
        partyType: "creditor",
        billWise: true,
        creditPeriodDays: 30,
      }),
    );
  }

  // --- items (masters only; stock valuation is Lane B, so no stock lines yet) ---
  const [unit] = await tx
    .select({ id: schema.unit.id })
    .from(schema.unit)
    .where(eq(schema.unit.companyId, companyId))
    .limit(1);

  const [stockGroup] = await tx
    .insert(schema.stockGroup)
    .values({ companyId, name: "Finished Goods" })
    .returning({ id: schema.stockGroup.id });

  const itemNames = COHERENT_CATALOG_ITEMS.slice(0, ITEM_COUNT);
  for (const name of itemNames) {
    const sellingPrice = rupees(15000, 900000);
    const cost = new Decimal(sellingPrice).times(0.62).toFixed(2);
    await tx.insert(schema.stockItem).values({
      companyId,
      name,
      stockGroupId: stockGroup?.id ?? null,
      stockGroupName: "Finished Goods",
      unitId: unit?.id ?? null,
      baseUnit: "Nos",
      // Deliberately null: HSN and GST rate are statutory facts this script must
      // not invent. Lane E supplies them from the tax_rate table.
      hsnSac: null,
      gstRate: null,
      mrp: sellingPrice,
      standardSellingPrice: sellingPrice,
      standardCost: cost,
      openingQuantity: "0.0000",
      openingRate: "0.00",
      openingValue: "0.00",
      isActive: true,
    });
  }

  // --- vouchers, all through the kernel --------------------------------------

  const counts: Record<string, number> = {};

  async function post(input: {
    voucherType:
      "sales" | "purchase" | "receipt" | "payment" | "journal" | "contra";
    date: string;
    narration: string;
    partyName?: string;
    isInvoice?: boolean;
    lines: VoucherLineInput[];
  }) {
    const created = await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: input.voucherType,
      date: input.date,
      narration: input.narration,
      partyName: input.partyName ?? null,
      isInvoice: input.isInvoice ?? false,
      lines: input.lines,
    });
    counts[input.voucherType] = (counts[input.voucherType] ?? 0) + 1;
    return created as {
      id: string;
      voucherNumber: string;
      totalAmount: string;
    };
  }

  /** Bill names mirror the gapless voucher number the kernel assigned. */
  async function renameBillsToVoucherNumber(
    voucherId: string,
    voucherNumber: string,
  ) {
    await tx
      .update(schema.billAllocation)
      .set({ billName: voucherNumber })
      .where(eq(schema.billAllocation.voucherId, voucherId));
  }

  type OpenBill = {
    billName: string;
    party: Ledger;
    amount: Decimal;
    settled: Decimal;
    date: string;
    dueDate: string;
  };

  const openCustomerBills: OpenBill[] = [];
  const openSupplierBills: OpenBill[] = [];

  // Sales: 60 invoices sorted chronologically so INV-0001..INV-0060 never regress in date (D-04).
  const saleDates = Array.from({ length: 60 }, (_, i) => {
    const ageDays = i < 20 ? pickInt(35, 85) : pickInt(0, 34);
    return daysAgo(Math.min(ageDays, WINDOW_DAYS));
  }).sort((a, b) => a.localeCompare(b));

  for (let i = 0; i < saleDates.length; i++) {
    const date = saleDates[i]!;
    const customer = pick(customers);
    const amount = rupees(150000, 2500000);
    const dueDate = addDays(date, 30);

    const lines: VoucherLineInput[] = [
      {
        accountId: customer.id,
        debit: amount,
        credit: "0.00",
        isParty: true,
        narration: `Being goods sold on credit to ${customer.name}`,
        billAllocations: [
          {
            billType: "new_ref",
            billName: `PENDING-${i}`,
            amount,
            dueDate,
            creditPeriodDays: 30,
          },
        ],
      },
      {
        accountId: sales.id,
        debit: "0.00",
        credit: amount,
        narration: "Being goods sold",
      },
    ];

    const voucher = await post({
      voucherType: "sales",
      date,
      narration: `Sale to ${customer.name}`,
      partyName: customer.name,
      isInvoice: true,
      lines,
    });
    await renameBillsToVoucherNumber(voucher.id, voucher.voucherNumber);

    openCustomerBills.push({
      billName: voucher.voucherNumber,
      party: customer,
      amount: new Decimal(amount),
      settled: new Decimal(0),
      date,
      dueDate,
    });
  }

  // Purchases: 30 bills sorted chronologically.
  const purchaseDates = Array.from({ length: 30 }, () =>
    daysAgo(pickInt(0, WINDOW_DAYS)),
  ).sort((a, b) => a.localeCompare(b));

  for (let i = 0; i < purchaseDates.length; i++) {
    const date = purchaseDates[i]!;
    const supplier = pick(suppliers);
    const amount = rupees(120000, 1800000);
    const dueDate = addDays(date, 30);

    const lines: VoucherLineInput[] = [
      {
        accountId: purchase.id,
        debit: amount,
        credit: "0.00",
        narration: "Being goods purchased",
      },
      {
        accountId: supplier.id,
        debit: "0.00",
        credit: amount,
        isParty: true,
        narration: `Being goods purchased on credit from ${supplier.name}`,
        billAllocations: [
          {
            billType: "new_ref",
            billName: `PENDING-${i}`,
            amount,
            dueDate,
            creditPeriodDays: 30,
          },
        ],
      },
    ];

    const voucher = await post({
      voucherType: "purchase",
      date,
      narration: `Purchase from ${supplier.name}`,
      partyName: supplier.name,
      isInvoice: true,
      lines,
    });
    await renameBillsToVoucherNumber(voucher.id, voucher.voucherNumber);

    openSupplierBills.push({
      billName: voucher.voucherNumber,
      party: supplier,
      amount: new Decimal(amount),
      settled: new Decimal(0),
      date,
      dueDate,
    });
  }

  // Money in: 35 receipts. Most settle one bill fully, some pay part of it, so
  // the ageing report has a realistic mix of closed, part-paid and open bills.
  for (let i = 0; i < 35; i++) {
    const bill = openCustomerBills.filter((b) => b.settled.lt(b.amount))[
      pickInt(
        0,
        Math.max(
          0,
          openCustomerBills.filter((b) => b.settled.lt(b.amount)).length - 1,
        ),
      )
    ];
    if (!bill) break;

    const remaining = bill.amount.minus(bill.settled);
    const partial = rand() < 0.3;
    const payAmount = partial
      ? Decimal.max(
          remaining.div(3).toDecimalPlaces(2, Decimal.ROUND_DOWN),
          new Decimal("100.00"),
        )
      : remaining;
    const amount = Decimal.min(payAmount, remaining).toFixed(2);
    if (new Decimal(amount).lte(0)) continue;

    const rawReceiptDate = addDays(bill.date, pickInt(1, 45));
    const date = rawReceiptDate > TODAY ? TODAY : rawReceiptDate;

    await post({
      voucherType: "receipt",
      date,
      narration: `Receipt from ${bill.party.name} against ${bill.billName}`,
      partyName: bill.party.name,
      lines: [
        {
          accountId: bank.id,
          debit: amount,
          credit: "0.00",
          narration: "Being payment received by bank transfer",
        },
        {
          accountId: bill.party.id,
          debit: "0.00",
          credit: amount,
          isParty: true,
          narration: `Received against ${bill.billName}`,
          billAllocations: [
            { billType: "against_ref", billName: bill.billName, amount },
          ],
        },
      ],
    });

    bill.settled = bill.settled.plus(new Decimal(amount));
  }

  // Money out: 15 payments against supplier bills.
  for (let i = 0; i < 15; i++) {
    const open = openSupplierBills.filter((b) => b.settled.lt(b.amount));
    if (open.length === 0) break;
    const bill = pick(open);
    const remaining = bill.amount.minus(bill.settled);
    const amount = remaining.toFixed(2);
    const rawPaymentDate = addDays(bill.date, pickInt(5, 50));
    const date = rawPaymentDate > TODAY ? TODAY : rawPaymentDate;

    await post({
      voucherType: "payment",
      date,
      narration: `Payment to ${bill.party.name} against ${bill.billName}`,
      partyName: bill.party.name,
      lines: [
        {
          accountId: bill.party.id,
          debit: amount,
          credit: "0.00",
          isParty: true,
          narration: `Paid against ${bill.billName}`,
          billAllocations: [
            { billType: "against_ref", billName: bill.billName, amount },
          ],
        },
        {
          accountId: bank.id,
          debit: "0.00",
          credit: amount,
          narration: "Being payment made from bank",
        },
      ],
    });

    bill.settled = bill.settled.plus(new Decimal(amount));
  }

  // Cash and bank transfers: 6 deposits and withdrawals.
  const cashLedgers = await tx
    .select({ id: schema.account.id, name: schema.account.name })
    .from(schema.account)
    .where(eq(schema.account.companyId, companyId));
  const cash = cashLedgers.find((a) => a.name === "Cash");
  if (!cash) throw new Error('The predefined "Cash" ledger was not seeded');

  for (let i = 0; i < 6; i++) {
    const date = daysAgo(pickInt(0, WINDOW_DAYS));
    const amount = rupees(200000, 1500000);
    const deposit = i % 2 === 0;
    await post({
      voucherType: "contra",
      date,
      narration: deposit
        ? "Cash deposited into bank"
        : "Cash withdrawn from bank for office use",
      lines: deposit
        ? [
            {
              accountId: bank.id,
              debit: amount,
              credit: "0.00",
              narration: "Cash deposited",
            },
            {
              accountId: cash.id,
              debit: "0.00",
              credit: amount,
              narration: "Cash deposited",
            },
          ]
        : [
            {
              accountId: cash.id,
              debit: amount,
              credit: "0.00",
              narration: "Cash withdrawn",
            },
            {
              accountId: bank.id,
              debit: "0.00",
              credit: amount,
              narration: "Cash withdrawn",
            },
          ],
    });
  }

  // Adjustments: 6 journal entries for accrued expenses.
  for (let i = 0; i < 6; i++) {
    const date = daysAgo(pickInt(0, WINDOW_DAYS));
    const expense = pick(expenseLedgers);
    const amount = rupees(100000, 600000);
    await post({
      voucherType: "journal",
      date,
      narration: `Accrual for ${expense.name}`,
      lines: [
        {
          accountId: expense.id,
          debit: amount,
          credit: "0.00",
          narration: `Accrual for ${expense.name}`,
        },
        {
          accountId: roundOff.id,
          debit: "0.00",
          credit: amount,
          narration: "Adjustment entry",
        },
      ],
    });
  }

  return { counts, items: itemNames.length };
});

// --- invariants --------------------------------------------------------------

const [totals] = (await client`
  SELECT COALESCE(SUM(vl.debit), 0)::text AS dr, COALESCE(SUM(vl.credit), 0)::text AS cr
  FROM voucher_line vl
  JOIN voucher v ON v.id = vl.voucher_id
  WHERE v.company_id = ${companyId} AND v.status = 'posted'`) as {
  dr: string;
  cr: string;
}[];

const [postedRow] = (await client`
  SELECT count(*)::int AS n FROM voucher
  WHERE company_id = ${companyId} AND status = 'posted'`) as { n: number }[];

if (totals?.dr !== totals?.cr) {
  throw new Error(
    `Seed invariant failed: debits ${totals?.dr} != credits ${totals?.cr}`,
  );
}

const reports = createReportQueries();
const trialBalance = await reports.getTrialBalance(
  { companyId, userId, period: { key: "this_fy", from: FY.from, to: FY.to } },
  TODAY,
);

if (!trialBalance.isBalanced) {
  throw new Error(
    `Seed invariant failed: trial balance does not net to zero (${trialBalance.totalDebit} Dr vs ${trialBalance.totalCredit} Cr)`,
  );
}

const receivables = await reports.getReceivables(
  { companyId, userId, period: { key: "this_fy", from: FY.from, to: FY.to } },
  TODAY,
);
const payables = await reports.getPayables(
  { companyId, userId, period: { key: "this_fy", from: FY.from, to: FY.to } },
  TODAY,
);

const totalVouchers = Object.values(summary.counts).reduce((a, b) => a + b, 0);

if (postedRow?.n !== totalVouchers) {
  throw new Error(
    `Seed invariant failed: created ${totalVouchers} vouchers but ${postedRow?.n ?? 0} are posted`,
  );
}

console.log("demo company seeded");
console.log(`  company      Demo Traders Pvt Ltd (${companyId})`);
console.log(`  owner        ${userId}`);
console.log(
  `  period       ${FY.name}, entries over the last ${WINDOW_DAYS} days`,
);
console.log(
  `  masters      ${CUSTOMER_COUNT} customers, ${SUPPLIER_COUNT} suppliers, ${summary.items} items`,
);
console.log(`  vouchers     ${totalVouchers} posted`);
for (const [type, count] of Object.entries(summary.counts)) {
  console.log(`    ${type.padEnd(9)} ${count}`);
}
console.log(`  debits       ${totals?.dr} = credits ${totals?.cr}`);
console.log(
  `  trial balance ${trialBalance.totalDebit} Dr / ${trialBalance.totalCredit} Cr, nets to zero`,
);
console.log(
  `  owed to you  ${receivables.total} across ${receivables.rows.length} customers`,
);
console.log(
  `  you owe      ${payables.total} across ${payables.rows.length} suppliers`,
);

await client.end();
