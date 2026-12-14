import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { signInAs } from "./support/qa-session";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const outDir = resolve(process.cwd(), "../../artifacts/qa/Q9");

test.describe("Phase Q9: Zero-Click GSTIN/IFSC/PIN Auto-Fill & Spacious Onboarding", () => {
  test("verifies favicon 200s, zero console/overlay errors, GSTIN/PIN/IFSC auto-fill, AI accent clearing, and captures light/dark screenshots", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    mkdirSync(outDir, { recursive: true });

    // 1. Verify favicon.ico & icon.svg return 200 on both apps
    for (const origin of [accountsUrl, appUrl]) {
      const fav = await page.request.get(`${origin}/favicon.ico`);
      expect(fav.status(), `${origin}/favicon.ico`).toBe(200);
      const svg = await page.request.get(`${origin}/icon.svg`);
      expect(svg.status(), `${origin}/icon.svg`).toBe(200);
    }

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => {
      pageErrors.push(err instanceof Error ? err.message : String(err));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await signInAs(page.context(), { name: "Q9 Onboarding Tester" });

    // Desktop 1440x900 walkthrough
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${accountsUrl}/onboarding?new=1`, {
      waitUntil: "networkidle",
    });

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

    // Zero blocking "Fetch from GSTIN" button
    await expect(
      page.getByRole("button", { name: /Fetch from GSTIN/i }),
    ).toHaveCount(0);

    // Screenshot initial state (light 1440x900)
    await page.screenshot({
      path: resolve(outDir, "onboarding-step3-initial-light-1440x900.png"),
      fullPage: true,
    });

    const inputControl = (selector: string) =>
      page.locator('[data-slot="input-control"]').filter({
        has: page.locator(selector),
      });

    // Zero-click GSTIN auto-fill (Mod-36 + deterministic fallback in QA_MODE)
    await page.locator("#wiz-gstin").fill("27AAACP2997H1Z3");
    await expect(page.locator("#wiz-state")).toHaveAttribute(
      "data-ai",
      "true",
      { timeout: 10_000 },
    );
    await expect(page.locator("#wiz-constitution")).toHaveAttribute(
      "data-ai",
      "true",
    );
    await expect(inputControl("#wiz-email")).toHaveAttribute("data-ai", "true");

    // Screenshot GSTIN auto-filled state (light 1440x900)
    await page.screenshot({
      path: resolve(outDir, "onboarding-step3-gstin-light-1440x900.png"),
      fullPage: true,
    });

    // Verify manual edit immediately clears AI accent & protects field
    await page.locator("#wiz-legal-name").fill("Sharma Custom Works Pvt Ltd");
    await expect(inputControl("#wiz-legal-name")).not.toHaveAttribute(
      "data-ai",
      "true",
    );

    // Zero-click PIN code auto-fill (110001 -> New Delhi, Delhi 07)
    await page.locator("#wiz-pincode").fill("110001");
    await expect(page.locator("#wiz-city")).toHaveValue("New Delhi", {
      timeout: 10_000,
    });
    await expect(inputControl("#wiz-city")).toHaveAttribute("data-ai", "true");
    await expect(page.locator("#wiz-state")).toContainText("Delhi (07)");

    // Open searchable State combobox: verify search auto-focus & zero "+ Create"
    await page.locator("#wiz-state").click();
    const stateSearch = page.getByPlaceholder(/Search state or code/i);
    await expect(stateSearch).toBeVisible();
    await expect(stateSearch).toBeFocused();
    await expect(page.getByText(/\+\s*Create/i)).toHaveCount(0);
    await page.keyboard.press("Escape");

    // Expand collapsed Bank & Opening Balances accordion & verify zero-click IFSC auto-fill
    await page
      .getByRole("button", { name: /Add bank account & opening balances/i })
      .click();
    await page.locator("#wiz-ifsc").fill("HDFC0000001");
    await expect(page.locator("#wiz-bank")).toHaveValue(/HDFC Bank/i, {
      timeout: 10_000,
    });
    await expect(inputControl("#wiz-bank")).toHaveAttribute("data-ai", "true");

    await page.screenshot({
      path: resolve(outDir, "onboarding-step3-bank-light-1440x900.png"),
      fullPage: true,
    });

    // Dark mode desktop screenshot
    await page.evaluate(() => {
      document.documentElement.classList.add("dark");
      document.documentElement.classList.remove("light");
    });
    await page.waitForTimeout(200);
    await page.screenshot({
      path: resolve(outDir, "onboarding-step3-bank-dark-1440x900.png"),
      fullPage: true,
    });

    // Mobile 390x844 light + dark screenshots
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.add("light");
    });
    await page.waitForTimeout(200);
    await page.screenshot({
      path: resolve(outDir, "onboarding-step3-mobile-light-390x844.png"),
      fullPage: false,
    });
    await page.evaluate(() => {
      document.documentElement.classList.add("dark");
      document.documentElement.classList.remove("light");
    });
    await page.waitForTimeout(200);
    await page.screenshot({
      path: resolve(outDir, "onboarding-step3-mobile-dark-390x844.png"),
      fullPage: false,
    });

    // Assert zero Next.js error overlays, page errors, or console errors
    const overlayCount = await page
      .locator("#__next-error__, nextjs-portal")
      .evaluateAll(
        (els) =>
          els.filter((el) =>
            /error|exception|hydration|unhandled/i.test(
              el.shadowRoot?.textContent ?? el.textContent ?? "",
            ),
          ).length,
      );
    expect(overlayCount).toBe(0);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
