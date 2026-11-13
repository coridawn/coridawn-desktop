import { expect, test } from "@playwright/test";
import {
  appBaseUrl,
  createCompany,
  signInAs,
} from "../../../../app/e2e/support/qa-session";

const app = appBaseUrl();
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";

test.describe("Redirect matrix", () => {
  test("default Google sign-in callbacks stay on the accounts app", async ({
    page,
  }) => {
    let signInRequest: { callbackURL?: string } | undefined;
    await page.route(`${accounts}/api/auth/sign-in/social`, async (route) => {
      signInRequest = route.request().postDataJSON() as {
        callbackURL?: string;
      };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "{}",
      });
    });

    for (const path of ["/sign-in", "/onboarding"]) {
      signInRequest = undefined;
      await page.goto(`${accounts}${path}`);
      await page.getByRole("button", { name: "Sign in with Google" }).click();
      await expect
        .poll(() => signInRequest?.callbackURL)
        .toBe(`${accounts}/onboarding`);
    }
  });

  test("a session created by accounts is verified by the app runtime", async ({
    page,
  }) => {
    const qaSecret = process.env.QA_SESSION_SECRET;
    if (!qaSecret) {
      throw new Error("QA_SESSION_SECRET is required for this cross-app test.");
    }

    const createSessionResponse = await page.context().request.post(
      `${accounts}/api/_qa/session`,
      {
        headers: { "x-qa-session-secret": qaSecret },
        data: { name: "Cross-app session test" },
      },
    );
    expect(createSessionResponse.ok()).toBeTruthy();
    const createdSession = (await createSessionResponse.json()) as {
      userId: string;
    };

    for (const origin of [accounts, app]) {
      const sessionResponse = await page
        .context()
        .request.get(`${origin}/api/auth/get-session`);
      expect(sessionResponse.ok()).toBeTruthy();
      const session = (await sessionResponse.json()) as {
        user?: { id?: string };
      } | null;
      expect(session?.user?.id).toBe(createdSession.userId);
    }
  });

  test("signed out app visit redirects to sign-in and preserves ?next=", async ({
    page,
  }) => {
    await page.goto(`${app}/dashboard`);
    const url = new URL(page.url());
    expect(url.origin).toBe(accounts);
    expect(url.pathname).toBe("/sign-in");
    expect(url.searchParams.get("next")).toBe("/dashboard");
  });

  test("signed in with no companies is sent to onboarding", async ({
    page,
  }) => {
    await signInAs(page.context(), { role: "owner" });
    await page.goto(`${app}/dashboard`);
    await expect(page).toHaveURL(`${accounts}/onboarding`);
    await expect(
      page.getByRole("heading", { name: "How would you like to start?" }),
    ).toBeVisible();
  });

  test("signed in with a company opens that company's dashboard", async ({
    page,
  }) => {
    await signInAs(page.context(), { role: "owner" });
    const company = await createCompany(page.context().request);
    await page.goto(`${app}/dashboard`);
    await expect(
      page.getByRole("heading", { name: "Business overview" }),
    ).toBeVisible();

    const sessionResponse = await page
      .context()
      .request.get(`${accounts}/api/auth/get-session`);
    expect(sessionResponse.ok()).toBeTruthy();
    const sessionBody: unknown = await sessionResponse.json();
    expect(sessionBody).toMatchObject({
      session: { activeCompanyId: company.companyId },
    });
  });

  test("new company below the limit becomes the active company", async ({
    page,
  }) => {
    await signInAs(page.context(), { role: "owner" });
    await page.goto(`${accounts}/onboarding?mode=new`);
    await expect(
      page.getByRole("heading", { name: "How would you like to start?" }),
    ).toBeVisible();

    const company = await createCompany(page.context().request, {
      businessType: "sole_proprietorship",
    });
    const sessionResponse = await page
      .context()
      .request.get(`${accounts}/api/auth/get-session`);
    const sessionBody: unknown = await sessionResponse.json();
    expect(sessionBody).toMatchObject({
      session: { activeCompanyId: company.companyId },
    });

    await page.goto(`${app}/dashboard`);
    await expect(
      page.getByRole("heading", { name: "Business overview" }),
    ).toBeVisible();
  });

  test("company creation at the free-plan limit opens billing", async ({
    page,
  }) => {
    await signInAs(page.context(), { role: "owner" });
    await createCompany(page.context().request);

    await page.goto(`${accounts}/onboarding?mode=new`);
    await page.getByText("Start fresh").click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page
      .getByPlaceholder("Acme Technologies Pvt Ltd")
      .fill("QA Limited Company");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(
      page.getByRole("heading", { name: "Company Logo & Branding" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Review & Finish" }).click();
    await expect(page.getByText("Ready to Launch")).toBeVisible();
    await page.getByRole("button", { name: "Launch Company" }).click();
    await expect(page).toHaveURL(`${app}/billing?reason=company_limit`);
    await expect(
      page.getByRole("heading", { name: "Company limit reached" }),
    ).toBeVisible();
  });

  test("sign-out removes app access", async ({ page }) => {
    await signInAs(page.context(), { role: "owner" });
    await createCompany(page.context().request);
    await page.goto(`${app}/dashboard`);
    await expect(
      page.getByRole("heading", { name: "Business overview" }),
    ).toBeVisible();

    await page.goto(`${accounts}/logout`);
    await expect(page).toHaveURL(`${accounts}/`);
    await page.goto(`${app}/dashboard`);
    const url = new URL(page.url());
    expect(url.pathname).toBe("/sign-in");
    expect(url.searchParams.get("next")).toBe("/dashboard");
  });

  test("tampered next=https://evil.example is ignored", async ({ page }) => {
    await page.goto(`${accounts}/sign-in?next=https://evil.example`);
    const url = new URL(page.url());
    expect(url.origin).toBe(accounts);
    expect(url.pathname).toBe("/sign-in");
    expect(url.searchParams.has("next")).toBe(false);
    expect(url.href).not.toContain("evil.example");
  });

  test("test-only session routes are absent from production builds", async ({
    page,
  }) => {
    for (const origin of [app, accounts]) {
      const response = await page.request.post(`${origin}/api/_qa/session`, {
        data: { name: "must not create a production session" },
      });
      expect(response.status()).toBe(404);
    }
  });
});
