import { createSql, withTenantTx } from "../packages/db/src/index";
import { verifyBooksHealth } from "../packages/kernel/src/index";

async function main() {
  const args = process.argv.slice(2);
  const targetCompanyId = args.find((a) => !a.startsWith("-")) ?? null;
  const sql = createSql();

  const companies = (await sql`
    SELECT id::text AS id, legal_name, owner_user_id
    FROM company
    ${targetCompanyId ? sql`WHERE id = ${targetCompanyId}::uuid` : sql``}
    ORDER BY created_at ASC
  `) as Array<{ id: string; legal_name: string; owner_user_id: string }>;

  if (companies.length === 0) {
    console.log("No companies found to verify.");
    await sql.end();
    return;
  }

  let unhealthyCount = 0;
  for (const co of companies) {
    const report = await withTenantTx(sql, co.id, co.owner_user_id, (tx) =>
      verifyBooksHealth(tx, co.id),
    );
    const status = report.healthy ? "PASS" : "FAIL";
    console.log(
      `[${status}] ${co.legal_name} (${co.id.slice(0, 8)}): vouchers=${report.postedVoucherCount} Dr=${report.totalDebit} Cr=${report.totalCredit} openingDrift=${report.openingImbalance} drifts=${report.projectionDrifts.length} unbalanced=${report.unbalancedVoucherIds.length} dups=${report.duplicateNumbers.length}`,
    );
    if (!report.healthy) {
      unhealthyCount += 1;
      console.error(JSON.stringify(report, null, 2));
    }
  }

  await sql.end();
  if (unhealthyCount > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
