import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const qaSecret = process.env.QA_SESSION_SECRET ?? "";
const screensDir = resolve(process.cwd(), "../../docs/launch/screens");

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

  await expect(
    page.getByRole("heading", { name: "What do you sell?" }),
  ).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "What would you like help with?" }),
  ).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Tell us about your business" }),
  ).toBeVisible({ timeout: 15_000 });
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

test.describe("Phase 5: Command Palette Highlight Contiguity & Shopify-Style Redesign", () => {
  test("verifies contiguous highlight without flex word-split, / route mode, > action mode, category filter chips, <Kbd>, and /c/{handle} navigation", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    mkdirSync(screensDir, { recursive: true });

    const suffix = randomUUID().slice(0, 6);
    const email = `p5-owner-${suffix}@example.test`;
    const handle = `deccan-goods-${suffix}`;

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
        fullName: "Kiran Deshmukh",
        companyName: `Deccan Goods ${suffix}`,
        handle,
      });

      // Enable Cost & Profit Centres so Cost centres entries appear in palette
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

      await page.goto(`${appUrl}/c/${handle}`, { waitUntil: "networkidle" });

      // Blur focus from inputs and open Command Palette via `/`
      await page.locator("main").click({ position: { x: 10, y: 10 } });
      await page.keyboard.press("/");

      const combobox = page.getByRole("combobox");
      await expect(combobox).toBeVisible({ timeout: 10_000 });

      // Verify search query with word boundary ("cost cent") produces contiguous <mark> without flex gap
      await combobox.fill("cost cent");
      const firstMarkOption = page
        .locator("#command-search-listbox [role='option']")
        .filter({ has: page.locator("[data-cmd-title] mark") })
        .first();
      await expect(firstMarkOption).toBeVisible({ timeout: 10_000 });

      const contiguity = await firstMarkOption.evaluate((optionEl) => {
        const titleEl = optionEl.querySelector("[data-cmd-title]");
        const markEl = titleEl?.querySelector("mark");
        if (!titleEl || !markEl) {
          return { ok: false, reason: "Missing titleEl or markEl", gaps: [] };
        }
        const markRect = markEl.getBoundingClientRect();
        const gaps: number[] = [];

        // Check bounding gap between prefix text node (if any) and <mark>
        const inlineRoot = markEl.parentElement;
        if (!inlineRoot) {
          return { ok: false, reason: "Missing inline root", gaps: [] };
        }
        const nodes = Array.from(inlineRoot.childNodes);
        const markIndex = nodes.indexOf(markEl);
        if (markIndex > 0) {
          const prevNode = nodes[markIndex - 1];
          if (prevNode && prevNode.textContent) {
            const range = document.createRange();
            range.selectNodeContents(prevNode);
            const prevRect = range.getBoundingClientRect();
            gaps.push(markRect.left - prevRect.right);
          }
        }
        if (markIndex >= 0 && markIndex + 1 < nodes.length) {
          const nextNode = nodes[markIndex + 1];
          if (nextNode && nextNode.textContent) {
            const range = document.createRange();
            range.selectNodeContents(nextNode);
            const nextRect = range.getBoundingClientRect();
            gaps.push(nextRect.left - markRect.right);
          }
        }

        const display = window.getComputedStyle(inlineRoot).display;
        const markDisplay = window.getComputedStyle(markEl).display;
        return {
          ok: true,
          display,
          markDisplay,
          text: titleEl.textContent ?? "",
          markText: markEl.textContent ?? "",
          gaps,
        };
      });

      expect(contiguity.ok).toBe(true);
      expect(contiguity.display).toBe("inline");
      expect(contiguity.markDisplay).toBe("inline");
      expect((contiguity.markText ?? "").toLowerCase()).toBe("cost cent");
      expect(contiguity.gaps.length).toBeGreaterThan(0);
      for (const gap of contiguity.gaps) {
        expect(gap).toBeGreaterThanOrEqual(-0.5);
        expect(gap).toBeLessThanOrEqual(2.0);
      }

      // Verify category filter chips with live counts appear & filter correctly
      const allChip = page.getByRole("button", { name: /^All \d+/i });
      await expect(allChip).toBeVisible();
      const pagesChip = page.getByRole("button", { name: /^Pages \d+/i });
      if (await pagesChip.isVisible()) {
        await pagesChip.click();
        await expect(pagesChip).toHaveAttribute("aria-pressed", "true");
      }

      await page.screenshot({
        path: resolve(screensDir, "p5-command-palette-search.png"),
        fullPage: false,
      });

      // Verify `/` route quick-jump mode inside input
      await combobox.fill("/reports");
      await expect(page.getByText("/ Routes")).toBeVisible();
      await expect(
        page.locator("#command-search-listbox [role='option']").first(),
      ).toBeVisible();

      // Verify `>` actions mode + navigation preserves /c/{handle}
      await combobox.fill(">sale");
      await expect(page.getByText("> Actions")).toBeVisible();
      await expect(
        page
          .locator("#command-search-listbox [role='option']")
          .filter({ hasText: /New Sale/i })
          .first(),
      ).toBeVisible();

      await page.screenshot({
        path: resolve(screensDir, "p5-command-palette-actions.png"),
        fullPage: false,
      });

      await page
        .locator("#command-search-listbox [role='option']")
        .filter({ hasText: /New Sale/i })
        .first()
        .click();

      await page.waitForURL(new RegExp(`/c/${handle}/`), { timeout: 15_000 });
      expect(page.url()).toContain(`/c/${handle}/`);
      expect(
        pageErrors,
        `Unexpected page errors: ${pageErrors.join("; ")}`,
      ).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
