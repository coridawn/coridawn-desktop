import { sql } from "drizzle-orm";

type TxLike = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  execute: (query: any) => PromiseLike<Iterable<Record<string, unknown>>>;
};

/**
 * Runtime schema capability flags for Wave 1 + Wave 2 CPC database migrations.
 *
 * Why: Production deployments can reach Vercel before Supabase runs `db:migrate:prod`.
 * Query paths check these cached capabilities before referencing columns/tables added
 * in 20261213* migrations so pre-migration databases degrade safely instead of failing
 * with PostgreSQL `column ... does not exist` errors.
 */
export type CpcSchemaCapabilities = {
  allocPostingType: boolean;
  companyCpcSettings: boolean;
  accountGroupApplicability: boolean;
  costCentreLifecycle: boolean;
  cycleMethodCols: boolean;
  voucherLineTransferCols: boolean;
  skfTypeCol: boolean;
  hasDerivationRuleTable: boolean;
  hasAiCacheTable: boolean;
  hasMasterVersionTable: boolean;
  hasMasterAuditLogTable: boolean;
  hasAltHierarchyTable: boolean;
  hasRuleTable: boolean;
  hasActivityTypeTable: boolean;
  hasInternalOrderTable: boolean;
  voucherLineClassificationCols: boolean;
  aiCacheSchemaVersionCol: boolean;
  hasBehaviorPatternTable: boolean;
  hasAiUsageDailyTable: boolean;
  hasTimelineEventTable: boolean;
  hasPickupHydrationCols: boolean;
  hasLineGranularityCols: boolean;
};

const FULL_CAPS_TTL_MS = 30_000;

let cachedCaps: CpcSchemaCapabilities | null = null;
let cachedAtMs = 0;

function allCapabilitiesPresent(caps: CpcSchemaCapabilities): boolean {
  return (
    caps.allocPostingType &&
    caps.companyCpcSettings &&
    caps.accountGroupApplicability &&
    caps.costCentreLifecycle &&
    caps.cycleMethodCols &&
    caps.voucherLineTransferCols &&
    caps.skfTypeCol &&
    caps.hasDerivationRuleTable &&
    caps.hasAiCacheTable &&
    caps.hasMasterVersionTable &&
    caps.hasMasterAuditLogTable &&
    caps.hasAltHierarchyTable &&
    caps.hasRuleTable &&
    caps.hasActivityTypeTable &&
    caps.hasInternalOrderTable &&
    caps.voucherLineClassificationCols &&
    caps.aiCacheSchemaVersionCol &&
    caps.hasBehaviorPatternTable &&
    caps.hasAiUsageDailyTable &&
    caps.hasTimelineEventTable &&
    caps.hasPickupHydrationCols &&
    caps.hasLineGranularityCols
  );
}

export function resetCpcSchemaCapsCache(): void {
  cachedCaps = null;
  cachedAtMs = 0;
}

export async function getCpcSchemaCapsInTx(
  tx: TxLike,
): Promise<CpcSchemaCapabilities> {
  const now = Date.now();
  if (
    cachedCaps &&
    (allCapabilitiesPresent(cachedCaps) || now - cachedAtMs < FULL_CAPS_TTL_MS)
  ) {
    return cachedCaps;
  }

  const colRowsRaw = await tx.execute(sql`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND (
        (table_name = 'cost_centre_allocation' AND column_name = 'posting_type')
        OR (table_name = 'company' AND column_name = 'cpc_tier')
        OR (table_name = 'account_group' AND column_name = 'cc_applicability')
        OR (table_name = 'cost_centre' AND column_name = 'lifecycle_state')
        OR (table_name = 'allocation_cycle' AND column_name = 'allocation_method')
        OR (table_name = 'voucher_line' AND column_name = 'is_inter_pc_transfer')
        OR (table_name = 'voucher_line' AND column_name = 'transaction_class')
        OR (table_name = 'statistical_key_figure' AND column_name = 'skf_type')
        OR (table_name = 'cpc_ai_rule_cache' AND column_name = 'master_schema_version')
        OR (table_name = 'delivery_note_line' AND column_name = 'allocations_json')
        OR (table_name = 'account' AND column_name = 'default_split_template_id')
        OR (table_name = 'voucher_line' AND column_name = 'internal_order_id')
        OR (table_name = 'voucher_line' AND column_name = 'itc_eligibility')
        OR (table_name = 'voucher_stock_line' AND column_name = 'account_id')
        OR (table_name = 'membership' AND column_name = 'default_cost_centre_id')
      )
  `);

  const tblRowsRaw = await tx.execute(sql`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = current_schema()
      AND table_name IN (
        'cpc_derivation_rule',
        'cpc_ai_rule_cache',
        'cc_pc_master_version',
        'cc_pc_master_audit_log',
        'cpc_alt_hierarchy',
        'cpc_rule',
        'cpc_activity_type',
        'cpc_internal_order',
        'cpc_behavior_pattern',
        'cpc_ai_usage_daily',
        'cpc_timeline_event'
      )
  `);

  const colRows = Array.from(colRowsRaw) as Array<{
    table_name?: string;
    column_name?: string;
  }>;
  const tblRows = Array.from(tblRowsRaw) as Array<{ table_name?: string }>;
  const colSet = new Set(
    colRows.map((r) => `${r.table_name}.${r.column_name}`),
  );
  const tblSet = new Set(tblRows.map((r) => String(r.table_name ?? "")));

  const caps: CpcSchemaCapabilities = {
    allocPostingType: colSet.has("cost_centre_allocation.posting_type"),
    companyCpcSettings: colSet.has("company.cpc_tier"),
    accountGroupApplicability: colSet.has("account_group.cc_applicability"),
    costCentreLifecycle: colSet.has("cost_centre.lifecycle_state"),
    cycleMethodCols: colSet.has("allocation_cycle.allocation_method"),
    voucherLineTransferCols: colSet.has("voucher_line.is_inter_pc_transfer"),
    skfTypeCol: colSet.has("statistical_key_figure.skf_type"),
    hasDerivationRuleTable: tblSet.has("cpc_derivation_rule"),
    hasAiCacheTable: tblSet.has("cpc_ai_rule_cache"),
    hasMasterVersionTable: tblSet.has("cc_pc_master_version"),
    hasMasterAuditLogTable: tblSet.has("cc_pc_master_audit_log"),
    hasAltHierarchyTable: tblSet.has("cpc_alt_hierarchy"),
    hasRuleTable: tblSet.has("cpc_rule"),
    hasActivityTypeTable: tblSet.has("cpc_activity_type"),
    hasInternalOrderTable: tblSet.has("cpc_internal_order"),
    voucherLineClassificationCols: colSet.has("voucher_line.transaction_class"),
    aiCacheSchemaVersionCol: colSet.has(
      "cpc_ai_rule_cache.master_schema_version",
    ),
    hasBehaviorPatternTable: tblSet.has("cpc_behavior_pattern"),
    hasAiUsageDailyTable: tblSet.has("cpc_ai_usage_daily"),
    hasTimelineEventTable: tblSet.has("cpc_timeline_event"),
    hasPickupHydrationCols:
      colSet.has("delivery_note_line.allocations_json") &&
      colSet.has("account.default_split_template_id") &&
      colSet.has("voucher_line.internal_order_id"),
    hasLineGranularityCols:
      colSet.has("voucher_line.itc_eligibility") &&
      colSet.has("voucher_stock_line.account_id") &&
      colSet.has("membership.default_cost_centre_id"),
  };

  cachedCaps = caps;
  cachedAtMs = now;
  return caps;
}
