import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const requireFromDb = createRequire(
  resolve(ROOT, "packages", "db", "package.json"),
);
const postgres = requireFromDb("postgres");
const LANE_MIGRATIONS_DIR = resolve(ROOT, "packages", "db", "migrations");
const LANE_NAME_PATTERN = /^\d{12}_[a-z0-9-]+_[a-z0-9-]+\.sql$/;

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefixed = process.argv.find((a) => a.startsWith(`${flag}=`));
  return prefixed ? prefixed.slice(flag.length + 1) : null;
}

function isLoopbackHost(hostname) {
  const h = hostname.toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

async function main() {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    console.log(
      "Usage: PROD_MIGRATE=YES DATABASE_URL_DIRECT=<direct-url> node scripts/db-migrate-prod.mjs --confirm-host <exact-db-hostname>",
    );
    process.exit(0);
  }

  if (process.env.PROD_MIGRATE !== "YES") {
    throw new Error("Refusing to migrate: set PROD_MIGRATE=YES to confirm.");
  }

  const directUrl = process.env.DATABASE_URL_DIRECT?.trim();
  if (!directUrl) {
    throw new Error(
      "DATABASE_URL_DIRECT is required for production migrations (session/direct Postgres on port 5432).",
    );
  }

  const parsed = new URL(directUrl);
  const confirmHost = parseArg("--confirm-host");
  if (
    !confirmHost ||
    confirmHost.toLowerCase() !== parsed.hostname.toLowerCase()
  ) {
    throw new Error(
      `Refusing to migrate: pass --confirm-host matching target host (${parsed.hostname}).`,
    );
  }

  const local = isLoopbackHost(parsed.hostname);
  if (
    !local &&
    (parsed.port === "6543" || parsed.searchParams.get("pgbouncer") === "true")
  ) {
    throw new Error(
      "DATABASE_URL_DIRECT points to transaction pooler (:6543 / pgbouncer=true). Use the direct Supabase host/port (:5432).",
    );
  }
  if (
    !local &&
    parsed.hostname.endsWith(".pooler.supabase.com") &&
    !decodeURIComponent(parsed.username).includes(".")
  ) {
    throw new Error(
      "Supavisor pooler URLs require `<role>.<project-ref>` as the username (for example `postgres.<ref>`), not the bare role name.",
    );
  }

  console.log(
    `[db:migrate:prod] Step 1/2: Running Drizzle migrations against ${parsed.hostname}:${parsed.port || "5432"}`,
  );
  const drizzleRes = spawnSync(
    "pnpm",
    ["--filter", "@coridawn/db", "db:migrate"],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        DATABASE_URL: directUrl,
        DATABASE_URL_DIRECT: directUrl,
      },
      stdio: "inherit",
      shell: process.platform === "win32",
    },
  );
  if (drizzleRes.status !== 0) {
    throw new Error(
      `Drizzle migration failed with status ${drizzleRes.status}`,
    );
  }

  console.log("[db:migrate:prod] Step 2/2: Applying lane SQL migrations");
  const files = readdirSync(LANE_MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const malformed = files.filter((f) => !LANE_NAME_PATTERN.test(f));
  if (malformed.length > 0) {
    throw new Error(
      `Invalid lane migration filename(s): ${malformed.join(", ")}`,
    );
  }

  const sql = postgres(directUrl, {
    max: 1,
    ssl: local ? false : "require",
    onnotice: () => {},
  });

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS lane_migration (
        name text PRIMARY KEY,
        applied_at timestamp NOT NULL DEFAULT NOW()
      )
    `;
    const applied = new Set(
      (await sql`SELECT name FROM lane_migration`).map((r) => r.name),
    );

    let appliedCount = 0;
    for (const file of files) {
      if (applied.has(file)) continue;
      const body = readFileSync(resolve(LANE_MIGRATIONS_DIR, file), "utf8");
      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx`INSERT INTO lane_migration (name) VALUES (${file})`;
      });
      appliedCount += 1;
      console.log(`[db:migrate:prod] applied ${file}`);
    }
    console.log(
      `[db:migrate:prod] Complete. Newly applied lane migrations: ${appliedCount}`,
    );
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(
    "[db:migrate:prod] FAILED:",
    err instanceof Error ? err.message : String(err),
  );
  process.exit(1);
});
