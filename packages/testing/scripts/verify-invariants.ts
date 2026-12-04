import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const testingRoot = resolve(import.meta.dirname, "..");

const res = spawnSync("pnpm", ["exec", "vitest", "run"], {
  cwd: testingRoot,
  stdio: "inherit",
  shell: process.platform === "win32",
});

process.exit(res.status ?? 1);
