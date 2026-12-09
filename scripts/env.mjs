import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { applyQaTestTarget, assertQaDatabaseUrl } from "./qa-target.mjs";

const ROOT = resolve(import.meta.dirname, "..");

/**
 * Populates process.env from the repo-root .env without ever printing a value.
 * Already-set variables win, so CI and shell overrides are respected.
 */
export function loadEnv() {
  const path = resolve(ROOT, ".env");
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    if (process.env[key] !== undefined) continue;
    process.env[key] = line
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
}

export const DEFAULT_DATABASE_URL =
  "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test";

/**
 * Local test database. A provisioned QA checkout always wins over the repo `.env`, so a
 * test or script can never land on the shared development database by accident. An
 * explicit DATABASE_URL still outranks both. Refuses any non-local host.
 */
export function databaseUrl() {
  if (process.env.QA_MODE === "1") {
    applyQaTestTarget();
  }
  loadEnv();
  const url = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
  const parsed = new URL(url);
  if (process.env.QA_MODE === "1") {
    assertQaDatabaseUrl(url);
    return url;
  }

  const host = parsed.hostname;
  if (host !== "localhost" && host !== "127.0.0.1" && host !== "::1") {
    throw new Error(
      `Refusing to run against non-local host "${host}". Set DATABASE_URL to the local test database.`,
    );
  }
  return url;
}
