import { createSql } from "@coridawn/db";

export const dynamic = "force-dynamic";

const REQUIRED_COLUMNS = [
  "account.place_id",
  "account.latitude",
  "account.longitude",
  "account.geo_refreshed_at",
  "account.geocode_precision",
  "godown.place_id",
  "godown.latitude",
  "godown.longitude",
  "godown.geo_refreshed_at",
  "godown.geocode_precision",
] as const;

const REQUIRED_TABLES = ["maps_usage_daily"] as const;

let cachedSql: ReturnType<typeof createSql> | null = null;

function getHealthSql(): ReturnType<typeof createSql> | null {
  if (!process.env.DATABASE_URL?.trim()) return null;
  if (!cachedSql) {
    cachedSql = createSql();
  }
  return cachedSql;
}

export async function GET(): Promise<Response> {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? null;
  const timestamp = new Date().toISOString();
  let schemaOk = false;
  const missingSchema: string[] = [];

  try {
    const sql = getHealthSql();
    if (!sql) {
      missingSchema.push("database_url_unconfigured");
    } else {
      const colRows = await sql<{ table_name: string; column_name: string }[]>`
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name IN ('account', 'godown')
          AND column_name IN ('place_id', 'latitude', 'longitude', 'geo_refreshed_at', 'geocode_precision')
      `;
      const foundCols = new Set(
        colRows.map((r) => `${r.table_name}.${r.column_name}`),
      );
      for (const req of REQUIRED_COLUMNS) {
        if (!foundCols.has(req)) {
          missingSchema.push(req);
        }
      }

      const tblRows = await sql<{ table_name: string }[]>`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name = 'maps_usage_daily'
      `;
      const foundTables = new Set(tblRows.map((r) => r.table_name));
      for (const reqTbl of REQUIRED_TABLES) {
        if (!foundTables.has(reqTbl)) {
          missingSchema.push(reqTbl);
        }
      }

      schemaOk = missingSchema.length === 0;
    }
  } catch {
    schemaOk = false;
    if (missingSchema.length === 0) {
      missingSchema.push("schema_probe_error");
    }
  }

  return Response.json(
    {
      ok: true,
      status: "ok",
      service: "app",
      sha,
      timestamp,
      schema_ok: schemaOk,
      ...(missingSchema.length > 0 ? { missing_schema: missingSchema } : {}),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
