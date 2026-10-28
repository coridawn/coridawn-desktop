import { createSql } from "./src/index.ts";

const sql = createSql(
  "postgresql://indisoftpro:indisoftpro@127.0.0.1:54330/indisoftpro_test",
);
try {
  const r = await sql`select current_user as u`;
  console.log("USER", JSON.stringify(r));
  const roles =
    await sql`select rolname, rolsuper, rolbypassrls from pg_roles where rolname in ('indisoftpro','app') order by rolname`;
  console.log("ROLES", JSON.stringify(roles));
  const tables =
    await sql`select relname, relrowsecurity, relforcerowsecurity from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace order by relname`;
  console.log("TABLES", JSON.stringify(tables));
  const policies =
    await sql`select tablename, policyname, cmd, roles::text from pg_policies order by tablename, policyname`;
  console.log("POLICIES", JSON.stringify(policies));
  await sql.end();
} catch (e) {
  console.log("LOCAL FAIL", e.message);
}
