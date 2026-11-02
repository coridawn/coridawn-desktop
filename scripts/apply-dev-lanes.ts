import postgres from "postgres";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

async function main() {
  const sql = postgres(
    "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test",
    { max: 1 },
  );
  await sql`CREATE TABLE IF NOT EXISTS lane_migration (name text PRIMARY KEY, applied_at timestamp NOT NULL DEFAULT NOW())`;
  const applied = new Set(
    (await sql`SELECT name FROM lane_migration`).map((r) => r.name),
  );
  const dir = resolve("packages/db/migrations");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const f of files) {
    if (applied.has(f)) {
      console.log("Skipping already applied:", f);
      continue;
    }
    console.log("Applying lane migration:", f);
    const body = readFileSync(resolve(dir, f), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`INSERT INTO lane_migration (name) VALUES (${f})`;
    });
  }
  console.log(
    "All lane migrations applied successfully to local dev database!",
  );
  await sql.end();
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
