import { createSql, seedHsnSacMaster } from "../packages/db/src/index";
import { databaseUrl } from "./env.mjs";

const sql = createSql(databaseUrl());
try {
  await seedHsnSacMaster(sql);
  console.log("Official GST HSN/SAC master data seeded successfully.");
} finally {
  await sql.end();
}
