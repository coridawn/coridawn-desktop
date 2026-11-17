import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import {
  createSql,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@indisoftpro/db";

const url = process.env.DATABASE_URL;
const owner = createSql(url);
const appRole = createSql(appRoleUrl());
const stamp = Date.now();
const tenant = `lane-f-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

let mine: ReportScope;
let theirs: ReportScope;

function appRoleUrl(): string {
  validateDbTarget(url);
  const { hostname, port, pathname } = new URL(url!);
  return `postgres://app:app@${hostname}:${port}${pathname}`;
}

async function newCompany(name: string): Promise<string> {
  const created = (await owner`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`${name} ${stamp}`}, ${tenant}, '2026-04-01', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  const id = created[0]!.id;
  await withTenantTx(owner, id, tenant, (tx) =>
    seedCompanyMasters({ tx, companyId: id }),
  );
  return id;
}

const COUNTS: Record<string, (company: string) => ReturnType<typeof sql>> = {
  scheduled_job: (c) =>
    sql`SELECT COUNT(*)::text AS n FROM scheduled_job WHERE company_id = ${c}::uuid`,
  job_run: (c) =>
    sql`SELECT COUNT(*)::text AS n FROM job_run WHERE company_id = ${c}::uuid`,
  reminder_rule: (c) =>
    sql`SELECT COUNT(*)::text AS n FROM reminder_rule WHERE company_id = ${c}::uuid`,
  notification: (c) =>
    sql`SELECT COUNT(*)::text AS n FROM notification WHERE company_id = ${c}::uuid`,
  message_template: (c) =>
    sql`SELECT COUNT(*)::text AS n FROM message_template WHERE company_id = ${c}::uuid`,
  bank_account: (c) =>
    sql`SELECT COUNT(*)::text AS n FROM bank_account WHERE company_id = ${c}::uuid`,
  bank_column_mapping: (c) =>
    sql`SELECT COUNT(*)::text AS n FROM bank_column_mapping WHERE company_id = ${c}::uuid`,
  bank_statement_row: (c) =>
    sql`SELECT COUNT(*)::text AS n FROM bank_statement_row WHERE company_id = ${c}::uuid`,
  bank_rule: (c) =>
    sql`SELECT COUNT(*)::text AS n FROM bank_rule WHERE company_id = ${c}::uuid`,
  bank_match: (c) =>
    sql`SELECT COUNT(*)::text AS n FROM bank_match WHERE company_id = ${c}::uuid`,
};

async function countUnder(
  context: ReportScope,
  query: (company: string) => ReturnType<typeof sql>,
  target: string,
): Promise<string> {
  return withTenantTx(
    appRole,
    context.companyId,
    context.userId,
    async (tx) => {
      const rows = await tx.execute<{ n: string }>(query(target));
      return rows[0]!.n;
    },
  );
}

beforeAll(async () => {
  mine = {
    companyId: await newCompany("Automation Tenancy Home"),
    userId: tenant,
    period,
  };
  theirs = {
    companyId: await newCompany("Automation Tenancy Other"),
    userId: tenant,
    period,
  };
  const company = theirs.companyId;
  const accounts = (await owner`
    SELECT id FROM account
    WHERE company_id = ${company}::uuid
    ORDER BY name LIMIT 2`) as { id: string }[];
  const accountId = accounts[0]!.id;
  const contraAccountId = accounts[1]?.id ?? accountId;
  const voucher = (await owner`
    INSERT INTO voucher (company_id, voucher_type, voucher_number, date, status,
                         total_amount, created_by)
    VALUES (${company}::uuid, 'sales', ${`TEN-${stamp}`}, DATE '2026-04-10',
            'draft', 100.00, ${tenant})
    RETURNING id`) as { id: string }[];
  await owner`
    INSERT INTO voucher_line (company_id, voucher_id, account_id, debit, credit)
    VALUES
      (${company}::uuid, ${voucher[0]!.id}::uuid, ${accountId}::uuid, 100.00, 0.00),
      (${company}::uuid, ${voucher[0]!.id}::uuid, ${contraAccountId}::uuid, 0.00, 100.00)`;
  await owner`
    UPDATE voucher SET status = 'posted' WHERE id = ${voucher[0]!.id}::uuid`;
  const job = (await owner`
    INSERT INTO scheduled_job (company_id, name, kind, schedule, template,
                               next_run_at, created_by)
    VALUES (${company}::uuid, 'Their job', 'recurring_entry',
            '{"frequency":"daily"}'::jsonb, '{}'::jsonb, NOW(), ${tenant})
    RETURNING id`) as { id: string }[];
  const bank = (await owner`
    INSERT INTO bank_account (company_id, name, ledger_account_id)
    VALUES (${company}::uuid, 'Their bank', ${accountId}::uuid)
    RETURNING id`) as { id: string }[];
  const row = (await owner`
    INSERT INTO bank_statement_row (company_id, bank_account_id, txn_date,
                                    description, credit, row_hash)
    VALUES (${company}::uuid, ${bank[0]!.id}::uuid, DATE '2026-04-10',
            'Their line', 100.00, ${`hash-${stamp}`})
    RETURNING id`) as { id: string }[];

  await owner`INSERT INTO job_run (company_id, job_id, due_on, status, dedupe_key)
    VALUES (${company}::uuid, ${job[0]!.id}::uuid, DATE '2026-04-10', 'success',
            ${`their-run-${stamp}`})`;
  await owner`INSERT INTO reminder_rule (company_id, name, days_after_due, body, created_by)
    VALUES (${company}::uuid, 'Their rule', 7, 'Pay up', ${tenant})`;
  await owner`INSERT INTO notification (company_id, kind, title, dedupe_key)
    VALUES (${company}::uuid, 'test', 'Their notice', ${`their-${stamp}`})`;
  await owner`INSERT INTO message_template (company_id, name, body)
    VALUES (${company}::uuid, 'Their template', 'Hello')`;
  await owner`INSERT INTO bank_column_mapping (bank_account_id, company_id, mapping)
    VALUES (${bank[0]!.id}::uuid, ${company}::uuid, '{"date":"Date"}'::jsonb)`;
  await owner`INSERT INTO bank_rule (company_id, pattern, account_id, created_by)
    VALUES (${company}::uuid, 'UPI', ${accountId}::uuid, ${tenant})`;
  await owner`INSERT INTO bank_match (company_id, row_id, voucher_id, reason, state, created_by)
    VALUES (${company}::uuid, ${row[0]!.id}::uuid, ${voucher[0]!.id}::uuid,
            'test', 'confirmed', ${tenant})`;
});

afterAll(async () => {
  if (mine?.companyId) {
    await owner`DELETE FROM company WHERE id = ${mine.companyId}::uuid`;
  }
  if (theirs?.companyId) {
    await owner`DELETE FROM company WHERE id = ${theirs.companyId}::uuid`;
  }
  await owner.end();
  await appRole.end();
});

describe("cross-company denial on the Lane F tables", () => {
  it("hides and refuses another company's rows on every new table", async () => {
    for (const table of Object.keys(COUNTS)) {
      const read = COUNTS[table]!;
      await expect(countUnder(theirs, read, theirs.companyId)).resolves.toBe(
        "1",
      );
      await expect(countUnder(mine, read, theirs.companyId)).resolves.toBe("0");
    }

    const foreign = theirs.companyId;
    const writes = [
      sql`INSERT INTO scheduled_job (company_id, name, kind, schedule, template,
            next_run_at, created_by)
          VALUES (${foreign}::uuid, 'Crossed', 'recurring_entry', '{}'::jsonb,
                  '{}'::jsonb, NOW(), ${tenant})`,
      sql`INSERT INTO notification (company_id, kind, title, dedupe_key)
          VALUES (${foreign}::uuid, 'test', 'Crossed', ${`crossed-${stamp}`})`,
      sql`INSERT INTO reminder_rule (company_id, name, body, created_by)
          VALUES (${foreign}::uuid, 'Crossed', 'Body', ${tenant})`,
      sql`INSERT INTO bank_account (company_id, name)
          VALUES (${foreign}::uuid, 'Crossed bank')`,
      sql`INSERT INTO message_template (company_id, name, body)
          VALUES (${foreign}::uuid, 'Crossed template', 'Body')`,
    ];
    for (const statement of writes) {
      expect(await reasonOfRejected(statement)).toMatch(/row-level security/);
    }
  });
});

async function reasonOfRejected(
  statement: ReturnType<typeof sql>,
): Promise<string> {
  try {
    await withTenantTx(appRole, mine.companyId, mine.userId, (tx) =>
      tx.execute(statement),
    );
  } catch (error) {
    const cause = (error as { cause?: Error }).cause;
    return cause?.message ?? String(error);
  }
  throw new Error("Expected the foreign write to be refused.");
}
