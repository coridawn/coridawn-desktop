import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import nextConfig from "../../../../next.config";
import { proxy } from "../../../proxy";

describe("T4 — Proxy Unauthenticated Allow-List, Bearer Boundary & Camera Headers", () => {
  it("allows /s and /s/[token] without session and emits camera=(self) + no-referrer", async () => {
    for (const p of ["/s", "/s/sample-pair-token"]) {
      const res = await proxy(new NextRequest(`http://localhost:3000${p}`));
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("referrer-policy"), "no-referrer");
      assert.match(
        res.headers.get("permissions-policy") ?? "",
        /camera=\(self\)/,
      );
      assert.match(res.headers.get("cache-control") ?? "", /no-store/);
    }
  });

  it("permits only documented public prefixes without session and rejects desktop /capture/* routes", async () => {
    for (const publicPath of [
      "/pay/demo-link",
      "/share/demo-token",
      "/invite/demo-code",
    ]) {
      const res = await proxy(
        new NextRequest(`http://localhost:3000${publicPath}`),
      );
      assert.equal(
        res.status,
        200,
        `Expected public allow-list pass on ${publicPath}`,
      );
    }

    for (const p of [
      "/capture/inbox",
      "/capture/inbox/00000000-0000-4000-8000-000000000001",
      "/capture/stock-count",
      "/c/acme/capture/inbox",
    ]) {
      const res = await proxy(new NextRequest(`http://localhost:3000${p}`));
      assert.equal(
        res.status,
        307,
        `Expected redirect on unauthenticated ${p}`,
      );
      const loc = res.headers.get("location") ?? "";
      assert.match(loc, /\/sign-in\?return_to=/);
    }
  });

  it("keeps camera=() on /:path* while granting camera=(self) + no-referrer only on /s*", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const globalRule = rules.find((r) => r.source === "/:path*");
    const sRule = rules.find((r) => r.source === "/s");
    const sSubRule = rules.find((r) => r.source === "/s/:path*");

    assert.ok(globalRule, "Missing /:path* security header rule");
    assert.ok(sRule && sSubRule, "Missing /s and /s/:path* header overrides");

    const globalPerm = globalRule.headers.find(
      (h) => h.key.toLowerCase() === "permissions-policy",
    );
    assert.match(globalPerm?.value ?? "", /camera=\(\)/);

    for (const rule of [sRule, sSubRule]) {
      const perm = rule.headers.find(
        (h) => h.key.toLowerCase() === "permissions-policy",
      );
      const ref = rule.headers.find(
        (h) => h.key.toLowerCase() === "referrer-policy",
      );
      assert.match(perm?.value ?? "", /camera=\(self\)/);
      assert.equal(ref?.value, "no-referrer");
    }
  });

  it("enforces cookie-only session gate on every desktop /api/capture/** handler (phone bearer tokens isolated to /ingest)", () => {
    const captureApiDir = path.resolve(
      process.cwd(),
      "apps/app/src/app/api/capture",
    );
    const routes: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name === "route.ts") routes.push(full);
      }
    };
    walk(captureApiDir);
    assert.ok(
      routes.length >= 15,
      `Expected >=15 capture routes, found ${routes.length}`,
    );

    const tenantCtxSrc = fs.readFileSync(
      path.resolve(process.cwd(), "apps/app/src/lib/tenant-context.ts"),
      "utf8",
    );
    assert.doesNotMatch(
      tenantCtxSrc,
      /authorization/i,
      "resolveTenant must never authenticate from Authorization Bearer headers",
    );

    for (const file of routes) {
      const rel = path.relative(captureApiDir, file).replace(/\\/g, "/");
      const src = fs.readFileSync(file, "utf8");
      if (rel === "pair/route.ts") {
        assert.match(
          src,
          /claimCompanionSession/,
          "pair/route.ts must delegate to claimCompanionSession",
        );
      } else if (rel === "ingest/route.ts") {
        assert.match(
          src,
          /extractBearer\(/,
          "ingest/route.ts must require companion Bearer token",
        );
      } else {
        assert.match(
          src,
          /readGate\(|writeGate\(|resolveTenant\(/,
          `Desktop capture route ${rel} MUST enforce session+tenant gate`,
        );
        assert.match(
          src,
          /status:\s*401|gate\.code/,
          `Desktop capture route ${rel} must return 401/403 when unauthenticated`,
        );
        assert.doesNotMatch(
          src,
          /extractBearer\(|authorization/i,
          `Desktop capture route ${rel} must NEVER accept phone companion Bearer tokens`,
        );
      }
    }
  });

  it("enforces R1 service-layer SQL isolation across all capture API routes and UI modules", () => {
    const roots = [
      path.resolve(process.cwd(), "apps/app/src/app/api/capture"),
      path.resolve(process.cwd(), "apps/app/src/modules/capture"),
    ];
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "__tests__") walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          files.push(full);
        }
      }
    };
    roots.forEach(walk);
    assert.ok(
      files.length >= 20,
      `Expected >=20 capture route/UI files, got ${files.length}`,
    );

    for (const file of files) {
      const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
      const src = fs.readFileSync(file, "utf8");
      assert.doesNotMatch(
        src,
        /\bcreateSql\b|\bwithTenantTx\b|\bwithUserTx\b|from\s+["']drizzle-orm["']|\bFROM\s+public\.|\bINSERT\s+INTO\s+public\.|\bUPDATE\s+public\.|\bDELETE\s+FROM\s+public\./i,
        `R1 violation: raw SQL or DB client helper found in ${rel}`,
      );
    }
  });
});
