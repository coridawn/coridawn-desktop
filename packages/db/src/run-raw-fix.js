import postgres from "postgres";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

async function runFix() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set");
    process.exit(1);
  }
  const sql = postgres(url, { max: 1, prepare: false });
  try {
    const migration = readFileSync(
      join(__dirname, "../drizzle/0004_fix_audit_log_entity_id.sql"),
      "utf-8",
    );
    await sql.unsafe(migration);
    console.log("Successfully migrated audit_log.entity_id to text");
  } catch (error) {
    console.error("Migration failed:", error);
  } finally {
    await sql.end();
  }
}

runFix();
