import { createRequire } from "node:module";
import { resolve } from "node:path";
import type postgresType from "postgres";
import { databaseUrl } from "./env.mjs";
import {
  normalizeIdentifierKey,
  normalizeMasterNameKey,
} from "../packages/services/src/duplicates/normalize";

const reqDb = createRequire(
  resolve(import.meta.dirname, "../packages/db/package.json"),
);
const postgres = reqDb("postgres") as typeof postgresType;

interface DuplicateGroupReport {
  table: string;
  keyName: string;
  companyId: string;
  companyName: string;
  normalizedKey: string;
  count: number;
  ids: string[];
  labels: string[];
}

async function scanDuplicates() {
  const url = databaseUrl();
  const sql = postgres(url, { max: 1, onnotice: () => {} });

  try {
    const ext = await sql`
      SELECT name, default_version, installed_version
      FROM pg_available_extensions
      WHERE name = 'pg_trgm'
    `;
    const companies = await sql<Array<{ id: string; legal_name: string }>>`
      SELECT id, legal_name FROM company
    `;
    const companyNames = new Map(companies.map((c) => [c.id, c.legal_name]));

    const groups: DuplicateGroupReport[] = [];

    const checkEntityRows = async (
      table: string,
      keyName: string,
      rows: Array<{
        id: string;
        company_id: string;
        label: string;
        scope_key: string;
        norm_val: string;
      }>,
    ) => {
      const byKey = new Map<string, typeof rows>();
      for (const row of rows) {
        if (!row.norm_val) continue;
        const composite = `${row.company_id}::${row.scope_key}::${row.norm_val}`;
        const list = byKey.get(composite) ?? [];
        list.push(row);
        byKey.set(composite, list);
      }
      for (const [, list] of byKey) {
        if (list.length > 1) {
          groups.push({
            table,
            keyName,
            companyId: list[0]!.company_id,
            companyName:
              companyNames.get(list[0]!.company_id) ?? list[0]!.company_id,
            normalizedKey: list[0]!.norm_val,
            count: list.length,
            ids: list.map((r) => r.id),
            labels: list.map((r) => r.label),
          });
        }
      }
    };

    const stockItems = await sql<
      Array<{
        id: string;
        company_id: string;
        name: string;
        sku: string | null;
        barcode: string | null;
      }>
    >`
      SELECT id, company_id, name, sku, barcode
      FROM stock_item
      WHERE is_active = true
    `;
    await checkEntityRows(
      "stock_item",
      "name",
      stockItems.map((r) => ({
        id: r.id,
        company_id: r.company_id,
        label: r.name,
        scope_key: "company",
        norm_val: normalizeMasterNameKey(r.name),
      })),
    );
    await checkEntityRows(
      "stock_item",
      "sku",
      stockItems
        .filter((r) => r.sku)
        .map((r) => ({
          id: r.id,
          company_id: r.company_id,
          label: `${r.name} (SKU: ${r.sku})`,
          scope_key: "company",
          norm_val: normalizeIdentifierKey(r.sku),
        })),
    );
    await checkEntityRows(
      "stock_item",
      "barcode",
      stockItems
        .filter((r) => r.barcode)
        .map((r) => ({
          id: r.id,
          company_id: r.company_id,
          label: `${r.name} (Barcode: ${r.barcode})`,
          scope_key: "company",
          norm_val: normalizeIdentifierKey(r.barcode),
        })),
    );

    const stockGroups = await sql<
      Array<{
        id: string;
        company_id: string;
        parent_id: string | null;
        name: string;
      }>
    >`SELECT id, company_id, parent_id, name FROM stock_group WHERE is_active = true`;
    await checkEntityRows(
      "stock_group",
      "sibling_name",
      stockGroups.map((r) => ({
        id: r.id,
        company_id: r.company_id,
        label: r.name,
        scope_key: r.parent_id ?? "root",
        norm_val: normalizeMasterNameKey(r.name),
      })),
    );

    const stockCats = await sql<
      Array<{
        id: string;
        company_id: string;
        parent_id: string | null;
        name: string;
      }>
    >`SELECT id, company_id, parent_id, name FROM stock_category WHERE is_active = true`;
    await checkEntityRows(
      "stock_category",
      "sibling_name",
      stockCats.map((r) => ({
        id: r.id,
        company_id: r.company_id,
        label: r.name,
        scope_key: r.parent_id ?? "root",
        norm_val: normalizeMasterNameKey(r.name),
      })),
    );

    const units = await sql<
      Array<{
        id: string;
        company_id: string;
        name: string;
        symbol: string | null;
      }>
    >`SELECT id, company_id, name, symbol FROM unit WHERE is_active = true`;
    await checkEntityRows(
      "unit",
      "name",
      units.map((r) => ({
        id: r.id,
        company_id: r.company_id,
        label: r.name,
        scope_key: "company",
        norm_val: normalizeMasterNameKey(r.name),
      })),
    );
    await checkEntityRows(
      "unit",
      "symbol",
      units
        .filter((r) => r.symbol)
        .map((r) => ({
          id: r.id,
          company_id: r.company_id,
          label: `${r.name} (${r.symbol})`,
          scope_key: "company",
          norm_val: normalizeIdentifierKey(r.symbol),
        })),
    );

    const godowns = await sql<
      Array<{
        id: string;
        company_id: string;
        name: string;
        code: string | null;
      }>
    >`SELECT id, company_id, name, code FROM godown WHERE is_active = true`;
    await checkEntityRows(
      "godown",
      "name",
      godowns.map((r) => ({
        id: r.id,
        company_id: r.company_id,
        label: r.name,
        scope_key: "company",
        norm_val: normalizeMasterNameKey(r.name),
      })),
    );
    await checkEntityRows(
      "godown",
      "code",
      godowns
        .filter((r) => r.code)
        .map((r) => ({
          id: r.id,
          company_id: r.company_id,
          label: `${r.name} (${r.code})`,
          scope_key: "company",
          norm_val: normalizeIdentifierKey(r.code),
        })),
    );

    const accounts = await sql<
      Array<{
        id: string;
        company_id: string;
        name: string;
        gstin: string | null;
        pan: string | null;
      }>
    >`SELECT id, company_id, name, gstin, pan FROM account WHERE is_archived = false`;
    await checkEntityRows(
      "account",
      "name",
      accounts.map((r) => ({
        id: r.id,
        company_id: r.company_id,
        label: r.name,
        scope_key: "company",
        norm_val: normalizeMasterNameKey(r.name),
      })),
    );

    const costCentres = await sql<
      Array<{
        id: string;
        company_id: string;
        parent_id: string | null;
        name: string;
      }>
    >`SELECT id, company_id, parent_id, name FROM cost_centre WHERE status = 'active'`;
    await checkEntityRows(
      "cost_centre",
      "sibling_name",
      costCentres.map((r) => ({
        id: r.id,
        company_id: r.company_id,
        label: r.name,
        scope_key: r.parent_id ?? "root",
        norm_val: normalizeMasterNameKey(r.name),
      })),
    );

    const profitCentres = await sql<
      Array<{ id: string; company_id: string; name: string }>
    >`SELECT id, company_id, name FROM profit_centre WHERE status = 'active'`;
    await checkEntityRows(
      "profit_centre",
      "name",
      profitCentres.map((r) => ({
        id: r.id,
        company_id: r.company_id,
        label: r.name,
        scope_key: "company",
        norm_val: normalizeMasterNameKey(r.name),
      })),
    );

    const report = {
      database: new URL(url).pathname.replace(/^\/+/, ""),
      pgTrgm: ext[0] ?? null,
      companiesScanned: companies.length,
      duplicateGroupCount: groups.length,
      groups,
    };
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await sql.end();
  }
}

void scanDuplicates();
