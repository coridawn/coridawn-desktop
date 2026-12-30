function normalizeRootDomain(raw) {
  if (!raw) return null;
  let clean = raw.trim().toLowerCase();
  clean = clean
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "")
    .replace(/^\*?\./, "");
  if (!clean) return null;
  if (
    clean === "localhost" ||
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(clean)
  ) {
    return clean;
  }
  throw new Error(
    `Invalid --root domain "${raw}". Pass bare domain like example.com.`,
  );
}

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefixed = process.argv.find((a) => a.startsWith(`${flag}=`));
  return prefixed ? prefixed.slice(flag.length + 1) : null;
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(msg);
  }
}

async function checkEndpoint(url, opts = {}) {
  const res = await fetch(url, { redirect: "manual", ...opts });
  return res;
}

async function main() {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    console.log(
      "Usage: node scripts/smoke-live.mjs --root <domain> [--scheme https] [--allow-index]",
    );
    console.log(
      "Runs read-only liveness, readiness, header, robots, and auth redirect checks against www/accounts/app hosts.",
    );
    process.exit(0);
  }

  const rawRoot = parseArg("--root") ?? process.env.ROOT_DOMAIN;
  const root = normalizeRootDomain(rawRoot);
  if (!root || root === "example.test") {
    throw new Error(
      "Pass a real target domain with --root <domain> (or ROOT_DOMAIN env); refusing placeholder example.test.",
    );
  }

  const scheme =
    parseArg("--scheme") ?? (root === "localtest.me" ? "http" : "https");
  const allowIndex = process.argv.includes("--allow-index");
  const www = `${scheme}://www.${root}`;
  const accounts = `${scheme}://accounts.${root}`;
  const app = `${scheme}://app.${root}`;

  console.log(`[smoke-live] Checking ${www}, ${accounts}, ${app}`);

  for (const [name, base] of [
    ["web", www],
    ["accounts", accounts],
    ["app", app],
  ]) {
    const res = await checkEndpoint(`${base}/api/health`);
    assert(res.status === 200, `${name} /api/health returned ${res.status}`);
    const body = await res.json();
    assert(body.ok === true, `${name} /api/health body.ok !== true`);
    assert(
      res.headers.get("x-frame-options") === "DENY",
      `${name} missing X-Frame-Options: DENY`,
    );
    assert(
      res.headers.get("x-content-type-options") === "nosniff",
      `${name} missing X-Content-Type-Options: nosniff`,
    );
    assert(
      res.headers.get("content-security-policy-report-only"),
      `${name} missing Content-Security-Policy-Report-Only`,
    );
    if (scheme === "https") {
      assert(
        (res.headers.get("strict-transport-security") ?? "").includes(
          "max-age=",
        ),
        `${name} missing Strict-Transport-Security over HTTPS`,
      );
    }
    console.log(`[smoke-live] PASS ${name} /api/health + headers`);
  }

  for (const [name, base] of [
    ["accounts", accounts],
    ["app", app],
  ]) {
    const res = await checkEndpoint(`${base}/api/health/ready`);
    assert(
      res.status === 200,
      `${name} /api/health/ready returned ${res.status}`,
    );
    const body = await res.json();
    assert(
      body.ok === true && body.db === "connected",
      `${name} readiness DB not connected`,
    );
    assert((body.migrations?.count ?? 0) > 0, `${name} migrations count is 0`);
    console.log(
      `[smoke-live] PASS ${name} /api/health/ready (migrations=${body.migrations.count}, latest=${body.migrations.latest})`,
    );

    const robots = await checkEndpoint(`${base}/robots.txt`);
    assert(
      robots.status === 200,
      `${name} /robots.txt returned ${robots.status}`,
    );
    const robotsTxt = await robots.text();
    assert(
      robotsTxt.includes("Disallow: /"),
      `${name} /robots.txt missing Disallow: /`,
    );
  }

  if (!allowIndex) {
    const wwwHome = await checkEndpoint(`${www}/`);
    assert(wwwHome.status === 200, `www / returned ${wwwHome.status}`);
    const xRobots = wwwHome.headers.get("x-robots-tag") ?? "";
    assert(
      xRobots.includes("noindex"),
      `www / missing X-Robots-Tag noindex while indexing is off`,
    );
  }

  const dash = await checkEndpoint(`${app}/dashboard`);
  assert(
    dash.status >= 300 && dash.status < 400,
    `app /dashboard unauthenticated expected 3xx redirect, got ${dash.status}`,
  );
  const loc = dash.headers.get("location") ?? "";
  assert(
    loc.startsWith(`${accounts}/sign-in`),
    `app /dashboard redirect expected ${accounts}/sign-in..., got ${loc}`,
  );
  console.log(
    "[smoke-live] PASS unauthenticated redirect app -> accounts/sign-in",
  );
  console.log("[smoke-live] ALL CHECKS PASSED.");
}

main().catch((err) => {
  console.error(
    "[smoke-live] FAILED:",
    err instanceof Error ? err.message : String(err),
  );
  process.exit(1);
});
