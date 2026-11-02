#!/usr/bin/env tsx
/**
 * `pnpm ui:shots [--slice <id>] [--routes /a,/b] [--before | --after]`
 *
 * Opens the production build on ports 3400/3401, signs in through the QA session
 * harness against the demo company in localhost:54341/hisab_qa, and screenshots
 * routes at 1440x900 and 390x844 into:
 *  - `docs/ui/evidence/<slice>/` (when `--slice <id>` is given)
 *  - `docs/ui/before/` (when `--before` is given or when `docs/ui/before/` is empty)
 *  - `docs/ui/after/` (when `--after` is given)
 */
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import {
  APP_URL,
  DEFAULT_UI_ROUTES,
  ROOT,
  authenticateContextWithDemoCompany,
  withProductionServers,
} from "./ui-harness";

const appRequire = createRequire(resolve(ROOT, "apps/app/package.json"));
const { chromium } = appRequire(
  "@playwright/test",
) as typeof import("@playwright/test");

function parseArg(flag: string): string | null {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1]!;
  const pref = process.argv.find((a) => a.startsWith(`${flag}=`));
  if (pref) return pref.slice(flag.length + 1);
  return null;
}

const sliceId = parseArg("--slice");
const routesArg = parseArg("--routes");
const isAfter = process.argv.includes("--after");
const beforeDir = resolve(ROOT, "docs/ui/before");
const isBefore =
  process.argv.includes("--before") ||
  (!isAfter && (!existsSync(beforeDir) || readdirSync(beforeDir).length === 0));

const selectedRoutes = routesArg
  ? routesArg
      .split(/[,\s]+/)
      .filter(Boolean)
      .map((p) => {
        const clean = p.trim();
        const slug =
          clean === "/"
            ? "home"
            : clean
                .replace(/^\/+/, "")
                .replace(/[/?=&]+/g, "-")
                .replace(/-+$/g, "");
        return { slug, path: clean };
      })
  : [...DEFAULT_UI_ROUTES];

const VIEWPORTS = [
  { label: "1440x900", width: 1440, height: 900 },
  { label: "390x844", width: 390, height: 844 },
] as const;

await withProductionServers(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const outDirs: string[] = [];
    if (sliceId) {
      const dir = resolve(ROOT, "docs/ui/evidence", sliceId);
      mkdirSync(dir, { recursive: true });
      outDirs.push(dir);
    }
    if (isBefore) {
      mkdirSync(beforeDir, { recursive: true });
      outDirs.push(beforeDir);
    }
    if (isAfter) {
      const afterDir = resolve(ROOT, "docs/ui/after");
      mkdirSync(afterDir, { recursive: true });
      outDirs.push(afterDir);
    }
    if (outDirs.length === 0) {
      const fallback = resolve(ROOT, "docs/ui/evidence/latest");
      mkdirSync(fallback, { recursive: true });
      outDirs.push(fallback);
    }

    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      });
      await authenticateContextWithDemoCompany(context);
      const page = await context.newPage();

      for (const route of selectedRoutes) {
        const url = `${APP_URL}${route.path}`;
        await page.goto(url, {
          waitUntil: "domcontentloaded",
          timeout: 60_000,
        });
        await page.waitForTimeout(800);
        const fileName = `${route.slug}-${vp.label}.png`;
        for (const dir of outDirs) {
          await page.screenshot({
            path: resolve(dir, fileName),
            fullPage: false,
          });
        }
        console.log(`[ui:shots] Captured ${fileName}`);
      }

      await context.close();
    }
  } finally {
    await browser.close();
  }
});
