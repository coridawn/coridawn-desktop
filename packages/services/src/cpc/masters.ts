import { sql } from "drizzle-orm";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
} from "@coridawn/contracts/money";
import {
  createDb,
  createSql,
  recordAuditLogInTx,
  withTenantTx,
} from "@coridawn/db";

ensureMoneyDecimalConfig();

function toInt(val: string | number | null | undefined): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === "") return 0;
  return parseInt(String(val), 10) || 0;
}

type Sql = ReturnType<typeof createSql>;
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import { authorize, type Permission } from "../security/rbac";
import { paiseToMoney } from "./split-rounding";
import { getCpcSchemaCapsInTx } from "./schema-compat";
import {
  CpcValidationError,
  DEFAULT_DERIVATION_ORDER,
  createCostCategorySchema,
  createCostCentreSchema,
  createProfitCentreSchema,
  updateCostCentreSchema,
  updateCpcSettingsSchema,
  updateProfitCentreSchema,
  type AnalysisMode,
  type AllocationTemplateDto,
  type CentreImpactPreview,
  type CentreStatus,
  type CostCategoryRow,
  type CostCentreRow,
  type CostCentreType,
  type CpcSettings,
  type CreateCostCentreInput,
  type CreateProfitCentreInput,
  type ProfitCentreRow,
  type ReportingSegmentRow,
  type SetupTemplateId,
  type SetupTemplateNode,
  type SetupWizardInput,
  type UpdateCostCentreInput,
  type UpdateCpcSettingsInput,
  type UpdateProfitCentreInput,
} from "./types";

export type Tx = ReturnType<typeof createDb>;
const pgClient = createSql();

export function isCpcEnvKillSwitchActive(): boolean {
  const raw = (process.env.NEXT_PUBLIC_CPC ?? "on").trim().toLowerCase();
  return raw === "off" || raw === "false" || raw === "0";
}

export function isCpcEnabled(companyFlag: boolean | null | undefined): boolean {
  if (isCpcEnvKillSwitchActive()) return false;
  return Boolean(companyFlag);
}

export async function writeCpcAudit(
  tx: Tx,
  scope: ReportScope,
  entry: {
    action: string;
    entityType: string;
    entityId: string;
    changes: Record<string, unknown>;
  },
): Promise<void> {
  await recordAuditLogInTx(tx, {
    companyId: scope.companyId,
    userId: scope.userId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    changes: entry.changes,
  });
}

export async function assertCpcPermission(
  tx: Tx,
  scope: ReportScope,
  permission: Permission,
): Promise<{ role: string }> {
  // Check membership role; if company has owner_user_id === userId without membership row (unit tests), treat as owner
  const rows = await tx.execute<{ role: string }>(sql`
    SELECT m.role
    FROM membership m
    WHERE m.company_id = ${scope.companyId}::uuid
      AND m.user_id = ${scope.userId}
      AND m.is_active = true
    LIMIT 1
  `);
  let role = rows[0]?.role;
  if (!role) {
    const co = await tx.execute<{ owner_user_id: string }>(sql`
      SELECT owner_user_id FROM company WHERE id = ${scope.companyId}::uuid LIMIT 1
    `);
    if (co[0]?.owner_user_id === scope.userId) {
      role = "owner";
    } else {
      role = "viewer";
    }
  }
  const res = authorize(role, permission);
  if (!res.allowed) {
    throw new CpcValidationError(
      res.reason ?? `Missing permission "${permission}".`,
      "FORBIDDEN",
    );
  }
  return { role: res.normalizedRole };
}

export async function getUserAllowedCentreScope(
  tx: Tx,
  companyId: string,
  userId: string,
  dimension: "cost_centre" | "profit_centre",
  mode: "view" | "post",
): Promise<{ restricted: boolean; allowedIds: Set<string> }> {
  const rows = await tx.execute<{
    centre_id: string;
    can_view: boolean;
    can_post: boolean;
  }>(sql`
    SELECT centre_id::text, can_view, can_post
    FROM user_analysis_access
    WHERE company_id = ${companyId}::uuid
      AND user_id = ${userId}
      AND dimension = ${dimension}
  `);
  if (rows.length === 0) {
    return { restricted: false, allowedIds: new Set() };
  }
  const roots = rows
    .filter((r) => (mode === "view" ? r.can_view : r.can_post))
    .map((r) => r.centre_id);

  if (roots.length === 0) {
    return { restricted: true, allowedIds: new Set() };
  }

  // Expand to include all child descendants via materialized path
  const tbl = dimension === "cost_centre" ? "cost_centre" : "profit_centre";
  const allCentres = await tx.execute<{ id: string; path: string }>(
    tbl === "cost_centre"
      ? sql`SELECT id::text, path FROM cost_centre WHERE company_id = ${companyId}::uuid`
      : sql`SELECT id::text, path FROM profit_centre WHERE company_id = ${companyId}::uuid`,
  );

  const allowedIds = new Set<string>(roots);
  for (const c of allCentres) {
    for (const rId of roots) {
      if (c.path.includes(`/${rId}/`) || c.id === rId) {
        allowedIds.add(c.id);
      }
    }
  }
  return { restricted: true, allowedIds };
}

export async function setUserAnalysisAccess(
  scope: ReportScope,
  input: {
    targetUserId: string;
    entries: Array<{
      dimension: "cost_centre" | "profit_centre";
      centreId: string;
      canView: boolean;
      canPost: boolean;
    }>;
  },
  customClient?: Sql,
): Promise<void> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const ccEntryIds = Array.from(
      new Set(
        input.entries
          .filter((e) => e.dimension === "cost_centre")
          .map((e) => e.centreId),
      ),
    );
    const pcEntryIds = Array.from(
      new Set(
        input.entries
          .filter((e) => e.dimension === "profit_centre")
          .map((e) => e.centreId),
      ),
    );
    if (ccEntryIds.length > 0) {
      const found = await tx.execute<{ id: string }>(sql`
        SELECT id::text FROM cost_centre
        WHERE company_id = ${scope.companyId}::uuid
          AND id IN (${sql.join(
            ccEntryIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})
      `);
      if (found.length !== ccEntryIds.length) {
        throw new CpcValidationError(
          "One or more cost centres do not belong to this company.",
        );
      }
    }
    if (pcEntryIds.length > 0) {
      const found = await tx.execute<{ id: string }>(sql`
        SELECT id::text FROM profit_centre
        WHERE company_id = ${scope.companyId}::uuid
          AND id IN (${sql.join(
            pcEntryIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})
      `);
      if (found.length !== pcEntryIds.length) {
        throw new CpcValidationError(
          "One or more profit centres do not belong to this company.",
        );
      }
    }
    await tx.execute(sql`
      DELETE FROM user_analysis_access
      WHERE company_id = ${scope.companyId}::uuid AND user_id = ${input.targetUserId}
    `);
    for (const e of input.entries) {
      await tx.execute(sql`
        INSERT INTO user_analysis_access (company_id, user_id, dimension, centre_id, can_view, can_post)
        VALUES (${scope.companyId}::uuid, ${input.targetUserId}, ${e.dimension}, ${e.centreId}::uuid, ${e.canView}, ${e.canPost})
      `);
    }
    await writeCpcAudit(tx, scope, {
      action: "update",
      entityType: "user_analysis_access",
      entityId: input.targetUserId,
      changes: { after: input.entries },
    });
  });
}

export interface UserAnalysisAccessRow {
  id: string;
  userId: string;
  dimension: "cost_centre" | "profit_centre";
  centreId: string;
  centreName: string;
  centreCode: string;
  canView: boolean;
  canPost: boolean;
}

export interface CompanyMemberForAccessDto {
  userId: string;
  email: string;
  name: string;
  role: string;
}

export async function listCompanyMembersForAccess(
  scope: ReportScope,
  customClient?: Sql,
): Promise<CompanyMemberForAccessDto[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      user_id: string;
      role: string;
      email: string | null;
      name: string | null;
    }>(sql`
      SELECT
        m.user_id,
        m.role,
        u.email,
        u.name
      FROM membership m
      LEFT JOIN "user" u ON u.id = m.user_id
      WHERE m.company_id = ${scope.companyId}::uuid
        AND m.is_active = true
      ORDER BY
        CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'staff' THEN 2 ELSE 3 END,
        COALESCE(u.name, u.email, m.user_id) ASC
    `);
    return rows.map((r) => ({
      userId: r.user_id,
      email: r.email ?? r.user_id,
      name: r.name?.trim() || r.email || r.user_id,
      role: r.role,
    }));
  });
}

export async function listUserAnalysisAccess(
  scope: ReportScope,
  targetUserId?: string,
  customClient?: Sql,
): Promise<UserAnalysisAccessRow[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      id: string;
      user_id: string;
      dimension: "cost_centre" | "profit_centre";
      centre_id: string;
      centre_name: string | null;
      centre_code: string | null;
      can_view: boolean;
      can_post: boolean;
    }>(sql`
      SELECT
        uaa.id::text,
        uaa.user_id,
        uaa.dimension,
        uaa.centre_id::text,
        COALESCE(cc.name, pc.name, 'Centre') AS centre_name,
        COALESCE(cc.code, pc.code, '') AS centre_code,
        uaa.can_view,
        uaa.can_post
      FROM user_analysis_access uaa
      LEFT JOIN cost_centre cc
        ON cc.id = uaa.centre_id AND cc.company_id = uaa.company_id
      LEFT JOIN profit_centre pc
        ON pc.id = uaa.centre_id AND pc.company_id = uaa.company_id
      WHERE uaa.company_id = ${scope.companyId}::uuid
        ${targetUserId ? sql`AND uaa.user_id = ${targetUserId}` : sql``}
      ORDER BY uaa.user_id ASC, uaa.dimension ASC, centre_name ASC
    `);
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      dimension: r.dimension,
      centreId: r.centre_id,
      centreName: r.centre_name ?? "Centre",
      centreCode: r.centre_code ?? "",
      canView: Boolean(r.can_view),
      canPost: Boolean(r.can_post),
    }));
  });
}

function suggestCode(name: string, existingCodes: Set<string>): string {
  const base =
    name
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 14) || "CC";
  if (!existingCodes.has(base.toLowerCase())) return base;
  for (let i = 2; i < 999; i++) {
    const candidate = `${base}-${i}`;
    if (!existingCodes.has(candidate.toLowerCase())) return candidate;
  }
  return `${base}-${Date.now().toString().slice(-4)}`;
}

export async function ensurePrimaryCategoryInTx(
  tx: Tx,
  companyId: string,
): Promise<{ id: string; name: string }> {
  const existing = await tx.execute<{ id: string; name: string }>(sql`
    SELECT id::text, name FROM cost_category
    WHERE company_id = ${companyId}::uuid AND is_primary = true
    LIMIT 1
  `);
  if (existing[0]) return existing[0];
  const created = await tx.execute<{ id: string; name: string }>(sql`
    INSERT INTO cost_category (company_id, code, name, is_primary, active, sort_order)
    VALUES (${companyId}::uuid, 'PRIMARY', 'Primary Cost Category', true, true, 1)
    RETURNING id::text, name
  `);
  return created[0]!;
}

export async function ensureUnassignedPcInTx(
  tx: Tx,
  companyId: string,
): Promise<string> {
  const existing = await tx.execute<{ id: string }>(sql`
    SELECT id::text FROM profit_centre
    WHERE company_id = ${companyId}::uuid AND is_system = true
    LIMIT 1
  `);
  if (existing[0]) return existing[0].id;
  const created = await tx.execute<{ id: string }>(sql`
    INSERT INTO profit_centre (company_id, code, name, is_system, status, depth, sort_order)
    VALUES (${companyId}::uuid, 'UNASSIGNED', 'Unassigned', true, 'active', 1, 9999)
    RETURNING id::text
  `);
  const id = created[0]!.id;
  await tx.execute(sql`
    UPDATE profit_centre SET path = ${`/${id}/`} WHERE id = ${id}::uuid
  `);
  return id;
}

export async function getCpcSettingsInTx(
  tx: Tx,
  companyId: string,
): Promise<CpcSettings> {
  const rows = await tx.execute<{
    cost_profit_centres_enabled: boolean;
    track_cost_centres: boolean;
    track_profit_centres: boolean;
    track_cost_categories: boolean;
    cpc_apply_from_date: string | null;
    default_profit_centre_id: string | null;
    allow_multi_centre_splits: boolean;
    budget_control_mode: string;
    cpc_derivation_order: string[] | null;
    cpc_split_rounding_rule: string;
  }>(sql`
    SELECT
      cost_profit_centres_enabled,
      track_cost_centres,
      track_profit_centres,
      track_cost_categories,
      cpc_apply_from_date::text,
      default_profit_centre_id::text,
      allow_multi_centre_splits,
      budget_control_mode,
      cpc_derivation_order,
      cpc_split_rounding_rule
    FROM company
    WHERE id = ${companyId}::uuid
    LIMIT 1
  `);
  const row = rows[0];
  const unassignedId = await ensureUnassignedPcInTx(tx, companyId);
  const killSwitch = isCpcEnvKillSwitchActive();
  const enabled = Boolean(row?.cost_profit_centres_enabled);
  return {
    costProfitCentresEnabled: enabled,
    envKillSwitchActive: killSwitch,
    effectiveEnabled: !killSwitch && enabled,
    trackCostCentres: Boolean(row?.track_cost_centres),
    trackProfitCentres: Boolean(row?.track_profit_centres),
    trackCostCategories: Boolean(row?.track_cost_categories),
    cpcApplyFromDate: (row?.cpc_apply_from_date ?? null) as IsoDate | null,
    defaultProfitCentreId: row?.default_profit_centre_id ?? unassignedId,
    allowMultiCentreSplits: row?.allow_multi_centre_splits ?? true,
    budgetControlMode:
      (row?.budget_control_mode as CpcSettings["budgetControlMode"]) ?? "off",
    cpcDerivationOrder:
      row?.cpc_derivation_order && row.cpc_derivation_order.length > 0
        ? (row.cpc_derivation_order as CpcSettings["cpcDerivationOrder"])
        : [...DEFAULT_DERIVATION_ORDER],
    cpcSplitRoundingRule: "largest_remainder",
  };
}

export async function getCpcSettings(
  scope: ReportScope,
  customClient?: Sql,
): Promise<CpcSettings> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    return getCpcSettingsInTx(tx, scope.companyId);
  });
}

export async function updateCpcSettings(
  scope: ReportScope,
  rawInput: UpdateCpcSettingsInput,
  customClient?: Sql,
): Promise<CpcSettings> {
  const input = updateCpcSettingsSchema.parse(rawInput);
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const before = await getCpcSettingsInTx(tx, scope.companyId);
    const nextDefaultPcId =
      input.defaultProfitCentreId !== undefined
        ? input.defaultProfitCentreId
        : before.defaultProfitCentreId;
    if (input.defaultProfitCentreId !== undefined && nextDefaultPcId) {
      await assertProfitCentreValidInTx(tx, scope.companyId, nextDefaultPcId);
    }
    const nextEnabled =
      input.costProfitCentresEnabled ?? before.costProfitCentresEnabled;
    const defaultApplyDate =
      nextEnabled &&
      !before.cpcApplyFromDate &&
      input.cpcApplyFromDate === undefined
        ? new Date().toISOString().slice(0, 10)
        : input.cpcApplyFromDate !== undefined
          ? input.cpcApplyFromDate
          : before.cpcApplyFromDate;

    await tx.execute(sql`
      UPDATE company
      SET
        cost_profit_centres_enabled = ${nextEnabled},
        track_cost_centres = ${input.trackCostCentres ?? (nextEnabled && !before.costProfitCentresEnabled ? true : before.trackCostCentres)},
        track_profit_centres = ${input.trackProfitCentres ?? (nextEnabled && !before.costProfitCentresEnabled ? true : before.trackProfitCentres)},
        track_cost_categories = ${input.trackCostCategories ?? before.trackCostCategories},
        cpc_apply_from_date = ${defaultApplyDate},
        default_profit_centre_id = ${
          (
            input.defaultProfitCentreId !== undefined
              ? input.defaultProfitCentreId
              : before.defaultProfitCentreId
          )
            ? sql`${
                input.defaultProfitCentreId !== undefined
                  ? input.defaultProfitCentreId
                  : before.defaultProfitCentreId
              }::uuid`
            : sql`NULL`
        },
        allow_multi_centre_splits = ${input.allowMultiCentreSplits ?? before.allowMultiCentreSplits},
        budget_control_mode = ${input.budgetControlMode ?? before.budgetControlMode},
        cpc_derivation_order = ${JSON.stringify(input.cpcDerivationOrder ?? before.cpcDerivationOrder)}::jsonb,
        cpc_split_rounding_rule = ${input.cpcSplitRoundingRule ?? before.cpcSplitRoundingRule},
        updated_at = NOW()
      WHERE id = ${scope.companyId}::uuid
    `);

    await ensurePrimaryCategoryInTx(tx, scope.companyId);
    const after = await getCpcSettingsInTx(tx, scope.companyId);
    await writeCpcAudit(tx, scope, {
      action: "update",
      entityType: "cpc_settings",
      entityId: scope.companyId,
      changes: { before, after },
    });
    return after;
  });
}

export async function updateAccountGroupAnalysisModes(
  scope: ReportScope,
  updates: Array<{
    groupId: string;
    costCentreMode: AnalysisMode;
    profitCentreMode: AnalysisMode;
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
  }>,
  customClient?: Sql,
): Promise<void> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const ccIdsToCheck = Array.from(
      new Set(
        updates
          .map((u) => u.defaultCostCentreId)
          .filter((x): x is string => Boolean(x)),
      ),
    );
    const pcIdsToCheck = Array.from(
      new Set(
        updates
          .map((u) => u.defaultProfitCentreId)
          .filter((x): x is string => Boolean(x)),
      ),
    );
    if (ccIdsToCheck.length > 0) {
      const foundCc = await tx.execute<{ id: string }>(sql`
        SELECT id::text FROM cost_centre
        WHERE company_id = ${scope.companyId}::uuid
          AND id IN (${sql.join(
            ccIdsToCheck.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})
      `);
      if (foundCc.length !== ccIdsToCheck.length) {
        throw new CpcValidationError(
          "Selected default cost centre does not belong to this company.",
        );
      }
    }
    for (const pcId of pcIdsToCheck) {
      await assertProfitCentreValidInTx(tx, scope.companyId, pcId);
    }
    const caps = await getCpcSchemaCapsInTx(tx);
    for (const u of updates) {
      const nextCcApp =
        u.costCentreMode === "mandatory"
          ? "required"
          : u.costCentreMode === "none"
            ? "not_applicable"
            : "optional";
      const nextPcApp =
        u.profitCentreMode === "mandatory"
          ? "required"
          : u.profitCentreMode === "none"
            ? "not_applicable"
            : "optional";
      await tx.execute(sql`
        UPDATE account_group
        SET
          cost_centre_mode = ${u.costCentreMode},
          profit_centre_mode = ${u.profitCentreMode},
          ${caps.accountGroupApplicability ? sql`cc_applicability = ${nextCcApp}, pc_applicability = ${nextPcApp},` : sql``}
          default_cost_centre_id = ${u.defaultCostCentreId ? sql`${u.defaultCostCentreId}::uuid` : sql`NULL`},
          default_profit_centre_id = ${u.defaultProfitCentreId ? sql`${u.defaultProfitCentreId}::uuid` : sql`NULL`},
          updated_at = NOW()
        WHERE company_id = ${scope.companyId}::uuid AND id = ${u.groupId}::uuid
      `);
    }
    await writeCpcAudit(tx, scope, {
      action: "update",
      entityType: "account_group_analysis",
      entityId: scope.companyId,
      changes: { updates },
    });
  });
}

// ── Setup Wizard Templates & Atomic Creation ─────────────────────────────

export function getSetupTemplateNodes(
  templateId: SetupTemplateId,
): SetupTemplateNode[] {
  switch (templateId) {
    case "manufacturing":
      return [
        {
          tempKey: "cc_prod",
          parentKey: null,
          code: "PROD",
          name: "Production",
          type: "production",
          kind: "cost_centre",
        },
        {
          tempKey: "cc_mach",
          parentKey: "cc_prod",
          code: "PROD-MACH",
          name: "Machining",
          type: "production",
          kind: "cost_centre",
        },
        {
          tempKey: "cc_assy",
          parentKey: "cc_prod",
          code: "PROD-ASSY",
          name: "Assembly",
          type: "production",
          kind: "cost_centre",
        },
        {
          tempKey: "cc_qc",
          parentKey: null,
          code: "QC",
          name: "Quality Control",
          type: "service",
          kind: "cost_centre",
        },
        {
          tempKey: "cc_stores",
          parentKey: null,
          code: "STORES",
          name: "Stores & Warehouse",
          type: "service",
          kind: "cost_centre",
        },
        {
          tempKey: "cc_sell",
          parentKey: null,
          code: "SELL",
          name: "Selling & Distribution",
          type: "selling",
          kind: "cost_centre",
        },
        {
          tempKey: "cc_admin",
          parentKey: null,
          code: "ADMIN",
          name: "Administration",
          type: "administration",
          kind: "cost_centre",
        },
        {
          tempKey: "pc_mfg",
          parentKey: null,
          code: "MFG-1",
          name: "Manufacturing Plant 1",
          kind: "profit_centre",
        },
        {
          tempKey: "pc_spares",
          parentKey: null,
          code: "SPARES",
          name: "Trading & Spares",
          kind: "profit_centre",
        },
      ];
    case "trading":
      return [
        {
          tempKey: "cc_sales",
          parentKey: null,
          code: "SALES",
          name: "Sales & Marketing",
          type: "selling",
          kind: "cost_centre",
        },
        {
          tempKey: "cc_pur",
          parentKey: null,
          code: "PURCHASE",
          name: "Purchase & Procurement",
          type: "service",
          kind: "cost_centre",
        },
        {
          tempKey: "cc_admin",
          parentKey: null,
          code: "ADMIN",
          name: "Administration",
          type: "administration",
          kind: "cost_centre",
        },
        {
          tempKey: "pc_retail",
          parentKey: null,
          code: "MAIN-ST",
          name: "Main Store",
          kind: "profit_centre",
        },
        {
          tempKey: "pc_b2b",
          parentKey: null,
          code: "WHOLESALE",
          name: "Wholesale B2B",
          kind: "profit_centre",
        },
      ];
    case "services":
      return [
        {
          tempKey: "cc_proj",
          parentKey: null,
          code: "PROJECTS",
          name: "Client Projects",
          type: "project",
          kind: "cost_centre",
        },
        {
          tempKey: "cc_deliv",
          parentKey: null,
          code: "DELIVERY",
          name: "Delivery & Ops",
          type: "service",
          kind: "cost_centre",
        },
        {
          tempKey: "cc_admin",
          parentKey: null,
          code: "ADMIN",
          name: "Administration",
          type: "administration",
          kind: "cost_centre",
        },
        {
          tempKey: "pc_retainer",
          parentKey: null,
          code: "RETAINER",
          name: "Managed Retainers",
          kind: "profit_centre",
        },
        {
          tempKey: "pc_consult",
          parentKey: null,
          code: "CONSULT",
          name: "Consulting Projects",
          kind: "profit_centre",
        },
      ];
    case "retail_d2c":
      return [
        {
          tempKey: "cc_store",
          parentKey: null,
          code: "STORES",
          name: "Store Operations",
          type: "selling",
          kind: "cost_centre",
        },
        {
          tempKey: "cc_wh",
          parentKey: null,
          code: "WAREHOUSE",
          name: "Fulfilment & Warehouse",
          type: "service",
          kind: "cost_centre",
        },
        {
          tempKey: "cc_mkt",
          parentKey: null,
          code: "MKT",
          name: "Marketing",
          type: "selling",
          kind: "cost_centre",
        },
        {
          tempKey: "cc_admin",
          parentKey: null,
          code: "ADMIN",
          name: "Administration",
          type: "administration",
          kind: "cost_centre",
        },
        {
          tempKey: "pc_flagship",
          parentKey: null,
          code: "RETAIL",
          name: "Retail Stores",
          kind: "profit_centre",
        },
        {
          tempKey: "pc_d2c",
          parentKey: null,
          code: "ONLINE",
          name: "Online D2C",
          kind: "profit_centre",
        },
      ];
    case "blank":
    default:
      return [];
  }
}

export async function runCpcSetupWizard(
  scope: ReportScope,
  input: SetupWizardInput,
  customClient?: Sql,
): Promise<{
  createdCostCentres: number;
  createdProfitCentres: number;
  settings: CpcSettings;
}> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const primaryCat = await ensurePrimaryCategoryInTx(tx, scope.companyId);
    const unassignedPcId = await ensureUnassignedPcInTx(tx, scope.companyId);

    if (input.trackProjects && input.trackDepartments) {
      // Optionally create a Project category alongside Primary when tracking both
      await tx.execute(sql`
        INSERT INTO cost_category (company_id, code, name, is_primary, active, sort_order)
        VALUES (${scope.companyId}::uuid, 'PROJECT', 'Project / Job', false, true, 2)
        ON CONFLICT DO NOTHING
      `);
    }

    const nodes =
      input.customNodes && input.customNodes.length > 0
        ? input.customNodes
        : getSetupTemplateNodes(input.templateId);

    const ccNodes = nodes.filter((n) => n.kind === "cost_centre");
    const pcNodes = nodes.filter((n) => n.kind === "profit_centre");

    const tempToRealCc = new Map<string, string>();
    const tempToPathCc = new Map<string, { path: string; depth: number }>();
    let createdCostCentres = 0;

    // Topological insert (parents before children; max 6 levels)
    let remaining = [...ccNodes];
    let pass = 0;
    while (remaining.length > 0 && pass < 7) {
      pass++;
      const nextRemaining: SetupTemplateNode[] = [];
      for (let idx = 0; idx < remaining.length; idx++) {
        const node = remaining[idx]!;
        if (node.parentKey && !tempToRealCc.has(node.parentKey)) {
          nextRemaining.push(node);
          continue;
        }
        const parentId = node.parentKey
          ? tempToRealCc.get(node.parentKey)!
          : null;
        const parentInfo = node.parentKey
          ? tempToPathCc.get(node.parentKey)!
          : { path: "/", depth: 0 };
        const depth = parentInfo.depth + 1;
        if (depth > 6) {
          throw new CpcValidationError("Maximum hierarchy depth is 6 levels.");
        }

        // Idempotent lookup by code in primary category
        const existing = await tx.execute<{ id: string; path: string }>(sql`
          SELECT id::text, path FROM cost_centre
          WHERE company_id = ${scope.companyId}::uuid
            AND category_id = ${primaryCat.id}::uuid
            AND lower(code) = lower(${node.code.trim()})
          LIMIT 1
        `);
        if (existing[0]) {
          tempToRealCc.set(node.tempKey, existing[0].id);
          tempToPathCc.set(node.tempKey, {
            path: existing[0].path,
            depth,
          });
          continue;
        }

        const inserted = await tx.execute<{ id: string }>(sql`
          INSERT INTO cost_centre (
            company_id, category_id, parent_id, code, name, parent_name, type,
            status, path, depth, sort_order
          )
          VALUES (
            ${scope.companyId}::uuid,
            ${primaryCat.id}::uuid,
            ${parentId ? sql`${parentId}::uuid` : sql`NULL`},
            ${node.code.trim().toUpperCase()},
            ${node.name.trim()},
            ${parentId ? (ccNodes.find((n) => n.tempKey === node.parentKey)?.name ?? null) : null},
            ${node.type ?? "other"},
            'active',
            '',
            ${depth},
            ${idx + 1}
          )
          RETURNING id::text
        `);
        const newId = inserted[0]!.id;
        const newPath = `${parentInfo.path}${newId}/`;
        await tx.execute(sql`
          UPDATE cost_centre SET path = ${newPath} WHERE id = ${newId}::uuid
        `);
        tempToRealCc.set(node.tempKey, newId);
        tempToPathCc.set(node.tempKey, { path: newPath, depth });
        createdCostCentres++;
      }
      if (nextRemaining.length === remaining.length) break;
      remaining = nextRemaining;
    }

    const tempToRealPc = new Map<string, string>();
    const tempToPathPc = new Map<string, { path: string; depth: number }>();
    let createdProfitCentres = 0;

    let remPc = [...pcNodes];
    pass = 0;
    while (remPc.length > 0 && pass < 7) {
      pass++;
      const nextRem: SetupTemplateNode[] = [];
      for (let idx = 0; idx < remPc.length; idx++) {
        const node = remPc[idx]!;
        if (node.parentKey && !tempToRealPc.has(node.parentKey)) {
          nextRem.push(node);
          continue;
        }
        const parentId = node.parentKey
          ? tempToRealPc.get(node.parentKey)!
          : null;
        const parentInfo = node.parentKey
          ? tempToPathPc.get(node.parentKey)!
          : { path: "/", depth: 0 };
        const depth = parentInfo.depth + 1;
        if (depth > 6) {
          throw new CpcValidationError("Maximum hierarchy depth is 6 levels.");
        }

        const existing = await tx.execute<{ id: string; path: string }>(sql`
          SELECT id::text, path FROM profit_centre
          WHERE company_id = ${scope.companyId}::uuid
            AND lower(code) = lower(${node.code.trim()})
          LIMIT 1
        `);
        if (existing[0]) {
          tempToRealPc.set(node.tempKey, existing[0].id);
          tempToPathPc.set(node.tempKey, { path: existing[0].path, depth });
          continue;
        }

        const inserted = await tx.execute<{ id: string }>(sql`
          INSERT INTO profit_centre (
            company_id, parent_id, code, name, status, is_system, path, depth, sort_order
          )
          VALUES (
            ${scope.companyId}::uuid,
            ${parentId ? sql`${parentId}::uuid` : sql`NULL`},
            ${node.code.trim().toUpperCase()},
            ${node.name.trim()},
            'active',
            false,
            '',
            ${depth},
            ${idx + 1}
          )
          RETURNING id::text
        `);
        const newId = inserted[0]!.id;
        const newPath = `${parentInfo.path}${newId}/`;
        await tx.execute(sql`
          UPDATE profit_centre SET path = ${newPath} WHERE id = ${newId}::uuid
        `);
        tempToRealPc.set(node.tempKey, newId);
        tempToPathPc.set(node.tempKey, { path: newPath, depth });
        createdProfitCentres++;
      }
      if (nextRem.length === remPc.length) break;
      remPc = nextRem;
    }

    // Apply mandatory rules to chosen account groups
    if (input.mandatoryAccountGroupIds.length > 0) {
      for (const gId of input.mandatoryAccountGroupIds) {
        await tx.execute(sql`
          UPDATE account_group
          SET cost_centre_mode = 'mandatory', updated_at = NOW()
          WHERE company_id = ${scope.companyId}::uuid AND id = ${gId}::uuid
        `);
      }
    }

    // Pick default sales profit centre if specified
    let defaultPcId = unassignedPcId;
    if (input.defaultSalesProfitCentreCode) {
      const matched = await tx.execute<{ id: string }>(sql`
        SELECT id::text FROM profit_centre
        WHERE company_id = ${scope.companyId}::uuid
          AND lower(code) = lower(${input.defaultSalesProfitCentreCode})
        LIMIT 1
      `);
      if (matched[0]) {
        defaultPcId = matched[0].id;
        // Also set as defaultProfitCentre on sales_accounts & direct_incomes groups
        await tx.execute(sql`
          UPDATE account_group
          SET default_profit_centre_id = ${defaultPcId}::uuid
          WHERE company_id = ${scope.companyId}::uuid
            AND reserved_key IN ('sales_accounts', 'direct_incomes')
        `);
      }
    }

    const applyDate =
      input.applyFromDate ?? new Date().toISOString().slice(0, 10);
    await tx.execute(sql`
      UPDATE company
      SET
        cost_profit_centres_enabled = true,
        track_cost_centres = ${input.trackDepartments || input.trackProjects || createdCostCentres > 0},
        track_profit_centres = ${input.trackBranches || input.trackChannels || createdProfitCentres > 0},
        track_cost_categories = ${input.trackDepartments && input.trackProjects},
        cpc_apply_from_date = COALESCE(cpc_apply_from_date, ${applyDate}::date),
        default_profit_centre_id = ${defaultPcId}::uuid,
        updated_at = NOW()
      WHERE id = ${scope.companyId}::uuid
    `);

    const settings = await getCpcSettingsInTx(tx, scope.companyId);
    await writeCpcAudit(tx, scope, {
      action: "wizard",
      entityType: "cpc_setup",
      entityId: scope.companyId,
      changes: {
        templateId: input.templateId,
        createdCostCentres,
        createdProfitCentres,
        mandatoryGroupCount: input.mandatoryAccountGroupIds.length,
      },
    });
    return { createdCostCentres, createdProfitCentres, settings };
  });
}

// ── Cost Categories CRUD ────────────────────────────────────────────────

export async function listCostCategoriesInTx(
  tx: Tx,
  scope: ReportScope,
): Promise<CostCategoryRow[]> {
  await ensurePrimaryCategoryInTx(tx, scope.companyId);
  const rows = await tx.execute<{
    id: string;
    code: string;
    name: string;
    is_primary: boolean;
    active: boolean;
    sort_order: number;
  }>(sql`
    SELECT id::text, code, name, is_primary, active, sort_order
    FROM cost_category
    WHERE company_id = ${scope.companyId}::uuid
    ORDER BY is_primary DESC, sort_order ASC, name ASC
  `);
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    isPrimary: r.is_primary,
    active: r.active,
    sortOrder: r.sort_order,
  }));
}

export async function listCostCategories(
  scope: ReportScope,
  customClient?: Sql,
): Promise<CostCategoryRow[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) =>
    listCostCategoriesInTx(tx, scope),
  );
}

export async function createCostCategoryInTx(
  tx: Tx,
  scope: ReportScope,
  rawInput: {
    code: string;
    name: string;
    active?: boolean;
    sortOrder?: number;
  },
): Promise<CostCategoryRow> {
  const input = createCostCategorySchema.parse(rawInput);
  await assertCpcPermission(tx, scope, "cc.manage");
  const dup = await tx.execute<{ id: string }>(sql`
    SELECT id::text FROM cost_category
    WHERE company_id = ${scope.companyId}::uuid
      AND (lower(code) = lower(${input.code}) OR lower(name) = lower(${input.name}))
    LIMIT 1
  `);
  if (dup[0]) {
    throw new CpcValidationError(
      `Cost category "${input.name}" or code "${input.code}" already exists.`,
    );
  }
  const inserted = await tx.execute<{
    id: string;
    code: string;
    name: string;
    is_primary: boolean;
    active: boolean;
    sort_order: number;
  }>(sql`
    INSERT INTO cost_category (company_id, code, name, is_primary, active, sort_order)
    VALUES (${scope.companyId}::uuid, ${input.code.toUpperCase()}, ${input.name}, false, ${input.active}, ${input.sortOrder})
    RETURNING id::text, code, name, is_primary, active, sort_order
  `);
  const row = inserted[0]!;
  await writeCpcAudit(tx, scope, {
    action: "create",
    entityType: "cost_category",
    entityId: row.id,
    changes: { after: row },
  });
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    isPrimary: row.is_primary,
    active: row.active,
    sortOrder: row.sort_order,
  };
}

export async function createCostCategory(
  scope: ReportScope,
  rawInput: {
    code: string;
    name: string;
    active?: boolean;
    sortOrder?: number;
  },
  customClient?: Sql,
): Promise<CostCategoryRow> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) =>
    createCostCategoryInTx(tx, scope, rawInput),
  );
}

// ── Hierarchy Path Helpers ──────────────────────────────────────────────

function buildFullPathLabels<
  T extends { id: string; parentId: string | null; name: string },
>(rows: T[]): Map<string, string> {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const result = new Map<string, string>();
  for (const r of rows) {
    const parts: string[] = [r.name];
    let cur = r.parentId;
    const seen = new Set<string>([r.id]);
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const p = byId.get(cur);
      if (!p) break;
      parts.unshift(p.name);
      cur = p.parentId;
    }
    result.set(r.id, parts.join(" › "));
  }
  return result;
}

// ── Cost Centres CRUD + Tree Management ──────────────────────────────────

export async function listCostCentresInTx(
  tx: Tx,
  scope: ReportScope,
  options?: {
    categoryId?: string;
    status?: CentreStatus;
    type?: CostCentreType;
    ownerUserId?: string;
    forPosting?: boolean;
  },
): Promise<CostCentreRow[]> {
  const access = await getUserAllowedCentreScope(
    tx,
    scope.companyId,
    scope.userId,
    "cost_centre",
    options?.forPosting ? "post" : "view",
  );

  const rows = await tx.execute<{
    id: string;
    category_id: string | null;
    category_name: string | null;
    parent_id: string | null;
    code: string | null;
    name: string;
    alias: string | null;
    type: CostCentreType;
    owner_user_id: string | null;
    owner_user_name: string | null;
    owner_user_email: string | null;
    default_profit_centre_id: string | null;
    default_profit_centre_name: string | null;
    valid_from: string | null;
    valid_to: string | null;
    status: CentreStatus;
    path: string;
    depth: number;
    sort_order: number;
    budget_control_mode: string | null;
    notes: string | null;
  }>(sql`
    SELECT
      cc.id::text,
      cc.category_id::text,
      COALESCE(cat.name, 'Primary Cost Category') AS category_name,
      cc.parent_id::text,
      cc.code,
      cc.name,
      cc.alias,
      cc.type,
      cc.owner_user_id,
      u.name AS owner_user_name,
      u.email AS owner_user_email,
      cc.default_profit_centre_id::text,
      pc.name AS default_profit_centre_name,
      cc.valid_from::text,
      cc.valid_to::text,
      cc.status,
      cc.path,
      cc.depth,
      cc.sort_order,
      cc.budget_control_mode,
      cc.notes
    FROM cost_centre cc
    LEFT JOIN cost_category cat ON cat.id = cc.category_id AND cat.company_id = cc.company_id
    LEFT JOIN profit_centre pc ON pc.id = cc.default_profit_centre_id AND pc.company_id = cc.company_id
    LEFT JOIN "user" u ON u.id = cc.owner_user_id
    WHERE cc.company_id = ${scope.companyId}::uuid
      ${options?.categoryId ? sql`AND cc.category_id = ${options.categoryId}::uuid` : sql``}
      ${options?.status ? sql`AND cc.status = ${options.status}` : sql``}
      ${options?.type ? sql`AND cc.type = ${options.type}` : sql``}
      ${options?.ownerUserId ? sql`AND cc.owner_user_id = ${options.ownerUserId}` : sql``}
    ORDER BY cc.sort_order ASC, cc.name ASC
  `);

  const filteredRows = access.restricted
    ? rows.filter((r) => access.allowedIds.has(r.id))
    : rows;

  const now = new Date();
  const monthStart = `${scope.period.to.slice(0, 7)}-01`;
  const mtdEnd = scope.period.to || now.toISOString().slice(0, 10);

  const caps = await getCpcSchemaCapsInTx(tx);
  const mtdRows = await tx.execute<{
    cost_centre_id: string;
    mtd_paise: string;
    txn_count: number;
    rev_paise: string;
    exp_paise: string;
  }>(sql`
    SELECT
      cca.cost_centre_id::text,
      COALESCE(SUM(CASE WHEN v.date >= ${monthStart}::date THEN
        CASE
          WHEN g.nature = 'income' THEN CASE WHEN vl.credit >= vl.debit THEN cca.amount_paise ELSE -cca.amount_paise END
          ELSE CASE WHEN vl.debit >= vl.credit THEN cca.amount_paise ELSE -cca.amount_paise END
        END
      ELSE 0 END), 0)::text AS mtd_paise,
      COUNT(DISTINCT v.id)::int AS txn_count,
      COALESCE(SUM(CASE WHEN g.nature = 'income' THEN CASE WHEN vl.credit >= vl.debit THEN cca.amount_paise ELSE -cca.amount_paise END ELSE 0 END), 0)::text AS rev_paise,
      COALESCE(SUM(CASE WHEN g.nature = 'expense' THEN CASE WHEN vl.debit >= vl.credit THEN cca.amount_paise ELSE -cca.amount_paise END ELSE 0 END), 0)::text AS exp_paise
    FROM cost_centre_allocation cca
    JOIN voucher_line vl ON vl.id = cca.voucher_line_id AND vl.company_id = cca.company_id
    JOIN voucher v ON v.id = cca.voucher_id AND v.company_id = cca.company_id
    JOIN account a ON a.id = vl.account_id
    JOIN account_group g ON g.id = a.account_group_id
    WHERE cca.company_id = ${scope.companyId}::uuid
      AND cca.cost_centre_id IS NOT NULL
      AND cca.superseded_by IS NULL
      ${caps.allocPostingType ? sql`AND COALESCE(cca.posting_type, 'REAL') = 'REAL'` : sql``}
      AND v.status IN ('posted', 'reversed', 'amended')
      AND v.date >= ${scope.period.from}::date
      AND v.date <= ${mtdEnd}::date
    GROUP BY cca.cost_centre_id
  `);
  const mtdMap = new Map(
    mtdRows.map((r) => [r.cost_centre_id, toInt(r.mtd_paise)]),
  );
  const ccStatsMap = new Map(
    mtdRows.map((r) => [
      r.cost_centre_id,
      {
        txnCount: r.txn_count,
        revPaise: toInt(r.rev_paise),
        expPaise: toInt(r.exp_paise),
      },
    ]),
  );

  const usedRows = await tx.execute<{ id: string }>(sql`
    SELECT DISTINCT cost_centre_id::text AS id
    FROM cost_centre_allocation
    WHERE company_id = ${scope.companyId}::uuid
      AND cost_centre_id IS NOT NULL
  `);
  const usedSet = new Set(usedRows.map((r) => r.id));

  const budgetRows = await tx.execute<{
    dimension_id: string;
    total_paise: string;
  }>(sql`
    SELECT
      bl.dimension_id::text,
      COALESCE(SUM(bl.total_paise), 0)::text AS total_paise
    FROM budget_line bl
    JOIN budget b ON b.id = bl.budget_id AND b.company_id = bl.company_id
    WHERE bl.company_id = ${scope.companyId}::uuid
      AND b.dimension = 'cost_centre'
      AND b.status IN ('approved', 'locked')
    GROUP BY bl.dimension_id
  `);
  const budgetMap = new Map(
    budgetRows.map((r) => [r.dimension_id, toInt(r.total_paise)]),
  );

  const pathLabels = buildFullPathLabels(
    rows.map((r) => ({
      id: r.id,
      parentId: r.parent_id,
      name: r.name,
    })),
  );

  return filteredRows.map((r) => {
    const mtdPaise = mtdMap.get(r.id) ?? 0;
    const stats = ccStatsMap.get(r.id);
    const revPaise = stats?.revPaise ?? 0;
    const expPaise = stats?.expPaise ?? 0;
    const budgetPaise = budgetMap.get(r.id) ?? 0;
    const usedPct =
      budgetPaise > 0
        ? parseInt(
            formatFixed(D(mtdPaise).div(budgetPaise).times(1000), 0),
            10,
          ) / 10
        : null;
    return {
      id: r.id,
      categoryId: r.category_id ?? "",
      categoryName: r.category_name ?? "Primary Cost Category",
      parentId: r.parent_id,
      code: r.code ?? "",
      name: r.name,
      alias: r.alias,
      type: r.type,
      ownerUserId: r.owner_user_id,
      ownerUserName: r.owner_user_name ?? r.owner_user_email ?? null,
      ownerUserEmail: r.owner_user_email ?? null,
      defaultProfitCentreId: r.default_profit_centre_id,
      defaultProfitCentreName: r.default_profit_centre_name,
      validFrom: r.valid_from as IsoDate | null,
      validTo: r.valid_to as IsoDate | null,
      status: r.status,
      path: r.path,
      fullPathLabel: pathLabels.get(r.id) ?? r.name,
      depth: r.depth,
      sortOrder: r.sort_order,
      budgetControlMode:
        (r.budget_control_mode as CostCentreRow["budgetControlMode"]) ?? null,
      notes: r.notes,
      mtdActual: paiseToMoney(mtdPaise),
      budgetAmount: paiseToMoney(budgetPaise),
      budgetUsedPct: usedPct,
      isUsed: usedSet.has(r.id),
      transactionCount: stats?.txnCount ?? 0,
      periodRevenue: paiseToMoney(revPaise),
      periodExpense: paiseToMoney(expPaise),
      netMargin: paiseToMoney(revPaise - expPaise),
    };
  });
}

export async function listCostCentres(
  scope: ReportScope,
  options?: {
    categoryId?: string;
    status?: CentreStatus;
    type?: CostCentreType;
    ownerUserId?: string;
    forPosting?: boolean;
  },
  customClient?: Sql,
): Promise<CostCentreRow[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) =>
    listCostCentresInTx(tx, scope, options),
  );
}

async function assertProfitCentreValidInTx(
  tx: Tx,
  companyId: string,
  profitCentreId: string | null | undefined,
): Promise<void> {
  if (!profitCentreId) return;
  const rows = await tx.execute<{ id: string; status: string }>(sql`
    SELECT id::text, status
    FROM profit_centre
    WHERE company_id = ${companyId}::uuid
      AND id = ${profitCentreId}::uuid
    LIMIT 1
  `);
  const pc = rows[0];
  if (!pc) {
    throw new CpcValidationError("Selected profit centre was not found.");
  }
  if (pc.status === "closed") {
    throw new CpcValidationError(
      "Closed profit centres cannot be assigned as default.",
    );
  }
}

export async function createCostCentreInTx(
  tx: Tx,
  scope: ReportScope,
  rawInput: CreateCostCentreInput,
): Promise<CostCentreRow> {
  const input = createCostCentreSchema.parse(rawInput);
  await assertCpcPermission(tx, scope, "cc.manage");
  await assertProfitCentreValidInTx(
    tx,
    scope.companyId,
    input.defaultProfitCentreId,
  );
  const primaryCat = await ensurePrimaryCategoryInTx(tx, scope.companyId);
  const categoryId = input.categoryId || primaryCat.id;

  let parentPath = "/";
  let depth = 1;
  let parentName: string | null = null;
  if (input.parentId) {
    const pRows = await tx.execute<{
      id: string;
      name: string;
      path: string;
      depth: number;
      category_id: string | null;
    }>(sql`
      SELECT id::text, name, path, depth, category_id::text
      FROM cost_centre
      WHERE company_id = ${scope.companyId}::uuid AND id = ${input.parentId}::uuid
      LIMIT 1
    `);
    const p = pRows[0];
    if (!p)
      throw new CpcValidationError(
        "Selected parent cost centre was not found.",
      );
    if (p.category_id && p.category_id !== categoryId) {
      throw new CpcValidationError(
        "Parent cost centre belongs to a different cost category.",
      );
    }
    if (p.depth >= 6) {
      throw new CpcValidationError(
        "Cost centre hierarchy cannot exceed depth 6.",
      );
    }
    parentPath = p.path || `/${p.id}/`;
    depth = p.depth + 1;
    parentName = p.name;
  }

  if (input.validFrom && input.validTo && input.validTo < input.validFrom) {
    throw new CpcValidationError(
      "Valid-to date cannot be earlier than valid-from date.",
    );
  }

  await tx.execute(sql`
    SELECT pg_advisory_xact_lock(
      hashtext(${scope.companyId} || ':cost_centre:' || ${input.parentId ?? "root"} || ':' || lower(btrim(${input.name})))
    )
  `);

  const dupSibling = await tx.execute<{ id: string }>(sql`
    SELECT id::text FROM cost_centre
    WHERE company_id = ${scope.companyId}::uuid
      AND category_id = ${categoryId}::uuid
      AND lower(btrim(name)) = lower(btrim(${input.name}))
      AND ${
        input.parentId
          ? sql`parent_id = ${input.parentId}::uuid`
          : sql`parent_id IS NULL`
      }
    LIMIT 1
  `);
  if (dupSibling[0]) {
    throw new CpcValidationError(
      parentName
        ? `${input.name.trim()} already exists under ${parentName}`
        : `${input.name.trim()} already exists at top level`,
    );
  }

  const existingCodesRows = await tx.execute<{ code: string }>(sql`
    SELECT code FROM cost_centre
    WHERE company_id = ${scope.companyId}::uuid
      AND category_id = ${categoryId}::uuid
      AND code IS NOT NULL
  `);
  const codeSet = new Set(existingCodesRows.map((r) => r.code.toLowerCase()));
  const code = (
    input.code?.trim() || suggestCode(input.name, codeSet)
  ).toUpperCase();
  if (codeSet.has(code.toLowerCase())) {
    throw new CpcValidationError(
      `Cost centre code "${code}" is already in use.`,
    );
  }

  const inserted = await tx.execute<{ id: string }>(sql`
    INSERT INTO cost_centre (
      company_id, category_id, parent_id, code, name, alias, parent_name, type,
      owner_user_id, default_profit_centre_id, valid_from, valid_to, status,
      path, depth, sort_order, budget_control_mode, notes
    ) VALUES (
      ${scope.companyId}::uuid,
      ${categoryId}::uuid,
      ${input.parentId ? sql`${input.parentId}::uuid` : sql`NULL`},
      ${code},
      ${input.name.trim()},
      ${input.alias?.trim() || null},
      ${parentName},
      ${input.type},
      ${input.ownerUserId ?? null},
      ${input.defaultProfitCentreId ? sql`${input.defaultProfitCentreId}::uuid` : sql`NULL`},
      ${input.validFrom ?? null},
      ${input.validTo ?? null},
      ${input.status},
      '',
      ${depth},
      ${input.sortOrder},
      ${input.budgetControlMode ?? null},
      ${input.notes ?? null}
    )
    RETURNING id::text
  `);
  const newId = inserted[0]!.id;
  const newPath = `${parentPath}${newId}/`;
  await tx.execute(sql`
    UPDATE cost_centre SET path = ${newPath} WHERE id = ${newId}::uuid
  `);

  await writeCpcAudit(tx, scope, {
    action: "create",
    entityType: "cost_centre",
    entityId: newId,
    changes: { after: { ...input, code, path: newPath, depth } },
  });

  const all = await listCostCentresInTx(tx, scope, { categoryId });
  return all.find((c) => c.id === newId)!;
}

export async function createCostCentre(
  scope: ReportScope,
  rawInput: CreateCostCentreInput,
  customClient?: Sql,
): Promise<CostCentreRow> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) =>
    createCostCentreInTx(tx, scope, rawInput),
  );
}

async function computeSubtreeMaxDepthOffset(
  tx: Tx,
  table: "cost_centre" | "profit_centre",
  companyId: string,
  nodeId: string,
  nodeDepth: number,
  nodePath: string,
): Promise<number> {
  const rows = await tx.execute<{ max_depth: number }>(
    table === "cost_centre"
      ? sql`SELECT COALESCE(MAX(depth), ${nodeDepth})::int AS max_depth FROM cost_centre WHERE company_id = ${companyId}::uuid AND path LIKE ${`${nodePath}%`}`
      : sql`SELECT COALESCE(MAX(depth), ${nodeDepth})::int AS max_depth FROM profit_centre WHERE company_id = ${companyId}::uuid AND path LIKE ${`${nodePath}%`}`,
  );
  return Math.max(0, (rows[0]?.max_depth ?? nodeDepth) - nodeDepth);
}

export async function updateCostCentreInTx(
  tx: Tx,
  scope: ReportScope,
  id: string,
  rawInput: UpdateCostCentreInput,
): Promise<CostCentreRow> {
  const input = updateCostCentreSchema.parse(rawInput);
  await assertCpcPermission(tx, scope, "cc.manage");
  const existingRows = await tx.execute<{
    id: string;
    category_id: string | null;
    parent_id: string | null;
    parent_name: string | null;
    code: string | null;
    name: string;
    alias: string | null;
    type: CostCentreType;
    owner_user_id: string | null;
    default_profit_centre_id: string | null;
    valid_from: string | null;
    valid_to: string | null;
    status: CentreStatus;
    path: string;
    depth: number;
    sort_order: number;
    budget_control_mode: string | null;
    notes: string | null;
  }>(sql`
    SELECT id::text, category_id::text, parent_id::text, parent_name, code, name, alias, type,
      owner_user_id, default_profit_centre_id::text, valid_from::text, valid_to::text,
      status, path, depth, sort_order, budget_control_mode, notes
    FROM cost_centre
    WHERE company_id = ${scope.companyId}::uuid AND id = ${id}::uuid
    LIMIT 1
  `);
  const current = existingRows[0];
  if (!current) throw new CpcValidationError("Cost centre not found.");

  const nextParentId =
    input.parentId !== undefined ? input.parentId : current.parent_id;
  const nextName = input.name !== undefined ? input.name.trim() : current.name;
  const nextCode =
    input.code !== undefined && input.code
      ? input.code.trim().toUpperCase()
      : current.code;
  const nextValidFrom =
    input.validFrom !== undefined ? input.validFrom : current.valid_from;
  const nextValidTo =
    input.validTo !== undefined ? input.validTo : current.valid_to;
  if (nextValidFrom && nextValidTo && nextValidTo < nextValidFrom) {
    throw new CpcValidationError(
      "Valid-to date cannot be earlier than valid-from date.",
    );
  }

  let nextPath = current.path;
  let nextDepth = current.depth;
  let nextParentName: string | null =
    nextParentId === current.parent_id ? current.parent_name : null;

  if (nextParentId !== current.parent_id) {
    if (nextParentId === id) {
      throw new CpcValidationError(
        "A cost centre cannot be its own parent (cycle detected).",
      );
    }
    let parentPath = "/";
    let parentDepth = 0;
    if (nextParentId) {
      const pRows = await tx.execute<{
        id: string;
        name: string;
        path: string;
        depth: number;
        category_id: string | null;
      }>(sql`
        SELECT id::text, name, path, depth, category_id::text FROM cost_centre
        WHERE company_id = ${scope.companyId}::uuid AND id = ${nextParentId}::uuid
        LIMIT 1
      `);
      const p = pRows[0];
      if (!p)
        throw new CpcValidationError("Target parent cost centre not found.");
      if (
        p.category_id &&
        current.category_id &&
        p.category_id !== current.category_id
      ) {
        throw new CpcValidationError(
          "Parent cost centre belongs to a different cost category.",
        );
      }
      if (p.path.includes(`/${id}/`)) {
        throw new CpcValidationError(
          "Cannot move a cost centre under one of its descendants (cycle detected).",
        );
      }
      parentPath = p.path;
      parentDepth = p.depth;
      nextParentName = p.name;
    }
    const subtreeOffset = await computeSubtreeMaxDepthOffset(
      tx,
      "cost_centre",
      scope.companyId,
      id,
      current.depth,
      current.path,
    );
    if (parentDepth + 1 + subtreeOffset > 6) {
      throw new CpcValidationError(
        "Move would exceed maximum cost centre hierarchy depth of 6.",
      );
    }
    nextDepth = parentDepth + 1;
    nextPath = `${parentPath}${id}/`;
    const depthDelta = nextDepth - current.depth;
    const oldPath = current.path;

    // Update descendant paths & depths
    if (oldPath) {
      const descRows = await tx.execute<{
        id: string;
        path: string;
        depth: number;
      }>(sql`
        SELECT id::text, path, depth FROM cost_centre
        WHERE company_id = ${scope.companyId}::uuid
          AND path LIKE ${`${oldPath}%`}
          AND id <> ${id}::uuid
      `);
      for (const d of descRows) {
        const updatedDescPath = nextPath + d.path.slice(oldPath.length);
        await tx.execute(sql`
          UPDATE cost_centre
          SET path = ${updatedDescPath}, depth = ${d.depth + depthDelta}, updated_at = NOW()
          WHERE company_id = ${scope.companyId}::uuid AND id = ${d.id}::uuid
        `);
      }
    }
  }

  // Sibling uniqueness check
  await tx.execute(sql`
    SELECT pg_advisory_xact_lock(
      hashtext(${scope.companyId} || ':cost_centre:' || ${nextParentId ?? "root"} || ':' || lower(btrim(${nextName})))
    )
  `);

  const dupSibling = await tx.execute<{ id: string }>(sql`
    SELECT id::text FROM cost_centre
    WHERE company_id = ${scope.companyId}::uuid
      AND id <> ${id}::uuid
      AND category_id IS NOT DISTINCT FROM ${current.category_id ? sql`${current.category_id}::uuid` : sql`NULL`}
      AND lower(btrim(name)) = lower(btrim(${nextName}))
      AND ${
        nextParentId
          ? sql`parent_id = ${nextParentId}::uuid`
          : sql`parent_id IS NULL`
      }
    LIMIT 1
  `);
  if (dupSibling[0]) {
    throw new CpcValidationError(
      `${nextName} already exists under this parent.`,
    );
  }

  if (nextCode) {
    const dupCode = await tx.execute<{ id: string }>(sql`
      SELECT id::text FROM cost_centre
      WHERE company_id = ${scope.companyId}::uuid
        AND id <> ${id}::uuid
        AND category_id IS NOT DISTINCT FROM ${current.category_id ? sql`${current.category_id}::uuid` : sql`NULL`}
        AND lower(code) = lower(${nextCode})
      LIMIT 1
    `);
    if (dupCode[0]) {
      throw new CpcValidationError(
        `Code "${nextCode}" is already used by another cost centre.`,
      );
    }
  }

  const nextPcId =
    input.defaultProfitCentreId !== undefined
      ? input.defaultProfitCentreId
      : current.default_profit_centre_id;
  if (input.defaultProfitCentreId !== undefined && nextPcId) {
    await assertProfitCentreValidInTx(tx, scope.companyId, nextPcId);
  }

  await tx.execute(sql`
    UPDATE cost_centre
    SET
      parent_id = ${nextParentId ? sql`${nextParentId}::uuid` : sql`NULL`},
      parent_name = ${nextParentId ? nextParentName : null},
      code = ${nextCode},
      name = ${nextName},
      alias = ${input.alias !== undefined ? input.alias?.trim() || null : current.alias},
      type = ${input.type ?? current.type},
      owner_user_id = ${input.ownerUserId !== undefined ? input.ownerUserId : current.owner_user_id},
      default_profit_centre_id = ${nextPcId ? sql`${nextPcId}::uuid` : sql`NULL`},
      valid_from = ${nextValidFrom},
      valid_to = ${nextValidTo},
      status = ${input.status ?? current.status},
      path = ${nextPath},
      depth = ${nextDepth},
      sort_order = ${input.sortOrder ?? current.sort_order},
      budget_control_mode = ${input.budgetControlMode !== undefined ? input.budgetControlMode : current.budget_control_mode},
      notes = ${input.notes !== undefined ? input.notes : current.notes},
      updated_at = NOW()
    WHERE company_id = ${scope.companyId}::uuid AND id = ${id}::uuid
  `);

  await writeCpcAudit(tx, scope, {
    action: "update",
    entityType: "cost_centre",
    entityId: id,
    changes: { before: current, after: input },
  });

  const all = await listCostCentresInTx(tx, scope);
  return all.find((c) => c.id === id)!;
}

export async function updateCostCentre(
  scope: ReportScope,
  id: string,
  rawInput: UpdateCostCentreInput,
  customClient?: Sql,
): Promise<CostCentreRow> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) =>
    updateCostCentreInTx(tx, scope, id, rawInput),
  );
}

export async function getCentreImpactPreviewInTx(
  tx: Tx,
  scope: ReportScope,
  dimension: "cost_centre" | "profit_centre",
  centreId: string,
): Promise<CentreImpactPreview> {
  const existsRows = await tx.execute<{ id: string }>(
    dimension === "cost_centre"
      ? sql`SELECT id::text FROM cost_centre WHERE company_id = ${scope.companyId}::uuid AND id = ${centreId}::uuid LIMIT 1`
      : sql`SELECT id::text FROM profit_centre WHERE company_id = ${scope.companyId}::uuid AND id = ${centreId}::uuid LIMIT 1`,
  );
  if (!existsRows[0]) {
    throw new CpcValidationError(
      dimension === "cost_centre"
        ? "Cost centre not found."
        : "Profit centre not found.",
      "NOT_FOUND",
    );
  }

  const childRows = await tx.execute<{ cnt: number }>(
    dimension === "cost_centre"
      ? sql`SELECT COUNT(*)::int AS cnt FROM cost_centre WHERE company_id = ${scope.companyId}::uuid AND parent_id = ${centreId}::uuid`
      : sql`SELECT COUNT(*)::int AS cnt FROM profit_centre WHERE company_id = ${scope.companyId}::uuid AND parent_id = ${centreId}::uuid`,
  );
  const childCount = childRows[0]?.cnt ?? 0;

  const draftRows = await tx.execute<{ cnt: number }>(
    dimension === "cost_centre"
      ? sql`
          SELECT COUNT(DISTINCT v.id)::int AS cnt
          FROM voucher v
          LEFT JOIN cost_centre_allocation cca ON cca.voucher_id = v.id AND cca.company_id = v.company_id
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status = 'draft'
            AND (v.default_cost_centre_id = ${centreId}::uuid OR cca.cost_centre_id = ${centreId}::uuid)
        `
      : sql`
          SELECT COUNT(DISTINCT v.id)::int AS cnt
          FROM voucher v
          LEFT JOIN voucher_line vl ON vl.voucher_id = v.id AND vl.company_id = v.company_id
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status = 'draft'
            AND (v.default_profit_centre_id = ${centreId}::uuid OR vl.profit_centre_id = ${centreId}::uuid)
        `,
  );
  const draftVoucherCount = draftRows[0]?.cnt ?? 0;

  const postedRows = await tx.execute<{ cnt: number }>(
    dimension === "cost_centre"
      ? sql`
          SELECT COUNT(DISTINCT v.id)::int AS cnt
          FROM voucher v
          LEFT JOIN cost_centre_allocation cca ON cca.voucher_id = v.id AND cca.company_id = v.company_id
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status <> 'draft'
            AND (v.default_cost_centre_id = ${centreId}::uuid OR cca.cost_centre_id = ${centreId}::uuid)
        `
      : sql`
          SELECT COUNT(DISTINCT v.id)::int AS cnt
          FROM voucher v
          LEFT JOIN voucher_line vl ON vl.voucher_id = v.id AND vl.company_id = v.company_id
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status <> 'draft'
            AND (v.default_profit_centre_id = ${centreId}::uuid OR vl.profit_centre_id = ${centreId}::uuid)
        `,
  );
  const postedVoucherCount = postedRows[0]?.cnt ?? 0;

  const poRows = await tx.execute<{ open_cnt: number; all_cnt: number }>(
    dimension === "cost_centre"
      ? sql`
          SELECT
            COUNT(DISTINCT CASE WHEN po.status NOT IN ('cancelled', 'closed', 'fully_billed') THEN po.id END)::int AS open_cnt,
            COUNT(DISTINCT po.id)::int AS all_cnt
          FROM purchase_order po
          LEFT JOIN purchase_order_line pol ON pol.purchase_order_id = po.id
          WHERE po.company_id = ${scope.companyId}::uuid
            AND (po.cost_centre_id = ${centreId}::uuid OR pol.cost_centre_id = ${centreId}::uuid)
        `
      : sql`
          SELECT
            COUNT(DISTINCT CASE WHEN po.status NOT IN ('cancelled', 'closed', 'fully_billed') THEN po.id END)::int AS open_cnt,
            COUNT(DISTINCT po.id)::int AS all_cnt
          FROM purchase_order po
          LEFT JOIN purchase_order_line pol ON pol.purchase_order_id = po.id
          WHERE po.company_id = ${scope.companyId}::uuid
            AND (po.profit_centre_id = ${centreId}::uuid OR pol.profit_centre_id = ${centreId}::uuid)
        `,
  );
  const openPoCount = poRows[0]?.open_cnt ?? 0;
  const allPoCount = poRows[0]?.all_cnt ?? 0;

  const budgetRows = await tx.execute<{ cnt: number }>(sql`
    SELECT COUNT(*)::int AS cnt FROM budget_line
    WHERE company_id = ${scope.companyId}::uuid AND dimension_id = ${centreId}::uuid
  `);
  const budgetLineCount = budgetRows[0]?.cnt ?? 0;

  // Additional references that prevent safe hard deletion (reclassifications, GRNs, SOs, cycles/templates, SKFs)
  const extraRows = await tx.execute<{ cnt: number }>(
    dimension === "cost_centre"
      ? sql`
          SELECT (
            (SELECT COUNT(*)::int FROM cost_reclassification WHERE company_id = ${scope.companyId}::uuid AND (from_cost_centre_id = ${centreId}::uuid OR to_cost_centre_id = ${centreId}::uuid)) +
            (SELECT COUNT(*)::int FROM goods_receipt_note WHERE company_id = ${scope.companyId}::uuid AND cost_centre_id = ${centreId}::uuid) +
            (SELECT COUNT(*)::int FROM grn_line WHERE company_id = ${scope.companyId}::uuid AND cost_centre_id = ${centreId}::uuid) +
            (SELECT COUNT(*)::int FROM sales_order WHERE company_id = ${scope.companyId}::uuid AND cost_centre_id = ${centreId}::uuid) +
            (SELECT COUNT(*)::int FROM sales_order_line WHERE company_id = ${scope.companyId}::uuid AND cost_centre_id = ${centreId}::uuid) +
            (SELECT COUNT(*)::int FROM statistical_key_value WHERE company_id = ${scope.companyId}::uuid AND cost_centre_id = ${centreId}::uuid) +
            (SELECT COUNT(*)::int FROM allocation_template WHERE company_id = ${scope.companyId}::uuid AND rows::text LIKE ${`%${centreId}%`}) +
            (SELECT COUNT(*)::int FROM allocation_cycle WHERE company_id = ${scope.companyId}::uuid AND (sender_cost_centre_ids::text LIKE ${`%${centreId}%`} OR receivers::text LIKE ${`%${centreId}%`}))
          )::int AS cnt
        `
      : sql`
          SELECT (
            (SELECT COUNT(*)::int FROM goods_receipt_note WHERE company_id = ${scope.companyId}::uuid AND profit_centre_id = ${centreId}::uuid) +
            (SELECT COUNT(*)::int FROM grn_line WHERE company_id = ${scope.companyId}::uuid AND profit_centre_id = ${centreId}::uuid) +
            (SELECT COUNT(*)::int FROM sales_order WHERE company_id = ${scope.companyId}::uuid AND profit_centre_id = ${centreId}::uuid) +
            (SELECT COUNT(*)::int FROM sales_order_line WHERE company_id = ${scope.companyId}::uuid AND profit_centre_id = ${centreId}::uuid) +
            (SELECT COUNT(*)::int FROM cost_centre WHERE company_id = ${scope.companyId}::uuid AND default_profit_centre_id = ${centreId}::uuid)
          )::int AS cnt
        `,
  );
  const otherReferenceCount =
    (extraRows[0]?.cnt ?? 0) + Math.max(0, allPoCount - openPoCount);

  const canHardDelete =
    childCount === 0 &&
    draftVoucherCount === 0 &&
    postedVoucherCount === 0 &&
    allPoCount === 0 &&
    budgetLineCount === 0 &&
    otherReferenceCount === 0;

  const parts: string[] = [];
  if (draftVoucherCount > 0) parts.push(`${draftVoucherCount} draft vouchers`);
  if (postedVoucherCount > 0)
    parts.push(`${postedVoucherCount} posted vouchers`);
  if (openPoCount > 0) parts.push(`${openPoCount} open POs`);
  if (budgetLineCount > 0) parts.push(`${budgetLineCount} budget lines`);
  if (childCount > 0) parts.push(`${childCount} sub-centres`);
  if (otherReferenceCount > 0)
    parts.push(
      `${otherReferenceCount} linked records (GRNs/SOs/cycles/defaults)`,
    );

  return {
    centreId,
    draftVoucherCount,
    postedVoucherCount,
    openPoCount,
    budgetLineCount,
    childCount,
    otherReferenceCount,
    canHardDelete,
    summary:
      parts.length > 0
        ? `${parts.join(", ")} use this centre.`
        : "Not referenced by any vouchers, POs, or budgets.",
  };
}

export async function getCentreImpactPreview(
  scope: ReportScope,
  dimension: "cost_centre" | "profit_centre",
  centreId: string,
  customClient?: Sql,
): Promise<CentreImpactPreview> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) =>
    getCentreImpactPreviewInTx(tx, scope, dimension, centreId),
  );
}

export async function deleteOrArchiveCostCentre(
  scope: ReportScope,
  id: string,
  customClient?: Sql,
): Promise<{ mode: "deleted" | "archived"; impact: CentreImpactPreview }> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const impact = await getCentreImpactPreviewInTx(
      tx,
      scope,
      "cost_centre",
      id,
    );
    if (impact.childCount > 0) {
      throw new CpcValidationError("Move or delete child cost centres first.");
    }
    if (impact.canHardDelete) {
      await tx.execute(sql`
        DELETE FROM cost_centre
        WHERE company_id = ${scope.companyId}::uuid AND id = ${id}::uuid
      `);
      await writeCpcAudit(tx, scope, {
        action: "delete",
        entityType: "cost_centre",
        entityId: id,
        changes: { impact },
      });
      return { mode: "deleted", impact };
    }
    await tx.execute(sql`
      UPDATE cost_centre
      SET status = 'closed', valid_to = COALESCE(valid_to, CURRENT_DATE), updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid AND id = ${id}::uuid
    `);
    await writeCpcAudit(tx, scope, {
      action: "archive",
      entityType: "cost_centre",
      entityId: id,
      changes: { status: "closed", impact },
    });
    return { mode: "archived", impact };
  });
}

export async function bulkUpdateCostCentres(
  scope: ReportScope,
  input: {
    ids: string[];
    action: "block" | "close" | "activate" | "move";
    targetParentId?: string | null;
  },
  customClient?: Sql,
): Promise<{ updated: number }> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    let updated = 0;
    for (const id of input.ids) {
      if (input.action === "move") {
        await updateCostCentreInTx(tx, scope, id, {
          parentId: input.targetParentId ?? null,
        });
      } else {
        const status: CentreStatus =
          input.action === "block"
            ? "blocked"
            : input.action === "close"
              ? "closed"
              : "active";
        await updateCostCentreInTx(tx, scope, id, { status });
      }
      updated++;
    }
    return { updated };
  });
}

// ── Profit Centres & Segments CRUD ───────────────────────────────────────

export async function listReportingSegments(
  scope: ReportScope,
  customClient?: Sql,
): Promise<ReportingSegmentRow[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      id: string;
      code: string;
      name: string;
      description: string | null;
      active: boolean;
      sort_order: number;
    }>(sql`
      SELECT id::text, code, name, description, active, sort_order
      FROM reporting_segment
      WHERE company_id = ${scope.companyId}::uuid
      ORDER BY sort_order ASC, name ASC
    `);
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description,
      active: r.active,
      sortOrder: r.sort_order,
    }));
  });
}

export async function listProfitCentresInTx(
  tx: Tx,
  scope: ReportScope,
  options?: {
    status?: CentreStatus;
    ownerUserId?: string;
    forPosting?: boolean;
  },
): Promise<ProfitCentreRow[]> {
  await ensureUnassignedPcInTx(tx, scope.companyId);
  const access = await getUserAllowedCentreScope(
    tx,
    scope.companyId,
    scope.userId,
    "profit_centre",
    options?.forPosting ? "post" : "view",
  );

  const rows = await tx.execute<{
    id: string;
    parent_id: string | null;
    code: string;
    name: string;
    segment_id: string | null;
    segment_name: string | null;
    owner_user_id: string | null;
    owner_user_name: string | null;
    owner_user_email: string | null;
    gstin: string | null;
    godown_id: string | null;
    godown_name: string | null;
    valid_from: string | null;
    valid_to: string | null;
    status: CentreStatus;
    is_system: boolean;
    path: string;
    depth: number;
    sort_order: number;
    budget_control_mode: string | null;
    notes: string | null;
  }>(sql`
    SELECT
      pc.id::text,
      pc.parent_id::text,
      pc.code,
      pc.name,
      pc.segment_id::text,
      rs.name AS segment_name,
      pc.owner_user_id,
      u.name AS owner_user_name,
      u.email AS owner_user_email,
      pc.gstin,
      pc.godown_id::text,
      g.name AS godown_name,
      pc.valid_from::text,
      pc.valid_to::text,
      pc.status,
      pc.is_system,
      pc.path,
      pc.depth,
      pc.sort_order,
      pc.budget_control_mode,
      pc.notes
    FROM profit_centre pc
    LEFT JOIN reporting_segment rs ON rs.id = pc.segment_id AND rs.company_id = pc.company_id
    LEFT JOIN godown g ON g.id = pc.godown_id AND g.company_id = pc.company_id
    LEFT JOIN "user" u ON u.id = pc.owner_user_id
    WHERE pc.company_id = ${scope.companyId}::uuid
      ${options?.status ? sql`AND pc.status = ${options.status}` : sql``}
      ${options?.ownerUserId ? sql`AND pc.owner_user_id = ${options.ownerUserId}` : sql``}
    ORDER BY pc.is_system ASC, pc.sort_order ASC, pc.name ASC
  `);

  const filteredRows = access.restricted
    ? rows.filter((r) => access.allowedIds.has(r.id) || r.is_system)
    : rows;

  const monthStart = `${scope.period.to.slice(0, 7)}-01`;
  const mtdEnd = scope.period.to;

  const mtdRows = await tx.execute<{
    profit_centre_id: string;
    net_paise: string;
    txn_count: number;
    rev_paise: string;
    exp_paise: string;
  }>(sql`
    SELECT
      vl.profit_centre_id::text,
      COALESCE(SUM(CASE WHEN v.date >= ${monthStart}::date THEN ROUND((vl.credit - vl.debit) * 100) ELSE 0 END), 0)::text AS net_paise,
      COUNT(DISTINCT v.id)::int AS txn_count,
      COALESCE(SUM(CASE WHEN g.nature = 'income' THEN ROUND((vl.credit - vl.debit) * 100) ELSE 0 END), 0)::text AS rev_paise,
      COALESCE(SUM(CASE WHEN g.nature = 'expense' THEN ROUND((vl.debit - vl.credit) * 100) ELSE 0 END), 0)::text AS exp_paise
    FROM voucher_line vl
    JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
    JOIN account a ON a.id = vl.account_id
    JOIN account_group g ON g.id = a.account_group_id
    WHERE vl.company_id = ${scope.companyId}::uuid
      AND vl.profit_centre_id IS NOT NULL
      AND v.status IN ('posted', 'reversed', 'amended')
      AND g.nature IN ('income', 'expense')
      AND v.date >= ${scope.period.from}::date
      AND v.date <= ${mtdEnd}::date
    GROUP BY vl.profit_centre_id
  `);
  const mtdMap = new Map(
    mtdRows.map((r) => [r.profit_centre_id, toInt(r.net_paise)]),
  );
  const pcStatsMap = new Map(
    mtdRows.map((r) => [
      r.profit_centre_id,
      {
        txnCount: r.txn_count,
        revPaise: toInt(r.rev_paise),
        expPaise: toInt(r.exp_paise),
      },
    ]),
  );

  const [usedRows, budgetRows, linkedCcRows] = await Promise.all([
    tx.execute<{ id: string }>(sql`
      SELECT DISTINCT profit_centre_id::text AS id
      FROM voucher_line
      WHERE company_id = ${scope.companyId}::uuid AND profit_centre_id IS NOT NULL
    `),
    tx.execute<{ dimension_id: string; total_paise: string }>(sql`
      SELECT
        bl.dimension_id::text,
        COALESCE(SUM(bl.total_paise), 0)::text AS total_paise
      FROM budget_line bl
      JOIN budget b ON b.id = bl.budget_id AND b.company_id = bl.company_id
      WHERE bl.company_id = ${scope.companyId}::uuid
        AND b.dimension = 'profit_centre'
        AND b.status IN ('approved', 'locked')
      GROUP BY bl.dimension_id
    `),
    tx.execute<{ pc_id: string; cnt: number }>(sql`
      SELECT default_profit_centre_id::text AS pc_id, COUNT(*)::int AS cnt
      FROM cost_centre
      WHERE company_id = ${scope.companyId}::uuid
        AND default_profit_centre_id IS NOT NULL
      GROUP BY default_profit_centre_id
    `),
  ]);
  const usedSet = new Set(usedRows.map((r) => r.id));
  const budgetMap = new Map(
    budgetRows.map((r) => [r.dimension_id, toInt(r.total_paise)]),
  );
  const linkedCcMap = new Map(linkedCcRows.map((r) => [r.pc_id, r.cnt]));

  const pathLabels = buildFullPathLabels(
    rows.map((r) => ({ id: r.id, parentId: r.parent_id, name: r.name })),
  );

  return filteredRows.map((r) => {
    const stats = pcStatsMap.get(r.id);
    const revPaise = stats?.revPaise ?? 0;
    const expPaise = stats?.expPaise ?? 0;
    const budgetPaise = budgetMap.get(r.id) ?? 0;
    const usedPct =
      budgetPaise > 0
        ? parseInt(
            formatFixed(D(expPaise).div(budgetPaise).times(1000), 0),
            10,
          ) / 10
        : null;
    return {
      id: r.id,
      parentId: r.parent_id,
      code: r.code,
      name: r.name,
      segmentId: r.segment_id,
      segmentName: r.segment_name,
      ownerUserId: r.owner_user_id,
      ownerUserName: r.owner_user_name ?? r.owner_user_email ?? null,
      ownerUserEmail: r.owner_user_email ?? null,
      gstin: r.gstin,
      godownId: r.godown_id,
      godownName: r.godown_name,
      validFrom: r.valid_from as IsoDate | null,
      validTo: r.valid_to as IsoDate | null,
      status: r.status,
      isSystem: r.is_system,
      path: r.path,
      fullPathLabel: pathLabels.get(r.id) ?? r.name,
      depth: r.depth,
      sortOrder: r.sort_order,
      budgetControlMode:
        (r.budget_control_mode as ProfitCentreRow["budgetControlMode"]) ?? null,
      notes: r.notes,
      mtdActual: paiseToMoney(mtdMap.get(r.id) ?? 0),
      budgetAmount: paiseToMoney(budgetPaise),
      budgetUsedPct: usedPct,
      isUsed: usedSet.has(r.id) || r.is_system,
      transactionCount: stats?.txnCount ?? 0,
      periodRevenue: paiseToMoney(revPaise),
      periodExpense: paiseToMoney(expPaise),
      netMargin: paiseToMoney(revPaise - expPaise),
      linkedCostCentreCount: linkedCcMap.get(r.id) ?? 0,
    };
  });
}

export async function listProfitCentres(
  scope: ReportScope,
  options?: {
    status?: CentreStatus;
    ownerUserId?: string;
    forPosting?: boolean;
  },
  customClient?: Sql,
): Promise<ProfitCentreRow[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) =>
    listProfitCentresInTx(tx, scope, options),
  );
}

export async function createProfitCentreInTx(
  tx: Tx,
  scope: ReportScope,
  rawInput: CreateProfitCentreInput,
): Promise<ProfitCentreRow> {
  const input = createProfitCentreSchema.parse(rawInput);
  await assertCpcPermission(tx, scope, "pc.manage");
  if (input.validFrom && input.validTo && input.validTo < input.validFrom) {
    throw new CpcValidationError(
      "Valid-to date cannot be earlier than valid-from date.",
    );
  }
  let parentPath = "/";
  let depth = 1;
  let parentName: string | null = null;
  if (input.parentId) {
    const pRows = await tx.execute<{
      id: string;
      name: string;
      path: string;
      depth: number;
      is_system: boolean;
    }>(sql`
      SELECT id::text, name, path, depth, is_system FROM profit_centre
      WHERE company_id = ${scope.companyId}::uuid AND id = ${input.parentId}::uuid
      LIMIT 1
    `);
    const p = pRows[0];
    if (!p) throw new CpcValidationError("Parent profit centre not found.");
    if (p.is_system)
      throw new CpcValidationError('Cannot nest under system "Unassigned".');
    if (p.depth >= 6)
      throw new CpcValidationError(
        "Profit centre hierarchy cannot exceed depth 6.",
      );
    parentPath = p.path || `/${p.id}/`;
    depth = p.depth + 1;
    parentName = p.name;
  }

  await tx.execute(sql`
    SELECT pg_advisory_xact_lock(
      hashtext(${scope.companyId} || ':profit_centre:' || ${input.parentId ?? "root"} || ':' || lower(btrim(${input.name})))
    )
  `);

  const dupSibling = await tx.execute<{ id: string }>(sql`
    SELECT id::text FROM profit_centre
    WHERE company_id = ${scope.companyId}::uuid
      AND lower(btrim(name)) = lower(btrim(${input.name}))
      AND ${
        input.parentId
          ? sql`parent_id = ${input.parentId}::uuid`
          : sql`parent_id IS NULL`
      }
    LIMIT 1
  `);
  if (dupSibling[0]) {
    throw new CpcValidationError(
      parentName
        ? `${input.name.trim()} already exists under ${parentName}`
        : `${input.name.trim()} already exists.`,
    );
  }

  const codesRows = await tx.execute<{ code: string }>(sql`
    SELECT code FROM profit_centre WHERE company_id = ${scope.companyId}::uuid
  `);
  const codeSet = new Set(codesRows.map((r) => r.code.toLowerCase()));
  const code = (
    input.code?.trim() || suggestCode(input.name, codeSet)
  ).toUpperCase();
  if (codeSet.has(code.toLowerCase())) {
    throw new CpcValidationError(
      `Profit centre code "${code}" is already in use.`,
    );
  }

  const inserted = await tx.execute<{ id: string }>(sql`
    INSERT INTO profit_centre (
      company_id, parent_id, code, name, segment_id, owner_user_id,
      gstin, godown_id, valid_from, valid_to, status, is_system,
      path, depth, sort_order, budget_control_mode, notes
    ) VALUES (
      ${scope.companyId}::uuid,
      ${input.parentId ? sql`${input.parentId}::uuid` : sql`NULL`},
      ${code},
      ${input.name.trim()},
      ${input.segmentId ? sql`${input.segmentId}::uuid` : sql`NULL`},
      ${input.ownerUserId ?? null},
      ${input.gstin?.trim().toUpperCase() || null},
      ${input.godownId ? sql`${input.godownId}::uuid` : sql`NULL`},
      ${input.validFrom ?? null},
      ${input.validTo ?? null},
      ${input.status},
      false,
      '',
      ${depth},
      ${input.sortOrder},
      ${input.budgetControlMode ?? null},
      ${input.notes ?? null}
    )
    RETURNING id::text
  `);
  const newId = inserted[0]!.id;
  const newPath = `${parentPath}${newId}/`;
  await tx.execute(sql`
    UPDATE profit_centre SET path = ${newPath} WHERE id = ${newId}::uuid
  `);

  await writeCpcAudit(tx, scope, {
    action: "create",
    entityType: "profit_centre",
    entityId: newId,
    changes: { after: { ...input, code, path: newPath, depth } },
  });

  const all = await listProfitCentresInTx(tx, scope);
  return all.find((p) => p.id === newId)!;
}

export async function createProfitCentre(
  scope: ReportScope,
  rawInput: CreateProfitCentreInput,
  customClient?: Sql,
): Promise<ProfitCentreRow> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) =>
    createProfitCentreInTx(tx, scope, rawInput),
  );
}

export async function updateProfitCentreInTx(
  tx: Tx,
  scope: ReportScope,
  id: string,
  rawInput: UpdateProfitCentreInput,
): Promise<ProfitCentreRow> {
  const input = updateProfitCentreSchema.parse(rawInput);
  await assertCpcPermission(tx, scope, "pc.manage");
  const rows = await tx.execute<{
    id: string;
    parent_id: string | null;
    code: string;
    name: string;
    segment_id: string | null;
    owner_user_id: string | null;
    gstin: string | null;
    godown_id: string | null;
    valid_from: string | null;
    valid_to: string | null;
    status: CentreStatus;
    is_system: boolean;
    path: string;
    depth: number;
    sort_order: number;
    budget_control_mode: string | null;
    notes: string | null;
  }>(sql`
    SELECT id::text, parent_id::text, code, name, segment_id::text, owner_user_id,
      gstin, godown_id::text, valid_from::text, valid_to::text, status, is_system,
      path, depth, sort_order, budget_control_mode, notes
    FROM profit_centre
    WHERE company_id = ${scope.companyId}::uuid AND id = ${id}::uuid
    LIMIT 1
  `);
  const cur = rows[0];
  if (!cur) throw new CpcValidationError("Profit centre not found.");
  if (cur.is_system) {
    throw new CpcValidationError(
      'System profit centre "Unassigned" cannot be modified.',
    );
  }

  const nextParentId =
    input.parentId !== undefined ? input.parentId : cur.parent_id;
  const nextName = input.name !== undefined ? input.name.trim() : cur.name;
  const nextCode =
    input.code !== undefined && input.code !== null && input.code.trim()
      ? input.code.trim().toUpperCase()
      : cur.code;
  const nextValidFrom =
    input.validFrom !== undefined ? input.validFrom : cur.valid_from;
  const nextValidTo =
    input.validTo !== undefined ? input.validTo : cur.valid_to;
  if (nextValidFrom && nextValidTo && nextValidTo < nextValidFrom) {
    throw new CpcValidationError(
      "Valid-to date cannot be earlier than valid-from date.",
    );
  }

  let nextPath = cur.path;
  let nextDepth = cur.depth;

  if (nextParentId !== cur.parent_id) {
    if (nextParentId === id) {
      throw new CpcValidationError("A profit centre cannot be its own parent.");
    }
    let parentPath = "/";
    let parentDepth = 0;
    if (nextParentId) {
      const pRows = await tx.execute<{
        path: string;
        depth: number;
        is_system: boolean;
      }>(sql`
        SELECT path, depth, is_system FROM profit_centre
        WHERE company_id = ${scope.companyId}::uuid AND id = ${nextParentId}::uuid
        LIMIT 1
      `);
      const p = pRows[0];
      if (!p)
        throw new CpcValidationError("Target parent profit centre not found.");
      if (p.is_system)
        throw new CpcValidationError('Cannot nest under "Unassigned".');
      if (p.path.includes(`/${id}/`)) {
        throw new CpcValidationError(
          "Cannot move a profit centre under its descendant (cycle detected).",
        );
      }
      parentPath = p.path;
      parentDepth = p.depth;
    }
    const subOffset = await computeSubtreeMaxDepthOffset(
      tx,
      "profit_centre",
      scope.companyId,
      id,
      cur.depth,
      cur.path,
    );
    if (parentDepth + 1 + subOffset > 6) {
      throw new CpcValidationError("Move would exceed maximum depth of 6.");
    }
    nextDepth = parentDepth + 1;
    nextPath = `${parentPath}${id}/`;
    const delta = nextDepth - cur.depth;
    const descRows = await tx.execute<{
      id: string;
      path: string;
      depth: number;
    }>(sql`
      SELECT id::text, path, depth FROM profit_centre
      WHERE company_id = ${scope.companyId}::uuid
        AND path LIKE ${`${cur.path}%`}
        AND id <> ${id}::uuid
    `);
    for (const d of descRows) {
      await tx.execute(sql`
        UPDATE profit_centre
        SET path = ${nextPath + d.path.slice(cur.path.length)}, depth = ${d.depth + delta}, updated_at = NOW()
        WHERE company_id = ${scope.companyId}::uuid AND id = ${d.id}::uuid
      `);
    }
  }

  await tx.execute(sql`
    SELECT pg_advisory_xact_lock(
      hashtext(${scope.companyId} || ':profit_centre:' || ${nextParentId ?? "root"} || ':' || lower(btrim(${nextName})))
    )
  `);

  const dupSibling = await tx.execute<{ id: string }>(sql`
    SELECT id::text FROM profit_centre
    WHERE company_id = ${scope.companyId}::uuid
      AND id <> ${id}::uuid
      AND lower(btrim(name)) = lower(btrim(${nextName}))
      AND ${
        nextParentId
          ? sql`parent_id = ${nextParentId}::uuid`
          : sql`parent_id IS NULL`
      }
    LIMIT 1
  `);
  if (dupSibling[0]) {
    throw new CpcValidationError(
      `${nextName} already exists under this parent.`,
    );
  }

  const dupCode = await tx.execute<{ id: string }>(sql`
    SELECT id::text FROM profit_centre
    WHERE company_id = ${scope.companyId}::uuid
      AND id <> ${id}::uuid
      AND lower(code) = lower(${nextCode})
    LIMIT 1
  `);
  if (dupCode[0]) {
    throw new CpcValidationError(
      `Profit centre code "${nextCode}" is already in use.`,
    );
  }

  const nextSegmentId =
    input.segmentId !== undefined ? input.segmentId : cur.segment_id;
  const nextGodownId =
    input.godownId !== undefined ? input.godownId : cur.godown_id;

  await tx.execute(sql`
    UPDATE profit_centre
    SET
      parent_id = ${nextParentId ? sql`${nextParentId}::uuid` : sql`NULL`},
      code = ${nextCode},
      name = ${nextName},
      segment_id = ${nextSegmentId ? sql`${nextSegmentId}::uuid` : sql`NULL`},
      owner_user_id = ${input.ownerUserId !== undefined ? input.ownerUserId : cur.owner_user_id},
      gstin = ${input.gstin !== undefined ? input.gstin?.trim().toUpperCase() || null : cur.gstin},
      godown_id = ${nextGodownId ? sql`${nextGodownId}::uuid` : sql`NULL`},
      valid_from = ${nextValidFrom},
      valid_to = ${nextValidTo},
      status = ${input.status ?? cur.status},
      path = ${nextPath},
      depth = ${nextDepth},
      sort_order = ${input.sortOrder ?? cur.sort_order},
      budget_control_mode = ${input.budgetControlMode !== undefined ? input.budgetControlMode : cur.budget_control_mode},
      notes = ${input.notes !== undefined ? input.notes : cur.notes},
      updated_at = NOW()
    WHERE company_id = ${scope.companyId}::uuid AND id = ${id}::uuid
  `);

  await writeCpcAudit(tx, scope, {
    action: "update",
    entityType: "profit_centre",
    entityId: id,
    changes: { before: cur, after: input },
  });

  const all = await listProfitCentresInTx(tx, scope);
  return all.find((p) => p.id === id)!;
}

export async function updateProfitCentre(
  scope: ReportScope,
  id: string,
  rawInput: UpdateProfitCentreInput,
  customClient?: Sql,
): Promise<ProfitCentreRow> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) =>
    updateProfitCentreInTx(tx, scope, id, rawInput),
  );
}

export async function deleteOrArchiveProfitCentre(
  scope: ReportScope,
  id: string,
  customClient?: Sql,
): Promise<{ mode: "deleted" | "archived"; impact: CentreImpactPreview }> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "pc.manage");
    const check = await tx.execute<{ is_system: boolean }>(sql`
      SELECT is_system FROM profit_centre
      WHERE company_id = ${scope.companyId}::uuid AND id = ${id}::uuid
      LIMIT 1
    `);
    if (check[0]?.is_system) {
      throw new CpcValidationError(
        'System profit centre "Unassigned" cannot be deleted or closed.',
      );
    }
    const impact = await getCentreImpactPreviewInTx(
      tx,
      scope,
      "profit_centre",
      id,
    );
    if (impact.childCount > 0) {
      throw new CpcValidationError(
        "Move or delete child profit centres first.",
      );
    }
    if (impact.canHardDelete) {
      await tx.execute(sql`
        DELETE FROM profit_centre
        WHERE company_id = ${scope.companyId}::uuid AND id = ${id}::uuid
      `);
      await writeCpcAudit(tx, scope, {
        action: "delete",
        entityType: "profit_centre",
        entityId: id,
        changes: { impact },
      });
      return { mode: "deleted", impact };
    }
    await tx.execute(sql`
      UPDATE profit_centre
      SET status = 'closed', valid_to = COALESCE(valid_to, CURRENT_DATE), updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid AND id = ${id}::uuid
    `);
    await writeCpcAudit(tx, scope, {
      action: "archive",
      entityType: "profit_centre",
      entityId: id,
      changes: { status: "closed", impact },
    });
    return { mode: "archived", impact };
  });
}

// ── Allocation Templates ──────────────────────────────────────────────────

export async function listAllocationTemplates(
  scope: ReportScope,
  customClient?: Sql,
): Promise<AllocationTemplateDto[]> {
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      id: string;
      name: string;
      cost_category_id: string | null;
      rows: Array<{
        costCentreId: string;
        costCentreName?: string;
        percent: string;
      }>;
      is_active: boolean;
    }>(sql`
      SELECT id::text, name, cost_category_id::text, rows, is_active
      FROM allocation_template
      WHERE company_id = ${scope.companyId}::uuid AND is_active = true
      ORDER BY name ASC
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      costCategoryId: r.cost_category_id,
      rows: r.rows ?? [],
      isActive: r.is_active,
    }));
  });
}

export async function saveAllocationTemplate(
  scope: ReportScope,
  input: {
    name: string;
    costCategoryId?: string | null;
    rows: Array<{
      costCentreId: string;
      costCentreName?: string;
      percent: string;
    }>;
  },
  customClient?: Sql,
): Promise<AllocationTemplateDto> {
  const name = input.name.trim();
  if (!name) throw new CpcValidationError("Enter a template name.");
  const pctTotal = input.rows.reduce(
    (acc, r) => acc.plus(D(r.percent || 0)),
    D(0),
  );
  if (pctTotal.minus(100).abs().gt(0.05)) {
    throw new CpcValidationError(
      `Template percentages must sum to 100% (got ${formatMoney(pctTotal)}%).`,
    );
  }
  const client = customClient ?? pgClient;
  return withTenantTx(client, scope.companyId, scope.userId, async (tx) => {
    await assertCpcPermission(tx, scope, "cc.manage");
    const rows = await tx.execute<{
      id: string;
      name: string;
      cost_category_id: string | null;
      rows: Array<{
        costCentreId: string;
        costCentreName?: string;
        percent: string;
      }>;
      is_active: boolean;
    }>(sql`
      INSERT INTO allocation_template (company_id, name, cost_category_id, rows, created_by)
      VALUES (
        ${scope.companyId}::uuid,
        ${name},
        ${input.costCategoryId ? sql`${input.costCategoryId}::uuid` : sql`NULL`},
        ${JSON.stringify(input.rows)}::jsonb,
        ${scope.userId}
      )
      ON CONFLICT (company_id, name) DO UPDATE SET
        cost_category_id = EXCLUDED.cost_category_id,
        rows = EXCLUDED.rows,
        is_active = true,
        updated_at = NOW()
      RETURNING id::text, name, cost_category_id::text, rows, is_active
    `);
    const saved = rows[0]!;
    await writeCpcAudit(tx, scope, {
      action: "upsert",
      entityType: "allocation_template",
      entityId: saved.id,
      changes: { after: saved },
    });
    return {
      id: saved.id,
      name: saved.name,
      costCategoryId: saved.cost_category_id,
      rows: saved.rows,
      isActive: saved.is_active,
    };
  });
}
