import { createHash } from "node:crypto";
import postgres, { type Sql } from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { sql as drizzleSql } from "drizzle-orm";
import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as schema from "./schema";
import { runEnsureMasters } from "./seeds/index";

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
function tryParseUrl(raw: string | undefined): URL | null {
  if (!raw || !raw.trim()) return null;
  try {
    return new URL(raw.trim());
  } catch {
    return null;
  }
}

/** Resolves TLS requirement for Postgres connections (required for non-loopback prod). */
export function resolvePostgresSslOption(
  url: string,
  env: Record<string, string | undefined> = process.env,
): "require" | false | undefined {
  const parsed = tryParseUrl(url);
  if (!parsed) {
    return env.NODE_ENV === "production" ||
      env.PGSSLMODE?.toLowerCase() === "require"
      ? "require"
      : undefined;
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback =
    host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (isLoopback) return false;
  const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();
  const pgSslMode = env.PGSSLMODE?.toLowerCase();
  if (sslMode === "disable" || pgSslMode === "disable") return false;
  if (
    sslMode === "require" ||
    pgSslMode === "require" ||
    env.NODE_ENV === "production"
  ) {
    return "require";
  }
  return undefined;
}

/** Resolves migration database URL, preferring DATABASE_URL_DIRECT and rejecting port 6543 transaction pooler. */
export function resolveMigrationDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const candidate =
    env.DATABASE_URL_DIRECT?.trim() ||
    env.DATABASE_URL?.trim() ||
    DEFAULT_DATABASE_URL;
  const parsed = new URL(candidate);
  const host = parsed.hostname.toLowerCase();
  const isLoopback =
    host === "localhost" || host === "127.0.0.1" || host === "::1";
  const isTxPooler =
    parsed.port === "6543" ||
    parsed.searchParams.get("pgbouncer") === "true" ||
    (host.includes("pooler.") && parsed.port !== "5432");
  if (!isLoopback && isTxPooler) {
    throw new Error(
      "Database migrations require a direct/session Postgres connection (set DATABASE_URL_DIRECT on port 5432), not a transaction pooler (port 6543 / pgbouncer=true).",
    );
  }
  return candidate;
}

function resolveRuntimeDatabaseUrl(explicitUrl?: string): string {
  const raw =
    explicitUrl !== undefined
      ? explicitUrl
      : (process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL);
  const url = raw.trim();
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

function getOrCreateSql(explicitUrl?: string): Sql {
  const url = resolveRuntimeDatabaseUrl(explicitUrl);
  if (process.env.QA_MODE === "1") assertQaDatabaseUrl(url);
  let client = clientMap.get(url);
  if (!client) {
    const ssl = resolvePostgresSslOption(url, process.env);
    const isVercel = process.env.VERCEL === "1";
    client = postgres(url, {
      // Vercel Fluid Compute handles concurrent requests & Promise.all in one isolate;
      // max: 5 avoids single-socket starvation/deadlock while idle_timeout/max_lifetime drain fast on Supavisor :6543.
      max: isVercel ? 5 : 10,
      idle_timeout: isVercel ? 5 : 20,
      ...(isVercel ? { max_lifetime: 60 } : {}),
      prepare: false,
      ...(ssl !== undefined ? { ssl } : {}),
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

function getOrCreateDb(
  explicitUrl?: string,
): PostgresJsDatabase<typeof schema> {
  const url = resolveRuntimeDatabaseUrl(explicitUrl);
  let db = dbMap.get(url);
  if (!db) {
    const sql = getOrCreateSql(url);
    db = drizzle(sql, { schema });
    dbMap.set(url, db);
  }
  return db as PostgresJsDatabase<typeof schema>;
}

export function isRequireDbEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.CORIDAWN_REQUIRE_DB === "1";
}

/**
 * Checks whether the canonical test database is reachable.
 * When `CORIDAWN_REQUIRE_DB=1`, throws loudly instead of letting DB-gated suites skip.
 */
export async function assertTestDbReachable(
  explicitUrl?: string,
): Promise<boolean> {
  const requireDb = isRequireDbEnabled();
  const candidate = (
    explicitUrl ??
    process.env.DATABASE_URL ??
    DEFAULT_DATABASE_URL
  ).trim();
  if (!candidate) {
    if (requireDb) {
      throw new Error(
        "CORIDAWN_REQUIRE_DB=1: DATABASE_URL is not configured. Run 'pnpm db:test:up'.",
      );
    }
    return false;
  }

  let probe: Sql | null = null;
  try {
    const ssl = resolvePostgresSslOption(candidate, process.env);
    probe = postgres(candidate, {
      max: 1,
      connect_timeout: 2,
      idle_timeout: 1,
      prepare: false,
      ...(ssl !== undefined ? { ssl } : {}),
    });
    await probe`SELECT 1`;
    return true;
  } catch (err) {
    if (requireDb) {
      let safeTarget = "localhost:54330/indisoftpro_test";
      try {
        const u = new URL(candidate);
        safeTarget = `${u.hostname}:${u.port || "5432"}${u.pathname}`;
      } catch {
        // Keep safe placeholder
      }
      throw new Error(
        `CORIDAWN_REQUIRE_DB=1: PostgreSQL test DB unreachable at ${safeTarget}: ${
          err instanceof Error ? err.message : String(err)
        }`,
        { cause: err },
      );
    }
    return false;
  } finally {
    if (probe) {
      await probe.end({ timeout: 1 }).catch(() => {});
    }
  }
}

/** Creates or retrieves a lazy cached postgres.js client (defers URL parsing and connection until first query). */
export function createSql(explicitUrl?: string): Sql {
  if (process.env.QA_MODE === "1" && explicitUrl) {
    assertQaDatabaseUrl(explicitUrl.trim());
  }
  const target = (() => {}) as unknown as Sql;
  return new Proxy(target, {
    apply(_t, thisArg, args) {
      const real = getOrCreateSql(explicitUrl) as any;
      return Reflect.apply(real, thisArg, args);
    },
    get(_t, prop) {
      if (prop === "then") return undefined;
      const real = getOrCreateSql(explicitUrl) as any;
      const val = Reflect.get(real, prop, real);
      return typeof val === "function" ? val.bind(real) : val;
    },
    set(_t, prop, value) {
      return Reflect.set(getOrCreateSql(explicitUrl) as any, prop, value);
    },
    has(_t, prop) {
      return Reflect.has(getOrCreateSql(explicitUrl) as any, prop);
    },
  });
}

/** Creates or retrieves a lazy cached Drizzle DB instance (defers URL parsing and connection until first query). */
export function createDb(
  explicitUrl?: string,
): PostgresJsDatabase<typeof schema> {
  return new Proxy({} as PostgresJsDatabase<typeof schema>, {
    get(_t, prop) {
      if (prop === "then") return undefined;
      const real = getOrCreateDb(explicitUrl) as any;
      const val = Reflect.get(real, prop, real);
      return typeof val === "function" ? val.bind(real) : val;
    },
    has(_t, prop) {
      return Reflect.has(getOrCreateDb(explicitUrl) as any, prop);
    },
  });
}

export { schema };

interface ActiveClockLike {
  now(): Date;
}

interface ClockStoreLike {
  getStore(): ActiveClockLike | undefined;
  run<T>(clock: ActiveClockLike, fn: () => T): T;
}

const GLOBAL_CLOCK_STORE_KEY = Symbol.for("indisoftpro.clockStore");
const GLOBAL_CLOCK_FALLBACK_KEY = Symbol.for("indisoftpro.clockFallbackStack");

if (!(globalThis as Record<symbol, unknown>)[GLOBAL_CLOCK_STORE_KEY]) {
  (globalThis as Record<symbol, unknown>)[GLOBAL_CLOCK_STORE_KEY] =
    new AsyncLocalStorage<ActiveClockLike>();
}

/**
 * Returns the active timestamp from the ambient `withClock(...)` store (or `new Date()` in production).
 */
export function getActiveClockNow(): Date {
  const g = globalThis as Record<symbol, unknown>;
  const store = g[GLOBAL_CLOCK_STORE_KEY] as ClockStoreLike | undefined;
  const fromStore = store?.getStore();
  if (fromStore) return fromStore.now();
  const stack = g[GLOBAL_CLOCK_FALLBACK_KEY] as ActiveClockLike[] | undefined;
  return stack && stack.length > 0
    ? stack[stack.length - 1]!.now()
    : new Date();
}

/**
 * Centralized audit log insert that stamps `created_at` from `getActiveClockNow()` (or explicit override).
 */
export async function recordAuditLogInTx(
  tx: any,
  entry: {
    companyId: string;
    userId: string;
    action: string;
    entityType: string;
    entityId: string;
    changes: unknown;
    createdAt?: Date;
  },
): Promise<void> {
  await tx.insert(schema.auditLog).values({
    companyId: entry.companyId,
    userId: entry.userId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    changes: entry.changes,
    createdAt: entry.createdAt ?? getActiveClockNow(),
  });
}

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

export interface TenantTxContextOptions {
  requestId?: string | null;
  auditReason?: string | null;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Runs a transaction with tenant context set via set_config. */
export async function withTenantTx<T>(
  sql: ReturnType<typeof createSql>,
  companyId: string,
  userId: string,
  callback: (tx: ReturnType<typeof createDb>) => Promise<T>,
  options?: TenantTxContextOptions,
): Promise<T> {
  const result = await sql.begin(async (txSql: any) => {
    await txSql`SELECT set_config('app.company_id', ${companyId}, true)`;
    await txSql`SELECT set_config('app.user_id', ${userId}, true)`;
    if (options?.requestId !== undefined) {
      await txSql`SELECT set_config('app.request_id', ${options.requestId ?? ""}, true)`;
    }
    if (options?.auditReason !== undefined) {
      await txSql`SELECT set_config('app.audit_reason', ${options.auditReason ?? ""}, true)`;
    }
    if (!txSql.options && (sql as any).options) {
      txSql.options = (sql as any).options;
    }
    // Use the transaction sql for the drizzle instance
    const tx = drizzle(txSql, { schema });
    return callback(tx as any);
  });
  return result as T;
}

export interface AuditEventHashInput {
  prevHash: string;
  companyId: string;
  entityType: string;
  entityId: string;
  action: string;
  actorUserId: string;
  requestId?: string | null;
  reason?: string | null;
  beforeData?: unknown;
  afterData?: unknown;
  diffData?: unknown;
  createdAtIsoUtc: string;
}

export function canonicalAuditJson(value: unknown): string {
  if (value === undefined || value === null) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalAuditJson(v)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${canonicalAuditJson(obj[k])}`)
    .join(",")}}`;
}

/** Pure canonical SHA-256 chain hash helper for unit/offline chain checks. */
export function computeAuditEventHash(input: AuditEventHashInput): string {
  const payload = [
    input.prevHash || "GENESIS",
    input.companyId || "",
    input.entityType || "",
    input.entityId || "",
    input.action || "",
    input.actorUserId || "system",
    input.requestId || "",
    input.reason || "",
    canonicalAuditJson(input.beforeData),
    canonicalAuditJson(input.afterData),
    canonicalAuditJson(input.diffData),
    input.createdAtIsoUtc,
  ].join("|");
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

export function verifyCanonicalAuditEventList(
  events: ReadonlyArray<{
    id: string;
    companyId: string;
    entityType: string;
    entityId: string;
    action: string;
    actorUserId: string;
    requestId?: string | null;
    reason?: string | null;
    beforeData?: unknown;
    afterData?: unknown;
    diffData?: unknown;
    prevHash: string;
    eventHash: string;
    createdAtIsoUtc: string;
  }>,
): {
  ok: boolean;
  checkedRows: number;
  firstBrokenId: string | null;
  reason: string | null;
} {
  let expectedPrev = "GENESIS";
  let checked = 0;
  for (const ev of events) {
    checked += 1;
    if (ev.prevHash !== expectedPrev) {
      return {
        ok: false,
        checkedRows: checked,
        firstBrokenId: ev.id,
        reason: "prev_hash mismatch (broken chain link)",
      };
    }
    const recomputed = computeAuditEventHash({
      prevHash: ev.prevHash,
      companyId: ev.companyId,
      entityType: ev.entityType,
      entityId: ev.entityId,
      action: ev.action,
      actorUserId: ev.actorUserId,
      requestId: ev.requestId,
      reason: ev.reason,
      beforeData: ev.beforeData,
      afterData: ev.afterData,
      diffData: ev.diffData,
      createdAtIsoUtc: ev.createdAtIsoUtc,
    });
    if (ev.eventHash !== recomputed) {
      return {
        ok: false,
        checkedRows: checked,
        firstBrokenId: ev.id,
        reason: "event_hash mismatch (payload tampered)",
      };
    }
    expectedPrev = ev.eventHash;
  }
  return { ok: true, checkedRows: checked, firstBrokenId: null, reason: null };
}

export async function verifyAuditEventChain(
  tx: any,
  companyId: string,
): Promise<{
  ok: boolean;
  checkedRows: number;
  firstBrokenId: string | null;
  reason: string | null;
}> {
  const rows = (await tx.execute(drizzleSql`
    SELECT ok, checked_rows::int AS "checkedRows", first_broken_id::text AS "firstBrokenId", reason
    FROM public.fn_verify_audit_log_chain(${companyId}::uuid)
  `)) as Array<{
    ok: boolean;
    checkedRows: number;
    firstBrokenId: string | null;
    reason: string | null;
  }>;
  return (
    rows[0] ?? {
      ok: true,
      checkedRows: 0,
      firstBrokenId: null,
      reason: null,
    }
  );
}

export async function listEntityAuditTimeline(
  tx: any,
  companyId: string,
  entityType: string,
  entityId: string,
): Promise<
  Array<{
    id: string;
    entityType: string;
    entityId: string;
    action: string;
    actorUserId: string;
    requestId: string | null;
    reason: string | null;
    beforeData: unknown;
    afterData: unknown;
    diffData: unknown;
    prevHash: string;
    eventHash: string;
    createdAt: string;
  }>
> {
  return (await tx.execute(drizzleSql`
    SELECT
      id::text AS id,
      entity_type AS "entityType",
      entity_id AS "entityId",
      action,
      user_id AS "actorUserId",
      request_id AS "requestId",
      reason,
      before_data AS "beforeData",
      after_data AS "afterData",
      changes AS "diffData",
      COALESCE(prev_hash, 'GENESIS') AS "prevHash",
      COALESCE(row_hash, '') AS "eventHash",
      created_at::text AS "createdAt"
    FROM public.audit_log
    WHERE company_id = ${companyId}::uuid
      AND entity_type = ${entityType}
      AND entity_id = ${entityId}
    ORDER BY seq ASC, created_at ASC, id ASC
  `)) as Array<{
    id: string;
    entityType: string;
    entityId: string;
    action: string;
    actorUserId: string;
    requestId: string | null;
    reason: string | null;
    beforeData: unknown;
    afterData: unknown;
    diffData: unknown;
    prevHash: string;
    eventHash: string;
    createdAt: string;
  }>;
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

export interface EnsureCompanyMastersInput {
  companyId: string;
  tx?: any;
  userId?: string;
}

/**
 * Idempotent company masters setup: ensures standard accounting groups,
 * default ledgers, units, stock defaults, tax slabs, and numbering sequences.
 */
export async function ensureCompanyMasters(
  input: string | EnsureCompanyMastersInput,
  options?: { tx?: any; userId?: string },
): Promise<void> {
  const companyId = typeof input === "string" ? input : input.companyId;
  const passedTx =
    typeof input === "string" ? options?.tx : (input.tx ?? options?.tx);
  const passedUserId =
    typeof input === "string"
      ? options?.userId
      : (input.userId ?? options?.userId);

  if (passedTx) {
    await runEnsureMasters(passedTx, companyId);
    return;
  }

  const sql = createSql();
  let userId = passedUserId;
  let booksBeginDate: string | undefined;

  if (!userId) {
    const rows = await sql<
      { owner_user_id: string; books_begin_date: string | null }[]
    >`
      SELECT owner_user_id, books_begin_date FROM company WHERE id = ${companyId}::uuid LIMIT 1
    `;
    userId = rows[0]?.owner_user_id ?? "system";
    booksBeginDate = rows[0]?.books_begin_date ?? undefined;
  }

  await withTenantTx(sql, companyId, userId, async (tx) => {
    await runEnsureMasters(tx, companyId, booksBeginDate);
  });
}

/**
 * Backfills standard masters for every existing company in the database.
 */
export async function backfillAllCompaniesMasters(
  sqlInstance?: ReturnType<typeof createSql>,
): Promise<{ total: number; backfilled: number }> {
  const sql = sqlInstance ?? createSql();
  const companies = await sql<{ id: string; owner_user_id: string }[]>`
    SELECT id, owner_user_id FROM company
  `;
  let backfilled = 0;
  for (const c of companies) {
    try {
      await ensureCompanyMasters(c.id, { userId: c.owner_user_id });
      backfilled++;
    } catch (err) {
      console.error(
        `[backfillAllCompaniesMasters] Failed for company ${c.id}:`,
        err,
      );
    }
  }
  return { total: companies.length, backfilled };
}

/* eslint-enable @typescript-eslint/no-explicit-any */
