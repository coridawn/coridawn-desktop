import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import type { ReportScope } from "@indisoftpro/contracts";
import { createSql, withTenantTx } from "@indisoftpro/db";
import {
  createAutomationService,
  type Clock,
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

test("notification counts, activity filters, and setup checklist reflect QA state", async ({
  page,
}) => {
  assertQaDatabase();

  const owner = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA notices ${randomUUID()}`,
  });
  const today = new Date().toISOString().slice(0, 10);
  const scope: ReportScope = {
    companyId: company.companyId,
    userId: owner.userId,
    period: { key: "custom", from: today, to: today },
  };
  const noticeTitles = [
    `QA unread notice ${randomUUID()}`,
    `QA second notice ${randomUUID()}`,
  ];

  try {
    await withTenantTx(client, company.companyId, owner.userId, (tx) =>
      tx.execute(sql`
        INSERT INTO notification (
          company_id, kind, title, body, dedupe_key
        ) VALUES
          (${company.companyId}::uuid, 'automation', ${noticeTitles[0]},
           'QA unread test notice', ${randomUUID()}),
          (${company.companyId}::uuid, 'automation', ${noticeTitles[1]},
           'QA second test notice', ${randomUUID()})`),
    );

    const accounts = await withTenantTx(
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
      accounts.map((account) => [account.name, account.id]),
    );
    expect(accountIds.Cash).toBeTruthy();
    expect(accountIds["Sales Account"]).toBeTruthy();

    const job = await automation.createJob(
      scope,
      {
        name: `QA activity ${randomUUID()}`,
        kind: "recurring_entry",
        schedule: { frequency: "daily" },
        template: {
          voucherType: "journal",
          amount: "1.00",
          debitAccountId: accountIds.Cash!,
          creditAccountId: accountIds["Sales Account"]!,
        },
        mode: "draft",
      },
      fixtureClock,
    );
    await automation.setJobStatus(scope, job.id, "paused");

    await page.goto(`${appBaseUrl()}/notifications`);
    await expect(page.getByText("2 new")).toBeVisible();
    const firstNotice = page
      .getByRole("listitem")
      .filter({ hasText: noticeTitles[0]! });
    await firstNotice.getByRole("button", { name: "Mark read" }).click();
    await expect(page.getByText("1 new")).toBeVisible();
    await expect(firstNotice.getByLabel("Unread")).toHaveCount(0);

    await page.getByRole("button", { name: "Mark all read" }).click();
    await expect(page.getByText("1 new")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Mark all read" }),
    ).toHaveCount(0);

    const createUrl = new URL(`${appBaseUrl()}/activity`);
    createUrl.searchParams.set("entity", "scheduled_job");
    createUrl.searchParams.set("action", "create");
    createUrl.searchParams.set("from", today);
    createUrl.searchParams.set("to", today);
    await page.goto(createUrl.toString());
    const createRow = page
      .getByRole("row")
      .filter({ hasText: job.id.slice(0, 8) });
    await expect(createRow).toHaveCount(1);
    await expect(createRow.getByText("create")).toBeVisible();

    const updateUrl = new URL(`${appBaseUrl()}/activity`);
    updateUrl.searchParams.set("entity", "scheduled_job");
    updateUrl.searchParams.set("action", "update");
    updateUrl.searchParams.set("from", today);
    updateUrl.searchParams.set("to", today);
    await page.goto(updateUrl.toString());
    const updateRow = page
      .getByRole("row")
      .filter({ hasText: job.id.slice(0, 8) });
    await expect(updateRow).toHaveCount(1);
    await expect(updateRow.getByText("update")).toBeVisible();

    const checklist = await automation.checklist(scope);
    const done = checklist.filter((item) => item.done).length;
    await page.goto(`${appBaseUrl()}/dashboard`);
    await expect(
      page.getByRole("heading", { name: "Set up your books" }),
    ).toBeVisible();
    await expect(
      page.getByText(`${done} of ${checklist.length} done`),
    ).toBeVisible();
    await expect(page.getByText("First sale", { exact: true })).toBeVisible();
  } finally {
    await resetCompany(company.companyId);
  }
});
