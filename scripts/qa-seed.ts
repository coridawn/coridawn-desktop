import {
  createSql,
  seedGstStates,
  seedHsnSacMaster,
} from "../packages/db/src/index";
import { databaseUrl } from "./env.mjs";

const sql = createSql(databaseUrl());
try {
  await seedGstStates(sql);
  await seedHsnSacMaster(sql);
  console.log("Global GST state and HSN/SAC reference data seeded.");
} finally {
  await sql.end();
}
