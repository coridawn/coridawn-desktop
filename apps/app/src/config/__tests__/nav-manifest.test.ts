import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { NAV_MANIFEST, navEntrySchema } from "../nav-manifest";

const APP_SHELL_DIR = path.resolve(
  import.meta.dirname,
  "../../app/(shell)",
);

function collectShellRoutes(
  dir: string,
  prefix = "",
  includeRouteHandlers = false,
): string[] {
  const routes: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      // Dynamic catch-all / parameter segments are covered via their parent or canonical static entries
      if (entry.name.startsWith("[")) continue;
      routes.push(
        ...collectShellRoutes(
          path.join(dir, entry.name),
          `${prefix}/${entry.name}`,
          includeRouteHandlers,
        ),
      );
    } else if (
      entry.isFile() &&
      (entry.name === "page.tsx" ||
        (includeRouteHandlers && entry.name === "route.ts"))
    ) {
      routes.push(prefix || "/");
    }
  }
  return routes;
}

describe("nav-manifest single source of truth & route coverage", () => {
  it("validates every manifest entry against zod schema with unique ids", () => {
    const ids = new Set<string>();
    for (const entry of NAV_MANIFEST) {
      navEntrySchema.parse(entry);
      assert.equal(ids.has(entry.id), false, `Duplicate nav id: ${entry.id}`);
      ids.add(entry.id);
    }
    assert.ok(NAV_MANIFEST.length >= 40);
  });

  it("covers every static route in app/(shell)/**/page.tsx", () => {
    const diskRoutes = collectShellRoutes(APP_SHELL_DIR);
    const manifestBasePaths = new Set(
      NAV_MANIFEST.filter((e) => e.href).map((e) => e.href!.split("?")[0]!),
    );

    const missing = diskRoutes.filter((r) => !manifestBasePaths.has(r));
    assert.deepEqual(
      missing,
      [],
      `Routes in app/(shell) missing from NAV_MANIFEST: ${missing.join(", ")}`,
    );
  });

  it("ensures every manifest href resolves to an existing route in app/", () => {
    const diskRoutes = new Set(collectShellRoutes(APP_SHELL_DIR, "", true));
    const invalid: string[] = [];

    for (const entry of NAV_MANIFEST) {
      if (!entry.href) continue;
      const basePath = entry.href.split("?")[0]!;
      if (diskRoutes.has(basePath)) continue;
      if (basePath.startsWith("/settings/")) continue; // handled by (shell)/settings/[[...section]]/page.tsx
      if (basePath.startsWith("/reports/")) continue; // handled by (shell)/reports/[report]/page.tsx
      if (basePath === "/onboarding") continue; // handled by app/onboarding/page.tsx
      invalid.push(`${entry.id} -> ${entry.href}`);
    }

    assert.deepEqual(
      invalid,
      [],
      `Manifest entries pointing to non-existent routes: ${invalid.join(", ")}`,
    );
  });

  it("uses Banking as canonical label for /banking (no Money mismatch)", () => {
    const banking = NAV_MANIFEST.find((e) => e.id === "banking");
    assert.equal(banking?.title, "Banking");
    assert.ok(banking?.keywords.includes("money"));
  });
});
