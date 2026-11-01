import { applyQaTestTarget } from "../../scripts/qa-target.mjs";
applyQaTestTarget();
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Config } from "drizzle-kit";

function assertQaDatabaseUrl(url: string): void {
  if (process.env.QA_MODE !== "1") return;
  const parsed = new URL(url);
  const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  const isLocal =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "::1";
  if (database !== "hisab_qa" || !isLocal || (parsed.port !== "54340" && parsed.port !== "54341")) {
    throw new Error(
      "QA_MODE=1 requires DATABASE_URL to target localhost:54340/hisab_qa.",
    );
  }
}

function databaseUrl(): string {
  if (process.env.DATABASE_URL) {
    assertQaDatabaseUrl(process.env.DATABASE_URL);
    return process.env.DATABASE_URL;
  }
  const path = resolve(process.cwd(), "../../.env");
  if (!existsSync(path)) {
    if (process.env.QA_MODE === "1") {
      throw new Error(
        "QA_MODE=1 requires an explicit DATABASE_URL for hisab_qa.",
      );
    }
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
  assertQaDatabaseUrl(value);
  return value;
}

const url = databaseUrl();

export default {
  schema: "./src/schema",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url,
  },
} satisfies Config;
