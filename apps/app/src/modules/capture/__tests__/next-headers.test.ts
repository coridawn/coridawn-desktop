import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import nextConfig from "../../../../next.config";

describe("Wave 2 Companion Security Headers & Log-Leak Guard", () => {
  it("keeps camera=() globally on /:path* and overrides camera=(self) + no-referrer only on /s routes", async () => {
    assert.ok(typeof nextConfig.headers === "function");
    const rules = await nextConfig.headers();

    const globalRule = rules.find((r) => r.source === "/:path*");
    assert.ok(globalRule, "Global /:path* header rule must exist");
    const globalPerm = globalRule.headers.find(
      (h) => h.key.toLowerCase() === "permissions-policy",
    );
    assert.ok(globalPerm?.value.includes("camera=()"));

    for (const companionSource of ["/s", "/s/:path*"]) {
      const rule = rules.find((r) => r.source === companionSource);
      assert.ok(
        rule,
        `Companion route ${companionSource} header rule must exist`,
      );
      const perm = rule.headers.find(
        (h) => h.key.toLowerCase() === "permissions-policy",
      );
      const ref = rule.headers.find(
        (h) => h.key.toLowerCase() === "referrer-policy",
      );
      assert.equal(perm?.value, "camera=(self), geolocation=(), microphone=()");
      assert.equal(ref?.value, "no-referrer");
    }
  });

  it("never logs raw tokens, PINs, bearer secrets, or JWTs in capture API/service modules", () => {
    const appCaptureApi = path.resolve(
      process.cwd(),
      "apps/app/src/app/api/capture",
    );
    const svcCapture = path.resolve(
      process.cwd(),
      "packages/services/src/capture",
    );

    const files: string[] = [];
    const walk = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "__tests__") walk(full);
        } else if (entry.name.endsWith(".ts")) {
          files.push(full);
        }
      }
    };
    walk(appCaptureApi);
    walk(svcCapture);

    assert.ok(files.length >= 6);
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      const logLines = content
        .split(/\r?\n/)
        .filter((l) => /console\.(log|info|warn|error|debug)\s*\(/.test(l));
      for (const line of logLines) {
        assert.equal(
          /\b(token|pin|bearer|jwt|payloadText)\b/i.test(line),
          false,
          `Potential secret log in ${file}: ${line}`,
        );
      }
    }
  });
});
