import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "../../../db/src/schema/index";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../../..");
const DRIZZLE_DIR = path.join(REPO_ROOT, "packages/db/drizzle");
const LANES_DIR = path.join(REPO_ROOT, "packages/db/migrations");

const LANE_NAME_PATTERN = /^\d{12}_[a-z0-9-]+_[a-z0-9-]+\.sql$/;

function collectSqlColumns(): Map<string, Set<string>> {
  const tableCols = new Map<string, Set<string>>();

  const addCol = (table: string, col: string) => {
    const t = table.toLowerCase().replace(/^public\./, "");
    const c = col.toLowerCase();
    if (!t || !c) return;
    let set = tableCols.get(t);
    if (!set) {
      set = new Set<string>();
      tableCols.set(t, set);
    }
    set.add(c);
  };

  const files: string[] = [];
  if (fs.existsSync(DRIZZLE_DIR)) {
    for (const f of fs.readdirSync(DRIZZLE_DIR).sort()) {
      if (f.endsWith(".sql")) files.push(path.join(DRIZZLE_DIR, f));
    }
  }
  if (fs.existsSync(LANES_DIR)) {
    for (const f of fs.readdirSync(LANES_DIR).sort()) {
      if (f.endsWith(".sql")) files.push(path.join(LANES_DIR, f));
    }
  }

  const constraintStartRe =
    /^(?:CONSTRAINT|PRIMARY\s+KEY|FOREIGN\s+KEY|UNIQUE|CHECK|EXCLUDE)\b/i;

  for (const file of files) {
    const raw = fs.readFileSync(file, "utf8");
    // Strip -- line comments
    const sql = raw.replace(/--[^\n]*/g, "");

    // Match CREATE TABLE [IF NOT EXISTS] [public.]"tbl" ( ... );
    const createRe =
      /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?public"?\.)?"?([a-zA-Z0-9_]+)"?\s*\(([\s\S]*?)\)\s*;/gi;
    let m: RegExpExecArray | null;
    while ((m = createRe.exec(sql)) !== null) {
      const table = m[1]!;
      const body = m[2]!;
      // Split top-level comma-separated definitions (respecting nested parens)
      let depth = 0;
      let start = 0;
      const parts: string[] = [];
      for (let i = 0; i < body.length; i++) {
        const ch = body[i];
        if (ch === "(") depth++;
        else if (ch === ")") depth = Math.max(0, depth - 1);
        else if (ch === "," && depth === 0) {
          parts.push(body.slice(start, i));
          start = i + 1;
        }
      }
      parts.push(body.slice(start));
      for (const part of parts) {
        const trimmed = part.trim();
        if (!trimmed || constraintStartRe.test(trimmed)) continue;
        const colMatch = trimmed.match(/^"?([a-zA-Z0-9_]+)"?\s+/);
        if (colMatch?.[1]) addCol(table, colMatch[1]);
      }
    }

    // Match ALTER TABLE [IF EXISTS] [ONLY] [public.]"tbl" <clauses>;
    const alterRe =
      /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:"?public"?\.)?"?([a-zA-Z0-9_]+)"?\s+([\s\S]*?);/gi;
    while ((m = alterRe.exec(sql)) !== null) {
      const table = m[1]!;
      const body = m[2]!;
      const addColRe =
        /ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?"?([a-zA-Z0-9_]+)"?\s+(?!CONSTRAINT\b|PRIMARY\b|FOREIGN\b|UNIQUE\b|CHECK\b|EXCLUDE\b)/gi;
      let cm: RegExpExecArray | null;
      while ((cm = addColRe.exec(body)) !== null) {
        const col = cm[1]!;
        if (col.toUpperCase() === "COLUMN") continue;
        addCol(table, col);
      }
    }
  }

  return tableCols;
}

describe("Migration filename & Drizzle-vs-SQL schema drift guards", () => {
  it("enforces <12-digit-ts>_<lane>_<name>.sql on every lane migration", () => {
    const files = fs
      .readdirSync(LANES_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    expect(files.length).toBeGreaterThan(0);
    const invalid = files.filter((f) => !LANE_NAME_PATTERN.test(f));
    expect(
      invalid,
      `Malformed lane migration filename(s) rejected by db:migrate:prod: ${invalid.join(", ")}`,
    ).toEqual([]);
  });

  it("ensures every Drizzle pgTable column exists in committed SQL migrations", () => {
    const sqlCols = collectSqlColumns();
    const missing: string[] = [];
    let checkedTables = 0;

    for (const exported of Object.values(schema)) {
      if (!is(exported, PgTable)) continue;
      checkedTables++;
      const cfg = getTableConfig(exported);
      const tName = cfg.name.toLowerCase();
      const cols = sqlCols.get(tName);
      if (!cols) {
        missing.push(`${tName} (entire table missing from SQL migrations)`);
        continue;
      }
      for (const col of cfg.columns) {
        if (!cols.has(col.name.toLowerCase())) {
          missing.push(`${tName}.${col.name}`);
        }
      }
    }

    expect(checkedTables).toBeGreaterThan(100);
    expect(
      missing,
      `Drizzle columns missing from committed SQL migrations (would cause 42703): ${missing.join(", ")}`,
    ).toEqual([]);
  });
});
