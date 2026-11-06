import postgres, { type Sql } from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as schema from "./schema";

if (!process.env.DATABASE_URL) {
  try {
    const dir =
      typeof import.meta.dirname === "string"
        ? import.meta.dirname
        : dirname(fileURLToPath(import.meta.url));
    const rootEnv = resolve(dir, "../../../.env");
    if (existsSync(rootEnv) && typeof process.loadEnvFile === "function") {
      process.loadEnvFile(rootEnv);
    }
  } catch {
    // Ignore bundler environments where path resolution is not available
  }
}

const DEFAULT_DATABASE_URL =
  "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test";

declare global {
  var __indisoftpro_sql_clients__: Map<string, Sql> | undefined;
  var __indisoftpro_drizzle_dbs__:
    Map<string, PostgresJsDatabase<typeof schema>> | undefined;
}

const clientMap = (globalThis.__indisoftpro_sql_clients__ ??= new Map());
const dbMap = (globalThis.__indisoftpro_drizzle_dbs__ ??= new Map());

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Creates or retrieves a cached postgres.js client with proper date parsing for timestamps (OIDs 1114 and 1184). */
export function createSql(
  url = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL,
): Sql {
  if (!url) throw new Error("DATABASE_URL is not set");
  if (process.env.QA_MODE === "1") assertQaDatabaseUrl(url);
  let client = clientMap.get(url);
  if (!client) {
    client = postgres(url, {
      max: 10,
      idle_timeout: 20,
      prepare: false,
      types: {
        timestamp: {
          to: 1114,
          from: [1114],
          serialize: (x: any) => (x instanceof Date ? x.toISOString() : x),
          parse: (x: any) => (x ? new Date(x) : null),
        },
        timestamptz: {
          to: 1184,
          from: [1184],
          serialize: (x: any) => (x instanceof Date ? x.toISOString() : x),
          parse: (x: any) => (x ? new Date(x) : null),
        },
      },
    });
    clientMap.set(url, client);
  }
  return client;
}

/** Creates or retrieves a cached Drizzle DB instance. */
export function createDb(
  url = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL,
): PostgresJsDatabase<typeof schema> {
  let db = dbMap.get(url);
  if (!db) {
    const sql = createSql(url);
    db = drizzle(sql, { schema });
    dbMap.set(url, db);
  }
  return db as PostgresJsDatabase<typeof schema>;
}

export { schema };

/** Validates that DATABASE_URL points to Docker or an allowlisted dev project. */
export function validateDbTarget(
  url = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL,
): void {
  if (!url) throw new Error("DATABASE_URL is not set");
  if (process.env.QA_MODE === "1") {
    assertQaDatabaseUrl(url);
    return;
  }

  // Allow Docker (localhost or 127.0.0.1 on non-standard ports)
  const urlObj = new URL(url);
  const isLocalhost =
    urlObj.hostname === "localhost" || urlObj.hostname === "127.0.0.1";
  const port = parseInt(urlObj.port, 10);
  const isNonStandardPort = port > 5432;

  if (isLocalhost && isNonStandardPort) return;

  // Allowlisted dev project (Supabase project reference)
  const devProjectPattern =
    /^postgres(ql)?:\/\/postgres\.[a-z0-9_.-]+:[^@]+@aws-0-[a-z0-9-]+\.pooler\.supabase\.com:[0-9]+\/postgres(\?.*)?$/;
  if (devProjectPattern.test(url)) return;

  throw new Error(
    "DATABASE_URL must point to Docker or an allowlisted dev project. Refusing to connect to unapproved target.",
  );
}

function assertQaDatabaseUrl(url: string): void {
  const parsed = new URL(url);
  const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  const qaPort = process.env.QA_PORT ?? "54340";
  const isLocal =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "::1";
  if (
    (database !== "hisab_qa" && !database.startsWith("hisab_")) ||
    !isLocal ||
    parsed.port !== qaPort
  ) {
    throw new Error(
      `QA_MODE=1 requires DATABASE_URL to target localhost:${qaPort}/hisab_qa.`,
    );
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Runs a transaction with tenant context set via set_config. */
export async function withTenantTx<T>(
  sql: ReturnType<typeof createSql>,
  companyId: string,
  userId: string,
  callback: (tx: ReturnType<typeof createDb>) => Promise<T>,
): Promise<T> {
  const result = await sql.begin(async (txSql: any) => {
    await txSql`SELECT set_config('app.company_id', ${companyId}, true)`;
    await txSql`SELECT set_config('app.user_id', ${userId}, true)`;
    if (!txSql.options && (sql as any).options) {
      txSql.options = (sql as any).options;
    }
    // Use the transaction sql for the drizzle instance
    const tx = drizzle(txSql, { schema });
    return callback(tx as any);
  });
  return result as T;
}

/**
 * Runs a transaction with user context set via set_config (no company_id).
 * Use this for user-scoped tables (onboarding_draft, import_job, bridge_pair_code)
 * when there is no company context yet (e.g. onboarding flows).
 */
export async function withUserTx<T>(
  sql: ReturnType<typeof createSql>,
  userId: string,
  callback: (tx: ReturnType<typeof createDb>) => Promise<T>,
): Promise<T> {
  const result = await sql.begin(async (txSql: any) => {
    await txSql`SELECT set_config('app.user_id', ${userId}, true)`;
    if (!txSql.options && (sql as any).options) {
      txSql.options = (sql as any).options;
    }
    const tx = drizzle(txSql, { schema });
    return callback(tx as any);
  });
  return result as T;
}

/**
 * Result returned by the claim_bridge_pair_code() SECURITY DEFINER function.
 */
export interface ClaimBridgePairCodeResult {
  result_code: "ok" | "not_found" | "expired" | "already_used";
  job_id: string | null;
  job_token: string | null;
  owner_user_id: string | null;
}

export * from "./seeds/index";

/* eslint-enable @typescript-eslint/no-explicit-any */
