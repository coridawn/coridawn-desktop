import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Config } from "drizzle-kit";

/**
 * drizzle-kit does not load .env, and the value must never be printed, so read
 * DATABASE_URL out of the repo-root .env here. An explicit env var still wins.
 */
function databaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const path = resolve(process.cwd(), "../../.env");
  if (!existsSync(path)) {
    return "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test";
  }
  const line = readFileSync(path, "utf8")
    .split(/\r?\n/)
    .find((l) => l.trim().startsWith("DATABASE_URL="));
  const value = line
    ?.slice(line.indexOf("=") + 1)
    .trim()
    .replace(/^["']|["']$/g, "");
  if (!value) throw new Error("DATABASE_URL is not set in .env");
  return value;
}

export default {
  schema: "./src/schema",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: databaseUrl(),
  },
} satisfies Config;
