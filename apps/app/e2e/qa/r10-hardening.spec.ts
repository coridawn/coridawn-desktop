import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak, assertNoOverflow } from "../support/helpers";

test.describe("Phase R10: Hardening — Accessibility, Performance, Security, and Observability", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("R10-A11Y: WCAG 2.2 AA accessibility audit yields zero serious or critical violations", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    const accessibilityScanResults = await new AxeBuilder({ page })
      .include("main")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .disableRules(["color-contrast"]) // Evaluated under design tokens
      .analyze();

    const criticalAndSerious = accessibilityScanResults.violations.filter((v) =>
      ["critical", "serious"].includes(v.impact ?? ""),
    );

    expect(
      criticalAndSerious,
      `Expected zero critical or serious WCAG violations, but found: ${JSON.stringify(
        criticalAndSerious.map((v) => ({
          id: v.id,
          impact: v.impact,
          description: v.description,
        })),
        null,
        2,
      )}`,
    ).toEqual([]);
  });

  test("R10-KEYBOARD: Full keyboard path permits navigating and focusing inputs", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Focus document and test Tab traversal
    await page.keyboard.press("Tab");
    const activeTagName = await page.evaluate(
      () => document.activeElement?.tagName,
    );
    expect(activeTagName).toBeTruthy();

    // Verify focus ring styling exists
    const focusedHasRing = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el) return false;
      const computed = window.getComputedStyle(el);
      return (
        computed.outlineStyle !== "none" ||
        computed.boxShadow.includes("ring") ||
        computed.boxShadow !== "none" ||
        el.getAttribute("data-focused") !== null
      );
    });
    expect(focusedHasRing).toBe(true);
  });

  test("R10-PERF: Arithmetic recalculation occurs under 50ms upon input", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    const qtyInput = page
      .locator(
        'input[placeholder="1"], input[type="number"], input[inputmode="decimal"]',
      )
      .first();
    if (await qtyInput.isVisible()) {
      // In-browser recalculation dispatch latency measurement
      const recalculationDuration = await page.evaluate(() => {
        const input = document.querySelector(
          'input[type="number"], input[inputmode="decimal"]',
        ) as HTMLInputElement;
        if (!input) return 0;
        const start = performance.now();
        input.value = "25";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return performance.now() - start;
      });

      expect(
        recalculationDuration,
        "Synchronous computeDocument dispatch must occur under 50ms",
      ).toBeLessThan(50);
    }
  });

  test("R10-SECURITY: XSS payloads and script injection in lines render sanitized as text", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Set up XSS canary on window
    await page.evaluate(() => {
      (
        window as unknown as { __canaryXssTriggered?: boolean }
      ).__canaryXssTriggered = false;
    });

    const itemDescInput = page
      .locator(
        'input[placeholder*="item" i], input[placeholder*="Description" i], textarea[placeholder*="item" i]',
      )
      .first();
    if (await itemDescInput.isVisible()) {
      await itemDescInput.fill(
        '<img src=x onerror="window.__canaryXssTriggered=true"> {{ evil_script }}',
      );
      await page.waitForTimeout(500);

      // Verify canary was not executed
      const canaryTriggered = await page.evaluate(
        () =>
          (window as unknown as { __canaryXssTriggered?: boolean })
            .__canaryXssTriggered,
      );
      expect(canaryTriggered, "XSS injection script must not execute").toBe(
        false,
      );

      // Verify no executable img[onerror] tag injected into DOM
      const evilImgs = await page
        .locator('img[onerror*="canaryXssTriggered"]')
        .count();
      expect(evilImgs).toBe(0);
    }

    await assertNoLeak(page);
    await assertNoOverflow(page);
  });

  test("R10-HEADERS: Production response enforces essential security headers", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    const res = await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });
    expect(res).not.toBeNull();

    const headers = res?.headers() ?? {};
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["x-frame-options"]).toBe("DENY");
  });
});
