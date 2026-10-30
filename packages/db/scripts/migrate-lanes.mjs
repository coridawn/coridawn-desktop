import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { databaseUrl } from "../../../scripts/env.mjs";

/**
 * Lane migration runner.
 *
 * drizzle-kit owns `packages/db/drizzle/*.sql` through its journal. Lanes must
 * not edit that journal, so lane SQL lives in `packages/db/migrations/` named
 * `<UTC yyyymmddhhmm>_<lane>_<name>.sql` and is applied here in filename order.
 * Each file runs in its own transaction and is recorded in `lane_migration`,
 * which makes the runner idempotent.
 */
const here = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = resolve(here, "..", "migrations");
const NAME_PATTERN = /^\d{12}_[a-z0-9-]+_[a-z0-9-]+\.sql$/;

mkdirSync(MIGRATIONS_DIR, { recursive: true });

const files = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort();

const malformed = files.filter((f) => !NAME_PATTERN.test(f));
if (malformed.length) {
  console.error(
    `Lane migrations must match <UTC yyyymmddhhmm>_<lane>_<name>.sql:\n  ${malformed.join("\n  ")}`,
  );
  process.exit(1);
}

const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });

await sql`
  CREATE TABLE IF NOT EXISTS lane_migration (
    name text PRIMARY KEY,
    applied_at timestamp NOT NULL DEFAULT NOW()
  )`;

const applied = new Set(
  (await sql`SELECT name FROM lane_migration`).map((r) => r.name),
);

let count = 0;
for (const file of files) {
  if (applied.has(file)) continue;
  const body = readFileSync(resolve(MIGRATIONS_DIR, file), "utf8");
  try {
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`INSERT INTO lane_migration (name) VALUES (${file})`;
    });
    count++;
    console.log(`applied ${file}`);
  } catch (error) {
    console.error(
      `FAILED ${file}: ${error instanceof Error ? error.message : error}`,
    );
    await sql.end();
    process.exit(1);
  }
}

console.log(
  count === 0
    ? `lane migrations up to date (${files.length} known)`
    : `applied ${count} lane migration(s), ${files.length} known`,
);

await sql.end();
