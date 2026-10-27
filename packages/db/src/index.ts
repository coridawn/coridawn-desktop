import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Creates a postgres.js client with proper date parsing for timestamps (OIDs 1114 and 1184). */
export function createSql(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is not set");
  return postgres(url, {
    max: 5,
    prepare: false,
    types: {
      timestamp: {
        to: 1114,
        from: [1114],
        serialize: (x: any) => (x instanceof Date ? x.toISOString() : x),
        parse: (x: any) => (x ? new Date(x) : null),
      },
      timestamptz: {
        to: 1184,
        from: [1184],
        serialize: (x: any) => (x instanceof Date ? x.toISOString() : x),
        parse: (x: any) => (x ? new Date(x) : null),
      },
    },
  });
}

/** Creates a Drizzle DB instance. */
export function createDb(url = process.env.DATABASE_URL) {
  const sql = createSql(url);
  return drizzle(sql, { schema });
}

export { schema };

/** Validates that DATABASE_URL points to Docker or an allowlisted dev project. */
export function validateDbTarget(url = process.env.DATABASE_URL): void {
  if (!url) throw new Error("DATABASE_URL is not set");

  // Allow Docker (localhost or 127.0.0.1 on non-standard ports)
  const urlObj = new URL(url);
  const isLocalhost = urlObj.hostname === "localhost" || urlObj.hostname === "127.0.0.1";
  const port = parseInt(urlObj.port, 10);
  const isNonStandardPort = port > 5432;

  if (isLocalhost && isNonStandardPort) return;

  // Allowlisted dev project (Supabase project reference)
  const devProjectPattern = /^postgres(ql)?:\/\/postgres\.[a-z0-9_.-]+:[^@]+@aws-0-[a-z0-9-]+\.pooler\.supabase\.com:[0-9]+\/postgres(\?.*)?$/;
  if (devProjectPattern.test(url)) return;

  throw new Error(
    "DATABASE_URL must point to Docker or an allowlisted dev project. Refusing to connect to unapproved target."
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Runs a transaction with tenant context set via set_config. */
export async function withTenantTx<T>(
  sql: ReturnType<typeof createSql>,
  companyId: string,
  userId: string,
  callback: (tx: ReturnType<typeof createDb>) => Promise<T>
): Promise<T> {
  const result = await sql.begin(async (txSql: any) => {
    await txSql`SELECT set_config('app.company_id', ${companyId}, true)`;
    await txSql`SELECT set_config('app.user_id', ${userId}, true)`;
    if (!txSql.options && (sql as any).options) {
      txSql.options = (sql as any).options;
    }
    // Use the transaction sql for the drizzle instance
    const tx = drizzle(txSql, { schema });
    return callback(tx as any);
  });
  return result as T;
}
/* eslint-enable @typescript-eslint/no-explicit-any */
