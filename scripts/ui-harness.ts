import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { BrowserContext } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import {
  applyQaTestTarget,
  readQaSettings,
  DEFAULT_QA_PORT,
} from "./qa-target.mjs";

export const QA_PORT = readQaSettings()?.port ?? DEFAULT_QA_PORT;

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const APP_PORT = process.env.UI_APP_PORT ?? "3400";
export const ACCOUNTS_PORT = process.env.UI_ACCOUNTS_PORT ?? "3401";
export const APP_URL = `http://localhost:${APP_PORT}`;
export const ACCOUNTS_URL = `http://localhost:${ACCOUNTS_PORT}`;
const APP_HEALTH_URL = `${APP_URL}/api/health`;
const ACCOUNTS_HEALTH_URL = `${ACCOUNTS_URL}/api/health`;

export function setupUiEnv() {
  process.env.QA_MODE = "1";
  if (applyQaTestTarget() === "none") {
    throw new Error(
      'No QA database is configured. Run "pnpm qa:up" before the UI harness.',
    );
  }
  process.env.ENABLE_DEV_UI = "1";
  process.env.UI_APP_PORT = APP_PORT;
  process.env.UI_ACCOUNTS_PORT = ACCOUNTS_PORT;
  process.env.E2E_APP_PORT = APP_PORT;
  process.env.E2E_ACCOUNTS_PORT = ACCOUNTS_PORT;
  process.env.APP_URL = APP_URL;
  process.env.ACCOUNTS_URL = ACCOUNTS_URL;
  process.env.NEXT_PUBLIC_APP_URL = APP_URL;
  process.env.NEXT_PUBLIC_ACCOUNTS_URL = ACCOUNTS_URL;
}

// IMPORTANT: Set env vars BEFORE importing @indisoftpro/db or @indisoftpro/auth
setupUiEnv();

const { createDb, createSql, schema } =
  await import("../packages/db/src/index");
const { createQaSession } =
  await import("../packages/auth/src/testing/session");

export const DEFAULT_UI_ROUTES = [
  { slug: "dev-ui", path: "/dev/ui" },
  { slug: "home", path: "/" },
  { slug: "dashboard", path: "/dashboard" },
  { slug: "vouchers-new-sales", path: "/vouchers/new?type=sales" },
  { slug: "vouchers", path: "/vouchers" },
  { slug: "items", path: "/items" },
  { slug: "stock", path: "/stock" },
  { slug: "parties", path: "/parties" },
  { slug: "reports", path: "/reports" },
  { slug: "automation", path: "/automation" },
  { slug: "banking", path: "/banking" },
  { slug: "settings", path: "/settings" },
  { slug: "assistant", path: "/assistant" },
] as const;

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
  timeoutMs = 60_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const exitedChild = children.find(
      (child) => child.exitCode !== null || child.signalCode !== null,
    );
    if (exitedChild) {
      throw new Error(
        `Server process exited before ${url} became available (exit code ${exitedChild.exitCode}, signal ${exitedChild.signalCode}).`,
      );
    }
    if (await isHttpUp(url)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url} after ${timeoutMs}ms`);
}

export async function withProductionServers<T>(
  fn: () => Promise<T>,
): Promise<T> {
  setupUiEnv();
  const children: ChildProcess[] = [];
  const isWin = process.platform === "win32";
  const pnpmCmd = isWin ? "pnpm.cmd" : "pnpm";

  try {
    const appUp = await isHttpUp(APP_HEALTH_URL);
    if (!appUp) {
      const child = spawn(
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
      );
      children.push(child);
    }

    const accountsUp = await isHttpUp(ACCOUNTS_HEALTH_URL);
    if (!accountsUp) {
      const child = spawn(
        pnpmCmd,
        [
          "--filter",
          "@indisoftpro/accounts",
          "exec",
          "next",
          "start",
          "--port",
          ACCOUNTS_PORT,
        ],
        {
          cwd: ROOT,
          shell: isWin,
          stdio: "ignore",
          env: { ...process.env },
        },
      );
      children.push(child);
    }

    await Promise.all([
      waitForHttp(APP_HEALTH_URL, children),
      waitForHttp(ACCOUNTS_HEALTH_URL, children),
    ]);

    return await fn();
  } finally {
    let cleanupError: Error | undefined;
    for (const child of children) {
      if (isWin && child.pid) {
        const windowsDir =
          process.env.SystemRoot ?? process.env.WINDIR ?? "C:\\Windows";
        if (child.exitCode === null && child.signalCode === null) {
          const result = spawnSync(
            resolve(windowsDir, "System32", "taskkill.exe"),
            ["/pid", String(child.pid), "/T", "/F"],
            {
              stdio: "ignore",
            },
          );
          if (result.error || result.status !== 0) {
            child.kill();
            cleanupError ??= new Error(
              `Failed to stop UI server process tree: ${result.error?.message ?? `taskkill exited with code ${result.status}`}`,
            );
          }
        }
      } else {
        child.kill("SIGTERM");
      }
    }
    const sql = createSql();
    await sql.end({ timeout: 2 }).catch(() => {});
    if (cleanupError) throw cleanupError;
  }
}

export async function resolveDemoCompanyId(): Promise<string> {
  setupUiEnv();
  const db = createDb();
  const [demo] = await db
    .select({ id: schema.company.id })
    .from(schema.company)
    .where(eq(schema.company.isDemo, true))
    .limit(1);
  if (demo) return demo.id;

  const [anyCompany] = await db
    .select({ id: schema.company.id })
    .from(schema.company)
    .limit(1);
  if (anyCompany) return anyCompany.id;

  throw new Error(
    `No demo company found in localhost:${QA_PORT}/hisab_qa. Run "pnpm seed:demo" first.`,
  );
}

export async function resolveDemoEntities(): Promise<{
  companyId: string;
  voucherId: string | null;
  partyAccountId: string | null;
  itemId: string | null;
}> {
  setupUiEnv();
  const companyId = await resolveDemoCompanyId();
  const db = createDb();
  const [v] = await db
    .select({ id: schema.voucher.id })
    .from(schema.voucher)
    .where(eq(schema.voucher.companyId, companyId))
    .limit(1);
  const [p] = await db
    .select({ id: schema.account.id })
    .from(schema.account)
    .where(
      and(
        eq(schema.account.companyId, companyId),
        eq(schema.account.isParty, true),
      ),
    )
    .limit(1);
  const [item] = await db
    .select({ id: schema.stockItem.id })
    .from(schema.stockItem)
    .where(eq(schema.stockItem.companyId, companyId))
    .limit(1);
  return {
    companyId,
    voucherId: v?.id ?? null,
    partyAccountId: p?.id ?? null,
    itemId: item?.id ?? null,
  };
}

export async function authenticateContextWithDemoCompany(
  context: BrowserContext,
): Promise<{ companyId: string; userId: string }> {
  setupUiEnv();
  const companyId = await resolveDemoCompanyId();
  const secret = process.env.QA_SESSION_SECRET;
  if (!secret) {
    throw new Error("QA_SESSION_SECRET is missing; run pnpm qa:up first.");
  }

  const prevNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "test";
  let session;
  try {
    session = await createQaSession(
      {
        companyId,
        role: "owner",
        name: "Demo Owner",
      },
      secret,
    );
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
  }

  const secure = session.cookieName.startsWith("__Secure-");
  await context.addCookies([
    {
      name: session.cookieName,
      value: session.cookieValue,
      url: APP_URL,
      httpOnly: true,
      secure,
      sameSite: "Lax",
    },
    {
      name: session.cookieName,
      value: session.cookieValue,
      url: ACCOUNTS_URL,
      httpOnly: true,
      secure,
      sameSite: "Lax",
    },
  ]);

  return { companyId, userId: session.userId };
}
