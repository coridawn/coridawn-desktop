import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, withTenantTx } from "@indisoftpro/db";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "../support/qa-session";

const client = createSql();
const evidenceDir = resolve(process.cwd(), "../../docs/QA/evidence/phase-3-9");

test("company owner can enable and revoke hosted AI consent", async ({
  page,
}) => {
  assertQaDatabase();
  const owner = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA AI consent ${randomUUID()}`,
  });

  try {
    await page.goto(`${appBaseUrl()}/settings/ai`);
    await expect(
      page.getByRole("heading", { name: "Settings - AI assistant" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Enable hosted AI" }).click();
    await expect(
      page.getByRole("button", { name: "Revoke hosted AI consent" }),
    ).toBeVisible();

    const enabled = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{
          hosted_enabled: boolean;
          consent_saved: boolean;
          consent_by: string | null;
        }>(sql`
          SELECT hosted_enabled, consent_at IS NOT NULL AS consent_saved,
                 consent_by
          FROM ai_config
          WHERE company_id = ${company.companyId}::uuid`),
    );
    expect(enabled[0]).toMatchObject({
      hosted_enabled: true,
      consent_saved: true,
      consent_by: owner.userId,
    });

    await page
      .getByRole("button", { name: "Revoke hosted AI consent" })
      .click();
    await expect(
      page.getByRole("button", { name: "Enable hosted AI" }),
    ).toBeVisible();
    const revoked = await withTenantTx(
      client,
      company.companyId,
      owner.userId,
      (tx) =>
        tx.execute<{
          hosted_enabled: boolean;
          consent_saved: boolean;
          consent_by: string | null;
        }>(sql`
          SELECT hosted_enabled, consent_at IS NOT NULL AS consent_saved,
                 consent_by
          FROM ai_config
          WHERE company_id = ${company.companyId}::uuid`),
    );
    expect(revoked[0]).toMatchObject({
      hosted_enabled: false,
      consent_saved: false,
      consent_by: null,
    });

    mkdirSync(evidenceDir, { recursive: true });
    await page.screenshot({
      path: resolve(evidenceDir, "ai-consent-settings.png"),
      fullPage: true,
    });
  } finally {
    await resetCompany(company.companyId);
  }
});

test("non-owner cannot grant hosted AI consent", async ({ page }) => {
  assertQaDatabase();
  await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA AI consent viewer ${randomUUID()}`,
  });

  try {
    await signInAs(page.context(), {
      role: "viewer",
      companyId: company.companyId,
    });
    await page.goto(`${appBaseUrl()}/settings/ai`);
    await expect(
      page.getByText("Only the company owner can change hosted AI consent."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Enable hosted AI" }),
    ).toHaveCount(0);
  } finally {
    await resetCompany(company.companyId);
  }
});
