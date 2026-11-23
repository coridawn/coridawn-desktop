import { createSql } from "@indisoftpro/db";

const sql = createSql();

export async function GET(): Promise<Response> {
  try {
    await sql`SELECT 1`;
    return Response.json(
      {
        status: "ok",
        db: "connected",
        version: process.env.npm_package_version ?? "0.1.0",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      {
        status: "error",
        db: "disconnected",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
