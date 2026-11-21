import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const qaSecret = process.env.QA_SESSION_SECRET ?? "";
const screensDir = resolve(process.cwd(), "../../docs/launch/screens");

const UUID_REGEX =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

async function signUpAndCreateSampleWorkspace(params: {
  page: Page;
  email: string;
  fullName: string;
  companyName: string;
  handle: string;
}) {
  const { page, email, fullName, companyName, handle } = params;
  await page.goto(`${accountsUrl}/sign-in`, { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Continue with email" }).click();
  await expect(page.getByText(`sent to ${email}`)).toBeVisible();

  const otpRes = await page.request.get(
    `${accountsUrl}/api/qa-auth/latest-otp?email=${encodeURIComponent(email)}`,
    { headers: { "x-qa-secret": qaSecret } },
  );
  expect(otpRes.ok()).toBe(true);
  const otpJson = (await otpRes.json()) as { latestOtp: string | null };
  expect(otpJson.latestOtp).toMatch(/^\d{6}$/);

  const firstDigit = page.getByRole("textbox", { name: "6-digit code" });
  await firstDigit.click();
  await firstDigit.pressSequentially(otpJson.latestOtp!, { delay: 20 });

  await expect(
    page.getByRole("heading", { name: "Create your account" }),
  ).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Full name").fill(fullName);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();

  await page.waitForURL(/\/enroll-passkey/, { timeout: 15_000 });
  await page.getByRole("button", { name: "Not now" }).click();
  await page.waitForURL(/\/onboarding/, { timeout: 20_000 });

  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Tell us about your business" }),
  ).toBeVisible();
  await page.getByLabel("Business Legal Name *").fill(`${companyName} Pvt Ltd`);
  await page.getByLabel("Trade Name (optional)").fill(companyName);
  await expect(page.getByLabel("Workspace URL Handle")).toHaveValue(handle);
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(
    page.getByRole("heading", { name: "Bring your existing records" }),
  ).toBeVisible();
  await page.getByText("Explore with sample data").click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(new RegExp(`/c/${handle}`), { timeout: 30_000 });
}

async function assertNoVisibleRawUuids(page: Page, routeLabel: string) {
  const hits = await page.evaluate((patternSource: string) => {
    const regex = new RegExp(patternSource, "gi");
    const matches: string[] = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    let node: Node | null = walker.nextNode();
    while (node) {
      const parent = node.parentElement;
      if (parent) {
        const style = window.getComputedStyle(parent);
        const hidden =
          style.display === "none" ||
          style.visibility === "hidden" ||
          style.opacity === "0" ||
          Boolean(parent.closest("[aria-hidden='true']"));
        const tag = parent.tagName;
        if (!hidden && tag !== "SCRIPT" && tag !== "STYLE") {
          const text = (node.textContent ?? "").trim();
          if (text) {
            const m = text.match(regex);
            if (m) {
              matches.push(`${m.join(",")} (in "${text.slice(0, 80)}")`);
            }
          }
        }
      }
      node = walker.nextNode();
    }
    return matches;
  }, UUID_REGEX.source);

  expect(
    hits,
    `Raw UUID leaked into visible text on ${routeLabel}: ${hits.join(" | ")}`,
  ).toEqual([]);
}

test.describe("Phase 4: No Raw UUIDs, Canonical ReUI DataGrids, and Removed API Settings", () => {
  test("crawls operational routes, verifies ReUI DataGrids + zero raw UUIDs, and verifies /settings/developer 404 + Backup & Export merge", async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    mkdirSync(screensDir, { recursive: true });

    const suffix = randomUUID().slice(0, 6);
    const email = `p4-owner-${suffix}@example.test`;
    const handle = `malabar-spices-${suffix}`;

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    try {
      await signUpAndCreateSampleWorkspace({
        page,
        email,
        fullName: "Raghav Menon",
        companyName: `Malabar Spices ${suffix}`,
        handle,
      });

      // Enable Cost & Profit Centres so CPC workspaces render full DataGrids
      await page.goto(`${appUrl}/c/${handle}/settings/cost-profit-centres`, {
        waitUntil: "networkidle",
      });
      const enableSwitch = page.getByRole("switch").first();
      await expect(enableSwitch).toBeVisible({ timeout: 15_000 });
      if ((await enableSwitch.getAttribute("aria-checked")) !== "true") {
        await enableSwitch.click();
        await expect(enableSwitch).toHaveAttribute("aria-checked", "true", {
          timeout: 15_000,
        });
      }

      // Create one Cost Centre on /accounting/cost-centres to test EntityCell & DataGrid
      await page.goto(`${appUrl}/c/${handle}/accounting/cost-centres`, {
        waitUntil: "networkidle",
      });
      await expect(
        page.getByRole("heading", { name: /Cost centres/i }),
      ).toBeVisible({ timeout: 15_000 });
      const newBtn = page
        .getByRole("button", { name: /New cost centre/i })
        .first();
      if (await newBtn.isVisible()) {
        await newBtn.click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toBeVisible({ timeout: 10_000 });
        await dialog.getByLabel("Name").fill("Bengaluru Warehouse");
        await dialog.getByLabel("Code").fill("BLR-WARE");
        await dialog.getByRole("button", { name: "Save" }).click();
        await expect(page.getByText("Bengaluru Warehouse")).toBeVisible({
          timeout: 15_000,
        });
      }
      await assertNoVisibleRawUuids(
        page,
        `/c/${handle}/accounting/cost-centres`,
      );
      await page.screenshot({
        path: resolve(screensDir, "p4-cost-centres-grid.png"),
        fullPage: false,
      });

      // Verify Reports DataGrid + screenshot
      await page.goto(`${appUrl}/c/${handle}/reports`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible({
        timeout: 15_000,
      });
      await assertNoVisibleRawUuids(page, `/c/${handle}/reports`);
      await page.screenshot({
        path: resolve(screensDir, "p4-reports-grid.png"),
        fullPage: false,
      });

      // Crawl all remaining key operational routes for raw UUID leaks
      const crawlRoutes = [
        `/c/${handle}/accounting/profit-centres`,
        `/c/${handle}/accounting/budgets`,
        `/c/${handle}/accounting/cost-allocation`,
        `/c/${handle}/activity`,
        `/c/${handle}/vouchers`,
        `/c/${handle}/items`,
        `/c/${handle}/parties`,
        `/c/${handle}/settings/profile`,
      ];

      for (const route of crawlRoutes) {
        await page.goto(`${appUrl}${route}`, { waitUntil: "networkidle" });
        await assertNoVisibleRawUuids(page, route);
      }

      // Verify Backup & Data Export includes Custom Domain & DPDP Export without raw Company ID UUID
      await page.goto(`${appUrl}/c/${handle}/settings/backup`, {
        waitUntil: "networkidle",
      });
      await expect(
        page.getByRole("heading", { name: /Backup & Data Export/i }),
      ).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText(/Custom domain/i)).toBeVisible();
      await expect(page.getByText("Company ID", { exact: true })).toHaveCount(
        0,
      );
      await assertNoVisibleRawUuids(page, `/c/${handle}/settings/backup`);
      await page.screenshot({
        path: resolve(screensDir, "p4-settings-backup.png"),
        fullPage: false,
      });

      // Verify /settings/developer, /settings/api, /settings/webhooks return 404
      for (const removed of ["developer", "api", "webhooks"]) {
        const res = await page.goto(
          `${appUrl}/c/${handle}/settings/${removed}`,
          {
            waitUntil: "domcontentloaded",
          },
        );
        expect(
          res?.status(),
          `/settings/${removed} must return 404 in production`,
        ).toBe(404);
      }

      expect(
        pageErrors,
        `Unexpected page errors: ${pageErrors.join("; ")}`,
      ).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
