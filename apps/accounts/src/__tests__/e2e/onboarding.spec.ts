import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { and, count, eq } from "drizzle-orm";
import { createDb, schema } from "@indisoftpro/db";
import {
  accountsBaseUrl,
  appBaseUrl,
  assertQaDatabase,
  ensurePhaseThreeTwoEvidenceDirectory,
  signInAs,
} from "../../../../app/e2e/support/qa-session";

const accounts = accountsBaseUrl();
const app = appBaseUrl();

test.describe("R3 Onboarding Wizard E2E", () => {
  test("onboarding wizard layout and start choices", async ({ page }) => {
    await signInAs(page.context(), {
      role: "owner",
      name: "QA Onboarding Owner",
    });
    await page.goto(`${accounts}/onboarding`);

    // Check header
    await expect(page.getByText("Indisoftpro", { exact: true })).toBeVisible();

    // Check vertical stepper items on the left
    await expect(page.getByText("Start Mode", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Company Details", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Branding", { exact: true })).toBeVisible();
    await expect(page.getByText("Launch", { exact: true })).toBeVisible();

    // Check Step 0: How to start options
    await expect(page.getByText("How would you like to start?")).toBeVisible();
    await expect(page.getByText("Start fresh")).toBeVisible();
    await expect(page.getByText("Import from Tally Prime")).toBeVisible();
    await expect(page.getByText("Upload a XML or CSV file")).toBeVisible();

    // Step navigation: select "Start fresh" and continue
    await page.getByText("Start fresh").click();
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 2: Review Company Details is visible
    await expect(page.getByText("Review Company Details")).toBeVisible();
    await expect(page.getByText("Legal Company Name")).toBeVisible();
    await expect(
      page.getByPlaceholder("Acme Technologies Pvt Ltd"),
    ).toBeVisible();
    await expect(page.getByText("GSTIN", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Fiscal Year Start", { exact: true }),
    ).toBeVisible();

    const legalName = page.getByPlaceholder("Acme Technologies Pvt Ltd");
    await legalName.fill("Hindustan Trading Co");
    await expect(legalName).toHaveValue("Hindustan Trading Co");
  });

  test("onboarding drafts reject cross-origin updates and deletes", async ({
    page,
  }) => {
    assertQaDatabase();
    await signInAs(page.context(), { role: "owner" });
    const request = page.context().request;
    const draftUrl = `${accounts}/api/onboarding/draft`;
    const safeMarker = `safe-${randomUUID()}`;
    const sameOrigin = new URL(accounts).origin;

    const created = await request.post(draftUrl, {
      headers: { origin: sameOrigin },
      data: {
        currentStep: "company-details",
        sourcePath: "fresh",
        data: { marker: safeMarker },
      },
    });
    expect(created.ok()).toBeTruthy();

    try {
      const foreignUpdate = await request.post(draftUrl, {
        headers: { origin: "https://evil.example" },
        data: {
          currentStep: "company-details",
          sourcePath: "fresh",
          data: { marker: "attacker-value" },
        },
      });
      expect(foreignUpdate.status()).toBe(403);

      const foreignDelete = await request.delete(draftUrl, {
        headers: { origin: "https://evil.example" },
      });
      expect(foreignDelete.status()).toBe(403);

      const current = await request.get(draftUrl);
      expect(current.ok()).toBeTruthy();
      const body: unknown = await current.json();
      expect(body).toMatchObject({
        draft: { data: { marker: safeMarker } },
      });
    } finally {
      const deleted = await request.delete(draftUrl, {
        headers: { origin: sameOrigin },
      });
      expect(deleted.ok()).toBeTruthy();
    }
  });

  test("start fresh creates a real empty company and redirects to its dashboard", async ({
    page,
  }) => {
    assertQaDatabase();
    const owner = await signInAs(page.context(), { role: "owner" });
    const legalName = `QA Fresh Start ${owner.userId}`;

    await page.goto(`${accounts}/onboarding`);
    await page.getByText("Start fresh", { exact: true }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Legal Company Name").fill(legalName);
    const businessType = page.getByRole("combobox", {
      name: "Business Structure",
    });
    await businessType.click();
    await page.getByRole("option", { name: "Sole Proprietorship" }).click();
    await page.getByLabel("Fiscal Year Start").fill("01/07/2026");
    await page.getByLabel("Books Beginning Date").fill("15/05/2026");
    await page.getByRole("button", { name: "Next" }).click();

    await expect(
      page.getByRole("heading", { name: "Company Logo & Branding" }),
    ).toBeVisible();
    await expect(page.getByAltText("Selected logo")).toBeVisible();
    const logoRequest = page.waitForResponse(
      (response) =>
        response.url().includes("/api/onboarding/logo") &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Regenerate icon" }).click();
    const logoResponse = await logoRequest;
    expect(logoResponse.ok()).toBeTruthy();

    await page.getByRole("button", { name: "Review & Finish" }).click();
    await expect(
      page.getByRole("heading", { name: "Ready to Launch" }),
    ).toBeVisible();
    const finishRequestPromise = page.waitForRequest(
      (request) =>
        request.url() === `${accounts}/api/onboarding/finish` &&
        request.method() === "POST",
    );
    const finishResponsePromise = page.waitForResponse(
      (response) =>
        response.url() === `${accounts}/api/onboarding/finish` &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Launch Company" }).click();

    const finishRequest = await finishRequestPromise;
    const finishResponse = await finishResponsePromise;
    expect(finishResponse.ok()).toBeTruthy();
    const finishPayload: Record<string, unknown> = finishRequest.postDataJSON();
    await expect(page).toHaveURL(`${app}/dashboard`);
    await expect(
      page.getByRole("heading", { name: "Business overview" }),
    ).toBeVisible();
    await expect(page.getByText("Get started", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Set up your books", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("This company has no entries yet"),
    ).toBeVisible();
    await expect(page.getByText("First sale", { exact: true })).toBeVisible();
    await page.screenshot({
      path: `${ensurePhaseThreeTwoEvidenceDirectory()}/fresh-start-dashboard.png`,
      fullPage: true,
    });

    const sessionResponse = await page
      .context()
      .request.get(`${accounts}/api/auth/get-session`);
    expect(sessionResponse.ok()).toBeTruthy();
    const sessionBody: unknown = await sessionResponse.json();

    const db = createDb();
    const [company] = await db
      .select()
      .from(schema.company)
      .where(
        and(
          eq(schema.company.ownerUserId, owner.userId),
          eq(schema.company.legalName, legalName),
        ),
      )
      .limit(1);
    if (!company) {
      throw new Error("The fresh onboarding flow did not create its company.");
    }
    const companyId = company.id;

    const blockedCompanyName = `QA CSRF blocked ${randomUUID()}`;
    const foreignFinish = await page
      .context()
      .request.post(`${accounts}/api/onboarding/finish`, {
        headers: { origin: "https://evil.example" },
        data: {
          ...finishPayload,
          idempotencyKey: randomUUID(),
          legalName: blockedCompanyName,
        },
      });
    expect(foreignFinish.status()).toBe(403);
    await expect(foreignFinish.json()).resolves.toMatchObject({
      code: "INVALID_ORIGIN",
      error: "Invalid request origin",
    });
    const blockedCompanies = await db
      .select({ id: schema.company.id })
      .from(schema.company)
      .where(
        and(
          eq(schema.company.ownerUserId, owner.userId),
          eq(schema.company.legalName, blockedCompanyName),
        ),
      );
    expect(blockedCompanies).toHaveLength(0);

    expect(sessionBody).toMatchObject({
      session: { activeCompanyId: companyId },
    });

    const duplicateResponse = await page
      .context()
      .request.post(`${accounts}/api/onboarding/finish`, {
        headers: { origin: new URL(accounts).origin },
        data: finishPayload,
      });
    expect(duplicateResponse.ok()).toBeTruthy();
    expect(await duplicateResponse.json()).toMatchObject({
      success: true,
      companyId,
      redirectUrl: `${app}/dashboard`,
    });

    expect(company).toMatchObject({
      legalName,
      businessType: "sole_proprietorship",
      stateCode: "27",
      booksBeginDate: "2026-05-15",
    });

    const membership = await db
      .select()
      .from(schema.membership)
      .where(
        and(
          eq(schema.membership.companyId, companyId),
          eq(schema.membership.userId, owner.userId),
        ),
      );
    expect(membership).toHaveLength(1);
    expect(membership[0]).toMatchObject({ role: "owner", isActive: true });

    const fiscalYears = await db
      .select()
      .from(schema.fiscalYear)
      .where(eq(schema.fiscalYear.companyId, companyId));
    expect(fiscalYears).toHaveLength(1);
    expect(fiscalYears[0]).toMatchObject({
      startDate: "2026-07-01",
      endDate: "2027-03-31",
    });

    const [groups] = await db
      .select({ total: count() })
      .from(schema.accountGroup)
      .where(eq(schema.accountGroup.companyId, companyId));
    expect(Number(groups?.total)).toBeGreaterThan(0);

    const auditRows = await db
      .select()
      .from(schema.auditLog)
      .where(
        and(
          eq(schema.auditLog.companyId, companyId),
          eq(schema.auditLog.action, "COMPANY_CREATED"),
          eq(schema.auditLog.entityId, companyId),
        ),
      );
    expect(auditRows).toHaveLength(1);

    const [ownedCompanies] = await db
      .select({ total: count() })
      .from(schema.company)
      .where(eq(schema.company.ownerUserId, owner.userId));
    expect(Number(ownedCompanies?.total)).toBe(1);
  });

  test("onboarding draft survives reload with its current step and company details", async ({
    page,
  }) => {
    assertQaDatabase();
    const owner = await signInAs(page.context(), { role: "owner" });
    const legalName = `QA Draft ${owner.userId}`;

    await page.goto(`${accounts}/onboarding`);
    await page.getByText("Start fresh", { exact: true }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    const legalNameInput = page.getByLabel("Legal Company Name");
    await legalNameInput.fill(legalName);

    const draftResponse = await page.waitForResponse(
      (response) =>
        response.url() === `${accounts}/api/onboarding/draft` &&
        response.request().method() === "POST",
    );
    expect(draftResponse.ok()).toBeTruthy();

    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Review Company Details" }),
    ).toBeVisible();
    await expect(legalNameInput).toHaveValue(legalName);

    const db = createDb();
    const [draft] = await db
      .select()
      .from(schema.onboardingDraft)
      .where(eq(schema.onboardingDraft.userId, owner.userId))
      .limit(1);
    expect(draft).toMatchObject({
      currentStep: "review",
      sourcePath: "fresh",
    });
    expect(draft?.data).toMatchObject({
      stepIndex: 2,
      source: "fresh",
      companyData: { legalName },
    });
    await page.screenshot({
      path: `${ensurePhaseThreeTwoEvidenceDirectory()}/draft-reload.png`,
      fullPage: true,
    });
  });

  test("company details validate GSTIN and accept every business structure and book date", async ({
    page,
  }) => {
    assertQaDatabase();
    const owner = await signInAs(page.context(), { role: "owner" });

    await page.goto(`${accounts}/onboarding`);
    await page.getByText("Start fresh", { exact: true }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page
      .getByLabel("Legal Company Name")
      .fill(`QA Details ${owner.userId}`);

    const businessType = page.getByRole("combobox", {
      name: "Business Structure",
    });
    const businessStructures = [
      "Private Limited Company (Pvt Ltd)",
      "Sole Proprietorship",
      "Partnership Firm",
      "Limited Liability Partnership (LLP)",
      "Public Limited Company",
      "Hindu Undivided Family (HUF)",
      "Trust / Society / NGO",
      "Other",
    ];
    for (const label of businessStructures) {
      await businessType.click();
      await page.getByRole("option", { name: label }).click();
      await expect(businessType).toContainText(label);
    }

    await page.getByLabel("Fiscal Year Start").fill("01/07/2026");
    await page.getByLabel("Books Beginning Date").fill("15/05/2026");
    const draftResponse = await page.waitForResponse(
      (response) =>
        response.url() === `${accounts}/api/onboarding/draft` &&
        response.request().method() === "POST",
    );
    expect(draftResponse.ok()).toBeTruthy();

    const gstin = page.getByLabel("GSTIN");
    await gstin.fill("27AAPFU0939F1ZV");
    await expect(page.getByText("Valid", { exact: true })).toBeVisible();
    await gstin.fill("27AAPFU0939F1ZA");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText(/checksum mismatch/i)).toBeVisible();
    await page.screenshot({
      path: `${ensurePhaseThreeTwoEvidenceDirectory()}/gstin-validation.png`,
      fullPage: true,
    });

    await gstin.fill("27AAPFU0939F1ZV");
    const state = page.getByRole("combobox", {
      name: "State / Union Territory",
    });
    await state.fill("29");
    await page.getByRole("option", { name: /29.*Karnataka/ }).click();
    await expect(state).toHaveValue("29 - Karnataka");
    const stateDraftResponse = await page.waitForResponse(
      (response) =>
        response.url() === `${accounts}/api/onboarding/draft` &&
        response.request().method() === "POST",
    );
    expect(stateDraftResponse.ok()).toBeTruthy();
    const stateDraftBody: unknown = await stateDraftResponse.json();
    expect(stateDraftBody).toMatchObject({
      draft: { data: { companyData: { stateCode: "29" } } },
    });
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText(/does not match selected state/)).toBeVisible();

    await state.fill("27");
    await page.getByRole("option", { name: /27.*Maharashtra/ }).click();
    await gstin.fill("");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(
      page.getByRole("heading", { name: "Company Logo & Branding" }),
    ).toBeVisible();

    const db = createDb();
    const [draft] = await db
      .select()
      .from(schema.onboardingDraft)
      .where(eq(schema.onboardingDraft.userId, owner.userId))
      .limit(1);
    expect(draft?.data).toMatchObject({
      companyData: {
        businessType: "other",
        fyStart: "2026-07-01",
        booksBeginDate: "2026-05-15",
      },
    });
  });
});
