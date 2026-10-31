import { expect, test } from "@playwright/test";

const app = process.env.E2E_APP_URL ?? "http://localhost:3000";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3001";

const roots = [
  `${app}/`,
  `${app}/dashboard`,
  `${app}/reports`,
  `${app}/reports/ai`,
  `${app}/assistant`,
  `${app}/portfolio`,
  `${app}/settings`,
  `${app}/gst`,
  `${app}/gst/rates`,
  `${app}/gst/settings`,
  `${app}/gst/e-invoices`,
  `${app}/automation`,
  `${app}/banking`,
  `${app}/notifications`,
  `${accounts}/`,
  `${accounts}/onboarding`,
  `${app}/dev/ui`,
];

test("route crawl: every same-origin link responds without errors", async ({
  page,
}) => {
  // Up to 50 production pages against a real database; the 30s default budget
  // expires before the walk finishes and hides which route actually failed.
  test.setTimeout(180_000);
  const errors: string[] = [];
  let current = roots[0] ?? "";
  const record = (message: string) =>
    errors.push(`${current}\n  ${message.split("\n")[0]}`);
  page.on("pageerror", (e) => record(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") record(m.text());
  });
  const seen = new Set<string>();
  const queue = [...roots];
  while (queue.length && seen.size < 50) {
    const url = queue.shift()!;
    if (seen.has(url)) continue;
    seen.add(url);
    current = url;
    const res = await page.goto(url);
    expect(res?.status(), url).toBeLessThan(400);
    const origin = new URL(url).origin;
    for (const href of await page
      .locator("a[href]")
      .evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href))) {
      const next = new URL(href);
      next.hash = "";
      if (next.origin === origin && !seen.has(next.href)) queue.push(next.href);
    }
  }
  expect(errors).toEqual([]);
  expect(seen.size).toBeGreaterThanOrEqual(roots.length);
});
