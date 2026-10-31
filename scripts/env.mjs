import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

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

/** Local test database. Refuses to point at anything that is not localhost. */
export function databaseUrl() {
  loadEnv();
  const url = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
  const parsed = new URL(url);
  if (process.env.QA_MODE === "1") {
    const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
    const isLocal =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1";
    if (database !== "hisab_qa" || !isLocal || parsed.port !== "54340") {
      throw new Error(
        'QA_MODE=1 requires DATABASE_URL to target localhost:54340/hisab_qa.',
      );
    }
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
