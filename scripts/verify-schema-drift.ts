import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export interface SchemaDriftResult {
  ok: boolean;
  sqlTablesCount: number;
  tsTablesCount: number;
  sqlOnlyTables: string[];
  tsOnlyTables: string[];
}

function stripSqlComments(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "");
}

function unquoteIdent(raw: string): string {
  return raw.replace(/^"+|"+$/g, "").toLowerCase();
}

export function extractSqlTables(rootDir: string = process.cwd()): Set<string> {
  const dirs = [
    resolve(rootDir, "packages/db/drizzle"),
    resolve(rootDir, "packages/db/migrations"),
  ];
  const tables = new Set<string>();
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const f of files) {
      const clean = stripSqlComments(readFileSync(join(dir, f), "utf8"));
      const createRx =
        /CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+(?:(?:"?[a-zA-Z0-9_]+"?\.)?("?[a-zA-Z0-9_]+"?))\s*\(/gi;
      let m: RegExpExecArray | null;
      while ((m = createRx.exec(clean)) !== null) {
        tables.add(unquoteIdent(m[1]!));
      }
      const dropRx =
        /DROP\s+TABLE(?:\s+IF\s+EXISTS)?\s+(?:(?:"?[a-zA-Z0-9_]+"?\.)?("?[a-zA-Z0-9_]+"?))/gi;
      while ((m = dropRx.exec(clean)) !== null) {
        tables.delete(unquoteIdent(m[1]!));
      }
    }
  }
  return tables;
}

export function extractDrizzleTsTables(
  rootDir: string = process.cwd(),
): { tables: Set<string>; unexportedFiles: string[] } {
  const schemaDir = resolve(rootDir, "packages/db/src/schema");
  const indexSrc = readFileSync(join(schemaDir, "index.ts"), "utf8");

  const exportedModules = new Set<string>();
  for (const m of indexSrc.matchAll(/export\s+\*\s+from\s+["']\.\/([^"']+)["']/g)) {
    exportedModules.add(`${m[1]}.ts`);
  }

  const tables = new Set<string>();
  const unexportedFiles: string[] = [];
  for (const f of readdirSync(schemaDir).sort()) {
    if (!f.endsWith(".ts") || f === "index.ts") continue;
    if (!exportedModules.has(f)) {
      unexportedFiles.push(f);
    }
    const src = readFileSync(join(schemaDir, f), "utf8");
    for (const m of src.matchAll(/\bpgTable\s*\(\s*["']([a-zA-Z0-9_]+)["']/g)) {
      tables.add(m[1]!.toLowerCase());
    }
  }
  return { tables, unexportedFiles };
}

export function checkSchemaDrift(
  rootDir: string = process.cwd(),
): SchemaDriftResult & { unexportedFiles: string[] } {
  const sqlTables = extractSqlTables(rootDir);
  const { tables: tsTables, unexportedFiles } = extractDrizzleTsTables(rootDir);

  const sqlOnlyTables = [...sqlTables]
    .filter((t) => !tsTables.has(t))
    .sort();
  const tsOnlyTables = [...tsTables]
    .filter((t) => !sqlTables.has(t))
    .sort();

  return {
    ok:
      sqlOnlyTables.length === 0 &&
      tsOnlyTables.length === 0 &&
      unexportedFiles.length === 0,
    sqlTablesCount: sqlTables.size,
    tsTablesCount: tsTables.size,
    sqlOnlyTables,
    tsOnlyTables,
    unexportedFiles,
  };
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  const res = checkSchemaDrift();
  console.log(
    `verify:schema-drift checked ${res.sqlTablesCount} SQL tables vs ${res.tsTablesCount} Drizzle TS tables.`,
  );
  if (!res.ok) {
    console.error("verify:schema-drift FAILED:");
    if (res.sqlOnlyTables.length > 0) {
      console.error(
        `  SQL-only tables missing from Drizzle schema (${res.sqlOnlyTables.length}): ${res.sqlOnlyTables.join(", ")}`,
      );
    }
    if (res.tsOnlyTables.length > 0) {
      console.error(
        `  TS-only tables missing from SQL migrations (${res.tsOnlyTables.length}): ${res.tsOnlyTables.join(", ")}`,
      );
    }
    if (res.unexportedFiles.length > 0) {
      console.error(
        `  Schema files not exported from packages/db/src/schema/index.ts (${res.unexportedFiles.length}): ${res.unexportedFiles.join(", ")}`,
      );
    }
    process.exit(1);
  }
  console.log("verify:schema-drift PASSED (0 divergences).");
}
