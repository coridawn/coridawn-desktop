import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import Decimal from "decimal.js";
import { applyQaTestTarget, ROOT } from "./qa-target.mjs";

process.env.QA_MODE = "1";
applyQaTestTarget();

const { createSql, seedCompanyMasters, withTenantTx } =
  await import("../packages/db/src/index.ts");
const { createReportQueries } =
  await import("../packages/services/src/index.ts");
const { createStockValuation } =
  await import("../packages/services/src/stock/valuation.ts");

const args = process.argv.slice(2);
const benchmarkOnly = args.includes("--benchmark-only");
const jsonOutArg = args.find((a) => a.startsWith("--json="))?.slice(7);

const TOTAL_VOUCHERS = 100_000;
const BATCH_SIZE = 2_500;
const HEAVY_VOUCHER_COUNT = 10_000;

interface TimingResult {
  name: string;
  category: "list" | "report";
  budgetMs: number;
  p50Ms: number;
  p95Ms: number;
  minMs: number;
  maxMs: number;
  pass: boolean;
}

interface ExplainCapture {
  name: string;
  executionTimeMs: number | null;
  planningTimeMs: number | null;
  planLines: string[];
}

function parseExplainTimes(lines: string[]): {
  planningTimeMs: number | null;
  executionTimeMs: number | null;
} {
  let planningTimeMs: number | null = null;
  let executionTimeMs: number | null = null;
  for (const line of lines) {
    const planMatch = /Planning Time:\s*([0-9.]+)\s*ms/i.exec(line);
    if (planMatch) planningTimeMs = Number(planMatch[1]);
    const execMatch = /Execution Time:\s*([0-9.]+)\s*ms/i.exec(line);
    if (execMatch) executionTimeMs = Number(execMatch[1]);
  }
  return { planningTimeMs, executionTimeMs };
}

async function measureLatency(
  name: string,
  category: "list" | "report",
  fn: () => Promise<unknown>,
  iterations = 5,
): Promise<TimingResult> {
  // 1 warm-up call so JIT/prepared plans stabilize without skewing measurements
  await fn();
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    await fn();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  const p50 = times[Math.floor(times.length * 0.5)]!;
  const p95 =
    times[Math.min(times.length - 1, Math.ceil(times.length * 0.95) - 1)]!;
  const budgetMs = category === "list" ? 100 : 1000;
  return {
    name,
    category,
    budgetMs,
    p50Ms: Number(p50.toFixed(2)),
    p95Ms: Number(p95.toFixed(2)),
    minMs: Number(times[0]!.toFixed(2)),
    maxMs: Number(times[times.length - 1]!.toFixed(2)),
    pass: p95 < budgetMs,
  };
}

async function run() {
  const client = createSql();
  const dbCheck = await client`SELECT current_database() AS db`;
  if (dbCheck[0]?.db !== "hisab_qa") {
    throw new Error(
      `perf-100k MUST run against hisab_qa, got ${dbCheck[0]?.db}`,
    );
  }

  const email = "qa-perf-100k@indisoftpro.test";
  let [user] = await client`SELECT id FROM "user" WHERE email = ${email}`;
  if (!user) {
    const uid = randomUUID();
    await client`
      INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
      VALUES (${uid}, 'QA Perf 100k User', ${email}, NOW(), NOW(), NOW())
    `;
    user = { id: uid };
  }
  const userId = user.id as string;

  let [comp] = await client`
    SELECT id FROM company WHERE legal_name = 'QA Perf Enterprise 100k'
  `;
  if (!comp) {
    const cid = randomUUID();
    await client`
      INSERT INTO company (id, legal_name, owner_user_id, gstin, state_code, books_begin_date, currency, created_at, updated_at)
      VALUES (${cid}, 'QA Perf Enterprise 100k', ${userId}, '27AABCU9603R1ZM', '27', '2026-04-01', 'INR', NOW(), NOW())
    `;
    await client`
      INSERT INTO membership (id, user_id, company_id, role, created_at)
      VALUES (${randomUUID()}, ${userId}, ${cid}, 'owner', NOW())
    `;
    await client`
      INSERT INTO fiscal_year (id, company_id, name, start_date, end_date, is_closed, created_at, updated_at)
      VALUES (${randomUUID()}, ${cid}, 'FY 2026-27', '2026-04-01', '2027-03-31', false, NOW(), NOW())
    `;
    comp = { id: cid };
  }
  const companyId = comp.id as string;

  // Ensure seeded masters via withTenantTx cleanly
  const existingGroups = await client`
    SELECT id, reserved_key FROM account_group WHERE company_id = ${companyId}
  `;
  if (existingGroups.length === 0) {
    await withTenantTx(client, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
    });
  }

  const [{ cnt: existingCount }] = await client<{ cnt: number }[]>`
    SELECT count(*)::int AS cnt FROM voucher WHERE company_id = ${companyId}
  `;

  let heavyAccountId: string | undefined;

  if (!benchmarkOnly && existingCount < TOTAL_VOUCHERS) {
    console.log(
      `Seeding ${TOTAL_VOUCHERS.toLocaleString()} vouchers into hisab_qa (current=${existingCount})...`,
    );
    if (existingCount > 0) {
      throw new Error(
        `Existing partial dataset (${existingCount}) found; run pnpm qa:reset first for a clean 100k seed.`,
      );
    }

    const groups = await client`
      SELECT id, reserved_key FROM account_group WHERE company_id = ${companyId}
    `;
    const groupMap = new Map<string, string>();
    for (const g of groups) {
      if (g.reserved_key)
        groupMap.set(g.reserved_key as string, g.id as string);
    }

    const debtorGroupId = groupMap.get("sundry_debtors")!;
    const creditorGroupId = groupMap.get("sundry_creditors")!;
    const salesGroupId = groupMap.get("sales_accounts")!;
    const purchaseGroupId = groupMap.get("purchase_accounts")!;
    const cashGroupId = groupMap.get("cash_in_hand")!;

    const customerIds: string[] = [];
    const custRows = [];
    for (let i = 1; i <= 1500; i++) {
      const id = randomUUID();
      customerIds.push(id);
      custRows.push({
        id,
        company_id: companyId,
        account_group_id: debtorGroupId,
        name: `Cust 100k ${String(i).padStart(4, "0")}`,
        is_party: true,
        party_type: "debtor",
      });
    }
    for (let i = 0; i < custRows.length; i += 500) {
      await client`INSERT INTO account ${client(custRows.slice(i, i + 500))}`;
    }

    const supplierIds: string[] = [];
    const suppRows = [];
    for (let i = 1; i <= 500; i++) {
      const id = randomUUID();
      supplierIds.push(id);
      suppRows.push({
        id,
        company_id: companyId,
        account_group_id: creditorGroupId,
        name: `Supp 100k ${String(i).padStart(4, "0")}`,
        is_party: true,
        party_type: "creditor",
      });
    }
    await client`INSERT INTO account ${client(suppRows)}`;

    const unitId = randomUUID();
    await client`
      INSERT INTO unit (id, company_id, name, symbol, is_simple)
      VALUES (${unitId}, ${companyId}, 'Pieces', 'PCS', true)
    `;
    const godownId = randomUUID();
    await client`
      INSERT INTO godown (id, company_id, name)
      VALUES (${godownId}, ${companyId}, 'Main Warehouse')
    `;
    const stockGroupId = randomUUID();
    await client`
      INSERT INTO stock_group (id, company_id, name)
      VALUES (${stockGroupId}, ${companyId}, 'General Goods')
    `;

    const itemIds: string[] = [];
    const itemRows = [];
    for (let i = 1; i <= 500; i++) {
      const id = randomUUID();
      itemIds.push(id);
      itemRows.push({
        id,
        company_id: companyId,
        stock_group_id: stockGroupId,
        unit_id: unitId,
        name: `Perf100k Item ${i}`,
        hsn_sac: "84713010",
        gst_rate: "18.00",
        is_active: true,
      });
    }
    await client`INSERT INTO stock_item ${client(itemRows)}`;

    const [salesAcc] = await client`
      SELECT id FROM account WHERE company_id = ${companyId} AND name = 'Sales' LIMIT 1
    `;
    const [purchaseAcc] = await client`
      SELECT id FROM account WHERE company_id = ${companyId} AND name = 'Purchases' LIMIT 1
    `;
    const [cashAcc] = await client`
      SELECT id FROM account WHERE company_id = ${companyId} AND name = 'Cash' LIMIT 1
    `;

    const salesAccountId =
      (salesAcc?.id as string | undefined) ??
      (
        await client`
          INSERT INTO account (id, company_id, account_group_id, name)
          VALUES (${randomUUID()}, ${companyId}, ${salesGroupId}, 'Sales')
          RETURNING id
        `
      )[0]!.id;
    const purchaseAccountId =
      (purchaseAcc?.id as string | undefined) ??
      (
        await client`
          INSERT INTO account (id, company_id, account_group_id, name)
          VALUES (${randomUUID()}, ${companyId}, ${purchaseGroupId}, 'Purchases')
          RETURNING id
        `
      )[0]!.id;
    const cashAccountId =
      (cashAcc?.id as string | undefined) ??
      (
        await client`
          INSERT INTO account (id, company_id, account_group_id, name)
          VALUES (${randomUUID()}, ${companyId}, ${cashGroupId}, 'Cash')
          RETURNING id
        `
      )[0]!.id;

    heavyAccountId = customerIds[0]!;
    const balances = new Map<string, { dr: Decimal; cr: Decimal }>();
    const addBal = (accId: string, dr: Decimal, cr: Decimal) => {
      const cur = balances.get(accId) ?? {
        dr: new Decimal(0),
        cr: new Decimal(0),
      };
      cur.dr = cur.dr.plus(dr);
      cur.cr = cur.cr.plus(cr);
      balances.set(accId, cur);
    };

    const seedStart = performance.now();
    for (
      let batchStart = 0;
      batchStart < TOTAL_VOUCHERS;
      batchStart += BATCH_SIZE
    ) {
      const vBatch = [];
      const vlBatch = [];
      const taxBatch = [];
      const billBatch = [];
      const stockBatch = [];
      const batchIds: string[] = [];

      for (let i = 0; i < BATCH_SIZE; i++) {
        const n = batchStart + i + 1;
        const vId = randomUUID();
        batchIds.push(vId);
        const l1 = randomUUID();
        const l2 = randomUUID();

        const dayOffset = (n * 7) % 364;
        const d = new Date(Date.UTC(2026, 3, 1 + dayOffset));
        const dateStr = d.toISOString().slice(0, 10);
        const createdIso = `${dateStr}T10:00:00.000Z`;

        const amtNum = 200 + (n % 900);
        const amt = new Decimal(amtNum).toFixed(2);
        const decAmt = new Decimal(amt);

        let vType: string;
        let drAcc: string;
        let crAcc: string;

        if (n <= HEAVY_VOUCHER_COUNT) {
          vType = "sales";
          drAcc = heavyAccountId;
          crAcc = salesAccountId;
        } else if (n <= 60_000) {
          vType = "sales";
          drAcc = customerIds[n % customerIds.length]!;
          crAcc = salesAccountId;
        } else if (n <= 80_000) {
          vType = "purchase";
          drAcc = purchaseAccountId;
          crAcc = supplierIds[n % supplierIds.length]!;
        } else if (n <= 92_000) {
          vType = "receipt";
          drAcc = cashAccountId;
          crAcc = customerIds[n % customerIds.length]!;
        } else {
          vType = "payment";
          drAcc = supplierIds[n % supplierIds.length]!;
          crAcc = cashAccountId;
        }

        vBatch.push({
          id: vId,
          company_id: companyId,
          voucher_type: vType,
          voucher_number: `${vType.slice(0, 2).toUpperCase()}-${String(n).padStart(6, "0")}`,
          date: dateStr,
          status: "draft",
          total_amount: amt,
          created_by: userId,
          created_at: createdIso,
          updated_at: createdIso,
        });

        vlBatch.push(
          {
            id: l1,
            company_id: companyId,
            voucher_id: vId,
            account_id: drAcc,
            debit: amt,
            credit: "0.00",
          },
          {
            id: l2,
            company_id: companyId,
            voucher_id: vId,
            account_id: crAcc,
            debit: "0.00",
            credit: amt,
          },
        );

        addBal(drAcc, decAmt, new Decimal(0));
        addBal(crAcc, new Decimal(0), decAmt);

        if (vType === "sales" && n % 2 === 0) {
          billBatch.push({
            id: randomUUID(),
            company_id: companyId,
            voucher_id: vId,
            voucher_line_id: l1,
            account_id: drAcc,
            bill_name: `INV-${String(n).padStart(6, "0")}`,
            bill_type: "new_ref",
            amount: amt,
            credit_period_days: 30,
          });
          taxBatch.push({
            id: randomUUID(),
            company_id: companyId,
            voucher_id: vId,
            ledger_name: "Output CGST @9%",
            tax_type: "cgst",
            rate: "9.00",
            taxable_value: amt,
            amount: decAmt.times("0.09").toFixed(2),
            is_deemed_positive: false,
          });
        }

        if (n % 5 === 0) {
          const itemId = itemIds[n % itemIds.length]!;
          stockBatch.push({
            id: randomUUID(),
            company_id: companyId,
            stock_item_id: itemId,
            godown_id: godownId,
            direction: vType === "purchase" ? "in" : "out",
            kind: "document",
            quantity: "2.0000",
            rate: new Decimal(amtNum / 2).toFixed(2),
            value: amt,
            occurred_on: dateStr,
            voucher_id: vId,
            idempotency_key: `perf100k-${n}`,
          });
        }
      }

      // Insert as draft, attach lines & child allocations, then flip status to posted
      // within a transaction so triggers validate true double-entry invariants.
      await client.begin(async (tx) => {
        await tx`INSERT INTO voucher ${tx(vBatch)}`;
        await tx`INSERT INTO voucher_line ${tx(vlBatch)}`;
        if (billBatch.length)
          await tx`INSERT INTO bill_allocation ${tx(billBatch)}`;
        if (taxBatch.length)
          await tx`INSERT INTO voucher_tax_line ${tx(taxBatch)}`;
        if (stockBatch.length)
          await tx`INSERT INTO stock_movement ${tx(stockBatch)}`;
        await tx`
          UPDATE voucher SET status = 'posted'
          WHERE id = ANY(${batchIds}::uuid[])
        `;
      });

      const done = batchStart + BATCH_SIZE;
      if (done % 10_000 === 0 || done === TOTAL_VOUCHERS) {
        console.log(
          `  Seeded ${done.toLocaleString()} / ${TOTAL_VOUCHERS.toLocaleString()} vouchers...`,
        );
      }
    }

    const balRows = [];
    for (const [accId, t] of balances.entries()) {
      balRows.push({
        company_id: companyId,
        account_id: accId,
        debit_total: t.dr.toFixed(2),
        credit_total: t.cr.toFixed(2),
        net_balance: t.dr.minus(t.cr).abs().toFixed(2),
        net_balance_type: t.dr.gte(t.cr) ? "Dr" : "Cr",
        updated_at: new Date().toISOString(),
      });
    }
    for (let i = 0; i < balRows.length; i += 500) {
      const chunk = balRows.slice(i, i + 500);
      await client`
        INSERT INTO account_balance ${client(chunk)}
        ON CONFLICT (company_id, account_id) DO UPDATE SET
          debit_total = EXCLUDED.debit_total,
          credit_total = EXCLUDED.credit_total,
          net_balance = EXCLUDED.net_balance,
          net_balance_type = EXCLUDED.net_balance_type,
          updated_at = NOW()
      `;
    }
    console.log(
      `Seeding completed in ${((performance.now() - seedStart) / 1000).toFixed(1)}s`,
    );
  }

  await client`ANALYZE voucher, voucher_line, account, account_balance, bill_allocation, voucher_tax_line, stock_movement, stock_item`;

  if (!heavyAccountId) {
    const [heavy] = await client`
      SELECT vl.account_id, count(*)::int AS cnt
      FROM voucher_line vl
      JOIN account a ON a.id = vl.account_id
      WHERE vl.company_id = ${companyId} AND a.is_party = true
      GROUP BY vl.account_id
      ORDER BY cnt DESC
      LIMIT 1
    `;
    heavyAccountId = heavy?.account_id as string | undefined;
  }

  const [{ cnt: actualVouchers }] = await client<{ cnt: number }[]>`
    SELECT count(*)::int AS cnt FROM voucher WHERE company_id = ${companyId}
  `;
  const [{ cnt: actualLines }] = await client<{ cnt: number }[]>`
    SELECT count(*)::int AS cnt FROM voucher_line WHERE company_id = ${companyId}
  `;

  console.log(
    `\nBenchmarking QA Perf Enterprise 100k (${actualVouchers.toLocaleString()} vouchers, ${actualLines.toLocaleString()} lines)...`,
  );

  const reports = createReportQueries();
  const stockValuation = createStockValuation();
  const scope = {
    companyId,
    userId,
    period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
  };

  const timings: TimingResult[] = [];

  timings.push(
    await measureLatency(
      "Voucher List (Paginated 50 rows)",
      "list",
      async () => {
        return client`
        SELECT v.id, v.voucher_number, v.date, v.voucher_type, v.total_amount, v.status
        FROM voucher v
        WHERE v.company_id = ${companyId}
        ORDER BY v.date DESC, v.created_at DESC
        LIMIT 50 OFFSET 0
      `;
      },
    ),
  );

  timings.push(
    await measureLatency("Global Party Search (ILIKE)", "list", async () => {
      return client`
        SELECT id, name, party_type
        FROM account
        WHERE company_id = ${companyId} AND is_party = true AND name ILIKE 'Cust 100k 05%'
        ORDER BY name
        LIMIT 20
      `;
    }),
  );

  timings.push(
    await measureLatency("Trial Balance (100k vouchers)", "report", () =>
      reports.getTrialBalance(scope),
    ),
  );
  timings.push(
    await measureLatency("Profit & Loss (100k vouchers)", "report", () =>
      reports.getProfitAndLoss(scope),
    ),
  );
  timings.push(
    await measureLatency("Balance Sheet (100k vouchers)", "report", () =>
      reports.getBalanceSheet(scope),
    ),
  );
  if (heavyAccountId) {
    timings.push(
      await measureLatency("Ledger Register (10k+ lines)", "report", () =>
        reports.getLedger(scope, heavyAccountId!),
      ),
    );
  }
  timings.push(
    await measureLatency("Stock Valuation (500 items)", "report", () =>
      stockValuation.listStockValues(scope),
    ),
  );
  timings.push(
    await measureLatency("Receivables Ageing (100k base)", "report", () =>
      reports.getReceivables(scope),
    ),
  );

  // Capture raw EXPLAIN (ANALYZE, BUFFERS) plans inside an explicit tenant setting
  const explains: ExplainCapture[] = [];
  const explainQueries: { name: string; sqlText: string }[] = [
    {
      name: "Voucher List Paginated (50)",
      sqlText: `SELECT v.id, v.voucher_number, v.date, v.voucher_type, v.total_amount, v.status
        FROM voucher v
        WHERE v.company_id = '${companyId}'::uuid
        ORDER BY v.date DESC, v.created_at DESC
        LIMIT 50 OFFSET 0`,
    },
    {
      name: "Trial Balance Ledger Aggregation",
      sqlText: `SELECT vl.account_id, COALESCE(SUM(vl.debit), 0) AS dr, COALESCE(SUM(vl.credit), 0) AS cr
        FROM voucher_line vl
        JOIN voucher v ON v.id = vl.voucher_id
        WHERE vl.company_id = '${companyId}'::uuid
          AND v.company_id = '${companyId}'::uuid
          AND v.status = 'posted'
          AND v.date >= '2026-04-01' AND v.date <= '2027-03-31'
        GROUP BY vl.account_id`,
    },
    {
      name: "Heavy Account Ledger (10k lines)",
      sqlText: `SELECT v.date, v.voucher_number, v.voucher_type, vl.debit, vl.credit
        FROM voucher_line vl
        JOIN voucher v ON v.id = vl.voucher_id
        WHERE vl.company_id = '${companyId}'::uuid
          AND vl.account_id = '${heavyAccountId}'::uuid
          AND v.status = 'posted'
          AND v.date >= '2026-04-01' AND v.date <= '2027-03-31'
        ORDER BY v.date, v.created_at, vl.id`,
    },
    {
      name: "Stock Valuation Aggregation",
      sqlText: `SELECT si.id, si.name, COALESCE(SUM(CASE WHEN sm.direction='in' THEN sm.quantity ELSE -sm.quantity END), 0) AS qty
        FROM stock_item si
        LEFT JOIN stock_movement sm ON sm.stock_item_id = si.id AND sm.company_id = si.company_id AND sm.occurred_on <= '2027-03-31'
        WHERE si.company_id = '${companyId}'::uuid
        GROUP BY si.id, si.name`,
    },
    {
      name: "Open Bill Allocations Lookup",
      sqlText: `SELECT ba.account_id, ba.bill_name, SUM(CASE WHEN ba.bill_type IN ('new_ref','advance','on_account') THEN ba.amount ELSE -ba.amount END) AS outstanding
        FROM bill_allocation ba
        JOIN voucher v ON v.id = ba.voucher_id
        WHERE ba.company_id = '${companyId}'::uuid AND v.status = 'posted'
        GROUP BY ba.account_id, ba.bill_name`,
    },
  ];

  for (const eq of explainQueries) {
    const rows = await client.unsafe(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) ${eq.sqlText}`,
    );
    const planLines = rows.map((r) =>
      String((r as Record<string, unknown>)["QUERY PLAN"] ?? ""),
    );
    const times = parseExplainTimes(planLines);
    explains.push({
      name: eq.name,
      planningTimeMs: times.planningTimeMs,
      executionTimeMs: times.executionTimeMs,
      planLines,
    });
  }

  console.table(timings);
  console.log("\n=== EXPLAIN (ANALYZE, BUFFERS) Execution Times ===");
  for (const ex of explains) {
    console.log(
      `  ${ex.name}: planning=${ex.planningTimeMs}ms, execution=${ex.executionTimeMs}ms`,
    );
  }

  const summary = {
    measuredAt: new Date().toISOString(),
    database: "hisab_qa",
    companyId,
    counts: { vouchers: actualVouchers, voucherLines: actualLines },
    timings,
    explains,
  };

  if (jsonOutArg) {
    const fullOut = resolve(ROOT, jsonOutArg);
    writeFileSync(fullOut, JSON.stringify(summary, null, 2));
    console.log(`\nSaved JSON report to ${jsonOutArg}`);
  }

  const failed = timings.filter((t) => !t.pass);
  await client.end();
  if (failed.length > 0 && args.includes("--strict")) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
