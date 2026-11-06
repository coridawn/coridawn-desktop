import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, validateDbTarget, withTenantTx } from "@indisoftpro/db";

const url = process.env.DATABASE_URL;
const owner = createSql(url);
/** The app role is NOSUPERUSER / NOBYPASSRLS, so RLS really applies here. */
const appRole = createSql(appRoleUrl());
const stamp = Date.now();
const tenant = `ai-tenancy-${stamp}`;

const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };
let mine: ReportScope;
let theirs: ReportScope;
let theirChat = "";
let theirMessage = "";
let theirReport = "";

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
  return created[0]!.id;
}

async function countUnder(
  context: ReportScope,
  query: (target: string) => ReturnType<typeof sql>,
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

const COUNTS = {
  ai_chat: (target: string) =>
    sql`SELECT COUNT(*)::text AS n FROM ai_chat WHERE company_id = ${target}::uuid`,
  ai_message: (target: string) =>
    sql`SELECT COUNT(*)::text AS n FROM ai_message WHERE company_id = ${target}::uuid`,
  ai_tool_call: (target: string) =>
    sql`SELECT COUNT(*)::text AS n FROM ai_tool_call WHERE company_id = ${target}::uuid`,
  ai_report: (target: string) =>
    sql`SELECT COUNT(*)::text AS n FROM ai_report WHERE company_id = ${target}::uuid`,
  ai_report_block: (target: string) =>
    sql`SELECT COUNT(*)::text AS n FROM ai_report_block WHERE company_id = ${target}::uuid`,
  ai_glossary: (target: string) =>
    sql`SELECT COUNT(*)::text AS n FROM ai_glossary WHERE company_id = ${target}::uuid`,
  ai_config: (target: string) =>
    sql`SELECT COUNT(*)::text AS n FROM ai_config WHERE company_id = ${target}::uuid`,
};

beforeAll(async () => {
  mine = {
    companyId: await newCompany("AI Tenancy Home"),
    userId: tenant,
    period,
  };
  theirs = {
    companyId: await newCompany("AI Tenancy Other"),
    userId: tenant,
    period,
  };

  const chat = (await owner`
    INSERT INTO ai_chat (company_id, user_id, title)
    VALUES (${theirs.companyId}::uuid, ${tenant}, 'Their chat')
    RETURNING id`) as { id: string }[];
  theirChat = chat[0]!.id;
  const message = (await owner`
    INSERT INTO ai_message (company_id, user_id, chat_id, role, content)
    VALUES (${theirs.companyId}::uuid, ${tenant}, ${theirChat}::uuid, 'user', 'Their question')
    RETURNING id`) as { id: string }[];
  theirMessage = message[0]!.id;
  await owner`
    INSERT INTO ai_tool_call (company_id, user_id, message_id, tool, input, status)
    VALUES (${theirs.companyId}::uuid, ${tenant}, ${theirMessage}::uuid, 'get_summary',
            '{}'::jsonb, 'ok')`;
  const report = (await owner`
    INSERT INTO ai_report (company_id, user_id, name, period_from, period_to)
    VALUES (${theirs.companyId}::uuid, ${tenant}, 'Their report',
            DATE '2026-04-01', DATE '2026-04-30')
    RETURNING id`) as { id: string }[];
  theirReport = report[0]!.id;
  await owner`
    INSERT INTO ai_report_block (company_id, report_id, position, kind, text)
    VALUES (${theirs.companyId}::uuid, ${theirReport}::uuid, 0, 'heading', 'Heading')`;
  await owner`
    INSERT INTO ai_glossary (company_id, kind, term, label, target_id, created_by)
    VALUES (${theirs.companyId}::uuid, 'party', ${`their-alias-${stamp}`}, 'Their party',
            gen_random_uuid(), ${tenant})`;
  await owner`
    INSERT INTO ai_config (company_id, hosted_enabled)
    VALUES (${theirs.companyId}::uuid, true)`;
});

describe("cross-company denial on the assistant tables", () => {
  it("hides and refuses another company's rows on every assistant table", async () => {
    for (const table of Object.keys(COUNTS)) {
      const read = COUNTS[table]!;
      await expect(countUnder(theirs, read, theirs.companyId)).resolves.toBe(
        "1",
      );
      await expect(countUnder(mine, read, theirs.companyId)).resolves.toBe("0");
    }

    const foreign = theirs.companyId;
    const writes = [
      sql`INSERT INTO ai_chat (company_id, user_id, title)
          VALUES (${foreign}::uuid, ${tenant}, 'Crossed the line')`,
      sql`INSERT INTO ai_message (company_id, user_id, chat_id, role, content)
          VALUES (${foreign}::uuid, ${tenant}, ${theirChat}::uuid, 'user', 'Crossed')`,
      sql`INSERT INTO ai_tool_call (company_id, user_id, message_id, tool, input, status)
          VALUES (${foreign}::uuid, ${tenant}, ${theirMessage}::uuid, 'get_summary',
                  '{}'::jsonb, 'ok')`,
      sql`INSERT INTO ai_report (company_id, user_id, name, period_from, period_to)
          VALUES (${foreign}::uuid, ${tenant}, 'Crossed',
                  DATE '2026-04-01', DATE '2026-04-30')`,
      sql`INSERT INTO ai_report_block (company_id, report_id, position, kind, text)
          VALUES (${foreign}::uuid, ${theirReport}::uuid, 99, 'text', 'Crossed')`,
      sql`INSERT INTO ai_glossary (company_id, kind, term, label, target_id, created_by)
          VALUES (${foreign}::uuid, 'party', ${`crossed-${stamp}`}, 'Crossed',
                  gen_random_uuid(), ${tenant})`,
      sql`INSERT INTO ai_config (company_id, hosted_enabled)
          VALUES (${foreign}::uuid, true)
          ON CONFLICT (company_id) DO UPDATE SET hosted_enabled = true`,
    ];
    for (const statement of writes) {
      expect(await reasonOfRejected(statement)).toMatch(/row-level security/);
    }
  });
});

/** Drizzle wraps the server error, so the policy refusal lives on `cause`. */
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
