import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export interface TableRlsState {
  name: string;
  sourceFile: string;
  hasCompanyId: boolean;
  isGlobalExempt: boolean;
  enableRls: boolean;
  forceRls: boolean;
  hasPolicy: boolean;
}

export interface ViewSecurityState {
  name: string;
  sourceFile: string;
  hasSecurityInvoker: boolean;
}

export interface SecurityDefinerFnState {
  signatureKey: string;
  name: string;
  sourceFile: string;
  hasSearchPath: boolean;
  revokedFromPublic: boolean;
  revokedFromReportReader: boolean;
  grantedToApp: boolean;
  appAllowed: boolean;
}

export interface VerifyRlsResult {
  ok: boolean;
  tablesChecked: number;
  viewsChecked: number;
  securityDefinerFnsChecked: number;
  failures: string[];
}

/** Strictly global reference or pre-tenant Better-Auth identity tables. */
const GLOBAL_NON_TENANT_TABLES = new Set([
  // Reference / pricing / rate tables
  "plan",
  "plan_price",
  "plan_limit",
  "plan_feature",
  "entitlement",
  "billing_event",
  "gst_state",
  "gst_rate_schedule",
  "hsn_sac_master",
  "public_lookup_cache",
  "duplicate_index_status",
  "api_rate_limit_bucket",
  "job_dispatch_run", // System cron dispatch window deduplication (no company_id)
  // Better Auth global user/session tables (keyed on userId, never company-scoped)
  "user",
  "session",
  "auth_account",
  "verification",
  "auth_rate_limit",
  "user_passkey",
  "auth_email_otp",
  "user_security_event",
  "user_onboarding_state",
]);

/**
 * Narrow, explicitly audited SECURITY DEFINER RPCs invoked by server routes on `app` (NEVER `report_reader`).
 * DEC-18 caller inventory (each pins search_path & verifies its own token/company/user constraint):
 * - claim_bridge_pair_code        -> apps/accounts/src/app/api/onboarding/pair/claim/route.ts
 * - get_import_job_by_token       -> apps/accounts/src/app/api/onboarding/bridge/[jobId]/{companies,complete,data,profile,selected}/route.ts
 * - consume_pair_claim_rate_limit -> apps/accounts/src/app/api/onboarding/pair/claim/route.ts
 * - ai_share_lookup               -> packages/services/src/ai/reports.ts (public shared AI report lookup)
 * - resolve_payment_link_by_token -> apps/app/src/app/pay/[token]/page.tsx & api/vouchers/{payment-status,receipt,webhook/cashfree}/route.ts
 * - work_hub_company_members      -> packages/services/src/work-hub/{auto-tasks,tasks}.ts & work-score/team-pulse.ts
 * - consume_capture_pair_rate_limit -> packages/services/src/capture/sessions.ts
 * - claim_capture_session_by_pin  -> packages/services/src/capture/sessions.ts
 * - claim_capture_session_by_token -> packages/services/src/capture/sessions.ts
 * - resolve_capture_session_bearer -> packages/services/src/capture/sessions.ts
 * - claim_bridge_v2_pair_session  -> packages/services/src/bridge/pairing.ts
 * - resolve_bridge_device_auth    -> packages/services/src/bridge/auth.ts
 */
const AUDITED_APP_SECURITY_DEFINER_RPCS = new Set([
  "claim_bridge_pair_code",
  "get_import_job_by_token",
  "consume_pair_claim_rate_limit",
  "ai_share_lookup",
  "resolve_payment_link_by_token",
  "work_hub_company_members",
  "consume_capture_pair_rate_limit",
  "claim_capture_session_by_pin",
  "claim_capture_session_by_token",
  "resolve_capture_session_bearer",
  "claim_bridge_v2_pair_session",
  "resolve_bridge_device_auth",
]);

function stripSqlComments(sql: string): string {
  // Strip single-line -- comments and /* ... */ block comments while leaving strings intact
  let out = "";
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i]!;
    if (ch === "'") {
      out += ch;
      i += 1;
      while (i < sql.length) {
        out += sql[i]!;
        if (sql[i] === "'" && sql[i + 1] === "'") {
          out += sql[i + 1]!;
          i += 2;
        } else if (sql[i] === "'") {
          i += 1;
          break;
        } else {
          i += 1;
        }
      }
      continue;
    }
    if (ch === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && sql[i + 1] === "*") {
      i += 2;
      while (i < sql.length && !(sql[i] === "*" && sql[i + 1] === "/")) {
        i += 1;
      }
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function unquoteIdent(raw: string): string {
  return raw.replace(/^"+|"+$/g, "").toLowerCase();
}

function normalizeViewName(raw: string): string {
  const clean = unquoteIdent(raw).replace(/"/g, "");
  return clean.includes(".") ? clean : `public.${clean}`;
}

function listOrderedMigrations(
  rootDir: string,
): Array<{ file: string; sql: string }> {
  const drizzleDir = resolve(rootDir, "packages/db/drizzle");
  const migDir = resolve(rootDir, "packages/db/migrations");
  const readDir = (dir: string) =>
    existsSync(dir)
      ? readdirSync(dir)
          .filter((f) => f.endsWith(".sql"))
          .sort()
          .map((f) => ({
            file: join(dir, f),
            sql: readFileSync(join(dir, f), "utf8"),
          }))
      : [];
  return [...readDir(drizzleDir), ...readDir(migDir)];
}

export function verifyMigrationsSecurity(
  rootDir: string = process.cwd(),
): VerifyRlsResult {
  const files = listOrderedMigrations(rootDir);
  const tables = new Map<string, TableRlsState>();
  const views = new Map<string, ViewSecurityState>();
  const secDefFns = new Map<string, SecurityDefinerFnState>();

  let auditLogUpdateDeleteSafe = false;

  for (const { file, sql } of files) {
    const clean = stripSqlComments(sql);
    const shortName = file.split(/[\\/]/).slice(-2).join("/");

    // 1. CREATE TABLE statements (inspect body up to balanced ')')
    const createTblRx =
      /CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+(?:(?:"?[a-zA-Z0-9_]+"?\.)?("?[a-zA-Z0-9_]+"?))\s*\(/gi;
    let m: RegExpExecArray | null;
    while ((m = createTblRx.exec(clean)) !== null) {
      const tbl = unquoteIdent(m[1]!);
      let depth = 1;
      let idx = createTblRx.lastIndex;
      while (idx < clean.length && depth > 0) {
        if (clean[idx] === "(") depth += 1;
        else if (clean[idx] === ")") depth -= 1;
        idx += 1;
      }
      const body = clean.slice(createTblRx.lastIndex, idx);
      const hasCompanyId = /\b"?company_id"?\b/i.test(body);
      const prev = tables.get(tbl);
      tables.set(tbl, {
        name: tbl,
        sourceFile: prev?.sourceFile ?? shortName,
        hasCompanyId: Boolean(prev?.hasCompanyId || hasCompanyId),
        isGlobalExempt: GLOBAL_NON_TENANT_TABLES.has(tbl),
        enableRls: prev?.enableRls ?? false,
        forceRls: prev?.forceRls ?? false,
        hasPolicy: prev?.hasPolicy ?? false,
      });
    }

    // Track ALTER TABLE ADD COLUMN company_id
    const addColRx =
      /ALTER\s+TABLE(?:\s+IF\s+EXISTS)?\s+(?:(?:"?[a-zA-Z0-9_]+"?\.)?("?[a-zA-Z0-9_]+"?))[^;]*ADD\s+COLUMN[^;]*\bcompany_id\b/gi;
    while ((m = addColRx.exec(clean)) !== null) {
      const tbl = unquoteIdent(m[1]!);
      const t = tables.get(tbl);
      if (t) t.hasCompanyId = true;
    }

    // Track DROP TABLE
    const dropTblRx =
      /DROP\s+TABLE(?:\s+IF\s+EXISTS)?\s+(?:(?:"?[a-zA-Z0-9_]+"?\.)?("?[a-zA-Z0-9_]+"?))/gi;
    while ((m = dropTblRx.exec(clean)) !== null) {
      tables.delete(unquoteIdent(m[1]!));
    }

    // Track static ENABLE / FORCE RLS
    const enableRx =
      /ALTER\s+TABLE(?:\s+IF\s+EXISTS)?\s+(?:(?:"?[a-zA-Z0-9_]+"?\.)?("?[a-zA-Z0-9_]+"?))\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi;
    while ((m = enableRx.exec(clean)) !== null) {
      const t = tables.get(unquoteIdent(m[1]!));
      if (t) t.enableRls = true;
    }

    const forceRx =
      /ALTER\s+TABLE(?:\s+IF\s+EXISTS)?\s+(?:(?:"?[a-zA-Z0-9_]+"?\.)?("?[a-zA-Z0-9_]+"?))\s+FORCE\s+ROW\s+LEVEL\s+SECURITY/gi;
    while ((m = forceRx.exec(clean)) !== null) {
      const t = tables.get(unquoteIdent(m[1]!));
      if (t) t.forceRls = true;
    }

    const policyRx =
      /CREATE\s+POLICY\s+(?:"?[a-zA-Z0-9_]+"?)\s+ON\s+(?:(?:"?[a-zA-Z0-9_]+"?\.)?("?[a-zA-Z0-9_]+"?))/gi;
    while ((m = policyRx.exec(clean)) !== null) {
      const t = tables.get(unquoteIdent(m[1]!));
      if (t) t.hasPolicy = true;
    }

    // Collect PL/pgSQL text[] array variable declarations for FOREACH resolution
    const arrayVars = new Map<string, string[]>();
    const arrayVarRx =
      /([a-zA-Z_][a-zA-Z0-9_]*)\s+(?:text|varchar|character\s+varying)\[\]\s*(?::=|=)\s*ARRAY\[([\s\S]*?)\]/gi;
    while ((m = arrayVarRx.exec(clean)) !== null) {
      const varName = m[1]!.toLowerCase();
      const names: string[] = [];
      for (const strM of (m[2] ?? "").matchAll(/'([a-zA-Z0-9_]+)'/g)) {
        names.push(strM[1]!.toLowerCase());
      }
      arrayVars.set(varName, names);
    }

    // Track FOREACH tbl IN ARRAY (ARRAY[...]|varName) LOOP ... END LOOP blocks
    const foreachRx =
      /FOREACH\s+[a-zA-Z_][a-zA-Z0-9_]*\s+IN\s+ARRAY\s+(?:ARRAY\[([\s\S]*?)\]|([a-zA-Z_][a-zA-Z0-9_]*))\s+LOOP([\s\S]*?)END\s+LOOP/gi;
    while ((m = foreachRx.exec(clean)) !== null) {
      const tableList = m[1]
        ? [...m[1].matchAll(/'([a-zA-Z0-9_]+)'/g)].map((s) =>
            s[1]!.toLowerCase(),
          )
        : (arrayVars.get((m[2] ?? "").toLowerCase()) ?? []);
      const loopBody = m[3]!;
      const doesEnable = /ENABLE\s+ROW\s+LEVEL\s+SECURITY/i.test(loopBody);
      const doesForce = /FORCE\s+ROW\s+LEVEL\s+SECURITY/i.test(loopBody);
      const doesPolicy = /CREATE\s+POLICY/i.test(loopBody);
      for (const tblName of tableList) {
        const t = tables.get(tblName);
        if (!t) continue;
        if (doesEnable) t.enableRls = true;
        if (doesForce) t.forceRls = true;
        if (doesPolicy) t.hasPolicy = true;
      }
    }

    // Track W0 dynamic loop (202610302114) covering prior company_id tables
    if (shortName.includes("202610302114_w0_rls-all-company-tables.sql")) {
      for (const t of tables.values()) {
        if (t.hasCompanyId) {
          t.enableRls = true;
          t.forceRls = true;
          t.hasPolicy = true;
        }
      }
    }

    // Track audit_log UPDATE/DELETE protection vs GRANT ALL overwrite
    if (
      /REVOKE\s+(?:ALL|UPDATE\s*,\s*DELETE)\s+ON\s+(?:TABLE\s+)?(?:"?public"?\.)?"?audit_log"?\s+FROM\b/i.test(
        clean,
      )
    ) {
      auditLogUpdateDeleteSafe = true;
    }
    if (
      /GRANT\s+[^;]*(?:ALL|UPDATE|DELETE)[^;]*\bON\s+ALL\s+TABLES\b[^;]*TO\s+"?app"?/i.test(
        clean,
      )
    ) {
      auditLogUpdateDeleteSafe = false;
    }

    // 2. Views: track CREATE [OR REPLACE] VIEW and whether latest has security_invoker = true
    const createViewRx =
      /CREATE\s+(?:OR\s+REPLACE\s+)?VIEW\s+((?:"?[a-zA-Z0-9_]+"?\.)?"?[a-zA-Z0-9_]+"?)([\s\S]*?)\bAS\b/gi;
    while ((m = createViewRx.exec(clean)) !== null) {
      const vName = normalizeViewName(m[1]!);
      const opts = m[2] ?? "";
      const hasSecurityInvoker = /\bsecurity_invoker\s*=\s*true\b/i.test(opts);
      views.set(vName, {
        name: vName,
        sourceFile: shortName,
        hasSecurityInvoker,
      });
    }
    const dropViewRx =
      /DROP\s+VIEW(?:\s+IF\s+EXISTS)?\s+((?:"?[a-zA-Z0-9_]+"?\.)?"?[a-zA-Z0-9_]+"?)/gi;
    while ((m = dropViewRx.exec(clean)) !== null) {
      views.delete(normalizeViewName(m[1]!));
    }

    // Track ALTER VIEW ... SET (security_invoker = true)
    const alterViewRx =
      /ALTER\s+VIEW(?:\s+IF\s+EXISTS)?\s+((?:"?[a-zA-Z0-9_]+"?\.)?"?[a-zA-Z0-9_]+"?)\s+SET\s*\(([^)]*)\)/gi;
    while ((m = alterViewRx.exec(clean)) !== null) {
      const vName = normalizeViewName(m[1]!);
      if (/\bsecurity_invoker\s*=\s*true\b/i.test(m[2] ?? "")) {
        const existing = views.get(vName);
        if (existing) {
          existing.hasSecurityInvoker = true;
          existing.sourceFile = shortName;
        }
      }
    }

    // 3. SECURITY DEFINER functions
    const createFnRx =
      /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+((?:"?[a-zA-Z0-9_]+"?\.)?"?[a-zA-Z0-9_]+"?)\s*\([^)]*\)([\s\S]*?)\bAS\b\s+\$\$/gi;
    while ((m = createFnRx.exec(clean)) !== null) {
      const rawFull = unquoteIdent(m[1]!).replace(/"/g, "");
      const bareName = rawFull.includes(".") ? rawFull.split(".")[1]! : rawFull;
      const attrs = m[2] ?? "";
      if (!/\bSECURITY\s+DEFINER\b/i.test(attrs)) continue;
      const hasSearchPath = /\bSET\s+search_path\b/i.test(attrs);
      const prev = secDefFns.get(bareName);
      secDefFns.set(bareName, {
        signatureKey: rawFull,
        name: bareName,
        sourceFile: shortName,
        hasSearchPath,
        revokedFromPublic: prev?.revokedFromPublic ?? false,
        revokedFromReportReader: prev?.revokedFromReportReader ?? false,
        grantedToApp: prev?.grantedToApp ?? false,
        appAllowed: AUDITED_APP_SECURITY_DEFINER_RPCS.has(bareName),
      });
    }

    const revokeFnRx =
      /REVOKE\s+(?:ALL|EXECUTE)\s+ON\s+FUNCTION\s+((?:"?[a-zA-Z0-9_]+"?\.)?"?[a-zA-Z0-9_]+"?)\s*\([^)]*\)\s+FROM\s+([^;]+);/gi;
    while ((m = revokeFnRx.exec(clean)) !== null) {
      const bareName = unquoteIdent(m[1]!).replace(/"/g, "").split(".").pop()!;
      const targets = (m[2] ?? "").toLowerCase();
      const fn = secDefFns.get(bareName);
      if (!fn) continue;
      if (/\bpublic\b/.test(targets)) fn.revokedFromPublic = true;
      if (/\breport_reader\b/.test(targets)) fn.revokedFromReportReader = true;
    }

    const grantFnRx =
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+((?:"?[a-zA-Z0-9_]+"?\.)?"?[a-zA-Z0-9_]+"?)\s*\([^)]*\)\s+TO\s+([^;']+)/gi;
    while ((m = grantFnRx.exec(clean)) !== null) {
      const bareName = unquoteIdent(m[1]!).replace(/"/g, "").split(".").pop()!;
      const targets = (m[2] ?? "").toLowerCase();
      const fn = secDefFns.get(bareName);
      if (!fn) continue;
      if (/\bapp\b/.test(targets)) fn.grantedToApp = true;
      if (/\breport_reader\b/.test(targets)) fn.revokedFromReportReader = false;
    }

    // Also match EXECUTE format('GRANT EXECUTE ON FUNCTION ...') patterns
    const dynGrantRx =
      /'GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+([a-zA-Z0-9_.]+)\s*\([^)]*\)\s+TO\s+%I'/gi;
    while ((m = dynGrantRx.exec(clean)) !== null) {
      const bareName = m[1]!.toLowerCase().split(".").pop()!;
      const fn = secDefFns.get(bareName);
      if (fn) fn.grantedToApp = true;
    }

    const dropFnRx =
      /DROP\s+FUNCTION(?:\s+IF\s+EXISTS)?\s+((?:"?[a-zA-Z0-9_]+"?\.)?"?[a-zA-Z0-9_]+"?)\s*\(/gi;
    while ((m = dropFnRx.exec(clean)) !== null) {
      const bareName = unquoteIdent(m[1]!).replace(/"/g, "").split(".").pop()!;
      secDefFns.delete(bareName);
    }
  }

  const failures: string[] = [];

  for (const t of tables.values()) {
    if (t.isGlobalExempt) continue;
    const missing: string[] = [];
    if (!t.enableRls) missing.push("ENABLE RLS");
    if (!t.forceRls) missing.push("FORCE RLS");
    if (!t.hasPolicy) missing.push("CREATE POLICY");
    if (missing.length > 0) {
      failures.push(
        `[RLS] Table "${t.name}" (defined in ${t.sourceFile}) missing: ${missing.join(", ")}`,
      );
    }
  }

  if (!auditLogUpdateDeleteSafe) {
    failures.push(
      `[AUDIT] Table "audit_log" must have explicit REVOKE UPDATE, DELETE from app role after 202610302114 GRANT ALL`,
    );
  }

  for (const v of views.values()) {
    if (!v.hasSecurityInvoker) {
      failures.push(
        `[VIEW] View "${v.name}" (${v.sourceFile}) is missing WITH (security_invoker = true)`,
      );
    }
  }

  for (const fn of secDefFns.values()) {
    if (!fn.hasSearchPath) {
      failures.push(
        `[FN] SECURITY DEFINER function "${fn.name}" (${fn.sourceFile}) lacks pinned SET search_path`,
      );
    }
    if (!fn.revokedFromPublic) {
      failures.push(
        `[FN] SECURITY DEFINER function "${fn.name}" (${fn.sourceFile}) lacks REVOKE ALL FROM PUBLIC`,
      );
    }
    if (!fn.revokedFromReportReader) {
      failures.push(
        `[FN] SECURITY DEFINER function "${fn.name}" (${fn.sourceFile}) must be explicitly REVOKEd from report_reader`,
      );
    }
    if (fn.grantedToApp && !fn.appAllowed) {
      failures.push(
        `[FN] SECURITY DEFINER function "${fn.name}" (${fn.sourceFile}) is reachable by app role without audit allowlist entry`,
      );
    }
  }

  return {
    ok: failures.length === 0,
    tablesChecked: tables.size,
    viewsChecked: views.size,
    securityDefinerFnsChecked: secDefFns.size,
    failures,
  };
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  const result = verifyMigrationsSecurity();
  console.log(
    `verify:rls checked ${result.tablesChecked} tables, ${result.viewsChecked} views, ${result.securityDefinerFnsChecked} SECURITY DEFINER functions.`,
  );
  if (!result.ok) {
    console.error("verify:rls FAILED:");
    for (const f of result.failures) {
      console.error(`  - ${f}`);
    }
    process.exit(1);
  }
  console.log("verify:rls PASSED (0 violations).");
}
