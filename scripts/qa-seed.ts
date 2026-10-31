import { createSql, seedGstStates } from "../packages/db/src/index";
import { databaseUrl } from "./env.mjs";

const sql = createSql(databaseUrl());
try {
  await seedGstStates(sql);
  console.log("Global GST state reference data seeded.");
} finally {
  await sql.end();
}
