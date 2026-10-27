import { createSql } from "./index.ts";

async function alterAudit() {
  const sql = createSql();
  try {
    await sql`ALTER TABLE audit_log ALTER COLUMN entity_id TYPE text;`;
    console.log("Successfully altered audit_log.entity_id to text");
  } catch (err) {
    console.error("Failed to alter audit_log:", err);
  } finally {
    await sql.end();
  }
}

alterAudit();
