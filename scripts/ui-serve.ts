#!/usr/bin/env tsx
/**
 * Starts the production build of apps/app (3400) and apps/accounts (3401)
 * along with a local QA one-click sign-in helper at http://localhost:3402/qa-login
 * so the owner can browse all signed-in and public routes in a real browser.
 */
import { createServer } from "node:http";
import { spawn, type ChildProcess } from "node:child_process";
import {
  ACCOUNTS_PORT,
  ACCOUNTS_URL,
  APP_PORT,
  APP_URL,
  ROOT,
  resolveDemoCompanyId,
  setupUiEnv,
} from "./ui-harness";

setupUiEnv();
const { createQaSession } =
  await import("../packages/auth/src/testing/session");

const LOGIN_PORT = Number(process.env.UI_LOGIN_PORT ?? "3402");
const isWin = process.platform === "win32";
const pnpmCmd = isWin ? "pnpm.cmd" : "pnpm";
const children: ChildProcess[] = [];

function startApp(filter: string, port: string) {
  const child = spawn(
    pnpmCmd,
    ["--filter", filter, "exec", "next", "start", "--port", port],
    {
      cwd: ROOT,
      shell: isWin,
      stdio: "inherit",
      env: { ...process.env },
    },
  );
  children.push(child);
}

startApp("@indisoftpro/app", APP_PORT);
startApp("@indisoftpro/accounts", ACCOUNTS_PORT);

const server = createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url ?? "/", `http://localhost:${LOGIN_PORT}`);
    if (reqUrl.pathname === "/qa-login") {
      const nextUrl = reqUrl.searchParams.get("next") ?? `${APP_URL}/dashboard`;
      const companyId = await resolveDemoCompanyId();
      const secret = process.env.QA_SESSION_SECRET!;
      const prevNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = "test";
      let session;
      try {
        session = await createQaSession(
          { companyId, role: "owner", name: "Demo Owner" },
          secret,
        );
      } finally {
        process.env.NODE_ENV = prevNodeEnv;
      }
      res.writeHead(302, {
        "Set-Cookie": `${session.cookieName}=${session.cookieValue}; Path=/; HttpOnly; SameSite=Lax`,
        Location: nextUrl,
      });
      res.end();
      return;
    }

    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html>
<html>
<head><meta charset="utf-8"><title>Indisoftpro QA Sign-In Helper</title></head>
<body style="background:#0a0a0a;color:#f2f2f2;font-family:sans-serif;padding:32px;">
  <h2>Indisoftpro Fidelity Review — Live QA Server</h2>
  <ul style="line-height:2;margin-top:16px;">
    <li><a style="color:#4cc38a" href="/qa-login?next=${encodeURIComponent(`${APP_URL}/dashboard`)}">One-Click QA Sign-In → Dashboard (${APP_URL}/dashboard)</a></li>
    <li><a style="color:#4cc38a" href="/qa-login?next=${encodeURIComponent(`${APP_URL}/dev/ui`)}">One-Click QA Sign-In → UI Gallery (${APP_URL}/dev/ui)</a></li>
    <li><a style="color:#4cc38a" href="/qa-login?next=${encodeURIComponent(`${ACCOUNTS_URL}/onboarding`)}">One-Click QA Sign-In → Onboarding (${ACCOUNTS_URL}/onboarding)</a></li>
    <li><a style="color:#4cc38a" href="${ACCOUNTS_URL}/sign-in">Public Sign-In Page (${ACCOUNTS_URL}/sign-in)</a></li>
  </ul>
</body>
</html>`);
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain" });
    res.end(String(err));
  }
});

server.listen(LOGIN_PORT, () => {
  console.log(`[ui-serve] App:      ${APP_URL}`);
  console.log(`[ui-serve] Accounts: ${ACCOUNTS_URL}`);
  console.log(`[ui-serve] QA Login: http://localhost:${LOGIN_PORT}/qa-login`);
});

process.on("SIGINT", () => {
  server.close();
  for (const child of children) {
    try {
      child.kill("SIGTERM");
    } catch {
      // ignore
    }
  }
  process.exit(0);
});
