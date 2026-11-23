#!/usr/bin/env tsx
/**
 * Playwright Screenshot Sweep for Production Readiness QA (Q0 -> Q7)
 *
 * Usage:
 *   pnpm exec tsx scripts/qa/screenshot-sweep.ts --phase Q0
 *   pnpm exec tsx scripts/qa/screenshot-sweep.ts --phase Q1 --routes home-populated,ui-gallery,accounting-vouchers
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv, databaseUrl } from "../env.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
loadEnv();
databaseUrl();

const APP_PORT = process.env.SWEEP_APP_PORT ?? "3450";
const APP_URL = process.env.SWEEP_APP_URL ?? `http://localhost:${APP_PORT}`;
const ACCOUNTS_PORT = process.env.SWEEP_ACCOUNTS_PORT ?? "3451";
const ACCOUNTS_URL =
  process.env.SWEEP_ACCOUNTS_URL ?? `http://localhost:${ACCOUNTS_PORT}`;

process.env.APP_URL = APP_URL;
process.env.NEXT_PUBLIC_APP_URL = APP_URL;
process.env.ACCOUNTS_URL = ACCOUNTS_URL;
process.env.NEXT_PUBLIC_ACCOUNTS_URL = ACCOUNTS_URL;
process.env.BILLING_ENABLED = "true";
process.env.NEXT_PUBLIC_BILLING_ENABLED = "true";
if (
  !process.env.CASHFREE_APP_ID &&
  !process.env.CASHFREE_SUBSCRIPTIONS_CLIENT_ID
) {
  process.env.CASHFREE_ALLOW_MOCK = "true";
}
process.env.ENABLE_DEV_UI = "1";
process.env.ALLOW_DEV_ROUTES = "true";

const appRequire = createRequire(resolve(ROOT, "apps/app/package.json"));
const { chromium } = appRequire(
  "@playwright/test",
) as typeof import("@playwright/test");
const authRequire = createRequire(resolve(ROOT, "packages/auth/package.json"));
const { serializeSignedCookie } = authRequire("better-call") as {
  serializeSignedCookie: (
    name: string,
    value: string,
    secret: string,
    attributes?: Record<string, unknown>,
  ) => Promise<string>;
};

function parseArg(flag: string): string | null {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1]!;
  const pref = process.argv.find((a) => a.startsWith(`${flag}=`));
  if (pref) return pref.slice(flag.length + 1);
  return null;
}

const phase = parseArg("--phase") ?? "Q0";
const filterArg = parseArg("--routes");
const filterSet = filterArg
  ? new Set(
      filterArg
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    )
  : null;

const POPULATED_HANDLE = "paras-trading-co";
const EMPTY_HANDLE = "co-ed0b7b19";

interface SweepTarget {
  slug: string;
  path: string;
  action?: "open-import-dialog";
}

const ALL_TARGETS: SweepTarget[] = [
  { slug: "home-populated", path: `/c/${POPULATED_HANDLE}` },
  { slug: "home-empty", path: `/c/${EMPTY_HANDLE}` },
  { slug: "sales-invoices", path: `/c/${POPULATED_HANDLE}/sales/invoices` },
  { slug: "purchases-bills", path: `/c/${POPULATED_HANDLE}/purchases/bills` },
  { slug: "inventory-items", path: `/c/${POPULATED_HANDLE}/items` },
  { slug: "inventory-units", path: `/c/${POPULATED_HANDLE}/inventory/units` },
  { slug: "inventory-groups", path: `/c/${POPULATED_HANDLE}/inventory/groups` },
  {
    slug: "inventory-categories",
    path: `/c/${POPULATED_HANDLE}/inventory/categories`,
  },
  {
    slug: "inventory-godowns",
    path: `/c/${POPULATED_HANDLE}/inventory/godowns`,
  },
  {
    slug: "inventory-batches",
    path: `/c/${POPULATED_HANDLE}/inventory/batches`,
  },
  { slug: "banking", path: `/c/${POPULATED_HANDLE}/banking` },
  { slug: "accounting-vouchers", path: `/c/${POPULATED_HANDLE}/vouchers` },
  { slug: "accounting-gst", path: `/c/${POPULATED_HANDLE}/gst` },
  { slug: "accounting-import", path: `/c/${POPULATED_HANDLE}/import` },
  { slug: "accounting-coa", path: `/c/${POPULATED_HANDLE}/books/accounts` },
  { slug: "accounting-audit", path: `/c/${POPULATED_HANDLE}/activity` },
  { slug: "reports", path: `/c/${POPULATED_HANDLE}/reports` },
  { slug: "analytics", path: `/c/${POPULATED_HANDLE}/analytics` },
  { slug: "analytics-live", path: `/c/${POPULATED_HANDLE}/analytics/live` },
  { slug: "settings", path: `/c/${POPULATED_HANDLE}/settings` },
  { slug: "billing", path: `/c/${POPULATED_HANDLE}/billing` },
  { slug: "billing-plans", path: `/c/${POPULATED_HANDLE}/billing/plans` },
  {
    slug: "billing-checkout",
    path: `/c/${POPULATED_HANDLE}/billing/checkout?plan=starter&interval=monthly`,
  },
  {
    slug: "billing-checkout-return",
    path: `/c/${POPULATED_HANDLE}/billing/checkout/return?status=SUCCESS&mode=mock`,
  },
  {
    slug: "import-dialog-items",
    path: `/c/${POPULATED_HANDLE}/items`,
    action: "open-import-dialog",
  },
  { slug: "company-switcher", path: "/choose" },
  { slug: "ui-gallery", path: "/dev/ui" },
];

const VIEWPORTS = [
  { label: "1440x900", width: 1440, height: 900 },
  { label: "390x844", width: 390, height: 844 },
] as const;

const THEMES = ["light", "dark"] as const;

async function isHttpUp(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(2000),
    });
    return res.status >= 200 && res.status < 500;
  } catch {
    return false;
  }
}

async function waitForHttp(
  url: string,
  children: ChildProcess[],
  timeoutMs = 90_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const dead = children.find(
      (c) => c.exitCode !== null || c.signalCode !== null,
    );
    if (dead) {
      throw new Error(`Server exited early with code ${dead.exitCode}`);
    }
    if (await isHttpUp(url)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function withSweepServer<T>(fn: () => Promise<T>): Promise<T> {
  const children: ChildProcess[] = [];
  const isWin = process.platform === "win32";
  const pnpmCmd = isWin ? "pnpm.cmd" : "pnpm";

  try {
    if (!(await isHttpUp(`${APP_URL}/api/health`))) {
      children.push(
        spawn(
          pnpmCmd,
          [
            "--filter",
            "@indisoftpro/app",
            "exec",
            "next",
            "start",
            "--port",
            APP_PORT,
          ],
          {
            cwd: ROOT,
            shell: isWin,
            stdio: "ignore",
            env: { ...process.env },
          },
        ),
      );
      await waitForHttp(`${APP_URL}/api/health`, children);
    }
    return await fn();
  } finally {
    for (const child of children) {
      if (isWin && child.pid) {
        const windowsDir =
          process.env.SystemRoot ?? process.env.WINDIR ?? "C:\\Windows";
        spawnSync(
          resolve(windowsDir, "System32", "taskkill.exe"),
          ["/pid", String(child.pid), "/T", "/F"],
          { stdio: "ignore" },
        );
      } else {
        child.kill("SIGTERM");
      }
    }
  }
}

async function createSweepSessionCookie(): Promise<{
  cookieName: string;
  cookieValue: string;
  sessionId: string;
}> {
  const { createSql } = await import("../../packages/db/src/index");
  const { auth } = await import("../../packages/auth/src/auth");
  const sql = createSql();
  const rows = (await sql`
    SELECT id::text AS id, owner_user_id
    FROM company
    WHERE handle = ${POPULATED_HANDLE}
    LIMIT 1
  `) as Array<{ id: string; owner_user_id: string }>;

  let userId = rows[0]?.owner_user_id;
  let companyId = rows[0]?.id;

  if (!userId || !companyId) {
    const anyCo = (await sql`
      SELECT id::text AS id, owner_user_id
      FROM company
      ORDER BY created_at DESC
      LIMIT 1
    `) as Array<{ id: string; owner_user_id: string }>;
    userId = anyCo[0]?.owner_user_id;
    companyId = anyCo[0]?.id;
  }

  if (!userId || !companyId) {
    await sql.end();
    throw new Error("No company found in database for QA screenshot sweep.");
  }

  const context = await auth.$context;
  const session = await context.internalAdapter.createSession(userId, false, {
    activeCompanyId: companyId,
  });
  await sql.end();

  if (!session) {
    throw new Error("Better Auth failed to create sweep session.");
  }

  const cookie = await serializeSignedCookie(
    context.authCookies.sessionToken.name,
    session.token,
    context.secret,
    context.authCookies.sessionToken.attributes,
  );
  const pair = cookie.split(";", 1)[0] ?? "";
  const sep = pair.indexOf("=");
  return {
    cookieName: pair.slice(0, sep),
    cookieValue: pair.slice(sep + 1),
    sessionId: session.id,
  };
}

async function cleanupSweepSession(sessionId: string): Promise<void> {
  const { createSql } = await import("../../packages/db/src/index");
  const sql = createSql();
  await sql`DELETE FROM session WHERE id = ${sessionId}`.catch(() => {});
  await sql.end({ timeout: 2 }).catch(() => {});
}

async function main() {
  const outDir = resolve(ROOT, "artifacts/qa", phase);
  mkdirSync(outDir, { recursive: true });

  const targets = filterSet
    ? ALL_TARGETS.filter((t) => filterSet.has(t.slug))
    : ALL_TARGETS;

  const sessionCookie = await createSweepSessionCookie();

  try {
    await withSweepServer(async () => {
      const browser = await chromium.launch({ headless: true });
      try {
        for (const theme of THEMES) {
          for (const vp of VIEWPORTS) {
            const context = await browser.newContext({
              viewport: { width: vp.width, height: vp.height },
              colorScheme: theme,
            });
            await context.addCookies([
              {
                name: sessionCookie.cookieName,
                value: sessionCookie.cookieValue,
                url: APP_URL,
                httpOnly: true,
                secure: sessionCookie.cookieName.startsWith("__Secure-"),
                sameSite: "Lax",
              },
            ]);

            const page = await context.newPage();
            await page.addInitScript((t) => {
              try {
                localStorage.setItem("indisoftpro-theme", t);
                localStorage.setItem("theme", t);
              } catch {
                // ignore
              }
            }, theme);

            for (const target of targets) {
              const url = `${APP_URL}${target.path}`;
              try {
                const res = await page.goto(url, {
                  waitUntil: "domcontentloaded",
                  timeout: 45_000,
                });
                await page.evaluate((t) => {
                  const html = document.documentElement;
                  html.classList.toggle("dark", t === "dark");
                  html.classList.toggle("light", t === "light");
                  html.style.colorScheme = t;
                }, theme);
                await page.waitForTimeout(700);

                if (target.action === "open-import-dialog") {
                  const importBtn = page
                    .getByRole("button", { name: /^Import/i })
                    .first();
                  const appeared = await importBtn
                    .waitFor({ state: "visible", timeout: 8000 })
                    .then(() => true)
                    .catch(() => false);
                  if (appeared) {
                    await importBtn.click();
                    await page.waitForTimeout(450);
                  }
                }

                const fileName = `${target.slug}-${theme}-${vp.label}.png`;
                await page.screenshot({
                  path: resolve(outDir, fileName),
                  fullPage: false,
                });
                console.log(
                  `[sweep:${phase}] ${res?.status() ?? "?"} ${fileName}`,
                );
              } catch (err) {
                console.error(
                  `[sweep:${phase}] FAILED ${target.slug} (${theme} ${vp.label}):`,
                  err instanceof Error ? err.message : String(err),
                );
              }
            }

            await context.close();
          }
        }
      } finally {
        await browser.close();
      }
    });
  } finally {
    await cleanupSweepSession(sessionCookie.sessionId);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
