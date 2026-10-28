import { createSql } from "./index";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { createHash } from "crypto";

/** Computes SHA256 checksum of all migration files. */
export function computeMigrationChecksums(
  migrationsFolder: string,
): Record<string, string> {
  const checksums: Record<string, string> = {};
  const files = readdirSync(migrationsFolder)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of files) {
    const content = readFileSync(join(migrationsFolder, file), "utf-8");
    checksums[file] = createHash("sha256").update(content).digest("hex");
  }

  return checksums;
}

/** Stores migration checksums in the database for verification. */
export async function storeMigrationChecksums(
  url = process.env.DATABASE_URL,
): Promise<void> {
  const sql = createSql(url);
  const checksums = computeMigrationChecksums("./drizzle");

  await sql`
    CREATE TABLE IF NOT EXISTS _migration_checksums (
      filename TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMP DEFAULT NOW()
    )
  `;

  for (const [filename, checksum] of Object.entries(checksums)) {
    await sql`
      INSERT INTO _migration_checksums (filename, checksum)
      VALUES (${filename}, ${checksum})
      ON CONFLICT (filename) DO UPDATE SET checksum = ${checksum}
    `;
  }

  await sql.end();
  console.log("Migration checksums stored successfully");
}

/** Verifies that applied migrations match expected checksums. */
export async function verifyMigrationChecksums(
  url = process.env.DATABASE_URL,
): Promise<boolean> {
  const sql = createSql(url);
  const checksums = computeMigrationChecksums("./drizzle");

  const rows = await sql`SELECT filename, checksum FROM _migration_checksums`;
  await sql.end();

  for (const row of rows) {
    if (checksums[row.filename] !== row.checksum) {
      console.error(
        `Checksum mismatch for ${row.filename}: expected ${checksums[row.filename]}, got ${row.checksum}`,
      );
      return false;
    }
  }

  console.log("All migration checksums verified successfully");
  return true;
}
