import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, withTenantTx, withUserTx } from "@indisoftpro/db";
import { stageTallyXml } from "@indisoftpro/kernel";
import {
  EXPECTED,
  SAMPLE_COLLECTIONS,
} from "../../../../packages/kernel/src/__tests__/fixtures/tally-sample";
import {
  appBaseUrl,
  assertQaDatabase,
  createQaCompanyMembership,
  ensurePhaseThreeTwelveEvidenceDirectory,
  resetCompany,
  signInAs,
} from "../support/qa-session";

const client = createSql();
const MASTER_COLLECTIONS = SAMPLE_COLLECTIONS.filter(
  (collection) => collection.entity !== "voucher",
);
const VOUCHER_COLLECTIONS = SAMPLE_COLLECTIONS.filter(
  (collection) => collection.entity === "voucher",
);

async function createImportJob(
  companyId: string,
  userId: string,
): Promise<string> {
  return withUserTx(client, userId, async (tx) => {
    const rows = await tx.execute<{ id: string }>(sql`
      INSERT INTO import_job (
        user_id, company_id, source_type, stage, source_company, tally_meta, expires_at
      )
      VALUES (
        ${userId}, ${companyId}::uuid, 'tally_bridge', 'receiving',
        'Fixture Traders', '{}'::jsonb, NOW() + interval '1 day'
      )
      RETURNING id::text
    `);
    const id = rows[0]?.id;
    if (!id) throw new Error("QA Tally import job fixture was not created.");
    return id;
  });
}

async function stageCollections(
  jobId: string,
  companyId: string,
  userId: string,
  collections: typeof SAMPLE_COLLECTIONS,
): Promise<void> {
  for (const collection of collections) {
    await withTenantTx(client, companyId, userId, (tx) =>
      stageTallyXml(tx, {
        jobId,
        userId,
        companyId,
        entityHint: collection.entity,
        xml: collection.xml,
      }),
    );
  }
}

test("Tally Import Centre enforces owner access and resumes a partial import", async ({
  page,
  browser,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const bootstrap = await signInAs(page.context(), { role: "owner" });
  const company = await createQaCompanyMembership(bootstrap.userId, {
    legalName: `QA Tally import ${randomUUID()}`,
  });
  const owner = await signInAs(page.context(), {
    companyId: company.companyId,
    role: "owner",
  });
  const ownerJob = await createImportJob(company.companyId, owner.userId);
  let viewerContext: Awaited<ReturnType<typeof browser.newContext>> | null =
    null;

  try {
    await stageCollections(
      ownerJob,
      company.companyId,
      owner.userId,
      MASTER_COLLECTIONS,
    );

    viewerContext = await browser.newContext();
    const viewer = await signInAs(viewerContext, {
      companyId: company.companyId,
      role: "viewer",
    });
    const viewerJob = await createImportJob(company.companyId, viewer.userId);
    const viewerPage = await viewerContext.newPage();
    await viewerPage.goto(`${appBaseUrl()}/import/${viewerJob}`);
    await expect(viewerPage.getByText("Read-only view")).toBeVisible();
    await expect(
      viewerPage.getByRole("button", { name: "Start import" }),
    ).toBeDisabled();
    const forbiddenRun = await viewerContext.request.post(
      `${appBaseUrl()}/api/import/${viewerJob}/run`,
      {
        headers: { origin: new URL(appBaseUrl()).origin },
        data: { idempotencyKey: randomUUID() },
      },
    );
    expect(forbiddenRun.status()).toBe(403);
    expect(await forbiddenRun.json()).toMatchObject({
      code: "FORBIDDEN",
      error: "Only an owner or admin can run a Tally import.",
    });
    await viewerContext.close();
    viewerContext = null;

    await page.goto(`${appBaseUrl()}/import/${ownerJob}`);
    await expect(
      page.getByText("Data received — ready to commit"),
    ).toBeVisible();
    await expect(
      page.getByText("No vouchers in this Tally company", { exact: true }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Start import" }).click();
    await expect(
      page.getByRole("button", { name: "Run import again" }),
    ).toBeEnabled();

    await stageCollections(
      ownerJob,
      company.companyId,
      owner.userId,
      VOUCHER_COLLECTIONS,
    );
    await page.reload();
    await expect(page.getByRole("row", { name: /Vouchers.*7/ })).toBeVisible();
    const runAgain = page.getByRole("button", { name: "Run import again" });
    const runResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/import/${ownerJob}/run`) &&
        response.request().method() === "POST",
    );
    await runAgain.click();
    expect((await runResponse).ok()).toBe(true);

    await expect(
      page.getByRole("heading", { name: "Needs review (2)" }),
    ).toBeVisible();
    await expect(
      page.getByText("UNBALANCED_VOUCHER", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("UNKNOWN_LEDGER", { exact: true }),
    ).toBeVisible();
    const tieOut = page.locator("section").filter({
      has: page.getByRole("heading", { name: "Tie-out against Tally" }),
    });
    await expect(tieOut.getByText("mismatch", { exact: true })).toBeVisible();
    await expect(
      tieOut.getByRole("row", { name: /Cash.*ledger closing balance/ }),
    ).toContainText("matched");

    const runIdempotently = page.getByRole("button", {
      name: "Run import again",
    });
    const replayResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/import/${ownerJob}/run`) &&
        response.request().method() === "POST",
    );
    await runIdempotently.click();
    expect((await replayResponse).ok()).toBe(true);
    await expect(
      page.getByRole("heading", { name: "Needs review (2)" }),
    ).toBeVisible();

    const persisted = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{ accounts: number; vouchers: number }>(sql`
          SELECT
            (SELECT COUNT(*)::int FROM account WHERE company_id = ${company.companyId}::uuid AND name <> 'Opening Balance Difference') AS accounts,
            (SELECT COUNT(*)::int FROM voucher WHERE company_id = ${company.companyId}::uuid) AS vouchers
        `),
    );
    expect(persisted[0]).toEqual({
      accounts: EXPECTED.ledgers,
      vouchers: EXPECTED.committedVouchers,
    });

    const csrfRun = await page
      .context()
      .request.post(`${appBaseUrl()}/api/import/${ownerJob}/run`, {
        headers: { origin: "https://evil.example" },
        data: { idempotencyKey: randomUUID() },
      });
    expect(csrfRun.status()).toBe(403);
    await expect(csrfRun.json()).resolves.toMatchObject({
      code: "INVALID_ORIGIN",
      error: "Invalid request origin",
    });

    const quarantinedBefore = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{ count: string }>(sql`
          SELECT COUNT(*)::text AS count FROM import_staging
          WHERE job_id = ${ownerJob}::uuid AND status = 'quarantined'
        `),
    );
    expect(Number(quarantinedBefore[0]?.count)).toBeGreaterThan(0);

    const csrfRetry = await page
      .context()
      .request.post(`${appBaseUrl()}/api/import/${ownerJob}/retry`, {
        headers: { origin: "https://evil.example" },
        data: {},
      });
    expect(csrfRetry.status()).toBe(403);
    await expect(csrfRetry.json()).resolves.toMatchObject({
      code: "INVALID_ORIGIN",
      error: "Invalid request origin",
    });
    const quarantinedAfter = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{ count: string }>(sql`
          SELECT COUNT(*)::text AS count FROM import_staging
          WHERE job_id = ${ownerJob}::uuid AND status = 'quarantined'
        `),
    );
    expect(quarantinedAfter[0]?.count).toBe(quarantinedBefore[0]?.count);

    await page.screenshot({
      path: resolve(
        ensurePhaseThreeTwelveEvidenceDirectory(),
        "tally-import-tieout-resume.png",
      ),
      fullPage: true,
    });
  } finally {
    await viewerContext?.close();
    await resetCompany(company.companyId);
  }
});
