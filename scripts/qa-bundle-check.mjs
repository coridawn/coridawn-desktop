import { readdirSync, readFileSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const buildDirs = [
  "apps/app/.next/server",
  "apps/app/.next/static",
  "apps/accounts/.next/server",
  "apps/accounts/.next/static",
];
const findings = [];

for (const buildDir of buildDirs) {
  const absoluteBuildDir = resolve(root, buildDir);
  if (!statSync(absoluteBuildDir, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`Production build output is missing: ${buildDir}`);
  }

  const pending = [absoluteBuildDir];
  while (pending.length > 0) {
    const directory = pending.pop();
    if (!directory) continue;
    for (const entry of readdirSync(directory)) {
      const path = resolve(directory, entry);
      if (statSync(path).isDirectory()) {
        pending.push(path);
        continue;
      }
      const contents = readFileSync(path, "utf8");
      if (
        contents.includes("/api/_qa/session") ||
        contents.includes("api/_qa/session") ||
        contents.includes("QA_SESSION_SECRET")
      ) {
        findings.push(relative(root, path));
      }
    }
  }
}

if (findings.length > 0) {
  console.error("QA-only session markers found in production bundles:");
  for (const finding of findings) console.error(`- ${finding}`);
  process.exitCode = 1;
} else {
  console.log(
    "PASS: no QA session route or secret marker in either production bundle.",
  );
}
