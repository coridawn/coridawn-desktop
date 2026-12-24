import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  recordAuditLogInTx,
  withTenantTx,
  type createSql,
} from "../../../packages/db/src/index";
import { calculateGstinChecksum } from "../../../packages/tax/src/index";
import { deterministicUuid } from "./prng";
import type { DemoCompanySpec, DemoCompanyTarget, DemoSlug } from "./types";

type Sql = ReturnType<typeof createSql>;

export function makeValidGstin(prefix14: string): string {
  const clean = prefix14.trim().toUpperCase().slice(0, 14);
  return `${clean}${calculateGstinChecksum(clean)}`;
}

export const DEMO_SHOWCASE_SPEC: DemoCompanySpec = {
  target: "showcase",
  slug: "aranya-crafts",
  companyId: deterministicUuid("company", "aranya-crafts"),
  companyName: "Aranya Crafts & Gifting Private Limited",
  gstin: makeValidGstin("06AABCA4128M1Z"),
  emailDomain: "aranya.demo.example",
  ownerEmail: "arjun.mehta@aranya.demo.example",
  ownerUserId: deterministicUuid("user", "arjun.mehta@aranya.demo.example"),
};

export const DEMO_STARTER_SPEC: DemoCompanySpec = {
  target: "starter",
  slug: "sharma-tiffin",
  companyId: deterministicUuid("company", "sharma-tiffin"),
  companyName: "Sharma Tiffin & Catering (Demo)",
  gstin: null,
  emailDomain: "sharma-tiffin.demo.example",
  ownerEmail: "mohan.sharma@sharma-tiffin.demo.example",
  ownerUserId: deterministicUuid(
    "user",
    "mohan.sharma@sharma-tiffin.demo.example",
  ),
};

export const DEMO_APEX_SPEC: DemoCompanySpec = {
  target: "trio",
  slug: "apex-distributors",
  companyId: deterministicUuid("company", "apex-distributors"),
  companyName: "Apex Precision Distributors Pvt. Ltd.",
  gstin: makeValidGstin("27AABCA1920P1Z"),
  emailDomain: "apex.demo.example",
  ownerEmail: "owner@apex.demo.example",
  ownerUserId: deterministicUuid("user", "owner@apex.demo.example"),
};

export const DEMO_KORA_SPEC: DemoCompanySpec = {
  target: "trio",
  slug: "kora-components",
  companyId: deterministicUuid("company", "kora-components"),
  companyName: "Kora Precision Components Pvt. Ltd.",
  gstin: makeValidGstin("24AABCK2841Q1Z"),
  emailDomain: "kora.demo.example",
  ownerEmail: "owner@kora.demo.example",
  ownerUserId: deterministicUuid("user", "owner@kora.demo.example"),
};

export const DEMO_VERMA_SPEC: DemoCompanySpec = {
  target: "trio",
  slug: "verma-advisory",
  companyId: deterministicUuid("company", "verma-advisory"),
  companyName: "Verma & Co. Advisory LLP",
  gstin: makeValidGstin("07AABCV3912R1Z"),
  emailDomain: "verma.demo.example",
  ownerEmail: "owner@verma.demo.example",
  ownerUserId: deterministicUuid("user", "owner@verma.demo.example"),
};

export function resolveDemoSpecs(target: DemoCompanyTarget): DemoCompanySpec[] {
  if (target === "showcase") return [DEMO_SHOWCASE_SPEC];
  if (target === "starter") return [DEMO_STARTER_SPEC];
  if (target === "trio") {
    return [DEMO_APEX_SPEC, DEMO_KORA_SPEC, DEMO_VERMA_SPEC];
  }
  return [
    DEMO_SHOWCASE_SPEC,
    DEMO_STARTER_SPEC,
    DEMO_APEX_SPEC,
    DEMO_KORA_SPEC,
    DEMO_VERMA_SPEC,
  ];
}

export function isLocalDatabaseHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase();
  return (
    clean === "localhost" ||
    clean === "127.0.0.1" ||
    clean === "::1" ||
    clean === "[::1]" ||
    clean === "postgres"
  );
}

/**
 * Safety rail: refuses execution in `NODE_ENV=production` or against remote DB hosts
 * unless both `--allow-remote` and matching `--confirm=<slug>` are supplied.
 */
export function assertSafeDemoEnvironment(params: {
  env?: NodeJS.ProcessEnv;
  databaseUrl?: string;
  allowRemote?: boolean;
  confirm?: string | null;
  expectedSlugs: DemoSlug[];
}): void {
  const env = params.env ?? process.env;
  if ((env.NODE_ENV ?? "").trim().toLowerCase() === "production") {
    throw new Error(
      "Safety guard: refusing to run demo scripts when NODE_ENV=production.",
    );
  }

  const dbUrl =
    params.databaseUrl ??
    env.DATABASE_URL ??
    "postgres://indisoftpro:indisoftpro@localhost:54330/indisoftpro_test";

  let parsed: URL;
  try {
    parsed = new URL(dbUrl);
  } catch {
    throw new Error(
      "Safety guard: DATABASE_URL is not a valid connection URL.",
    );
  }

  if (isLocalDatabaseHost(parsed.hostname)) {
    return;
  }

  if (!params.allowRemote) {
    throw new Error(
      `Safety guard: refusing to target remote host "${parsed.hostname}" without --allow-remote --confirm=<slug>.`,
    );
  }

  const expectedConfirm =
    params.expectedSlugs.length === 1 ? params.expectedSlugs[0]! : "all";
  const providedConfirm = (params.confirm ?? "").trim();
  if (
    !providedConfirm ||
    (providedConfirm !== expectedConfirm &&
      !params.expectedSlugs.includes(providedConfirm as DemoSlug))
  ) {
    throw new Error(
      `Safety guard: remote database target "${parsed.hostname}" requires --confirm=${expectedConfirm}.`,
    );
  }
}

/**
 * Deletes only rows strictly scoped to the demo company (`is_demo = true` AND deterministic ID / name)
 * plus orphan demo-domain users (`@aranya.demo.example` / `@sharma.demo.example`).
 */
export async function removeDemoCompany(
  sql: Sql,
  spec: DemoCompanySpec,
  options: { keepUsers?: boolean } = {},
): Promise<{ removedCompanyIds: string[]; removedUserCount: number }> {
  return sql.begin(async (tx) => {
    const companies = await tx<{ id: string }[]>`
      SELECT id::text AS id
      FROM company
      WHERE is_demo = true
        AND (
          id = ${spec.companyId}::uuid
          OR LOWER(legal_name) = LOWER(${spec.companyName})
        )
    `;

    const removedCompanyIds: string[] = [];
    for (const row of companies) {
      // Clear RESTRICT / un-FK'd tables before company deletion triggers ON DELETE CASCADE.
      await tx`DELETE FROM grn_purchase_order WHERE company_id = ${row.id}::uuid`;
      await tx`DELETE FROM import_job WHERE company_id = ${row.id}::uuid`;
      await tx`
        DELETE FROM company
        WHERE id = ${row.id}::uuid AND is_demo = true
      `;
      removedCompanyIds.push(row.id);
    }

    let removedUserCount = 0;
    if (!options.keepUsers) {
      const domainPattern = `%@${spec.emailDomain}`;
      const candidateUsers = await tx<{ id: string }[]>`
        SELECT u.id
        FROM "user" u
        WHERE LOWER(u.email) LIKE ${domainPattern}
          AND NOT EXISTS (
            SELECT 1 FROM membership m WHERE m.user_id = u.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM company c WHERE c.owner_user_id = u.id
          )
      `;
      for (const u of candidateUsers) {
        await tx`DELETE FROM user_totp WHERE user_id = ${u.id}`;
        await tx`DELETE FROM session WHERE user_id = ${u.id}`;
        await tx`DELETE FROM auth_account WHERE user_id = ${u.id}`;
        await tx`DELETE FROM "user" WHERE id = ${u.id}`;
        removedUserCount += 1;
      }
    }

    return { removedCompanyIds, removedUserCount };
  });
}

/**
 * Checks whether a prior seed run crashed mid-way (has DEMO_SEED_STARTED without DEMO_SEED_COMPLETED).
 */
export async function hasIncompleteDemoSeed(
  sql: Sql,
  companyId: string,
): Promise<boolean> {
  const rows = await sql<
    { started: string | number; completed: string | number }[]
  >`
    SELECT
      COUNT(*) FILTER (WHERE action = 'DEMO_SEED_STARTED') AS started,
      COUNT(*) FILTER (WHERE action = 'DEMO_SEED_COMPLETED') AS completed
    FROM audit_log
    WHERE company_id = ${companyId}::uuid
      AND entity_type = 'demo_seed'
  `;
  const r = rows[0];
  if (!r) return false;
  return Number(r.started) > Number(r.completed);
}

export function resolveDemoOutputDir(): string {
  let cur = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    if (existsSync(resolve(cur, "pnpm-workspace.yaml"))) {
      return resolve(cur, "demo");
    }
    const parent = dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return resolve(process.cwd(), "demo");
}

/**
 * Records DEMO_SEED_COMPLETED via the audit hash chain once all seed phases finish.
 */
export async function markDemoSeedCompleted(
  sql: Sql,
  companyId: string,
  userId: string,
  changes: Record<string, unknown>,
): Promise<void> {
  await withTenantTx(sql, companyId, userId, async (tx) => {
    await recordAuditLogInTx(tx, {
      companyId,
      userId,
      action: "DEMO_SEED_COMPLETED",
      entityType: "demo_seed",
      entityId: companyId,
      changes,
    });
  });
}
