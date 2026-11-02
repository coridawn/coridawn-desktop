import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import type { ReportScope } from "@indisoftpro/contracts";
import { createSql, withTenantTx } from "@indisoftpro/db";
import {
  createAutomationService,
  type Clock,
  runDedupeKey,
} from "@indisoftpro/services/automation";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "../support/qa-session";

const client = createSql();
const automation = createAutomationService();

const fixtureClock: Clock = {
  now: () => new Date("2026-04-01T12:00:00.000Z"),
  today: () => "2026-04-01",
};

test("job runner rejects requests without its configured secret", async ({
  request,
}) => {
  assertQaDatabase();

  const unauthenticated = await request.post(`${appBaseUrl()}/api/jobs/run`);
  expect(unauthenticated.status()).toBe(401);
  expect(await unauthenticated.json()).toEqual({
    ok: false,
    error:
      "Not authorised. Set JOB_RUNNER_SECRET for the local scheduler, or QSTASH_CURRENT_SIGNING_KEY for QStash.",
  });

  const wrongSecret = await request.post(`${appBaseUrl()}/api/jobs/run`, {
    headers: { authorization: `Bearer ${randomUUID()}` },
  });
  expect(wrongSecret.status()).toBe(401);
  expect(await wrongSecret.json()).toEqual({
    ok: false,
    error:
      "Not authorised. Set JOB_RUNNER_SECRET for the local scheduler, or QSTASH_CURRENT_SIGNING_KEY for QStash.",
  });
});

test("authorized job runner creates one draft and safely replays", async ({
  page,
}) => {
  assertQaDatabase();
  const secret = process.env.E2E_JOB_RUNNER_SECRET;
  expect(
    secret,
    "Playwright should configure a test-only runner secret",
  ).toBeTruthy();

  const owner = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Authorized job ${randomUUID()}`,
  });
  const today = new Date().toISOString().slice(0, 10);
  const scope: ReportScope = {
    companyId: company.companyId,
    userId: owner.userId,
    period: { key: "custom", from: today, to: today },
  };

  try {
    const globalDueBefore = await client`
      SELECT COUNT(*)::text AS count FROM scheduled_job
      WHERE status = 'active' AND next_run_at::date <= CURRENT_DATE`;
    expect(
      Number(globalDueBefore[0]?.count),
      "The global runner must have no unrelated due jobs before the fixture",
    ).toBe(0);

    const accountRows = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{ id: string; name: string }>(sql`
          SELECT id::text, name FROM account
          WHERE company_id = ${company.companyId}::uuid
            AND name IN ('Cash', 'Sales Account')`),
    );
    const accountIds = Object.fromEntries(
      accountRows.map((account) => [account.name, account.id]),
    );
    expect(accountIds.Cash).toBeTruthy();
    expect(accountIds["Sales Account"]).toBeTruthy();

    const job = await automation.createJob(
      scope,
      {
        name: `QA safe runner ${randomUUID()}`,
        kind: "recurring_entry",
        schedule: { frequency: "daily" },
        template: {
          voucherType: "journal",
          amount: "12.34",
          debitAccountId: accountIds.Cash!,
          creditAccountId: accountIds["Sales Account"]!,
          narration: "QA authorized runner fixture",
        },
        mode: "draft",
      },
      fixtureClock,
    );

    const dueFixture = await client`
      SELECT id::text FROM scheduled_job
      WHERE status = 'active' AND next_run_at::date <= CURRENT_DATE`;
    expect(dueFixture.map((row) => row.id)).toEqual([job.id]);

    const first = await page.request.post(`${appBaseUrl()}/api/jobs/run`, {
      headers: { authorization: `Bearer ${secret}` },
    });
    expect(first.status()).toBe(200);
    expect(await first.json()).toMatchObject({ ok: true, ran: 1, failed: 0 });

    const firstRun = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{
          status: string;
          attempt: number;
          voucher_id: string;
          voucher_status: string;
        }>(sql`
          SELECT r.status, r.attempt, r.voucher_id::text,
                 v.status AS voucher_status
          FROM job_run r JOIN voucher v ON v.id = r.voucher_id
          WHERE r.company_id = ${company.companyId}::uuid
            AND r.job_id = ${job.id}::uuid`),
    );
    expect(firstRun).toHaveLength(1);
    expect(firstRun[0]).toMatchObject({
      status: "success",
      attempt: 1,
      voucher_status: "draft",
    });

    await withTenantTx(client, company.companyId, owner.userId, (tx) =>
      tx.execute(sql`
        UPDATE scheduled_job
        SET next_run_at = CURRENT_DATE::timestamp
        WHERE id = ${job.id}::uuid AND company_id = ${company.companyId}::uuid`),
    );
    const replay = await page.request.post(`${appBaseUrl()}/api/jobs/run`, {
      headers: { authorization: `Bearer ${secret}` },
    });
    expect(replay.status()).toBe(200);
    expect(await replay.json()).toMatchObject({ ok: true, ran: 1, failed: 0 });

    const afterReplay = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{ runs: string; vouchers: string }>(sql`
          SELECT
            (SELECT COUNT(*)::text FROM job_run
             WHERE company_id = ${company.companyId}::uuid
               AND job_id = ${job.id}::uuid) AS runs,
            (SELECT COUNT(*)::text FROM voucher
             WHERE company_id = ${company.companyId}::uuid
               AND narration = 'QA authorized runner fixture') AS vouchers`),
    );
    expect(afterReplay[0]).toEqual({ runs: "1", vouchers: "1" });
  } finally {
    await resetCompany(company.companyId);
  }
});

test("dead-letter run is visible and retry succeeds from automation history", async ({
  page,
}) => {
  assertQaDatabase();

  const owner = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA retry job ${randomUUID()}`,
  });
  const dueOn = fixtureClock.today();
  const scope: ReportScope = {
    companyId: company.companyId,
    userId: owner.userId,
    period: { key: "custom", from: dueOn, to: dueOn },
  };

  try {
    const accountRows = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{ id: string; name: string }>(sql`
          SELECT id::text, name FROM account
          WHERE company_id = ${company.companyId}::uuid
            AND name IN ('Cash', 'Sales Account')`),
    );
    const accountIds = Object.fromEntries(
      accountRows.map((account) => [account.name, account.id]),
    );
    expect(accountIds.Cash).toBeTruthy();
    expect(accountIds["Sales Account"]).toBeTruthy();

    const name = `QA retry ${randomUUID()}`;
    const job = await automation.createJob(
      scope,
      {
        name,
        kind: "recurring_entry",
        schedule: { frequency: "daily" },
        template: {
          voucherType: "journal",
          amount: "20.00",
          debitAccountId: accountIds.Cash!,
          creditAccountId: accountIds["Sales Account"]!,
          narration: `QA retry fixture ${randomUUID()}`,
        },
        mode: "draft",
      },
      fixtureClock,
    );
    await withTenantTx(client, company.companyId, owner.userId, (tx) =>
      tx.execute(sql`
        INSERT INTO job_run (
          company_id, job_id, due_on, status, dedupe_key, error, finished_at
        ) VALUES (
          ${company.companyId}::uuid, ${job.id}::uuid, ${dueOn}::date,
          'dead', ${runDedupeKey(job.id, dueOn)}, 'QA-only seeded failure', NOW()
        )`),
    );

    await page.goto(`${appBaseUrl()}/automation`);
    const history = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Run history" }) });
    const runRow = history.getByRole("row").filter({ hasText: name });
    await expect(runRow.getByText("dead")).toBeVisible();
    await expect(runRow.getByText("QA-only seeded failure")).toBeVisible();

    await runRow.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByRole("status")).toHaveText("The run was retried.");
    await expect(runRow.getByText("success")).toBeVisible();
    await expect(runRow.getByRole("button", { name: "Retry" })).toHaveCount(0);

    const result = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{ attempt: number; status: string; voucher_id: string }>(sql`
          SELECT attempt, status, voucher_id::text
          FROM job_run
          WHERE company_id = ${company.companyId}::uuid
            AND job_id = ${job.id}::uuid`),
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ attempt: 2, status: "success" });
    expect(result[0]?.voucher_id).toBeTruthy();
  } finally {
    await resetCompany(company.companyId);
  }
});
