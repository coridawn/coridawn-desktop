import { createHash, timingSafeEqual } from "node:crypto";
import { createSql } from "@coridawn/db";

const CRON_ADVISORY_LOCK_KEY = 84291041;

export interface CronSecretCheckResult {
  configured: boolean;
  authorized: boolean;
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function verifyCronSecret(
  headers: Headers | Record<string, string | string[] | undefined>,
  env: Record<string, string | undefined> = process.env,
): CronSecretCheckResult {
  const configuredSecret = env.CRON_SECRET?.trim();
  if (!configuredSecret) {
    return { configured: false, authorized: false };
  }

  let authHeader: string | null;
  let cronHeader: string | null;
  if (typeof (headers as Headers).get === "function") {
    const h = headers as Headers;
    authHeader = h.get("authorization");
    cronHeader = h.get("x-cron-secret");
  } else {
    const rec = headers as Record<string, string | string[] | undefined>;
    const rawAuth = rec.authorization ?? rec.Authorization;
    const rawCron = rec["x-cron-secret"] ?? rec["X-Cron-Secret"];
    authHeader = Array.isArray(rawAuth)
      ? (rawAuth[0] ?? null)
      : (rawAuth ?? null);
    cronHeader = Array.isArray(rawCron)
      ? (rawCron[0] ?? null)
      : (rawCron ?? null);
  }

  const candidate =
    cronHeader?.trim() || authHeader?.replace(/^Bearer\s+/i, "").trim() || "";
  if (!candidate) {
    return { configured: true, authorized: false };
  }

  const authorized = timingSafeEqual(
    sha256(candidate),
    sha256(configuredSecret),
  );
  return { configured: true, authorized };
}

export interface JobsTickResult {
  ok: true;
  locked: boolean;
  skipped?: "already_running";
  ran?: number;
  failed?: number;
  details?: unknown;
}

export interface JobsTickDeps {
  tryAcquireLock?: () => Promise<{
    acquired: boolean;
    release: () => Promise<void>;
  }>;
  runDueJobs: () => Promise<{
    ran: number;
    failed: number;
    [k: string]: unknown;
  }>;
}

async function defaultTryAcquireLock(): Promise<{
  acquired: boolean;
  release: () => Promise<void>;
}> {
  const sql = createSql();
  const reserved = await sql.reserve();
  try {
    const [row] = await reserved<{ locked: boolean }[]>`
      SELECT pg_try_advisory_lock(${CRON_ADVISORY_LOCK_KEY}) AS locked
    `;
    if (!row?.locked) {
      reserved.release();
      return { acquired: false, release: async () => {} };
    }
    return {
      acquired: true,
      release: async () => {
        try {
          await reserved`SELECT pg_advisory_unlock(${CRON_ADVISORY_LOCK_KEY})`;
        } catch {
          // ignore connection close during unlock
        } finally {
          reserved.release();
        }
      },
    };
  } catch (err) {
    reserved.release();
    throw err;
  }
}

export async function executeJobsTick(
  deps: JobsTickDeps,
): Promise<JobsTickResult> {
  const lock = await (deps.tryAcquireLock ?? defaultTryAcquireLock)();
  if (!lock.acquired) {
    return {
      ok: true,
      locked: false,
      skipped: "already_running",
      ran: 0,
      failed: 0,
    };
  }

  try {
    const result = await deps.runDueJobs();
    const { ran, failed, ...rest } = result;
    return {
      ok: true,
      locked: true,
      ran,
      failed,
      ...(Object.keys(rest).length > 0 ? { details: rest } : {}),
    };
  } finally {
    await lock.release();
  }
}
