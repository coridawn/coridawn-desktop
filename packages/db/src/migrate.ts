import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "./index";

/** Runs pending migrations against the database. */
export async function runMigrations() {
  const db = createDb();
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Migrations completed successfully");
}
