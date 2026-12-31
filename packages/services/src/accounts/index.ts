import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  createSql,
  getActiveClockNow,
  recordAuditLogInTx,
  withTenantTx,
} from "@coridawn/db";
import {
  checkDuplicateName,
  type IsoDate,
  type ReportScope,
} from "@coridawn/contracts";
import { createAndPostVoucher } from "@coridawn/kernel";
import { enforceDuplicatesInTx } from "../duplicates/guard";
import { getCpcSchemaCapsInTx } from "../cpc/schema-compat";

export type LedgerCcApplicability =
  "required" | "optional" | "not_applicable" | "excluded";

function applicabilityToLegacyMode(
  app: LedgerCcApplicability | null | undefined,
): "none" | "optional" | "mandatory" | null | undefined {
  if (app === undefined) return undefined;
  if (app === null) return null;
  if (app === "required") return "mandatory";
  if (app === "optional") return "optional";
  return "none";
}

function legacyModeToApplicability(
  mode: "none" | "optional" | "mandatory" | null | undefined,
): LedgerCcApplicability | null | undefined {
  if (mode === undefined) return undefined;
  if (mode === null) return null;
  if (mode === "mandatory") return "required";
  if (mode === "optional") return "optional";
  return "not_applicable";
}

const pgClient = createSql();

export type LedgerRow = {
  id: string;
  name: string;
  code: string | null;
  groupId: string;
  groupName: string;
  groupPath: string;
  nature: string;
  normalBalance: "Dr" | "Cr" | null;
  openingBalance: string;
  openingBalanceType: "Dr" | "Cr";
  netBalance?: string;
  netBalanceType?: "Dr" | "Cr";
  lastEntryDate?: string | null;
  gstType?: string | null;
  ledgerKind: "general" | "customer" | "supplier";
  isParty: boolean;
  partyType?: "debtor" | "creditor" | null;
  billWiseEnabled?: boolean;
  isSystem: boolean;
  isPredefined: boolean;
  isUsed: boolean;
  hasPostedEntries: boolean;
  isArchived?: boolean;
  scheduleIiiHead?: string | null;
  costCentreModeOverride?: "none" | "optional" | "mandatory" | null;
  profitCentreModeOverride?: "none" | "optional" | "mandatory" | null;
  ccApplicabilityOverride?: LedgerCcApplicability | null;
  pcApplicabilityOverride?: LedgerCcApplicability | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  defaultSplitTemplateId?: string | null;
};

export type LedgerVoucherEntryRow = {
  voucherId: string;
  voucherNumber: string;
  voucherType: string;
  date: string;
  narration: string | null;
  debit: string;
  credit: string;
};

export type AccountGroupRow = {
  id: string;
  name: string;
  code: string | null;
  reservedKey: string | null;
  nature: string;
  normalBalance: "Dr" | "Cr" | null;
  isPredefined: boolean;
  isPrimary: boolean;
  isPartyGroup: boolean;
  affectsGrossProfit: boolean;
  scheduleIiiHead: string | null;
  parentId: string | null;
  path: string;
  sortOrder: number;
  archivedAt: string | null;
  costCentreMode?: "none" | "optional" | "mandatory";
  profitCentreMode?: "none" | "optional" | "mandatory";
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  ledgers: LedgerRow[];
};

export type MoveGroupPreview = {
  groupId: string;
  groupName: string;
  fromParentName: string | null;
  toParentId: string;
  toParentName: string;
  sameNature: boolean;
  fromNature: string;
  toNature: string;
  subtreeGroupCount: number;
  ledgerCount: number;
  balanceAmount: string;
  balanceType: "Dr" | "Cr";
  allowed: boolean;
  blockedReason: string | null;
};

export type LedgerReclassifyPreview = {
  ledgerId: string;
  ledgerName: string;
  fromGroupId: string;
  fromGroupName: string;
  fromGroupPath: string;
  fromNature: string;
  beforeStatement: "Balance Sheet" | "Profit & Loss";
  toGroupId: string;
  toGroupName: string;
  toGroupPath: string;
  toNature: string;
  afterStatement: "Balance Sheet" | "Profit & Loss";
  sameNature: boolean;
  hasPostedEntries: boolean;
  netBalance: string;
  netBalanceType: "Dr" | "Cr";
  requiresConfirmation: boolean;
  allowed: boolean;
  blockedReason: string | null;
};

export const createAccountGroupInputSchema = z.object({
  name: z.string().trim().min(1, "Enter a group name.").max(120),
  parentId: z.string().uuid("Choose a valid parent account group."),
  nature: z
    .enum(["asset", "liability", "equity", "income", "expense", "other"])
    .optional(),
  code: z.string().trim().max(32).optional().nullable(),
  scheduleIiiHead: z.string().trim().max(120).optional().nullable(),
  affectsGrossProfit: z.boolean().optional(),
});

export const updateAccountGroupInputSchema = z.object({
  id: z.string().uuid("Choose a valid account group."),
  name: z.string().trim().min(1, "Enter a group name.").max(120),
  code: z.string().trim().max(32).optional().nullable(),
  scheduleIiiHead: z.string().trim().max(120).optional().nullable(),
  affectsGrossProfit: z.boolean().optional(),
  costCentreMode: z.enum(["none", "optional", "mandatory"]).optional(),
  profitCentreMode: z.enum(["none", "optional", "mandatory"]).optional(),
  defaultCostCentreId: z.string().uuid().optional().nullable(),
  defaultProfitCentreId: z.string().uuid().optional().nullable(),
});

export const createLedgerInputSchema = z.object({
  name: z.string().trim().min(1, "Enter an account name.").max(200),
  groupId: z.string().uuid("Choose an account group."),
  ledgerKind: z.enum(["general", "customer", "supplier"]).optional(),
  code: z.string().trim().max(32).optional().nullable(),
  scheduleIiiHead: z.string().trim().max(120).optional().nullable(),
  openingBalance: z.string().trim().optional(),
  openingBalanceType: z.enum(["Dr", "Cr"]).optional(),
  asOfDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  billWiseEnabled: z.boolean().optional(),
  costCentreModeOverride: z
    .enum(["none", "optional", "mandatory"])
    .optional()
    .nullable(),
  profitCentreModeOverride: z
    .enum(["none", "optional", "mandatory"])
    .optional()
    .nullable(),
  ccApplicabilityOverride: z
    .enum(["required", "optional", "not_applicable", "excluded"])
    .optional()
    .nullable(),
  pcApplicabilityOverride: z
    .enum(["required", "optional", "not_applicable", "excluded"])
    .optional()
    .nullable(),
  defaultCostCentreId: z.string().uuid().optional().nullable(),
  defaultProfitCentreId: z.string().uuid().optional().nullable(),
  defaultSplitTemplateId: z.string().uuid().optional().nullable(),
});

type AccountMasterSqlRow = {
  group_id: string;
  group_name: string;
  group_code: string | null;
  reserved_key: string | null;
  nature: string;
  normal_balance: "Dr" | "Cr" | null;
  group_is_predefined: boolean;
  is_primary: boolean;
  is_party_group: boolean;
  affects_gross_profit: boolean;
  group_schedule_iii_head: string | null;
  parent_id: string | null;
  sort_order: number;
  archived_at: string | null;
  cost_centre_mode: "none" | "optional" | "mandatory" | null;
  profit_centre_mode: "none" | "optional" | "mandatory" | null;
  group_default_cost_centre_id: string | null;
  group_default_profit_centre_id: string | null;
  account_id: string | null;
  account_name: string | null;
  code: string | null;
  opening_balance: string | null;
  opening_balance_type: "Dr" | "Cr" | null;
  net_balance: string | null;
  net_balance_type: "Dr" | "Cr" | null;
  last_entry_date: string | null;
  gst_registration_type: string | null;
  ledger_kind: "general" | "customer" | "supplier" | null;
  is_party: boolean | null;
  party_type: "debtor" | "creditor" | null;
  bill_wise_enabled: boolean | null;
  is_system: boolean | null;
  is_predefined: boolean | null;
  is_archived: boolean | null;
  schedule_iii_head: string | null;
  cost_centre_mode_override: "none" | "optional" | "mandatory" | null;
  profit_centre_mode_override: "none" | "optional" | "mandatory" | null;
  cc_applicability_override: LedgerCcApplicability | null;
  pc_applicability_override: LedgerCcApplicability | null;
  default_cost_centre_id: string | null;
  default_profit_centre_id: string | null;
  default_split_template_id: string | null;
  is_used: boolean | null;
  has_posted_entries: boolean | null;
};

type AccountSqlRow = {
  id: string;
  name: string;
  account_group_id: string;
  account_group_name: string;
  is_system: boolean;
  is_predefined: boolean;
};

export type OpeningBalanceSummary = {
  debitTotal: string;
  creditTotal: string;
  differenceAmount: string;
  differenceType: "Dr" | "Cr";
  isBalanced: boolean;
};

function assertUuid(value: string, label: string): void {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)) {
    throw new Error(`Choose a valid ${label}.`);
  }
}

function validateOpeningBalance(amount: string): string {
  const trimmed = amount.trim();
  if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(trimmed)) {
    throw new Error(
      "Enter a non-negative opening balance with up to 2 decimal places.",
    );
  }
  const value = new Decimal(trimmed);
  if (value.greaterThan("9999999999999999.99")) {
    throw new Error("Opening balances cannot exceed 9,999,999,999,999,999.99.");
  }
  return value.toFixed(2);
}

export async function rebuildLedgerBalance(
  tx: Parameters<Parameters<typeof withTenantTx>[3]>[0],
  companyId: string,
  accountId: string,
): Promise<void> {
  await tx.execute(sql`
    INSERT INTO account_balance (
      company_id, account_id, debit_total, credit_total,
      net_balance, net_balance_type, updated_at
    )
    SELECT
      a.company_id,
      a.id,
      COALESCE(m.debit, 0) + CASE WHEN a.opening_balance_type = 'Dr'
        THEN a.opening_balance ELSE 0 END,
      COALESCE(m.credit, 0) + CASE WHEN a.opening_balance_type = 'Cr'
        THEN a.opening_balance ELSE 0 END,
      ABS(
        COALESCE(m.debit, 0) + CASE WHEN a.opening_balance_type = 'Dr'
          THEN a.opening_balance ELSE 0 END
        - COALESCE(m.credit, 0) - CASE WHEN a.opening_balance_type = 'Cr'
          THEN a.opening_balance ELSE 0 END
      ),
      CASE
        WHEN COALESCE(m.debit, 0) + CASE WHEN a.opening_balance_type = 'Dr'
          THEN a.opening_balance ELSE 0 END
          >= COALESCE(m.credit, 0) + CASE WHEN a.opening_balance_type = 'Cr'
          THEN a.opening_balance ELSE 0 END
        THEN 'Dr' ELSE 'Cr'
      END,
      NOW()
    FROM account a
    LEFT JOIN (
      SELECT vl.account_id, SUM(vl.debit) AS debit, SUM(vl.credit) AS credit
      FROM voucher_line vl
      JOIN voucher v
        ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      WHERE vl.company_id = ${companyId}::uuid
        AND v.status = 'posted'
        AND v.is_cancelled = false
        AND v.is_optional = false
        AND v.is_post_dated = false
        AND v.voucher_type <> 'memorandum'
      GROUP BY vl.account_id
    ) m ON m.account_id = a.id
    WHERE a.company_id = ${companyId}::uuid
      AND a.id = ${accountId}::uuid
    ON CONFLICT (company_id, account_id)
    DO UPDATE SET
      debit_total = EXCLUDED.debit_total,
      credit_total = EXCLUDED.credit_total,
      net_balance = EXCLUDED.net_balance,
      net_balance_type = EXCLUDED.net_balance_type,
      updated_at = NOW()
  `);
}

function validateName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Enter an account name.");
  if (trimmed.length > 200) {
    throw new Error("Account names must be 200 characters or fewer.");
  }
  return trimmed;
}

async function assertGroupInCompany(
  scope: ReportScope,
  groupId: string,
): Promise<void> {
  assertUuid(groupId, "account group");
  const groups = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT id FROM account_group
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${groupId}::uuid
        LIMIT 1
      `),
  );
  if (!groups[0]) throw new Error("Choose an account group in this company.");
}

function statementForNature(nature: string): "Balance Sheet" | "Profit & Loss" {
  return nature === "income" || nature === "expense"
    ? "Profit & Loss"
    : "Balance Sheet";
}

function defaultNormalForNature(nature: string): "Dr" | "Cr" {
  return nature === "asset" || nature === "expense" ? "Dr" : "Cr";
}

type AccountGroupMasterSqlRow = {
  group_id: string;
  group_name: string;
  group_code: string | null;
  reserved_key: string | null;
  nature: string;
  normal_balance: "Dr" | "Cr" | null;
  group_is_predefined: boolean;
  is_primary: boolean;
  is_party_group: boolean;
  affects_gross_profit: boolean;
  group_schedule_iii_head: string | null;
  parent_id: string | null;
  sort_order: number;
  archived_at: string | null;
  cost_centre_mode: "none" | "optional" | "mandatory" | null;
  profit_centre_mode: "none" | "optional" | "mandatory" | null;
  group_default_cost_centre_id: string | null;
  group_default_profit_centre_id: string | null;
};

function toAccountGroupRow(row: AccountGroupMasterSqlRow): AccountGroupRow {
  return {
    id: row.group_id,
    name: row.group_name,
    code: row.group_code,
    reservedKey: row.reserved_key,
    nature: row.nature,
    normalBalance: row.normal_balance,
    isPredefined: row.group_is_predefined,
    isPrimary: row.is_primary,
    isPartyGroup: row.is_party_group,
    affectsGrossProfit: row.affects_gross_profit,
    scheduleIiiHead: row.group_schedule_iii_head,
    parentId: row.parent_id,
    path: row.group_name,
    sortOrder: row.sort_order,
    archivedAt: row.archived_at,
    costCentreMode: row.cost_centre_mode ?? "none",
    profitCentreMode: row.profit_centre_mode ?? "none",
    defaultCostCentreId: row.group_default_cost_centre_id ?? null,
    defaultProfitCentreId: row.group_default_profit_centre_id ?? null,
    ledgers: [],
  };
}

function populateGroupAncestorPaths(
  groups: Map<string, AccountGroupRow>,
): AccountGroupRow[] {
  // Compute full ancestor path ("Current Assets › Sundry Debtors") on every group & ledger
  for (const g of groups.values()) {
    const segs: string[] = [];
    const seen = new Set<string>();
    let cur: AccountGroupRow | undefined = g;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      segs.unshift(cur.name);
      cur = cur.parentId ? groups.get(cur.parentId) : undefined;
    }
    const fullPath = segs.join(" › ");
    g.path = fullPath;
    for (const l of g.ledgers) {
      l.groupPath = fullPath;
    }
  }
  return [...groups.values()];
}

/**
 * Lightweight group tree query for filter comboboxes where ledger balances and usage flags are unused.
 */
export async function listAccountGroupOptions(
  scope: Pick<ReportScope, "companyId" | "userId">,
): Promise<AccountGroupRow[]> {
  const rows = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    async (tx) =>
      tx.execute<AccountGroupMasterSqlRow>(sql`
        SELECT g.id::text AS group_id, g.name AS group_name, g.code AS group_code,
               g.reserved_key, g.nature, g.normal_balance,
               g.is_predefined AS group_is_predefined, g.is_primary,
               COALESCE(g.is_party_group, false) AS is_party_group,
               COALESCE(g.affects_gross_profit, false) AS affects_gross_profit,
               g.schedule_iii_head AS group_schedule_iii_head,
               g.parent_id::text, g.sort_order,
               g.archived_at::text,
               g.cost_centre_mode, g.profit_centre_mode,
               g.default_cost_centre_id::text AS group_default_cost_centre_id,
               g.default_profit_centre_id::text AS group_default_profit_centre_id
        FROM account_group g
        WHERE g.company_id = ${scope.companyId}::uuid
        ORDER BY g.sort_order, g.name
      `),
  );

  const groups = new Map<string, AccountGroupRow>();
  for (const row of rows) {
    groups.set(row.group_id, toAccountGroupRow(row));
  }
  return populateGroupAncestorPaths(groups);
}

export async function listAccountMasters(
  scope: ReportScope,
): Promise<AccountGroupRow[]> {
  const rows = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const caps = await getCpcSchemaCapsInTx(tx);
      return tx.execute<AccountMasterSqlRow>(sql`
        SELECT g.id::text AS group_id, g.name AS group_name, g.code AS group_code,
               g.reserved_key, g.nature, g.normal_balance,
               g.is_predefined AS group_is_predefined, g.is_primary,
               COALESCE(g.is_party_group, false) AS is_party_group,
               COALESCE(g.affects_gross_profit, false) AS affects_gross_profit,
               g.schedule_iii_head AS group_schedule_iii_head,
               g.parent_id::text, g.sort_order,
               g.archived_at::text,
               g.cost_centre_mode, g.profit_centre_mode,
               g.default_cost_centre_id::text AS group_default_cost_centre_id,
               g.default_profit_centre_id::text AS group_default_profit_centre_id,
               a.id::text AS account_id, a.name AS account_name, a.code,
               a.opening_balance::text AS opening_balance,
               a.opening_balance_type,
               COALESCE(ab.net_balance, a.opening_balance)::text AS net_balance,
               COALESCE(ab.net_balance_type, a.opening_balance_type) AS net_balance_type,
               le.last_entry_date,
               a.gst_registration_type,
               a.ledger_kind, a.is_party, a.party_type, a.bill_wise_enabled, a.is_system, a.is_predefined,
               a.is_archived, a.schedule_iii_head,
               a.cost_centre_mode_override, a.profit_centre_mode_override,
               ${
                 caps.accountGroupApplicability
                   ? sql`a.cc_applicability_override, a.pc_applicability_override,`
                   : sql`NULL::text AS cc_applicability_override, NULL::text AS pc_applicability_override,`
               }
               a.default_cost_centre_id::text, a.default_profit_centre_id::text,
               ${
                 caps.hasPickupHydrationCols
                   ? sql`a.default_split_template_id::text,`
                   : sql`NULL::text AS default_split_template_id,`
               }
               CASE WHEN a.id IS NULL THEN NULL ELSE (
                 EXISTS (
                   SELECT 1 FROM voucher_line vl
                   JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
                   WHERE vl.company_id = a.company_id AND vl.account_id = a.id
                     AND v.status = 'posted' AND v.is_cancelled = false
                 )
               ) END AS has_posted_entries,
               CASE WHEN a.id IS NULL THEN NULL ELSE (
                 EXISTS (
                   SELECT 1 FROM voucher_line vl
                   WHERE vl.company_id = a.company_id AND vl.account_id = a.id
                 ) OR EXISTS (
                   SELECT 1 FROM account_opening_bill ob
                   WHERE ob.company_id = a.company_id AND ob.account_id = a.id
                 ) OR EXISTS (
                   SELECT 1 FROM bank_account ba
                   WHERE ba.company_id = a.company_id
                     AND ba.ledger_account_id = a.id
                 ) OR EXISTS (
                   SELECT 1 FROM bank_rule br
                   WHERE br.company_id = a.company_id AND br.account_id = a.id
                 ) OR EXISTS (
                   SELECT 1 FROM bank_statement_row bsr
                   WHERE bsr.company_id = a.company_id
                     AND bsr.category_account_id = a.id
                 ) OR EXISTS (
                   SELECT 1 FROM bill_allocation bill
                   WHERE bill.company_id = a.company_id AND bill.account_id = a.id
                 )
               ) END AS is_used
        FROM account_group g
        LEFT JOIN account a
          ON a.company_id = g.company_id AND a.account_group_id = g.id
        LEFT JOIN account_balance ab
          ON ab.company_id = a.company_id AND ab.account_id = a.id
        LEFT JOIN LATERAL (
          SELECT MAX(v.date)::text AS last_entry_date
          FROM voucher_line vl
          JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
          WHERE vl.company_id = a.company_id AND vl.account_id = a.id
            AND v.status = 'posted' AND v.is_cancelled = false
        ) le ON a.id IS NOT NULL
        WHERE g.company_id = ${scope.companyId}::uuid
        ORDER BY g.sort_order, g.name, a.name
      `);
    },
  );

  const groups = new Map<string, AccountGroupRow>();
  for (const row of rows) {
    let group = groups.get(row.group_id);
    if (!group) {
      group = toAccountGroupRow(row);
      groups.set(row.group_id, group);
    }
    if (row.account_id && row.account_name !== null) {
      group.ledgers.push({
        id: row.account_id,
        name: row.account_name,
        code: row.code,
        groupId: row.group_id,
        groupName: row.group_name,
        groupPath: row.group_name,
        nature: row.nature,
        normalBalance: row.normal_balance,
        openingBalance: row.opening_balance ?? "0.00",
        openingBalanceType: row.opening_balance_type ?? "Dr",
        netBalance: row.net_balance ?? row.opening_balance ?? "0.00",
        netBalanceType:
          row.net_balance_type ?? row.opening_balance_type ?? "Dr",
        lastEntryDate: row.last_entry_date,
        gstType: row.gst_registration_type,
        ledgerKind:
          row.ledger_kind ??
          (row.party_type === "debtor"
            ? "customer"
            : row.party_type === "creditor"
              ? "supplier"
              : "general"),
        isParty: row.is_party ?? false,
        partyType: row.party_type ?? null,
        billWiseEnabled: row.bill_wise_enabled ?? false,
        isSystem: row.is_system ?? false,
        isPredefined: row.is_predefined ?? false,
        isUsed: row.is_used ?? false,
        hasPostedEntries: row.has_posted_entries ?? false,
        isArchived: row.is_archived ?? false,
        scheduleIiiHead: row.schedule_iii_head ?? null,
        costCentreModeOverride: row.cost_centre_mode_override ?? null,
        profitCentreModeOverride: row.profit_centre_mode_override ?? null,
        ccApplicabilityOverride: row.cc_applicability_override ?? null,
        pcApplicabilityOverride: row.pc_applicability_override ?? null,
        defaultCostCentreId: row.default_cost_centre_id ?? null,
        defaultProfitCentreId: row.default_profit_centre_id ?? null,
        defaultSplitTemplateId: row.default_split_template_id ?? null,
      });
    }
  }

  return populateGroupAncestorPaths(groups);
}

export async function getOpeningBalanceSummary(
  scope: ReportScope,
): Promise<OpeningBalanceSummary> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      debit_total: string;
      credit_total: string;
    }>(sql`
      SELECT
        COALESCE(SUM(CASE WHEN opening_balance_type = 'Dr'
          THEN opening_balance ELSE 0 END), 0)::text AS debit_total,
        COALESCE(SUM(CASE WHEN opening_balance_type = 'Cr'
          THEN opening_balance ELSE 0 END), 0)::text AS credit_total
      FROM account
      WHERE company_id = ${scope.companyId}::uuid
    `);
    const row = rows[0];
    if (!row) throw new Error("Opening balances could not be summarized.");
    const debit = new Decimal(row.debit_total);
    const credit = new Decimal(row.credit_total);
    const difference = debit.minus(credit);
    return {
      debitTotal: debit.toFixed(2),
      creditTotal: credit.toFixed(2),
      differenceAmount: difference.abs().toFixed(2),
      differenceType: difference.isNegative() ? "Cr" : "Dr",
      isBalanced: difference.isZero(),
    };
  });
}

export async function setLedgerOpeningBalance(
  scope: ReportScope,
  input: { accountId: string; amount: string; type: "Dr" | "Cr" },
): Promise<void> {
  assertUuid(input.accountId, "account");
  if (input.type !== "Dr" && input.type !== "Cr") {
    throw new Error("Choose Dr or Cr for the opening balance.");
  }
  const amount = validateOpeningBalance(input.amount);

  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(
        hashtext(${scope.companyId} || ':opening-balances')
      )
    `);
    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(
        hashtext(${scope.companyId} || ':' || ${input.accountId})
      )
    `);
    const accounts = await tx.execute<{
      id: string;
      name: string;
      opening_balance: string;
      opening_balance_type: "Dr" | "Cr";
      is_party: boolean;
    }>(sql`
      SELECT id, name, opening_balance::text, opening_balance_type, is_party
      FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${input.accountId}::uuid
      FOR UPDATE
    `);
    const account = accounts[0];
    if (!account) throw new Error("Choose an account in this company.");
    if (account.is_party) {
      throw new Error(
        "Party opening balances must be managed from the Parties screen.",
      );
    }

    await tx.execute(sql`
      UPDATE account
      SET opening_balance = ${amount}::numeric,
          opening_balance_type = ${input.type},
          updated_at = ${getActiveClockNow().toISOString()}::timestamptz
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${input.accountId}::uuid
    `);
    await rebuildLedgerBalance(tx, scope.companyId, input.accountId);
    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "update",
      entityType: "account",
      entityId: account.id,
      changes: {
        openingBalance: {
          before: {
            amount: account.opening_balance,
            type: account.opening_balance_type,
          },
          after: { amount, type: input.type },
        },
      },
    });
  });
}

export async function balanceOpeningDifferenceToSuspense(
  scope: ReportScope,
): Promise<{ accountId: string; amount: string; type: "Dr" | "Cr" }> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(
        hashtext(${scope.companyId} || ':opening-balances')
      )
    `);
    const totals = await tx.execute<{
      debit_total: string;
      credit_total: string;
    }>(sql`
      SELECT
        COALESCE(SUM(CASE WHEN opening_balance_type = 'Dr'
          THEN opening_balance ELSE 0 END), 0)::text AS debit_total,
        COALESCE(SUM(CASE WHEN opening_balance_type = 'Cr'
          THEN opening_balance ELSE 0 END), 0)::text AS credit_total
      FROM account
      WHERE company_id = ${scope.companyId}::uuid
    `);
    const total = totals[0];
    if (!total) throw new Error("Opening balances could not be read.");
    const difference = new Decimal(total.debit_total).minus(total.credit_total);
    if (difference.isZero()) {
      throw new Error("Opening balances are already balanced.");
    }

    const groups = await tx.execute<{ id: string }>(sql`
      SELECT id FROM account_group
      WHERE company_id = ${scope.companyId}::uuid
        AND reserved_key = 'suspense_account'
      LIMIT 1
    `);
    const group = groups[0];
    if (!group) {
      throw new Error("The predefined Suspense A/c group is unavailable.");
    }

    const existing = await tx.execute<{
      id: string;
      opening_balance: string;
      opening_balance_type: "Dr" | "Cr";
      is_party: boolean;
      is_system: boolean;
      is_predefined: boolean;
    }>(sql`
      SELECT id, opening_balance::text, opening_balance_type,
             is_party, is_system, is_predefined
      FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND account_group_id = ${group.id}::uuid
        AND name = 'Opening Balance Suspense'
      ORDER BY id
      LIMIT 2
    `);
    if (existing.length > 1) {
      throw new Error(
        "More than one Opening Balance Suspense account exists; resolve the duplicate before balancing.",
      );
    }

    const prior = existing[0];
    if (prior && (prior.is_party || prior.is_system || prior.is_predefined)) {
      throw new Error(
        "The Opening Balance Suspense account is not eligible for adjustment.",
      );
    }

    let accountId = prior?.id;
    const opening = prior
      ? new Decimal(prior.opening_balance).mul(
          prior.opening_balance_type === "Cr" ? -1 : 1,
        )
      : new Decimal(0);
    if (accountId) {
      await tx.execute(sql`
        SELECT pg_advisory_xact_lock(
          hashtext(${scope.companyId} || ':' || ${accountId})
        )
      `);
      await tx.execute(sql`
        SELECT id FROM account
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${accountId}::uuid
        FOR UPDATE
      `);
    } else {
      const created = await tx.execute<{ id: string }>(sql`
        INSERT INTO account
          (company_id, account_group_id, name, opening_balance,
           opening_balance_type, is_system, is_predefined, is_party)
        VALUES (
          ${scope.companyId}::uuid, ${group.id}::uuid,
          'Opening Balance Suspense', '0.00', 'Dr', false, false, false
        )
        RETURNING id
      `);
      accountId = created[0]?.id;
      if (!accountId) {
        throw new Error(
          "The Opening Balance Suspense account could not be created.",
        );
      }
    }

    const adjustedOpening = opening.minus(difference);
    const amount = adjustedOpening.abs().toFixed(2);
    const type = adjustedOpening.isNegative() ? "Cr" : "Dr";
    await tx.execute(sql`
      UPDATE account
      SET opening_balance = ${amount}::numeric,
          opening_balance_type = ${type},
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${accountId}::uuid
    `);
    await rebuildLedgerBalance(tx, scope.companyId, accountId);
    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "adjust_opening_balance",
      entityType: "account",
      entityId: accountId,
      changes: {
        suspenseAdjustment: {
          differenceBefore: {
            amount: difference.abs().toFixed(2),
            type: difference.isNegative() ? "Cr" : "Dr",
          },
          accountOpeningBefore: {
            amount: opening.abs().toFixed(2),
            type: opening.isNegative() ? "Cr" : "Dr",
          },
          accountOpeningAfter: { amount, type },
        },
      },
    });
    return { accountId, amount, type };
  });
}

export async function createAccountGroup(
  scope: ReportScope,
  rawInput: {
    name: string;
    parentId: string;
    nature?: string;
    code?: string | null;
    scheduleIiiHead?: string | null;
    affectsGrossProfit?: boolean;
  },
): Promise<{ id: string; nature: string; path: string }> {
  const input = createAccountGroupInputSchema.parse(rawInput);

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [parent] = await tx.execute<{
      id: string;
      name: string;
      nature: string;
      normal_balance: "Dr" | "Cr" | null;
      is_party_group: boolean;
      affects_gross_profit: boolean;
      archived_at: string | null;
    }>(sql`
      SELECT id::text, name, nature, normal_balance,
             COALESCE(is_party_group, false) AS is_party_group,
             COALESCE(affects_gross_profit, false) AS affects_gross_profit,
             archived_at::text
      FROM account_group
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${input.parentId}::uuid
      LIMIT 1
    `);
    if (!parent) throw new Error("Choose a valid parent account group.");
    if (parent.archived_at) {
      throw new Error(
        `Cannot create a sub-group under archived group "${parent.name}".`,
      );
    }
    if (input.nature && input.nature !== parent.nature) {
      throw new Error(
        `Child group nature (${input.nature}) must match parent "${parent.name}" (${parent.nature}).`,
      );
    }

    const existing = await tx.execute<{ id: string; name: string }>(sql`
      SELECT id::text, name FROM account_group WHERE company_id = ${scope.companyId}::uuid
    `);
    const dup = checkDuplicateName(input.name, existing);
    if (dup.exact) {
      throw new Error(`Account group "${dup.exact.name}" already exists.`);
    }

    const normalBalance =
      parent.normal_balance ?? defaultNormalForNature(parent.nature);
    const affectsGrossProfit =
      input.affectsGrossProfit ?? parent.affects_gross_profit;

    const [created] = await tx.execute<{ id: string }>(sql`
      INSERT INTO account_group (
        company_id, parent_id, parent_name, name, code, nature, normal_balance,
        is_predefined, is_primary, is_party_group, affects_gross_profit,
        schedule_iii_head, sort_order
      ) VALUES (
        ${scope.companyId}::uuid, ${parent.id}::uuid, ${parent.name},
        ${input.name}, ${input.code?.toUpperCase() || null},
        ${parent.nature}, ${normalBalance},
        false, false, ${parent.is_party_group}, ${affectsGrossProfit},
        ${input.scheduleIiiHead || null}, 500
      )
      RETURNING id::text
    `);
    if (!created) throw new Error("Account group could not be created.");

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "create",
      entityType: "account_group",
      entityId: created.id,
      changes: {
        after: {
          name: input.name,
          parentId: parent.id,
          parentName: parent.name,
          nature: parent.nature,
        },
      },
    });

    return {
      id: created.id,
      nature: parent.nature,
      path: `${parent.name} › ${input.name}`,
    };
  });
}

export async function updateAccountGroup(
  scope: ReportScope,
  rawInput: {
    id: string;
    name: string;
    code?: string | null;
    scheduleIiiHead?: string | null;
    affectsGrossProfit?: boolean;
    costCentreMode?: "none" | "optional" | "mandatory";
    profitCentreMode?: "none" | "optional" | "mandatory";
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
  },
): Promise<void> {
  const input = updateAccountGroupInputSchema.parse(rawInput);

  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [grp] = await tx.execute<{
      id: string;
      name: string;
      is_predefined: boolean;
    }>(sql`
      SELECT id::text, name, is_predefined
      FROM account_group
      WHERE company_id = ${scope.companyId}::uuid AND id = ${input.id}::uuid
      FOR UPDATE
    `);
    if (!grp) throw new Error("Account group not found.");
    if (grp.is_predefined && input.name !== grp.name) {
      throw new Error(`System group "${grp.name}" cannot be renamed.`);
    }

    await tx.execute(sql`
      UPDATE account_group
      SET name = ${input.name},
          code = ${input.code !== undefined ? input.code?.toUpperCase() || null : sql`code`},
          schedule_iii_head = ${input.scheduleIiiHead !== undefined ? input.scheduleIiiHead || null : sql`schedule_iii_head`},
          affects_gross_profit = ${input.affectsGrossProfit !== undefined ? input.affectsGrossProfit : sql`affects_gross_profit`},
          cost_centre_mode = ${input.costCentreMode !== undefined ? input.costCentreMode : sql`cost_centre_mode`},
          profit_centre_mode = ${input.profitCentreMode !== undefined ? input.profitCentreMode : sql`profit_centre_mode`},
          default_cost_centre_id = ${
            input.defaultCostCentreId !== undefined
              ? input.defaultCostCentreId
                ? sql`${input.defaultCostCentreId}::uuid`
                : sql`NULL`
              : sql`default_cost_centre_id`
          },
          default_profit_centre_id = ${
            input.defaultProfitCentreId !== undefined
              ? input.defaultProfitCentreId
                ? sql`${input.defaultProfitCentreId}::uuid`
                : sql`NULL`
              : sql`default_profit_centre_id`
          },
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid AND id = ${input.id}::uuid
    `);
  });
}

export async function previewMoveAccountGroup(
  scope: ReportScope,
  input: { groupId: string; newParentId: string },
): Promise<MoveGroupPreview> {
  assertUuid(input.groupId, "account group");
  assertUuid(input.newParentId, "target parent group");

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      id: string;
      name: string;
      parent_id: string | null;
      nature: string;
      is_predefined: boolean;
      reserved_key: string | null;
      archived_at: string | null;
    }>(sql`
      SELECT id::text, name, parent_id::text, nature, is_predefined, reserved_key, archived_at::text
      FROM account_group
      WHERE company_id = ${scope.companyId}::uuid
    `);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const grp = byId.get(input.groupId);
    const target = byId.get(input.newParentId);
    if (!grp || !target) throw new Error("Choose valid account groups.");

    const subtreeIds = new Set<string>();
    const queue = [grp.id];
    while (queue.length > 0) {
      const id = queue.shift()!;
      if (subtreeIds.has(id)) continue;
      subtreeIds.add(id);
      for (const r of rows) {
        if (r.parent_id === id) queue.push(r.id);
      }
    }

    const [agg] = await tx.execute<{
      ledger_count: number;
      net_signed: string;
      party_conflict: boolean;
    }>(sql`
      SELECT
        COUNT(a.id)::int AS ledger_count,
        COALESCE(SUM(
          CASE
            WHEN COALESCE(ab.net_balance_type, a.opening_balance_type) = 'Cr'
              THEN -COALESCE(ab.net_balance, a.opening_balance)
            ELSE COALESCE(ab.net_balance, a.opening_balance)
          END
        ), 0)::numeric(18,2)::text AS net_signed,
        BOOL_OR(a.party_type IN ('debtor', 'creditor')) AS party_conflict
      FROM account a
      LEFT JOIN account_balance ab ON ab.company_id = a.company_id AND ab.account_id = a.id
      WHERE a.company_id = ${scope.companyId}::uuid
        AND a.account_group_id IN (${sql.join(
          [...subtreeIds].map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
    `);

    const signed = new Decimal(agg?.net_signed ?? "0");
    let blockedReason: string | null = null;
    if (grp.is_predefined) {
      blockedReason = `System group "${grp.name}" cannot be moved.`;
    } else if (subtreeIds.has(target.id)) {
      blockedReason = `Cannot move "${grp.name}" inside its own subtree.`;
    } else if (target.archived_at) {
      blockedReason = `Target parent "${target.name}" is archived.`;
    } else if (grp.nature !== target.nature) {
      blockedReason = `Cross-nature move blocked: "${grp.name}" (${grp.nature}) cannot move under "${target.name}" (${target.nature}).`;
    } else if (agg?.party_conflict) {
      // Walk target's ancestors to confirm party groups stay under Sundry Debtors/Creditors
      const targetAncKeys = new Set<string>();
      let cur: (typeof rows)[number] | undefined = target;
      const seen = new Set<string>();
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        if (cur.reserved_key) targetAncKeys.add(cur.reserved_key);
        cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
      }
      if (
        !targetAncKeys.has("sundry_debtors") &&
        !targetAncKeys.has("sundry_creditors")
      ) {
        blockedReason = `"${grp.name}" contains customer/supplier ledgers and must stay under Sundry Debtors or Sundry Creditors.`;
      }
    }

    const fromParentName = grp.parent_id
      ? (byId.get(grp.parent_id)?.name ?? null)
      : null;
    return {
      groupId: grp.id,
      groupName: grp.name,
      fromParentName,
      toParentId: target.id,
      toParentName: target.name,
      sameNature: grp.nature === target.nature,
      fromNature: grp.nature,
      toNature: target.nature,
      subtreeGroupCount: subtreeIds.size,
      ledgerCount: agg?.ledger_count ?? 0,
      balanceAmount: signed.abs().toFixed(2),
      balanceType: signed.isNegative() ? "Cr" : "Dr",
      allowed: blockedReason === null,
      blockedReason,
    };
  });
}

export async function moveAccountGroup(
  scope: ReportScope,
  input: { groupId: string; newParentId: string },
): Promise<MoveGroupPreview> {
  const preview = await previewMoveAccountGroup(scope, input);
  if (!preview.allowed) {
    throw new Error(preview.blockedReason ?? "Group move is not allowed.");
  }

  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      UPDATE account_group
      SET parent_id = ${input.newParentId}::uuid,
          parent_name = ${preview.toParentName},
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${input.groupId}::uuid
    `);
    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "move",
      entityType: "account_group",
      entityId: input.groupId,
      changes: {
        before: { parentName: preview.fromParentName },
        after: {
          parentId: preview.toParentId,
          parentName: preview.toParentName,
          ledgerCount: preview.ledgerCount,
          balanceAmount: preview.balanceAmount,
          balanceType: preview.balanceType,
        },
      },
    });
  });

  return preview;
}

export async function archiveAccountGroup(
  scope: ReportScope,
  input: { groupId: string; archive: boolean },
): Promise<void> {
  assertUuid(input.groupId, "account group");
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [group] = await tx.execute<{
      id: string;
      name: string;
      is_predefined: boolean;
      is_primary: boolean;
      reserved_key: string | null;
    }>(sql`
      SELECT id::text, name, is_predefined, is_primary, reserved_key
      FROM account_group
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${input.groupId}::uuid
      FOR UPDATE
    `);
    if (!group) throw new Error("Account group not found.");

    if (input.archive) {
      if (group.is_predefined || group.is_primary || group.reserved_key) {
        throw new Error(
          `System/primary account group "${group.name}" cannot be archived.`,
        );
      }
      const [childUsage] = await tx.execute<{ has_children: boolean }>(sql`
        SELECT EXISTS (
          SELECT 1 FROM account_group
          WHERE company_id = ${scope.companyId}::uuid
            AND parent_id = ${input.groupId}::uuid
            AND archived_at IS NULL
        ) AS has_children
      `);
      if (childUsage?.has_children) {
        throw new Error(
          `Account group "${group.name}" has active child groups. Archive or move them first.`,
        );
      }
      const [ledgerUsage] = await tx.execute<{
        active_ledgers: number;
        nonzero_balances: number;
      }>(sql`
        SELECT
          COUNT(*) FILTER (WHERE COALESCE(a.is_archived, false) = false)::int AS active_ledgers,
          COUNT(*) FILTER (
            WHERE COALESCE(ab.net_balance, a.opening_balance, 0) <> 0
          )::int AS nonzero_balances
        FROM account a
        LEFT JOIN account_balance ab
          ON ab.account_id = a.id AND ab.company_id = a.company_id
        WHERE a.company_id = ${scope.companyId}::uuid
          AND a.account_group_id = ${input.groupId}::uuid
      `);
      if ((ledgerUsage?.active_ledgers ?? 0) > 0) {
        throw new Error(
          `Account group "${group.name}" still has active ledgers. Archive or reclassify them first.`,
        );
      }
      if ((ledgerUsage?.nonzero_balances ?? 0) > 0) {
        throw new Error(
          `Account group "${group.name}" has ledgers with non-zero balances.`,
        );
      }
    }

    await tx.execute(sql`
      UPDATE account_group
      SET archived_at = ${input.archive ? sql`NOW()` : sql`NULL`},
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${input.groupId}::uuid
    `);
    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: input.archive ? "archive" : "unarchive",
      entityType: "account_group",
      entityId: input.groupId,
      changes: { archived: input.archive },
    });
  });
}

export async function previewLedgerReclassification(
  scope: ReportScope,
  input: { ledgerId: string; targetGroupId: string },
): Promise<LedgerReclassifyPreview> {
  assertUuid(input.ledgerId, "account");
  assertUuid(input.targetGroupId, "account group");

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const groups = await tx.execute<{
      id: string;
      name: string;
      parent_id: string | null;
      nature: string;
      reserved_key: string | null;
      archived_at: string | null;
    }>(sql`
      SELECT id::text, name, parent_id::text, nature, reserved_key, archived_at::text
      FROM account_group
      WHERE company_id = ${scope.companyId}::uuid
    `);
    const groupById = new Map(groups.map((g) => [g.id, g]));
    const pathOf = (id: string) => {
      const segs: string[] = [];
      const seen = new Set<string>();
      let cur = groupById.get(id);
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        segs.unshift(cur.name);
        cur = cur.parent_id ? groupById.get(cur.parent_id) : undefined;
      }
      return segs.join(" › ");
    };
    const hasAncKey = (id: string, key: string) => {
      const seen = new Set<string>();
      let cur = groupById.get(id);
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        if (cur.reserved_key === key) return true;
        cur = cur.parent_id ? groupById.get(cur.parent_id) : undefined;
      }
      return false;
    };

    const [acc] = await tx.execute<{
      id: string;
      name: string;
      account_group_id: string;
      is_system: boolean;
      is_predefined: boolean;
      party_type: "debtor" | "creditor" | null;
      net_balance: string;
      net_balance_type: "Dr" | "Cr";
      has_posted: boolean;
    }>(sql`
      SELECT a.id::text, a.name, a.account_group_id::text, a.is_system, a.is_predefined,
             a.party_type,
             COALESCE(ab.net_balance, a.opening_balance)::text AS net_balance,
             COALESCE(ab.net_balance_type, a.opening_balance_type) AS net_balance_type,
             EXISTS (
               SELECT 1 FROM voucher_line vl
               JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
               WHERE vl.company_id = a.company_id AND vl.account_id = a.id
                 AND v.status = 'posted' AND v.is_cancelled = false
             ) AS has_posted
      FROM account a
      LEFT JOIN account_balance ab ON ab.company_id = a.company_id AND ab.account_id = a.id
      WHERE a.company_id = ${scope.companyId}::uuid AND a.id = ${input.ledgerId}::uuid
      LIMIT 1
    `);
    if (!acc) throw new Error("This account no longer exists.");

    const fromGrp = groupById.get(acc.account_group_id);
    const toGrp = groupById.get(input.targetGroupId);
    if (!fromGrp || !toGrp) throw new Error("Choose a valid account group.");

    const sameNature = fromGrp.nature === toGrp.nature;
    const beforeStatement = statementForNature(fromGrp.nature);
    const afterStatement = statementForNature(toGrp.nature);

    let blockedReason: string | null = null;
    if (acc.is_system || acc.is_predefined) {
      blockedReason = "Predefined system ledgers cannot be reclassified.";
    } else if (toGrp.archived_at) {
      blockedReason = `Target group "${toGrp.name}" is archived.`;
    } else if (!sameNature && acc.has_posted) {
      blockedReason = `"${acc.name}" already has posted entries and cannot move from ${fromGrp.nature} (${beforeStatement}) to ${toGrp.nature} (${afterStatement}).`;
    } else if (
      acc.party_type === "debtor" &&
      !hasAncKey(toGrp.id, "sundry_debtors")
    ) {
      blockedReason =
        "Customer ledgers can only move inside the Sundry Debtors subtree.";
    } else if (
      acc.party_type === "creditor" &&
      !hasAncKey(toGrp.id, "sundry_creditors")
    ) {
      blockedReason =
        "Supplier ledgers can only move inside the Sundry Creditors subtree.";
    }

    return {
      ledgerId: acc.id,
      ledgerName: acc.name,
      fromGroupId: fromGrp.id,
      fromGroupName: fromGrp.name,
      fromGroupPath: pathOf(fromGrp.id),
      fromNature: fromGrp.nature,
      beforeStatement,
      toGroupId: toGrp.id,
      toGroupName: toGrp.name,
      toGroupPath: pathOf(toGrp.id),
      toNature: toGrp.nature,
      afterStatement,
      sameNature,
      hasPostedEntries: acc.has_posted,
      netBalance: acc.net_balance,
      netBalanceType: acc.net_balance_type,
      requiresConfirmation: acc.has_posted || !sameNature,
      allowed: blockedReason === null,
      blockedReason,
    };
  });
}

export async function createLedger(
  scope: ReportScope,
  rawInput: {
    name: string;
    groupId: string;
    ledgerKind?: "general" | "customer" | "supplier";
    code?: string | null;
    scheduleIiiHead?: string | null;
    openingBalance?: string;
    openingBalanceType?: "Dr" | "Cr";
    asOfDate?: string | null;
    acknowledgeSimilar?: boolean;
    acknowledgedMatchIds?: string[];
    enforceSoftAck?: boolean;
    overrideReason?: string | null;
    userRole?: string | null;
    importBatchId?: string | null;
    bypassRbacCheck?: boolean;
  },
): Promise<{ id: string }> {
  const input = createLedgerInputSchema.parse(rawInput);
  const name = validateName(input.name);
  await assertGroupInCompany(scope, input.groupId);
  const code = input.code?.trim().toUpperCase() || null;
  const scheduleIiiHead = input.scheduleIiiHead?.trim() || null;
  const hasOpening =
    Boolean(input.openingBalance?.trim()) &&
    new Decimal(input.openingBalance?.trim() || "0").gt(0);
  const openingAmount = hasOpening
    ? validateOpeningBalance(input.openingBalance!)
    : "0.00";

  const created = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const grpAncestors = await tx.execute<{
        reserved_key: string | null;
        nature: string;
        normal_balance: "Dr" | "Cr" | null;
        is_party_group: boolean;
        archived_at: string | null;
      }>(sql`
        WITH RECURSIVE anc AS (
          SELECT id, parent_id, reserved_key, nature, normal_balance,
                 COALESCE(is_party_group, false) AS is_party_group, archived_at::text
          FROM account_group
          WHERE company_id = ${scope.companyId}::uuid AND id = ${input.groupId}::uuid
          UNION ALL
          SELECT g.id, g.parent_id, g.reserved_key, g.nature, g.normal_balance,
                 COALESCE(g.is_party_group, false) AS is_party_group, g.archived_at::text
          FROM account_group g JOIN anc ON anc.parent_id = g.id
          WHERE g.company_id = ${scope.companyId}::uuid
        )
        SELECT reserved_key, nature, normal_balance, is_party_group, archived_at FROM anc
      `);
      const targetGroup = grpAncestors[0];
      if (!targetGroup)
        throw new Error("Choose an account group in this company.");
      if (targetGroup.archived_at) {
        throw new Error("Cannot add an account inside an archived group.");
      }

      const subtreePartyType: "debtor" | "creditor" | null = grpAncestors.some(
        (g) => g.reserved_key === "sundry_debtors",
      )
        ? "debtor"
        : grpAncestors.some((g) => g.reserved_key === "sundry_creditors")
          ? "creditor"
          : null;

      const derivedKind: "general" | "customer" | "supplier" =
        subtreePartyType === "debtor"
          ? "customer"
          : subtreePartyType === "creditor"
            ? "supplier"
            : "general";

      if (input.ledgerKind && input.ledgerKind !== derivedKind) {
        if (input.ledgerKind === "customer") {
          throw new Error(
            "Customers must be created under Sundry Debtors (or a subgroup of Sundry Debtors).",
          );
        }
        if (input.ledgerKind === "supplier") {
          throw new Error(
            "Suppliers must be created under Sundry Creditors (or a subgroup of Sundry Creditors).",
          );
        }
        throw new Error(
          "General ledger accounts cannot be placed under Sundry Debtors or Sundry Creditors. Create a Customer or Supplier instead.",
        );
      }

      if (hasOpening && subtreePartyType !== null) {
        throw new Error(
          "Opening balances for customers and suppliers are managed on the Parties screen.",
        );
      }

      const openingType: "Dr" | "Cr" =
        input.openingBalanceType ??
        targetGroup.normal_balance ??
        defaultNormalForNature(targetGroup.nature);

      const ledgerDup = await enforceDuplicatesInTx(
        tx,
        scope,
        "ledger",
        { name, code },
        {
          acknowledgeSimilar: rawInput.acknowledgeSimilar,
          acknowledgedMatchIds: rawInput.acknowledgedMatchIds,
          enforceSoftAck: rawInput.enforceSoftAck,
          overrideReason: rawInput.overrideReason,
          userRole: rawInput.userRole,
          importBatchId: rawInput.importBatchId,
          bypassRbacCheck: rawInput.bypassRbacCheck,
        },
      );
      const caps = await getCpcSchemaCapsInTx(tx);
      const effectiveCcMode =
        input.costCentreModeOverride !== undefined
          ? input.costCentreModeOverride
          : (applicabilityToLegacyMode(input.ccApplicabilityOverride) ?? null);
      const effectivePcMode =
        input.profitCentreModeOverride !== undefined
          ? input.profitCentreModeOverride
          : (applicabilityToLegacyMode(input.pcApplicabilityOverride) ?? null);
      const effectiveCcApp =
        input.ccApplicabilityOverride !== undefined
          ? input.ccApplicabilityOverride
          : (legacyModeToApplicability(input.costCentreModeOverride) ?? null);
      const effectivePcApp =
        input.pcApplicabilityOverride !== undefined
          ? input.pcApplicabilityOverride
          : (legacyModeToApplicability(input.profitCentreModeOverride) ?? null);
      const rows = await tx.execute<{ id: string }>(sql`
        INSERT INTO account
          (company_id, account_group_id, name, code, schedule_iii_head, opening_balance,
           opening_balance_type, is_system, is_predefined, ledger_kind, is_party, party_type,
           bill_wise_enabled,
           cost_centre_mode_override, profit_centre_mode_override,
           default_cost_centre_id, default_profit_centre_id
           ${caps.accountGroupApplicability ? sql`, cc_applicability_override, pc_applicability_override` : sql``}
           ${caps.hasPickupHydrationCols ? sql`, default_split_template_id` : sql``})
        VALUES
          (${scope.companyId}::uuid, ${input.groupId}::uuid, ${name},
           ${code}, ${scheduleIiiHead}, ${openingAmount}::numeric, ${openingType},
           false, false, ${derivedKind}, ${subtreePartyType !== null}, ${subtreePartyType},
           ${input.billWiseEnabled ?? subtreePartyType !== null},
           ${effectiveCcMode},
           ${effectivePcMode},
           ${input.defaultCostCentreId ? sql`${input.defaultCostCentreId}::uuid` : sql`NULL`},
           ${input.defaultProfitCentreId ? sql`${input.defaultProfitCentreId}::uuid` : sql`NULL`}
           ${caps.accountGroupApplicability ? sql`, ${effectiveCcApp}, ${effectivePcApp}` : sql``}
           ${caps.hasPickupHydrationCols ? sql`, ${input.defaultSplitTemplateId ? sql`${input.defaultSplitTemplateId}::uuid` : sql`NULL`}` : sql``})
        RETURNING id
      `);
      const created = rows[0];
      if (!created) throw new Error("The account could not be created.");
      await ledgerDup.logOverride(created.id);
      await rebuildLedgerBalance(tx, scope.companyId, created.id);
      await recordAuditLogInTx(tx, {
        companyId: scope.companyId,
        userId: scope.userId,
        action: "create",
        entityType: "account",
        entityId: created.id,
        changes: {
          after: {
            name,
            groupId: input.groupId,
            code,
            scheduleIiiHead,
            openingBalance: openingAmount,
            openingBalanceType: openingType,
            asOfDate: input.asOfDate ?? null,
          },
        },
      });
      return created;
    },
  );
  return created;
}

export async function updateLedger(
  scope: ReportScope,
  input: {
    id: string;
    name: string;
    groupId: string;
    code?: string | null;
    scheduleIiiHead?: string | null;
    billWiseEnabled?: boolean;
    confirmReclassify?: boolean;
    costCentreModeOverride?: "none" | "optional" | "mandatory" | null;
    profitCentreModeOverride?: "none" | "optional" | "mandatory" | null;
    ccApplicabilityOverride?: LedgerCcApplicability | null;
    pcApplicabilityOverride?: LedgerCcApplicability | null;
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
    defaultSplitTemplateId?: string | null;
    acknowledgeSimilar?: boolean;
    acknowledgedMatchIds?: string[];
    enforceSoftAck?: boolean;
    overrideReason?: string | null;
    userRole?: string | null;
    importBatchId?: string | null;
    bypassRbacCheck?: boolean;
  },
): Promise<void> {
  assertUuid(input.id, "account");
  const name = validateName(input.name);
  await assertGroupInCompany(scope, input.groupId);
  const code =
    input.code !== undefined
      ? input.code?.trim().toUpperCase() || null
      : undefined;
  const scheduleIiiHead =
    input.scheduleIiiHead !== undefined
      ? input.scheduleIiiHead?.trim() || null
      : undefined;

  let reclassifyInfo: LedgerReclassifyPreview | null = null;
  const preCheck = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    (tx) =>
      tx.execute<{ account_group_id: string }>(sql`
      SELECT account_group_id::text FROM account
      WHERE company_id = ${scope.companyId}::uuid AND id = ${input.id}::uuid LIMIT 1
    `),
  );
  if (preCheck[0] && preCheck[0].account_group_id !== input.groupId) {
    reclassifyInfo = await previewLedgerReclassification(scope, {
      ledgerId: input.id,
      targetGroupId: input.groupId,
    });
    if (!reclassifyInfo.allowed) {
      throw new Error(
        reclassifyInfo.blockedReason ?? "Reclassification is not allowed.",
      );
    }
    if (reclassifyInfo.requiresConfirmation && !input.confirmReclassify) {
      throw new Error(
        "Confirm the statement impact before changing this ledger's group.",
      );
    }
  }

  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const accounts = await tx.execute<AccountSqlRow>(sql`
      SELECT a.id, a.name, a.account_group_id, g.name AS account_group_name,
             a.is_system, a.is_predefined
      FROM account a
      JOIN account_group g
        ON g.id = a.account_group_id AND g.company_id = a.company_id
      WHERE a.company_id = ${scope.companyId}::uuid
        AND a.id = ${input.id}::uuid
      FOR UPDATE OF a
    `);
    const account = accounts[0];
    if (!account) throw new Error("This account no longer exists.");
    if (account.is_system || account.is_predefined) {
      throw new Error("Predefined accounts cannot be edited here.");
    }
    await enforceDuplicatesInTx(
      tx,
      scope,
      "ledger",
      { name, code: code ?? null },
      {
        excludeId: input.id,
        createdRecordId: input.id,
        acknowledgeSimilar: input.acknowledgeSimilar,
        acknowledgedMatchIds: input.acknowledgedMatchIds,
        enforceSoftAck: input.enforceSoftAck,
        overrideReason: input.overrideReason,
        userRole: input.userRole,
        importBatchId: input.importBatchId,
        bypassRbacCheck: input.bypassRbacCheck,
      },
    );
    const caps = await getCpcSchemaCapsInTx(tx);
    const nextCcMode =
      input.costCentreModeOverride !== undefined
        ? input.costCentreModeOverride
        : applicabilityToLegacyMode(input.ccApplicabilityOverride);
    const nextPcMode =
      input.profitCentreModeOverride !== undefined
        ? input.profitCentreModeOverride
        : applicabilityToLegacyMode(input.pcApplicabilityOverride);
    const nextCcApp =
      input.ccApplicabilityOverride !== undefined
        ? input.ccApplicabilityOverride
        : legacyModeToApplicability(input.costCentreModeOverride);
    const nextPcApp =
      input.pcApplicabilityOverride !== undefined
        ? input.pcApplicabilityOverride
        : legacyModeToApplicability(input.profitCentreModeOverride);
    await tx.execute(sql`
      UPDATE account
      SET name = ${name},
          account_group_id = ${input.groupId}::uuid,
          ${code !== undefined ? sql`code = ${code},` : sql``}
          ${scheduleIiiHead !== undefined ? sql`schedule_iii_head = ${scheduleIiiHead},` : sql``}
          ${input.billWiseEnabled !== undefined ? sql`bill_wise_enabled = ${input.billWiseEnabled},` : sql``}
          ${nextCcMode !== undefined ? sql`cost_centre_mode_override = ${nextCcMode},` : sql``}
          ${nextPcMode !== undefined ? sql`profit_centre_mode_override = ${nextPcMode},` : sql``}
          ${
            caps.accountGroupApplicability && nextCcApp !== undefined
              ? sql`cc_applicability_override = ${nextCcApp},`
              : sql``
          }
          ${
            caps.accountGroupApplicability && nextPcApp !== undefined
              ? sql`pc_applicability_override = ${nextPcApp},`
              : sql``
          }
          ${
            input.defaultCostCentreId !== undefined
              ? sql`default_cost_centre_id = ${input.defaultCostCentreId ? sql`${input.defaultCostCentreId}::uuid` : sql`NULL`},`
              : sql``
          }
          ${
            input.defaultProfitCentreId !== undefined
              ? sql`default_profit_centre_id = ${input.defaultProfitCentreId ? sql`${input.defaultProfitCentreId}::uuid` : sql`NULL`},`
              : sql``
          }
          ${
            caps.hasPickupHydrationCols &&
            input.defaultSplitTemplateId !== undefined
              ? sql`default_split_template_id = ${input.defaultSplitTemplateId ? sql`${input.defaultSplitTemplateId}::uuid` : sql`NULL`},`
              : sql``
          }
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${input.id}::uuid
    `);
    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: reclassifyInfo ? "reclassify" : "update",
      entityType: "account",
      entityId: input.id,
      changes: {
        before: {
          name: account.name,
          groupId: account.account_group_id,
          groupName: account.account_group_name,
          statement: reclassifyInfo?.beforeStatement ?? null,
        },
        after: {
          name,
          groupId: input.groupId,
          groupName: reclassifyInfo?.toGroupName ?? null,
          statement: reclassifyInfo?.afterStatement ?? null,
        },
      },
    });
  });
}

export async function updateLedgerAnalysisDefaults(
  scope: ReportScope,
  input: {
    id: string;
    costCentreModeOverride?: "none" | "optional" | "mandatory" | null;
    profitCentreModeOverride?: "none" | "optional" | "mandatory" | null;
    ccApplicabilityOverride?: LedgerCcApplicability | null;
    pcApplicabilityOverride?: LedgerCcApplicability | null;
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
    defaultSplitTemplateId?: string | null;
  },
): Promise<void> {
  assertUuid(input.id, "account");
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const caps = await getCpcSchemaCapsInTx(tx);
    const rows = await tx.execute<{
      id: string;
      cost_centre_mode_override: string | null;
      profit_centre_mode_override: string | null;
      cc_applicability_override: string | null;
      pc_applicability_override: string | null;
      default_cost_centre_id: string | null;
      default_profit_centre_id: string | null;
      default_split_template_id: string | null;
    }>(sql`
      SELECT id::text, cost_centre_mode_override, profit_centre_mode_override,
        ${
          caps.accountGroupApplicability
            ? sql`cc_applicability_override, pc_applicability_override,`
            : sql`NULL::text AS cc_applicability_override, NULL::text AS pc_applicability_override,`
        }
        default_cost_centre_id::text, default_profit_centre_id::text,
        ${
          caps.hasPickupHydrationCols
            ? sql`default_split_template_id::text`
            : sql`NULL::text AS default_split_template_id`
        }
      FROM account
      WHERE company_id = ${scope.companyId}::uuid AND id = ${input.id}::uuid
      LIMIT 1
    `);
    const cur = rows[0];
    if (!cur) throw new Error("This account no longer exists.");
    const nextCcMode =
      input.costCentreModeOverride !== undefined
        ? input.costCentreModeOverride
        : input.ccApplicabilityOverride !== undefined
          ? (applicabilityToLegacyMode(input.ccApplicabilityOverride) ?? null)
          : cur.cost_centre_mode_override;
    const nextPcMode =
      input.profitCentreModeOverride !== undefined
        ? input.profitCentreModeOverride
        : input.pcApplicabilityOverride !== undefined
          ? (applicabilityToLegacyMode(input.pcApplicabilityOverride) ?? null)
          : cur.profit_centre_mode_override;
    const nextCcApp =
      input.ccApplicabilityOverride !== undefined
        ? input.ccApplicabilityOverride
        : input.costCentreModeOverride !== undefined
          ? (legacyModeToApplicability(input.costCentreModeOverride) ?? null)
          : cur.cc_applicability_override;
    const nextPcApp =
      input.pcApplicabilityOverride !== undefined
        ? input.pcApplicabilityOverride
        : input.profitCentreModeOverride !== undefined
          ? (legacyModeToApplicability(input.profitCentreModeOverride) ?? null)
          : cur.pc_applicability_override;
    await tx.execute(sql`
      UPDATE account
      SET
        cost_centre_mode_override = ${nextCcMode},
        profit_centre_mode_override = ${nextPcMode},
        ${
          caps.accountGroupApplicability
            ? sql`cc_applicability_override = ${nextCcApp}, pc_applicability_override = ${nextPcApp},`
            : sql``
        }
        default_cost_centre_id = ${
          (
            input.defaultCostCentreId !== undefined
              ? input.defaultCostCentreId
              : cur.default_cost_centre_id
          )
            ? sql`${input.defaultCostCentreId !== undefined ? input.defaultCostCentreId : cur.default_cost_centre_id}::uuid`
            : sql`NULL`
        },
        default_profit_centre_id = ${
          (
            input.defaultProfitCentreId !== undefined
              ? input.defaultProfitCentreId
              : cur.default_profit_centre_id
          )
            ? sql`${input.defaultProfitCentreId !== undefined ? input.defaultProfitCentreId : cur.default_profit_centre_id}::uuid`
            : sql`NULL`
        },
        ${
          caps.hasPickupHydrationCols &&
          input.defaultSplitTemplateId !== undefined
            ? sql`default_split_template_id = ${input.defaultSplitTemplateId ? sql`${input.defaultSplitTemplateId}::uuid` : sql`NULL`},`
            : sql``
        }
        updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid AND id = ${input.id}::uuid
    `);
    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "update_analysis_defaults",
      entityType: "account",
      entityId: input.id,
      changes: { before: cur, after: input },
    });
  });
}

export async function deleteLedger(
  scope: ReportScope,
  accountId: string,
): Promise<void> {
  assertUuid(accountId, "account");
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const accounts = await tx.execute<
      AccountSqlRow & { opening_balance: string }
    >(
      sql`
        SELECT a.id, a.name, a.account_group_id,
               g.name AS account_group_name, a.is_system, a.is_predefined,
               a.opening_balance::text
        FROM account a
        JOIN account_group g
          ON g.id = a.account_group_id AND g.company_id = a.company_id
        WHERE a.company_id = ${scope.companyId}::uuid
          AND a.id = ${accountId}::uuid
        FOR UPDATE OF a
      `,
    );
    const account = accounts[0];
    if (!account) throw new Error("This account no longer exists.");
    if (account.is_system || account.is_predefined) {
      throw new Error("Predefined accounts cannot be deleted.");
    }

    const references = await tx.execute<{ is_used: boolean }>(sql`
      SELECT (
        EXISTS (
          SELECT 1 FROM voucher_line vl
          WHERE vl.company_id = ${scope.companyId}::uuid
            AND vl.account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM account_opening_bill ob
          WHERE ob.company_id = ${scope.companyId}::uuid
            AND ob.account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM bank_account ba
          WHERE ba.company_id = ${scope.companyId}::uuid
            AND ba.ledger_account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM bank_rule br
          WHERE br.company_id = ${scope.companyId}::uuid
            AND br.account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM bank_statement_row bsr
          WHERE bsr.company_id = ${scope.companyId}::uuid
            AND bsr.category_account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM bill_allocation bill
          WHERE bill.company_id = ${scope.companyId}::uuid
            AND bill.account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM bill_references brf
          WHERE brf.company_id = ${scope.companyId}::uuid
            AND brf.ledger_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM purchase_order po
          WHERE po.company_id = ${scope.companyId}::uuid
            AND po.supplier_account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM goods_receipt_note grn
          WHERE grn.company_id = ${scope.companyId}::uuid
            AND grn.supplier_account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM sales_quotation sq
          WHERE sq.company_id = ${scope.companyId}::uuid
            AND sq.customer_account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM sales_order so
          WHERE so.company_id = ${scope.companyId}::uuid
            AND so.customer_account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM delivery_note dn
          WHERE dn.company_id = ${scope.companyId}::uuid
            AND dn.customer_account_id = ${accountId}::uuid
        ) OR EXISTS (
          SELECT 1 FROM stock_item si
          WHERE si.company_id = ${scope.companyId}::uuid
            AND (
              si.income_account_id = ${accountId}::uuid
              OR si.expense_account_id = ${accountId}::uuid
              OR si.asset_account_id = ${accountId}::uuid
              OR si.preferred_supplier_id = ${accountId}::uuid
            )
        ) OR EXISTS (
          SELECT 1 FROM stock_config sc
          WHERE sc.company_id = ${scope.companyId}::uuid
            AND (
              sc.stock_account_id = ${accountId}::uuid
              OR sc.cogs_account_id = ${accountId}::uuid
              OR sc.opening_account_id = ${accountId}::uuid
              OR sc.difference_account_id = ${accountId}::uuid
            )
        ) OR EXISTS (
          SELECT 1 FROM account_balance ab
          WHERE ab.company_id = ${scope.companyId}::uuid
            AND ab.account_id = ${accountId}::uuid
            AND (ab.debit_total <> 0 OR ab.credit_total <> 0 OR ab.net_balance <> 0)
        )
      ) AS is_used
    `);
    if (
      !new Decimal(account.opening_balance).isZero() ||
      references[0]?.is_used === true
    ) {
      throw new Error(
        "This account is in use or has a balance. Clear its references and balances before deleting it.",
      );
    }

    await tx.execute(sql`
      DELETE FROM account_balance
      WHERE company_id = ${scope.companyId}::uuid
        AND account_id = ${accountId}::uuid
    `);
    await tx.execute(sql`
      DELETE FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${accountId}::uuid
    `);
    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "delete",
      entityType: "account",
      entityId: accountId,
      changes: { before: { name: account.name } },
    });
  });
}

export async function mergeLedgers(
  scope: ReportScope,
  input: { keepAccountId: string; mergeAccountId: string },
): Promise<{ movedVoucherLines: number }> {
  const { keepAccountId, mergeAccountId } = input;
  assertUuid(keepAccountId, "account to keep");
  assertUuid(mergeAccountId, "account to merge");
  if (keepAccountId === mergeAccountId) {
    throw new Error("Choose two different accounts to merge.");
  }

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(
        hashtext(${scope.companyId} || ':opening-balances')
      )
    `);
    for (const accountId of [keepAccountId, mergeAccountId].sort()) {
      await tx.execute(sql`
        SELECT pg_advisory_xact_lock(hashtext(${scope.companyId} || ':' || ${accountId}))
      `);
    }

    const accounts = await tx.execute<{
      id: string;
      name: string;
      account_group_id: string;
      opening_balance: string;
      opening_balance_type: "Dr" | "Cr";
      is_system: boolean;
      is_predefined: boolean;
      is_party: boolean;
    }>(sql`
      SELECT a.id, a.name, a.account_group_id, a.opening_balance::text,
             a.opening_balance_type, a.is_system, a.is_predefined, a.is_party
      FROM account a
      WHERE a.company_id = ${scope.companyId}::uuid
        AND a.id IN (${keepAccountId}::uuid, ${mergeAccountId}::uuid)
      ORDER BY a.id
      FOR UPDATE OF a
    `);
    const keep = accounts.find((account) => account.id === keepAccountId);
    const merge = accounts.find((account) => account.id === mergeAccountId);
    if (!keep || !merge) {
      throw new Error("Both accounts must exist in this company.");
    }
    if (
      keep.is_system ||
      keep.is_predefined ||
      merge.is_system ||
      merge.is_predefined
    ) {
      throw new Error("Predefined accounts cannot be merged.");
    }
    if (keep.is_party || merge.is_party) {
      throw new Error("Party accounts must be merged from the Parties screen.");
    }
    if (keep.account_group_id !== merge.account_group_id) {
      throw new Error("Accounts must belong to the same group to be merged.");
    }

    const openingBalance = (account: typeof keep) =>
      new Decimal(account.opening_balance).mul(
        account.opening_balance_type === "Cr" ? -1 : 1,
      );
    const mergedOpeningBalance = openingBalance(keep).plus(
      openingBalance(merge),
    );
    const mergedOpeningBalanceType = mergedOpeningBalance.isNegative()
      ? "Cr"
      : "Dr";
    await tx.execute(sql`
      UPDATE account
      SET opening_balance = ${mergedOpeningBalance.abs().toFixed(2)}::numeric,
          opening_balance_type = ${mergedOpeningBalanceType},
          code = COALESCE(code, (
            SELECT code FROM account
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${mergeAccountId}::uuid
          )),
          description = COALESCE(description, (
            SELECT description FROM account
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${mergeAccountId}::uuid
          )),
          updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${keepAccountId}::uuid
    `);

    const movedLines = await tx.execute<{ id: string }>(sql`
      UPDATE voucher_line
      SET account_id = ${keepAccountId}::uuid
      WHERE company_id = ${scope.companyId}::uuid
        AND account_id = ${mergeAccountId}::uuid
      RETURNING id
    `);
    await tx.execute(sql`
      UPDATE account_opening_bill
      SET account_id = ${keepAccountId}::uuid
      WHERE company_id = ${scope.companyId}::uuid
        AND account_id = ${mergeAccountId}::uuid
    `);
    await tx.execute(sql`
      UPDATE bill_allocation
      SET account_id = ${keepAccountId}::uuid
      WHERE company_id = ${scope.companyId}::uuid
        AND account_id = ${mergeAccountId}::uuid
    `);
    await tx.execute(sql`
      UPDATE bank_account
      SET ledger_account_id = ${keepAccountId}::uuid
      WHERE company_id = ${scope.companyId}::uuid
        AND ledger_account_id = ${mergeAccountId}::uuid
    `);
    await tx.execute(sql`
      UPDATE bank_rule
      SET account_id = ${keepAccountId}::uuid
      WHERE company_id = ${scope.companyId}::uuid
        AND account_id = ${mergeAccountId}::uuid
    `);
    await tx.execute(sql`
      UPDATE bank_statement_row
      SET category_account_id = ${keepAccountId}::uuid
      WHERE company_id = ${scope.companyId}::uuid
        AND category_account_id = ${mergeAccountId}::uuid
    `);
    await rebuildLedgerBalance(tx, scope.companyId, keepAccountId);
    await tx.execute(sql`
      DELETE FROM account_balance
      WHERE company_id = ${scope.companyId}::uuid
        AND account_id = ${mergeAccountId}::uuid
    `);
    await tx.execute(sql`
      DELETE FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND id = ${mergeAccountId}::uuid
    `);
    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "merge",
      entityType: "account",
      entityId: keepAccountId,
      changes: {
        mergedAccount: { id: merge.id, name: merge.name },
        movedVoucherLines: movedLines.length,
        openingBalance: {
          amount: mergedOpeningBalance.abs().toFixed(2),
          type: mergedOpeningBalanceType,
        },
      },
    });
    return { movedVoucherLines: movedLines.length };
  });
}

export async function listLedgerVouchers(
  scope: ReportScope,
  accountId: string,
): Promise<LedgerVoucherEntryRow[]> {
  assertUuid(accountId, "account");
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const ledgerRows = await tx.execute<{
      voucher_id: string;
      voucher_number: string;
      voucher_type: string;
      date: string;
      narration: string | null;
      debit: string;
      credit: string;
    }>(sql`
      SELECT v.id AS voucher_id,
             v.voucher_number,
             v.voucher_type,
             v.date::text AS date,
             COALESCE(vl.narration, v.narration) AS narration,
             vl.debit::text AS debit,
             vl.credit::text AS credit
      FROM voucher_line vl
      JOIN voucher v
        ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      WHERE vl.company_id = ${scope.companyId}::uuid
        AND vl.account_id = ${accountId}::uuid
        AND v.status = 'posted'
        AND v.is_cancelled = false
      ORDER BY v.date DESC, v.created_at DESC
      LIMIT 100
    `);

    return ledgerRows.map((r) => ({
      voucherId: r.voucher_id,
      voucherNumber: r.voucher_number,
      voucherType: r.voucher_type,
      date: r.date,
      narration: r.narration,
      debit: r.debit,
      credit: r.credit,
    }));
  });
}

export interface MergePreview {
  keepAccountId: string;
  keepName: string;
  mergeAccountId: string;
  mergeName: string;
  voucherLineCount: number;
  openBillCount: number;
  combinedOpeningBalance: string;
  combinedOpeningBalanceType: "Dr" | "Cr";
}

export async function previewMergeLedgers(
  scope: ReportScope,
  input: { keepAccountId: string; mergeAccountId: string },
): Promise<MergePreview> {
  assertUuid(input.keepAccountId, "account to keep");
  assertUuid(input.mergeAccountId, "account to merge");
  if (input.keepAccountId === input.mergeAccountId) {
    throw new Error("Choose two different accounts to merge.");
  }

  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const accounts = await tx.execute<{
      id: string;
      name: string;
      account_group_id: string;
      opening_balance: string;
      opening_balance_type: "Dr" | "Cr";
      is_system: boolean;
      is_predefined: boolean;
      is_party: boolean;
    }>(sql`
      SELECT id, name, account_group_id, opening_balance::text,
             opening_balance_type, is_system, is_predefined, is_party
      FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND id IN (${input.keepAccountId}::uuid, ${input.mergeAccountId}::uuid)
    `);
    const keep = accounts.find((a) => a.id === input.keepAccountId);
    const merge = accounts.find((a) => a.id === input.mergeAccountId);
    if (!keep || !merge)
      throw new Error("Both accounts must exist in this company.");
    if (
      keep.is_system ||
      keep.is_predefined ||
      merge.is_system ||
      merge.is_predefined
    ) {
      throw new Error("Predefined system accounts cannot be merged.");
    }
    if (keep.account_group_id !== merge.account_group_id) {
      throw new Error("Accounts must belong to the same group to be merged.");
    }

    const [vlCount] = await tx.execute<{ cnt: string }>(sql`
      SELECT COUNT(*)::text AS cnt FROM voucher_line
      WHERE company_id = ${scope.companyId}::uuid AND account_id = ${merge.id}::uuid
    `);
    const [billCount] = await tx.execute<{ cnt: string }>(sql`
      SELECT COUNT(*)::text AS cnt FROM bill_allocation
      WHERE company_id = ${scope.companyId}::uuid AND account_id = ${merge.id}::uuid
    `);

    const signed = (row: typeof keep) =>
      new Decimal(row.opening_balance).mul(
        row.opening_balance_type === "Cr" ? -1 : 1,
      );
    const combined = signed(keep).plus(signed(merge));
    return {
      keepAccountId: keep.id,
      keepName: keep.name,
      mergeAccountId: merge.id,
      mergeName: merge.name,
      voucherLineCount: Number(vlCount?.cnt ?? "0"),
      openBillCount: Number(billCount?.cnt ?? "0"),
      combinedOpeningBalance: combined.abs().toFixed(2),
      combinedOpeningBalanceType: combined.isNegative() ? "Cr" : "Dr",
    };
  });
}

export async function archiveLedger(
  scope: ReportScope,
  accountId: string,
  archived: boolean,
): Promise<void> {
  assertUuid(accountId, "account");
  await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [acc] = await tx.execute<{
      id: string;
      name: string;
      is_system: boolean;
      is_predefined: boolean;
      opening_balance: string;
      opening_balance_type: string | null;
      net_balance: string | null;
      debit_total: string | null;
      credit_total: string | null;
    }>(sql`
      SELECT a.id, a.name, a.is_system, a.is_predefined,
             a.opening_balance::text, a.opening_balance_type,
             ab.net_balance::text, ab.debit_total::text, ab.credit_total::text
      FROM account a
      LEFT JOIN account_balance ab ON ab.account_id = a.id AND ab.company_id = a.company_id
      WHERE a.company_id = ${scope.companyId}::uuid AND a.id = ${accountId}::uuid
      FOR UPDATE OF a
    `);
    if (!acc) throw new Error("Account not found.");
    if (archived && (acc.is_system || acc.is_predefined)) {
      throw new Error("Protected system accounts cannot be archived.");
    }
    const signedOpening =
      acc.opening_balance_type === "Cr"
        ? new Decimal(acc.opening_balance ?? "0").neg()
        : new Decimal(acc.opening_balance ?? "0");
    const movementNet = new Decimal(acc.debit_total ?? "0").minus(
      acc.credit_total ?? "0",
    );
    const closing = signedOpening.plus(movementNet).abs();
    if (archived && !closing.isZero()) {
      throw new Error(
        `"${acc.name}" still has a closing balance of ₹${closing.toFixed(2)}. Clear it before archiving.`,
      );
    }
    if (archived) {
      const [openBillsRow] = await tx.execute<{ has_open: boolean }>(sql`
        SELECT EXISTS (
          SELECT 1 FROM bill_references
          WHERE company_id = ${scope.companyId}::uuid
            AND ledger_id = ${accountId}::uuid
            AND status = 'open'
        ) AS has_open
      `);
      if (openBillsRow?.has_open) {
        throw new Error(
          `"${acc.name}" has open bill references. Settle them before archiving.`,
        );
      }
    }
    await tx.execute(sql`
      UPDATE account SET is_archived = ${archived}, updated_at = NOW()
      WHERE company_id = ${scope.companyId}::uuid AND id = ${accountId}::uuid
    `);
    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: archived ? "archive" : "restore",
      entityType: "account",
      entityId: accountId,
      changes: { name: acc.name, isArchived: archived },
    });
  });
}

export async function exportChartOfAccountsCsv(
  scope: ReportScope,
): Promise<string> {
  const groups = await listAccountMasters(scope);
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [
    "Code,Account Name,Group,Nature,Schedule III Head,Opening Balance,Opening Type,Net Balance,Net Type,Status",
  ];
  for (const grp of groups) {
    for (const l of grp.ledgers) {
      lines.push(
        [
          esc(l.code ?? ""),
          esc(l.name),
          esc(grp.name),
          esc(grp.nature),
          esc(l.scheduleIiiHead ?? ""),
          esc(l.openingBalance),
          esc(l.openingBalanceType),
          esc(l.netBalance ?? l.openingBalance),
          esc(l.netBalanceType ?? l.openingBalanceType),
          esc(l.isArchived ? "Archived" : "Active"),
        ].join(","),
      );
    }
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export async function closeFiscalYearAndCarryForward(
  scope: ReportScope,
  input: { fromDate: IsoDate; toDate: IsoDate; lockPeriod?: boolean },
): Promise<{
  voucherId: string;
  voucherNumber: string;
  netResult: string;
  resultType: "Profit" | "Loss";
}> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const [retained] = await tx.execute<{ id: string }>(sql`
      SELECT id FROM account
      WHERE company_id = ${scope.companyId}::uuid
        AND (code = 'RETAINED' OR LOWER(name) = 'retained earnings')
      LIMIT 1
    `);
    if (!retained) {
      throw new Error(
        "Retained Earnings ledger is missing. Refresh your Chart of Accounts first.",
      );
    }

    // Compute closing period Income vs Expense net balance per nominal ledger
    const nominalRows = await tx.execute<{
      account_id: string;
      account_name: string;
      nature: string;
      net_dr_minus_cr: string;
    }>(sql`
      SELECT a.id AS account_id,
             a.name AS account_name,
             g.nature,
             COALESCE(SUM(vl.debit - vl.credit), 0)::text AS net_dr_minus_cr
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      JOIN account a ON a.id = vl.account_id
      JOIN account_group g ON g.id = a.account_group_id
      WHERE v.company_id = ${scope.companyId}::uuid
        AND v.status = 'posted'
        AND v.is_cancelled = false
        AND v.date >= ${input.fromDate}::date
        AND v.date <= ${input.toDate}::date
        AND g.nature IN ('income', 'expense')
      GROUP BY a.id, a.name, g.nature
      HAVING COALESCE(SUM(vl.debit - vl.credit), 0) <> 0
    `);

    if (nominalRows.length === 0) {
      throw new Error(
        `No Income or Expense activity found between ${input.fromDate} and ${input.toDate} to close.`,
      );
    }

    const journalLines: Array<{
      accountId: string;
      debit: string;
      credit: string;
      narration: string;
    }> = [];
    let netProfit = new Decimal(0);

    for (const r of nominalRows) {
      const bal = new Decimal(r.net_dr_minus_cr || "0");
      if (bal.isZero()) continue;
      // Credit balances (income) need Debit to zero; Debit balances (expense) need Credit to zero.
      if (bal.isNegative()) {
        const amt = bal.abs();
        netProfit = netProfit.plus(amt);
        journalLines.push({
          accountId: r.account_id,
          debit: amt.toFixed(2),
          credit: "0.00",
          narration: `FY closing transfer — ${r.account_name}`,
        });
      } else {
        netProfit = netProfit.minus(bal);
        journalLines.push({
          accountId: r.account_id,
          debit: "0.00",
          credit: bal.toFixed(2),
          narration: `FY closing transfer — ${r.account_name}`,
        });
      }
    }

    if (!netProfit.isZero()) {
      journalLines.push({
        accountId: retained.id,
        debit: netProfit.isNegative() ? netProfit.abs().toFixed(2) : "0.00",
        credit: netProfit.gt(0) ? netProfit.toFixed(2) : "0.00",
        narration: `Net ${netProfit.gte(0) ? "Profit" : "Loss"} carried forward (${input.fromDate} to ${input.toDate})`,
      });
    }

    const posted = await createAndPostVoucher(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      voucherType: "journal",
      date: input.toDate,
      narration: `Year-end P&L closing & carry-forward (${input.fromDate} to ${input.toDate})`,
      isInvoice: false,
      lines: journalLines,
    });

    if (input.lockPeriod) {
      await tx.execute(sql`
        INSERT INTO period_lock (company_id, locked_upto_date)
        VALUES (${scope.companyId}::uuid, ${input.toDate}::date)
      `);
    }

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "fy_close",
      entityType: "fiscal_year",
      entityId: posted.id,
      changes: {
        fromDate: input.fromDate,
        toDate: input.toDate,
        netResult: netProfit.abs().toFixed(2),
        resultType: netProfit.gte(0) ? "Profit" : "Loss",
        locked: Boolean(input.lockPeriod),
      },
    });

    return {
      voucherId: posted.id,
      voucherNumber: posted.voucherNumber,
      netResult: netProfit.abs().toFixed(2),
      resultType: netProfit.gte(0) ? "Profit" : "Loss",
    };
  });
}

export * from "./import";
export * from "./onboarding";
