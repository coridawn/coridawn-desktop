import { and, eq } from "drizzle-orm";
import { createDb, schema } from "@indisoftpro/db";
import { expect, test } from "@playwright/test";
import {
  accountsBaseUrl,
  assertQaDatabase,
  ensurePhaseThreeTwoEvidenceDirectory,
  signInAs,
} from "../../../../app/e2e/support/qa-session";

const accounts = accountsBaseUrl();

test.describe("R3 Onboarding Tally bridge E2E", () => {
  test("pairs a simulated bridge and imports the selected company profile", async ({
    page,
  }) => {
    assertQaDatabase();
    const owner = await signInAs(page.context(), { role: "owner" });
    const db = createDb();
    let pairCode: string | undefined;
    let jobId: string | undefined;

    try {
      await page.goto(`${accounts}/onboarding`);
      await page.getByText("Import from Tally Prime", { exact: true }).click();

      const pairCodeResponsePromise = page.waitForResponse(
        (response) =>
          response.url() === `${accounts}/api/onboarding/pair` &&
          response.request().method() === "POST",
      );
      await page.getByRole("button", { name: "Continue" }).click();
      const pairCodeResponse = await pairCodeResponsePromise;
      expect(pairCodeResponse.status()).toBe(200);
      const pairCodeBody = (await pairCodeResponse.json()) as {
        code: string;
        expiresAt: string;
      };
      pairCode = pairCodeBody.code;
      expect(pairCode).toMatch(/^\d{6}$/);
      expect(new Date(pairCodeBody.expiresAt).getTime()).toBeGreaterThan(
        Date.now(),
      );
      await expect(
        page.getByText("Waiting for bridge to connect"),
      ).toBeVisible();

      const [pairRecord] = await db
        .select()
        .from(schema.bridgePairCode)
        .where(
          and(
            eq(schema.bridgePairCode.code, pairCode),
            eq(schema.bridgePairCode.userId, owner.userId),
          ),
        );
      expect(pairRecord).toBeDefined();
      expect(pairRecord?.isUsed).toBe(false);

      const claimResponse = await page.context().request.post(
        `${accounts}/api/onboarding/pair/claim`,
        {
          data: {
            code: pairCode,
            agentId: "qa-simulated-bridge",
            agentOs: "windows",
            tallyPort: 9000,
          },
        },
      );
      expect(claimResponse.status()).toBe(200);
      const claim = (await claimResponse.json()) as {
        jobId: string;
        jobToken: string;
        expiresIn: number;
      };
      expect(claim).toMatchObject({
        jobId: expect.any(String),
        jobToken: expect.any(String),
        expiresIn: 3600,
      });
      jobId = claim.jobId;

      const duplicateClaimResponse = await page.context().request.post(
        `${accounts}/api/onboarding/pair/claim`,
        {
          data: {
            code: pairCode,
            agentId: "qa-simulated-bridge",
          },
        },
      );
      expect(duplicateClaimResponse.status()).toBe(409);

      const companies = ["QA Bridge Trading", "QA Bridge Retail"];
      const companiesResponse = await page.context().request.post(
        `${accounts}/api/onboarding/bridge/${jobId}/companies`,
        {
          headers: { Authorization: `Bearer ${claim.jobToken}` },
          data: { companies },
        },
      );
      expect(companiesResponse.status()).toBe(200);
      expect(await companiesResponse.json()).toMatchObject({
        success: true,
        count: companies.length,
      });

      await expect(
        page.getByRole("button", { name: companies[0] }),
      ).toBeVisible({ timeout: 15_000 });

      const selectionResponsePromise = page.waitForResponse(
        (response) =>
          response.url() ===
            `${accounts}/api/onboarding/bridge/${jobId}/selected` &&
          response.request().method() === "POST",
      );
      await page.getByRole("button", { name: companies[0] }).click();
      const selectionResponse = await selectionResponsePromise;
      expect(selectionResponse.status()).toBe(200);
      const selectedCompanyResponse = await page.context().request.get(
        `${accounts}/api/onboarding/bridge/${jobId}/selected`,
        { headers: { Authorization: `Bearer ${claim.jobToken}` } },
      );
      expect(selectedCompanyResponse.status()).toBe(200);
      expect(await selectedCompanyResponse.json()).toMatchObject({
        companyName: companies[0],
      });

      const profileResponse = await page.context().request.post(
        `${accounts}/api/onboarding/bridge/${jobId}/profile`,
        {
          headers: { Authorization: `Bearer ${claim.jobToken}` },
          data: {
            legalName: "QA Bridge Trading Company",
            address: "100 Test Market Road",
            stateName: "Maharashtra",
            fyStart: "2026-07-01",
            booksBegin: "2026-05-15",
            currency: "INR",
          },
        },
      );
      expect(profileResponse.status()).toBe(200);
      expect(await profileResponse.json()).toMatchObject({
        success: true,
        profile: {
          legalName: "QA Bridge Trading Company",
          address: "100 Test Market Road",
          stateCode: "27",
          fyStart: "2026-07-01",
          booksBeginDate: "2026-05-15",
          currency: "INR",
          sourceAdapter: "tally_bridge",
        },
      });

      await expect(
        page.getByRole("heading", { name: "Review Company Details" }),
      ).toBeVisible({ timeout: 10_000 });
      await expect(page.getByLabel("Legal Company Name")).toHaveValue(
        "QA Bridge Trading Company",
      );
      await expect(page.getByText("From Tally").first()).toBeVisible();

      const [updatedPair] = await db
        .select()
        .from(schema.bridgePairCode)
        .where(eq(schema.bridgePairCode.code, pairCode));
      expect(updatedPair).toMatchObject({ isUsed: true, jobId });

      const [job] = await db
        .select()
        .from(schema.importJob)
        .where(
          and(
            eq(schema.importJob.id, jobId),
            eq(schema.importJob.userId, owner.userId),
          ),
        );
      expect(job).toBeDefined();
      expect(job?.resumeToken).toBe(claim.jobToken);
      expect(job?.status).toBe("profile_received");
      expect(job?.companyProfile).toMatchObject({
        availableCompanies: companies,
        selectedCompany: companies[0],
        profile: {
          legalName: "QA Bridge Trading Company",
          stateCode: "27",
          sourceAdapter: "tally_bridge",
        },
      });

      await page.screenshot({
        path: `${ensurePhaseThreeTwoEvidenceDirectory()}/bridge-pairing.png`,
        fullPage: true,
      });
    } finally {
      if (jobId) {
        await db
          .delete(schema.importJob)
          .where(eq(schema.importJob.id, jobId));
      }
      if (pairCode) {
        await db
          .delete(schema.bridgePairCode)
          .where(eq(schema.bridgePairCode.code, pairCode));
      }
    }
  });
});
