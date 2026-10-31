import { expect, test } from "@playwright/test";
import {
  accountsBaseUrl,
  appBaseUrl,
  createCompany,
  createQaPartyAccount,
  createQaStockItem,
  createQaCompanyMembership,
  createTwoCompanyFixture,
  ensurePhaseThreeEvidenceDirectory,
  setQaMembershipActive,
  signInAs,
} from "../support/qa-session";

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
    await page.getByRole("menuitem", { name: firstName }).click();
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

    await page.screenshot({
      path: `${ensurePhaseThreeEvidenceDirectory()}/company-switch.png`,
      fullPage: true,
    });
  });

  test("another context signing out revokes the shared session", async ({
    browser,
    page,
  }) => {
    await signInAs(page.context(), { role: "owner" });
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
        data: { companyId: company.companyId },
      });
    expect(response.status()).toBe(403);
    await page.screenshot({
      path: `${ensurePhaseThreeEvidenceDirectory()}/inactive-membership.png`,
      fullPage: true,
    });
  });

  test("one user cannot switch to another user's company", async ({
    browser,
  }) => {
    const fixture = await createTwoCompanyFixture(browser);
    try {
      const privatePartyName = `QA Private Party ${fixture.firstOwner.userId}`;
      const privateItemName = `QA Private Item ${fixture.firstOwner.userId}`;
      const party = await createQaPartyAccount(
        fixture.firstCompany.companyId,
        privatePartyName,
      );
      const item = await createQaStockItem(
        fixture.firstCompany.companyId,
        privateItemName,
      );

      const response = await fixture.firstContext.request.post(
        `${appBaseUrl()}/api/switch-company`,
        { data: { companyId: fixture.secondCompany.companyId } },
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
      const partyResponse = await secondPage.goto(
        `${appBaseUrl()}/parties/${party.accountId}`,
      );
      expect(partyResponse?.status()).toBe(404);
      await expect(
        secondPage.getByText("This page could not be found.", { exact: true }),
      ).toBeVisible();
      await expect(secondPage.getByText(privatePartyName)).toHaveCount(0);
      await secondPage.screenshot({
        path: `${ensurePhaseThreeEvidenceDirectory()}/cross-user-party-denied.png`,
        fullPage: true,
      });

      const itemResponse = await secondPage.goto(
        `${appBaseUrl()}/items/${item.itemId}`,
      );
      expect(itemResponse?.status()).toBe(404);
      await expect(secondPage.getByText(privateItemName)).toHaveCount(0);
      await secondPage.screenshot({
        path: `${ensurePhaseThreeEvidenceDirectory()}/cross-user-item-denied.png`,
        fullPage: true,
      });

      const firstPage = await fixture.firstContext.newPage();
      await firstPage.goto(`${appBaseUrl()}/dashboard`);
      await expect(
        firstPage.getByRole("heading", { name: "Business overview" }),
      ).toBeVisible();
      await firstPage.screenshot({
        path: `${ensurePhaseThreeEvidenceDirectory()}/cross-user-company-denied.png`,
        fullPage: true,
      });
    } finally {
      await fixture.close();
    }
  });
});
