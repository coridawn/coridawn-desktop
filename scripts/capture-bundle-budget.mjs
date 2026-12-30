import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const appDir = resolve(root, "apps/app");
const nextDir = resolve(appDir, ".next");

const statsPath = resolve(nextDir, "diagnostics/route-bundle-stats.json");
const manifestPath = resolve(nextDir, "build-manifest.json");

if (!existsSync(statsPath) || !existsSync(manifestPath)) {
  console.error(
    "Missing Next.js production build diagnostics in apps/app/.next. Run pnpm --filter @coridawn/app build first.",
  );
  process.exit(1);
}

const stats = JSON.parse(readFileSync(statsPath, "utf8"));
const buildManifest = JSON.parse(readFileSync(manifestPath, "utf8"));

const normalizeChunk = (p) =>
  p
    .replace(/\\/g, "/")
    .replace(/^\.next\//, "")
    .replace(/^\//, "");

const sharedSet = new Set(
  [
    ...(buildManifest.polyfillFiles ?? []),
    ...(buildManifest.rootMainFiles ?? []),
  ].map(normalizeChunk),
);

// Check heavy dashboard dependencies never leaked into phone companion /s routes
const FORBIDDEN_MARKERS = [
  { name: "recharts", pattern: /\brecharts\b/ },
  {
    name: "@tanstack/react-table",
    pattern: /@tanstack\/react-table|useReactTable/,
  },
  { name: "@xyflow/react", pattern: /@xyflow\/react|ReactFlowProvider/ },
];

// Baseline measured on feat/capture-w4 (253.46 KB gz route+root-layout JS vs 950.22 KB gz on /capture/inbox);
// + 15% ceiling ensures lazy 1D fallback (`zxing-wasm` dynamically imported) never bloats /s first-load JS.
const ROUTE_SPECIFIC_BASELINE_BYTES = Math.round(253.46 * 1024);
const ROUTE_SPECIFIC_BUDGET_BYTES = Math.round(
  ROUTE_SPECIFIC_BASELINE_BYTES * 1.15,
);

function inspectRoute(routeName) {
  const entry = stats.find((r) => r.route === routeName);
  if (!entry) return null;

  let sharedGz = 0;
  let routeSpecificGz = 0;
  const heavyHits = [];
  const routeChunks = [];

  for (const rawChunk of entry.firstLoadChunkPaths ?? []) {
    const norm = normalizeChunk(rawChunk);
    const abs = resolve(nextDir, norm);
    if (!existsSync(abs)) continue;
    const content = readFileSync(abs);
    const gz = gzipSync(content).length;
    if (sharedSet.has(norm)) {
      sharedGz += gz;
    } else {
      routeSpecificGz += gz;
      routeChunks.push({ chunk: norm, gz });
      const text = content.toString("utf8");
      for (const marker of FORBIDDEN_MARKERS) {
        if (marker.pattern.test(text)) {
          heavyHits.push(`${marker.name} in ${norm}`);
        }
      }
    }
  }

  return {
    route: routeName,
    sharedGz,
    routeSpecificGz,
    totalGz: sharedGz + routeSpecificGz,
    heavyHits,
    routeChunks,
  };
}

const targetRoutes = ["/s", "/s/[token]"];
let failed = false;

console.log(
  "Capture /s Two-Part Bundle Budget Check (Next.js production build):",
);
for (const routeName of targetRoutes) {
  const res = inspectRoute(routeName);
  if (!res) {
    console.error(
      `FAIL: Route ${routeName} missing from route-bundle-stats.json`,
    );
    failed = true;
    continue;
  }
  const sharedKb = (res.sharedGz / 1024).toFixed(2);
  const routeKb = (res.routeSpecificGz / 1024).toFixed(2);
  const totalKb = (res.totalGz / 1024).toFixed(2);
  const budgetKb = (ROUTE_SPECIFIC_BUDGET_BYTES / 1024).toFixed(2);

  console.log(
    `  ${res.route}: shared_runtime=${sharedKb} KB gz | route_specific=${routeKb} KB gz (budget <= ${budgetKb} KB gz) | total_first_load=${totalKb} KB gz | chunks=${res.routeChunks.length}`,
  );

  if (res.heavyHits.length > 0) {
    console.error(
      `FAIL: ${res.route} pulled forbidden heavy dashboard chunks: ${res.heavyHits.join(", ")}`,
    );
    failed = true;
  }
  if (res.routeSpecificGz > ROUTE_SPECIFIC_BUDGET_BYTES) {
    console.error(
      `FAIL: ${res.route} route-specific JS ${routeKb} KB gz exceeds ${budgetKb} KB gz budget.`,
    );
    failed = true;
  }
}

const inboxInfo = inspectRoute("/capture/inbox");
if (inboxInfo) {
  console.log(
    `  (ref) /capture/inbox: shared=${(inboxInfo.sharedGz / 1024).toFixed(2)} KB gz | route_specific=${(inboxInfo.routeSpecificGz / 1024).toFixed(2)} KB gz`,
  );
}

if (failed) {
  process.exit(1);
}
console.log(
  "PASS: /s two-part bundle budget & heavy-chunk isolation verified.",
);
