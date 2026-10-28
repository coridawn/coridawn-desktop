import { createSql } from "./index";

const sql = createSql();

async function runFix() {
  try {
    await sql.unsafe(
      `ALTER TABLE "audit_log" ALTER COLUMN "entity_id" SET DATA TYPE text USING "entity_id"::text;`,
    );
    console.log("Successfully altered audit_log.entity_id to text");
  } catch (error) {
    console.error("Failed to alter audit_log.entity_id:", error);
  } finally {
    await sql.end();
  }
}

runFix();
