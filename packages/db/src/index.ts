import postgres from "postgres";

/** Creates a postgres.js client. Drizzle schema, RLS and the app role arrive in P1. */
export function createSql(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is not set");
  return postgres(url, { max: 5, prepare: false });
}
