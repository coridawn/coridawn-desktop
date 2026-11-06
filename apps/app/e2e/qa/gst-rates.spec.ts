import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, withTenantTx } from "@indisoftpro/db";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  ensurePhaseThreeEightEvidenceDirectory,
  resetCompany,
  signInAs,
} from "../support/qa-session";

test("GST placeholders are disclosed and never applied by default", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA GST Rates ${randomUUID()}`,
  });

  try {
    await page.goto(`${appBaseUrl()}/gst/rates`);
    await expect(
      page.getByRole("heading", { name: "Tax rates", level: 1 }),
    ).toBeVisible();
    await expect(page.getByText(/Rates not verified\./)).toBeVisible();
    await expect(
      page.getByText(
        "A rate is only used when a line picks it. Nothing is assumed.",
      ),
    ).toBeVisible();
    const unverifiedBadges = page
      .getByRole("table")
      .getByText("Not verified", { exact: true });
    await expect(unverifiedBadges.first()).toBeVisible();

    const rateCounts = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ count: string; unsafe_count: string }>(sql`
          SELECT COUNT(*)::text AS count,
                 COUNT(*) FILTER (
                   WHERE verified OR NOT dev_placeholder
                 )::text AS unsafe_count
          FROM tax_rate
          WHERE company_id = ${company.companyId}::uuid
        `),
    );
    expect(Number(rateCounts[0]?.count)).toBeGreaterThan(0);
    expect(rateCounts[0]?.unsafe_count).toBe("0");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeEightEvidenceDirectory(),
        "unverified-rates.png",
      ),
      fullPage: true,
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    const taxSelector = page
      .getByRole("table")
      .getByRole("row")
      .nth(1)
      .getByRole("combobox")
      .nth(1);
    await expect(taxSelector).toContainText("No tax");
    await taxSelector.click();
    await expect(
      page.getByRole("option", { name: /not verified/i }).first(),
    ).toBeVisible();

    const rateLabel = `QA-only rate ${randomUUID()}`;
    await page.goto(`${appBaseUrl()}/gst/rates`);
    await page.getByRole("button", { name: "Add rate" }).click();
    await page.getByLabel("Name").fill(rateLabel);
    await page.getByLabel("Rate %").fill("7.25");
    await page.getByLabel("Effective from").fill("2026-04-01");
    await page.getByRole("button", { name: "Save rate" }).click();
    await expect(
      page.getByText(
        "The rate was added. Mark it verified once you have checked it.",
      ),
    ).toBeVisible();
    const addedRate = page.getByRole("row").filter({ hasText: rateLabel });
    await expect(addedRate).toContainText("7.25%");
    await expect(
      addedRate.getByText("Not verified", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("switch", { name: `Mark ${rateLabel} verified` }),
    ).not.toBeChecked();

    const savedRates = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          rate: string;
          verified: boolean;
          dev_placeholder: boolean;
          source_url: string | null;
        }>(sql`
          SELECT rate::text, verified, dev_placeholder, source_url
          FROM tax_rate
          WHERE company_id = ${company.companyId}::uuid
            AND label = ${rateLabel}
        `),
    );
    expect(savedRates).toEqual([
      {
        rate: "7.25",
        verified: false,
        dev_placeholder: false,
        source_url: null,
      },
    ]);

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    const newTaxSelector = page
      .getByRole("table")
      .getByRole("row")
      .nth(1)
      .getByRole("combobox")
      .nth(1);
    await expect(newTaxSelector).toContainText("No tax");
    await newTaxSelector.click();
    await expect(
      page.getByRole("option", { name: new RegExp(rateLabel) }),
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: new RegExp(rateLabel) }),
    ).toContainText(/not verified/i);

    await page.goto(`${appBaseUrl()}/gst/rates`);
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeEightEvidenceDirectory(),
        "owner-added-unverified-rate.png",
      ),
      fullPage: true,
    });
  } finally {
    await resetCompany(company.companyId);
  }
});
