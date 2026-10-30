import { expect, test } from "@playwright/test";

const roots = [
  "http://localhost:3000/",
  "http://localhost:3000/dashboard",
  "http://localhost:3000/reports",
  "http://localhost:3000/settings",
  "http://localhost:3001/",
  "http://localhost:3001/onboarding",
  "http://localhost:3000/dev/ui",
];

test("route crawl: every same-origin link responds without errors", async ({
  page,
}) => {
  // Up to 50 production pages against a real database; the 30s default budget
  // expires before the walk finishes and hides which route actually failed.
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const seen = new Set<string>();
  const queue = [...roots];
  while (queue.length && seen.size < 50) {
    const url = queue.shift()!;
    if (seen.has(url)) continue;
    seen.add(url);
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
