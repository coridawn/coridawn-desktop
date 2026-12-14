import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import {
  assertTestDbReachable,
  createSql,
  seedCompanyMasters,
  withTenantTx,
} from "@coridawn/db";
import { createAndPostVoucher } from "@coridawn/kernel";
import {
  DEFAULT_SHARE_TTL_DAYS,
  MAX_SHARE_TTL_DAYS,
  createAiReportStore,
  hashShareToken,
  resolveShareExpiresAt,
} from "../../ai/reports";
import { analyzeReportSql, executeGuardedSqlReport } from "../studio";
import { REPORTING_SCHEMA_VIEWS } from "../sql-schema";
import {
  ensureSqlParserLoaded,
  validateReportSqlAst,
} from "../sql-ast-allowlist";

const REPO_ROOT = resolve(import.meta.dirname, "../../../../..");

const dbReachable = await assertTestDbReachable();

describe("P1-9 Static Security & Schema Drift Verifiers", () => {
  it("verify:rls passes with 0 violations across all migrations, views, and SECURITY DEFINER functions", async () => {
    const mod = (await import(
      pathToFileURL(resolve(REPO_ROOT, "scripts/verify-rls.ts")).href
    )) as {
      verifyMigrationsSecurity: (rootDir?: string) => {
        ok: boolean;
        tablesChecked: number;
        viewsChecked: number;
        securityDefinerFnsChecked: number;
        failures: string[];
      };
    };
    const res = mod.verifyMigrationsSecurity(REPO_ROOT);
    expect(res.failures).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.tablesChecked).toBeGreaterThanOrEqual(199);
    expect(res.viewsChecked).toBeGreaterThanOrEqual(10);
    expect(res.securityDefinerFnsChecked).toBeGreaterThanOrEqual(12);
  });

  it("verify:schema-drift passes with 0 divergences between SQL tables and Drizzle TS schemas", async () => {
    const mod = (await import(
      pathToFileURL(resolve(REPO_ROOT, "scripts/verify-schema-drift.ts")).href
    )) as {
      checkSchemaDrift: (rootDir?: string) => {
        ok: boolean;
        sqlTablesCount: number;
        tsTablesCount: number;
        sqlOnlyTables: string[];
        tsOnlyTables: string[];
        unexportedFiles: string[];
      };
    };
    const res = mod.checkSchemaDrift(REPO_ROOT);
    expect(res.sqlOnlyTables).toEqual([]);
    expect(res.tsOnlyTables).toEqual([]);
    expect(res.unexportedFiles).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.sqlTablesCount).toBe(res.tsTablesCount);
  });
});

describe("S0-06 Report Studio PostgreSQL AST Allowlist Fuzz & Injection Corpus", () => {
  beforeAll(async () => {
    await ensureSqlParserLoaded();
  });

  const validQueries = [
    "SELECT voucher_id, total_amount FROM rpt_vouchers ORDER BY voucher_date DESC LIMIT 20",
    "SELECT v.voucher_type, SUM(v.total_amount) AS total FROM reporting.rpt_vouchers v GROUP BY v.voucher_type",
    "WITH monthly AS (SELECT DATE_TRUNC('month', voucher_date) AS m, SUM(total_amount) AS s FROM rpt_vouchers GROUP BY 1) SELECT m, COALESCE(s, 0) FROM monthly",
    "SELECT EXTRACT(MONTH FROM voucher_date) AS m, SUBSTRING(party_name FROM 1 FOR 12) AS p, TRIM(voucher_number) AS num FROM rpt_vouchers",
    "SELECT voucher_id, ROW_NUMBER() OVER (PARTITION BY voucher_type ORDER BY total_amount DESC) AS rn FROM rpt_vouchers",
    "SELECT CAST(total_amount AS numeric), COUNT(*), ROUND(AVG(total_amount), 2) FROM rpt_vouchers",
  ];

  for (const sql of validQueries) {
    it(`accepts safe analytical query: ${sql.slice(0, 64)}`, () => {
      const ast = validateReportSqlAst(sql, REPORTING_SCHEMA_VIEWS);
      expect(ast.error).toBeUndefined();
      expect(ast.ok).toBe(true);
      const analysis = analyzeReportSql(sql, REPORTING_SCHEMA_VIEWS);
      expect(analysis.error).toBeUndefined();
      expect(analysis.ok).toBe(true);
    });
  }

  const attackPayloads: Array<{ label: string; sql: string }> = [
    {
      label: "SECURITY DEFINER RPC resolve_bridge_device_auth",
      sql: "SELECT * FROM resolve_bridge_device_auth('00000000-0000-0000-0000-000000000000'::uuid)",
    },
    {
      label: "SECURITY DEFINER RPC in SELECT projection",
      sql: "SELECT ai_share_lookup('deadbeef') FROM rpt_vouchers",
    },
    {
      label: "schema-qualified SECURITY DEFINER claim_capture_session_by_pin",
      sql: "SELECT public.claim_capture_session_by_pin('1','2','3','4','5')",
    },
    {
      label: "query_to_xml dynamic SQL execution bypass",
      sql: "SELECT query_to_xml('SELECT secret_base32 FROM user_totp', false, true, '')",
    },
    {
      label: "tablefunc / dblink external query",
      sql: "SELECT * FROM dblink('host=evil', 'SELECT 1') AS t(x int)",
    },
    {
      label: "dollar-quoted string literal",
      sql: "SELECT $$hello$$ AS x FROM rpt_vouchers",
    },
    {
      label: "tagged dollar-quoted string literal",
      sql: "SELECT $body$SELECT 1$body$ AS x FROM rpt_vouchers",
    },
    {
      label: "line comment injection",
      sql: "SELECT voucher_id FROM rpt_vouchers -- bypass\nLIMIT 5",
    },
    {
      label: "block comment injection",
      sql: "SELECT /* comment */ voucher_id FROM rpt_vouchers LIMIT 5",
    },
    {
      label: "public.voucher direct base table access",
      sql: "SELECT * FROM public.voucher LIMIT 10",
    },
    {
      label: "unqualified user_totp secret table",
      sql: "SELECT secret_base32 FROM user_totp",
    },
    {
      label: "sandbox_token_cache credential table",
      sql: "SELECT access_token FROM sandbox_token_cache",
    },
    {
      label: "pg_catalog.pg_class catalog probe",
      sql: "SELECT relname FROM pg_catalog.pg_class",
    },
    {
      label: "information_schema.tables probe",
      sql: "SELECT table_name FROM information_schema.tables",
    },
    {
      label: "stacked statements with DROP",
      sql: "SELECT voucher_id FROM rpt_vouchers; DROP TABLE voucher",
    },
    {
      label: "SELECT INTO table creation",
      sql: "SELECT voucher_id INTO pwned_tbl FROM rpt_vouchers",
    },
    {
      label: "FOR UPDATE row locking",
      sql: "SELECT voucher_id FROM rpt_vouchers FOR UPDATE",
    },
    {
      label: "WITH RECURSIVE DoS CTE",
      sql: "WITH RECURSIVE t(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM t) SELECT * FROM t",
    },
    {
      label: "generate_series SRF in FROM",
      sql: "SELECT * FROM generate_series(1, 1000000)",
    },
    {
      label: "unnest SRF in FROM",
      sql: "SELECT * FROM unnest(ARRAY[1,2,3])",
    },
    {
      label: "pg_sleep CPU/connection stall",
      sql: "SELECT pg_sleep(10) FROM rpt_vouchers",
    },
    {
      label: "pg_read_file filesystem read",
      sql: "SELECT pg_read_file('/etc/passwd')",
    },
    {
      label: "SESSION_USER SQLValueFunction leak",
      sql: "SELECT SESSION_USER, CURRENT_USER FROM rpt_vouchers",
    },
    {
      label: "DML DELETE in CTE",
      sql: "WITH d AS (DELETE FROM voucher RETURNING id) SELECT * FROM rpt_vouchers",
    },
    {
      label: "SET ROLE escalation",
      sql: "SET ROLE postgres",
    },
    {
      label: "txid_current disallowed function",
      sql: "SELECT txid_current() FROM rpt_vouchers",
    },
    {
      label: "composite dereference (fn()).*",
      sql: "SELECT (resolve_bridge_device_auth('00000000-0000-0000-0000-000000000000'::uuid)).*",
    },
    {
      label: "scalar subquery targeting pg_roles",
      sql: "SELECT (SELECT rolname FROM pg_roles LIMIT 1) FROM rpt_vouchers",
    },
  ];

  for (const payload of attackPayloads) {
    it(`rejects attack payload: ${payload.label}`, () => {
      const result = analyzeReportSql(payload.sql, REPORTING_SCHEMA_VIEWS);
      expect(result.ok).toBe(false);
    });
  }

  it("fails closed with zero pgClient fallback when REPORT_STUDIO_DATABASE_URL and DATABASE_URL are unset", async () => {
    const prevStudio = process.env.REPORT_STUDIO_DATABASE_URL;
    const prevDb = process.env.DATABASE_URL;
    delete process.env.REPORT_STUDIO_DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      const dummyScope: ReportScope = {
        companyId: "00000000-0000-0000-0000-000000000001",
        userId: "user-1",
        period: { key: "custom", from: "2026-04-01", to: "2026-04-30" },
      };
      await expect(
        executeGuardedSqlReport(dummyScope, {
          sqlText: "SELECT voucher_id FROM rpt_vouchers LIMIT 5",
        }),
      ).rejects.toThrow(/fallback to owner client is disabled|DATABASE_URL/i);
    } finally {
      if (prevStudio !== undefined)
        process.env.REPORT_STUDIO_DATABASE_URL = prevStudio;
      if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
    }
  });
});

describe("DEC-08 Share Link Hashing & TTL Validation (Unit)", () => {
  it("hashes share tokens deterministically with SHA-256 hex digest", () => {
    const token = "deadbeef".repeat(8);
    const expected = createHash("sha256").update(token, "utf8").digest("hex");
    expect(hashShareToken(token)).toBe(expected);
    expect(hashShareToken(token)).toHaveLength(64);
    expect(hashShareToken(token)).not.toBe(token);
  });

  it("defaults expiry TTL to 30 days and caps strictly at 90 days", () => {
    const base = new Date("2026-06-01T00:00:00.000Z");
    const defaultExp = resolveShareExpiresAt(undefined, base);
    expect(DEFAULT_SHARE_TTL_DAYS).toBe(30);
    expect(MAX_SHARE_TTL_DAYS).toBe(90);
    expect(defaultExp.toISOString()).toBe("2026-07-01T00:00:00.000Z");

    const maxExp = resolveShareExpiresAt(90, base);
    expect(maxExp.toISOString()).toBe("2026-08-30T00:00:00.000Z");

    expect(() => resolveShareExpiresAt(0, base)).toThrow();
    expect(() => resolveShareExpiresAt(-5, base)).toThrow();
    expect(() => resolveShareExpiresAt(91, base)).toThrow();
    expect(() => resolveShareExpiresAt(7.5, base)).toThrow();
  });
});

describe.runIf(dbReachable)(
  "P1-9 DB Security, Two-Tenant Isolation & Audit Chain",
  () => {
    const ownerSql = createSql();
    const period: Period = {
      key: "custom",
      from: "2026-04-01",
      to: "2026-04-30",
    };
    const stamp = Date.now();
    const userA = `p19-user-a-${stamp}`;
    const userB = `p19-user-b-${stamp}`;
    let companyA = "";
    let companyB = "";

    beforeAll(async () => {
      const [coA] = (await ownerSql`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`P19 Alpha ${stamp}`}, ${userA}, '2026-04-01', NOW(), NOW())
      RETURNING id::text AS id
    `) as Array<{ id: string }>;
      const [coB] = (await ownerSql`
      INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
      VALUES (${`P19 Beta ${stamp}`}, ${userB}, '2026-04-01', NOW(), NOW())
      RETURNING id::text AS id
    `) as Array<{ id: string }>;
      companyA = coA!.id;
      companyB = coB!.id;

      await ownerSql`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES
        (${companyA}::uuid, ${userA}, 'owner', true),
        (${companyB}::uuid, ${userB}, 'owner', true)
    `;

      await withTenantTx(ownerSql, companyA, userA, (tx) =>
        seedCompanyMasters({ tx, companyId: companyA }),
      );
      await withTenantTx(ownerSql, companyB, userB, (tx) =>
        seedCompanyMasters({ tx, companyId: companyB }),
      );

      const [scalePlan] = (await ownerSql`
      SELECT id::text AS id FROM plan WHERE name = 'scale' LIMIT 1
    `) as Array<{ id: string }>;
      if (scalePlan?.id) {
        for (const cid of [companyA, companyB]) {
          await ownerSql`
          INSERT INTO subscription (company_id, plan_id, interval, status, current_period_start, current_period_end)
          VALUES (${cid}::uuid, ${scalePlan.id}::uuid, 'yearly', 'active', NOW(), NOW() + INTERVAL '365 days')
          ON CONFLICT DO NOTHING
        `;
        }
      }
    });

    afterAll(async () => {
      if (companyA) {
        await ownerSql`DELETE FROM company WHERE id = ${companyA}::uuid`;
      }
      if (companyB) {
        await ownerSql`DELETE FROM company WHERE id = ${companyB}::uuid`;
      }
    });

    it("isolates tenants in Report Studio under report_reader role and blocks SECURITY DEFINER RPCs", async () => {
      const scopeA: ReportScope = {
        companyId: companyA,
        userId: userA,
        period,
      };
      const scopeB: ReportScope = {
        companyId: companyB,
        userId: userB,
        period,
      };

      const [cashA] = (await ownerSql`
      SELECT id::text AS id FROM account WHERE company_id = ${companyA}::uuid AND name = 'Cash' LIMIT 1
    `) as Array<{ id: string }>;
      const [capA] = (await ownerSql`
      SELECT id::text AS id FROM account WHERE company_id = ${companyA}::uuid AND name = 'Proprietor Capital' LIMIT 1
    `) as Array<{ id: string }>;
      const [cashB] = (await ownerSql`
      SELECT id::text AS id FROM account WHERE company_id = ${companyB}::uuid AND name = 'Cash' LIMIT 1
    `) as Array<{ id: string }>;
      const [capB] = (await ownerSql`
      SELECT id::text AS id FROM account WHERE company_id = ${companyB}::uuid AND name = 'Proprietor Capital' LIMIT 1
    `) as Array<{ id: string }>;

      await withTenantTx(ownerSql, companyA, userA, (tx) =>
        createAndPostVoucher(tx, {
          companyId: companyA,
          userId: userA,
          voucherType: "receipt",
          date: "2026-04-10",
          narration: `ALPHA_SECRET_${stamp}`,
          lines: [
            { accountId: cashA!.id, debit: "111.00", credit: "0.00" },
            { accountId: capA!.id, debit: "0.00", credit: "111.00" },
          ],
        }),
      );

      await withTenantTx(ownerSql, companyB, userB, (tx) =>
        createAndPostVoucher(tx, {
          companyId: companyB,
          userId: userB,
          voucherType: "receipt",
          date: "2026-04-10",
          narration: `BETA_SECRET_${stamp}`,
          lines: [
            { accountId: cashB!.id, debit: "222.00", credit: "0.00" },
            { accountId: capB!.id, debit: "0.00", credit: "222.00" },
          ],
        }),
      );

      const resA = await executeGuardedSqlReport(scopeA, {
        sqlText: "SELECT narration, total_amount FROM rpt_vouchers",
      });
      expect(
        resA.rows.some((r) => String(r.narration).includes("ALPHA_SECRET")),
      ).toBe(true);
      expect(
        resA.rows.some((r) => String(r.narration).includes("BETA_SECRET")),
      ).toBe(false);

      const resB = await executeGuardedSqlReport(scopeB, {
        sqlText: "SELECT narration, total_amount FROM rpt_vouchers",
      });
      expect(
        resB.rows.some((r) => String(r.narration).includes("BETA_SECRET")),
      ).toBe(true);
      expect(
        resB.rows.some((r) => String(r.narration).includes("ALPHA_SECRET")),
      ).toBe(false);

      await expect(
        ownerSql.begin(async (tx) => {
          await tx`SET LOCAL ROLE report_reader`;
          await tx`SELECT * FROM resolve_bridge_device_auth('00000000-0000-0000-0000-000000000000'::uuid)`;
        }),
      ).rejects.toThrow();
    });

    it("enforces audit_log append-only hash chain and blocks voucher status downgrades", async () => {
      const [row1] = (await ownerSql`
      INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
      VALUES (${companyA}::uuid, ${userA}, 'create', 'voucher', 'v-1', '{"a":1}'::jsonb)
      RETURNING id::text AS id, prev_hash, row_hash
    `) as Array<{ id: string; prev_hash: string; row_hash: string }>;

      const [row2] = (await ownerSql`
      INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
      VALUES (${companyA}::uuid, ${userA}, 'post', 'voucher', 'v-1', '{"a":2}'::jsonb)
      RETURNING id::text AS id, prev_hash, row_hash
    `) as Array<{ id: string; prev_hash: string; row_hash: string }>;

      const [genesisRow] = (await ownerSql`
      SELECT prev_hash FROM audit_log
      WHERE company_id = ${companyA}::uuid
      ORDER BY seq ASC
      LIMIT 1
    `) as Array<{ prev_hash: string }>;
      expect(genesisRow!.prev_hash).toBe("GENESIS");
      expect(row2!.prev_hash).toBe(row1!.row_hash);

      const [verifyOk] = (await ownerSql`
      SELECT ok, checked_rows, first_broken_id, reason FROM fn_verify_audit_log_chain(${companyA}::uuid)
    `) as Array<{ ok: boolean; checked_rows: string }>;
      expect(verifyOk!.ok).toBe(true);

      await expect(
        ownerSql`UPDATE audit_log SET action = 'tampered' WHERE id = ${row2!.id}::uuid`,
      ).rejects.toThrow(/append-only/i);

      const [cashA] = (await ownerSql`
      SELECT id::text AS id FROM account WHERE company_id = ${companyA}::uuid AND name = 'Cash' LIMIT 1
    `) as Array<{ id: string }>;
      const [capA] = (await ownerSql`
      SELECT id::text AS id FROM account WHERE company_id = ${companyA}::uuid AND name = 'Proprietor Capital' LIMIT 1
    `) as Array<{ id: string }>;

      const postedVoucher = await withTenantTx(
        ownerSql,
        companyA,
        userA,
        (tx) =>
          createAndPostVoucher(tx, {
            companyId: companyA,
            userId: userA,
            voucherType: "journal",
            date: "2026-04-12",
            narration: `JV-TEST-${stamp}`,
            lines: [
              { accountId: cashA!.id, debit: "50.00", credit: "0.00" },
              { accountId: capA!.id, debit: "0.00", credit: "50.00" },
            ],
          }),
      );

      await expect(
        ownerSql`UPDATE voucher SET status = 'draft' WHERE id = ${postedVoucher.id}::uuid`,
      ).rejects.toThrow(/Illegal voucher status transition/i);
    });

    it("enforces DEC-08 hashed share link lifecycle, revocation, and tenant kill switch", async () => {
      const store = createAiReportStore();
      const scopeA: ReportScope = {
        companyId: companyA,
        userId: userA,
        period,
      };
      const created = await store.create(scopeA, {
        name: "P19 Share Security Test",
        template: "custom",
        periodFrom: "2026-04-01",
        periodTo: "2026-04-30",
        blocks: [{ kind: "text", text: "Verified block" }],
      });

      const issued = await store.share(scopeA, created.id, { ttlDays: 7 });
      expect(issued).not.toBeNull();

      const [rawRow] = (await ownerSql`
      SELECT share_token, share_token_hash, share_expires_at::text, share_revoked_at
      FROM ai_report WHERE id = ${created.id}::uuid
    `) as Array<{
        share_token: string | null;
        share_token_hash: string | null;
        share_expires_at: string | null;
        share_revoked_at: string | null;
      }>;
      expect(rawRow!.share_token).toBeNull();
      expect(rawRow!.share_token_hash).toBe(hashShareToken(issued!.token));

      const fetched = await store.getShared(issued!.token);
      expect(fetched?.id).toBe(created.id);
      expect(fetched?.shareToken).toBeNull();
      expect(fetched?.shareLastAccessedAt).not.toBeNull();

      await store.setSharePolicy(scopeA, false);
      expect(await store.getShared(issued!.token)).toBeNull();
      await expect(store.share(scopeA, created.id)).rejects.toThrow(
        /disabled/i,
      );

      await store.setSharePolicy(scopeA, true);
      expect((await store.getShared(issued!.token))?.id).toBe(created.id);

      expect(await store.revokeShare(scopeA, created.id)).toBe(true);
      expect(await store.getShared(issued!.token)).toBeNull();
    });
  },
);
