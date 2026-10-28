import { createSql } from "./index";
import { readFileSync } from "fs";
import { join } from "path";

const sql = createSql();
const migration = readFileSync(
  join(__dirname, "../drizzle/0000_initial.sql"),
  "utf-8",
);

async function runMigration() {
  try {
    await sql.unsafe(migration);
    console.log("Migration completed successfully");
  } catch (error) {
    console.error("Migration failed:", error);
    throw error;
  } finally {
    await sql.end();
  }
}

runMigration();
