import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const requireFromDb = createRequire(
  resolve(ROOT, "packages", "db", "package.json"),
);
const postgres = requireFromDb("postgres");
const MIGRATIONS_DIR = resolve(ROOT, "packages", "db", "migrations");

function redactHost(rawUrl) {
  const u = new URL(rawUrl);
  return `${u.hostname}:${u.port || "5432"}${u.pathname}`;
}

function isLoopbackHost(hostname) {
  const h = hostname.toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

async function main() {
  const runtimeUrl = process.env.DATABASE_URL?.trim();
  const directUrl = process.env.DATABASE_URL_DIRECT?.trim();

  if (!runtimeUrl) {
    console.error("FAIL: DATABASE_URL is required for preflight.");
    process.exit(1);
  }

  const parsedRuntime = new URL(runtimeUrl);
  const local = isLoopbackHost(parsedRuntime.hostname);
  if (
    !local &&
    parsedRuntime.hostname.endsWith(".pooler.supabase.com") &&
    !decodeURIComponent(parsedRuntime.username).includes(".")
  ) {
    throw new Error(
      "Supavisor pooler URLs require `<role>.<project-ref>` as the username (for example `indisoftpro_app.<ref>` or `app.<ref>`), not the bare role name.",
    );
  }
  console.log(`[preflight] Checking runtime target ${redactHost(runtimeUrl)}`);

  const sql = postgres(runtimeUrl, {
    max: 1,
    prepare: false,
    ssl: local ? false : "require",
    onnotice: () => {},
  });

  try {
    const [identity] = await sql`
      SELECT current_user AS role_name,
             current_database() AS db_name,
             version() AS pg_version
    `;
    console.log(
      `[preflight] Connected db=${identity.db_name} role=${identity.role_name}`,
    );

    if (!local) {
      const [sslRow] = await sql`
        SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()
      `.catch(() => []);
      if (sslRow?.ssl) {
        console.log("[preflight] TLS/SSL verified active.");
      } else if (parsedRuntime.hostname.endsWith(".pooler.supabase.com")) {
        if (
          parsedRuntime.searchParams.get("sslmode")?.toLowerCase() === "disable"
        ) {
          throw new Error(
            "Non-loopback runtime Postgres connection must not set sslmode=disable.",
          );
        }
        console.log(
          "[preflight] TLS/SSL enforced by postgres.js (ssl: 'require') to Supavisor pooler edge.",
        );
      } else {
        throw new Error(
          "Non-loopback runtime Postgres connection is NOT using TLS/SSL.",
        );
      }
    }

    const [roleFlags] = await sql`
      SELECT rolname, rolsuper, rolbypassrls
      FROM pg_roles
      WHERE rolname = current_user
    `;
    if (!local && (roleFlags?.rolsuper || roleFlags?.rolbypassrls)) {
      throw new Error(
        `Runtime role "${roleFlags.rolname}" has forbidden privilege (rolsuper=${roleFlags.rolsuper}, rolbypassrls=${roleFlags.rolbypassrls}). Run docs/deploy/sql/create-app-role.sql and connect as indisoftpro_app (or app).`,
      );
    }

    const rlsRoles = await sql`
      SELECT rolname, rolsuper, rolbypassrls
      FROM pg_roles
      WHERE rolname IN ('indisoftpro_app', 'app')
    `;
    for (const r of rlsRoles) {
      if (r.rolsuper || r.rolbypassrls) {
        throw new Error(
          `App role "${r.rolname}" must have NOSUPERUSER and NOBYPASSRLS.`,
        );
      }
    }
    console.log(
      `[preflight] App roles verified NOBYPASSRLS: ${rlsRoles.map((r) => r.rolname).join(", ") || "none yet (apply create-app-role.sql in Supabase)"}`,
    );

    const captureFunctionPermissions = await sql`
      SELECT p.proname,
             has_function_privilege(current_user, p.oid, 'EXECUTE') AS runtime_can_execute,
             has_function_privilege('public', p.oid, 'EXECUTE') AS public_can_execute
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN (
          'consume_capture_pair_rate_limit',
          'claim_capture_session_by_pin',
          'claim_capture_session_by_token',
          'resolve_capture_session_bearer'
        )
    `;
    const missingCaptureFunctions = captureFunctionPermissions.filter(
      (fn) => !fn.runtime_can_execute,
    );
    const publicCaptureFunctions = captureFunctionPermissions.filter(
      (fn) => fn.public_can_execute,
    );
    if (
      captureFunctionPermissions.length !== 4 ||
      missingCaptureFunctions.length > 0 ||
      publicCaptureFunctions.length > 0
    ) {
      throw new Error(
        `Capture RPC permission check failed: found=${captureFunctionPermissions.length}/4 runtime_missing=[${missingCaptureFunctions.map((fn) => fn.proname).join(",")}] public_execute=[${publicCaptureFunctions.map((fn) => fn.proname).join(",")}]`,
      );
    }
    console.log(
      `[preflight] Capture pairing RPC execution verified for ${identity.role_name}; PUBLIC has no execute grants.`,
    );

    const tenantTables = [
      "company",
      "membership",
      "voucher",
      "voucher_line",
      "account",
      "capture_sessions",
      "capture_documents",
    ];
    const rlsRows = await sql`
      SELECT relname, relrowsecurity, relforcerowsecurity
      FROM pg_class
      WHERE relnamespace = 'public'::regnamespace
        AND relname = ANY(${tenantTables})
    `;
    const missingRls = rlsRows.filter((r) => !r.relrowsecurity);
    if (missingRls.length > 0 || rlsRows.length < tenantTables.length) {
      const foundNames = new Set(rlsRows.map((r) => r.relname));
      const missingTables = tenantTables.filter((t) => !foundNames.has(t));
      throw new Error(
        `RLS check failed: disabled=[${missingRls.map((r) => r.relname).join(",")}] missing=[${missingTables.join(",")}]`,
      );
    }
    console.log(
      `[preflight] RLS verified active on ${rlsRows.length} core tenant tables.`,
    );

    const diskMigrations = readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    const appliedRows = await sql`
      SELECT name FROM lane_migration ORDER BY name ASC
    `.catch(() => []);
    const appliedSet = new Set(appliedRows.map((r) => r.name));
    const pending = diskMigrations.filter((f) => !appliedSet.has(f));
    console.log(
      `[preflight] Migrations: applied=${appliedRows.length} on_disk=${diskMigrations.length} pending=${pending.length}`,
    );
    if (pending.length > 0) {
      console.log(`[preflight] Pending lane migrations: ${pending.join(", ")}`);
    }

    if (directUrl) {
      const parsedDirect = new URL(directUrl);
      if (
        !isLoopbackHost(parsedDirect.hostname) &&
        parsedDirect.port === "6543"
      ) {
        throw new Error(
          "DATABASE_URL_DIRECT must use session/direct port 5432, not 6543.",
        );
      }
      console.log(
        `[preflight] Direct URL target looks valid: ${redactHost(directUrl)}`,
      );
    }
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(
    "[preflight] FAILED:",
    err instanceof Error ? err.message : String(err),
  );
  process.exit(1);
});
