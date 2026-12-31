import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Config } from "drizzle-kit";

function assertQaDatabaseUrl(url: string): void {
  if (process.env.QA_MODE !== "1") return;
  const parsed = new URL(url);
  const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  const qaPort = process.env.QA_PORT ?? "54340";
  const isLocal =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "::1";
  if (database !== "hisab_qa" || !isLocal || parsed.port !== qaPort) {
    throw new Error(
      `QA_MODE=1 requires DATABASE_URL to target localhost:${qaPort}/hisab_qa.`,
    );
  }
}

function databaseUrl(): string {
  const direct = process.env.DATABASE_URL_DIRECT?.trim();
  const runtime = process.env.DATABASE_URL?.trim();
  if (direct || runtime) {
    const selected = direct || runtime!;
    assertQaDatabaseUrl(selected);
    const parsed = new URL(selected);
    const isLoopback =
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1";
    if (
      !isLoopback &&
      (parsed.port === "6543" ||
        parsed.searchParams.get("pgbouncer") === "true")
    ) {
      throw new Error(
        "drizzle-kit migrations require DATABASE_URL_DIRECT (session/direct Postgres on port 5432), not transaction pooler port 6543.",
      );
    }
    return selected;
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
