import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const OUT_DIR =
  process.env.A11Y_SHOTS_DIR ??
  path.resolve(process.cwd(), "test-results/a11y-qa");

fs.mkdirSync(OUT_DIR, { recursive: true });

const ROUTES = [
  {
    name: "po-form",
    url: "/dev/print-qa?mode=po",
    expectedText: "Order & items",
  },
  {
    name: "bill-form",
    url: "/dev/print-qa?mode=bill",
    expectedText: "Bill & items",
  },
  {
    name: "voucher-a4",
    url: "/dev/print-qa?mode=print-voucher&paper=a4-portrait&rows=1",
    expectedText: "Tax Invoice",
  },
];

for (const route of ROUTES) {
  test(`WCAG 2.2 AA: ${route.name} has 0 axe violations`, async ({ page }) => {
    await page.goto(route.url, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator("main#main-content")).toBeVisible();
    await expect(page.locator("body")).toContainText(route.expectedText);

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();

    if (results.violations.length > 0) {
      console.log(
        `Violations on ${route.name}:`,
        JSON.stringify(
          results.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.length,
            targets: v.nodes.map((n) => n.target),
            help: v.help,
          })),
          null,
          2,
        ),
      );
    }

    expect(results.violations).toEqual([]);
  });
}

test("Keyboard operability: SkipLink reveals on Tab and targets #main-content", async ({
  page,
}) => {
  await page.goto("/dev/print-qa?mode=po", { waitUntil: "networkidle" });
  await expect(page.locator("main#main-content")).toBeVisible();
  await page.keyboard.press("Tab");

  const skipLink = page.locator('[data-slot="skip-link"]');
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toHaveAttribute("href", "#main-content");
});

test("A11y modes: High Contrast, 120% Text Scale, Reduced Motion & Enhanced Focus render cleanly", async ({
  page,
}) => {
  await page.goto("/dev/print-qa?mode=po", { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("main#main-content")).toBeVisible();

  await page.screenshot({
    path: path.join(OUT_DIR, "po-default.png"),
    fullPage: false,
  });

  // High contrast + Enhanced focus ring
  await page.evaluate(() => {
    document.documentElement.dataset.contrast = "high";
    document.documentElement.dataset.focusRing = "enhanced";
    document.documentElement.dataset.reducedMotion = "reduce";
    document.documentElement.dataset.effectsMode = "low";
  });
  await page.keyboard.press("Tab");
  await page.screenshot({
    path: path.join(OUT_DIR, "po-high-contrast.png"),
    fullPage: false,
  });

  const hcResults = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(hcResults.violations).toEqual([]);

  const hcOverflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth + 1,
  );
  expect(hcOverflow).toBe(true);

  // 120% Text Scale
  await page.evaluate(() => {
    document.documentElement.dataset.contrast = "standard";
    document.documentElement.dataset.focusRing = "default";
    document.documentElement.dataset.fontScale = "120";
  });
  await page.screenshot({
    path: path.join(OUT_DIR, "po-scale-120.png"),
    fullPage: false,
  });

  const scaleOverflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth + 1,
  );
  expect(scaleOverflow).toBe(true);
});
