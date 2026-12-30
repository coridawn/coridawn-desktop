import {
  createSql,
  seedGstStates,
  seedHsnSacMaster,
} from "../packages/db/src/index";

function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

async function main() {
  const targetUrl =
    process.env.DATABASE_URL_DIRECT?.trim() || process.env.DATABASE_URL?.trim();
  if (!targetUrl) {
    throw new Error("DATABASE_URL_DIRECT or DATABASE_URL is required.");
  }

  const parsed = new URL(targetUrl);
  const local = isLoopbackHost(parsed.hostname);
  console.log(
    `[db:seed:reference] Seeding global reference data (gst_state + hsn_sac_master) on ${parsed.hostname}:${parsed.port || "5432"}`,
  );

  const sql = createSql(targetUrl);
  try {
    const [before] = await sql<{ companies: string; users: string }[]>`
      SELECT
        (SELECT COUNT(*)::text FROM company) AS companies,
        (SELECT COUNT(*)::text FROM "user") AS users
    `;

    await seedGstStates(sql);
    await seedHsnSacMaster(sql);

    const [after] = await sql<
      { companies: string; users: string; hsn: string; states: string }[]
    >`
      SELECT
        (SELECT COUNT(*)::text FROM company) AS companies,
        (SELECT COUNT(*)::text FROM "user") AS users,
        (SELECT COUNT(*)::text FROM gst_state) AS states,
        (SELECT COUNT(*)::text FROM hsn_sac_master) AS hsn
    `;

    if (
      before?.companies !== after?.companies ||
      before?.users !== after?.users
    ) {
      throw new Error(
        "Safety invariant violated: reference seed modified company or user counts!",
      );
    }

    console.log(
      `[db:seed:reference] OK (gst_state=${after?.states}, hsn_sac_master=${after?.hsn}, company_rows_unchanged=${after?.companies}, user_rows_unchanged=${after?.users}, local=${local})`,
    );
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(
    "[db:seed:reference] FAILED:",
    err instanceof Error ? err.message : String(err),
  );
  process.exit(1);
});
