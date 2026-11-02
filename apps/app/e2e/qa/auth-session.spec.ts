import { and, eq } from "drizzle-orm";
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from "@playwright/test";
import { createDraftVoucher } from "@indisoftpro/kernel";
import { createDb, createSql, schema, withTenantTx } from "@indisoftpro/db";
import {
  createAiChatStore,
  createAiReportStore,
} from "@indisoftpro/services/ai";
import { createPartyService } from "@indisoftpro/services/parties";
import { createStockMasters } from "@indisoftpro/services/stock";
import {
  accountsBaseUrl,
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  createQaPartyAccount,
  createQaStockItem,
  createQaCompanyMembership,
  createTwoCompanyFixture,
  ensurePhaseFourOneEvidenceDirectory,
  ensurePhaseThreeEvidenceDirectory,
  setQaMembershipActive,
  signInAs,
} from "../support/qa-session";

async function expectForeignRecordNotFound(
  page: Page,
  path: string,
  privateValue: string,
  statuses: number[] = [404],
): Promise<number> {
  const response = await page.goto(`${appBaseUrl()}${path}`);
  const status = response?.status() ?? 0;
  expect(statuses, path).toContain(status);
  await expect(
    page.getByText("This page could not be found.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(privateValue)).toHaveCount(0);
  return status;
}

async function replayOwnerServerAction(
  ownerPage: Page,
  foreignRequest: APIRequestContext,
  trigger: () => Promise<void>,
  beforeReplay?: () => Promise<void>,
  replayOrigin = appBaseUrl(),
): Promise<APIResponse> {
  const actionRequestPromise = ownerPage.waitForRequest(
    (request) =>
      request.method() === "POST" && Boolean(request.headers()["next-action"]),
  );
  await trigger();

  const capturedAction = await actionRequestPromise;
  const actionHeaders = capturedAction.headers();
  const actionId = actionHeaders["next-action"];
  const actionBody = capturedAction.postData();
  if (!actionId || !actionBody) {
    throw new Error("Could not capture the owner server action.");
  }
  const ownerResponse = await capturedAction.response();
  if (!ownerResponse?.ok()) {
    throw new Error("The owner server action did not complete successfully.");
  }
  await beforeReplay?.();

  return foreignRequest.post(capturedAction.url(), {
    headers: {
      accept: actionHeaders.accept ?? "text/x-component",
      "content-type":
        actionHeaders["content-type"] ?? "text/plain;charset=UTF-8",
      "next-action": actionId,
      ...(actionHeaders["next-router-state-tree"]
        ? {
            "next-router-state-tree": actionHeaders["next-router-state-tree"],
          }
        : {}),
      origin: replayOrigin,
      referer: ownerPage.url(),
      ...(actionHeaders.rsc ? { rsc: actionHeaders.rsc } : {}),
    },
    data: actionBody,
  });
}

test.describe("auth, accounts, and sessions", () => {
  test("company switch updates the server-side active company", async ({
    page,
  }) => {
    const owner = await signInAs(page.context(), { role: "owner" });
    const firstName = `QA Primary ${owner.userId}`;
    const first = await createCompany(page.context().request, {
      legalName: firstName,
    });
    const second = await createQaCompanyMembership(owner.userId, {
      legalName: `QA Secondary ${owner.userId}`,
    });

    await page.goto(`${appBaseUrl()}/dashboard`);
    await expect(
      page.getByRole("heading", { name: "Business overview" }),
    ).toBeVisible();
    const initialSessionResponse = await page
      .context()
      .request.get(`${accountsBaseUrl()}/api/auth/get-session`);
    const initialSessionBody: unknown = await initialSessionResponse.json();
    expect(initialSessionBody).toMatchObject({
      session: { activeCompanyId: first.companyId },
    });
    await page.getByRole("button", { name: new RegExp(firstName) }).click();
    const switchResponsePromise = page.waitForResponse((response) =>
      response.url().endsWith("/api/switch-company"),
    );
    await page
      .getByRole("menuitem", { name: `Switch to ${second.legalName}` })
      .click();
    const switchResponse = await switchResponsePromise;
    expect(switchResponse.status()).toBe(200);

    const sessionResponse = await page
      .context()
      .request.get(`${accountsBaseUrl()}/api/auth/get-session`);
    expect(sessionResponse.ok()).toBeTruthy();
    const sessionBody: unknown = await sessionResponse.json();
    expect(sessionBody).toMatchObject({
      session: { activeCompanyId: second.companyId },
    });
    await expect(
      page.getByRole("button", { name: new RegExp(second.legalName) }),
    ).toBeVisible();

    const csrfResponse = await page
      .context()
      .request.post(`${appBaseUrl()}/api/switch-company`, {
        headers: { origin: "https://evil.example" },
        data: { companyId: first.companyId },
      });
    expect(csrfResponse.status()).toBe(403);
    await expect(csrfResponse.json()).resolves.toMatchObject({
      error: "Invalid request origin",
    });
    const afterCsrfResponse = await page
      .context()
      .request.get(`${accountsBaseUrl()}/api/auth/get-session`);
    const afterCsrfBody: unknown = await afterCsrfResponse.json();
    expect(afterCsrfBody).toMatchObject({
      session: { activeCompanyId: second.companyId },
    });

    await page.screenshot({
      path: `${ensurePhaseThreeEvidenceDirectory()}/company-switch.png`,
      fullPage: true,
    });
  });

  test("another context signing out revokes the shared session", async ({
    browser,
    page,
  }) => {
    const signedIn = await signInAs(page.context(), { role: "owner" });
    await createCompany(page.context().request);
    await page.goto(`${appBaseUrl()}/dashboard`);
    await expect(
      page.getByRole("heading", { name: "Business overview" }),
    ).toBeVisible();

    const secondContext = await browser.newContext();
    try {
      await secondContext.addCookies(
        await page.context().cookies(accountsBaseUrl()),
      );
      const revokingPage = await secondContext.newPage();
      await revokingPage.goto(`${accountsBaseUrl()}/logout`);
      await expect(revokingPage).toHaveURL(`${accountsBaseUrl()}/`);

      const persistedSessions = await createDb()
        .select({ id: schema.session.id })
        .from(schema.session)
        .where(eq(schema.session.token, signedIn.sessionToken));
      expect(persistedSessions).toHaveLength(0);

      await page.goto(`${appBaseUrl()}/dashboard`);
      await expect(page).toHaveURL(
        new RegExp(`${accountsBaseUrl()}/sign-in\\?next=%2Fdashboard`),
      );
      await page.screenshot({
        path: `${ensurePhaseThreeEvidenceDirectory()}/revoked-session.png`,
        fullPage: true,
      });
    } finally {
      await secondContext.close();
    }
  });

  test("deactivated membership immediately blocks company pages", async ({
    page,
  }) => {
    const owner = await signInAs(page.context(), { role: "owner" });
    const company = await createCompany(page.context().request);
    await setQaMembershipActive(owner.userId, company.companyId, false);

    await page.goto(`${appBaseUrl()}/dashboard`);
    await expect(
      page.getByText("You cannot open this company", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Business overview" }),
    ).toHaveCount(0);

    const response = await page
      .context()
      .request.post(`${appBaseUrl()}/api/switch-company`, {
        headers: { origin: new URL(appBaseUrl()).origin },
        data: { companyId: company.companyId },
      });
    expect(response.status()).toBe(403);
    await page.screenshot({
      path: `${ensurePhaseThreeEvidenceDirectory()}/inactive-membership.png`,
      fullPage: true,
    });
  });

  test("cross-user company and entity access is denied", async ({
    browser,
  }) => {
    assertQaDatabase();
    const fixture = await createTwoCompanyFixture(browser);
    let privateImportJobId: string | null = null;
    try {
      const privatePartyName = `QA Private Party ${fixture.firstOwner.userId}`;
      const privateItemName = `QA Private Item ${fixture.firstOwner.userId}`;
      const privateVoucherNarration = `QA Private Entry ${fixture.firstOwner.userId}`;
      const privateChatTitle = `QA Private Chat ${fixture.firstOwner.userId}`;
      const privateReportName = `QA Private Report ${fixture.firstOwner.userId}`;
      const party = await createQaPartyAccount(
        fixture.firstCompany.companyId,
        privatePartyName,
      );
      const item = await createQaStockItem(
        fixture.firstCompany.companyId,
        privateItemName,
      );
      const scope = {
        companyId: fixture.firstCompany.companyId,
        userId: fixture.firstOwner.userId,
        period: {
          key: "custom" as const,
          from: "2026-04-01",
          to: "2027-03-31",
        },
      };
      const chatStore = createAiChatStore();
      const chat = await chatStore.create(scope, { title: privateChatTitle });
      const reportStore = createAiReportStore();
      const report = await reportStore.create(scope, {
        name: privateReportName,
        periodFrom: scope.period.from,
        periodTo: scope.period.to,
        blocks: [{ kind: "heading", text: `${privateReportName} contents` }],
      });
      const foreignScope = {
        ...scope,
        companyId: fixture.secondCompany.companyId,
        userId: fixture.secondOwner.userId,
      };
      const parties = createPartyService();
      const items = createStockMasters();
      expect((await parties.getParty(scope, party.accountId)).party?.name).toBe(
        privatePartyName,
      );
      expect(
        (await parties.getParty(foreignScope, party.accountId)).party,
      ).toBeNull();
      await expect(
        parties.updateParty(foreignScope, party.accountId, {
          name: "Foreign party overwrite",
        }),
      ).rejects.toThrow("This party no longer exists.");
      expect(await items.getItem(scope, item.itemId)).toMatchObject({
        id: item.itemId,
        name: privateItemName,
      });
      expect(await items.getItem(foreignScope, item.itemId)).toBeNull();
      await expect(
        items.updateItem(foreignScope, item.itemId, {
          name: "Foreign item overwrite",
        }),
      ).rejects.toThrow("This item no longer exists.");
      expect((await parties.getParty(scope, party.accountId)).party?.name).toBe(
        privatePartyName,
      );
      expect(await items.getItem(scope, item.itemId)).toMatchObject({
        id: item.itemId,
        name: privateItemName,
      });
      expect(await reportStore.share(foreignScope, report.id)).toBeNull();
      const share = await reportStore.share(scope, report.id);
      expect(share).not.toBeNull();
      if (!share) throw new Error("The owner's report could not be shared.");
      expect(await reportStore.getShared(share.token)).toMatchObject({
        name: privateReportName,
      });

      const accounts = await createDb()
        .select({ id: schema.account.id })
        .from(schema.account)
        .where(eq(schema.account.companyId, fixture.firstCompany.companyId))
        .limit(2);
      const [debitAccount, creditAccount] = accounts;
      if (!debitAccount || !creditAccount) {
        throw new Error(
          "QA company does not have two ledger accounts for a draft entry.",
        );
      }
      const createdVoucher = await withTenantTx(
        createSql(),
        fixture.firstCompany.companyId,
        fixture.firstOwner.userId,
        (tx) =>
          createDraftVoucher(tx, {
            companyId: fixture.firstCompany.companyId,
            userId: fixture.firstOwner.userId,
            voucherType: "journal",
            date: "2026-04-15",
            narration: privateVoucherNarration,
            lines: [
              { accountId: debitAccount.id, debit: "1.00", credit: "0.00" },
              { accountId: creditAccount.id, debit: "0.00", credit: "1.00" },
            ],
          }),
      );
      const [privateImportJob] = await createDb()
        .insert(schema.importJob)
        .values({
          userId: fixture.firstOwner.userId,
          companyId: fixture.firstCompany.companyId,
          sourceType: "tally_bridge",
          stage: "receiving",
          sourceCompany: "QA Private Import",
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        })
        .returning({ id: schema.importJob.id });
      if (!privateImportJob) {
        throw new Error("The private import job fixture was not created.");
      }
      privateImportJobId = privateImportJob.id;
      expect(await chatStore.get(foreignScope, chat.id)).toBeNull();
      expect(await reportStore.get(foreignScope, report.id)).toBeNull();

      const response = await fixture.firstContext.request.post(
        `${appBaseUrl()}/api/switch-company`,
        {
          headers: { origin: new URL(appBaseUrl()).origin },
          data: { companyId: fixture.secondCompany.companyId },
        },
      );
      expect(response.status()).toBe(403);
      await expect(response.json()).resolves.toMatchObject({
        error: "Invalid company or no active membership",
      });

      const membershipsResponse = await fixture.firstContext.request.get(
        `${appBaseUrl()}/api/memberships`,
      );
      expect(membershipsResponse.ok()).toBeTruthy();
      const memberships: unknown = await membershipsResponse.json();
      expect(memberships).toMatchObject({
        activeCompanyId: fixture.firstCompany.companyId,
        memberships: [{ companyId: fixture.firstCompany.companyId }],
      });
      expect(JSON.stringify(memberships)).not.toContain(
        fixture.secondCompany.companyId,
      );

      const secondMembershipsResponse = await fixture.secondContext.request.get(
        `${appBaseUrl()}/api/memberships`,
      );
      const secondMemberships: unknown = await secondMembershipsResponse.json();
      expect(secondMemberships).toMatchObject({
        activeCompanyId: fixture.secondCompany.companyId,
        memberships: [{ companyId: fixture.secondCompany.companyId }],
      });
      expect(JSON.stringify(secondMemberships)).not.toContain(
        fixture.firstCompany.companyId,
      );

      const secondPage = await fixture.secondContext.newPage();
      await secondPage.goto(`${appBaseUrl()}/vouchers`);
      await expect(
        secondPage.getByRole("heading", { name: "Entries", exact: true }),
      ).toBeVisible();
      await expect(secondPage.getByText(privateVoucherNarration)).toHaveCount(
        0,
      );
      await expectForeignRecordNotFound(
        secondPage,
        `/import/${privateImportJobId}`,
        "QA Private Import",
      );
      await secondPage.screenshot({
        path: `${ensurePhaseFourOneEvidenceDirectory()}/import-job-foreign-denied.png`,
        fullPage: true,
      });
      const foreignImportRun = await fixture.secondContext.request.post(
        `${appBaseUrl()}/api/import/${privateImportJobId}/run`,
        {
          headers: { origin: new URL(appBaseUrl()).origin },
          data: { idempotencyKey: "foreign-user-import-run" },
        },
      );
      expect(foreignImportRun.status()).toBe(404);
      expect(await foreignImportRun.text()).not.toContain("QA Private Import");
      await expectForeignRecordNotFound(
        secondPage,
        `/parties/${party.accountId}`,
        privatePartyName,
      );
      await secondPage.screenshot({
        path: `${ensurePhaseThreeEvidenceDirectory()}/cross-user-party-denied.png`,
        fullPage: true,
      });

      await expectForeignRecordNotFound(
        secondPage,
        `/items/${item.itemId}`,
        privateItemName,
      );
      await secondPage.screenshot({
        path: `${ensurePhaseThreeEvidenceDirectory()}/cross-user-item-denied.png`,
        fullPage: true,
      });

      const voucherStatus = await expectForeignRecordNotFound(
        secondPage,
        `/vouchers/${createdVoucher.voucher.id}`,
        privateVoucherNarration,
        [200, 404],
      );
      console.log(
        `Foreign voucher route returned HTTP ${voucherStatus} with the generic not-found page.`,
      );
      await secondPage.screenshot({
        path: `${ensurePhaseThreeEvidenceDirectory()}/cross-user-voucher-denied.png`,
        fullPage: true,
      });

      await expectForeignRecordNotFound(
        secondPage,
        `/assistant/${chat.id}`,
        privateChatTitle,
      );
      await secondPage.screenshot({
        path: `${ensurePhaseThreeEvidenceDirectory()}/cross-user-chat-denied.png`,
        fullPage: true,
      });

      await expectForeignRecordNotFound(
        secondPage,
        `/reports/ai/${report.id}`,
        privateReportName,
      );
      await secondPage.screenshot({
        path: `${ensurePhaseThreeEvidenceDirectory()}/cross-user-report-denied.png`,
        fullPage: true,
      });
      await expectForeignRecordNotFound(
        secondPage,
        "/share/report/not-a-token",
        privateReportName,
      );
      await secondPage.goto(`${appBaseUrl()}/share/report/${share.token}`);
      await expect(
        secondPage.getByRole("heading", {
          name: privateReportName,
          exact: true,
        }),
      ).toBeVisible();
      await secondPage.screenshot({
        path: `${ensurePhaseThreeEvidenceDirectory()}/public-shared-report.png`,
        fullPage: true,
      });

      const firstPage = await fixture.firstContext.newPage();
      await firstPage.goto(`${appBaseUrl()}/items`);
      const replayResponse = await replayOwnerServerAction(
        firstPage,
        fixture.secondContext.request,
        async () => {
          await firstPage
            .getByRole("button", { name: `Actions for ${privateItemName}` })
            .click();
          await firstPage
            .getByRole("menuitem", { name: "Edit details" })
            .click();
          await firstPage.getByRole("button", { name: "Save item" }).click();
        },
      );
      expect(replayResponse.status()).toBe(200);
      expect(await replayResponse.text()).not.toContain(privateItemName);
      expect(await items.getItem(scope, item.itemId)).toMatchObject({
        id: item.itemId,
        name: privateItemName,
      });

      await firstPage.goto(`${appBaseUrl()}/parties/${party.accountId}`);
      const foreignPartyActionResponse = await replayOwnerServerAction(
        firstPage,
        fixture.secondContext.request,
        async () => {
          await firstPage.getByRole("button", { name: "Edit" }).click();
          await firstPage.getByRole("button", { name: "Save party" }).click();
        },
      );
      expect(foreignPartyActionResponse.status()).toBe(200);
      expect(await foreignPartyActionResponse.text()).not.toContain(
        privatePartyName,
      );
      expect((await parties.getParty(scope, party.accountId)).party?.name).toBe(
        privatePartyName,
      );

      await firstPage.goto(`${appBaseUrl()}/reports/ai/${report.id}`);
      const reportShareInput = firstPage.getByRole("textbox");
      const originalOwnerShareLink = await reportShareInput.inputValue();
      let ownerShareToken: string | null = null;
      const foreignReportShareResponse = await replayOwnerServerAction(
        firstPage,
        fixture.secondContext.request,
        async () => {
          await firstPage
            .getByRole("button", { name: "Create a new link" })
            .click();
        },
        async () => {
          await expect(reportShareInput).not.toHaveValue(
            originalOwnerShareLink,
          );
          const shareLink = await reportShareInput.inputValue();
          ownerShareToken = shareLink.split("/").at(-1) ?? null;
        },
      );
      expect(foreignReportShareResponse.status()).toBe(200);
      expect(await foreignReportShareResponse.text()).not.toContain(
        privateReportName,
      );
      expect(ownerShareToken).toMatch(/^[a-f0-9]{32}$/);
      if (!ownerShareToken) {
        throw new Error(
          "The owner report share action did not produce a token.",
        );
      }
      expect((await reportStore.get(scope, report.id))?.shareToken).toBe(
        ownerShareToken,
      );
      expect(await reportStore.getShared(ownerShareToken)).toMatchObject({
        name: privateReportName,
      });

      let shareTokenBeforeCsrfReplay: string | null = null;
      const csrfServerActionResponse = await replayOwnerServerAction(
        firstPage,
        fixture.firstContext.request,
        async () => {
          await firstPage
            .getByRole("button", { name: "Create a new link" })
            .click();
        },
        async () => {
          shareTokenBeforeCsrfReplay =
            (await reportStore.get(scope, report.id))?.shareToken ?? null;
        },
        "https://attacker.example",
      );
      expect(csrfServerActionResponse.status()).toBe(500);
      expect(shareTokenBeforeCsrfReplay).toMatch(/^[a-f0-9]{32}$/);
      expect((await reportStore.get(scope, report.id))?.shareToken).toBe(
        shareTokenBeforeCsrfReplay,
      );

      const ownerQuestion = "How much did I sell in this financial year?";
      let ownerChatMessageCount: number | null = null;
      const foreignChatActionResponse = await replayOwnerServerAction(
        firstPage,
        fixture.secondContext.request,
        async () => {
          await firstPage.goto(`${appBaseUrl()}/assistant/${chat.id}`);
          await firstPage
            .getByRole("textbox", { name: "Ask about your books" })
            .fill(ownerQuestion);
          await firstPage
            .getByRole("button", { name: "Ask", exact: true })
            .click();
        },
        async () => {
          const ownerChat = await chatStore.get(scope, chat.id);
          expect(
            ownerChat?.messages.some(
              (message) => message.content === ownerQuestion,
            ),
          ).toBe(true);
          ownerChatMessageCount = ownerChat?.messages.length ?? null;
        },
      );
      expect(foreignChatActionResponse.status()).toBe(200);
      const foreignChatActionBody = await foreignChatActionResponse.text();
      expect(foreignChatActionBody).not.toContain(privateChatTitle);
      expect(foreignChatActionBody).not.toContain(ownerQuestion);
      if (ownerChatMessageCount === null) {
        throw new Error("The owner chat action did not persist its messages.");
      }
      const ownerChatAfterReplay = await chatStore.get(scope, chat.id);
      expect(ownerChatAfterReplay?.messages).toHaveLength(
        ownerChatMessageCount,
      );

      await firstPage.goto(
        `${appBaseUrl()}/vouchers/${createdVoucher.voucher.id}`,
      );
      const foreignVoucherActionResponse = await replayOwnerServerAction(
        firstPage,
        fixture.secondContext.request,
        async () => {
          await expect(
            firstPage.getByPlaceholder(
              "Detailed description of the transaction...",
            ),
          ).toHaveValue(privateVoucherNarration);
          await firstPage.getByRole("button", { name: /Save Draft/ }).click();
        },
      );
      expect(foreignVoucherActionResponse.status()).toBe(200);
      expect(await foreignVoucherActionResponse.text()).not.toContain(
        privateVoucherNarration,
      );
      const [ownerVoucherAfterReplay] = await createDb()
        .select({
          narration: schema.voucher.narration,
          status: schema.voucher.status,
        })
        .from(schema.voucher)
        .where(
          and(
            eq(schema.voucher.id, createdVoucher.voucher.id),
            eq(schema.voucher.companyId, fixture.firstCompany.companyId),
          ),
        )
        .limit(1);
      expect(ownerVoucherAfterReplay).toEqual({
        narration: privateVoucherNarration,
        status: "draft",
      });

      await firstPage.goto(`${appBaseUrl()}/assistant/${chat.id}`);
      await expect(
        firstPage.getByRole("heading", { name: privateChatTitle }),
      ).toBeVisible();
      await firstPage.goto(`${appBaseUrl()}/reports/ai/${report.id}`);
      await expect(
        firstPage.getByRole("heading", {
          name: privateReportName,
          exact: true,
        }),
      ).toBeVisible();
      await firstPage.goto(
        `${appBaseUrl()}/vouchers/${createdVoucher.voucher.id}`,
      );
      await expect(
        firstPage.getByPlaceholder(
          "Detailed description of the transaction...",
        ),
      ).toHaveValue(privateVoucherNarration);
      await firstPage.goto(`${appBaseUrl()}/vouchers`);
      await expect(
        firstPage.getByRole("heading", { name: "Entries", exact: true }),
      ).toBeVisible();
      await expect(firstPage.getByText(privateVoucherNarration)).toBeVisible();
      await firstPage.goto(`${appBaseUrl()}/dashboard`);
      await expect(
        firstPage.getByRole("heading", { name: "Business overview" }),
      ).toBeVisible();
      await firstPage.screenshot({
        path: `${ensurePhaseThreeEvidenceDirectory()}/cross-user-company-denied.png`,
        fullPage: true,
      });
    } finally {
      try {
        if (privateImportJobId) {
          await createDb()
            .delete(schema.importJob)
            .where(eq(schema.importJob.id, privateImportJobId));
        }
      } finally {
        await fixture.close();
      }
    }
  });
});
