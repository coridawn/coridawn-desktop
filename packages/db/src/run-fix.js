import { createSql } from "./index.ts";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

async function runFix() {
  const sql = createSql();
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
