import { mkdirSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createSql } from "../packages/db/src/index";

function percentile(sortedMs: number[], p: number): number {
  if (sortedMs.length === 0) return 0;
  const idx = Math.min(
    sortedMs.length - 1,
    Math.ceil((p / 100) * sortedMs.length) - 1,
  );
  return Number(sortedMs[idx]!.toFixed(2));
}

async function timeQuery(
  iterations: number,
  run: () => Promise<unknown>,
): Promise<{ p50Ms: number; p95Ms: number; minMs: number; maxMs: number }> {
  const samples: number[] = [];
  for (let i = 0; i < iterations; i += 1) {
    const start = performance.now();
    await run();
    samples.push(performance.now() - start);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    minMs: Number(sorted[0]!.toFixed(2)),
    maxMs: Number(sorted[sorted.length - 1]!.toFixed(2)),
  };
}

async function main() {
  const sql = createSql();
  const companyId = randomUUID();
  const cashGroupId = randomUUID();
  const salesGroupId = randomUUID();
  const cashAccountId = randomUUID();
  const salesAccountId = randomUUID();
  const ownerUserId = `perf-bench-${randomUUID().slice(0, 8)}`;

  try {
    console.log(
      "Seeding 50,000 vouchers + 100,000 ledger lines in isolated tenant...",
    );
    const seedStart = performance.now();

    await sql`
      INSERT INTO company (id, legal_name, owner_user_id)
      VALUES (${companyId}::uuid, ${"__v8_perf_bench__"}, ${ownerUserId})
    `;

    await sql`
      INSERT INTO account_group (id, company_id, name, nature, is_predefined, is_primary)
      VALUES
        (${cashGroupId}::uuid, ${companyId}::uuid, 'Cash-in-hand', 'asset', true, true),
        (${salesGroupId}::uuid, ${companyId}::uuid, 'Sales Accounts', 'income', true, true)
    `;

    await sql`
      INSERT INTO account (id, company_id, account_group_id, name, is_predefined)
      VALUES
        (${cashAccountId}::uuid, ${companyId}::uuid, ${cashGroupId}::uuid, 'Cash Bench A/c', true),
        (${salesAccountId}::uuid, ${companyId}::uuid, ${salesGroupId}::uuid, 'Sales Bench A/c', true)
    `;

    // Seed as draft first, insert 100k lines, then promote to posted (respecting immutability trigger!)
    await sql`
      WITH generated_vouchers AS (
        INSERT INTO voucher (id, company_id, voucher_type, voucher_number, date, status, narration, created_by)
        SELECT
          gen_random_uuid(),
          ${companyId}::uuid,
          'sales',
          'BENCH/' || LPAD(g::text, 6, '0'),
          ('2026-04-01'::date + ((g % 360)::int)),
          'draft',
          'Synthetic benchmark voucher ' || g::text,
          ${ownerUserId}
        FROM generate_series(1, 50000) AS g
        RETURNING id
      )
      INSERT INTO voucher_line (id, company_id, voucher_id, account_id, debit, credit)
      SELECT gen_random_uuid(), ${companyId}::uuid, id, ${cashAccountId}::uuid, 100.00, 0.00
      FROM generated_vouchers
      UNION ALL
      SELECT gen_random_uuid(), ${companyId}::uuid, id, ${salesAccountId}::uuid, 0.00, 100.00
      FROM generated_vouchers
    `;

    await sql`
      UPDATE voucher
      SET status = 'posted'
      WHERE company_id = ${companyId}::uuid
    `;

    await sql`ANALYZE voucher`;
    await sql`ANALYZE voucher_line`;

    const seedMs = Math.round(performance.now() - seedStart);
    console.log(`Seeded 50,000 vouchers / 100,000 lines in ${seedMs} ms.`);

    // 1. Trial balance ledger aggregation
    const tbStats = await timeQuery(
      10,
      () =>
        sql`
        SELECT vl.account_id, SUM(vl.debit) AS debit, SUM(vl.credit) AS credit
        FROM voucher_line vl
        INNER JOIN voucher v ON v.id = vl.voucher_id
        WHERE vl.company_id = ${companyId}::uuid
          AND v.status = 'posted'
        GROUP BY vl.account_id
      `,
    );

    const tbExplainRows = await sql<{ "QUERY PLAN": string }[]>`
      EXPLAIN (ANALYZE, BUFFERS)
      SELECT vl.account_id, SUM(vl.debit) AS debit, SUM(vl.credit) AS credit
      FROM voucher_line vl
      INNER JOIN voucher v ON v.id = vl.voucher_id
      WHERE vl.company_id = ${companyId}::uuid
        AND v.status = 'posted'
      GROUP BY vl.account_id
    `;

    // 2. Dashboard monthly P&L / Sales summary
    const dashStats = await timeQuery(
      10,
      () =>
        sql`
        SELECT DATE_TRUNC('month', v.date) AS month,
               SUM(vl.credit - vl.debit) AS net_sales
        FROM voucher_line vl
        INNER JOIN voucher v ON v.id = vl.voucher_id
        WHERE vl.company_id = ${companyId}::uuid
          AND v.status = 'posted'
          AND vl.account_id = ${salesAccountId}::uuid
          AND v.date BETWEEN '2026-04-01'::date AND '2027-03-31'::date
        GROUP BY 1
        ORDER BY 1
      `,
    );

    const dashExplainRows = await sql<{ "QUERY PLAN": string }[]>`
      EXPLAIN (ANALYZE, BUFFERS)
      SELECT DATE_TRUNC('month', v.date) AS month,
             SUM(vl.credit - vl.debit) AS net_sales
      FROM voucher_line vl
      INNER JOIN voucher v ON v.id = vl.voucher_id
      WHERE vl.company_id = ${companyId}::uuid
        AND v.status = 'posted'
        AND vl.account_id = ${salesAccountId}::uuid
        AND v.date BETWEEN '2026-04-01'::date AND '2027-03-31'::date
      GROUP BY 1
      ORDER BY 1
    `;

    // 3. Keyset paginated voucher register (first 50)
    const registerStats = await timeQuery(
      10,
      () =>
        sql`
        SELECT id, voucher_number, voucher_type, date, status
        FROM voucher
        WHERE company_id = ${companyId}::uuid
          AND status = 'posted'
        ORDER BY date DESC, id DESC
        LIMIT 50
      `,
    );

    const registerExplainRows = await sql<{ "QUERY PLAN": string }[]>`
      EXPLAIN (ANALYZE, BUFFERS)
      SELECT id, voucher_number, voucher_type, date, status
      FROM voucher
      WHERE company_id = ${companyId}::uuid
        AND status = 'posted'
      ORDER BY date DESC, id DESC
      LIMIT 50
    `;

    mkdirSync("docs/v8", { recursive: true });
    const report = [
      "# Indisoftpro v8 — 100k Row Performance Benchmark",
      "",
      `- **Date**: ${new Date().toISOString()}`,
      `- **Dataset**: 50,000 posted \`voucher\` rows + 100,000 balanced \`voucher_line\` rows in an isolated benchmark tenant (\`__v8_perf_bench__\`), cleaned up immediately after measurement`,
      `- **Seed & Trigger Promotion Time**: ${seedMs} ms`,
      `- **Query Iterations**: 10 runs per query after \`ANALYZE\``,
      "",
      "## Measured Query Latencies (PostgreSQL)",
      "",
      "| Workload | Min (ms) | p50 (ms) | p95 (ms) | Max (ms) |",
      "|---|---:|---:|---:|---:|",
      `| Trial Balance Aggregation (100k lines) | ${tbStats.minMs} | ${tbStats.p50Ms} | ${tbStats.p95Ms} | ${tbStats.maxMs} |`,
      `| Dashboard Monthly Revenue Trend (100k lines) | ${dashStats.minMs} | ${dashStats.p50Ms} | ${dashStats.p95Ms} | ${dashStats.maxMs} |`,
      `| Paginated Voucher Register (50 of 50k vouchers) | ${registerStats.minMs} | ${registerStats.p50Ms} | ${registerStats.p95Ms} | ${registerStats.maxMs} |`,
      "",
      "## EXPLAIN (ANALYZE, BUFFERS) Plans",
      "",
      "### 1. Trial Balance Aggregation",
      "```",
      ...tbExplainRows.map((r) => r["QUERY PLAN"]),
      "```",
      "",
      "### 2. Dashboard Monthly Revenue Trend",
      "```",
      ...dashExplainRows.map((r) => r["QUERY PLAN"]),
      "```",
      "",
      "### 3. Paginated Voucher Register",
      "```",
      ...registerExplainRows.map((r) => r["QUERY PLAN"]),
      "```",
      "",
      "## Notes",
      "- All queries executed sequentially against local PostgreSQL 17 with RLS-enabled tables.",
      "- Cache-aside Redis support (`packages/services/src/cache.ts`) bypasses gracefully when `UPSTASH_REDIS_REST_URL` is absent.",
      "",
    ].join("\n");

    writeFileSync("docs/v8/PERF.md", report, "utf8");
    console.log("Wrote docs/v8/PERF.md");
    console.log(
      `TB p95=${tbStats.p95Ms}ms, Dash p95=${dashStats.p95Ms}ms, Register p95=${registerStats.p95Ms}ms`,
    );
  } finally {
    // Cleanup temporary synthetic tenant cleanly (temporarily disable trigger only for the synthetic benchmark tenant deletion)
    await sql.begin(async (tx) => {
      await tx.unsafe(
        "ALTER TABLE voucher_line DISABLE TRIGGER trg_protect_posted_voucher_line",
      );
      await tx.unsafe(
        "ALTER TABLE voucher DISABLE TRIGGER trg_protect_posted_voucher",
      );
      await tx`DELETE FROM voucher_line WHERE company_id = ${companyId}::uuid`;
      await tx`DELETE FROM voucher WHERE company_id = ${companyId}::uuid`;
      await tx`DELETE FROM account WHERE company_id = ${companyId}::uuid`;
      await tx`DELETE FROM account_group WHERE company_id = ${companyId}::uuid`;
      await tx`DELETE FROM company WHERE id = ${companyId}::uuid`;
      await tx.unsafe(
        "ALTER TABLE voucher_line ENABLE TRIGGER trg_protect_posted_voucher_line",
      );
      await tx.unsafe(
        "ALTER TABLE voucher ENABLE TRIGGER trg_protect_posted_voucher",
      );
    });
    console.log("Cleaned up temporary benchmark tenant.");
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
