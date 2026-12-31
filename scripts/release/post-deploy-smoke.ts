import { resolve } from "node:path";

export interface SmokeCheckResult {
  name: string;
  url: string;
  status: number;
  ok: boolean;
  detail: string;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  const val = (raw ?? fallback).trim();
  return val.replace(/\/+$/, "");
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit & { timeoutMs?: number },
): Promise<Response> {
  const timeoutMs = init?.timeoutMs ?? 15_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      redirect: "manual",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function runPostDeploySmoke(): Promise<SmokeCheckResult[]> {
  const appUrl = normalizeBaseUrl(
    process.env.SMOKE_APP_URL ?? process.env.APP_URL,
    "http://localhost:3300",
  );
  const accountsUrl = normalizeBaseUrl(
    process.env.SMOKE_ACCOUNTS_URL ?? process.env.ACCOUNTS_URL,
    "http://localhost:3301",
  );
  const payToken = process.env.SMOKE_PAY_TOKEN?.trim() || "";
  const sessionCookie = process.env.SMOKE_SESSION_COOKIE?.trim() || "";

  const results: SmokeCheckResult[] = [];

  // 1. /api/health (liveness + deployed SHA + schema_ok guard)
  {
    const url = `${appUrl}/api/health`;
    const res = await fetchWithTimeout(url);
    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      status?: string;
      sha?: string | null;
      schema_ok?: boolean;
      missing_schema?: string[];
    } | null;
    results.push({
      name: "app-health",
      url,
      status: res.status,
      ok: res.status === 200 && body?.ok === true && body?.schema_ok === true,
      detail: body
        ? `status=${body.status} schema_ok=${body.schema_ok ?? false} missing=${body.missing_schema?.join(",") || "none"} sha=${body.sha ?? "null"}`
        : "invalid JSON",
    });
  }

  // 2. /api/health/ready (DB connectivity + lane_migration head)
  {
    const url = `${appUrl}/api/health/ready`;
    const res = await fetchWithTimeout(url);
    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      db?: string;
      migrations?: { count?: number; latest?: string | null };
    } | null;
    results.push({
      name: "app-ready",
      url,
      status: res.status,
      ok: res.status === 200 && body?.ok === true && body?.db === "connected",
      detail: body
        ? `db=${body.db} migrations=${body.migrations?.count ?? 0} latest=${body.migrations?.latest ?? "none"}`
        : "invalid JSON",
    });
  }

  // 3. Sign-in page reachable (accounts app or app redirect)
  {
    const url = `${accountsUrl}/sign-in`;
    const res = await fetchWithTimeout(url);
    const html = await res.text();
    const ok =
      res.status === 200 && /Log in|Continue with email|Sign in/i.test(html);
    results.push({
      name: "accounts-sign-in",
      url,
      status: res.status,
      ok,
      detail: ok ? "sign-in HTML rendered" : `unexpected status=${res.status}`,
    });
  }

  // 4. /pay/[token] public route check (uses provided active token, or verifies unknown token 404 doesn't 500)
  {
    const token = payToken || "nonexistent-smoke-probe-token";
    const url = `${appUrl}/pay/${encodeURIComponent(token)}`;
    const res = await fetchWithTimeout(url);
    const body = await res.text();
    const ok = payToken
      ? res.status === 200 && !/Application error/i.test(body)
      : res.status === 404;
    results.push({
      name: payToken ? "pay-token-live" : "pay-token-404-guard",
      url,
      status: res.status,
      ok,
      detail: payToken
        ? `active pay token HTTP ${res.status}`
        : `invalid token returned clean ${res.status}`,
    });
  }

  // 5. Report Studio SQL API route (authenticated read if cookie provided; clean 401 guard otherwise)
  {
    const url = `${appUrl}/api/reports/studio/run`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Origin: appUrl,
    };
    if (sessionCookie) {
      headers.Cookie = sessionCookie;
    }
    const res = await fetchWithTimeout(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        mode: "preview",
        sqlText: "SELECT COUNT(*) AS row_count FROM reporting.rpt_invoices",
      }),
    });
    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      code?: string;
    } | null;
    const ok = sessionCookie
      ? res.status === 200 && body?.ok === true
      : res.status === 401 && body?.code === "TENANT_BLOCKED";
    results.push({
      name: sessionCookie
        ? "reports-studio-api-live"
        : "reports-studio-api-auth-guard",
      url,
      status: res.status,
      ok,
      detail: body
        ? `code=${body.code ?? (body.ok ? "OK" : "ERROR")}`
        : `status=${res.status}`,
    });
  }

  // 6. Internal AI live health check (/api/internal/health/ai)
  {
    const url = `${appUrl}/api/internal/health/ai`;
    const cronSecret =
      process.env.SMOKE_CRON_SECRET?.trim() ||
      process.env.CRON_SECRET?.trim() ||
      "";
    const headers: Record<string, string> = {};
    if (cronSecret) {
      headers.Authorization = `Bearer ${cronSecret}`;
    }
    const res = await fetchWithTimeout(url, { headers });
    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      cached?: boolean;
      checks?: Array<{ check: string; ok: boolean; detail: string }>;
    } | null;
    const ok = cronSecret
      ? res.status === 200 && body?.ok === true
      : res.status === 401 || res.status === 503;
    results.push({
      name: cronSecret
        ? "internal-ai-health-live"
        : "internal-ai-health-auth-guard",
      url,
      status: res.status,
      ok,
      detail: cronSecret
        ? `allPassed=${body?.ok ?? false} cached=${body?.cached ?? false} failed=${
            body?.checks
              ?.filter((c) => !c.ok)
              .map((c) => c.check)
              .join(",") || "none"
          }`
        : `protected endpoint returned ${res.status}`,
    });
  }

  return results;
}

if (
  import.meta.url === `file://${resolve(process.argv[1] ?? "")}` ||
  process.argv[1]?.endsWith("post-deploy-smoke.ts")
) {
  const results = await runPostDeploySmoke();
  console.log(
    JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2),
  );
  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    console.error(
      `Post-deploy smoke FAILED (${failed.map((f) => f.name).join(", ")})`,
    );
    process.exit(1);
  }
  console.log(
    `Post-deploy smoke PASSED (${results.length}/${results.length} checks).`,
  );
}
