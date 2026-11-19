import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Repository root, resolved from this file so any importer gets the same answer. */
export const ROOT = resolve(HERE, "..");
export const QA_ENV_FILE = resolve(ROOT, ".qa", "qa.env");
export const DEFAULT_QA_PORT = "54340";
export const QA_DATABASE = "hisab_qa";
const QA_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const QA_PORT_RANGE = { min: 1024, max: 65535 };

/**
 * Stable per-checkout id. Two clones of this repo on one machine get different ids,
 * so neither can stop, drop or reuse the other's container, volume or network.
 */
export function qaCheckoutId(root = ROOT) {
  return createHash("sha256")
    .update(resolve(root).toLowerCase())
    .digest("hex")
    .slice(0, 12);
}

function parseEnvFile(contents) {
  const values = {};
  for (const raw of contents.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const equals = line.indexOf("=");
    if (equals > 0) values[line.slice(0, equals)] = line.slice(equals + 1);
  }
  return values;
}

function validPort(value) {
  if (!/^\d+$/.test(value ?? "")) return false;
  const port = Number(value);
  return (
    Number.isInteger(port) &&
    port >= QA_PORT_RANGE.min &&
    port <= QA_PORT_RANGE.max
  );
}

/**
 * Reads the gitignored local QA settings. Returns null when they are absent, belong to
 * another checkout path, or are malformed — never throws, because this is consulted by
 * test configs that must fall back cleanly. `pnpm qa:up` is the only writer.
 */
export function readQaSettings() {
  if (!existsSync(QA_ENV_FILE)) return null;
  let values;
  try {
    values = parseEnvFile(readFileSync(QA_ENV_FILE, "utf8"));
  } catch {
    return null;
  }
  if (
    values.QA_CHECKOUT_ID !== qaCheckoutId() ||
    !/^[a-f0-9]{64}$/.test(values.QA_POSTGRES_PASSWORD ?? "") ||
    (values.QA_SESSION_SECRET !== undefined &&
      !/^[a-f0-9]{64}$/.test(values.QA_SESSION_SECRET)) ||
    (values.QA_PORT !== undefined && !validPort(values.QA_PORT))
  ) {
    return null;
  }
  const port = values.QA_PORT ?? DEFAULT_QA_PORT;
  return {
    checkoutId: values.QA_CHECKOUT_ID,
    password: values.QA_POSTGRES_PASSWORD,
    sessionSecret: values.QA_SESSION_SECRET ?? null,
    port,
    databaseUrl: `postgres://${QA_DATABASE}:${encodeURIComponent(values.QA_POSTGRES_PASSWORD)}@127.0.0.1:${port}/${QA_DATABASE}`,
  };
}

function configuredPort() {
  if (!existsSync(QA_ENV_FILE)) return DEFAULT_QA_PORT;
  return readQaSettings()?.port;
}

/** True when a URL points at this checkout's isolated QA database. */
export function isQaDatabaseUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  const port = configuredPort();
  return (
    (database === QA_DATABASE || database.startsWith("hisab_")) &&
    port !== undefined &&
    parsed.port === port &&
    QA_LOCAL_HOSTS.has(parsed.hostname)
  );
}

/**
 * The guard every QA-mode entry point shares: with QA_MODE=1 nothing may reach a
 * database other than this checkout's `hisab_qa`.
 */
export function assertQaDatabaseUrl(url) {
  if (!isQaDatabaseUrl(url)) {
    const port = configuredPort() ?? "a valid worktree-specific port";
    throw new Error(
      `QA_MODE=1 requires DATABASE_URL to target localhost:${port}/${QA_DATABASE}.`,
    );
  }
}

/**
 * Points the current process at the QA database when one has been provisioned.
 *
 * Order of precedence: an explicit DATABASE_URL always wins (CI, a shell override),
 * then the local QA settings, then nothing — the caller keeps its own fallback. When
 * the QA target is chosen, QA_MODE is switched on so the same guard applies to every
 * database handle opened afterwards. This is what stops a test run from silently
 * landing on the shared development database.
 */
export function applyQaTestTarget(env = process.env) {
  if (env.DATABASE_URL) {
    if (env.QA_MODE === "1") assertQaDatabaseUrl(env.DATABASE_URL);
    const settings = readQaSettings();
    if (
      settings &&
      (env.QA_MODE === "1" || env.VITEST || env.NODE_ENV === "test")
    ) {
      if (!isQaDatabaseUrl(env.DATABASE_URL)) {
        throw new Error(
          "Tests cannot use an explicit DATABASE_URL outside this checkout's isolated QA database.",
        );
      }
      env.QA_MODE = "1";
      env.QA_PORT = settings.port;
      if (settings.sessionSecret) {
        env.QA_SESSION_SECRET = settings.sessionSecret;
        env.BETTER_AUTH_SECRET = settings.sessionSecret;
      }
    }
    return "explicit";
  }
  const settings = readQaSettings();
  if (!settings) return "none";
  if (env.QA_MODE !== "1" && !env.VITEST && env.NODE_ENV !== "test") {
    return "none";
  }
  env.DATABASE_URL = settings.databaseUrl;
  env.QA_MODE = "1";
  env.QA_PORT = settings.port;
  if (settings.sessionSecret) {
    env.QA_SESSION_SECRET = settings.sessionSecret;
    env.BETTER_AUTH_SECRET = settings.sessionSecret;
  }
  return "qa";
}
