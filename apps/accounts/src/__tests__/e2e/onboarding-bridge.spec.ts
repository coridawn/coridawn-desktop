import { randomBytes } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { resolve } from "node:path";
import { and, count, eq, like } from "drizzle-orm";
import { createDb, schema } from "@indisoftpro/db";
import { expect, test } from "@playwright/test";
import {
  accountsBaseUrl,
  assertQaDatabase,
  ensurePhaseThreeTwoEvidenceDirectory,
  signInAs,
} from "../../../../app/e2e/support/qa-session";

const accounts = accountsBaseUrl();

const retryableGroupXml = `<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export Data</TALLYREQUEST>
    <TYPE>Data</TYPE>
    <ID>List of Groups</ID>
  </HEADER>
  <BODY>
    <DESC><STATICVARIABLES><SVCURRENTCOMPANY>QA Bridge Retry</SVCURRENTCOMPANY></STATICVARIABLES></DESC>
    <DATA><TALLYMESSAGE>
      <GROUP NAME="QA Bridge Retry Group" RESERVEDNAME="">
        <PARENT>Current Assets</PARENT>
        <ISPRIMARY>No</ISPRIMARY>
      </GROUP>
    </TALLYMESSAGE></DATA>
  </BODY>
</ENVELOPE>`;

function startLiveBridge(
  executable: string,
  code: string,
  onStage: (stage: string) => void,
): ChildProcess {
  const bridge = spawn(executable, ["--cloud", accounts, "--code", code], {
    cwd: resolve(process.cwd(), "../../apps/tally-bridge"),
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let pending = "";
  const inspectLog = (chunk: Buffer) => {
    pending += chunk.toString();
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? "";
    for (const line of lines) {
      if (line.includes("Cannot reach TallyPrime")) {
        onStage("tally-connect-error");
      } else if (line.includes("Pairing failed")) {
        onStage("cloud-pair-error");
      } else if (line.includes("Cannot list Tally companies")) {
        onStage("tally-company-list-error");
      } else if (line.includes("No companies are open")) {
        onStage("no-open-company-error");
      } else if (line.includes("Get company profile")) {
        onStage("profile-export-error");
      } else if (line.includes("Send company profile")) {
        onStage("profile-upload-error");
      } else if (line.includes("Upload ")) {
        onStage("collection-upload-error");
      } else if (line.includes("Mark import complete")) {
        onStage("completion-error");
      } else if (line.includes("All Tally data sent")) {
        onStage("complete");
      } else if (line.includes("Company profile sent")) {
        onStage("profile-sent");
      } else if (line.includes("Company selected")) {
        onStage("company-selected");
      } else if (line.includes("Waiting for you to select")) {
        onStage("waiting-for-selection");
      } else if (line.includes("Paired")) {
        onStage("paired");
      } else if (line.includes("TallyPrime reachable")) {
        onStage("tally-reachable");
      } else if (line.includes("Checking TallyPrime connection")) {
        onStage("checking-tally");
      }
    }
  };
  bridge.stdout?.on("data", inspectLog);
  bridge.stderr?.on("data", inspectLog);
  return bridge;
}

function waitForSuccessfulBridgeExit(
  bridge: ChildProcess,
  getStage: () => string,
): Promise<void> {
  return new Promise((resolveExit, rejectExit) => {
    bridge.once("error", rejectExit);
    bridge.once("exit", (code) => {
      if (code === 0) {
        resolveExit();
      } else {
        rejectExit(
          new Error(
            `Live Tally bridge exited with code ${code} at stage ${getStage()}.`,
          ),
        );
      }
    });
  });
}

test.describe("R3 Onboarding Tally bridge E2E", () => {
  test("pairs a bridge and imports the selected company profile", async ({
    page,
    browser,
  }) => {
    assertQaDatabase();
    const liveBridge = process.env.QA_TALLY_LIVE === "1";
    test.setTimeout(liveBridge ? 10 * 60 * 1000 : 30_000);

    const owner = await signInAs(page.context(), { role: "owner" });
    const db = createDb();
    let pairCode: string | undefined;
    let jobId: string | undefined;
    let bridge: ChildProcess | undefined;
    let bridgeStage = "spawned";

    try {
      const pairCodesBeforeCsrf = await db
        .select({ code: schema.bridgePairCode.code })
        .from(schema.bridgePairCode)
        .where(eq(schema.bridgePairCode.userId, owner.userId));
      const foreignOriginPair = await page
        .context()
        .request.post(`${accounts}/api/onboarding/pair`, {
          headers: { origin: "https://evil.example" },
        });
      expect(foreignOriginPair.status()).toBe(403);
      await expect(foreignOriginPair.json()).resolves.toMatchObject({
        code: "INVALID_ORIGIN",
        error: "Invalid request origin",
      });
      const pairCodesAfterCsrf = await db
        .select({ code: schema.bridgePairCode.code })
        .from(schema.bridgePairCode)
        .where(eq(schema.bridgePairCode.userId, owner.userId));
      expect(pairCodesAfterCsrf.map(({ code }) => code).sort()).toEqual(
        pairCodesBeforeCsrf.map(({ code }) => code).sort(),
      );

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

      if (liveBridge) {
        const executable = process.env.QA_TALLY_BRIDGE_EXECUTABLE;
        if (!executable) {
          throw new Error(
            "QA_TALLY_BRIDGE_EXECUTABLE must point to the locally built bridge executable.",
          );
        }

        bridge = startLiveBridge(executable, pairCode, (stage) => {
          bridgeStage = stage;
        });
        const bridgeExit = waitForSuccessfulBridgeExit(
          bridge,
          () => bridgeStage,
        );
        const companiesResponse = await page.waitForResponse(
          async (response) => {
            if (
              response.url().includes("/api/onboarding/bridge/") &&
              response.url().endsWith("/companies") &&
              response.request().method() === "GET" &&
              response.ok()
            ) {
              const body = (await response.json()) as {
                companies?: unknown;
              };
              return Array.isArray(body.companies) && body.companies.length > 0;
            }
            return false;
          },
          { timeout: 120_000 },
        );
        const companiesBody = (await companiesResponse.json()) as {
          companies: string[];
        };
        expect(companiesBody.companies.length).toBeGreaterThan(0);

        await page
          .getByRole("button", {
            name: companiesBody.companies[0],
            exact: true,
          })
          .click();
        await Promise.race([
          expect(
            page.getByRole("heading", { name: "Review Company Details" }),
          ).toBeVisible({ timeout: 30_000 }),
          bridgeExit,
        ]);
        await bridgeExit;
        await expect(page.getByLabel("Legal Company Name")).not.toHaveValue("");

        const [livePair] = await db
          .select()
          .from(schema.bridgePairCode)
          .where(eq(schema.bridgePairCode.code, pairCode));
        expect(livePair?.isUsed).toBe(true);
        jobId = livePair?.jobId ?? undefined;
        if (!jobId) {
          throw new Error("Live Tally pairing did not create an import job.");
        }

        const [liveJob] = await db
          .select()
          .from(schema.importJob)
          .where(
            and(
              eq(schema.importJob.id, jobId),
              eq(schema.importJob.userId, owner.userId),
            ),
          );
        expect(liveJob?.stage).toBe("ready_to_import");
        expect(liveJob?.status).toBe("data_received");

        const [stagedCount] = await db
          .select({ count: count() })
          .from(schema.importStaging)
          .where(eq(schema.importStaging.jobId, jobId));
        expect(Number(stagedCount?.count ?? 0)).toBeGreaterThan(0);
        return;
      }

      const claimResponse = await page
        .context()
        .request.post(`${accounts}/api/onboarding/pair/claim`, {
          data: {
            code: pairCode,
            agentId: "qa-simulated-bridge",
            agentOs: "windows",
            tallyPort: 9000,
          },
        });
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

      const dataUrl = `${accounts}/api/onboarding/bridge/${jobId}/data?entity=List%20of%20Groups&sequence=0`;
      let completedServerStatus: number | undefined;
      await page.route(dataUrl, async (route) => {
        const response = await route.fetch();
        completedServerStatus = response.status();
        await route.abort("failed");
      });
      const lostResponse = await page.evaluate(
        async ({ url, token, xml }) => {
          try {
            const response = await fetch(url, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/xml",
              },
              body: xml,
            });
            return { networkError: false, status: response.status };
          } catch {
            return { networkError: true };
          }
        },
        { url: dataUrl, token: claim.jobToken, xml: retryableGroupXml },
      );
      await page.unroute(dataUrl);
      expect(completedServerStatus).toBe(200);
      expect(lostResponse).toEqual({ networkError: true });

      const [stagedBeforeRetry] = await db
        .select({ total: count() })
        .from(schema.importStaging)
        .where(eq(schema.importStaging.jobId, jobId));
      expect(Number(stagedBeforeRetry?.total)).toBe(1);

      const replayedUpload = await page.context().request.post(dataUrl, {
        headers: {
          Authorization: `Bearer ${claim.jobToken}`,
          "Content-Type": "application/xml",
        },
        data: retryableGroupXml,
      });
      expect(replayedUpload.status()).toBe(200);
      await expect(replayedUpload.json()).resolves.toMatchObject({
        success: true,
        entity: "account_group",
        received: 1,
        staged: 0,
        skipped: 1,
      });
      const [stagedAfterRetry] = await db
        .select({ total: count() })
        .from(schema.importStaging)
        .where(eq(schema.importStaging.jobId, jobId));
      expect(Number(stagedAfterRetry?.total)).toBe(
        Number(stagedBeforeRetry?.total),
      );

      const [beforeForeignSelection] = await db
        .select({ companyProfile: schema.importJob.companyProfile })
        .from(schema.importJob)
        .where(
          and(
            eq(schema.importJob.id, jobId),
            eq(schema.importJob.userId, owner.userId),
          ),
        );
      const foreignOriginSelection = await page
        .context()
        .request.post(`${accounts}/api/onboarding/bridge/${jobId}/selected`, {
          headers: { origin: "https://evil.example" },
          data: { companyName: "QA Foreign-Origin Selection" },
        });
      expect(foreignOriginSelection.status()).toBe(403);
      await expect(foreignOriginSelection.json()).resolves.toMatchObject({
        code: "INVALID_ORIGIN",
        error: "Invalid request origin",
      });

      const foreignContext = await browser.newContext();
      try {
        await signInAs(foreignContext, { role: "owner" });
        const foreignUserSelection = await foreignContext.request.post(
          `${accounts}/api/onboarding/bridge/${jobId}/selected`,
          {
            headers: { origin: new URL(accounts).origin },
            data: { companyName: "QA Foreign-User Selection" },
          },
        );
        expect(foreignUserSelection.status()).toBe(404);
      } finally {
        await foreignContext.close();
      }

      const [afterForeignSelection] = await db
        .select({ companyProfile: schema.importJob.companyProfile })
        .from(schema.importJob)
        .where(
          and(
            eq(schema.importJob.id, jobId),
            eq(schema.importJob.userId, owner.userId),
          ),
        );
      expect(afterForeignSelection?.companyProfile).toEqual(
        beforeForeignSelection?.companyProfile,
      );

      const duplicateClaimResponse = await page
        .context()
        .request.post(`${accounts}/api/onboarding/pair/claim`, {
          data: {
            code: pairCode,
            agentId: "qa-simulated-bridge",
          },
        });
      expect(duplicateClaimResponse.status()).toBe(409);

      const companies = ["QA Bridge Trading", "QA Bridge Retail"];
      const companiesResponse = await page
        .context()
        .request.post(`${accounts}/api/onboarding/bridge/${jobId}/companies`, {
          headers: { Authorization: `Bearer ${claim.jobToken}` },
          data: { companies },
        });
      expect(companiesResponse.status()).toBe(200);
      expect(await companiesResponse.json()).toMatchObject({
        success: true,
        count: companies.length,
      });

      const foreignReaderContext = await browser.newContext();
      try {
        await signInAs(foreignReaderContext, { role: "owner" });
        const foreignCompaniesResponse = await foreignReaderContext.request.get(
          `${accounts}/api/onboarding/bridge/${jobId}/companies`,
        );
        expect(foreignCompaniesResponse.status()).toBe(404);
        await expect(foreignCompaniesResponse.json()).resolves.toMatchObject({
          error: "Job not found",
        });
      } finally {
        await foreignReaderContext.close();
      }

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
      const selectedCompanyResponse = await page
        .context()
        .request.get(`${accounts}/api/onboarding/bridge/${jobId}/selected`, {
          headers: { Authorization: `Bearer ${claim.jobToken}` },
        });
      expect(selectedCompanyResponse.status()).toBe(200);
      expect(await selectedCompanyResponse.json()).toMatchObject({
        companyName: companies[0],
      });

      const profileResponse = await page
        .context()
        .request.post(`${accounts}/api/onboarding/bridge/${jobId}/profile`, {
          headers: { Authorization: `Bearer ${claim.jobToken}` },
          data: {
            legalName: "QA Bridge Trading Company",
            address: "100 Test Market Road",
            stateName: "Maharashtra",
            fyStart: "2026-07-01",
            booksBegin: "2026-05-15",
            currency: "INR",
          },
        });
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
      if (bridge && bridge.exitCode === null) {
        bridge.kill();
      }
      if (pairCode && !jobId) {
        const [pair] = await db
          .select({ jobId: schema.bridgePairCode.jobId })
          .from(schema.bridgePairCode)
          .where(eq(schema.bridgePairCode.code, pairCode));
        jobId = pair?.jobId ?? undefined;
      }
      if (jobId) {
        await db.delete(schema.importJob).where(eq(schema.importJob.id, jobId));
      }
      if (pairCode) {
        await db
          .delete(schema.bridgePairCode)
          .where(eq(schema.bridgePairCode.code, pairCode));
      }
    }
  });

  test("rate limits concurrent invalid pairing-code claims by client IP", async ({
    request,
  }) => {
    const clientIp = Array.from({ length: 8 }, () =>
      randomBytes(2).toString("hex"),
    ).join(":");
    const responses = await Promise.all(
      Array.from({ length: 12 }, () =>
        request.post(`${accounts}/api/onboarding/pair/claim`, {
          headers: { "x-forwarded-for": clientIp },
          data: {
            code: "000000",
            agentId: "qa-rate-limit",
            agentOs: "windows",
            tallyPort: 9000,
          },
        }),
      ),
    );
    const statuses = responses.map((response) => response.status());

    expect(statuses.filter((status) => status === 404)).toHaveLength(10);
    expect(statuses.filter((status) => status === 429)).toHaveLength(2);
    for (const response of responses.filter(
      (candidate) => candidate.status() === 429,
    )) {
      expect(Number(response.headers()["retry-after"])).toBeGreaterThan(0);
      await expect(response.json()).resolves.toMatchObject({
        code: "RATE_LIMITED",
      });
    }
  });

  test("malformed pair-claim JSON returns a client error", async ({
    request,
  }) => {
    const clientIp = Array.from(randomBytes(4)).join(".");
    const response = await request.post(
      `${accounts}/api/onboarding/pair/claim`,
      {
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": clientIp,
        },
        data: "{",
      },
    );

    expect(response.status()).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Invalid claim payload",
    });
  });

  test("Better Auth sign-in rate limiting persists in PostgreSQL", async ({
    request,
  }) => {
    assertQaDatabase();
    const clientIp = Array.from(randomBytes(4)).join(".");
    const responseStatuses: number[] = [];

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await request.post(
        `${accounts}/api/auth/sign-in/social`,
        {
          headers: {
            origin: accounts,
            "x-forwarded-for": clientIp,
          },
          data: {},
        },
      );
      responseStatuses.push(response.status());
    }

    expect(responseStatuses.slice(0, 3)).not.toContain(429);
    expect(responseStatuses[3]).toBe(429);
    const [persistedBucket] = await createDb()
      .select({ count: schema.rateLimit.count })
      .from(schema.rateLimit)
      .where(like(schema.rateLimit.key, `${clientIp}|%`));
    expect(persistedBucket?.count).toBe(3);
  });
});
