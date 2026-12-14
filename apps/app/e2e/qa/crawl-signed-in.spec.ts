import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { format } from "prettier";
import { createCompany, signInAs } from "../support/qa-session";

const repoRoot = resolve(process.cwd(), "../..");
const evidenceDir = resolve(
  repoRoot,
  process.env.CRAWL_EVIDENCE_DIR ?? "docs/QA/evidence/baseline",
);
const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const sampleParams: Record<string, string> = {
  module: "sales",
  chatId: "00000000-0000-4000-8000-000000000001",
  report: "trial-balance",
  reportId: "00000000-0000-4000-8000-000000000002",
  jobId: "00000000-0000-4000-8000-000000000003",
  itemId: "00000000-0000-4000-8000-000000000004",
  accountId: "00000000-0000-4000-8000-000000000005",
  id: "00000000-0000-4000-8000-000000000006",
  token: "qa-crawl-missing-share",
  section: "general",
};
const viewports = [
  { name: "desktop-1440x900", width: 1440, height: 900 },
  { name: "tablet-768x1024", width: 768, height: 1024 },
  { name: "mobile-390x844", width: 390, height: 844 },
] as const;
const axeTags = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22aa",
  "best-practice",
];
const bannedWords =
  /\b(?:ledger|voucher|narration|float|decimal|kernel|phase|tenant|rls|coming\s+soon|later\s+phase|soon)\b/gi;
const rawValuePattern =
  /\b(?:undefined|null|NaN|\[object Object\])\b|[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+/g;

interface PageRoute {
  app: "app" | "accounts";
  source: string;
  url: string;
}

interface CrawlResult {
  source: string;
  requestedUrl: string;
  finalUrl: string | null;
  viewport: string;
  status: number | null;
  horizontalOverflow: boolean;
  emptyAccessibleNames: string[];
  visibleRawValues: string[];
  bannedVisibleWords: string[];
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
  cancelledRequests: string[];
  httpFailures: string[];
  hydrationWarnings: string[];
  reactWarnings: string[];
  axeViolations: Array<{
    id: string;
    impact: string | null;
    description: string;
    affectedNodes: number;
    targets: string[][];
  }>;
}

function findPageFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return findPageFiles(path);
    return entry.name === "page.tsx" ? [path] : [];
  });
}

function sampleSegment(segment: string): string {
  const parameter = /^\[\[?\.\.\.(.+?)\]?\]$/.exec(segment)?.[1];
  if (parameter) return sampleParams[parameter] ?? "qa-crawl-placeholder";
  const dynamicParameter = /^\[(.+)\]$/.exec(segment)?.[1];
  if (dynamicParameter) {
    return sampleParams[dynamicParameter] ?? "qa-crawl-placeholder";
  }
  return segment;
}

function discoverRoutes(): PageRoute[] {
  const appRoot = resolve(repoRoot, "apps/app/src/app");
  const accountsRoot = resolve(repoRoot, "apps/accounts/src/app");
  const routeRoots = [
    { app: "app" as const, root: appRoot, origin: appUrl },
    { app: "accounts" as const, root: accountsRoot, origin: accountsUrl },
  ];

  const routes = routeRoots.flatMap(({ app, root, origin }) =>
    findPageFiles(root).map((sourcePath) => {
      const segments = relative(root, sourcePath)
        .split(sep)
        .slice(0, -1)
        .filter((segment) => !/^\(.+\)$/.test(segment))
        .map(sampleSegment);
      return {
        app,
        source: relative(repoRoot, sourcePath).replaceAll("\\", "/"),
        url: `${origin}/${segments.join("/")}`,
      };
    }),
  );

  return routes.sort((a, b) => {
    const aLogout = a.source === "apps/accounts/src/app/logout/page.tsx";
    const bLogout = b.source === "apps/accounts/src/app/logout/page.tsx";
    return (
      Number(aLogout) - Number(bLogout) || a.source.localeCompare(b.source)
    );
  });
}

function visibleTextFindings(text: string): {
  rawValues: string[];
  bannedWords: string[];
} {
  return {
    rawValues: [...new Set(text.match(rawValuePattern) ?? [])].slice(0, 20),
    bannedWords: [...new Set(text.match(bannedWords) ?? [])].slice(0, 20),
  };
}

async function inspectAccessibility(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const isVisible = (element: Element) => {
      const style = window.getComputedStyle(element);
      return (
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        element.getClientRects().length > 0
      );
    };
    const accessibleName = (element: Element) => {
      const labelledBy = element.getAttribute("aria-labelledby");
      const labelledText = labelledBy
        ?.split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .join(" ")
        .trim();
      const labels =
        "labels" in element
          ? Array.from(
              (element as HTMLInputElement).labels ?? [],
              (label) => label.textContent ?? "",
            )
              .join(" ")
              .trim()
          : "";
      return [
        element.getAttribute("aria-label"),
        labelledText,
        labels,
        element.textContent?.trim(),
        element.getAttribute("title"),
        element.getAttribute("alt"),
      ].some((name) => Boolean(name?.trim()));
    };
    const interactive = Array.from(
      document.querySelectorAll(
        'a[href],button,input:not([type="hidden"]),select,textarea,[role="button"],[role="link"],[role="checkbox"],[role="combobox"]',
      ),
    );
    const emptyAccessibleNames = interactive
      .filter((element) => isVisible(element) && !accessibleName(element))
      .slice(0, 30)
      .map((element) => {
        const role = element.getAttribute("role");
        const href = element.getAttribute("href");
        const type = element.getAttribute("type");
        const placeholder = element.getAttribute("placeholder");
        return `${element.tagName.toLowerCase()}${role ? `[role=${role}]` : ""}${type ? `[type=${type}]` : ""}${placeholder ? `[placeholder=${placeholder}]` : ""}${href ? `[href=${href}]` : ""}`;
      });

    return {
      horizontalOverflow:
        document.documentElement.scrollWidth > window.innerWidth + 1 ||
        document.body.scrollWidth > window.innerWidth + 1,
      emptyAccessibleNames,
      text: document.body.innerText,
    };
  });
}

test("signed-in filesystem route baseline at desktop, tablet, and mobile sizes", async ({
  page,
}) => {
  test.setTimeout(900_000);
  mkdirSync(evidenceDir, { recursive: true });

  const routes = discoverRoutes();
  expect(routes.length).toBeGreaterThan(0);
  const results: CrawlResult[] = [];

  for (const viewport of viewports) {
    await signInAs(page.context(), {
      role: "owner",
      name: `QA Baseline Owner ${viewport.name}`,
    });
    await createCompany(page.context().request, {
      legalName: `QA Baseline Company ${viewport.name}`,
      businessType: "sole_proprietorship",
    });
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });

    for (const route of routes) {
      const isLogout = route.source === "apps/accounts/src/app/logout/page.tsx";
      const targetPage = isLogout ? await page.context().newPage() : page;
      if (isLogout) {
        await targetPage.setViewportSize({
          width: viewport.width,
          height: viewport.height,
        });
      }

      const result: CrawlResult = {
        source: route.source,
        requestedUrl: route.url,
        finalUrl: null,
        viewport: viewport.name,
        status: null,
        horizontalOverflow: false,
        emptyAccessibleNames: [],
        visibleRawValues: [],
        bannedVisibleWords: [],
        consoleErrors: [],
        pageErrors: [],
        failedRequests: [],
        cancelledRequests: [],
        httpFailures: [],
        hydrationWarnings: [],
        reactWarnings: [],
        axeViolations: [],
      };
      results.push(result);

      const message = (value: string) => value.replace(/\s+/g, " ").trim();
      targetPage.on("console", (event) => {
        const text = message(event.text());
        if (event.type() === "error") result.consoleErrors.push(text);
        if (/hydration|did not match|server html/i.test(text)) {
          result.hydrationWarnings.push(text);
        }
        if (
          /unique ["']key["'] prop|each child in a list|forwardref|cannot be given refs/i.test(
            text,
          )
        ) {
          result.reactWarnings.push(text);
        }
      });
      targetPage.on("pageerror", (error) => {
        result.pageErrors.push(message(error.message));
      });
      targetPage.on("requestfailed", (request) => {
        const errorText = request.failure()?.errorText ?? "request failed";
        const failure = `${request.method()} ${request.url()} (${errorText})`;
        if (errorText === "net::ERR_ABORTED") {
          result.cancelledRequests.push(failure);
        } else {
          result.failedRequests.push(failure);
        }
      });
      targetPage.on("response", (response) => {
        if (response.status() >= 400) {
          result.httpFailures.push(
            `${response.status()} ${new URL(response.url()).pathname}`,
          );
        }
      });

      try {
        const response = await targetPage.goto(route.url, {
          waitUntil: isLogout ? "load" : "domcontentloaded",
          timeout: 60_000,
        });
        result.status = response?.status() ?? null;
        if (isLogout) {
          await targetPage.waitForURL(/\/sign-in/, { timeout: 15_000 });
          await targetPage.waitForLoadState("load");
        }
        result.finalUrl = targetPage.url();
        await targetPage.evaluate(
          () =>
            new Promise<void>((resolveFrame) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolveFrame()),
              ),
            ),
        );

        const visible = await inspectAccessibility(targetPage);
        result.horizontalOverflow = visible.horizontalOverflow;
        result.emptyAccessibleNames = visible.emptyAccessibleNames;
        const visibleText = visibleTextFindings(visible.text);
        result.visibleRawValues = visibleText.rawValues;
        result.bannedVisibleWords = visibleText.bannedWords;

        if (viewport.name === "desktop-1440x900") {
          const axe = await new AxeBuilder({ page: targetPage })
            .withTags(axeTags)
            .analyze();
          result.axeViolations = axe.violations.map((violation) => ({
            id: violation.id,
            impact: violation.impact ?? null,
            description: violation.help,
            affectedNodes: violation.nodes.length,
            targets: violation.nodes.map((node) =>
              node.target.map((selector) => JSON.stringify(selector)),
            ),
          }));
        }

        if (process.env.CRAWL_SCREENSHOTS === "1") {
          const slug = route.source
            .replace(/^apps\//, "")
            .replace(/\/src\/app\//, "-")
            .replace(/\/page\.tsx$/, "")
            .replaceAll(/[()[\]]/g, "")
            .replaceAll("/", "-")
            .replaceAll(/[^a-zA-Z0-9-]/g, "-")
            .replaceAll(/-+/g, "-")
            .replaceAll(/^-|-$/g, "");
          await targetPage.screenshot({
            path: join(evidenceDir, `${slug}-${viewport.name}.png`),
            animations: "disabled",
          });
        }
      } catch (error) {
        result.pageErrors.push(
          `crawl instrumentation failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      } finally {
        targetPage.removeAllListeners("console");
        targetPage.removeAllListeners("pageerror");
        targetPage.removeAllListeners("requestfailed");
        targetPage.removeAllListeners("response");
      }

      if (route.source === "apps/accounts/src/app/logout/page.tsx") {
        expect(result.consoleErrors, "logout browser console").toEqual([]);
        expect(result.pageErrors, "logout page errors").toEqual([]);
        expect(result.failedRequests, "logout failed requests").toEqual([]);
        expect(result.httpFailures, "logout HTTP failures").toEqual([]);
      }
    }
  }

  const resultsPath = join(evidenceDir, "crawl-results.json");
  writeFileSync(
    resultsPath,
    await format(JSON.stringify(results), { filepath: resultsPath }),
    "utf8",
  );
  const issueCounts = {
    routes: routes.length,
    checks: results.length,
    pageErrors: results.filter((result) => result.pageErrors.length).length,
    consoleErrors: results.filter((result) => result.consoleErrors.length)
      .length,
    requestFailures: results.filter(
      (result) => result.failedRequests.length || result.httpFailures.length,
    ).length,
    cancelledRequests: results.reduce(
      (count, result) => count + result.cancelledRequests.length,
      0,
    ),
    overflow: results.filter((result) => result.horizontalOverflow).length,
    emptyNames: results.filter((result) => result.emptyAccessibleNames.length)
      .length,
    axeViolations: results.reduce(
      (count, result) => count + result.axeViolations.length,
      0,
    ),
  };
  console.log(`Signed-in baseline: ${JSON.stringify(issueCounts)}`);
});
