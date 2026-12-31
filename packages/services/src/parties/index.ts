import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  createDb,
  createSql,
  recordAuditLogInTx,
  withTenantTx,
  ensureCompanyMasters,
} from "@coridawn/db";
import { validateGstin, isValidPan, resolvePartyPan } from "@coridawn/tax";
import {
  type AgeingBucket,
  type IsoDate,
  type Money,
  type OutstandingRow,
  type ReportScope,
} from "@coridawn/contracts";
import { rebuildLedgerBalance } from "../accounts";
import { enforceDuplicatesInTx } from "../duplicates/guard";
import { createReportQueries } from "../report-queries";
import {
  parsePartyImport,
  type PartyImportProblem,
  type PartyImportRow,
  type PartyImportUpload,
} from "./import";
import { geocodeIndianAddress } from "../integrations/google-maps";
import { GST_STATE_MAP } from "@coridawn/tax";
import { getCpcSchemaCapsInTx } from "../cpc/schema-compat";
import { parseAndMigratePartyAddressContact } from "./address-parser";

export {
  parsePartyImport,
  type ParsedPartyImport,
  type PartyImportProblem,
  type PartyImportRow,
  type PartyImportUpload,
} from "./import";
export { parseAndMigratePartyAddressContact };

const pgClient = createSql();
const reports = createReportQueries();

type Tx = ReturnType<typeof createDb>;

export type PartySide = "debtor" | "creditor";

const BUCKETS: AgeingBucket[] = [
  "current",
  "days_1_30",
  "days_31_60",
  "days_61_90",
  "over_90",
];

const EMPTY_BUCKETS: Record<AgeingBucket, Money> = {
  current: "0.00",
  days_1_30: "0.00",
  days_31_60: "0.00",
  days_61_90: "0.00",
  over_90: "0.00",
};

export type PartyRow = {
  accountId: string;
  name: string;
  side: PartySide;
  groupId: string;
  groupName: string;
  groupPath: string;
  openingBalance: Money;
  openingBalanceType: "Dr" | "Cr";
  netBalance: Money;
  netBalanceType: "Dr" | "Cr";
  createdAt: string | null;
  gstin: string | null;
  gstinStatus?: string | null;
  gstinVerifiedAt?: string | null;
  gstTaxpayerType?: string | null;
  gstConstitution?: string | null;
  gstRegistrationType?: string | null;
  gstReturnStatus?: {
    filingFrequency?: string;
    latestGstr1Period?: string | null;
    latestGstr3bPeriod?: string | null;
    itcRiskStatus?: "itc_safe" | "itc_at_risk" | "unknown";
    itcRiskReason?: string;
    verifiedAt?: string;
  } | null;
  pan: string | null;
  panVerifiedAt?: string | null;
  panStatus?: string | null;
  aadhaarSeedingStatus?: string | null;
  msmeNumber?: string | null;
  msmeCategory?: "micro" | "small" | "medium" | null;
  msmeVerifiedAt?: string | null;
  defaultTdsSection: string | null;
  defaultTcsSection: string | null;
  entityStatus: "individual_huf" | "company_firm_other" | null;
  stateCode: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  pincode?: string | null;
  placeId?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  geoRefreshedAt?: string | null;
  geocodePrecision?: string | null;
  phoneExtractedReview?: boolean;
  contactPerson: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  bankBranch?: string | null;
  bankAccountVerifiedAt?: string | null;
  bankBeneficiaryName?: string | null;
  creditLimit: Money | null;
  creditPeriodDays: number | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  defaultGodownId?: string | null;
  defaultSalesperson?: string | null;
  defaultExpenseLedgerId?: string | null;
  billWiseEnabled: boolean;
  notes: string | null;
  /** What is still owed (debtor) or owing (creditor) at the query date. */
  outstanding: Money;
  overdue: Money;
  buckets: Record<AgeingBucket, Money>;
  openBillCount: number;
  lastEntryDate: IsoDate | null;
};

export interface PartyProfile {
  party: PartyRow | null;
  /** Documents and money movements through this ledger, newest first. */
  entries: Array<{
    voucherId: string;
    voucherNumber: string;
    voucherType: string;
    date: IsoDate;
    narration: string | null;
    debit: Money;
    credit: Money;
    balance: Money;
    balanceType: "Dr" | "Cr";
  }>;
  /** Total still owed on this side of the books. */
  balanceCleared: boolean;
}

export interface PartyInput {
  name?: string;
  groupId?: string | null;
  openingBalance?: string | null;
  openingBalanceType?: "Dr" | "Cr" | null;
  gstin?: string | null;
  pan?: string | null;
  msmeNumber?: string | null;
  msmeCategory?: "micro" | "small" | "medium" | null;
  defaultTdsSection?: string | null;
  defaultTcsSection?: string | null;
  entityStatus?: "individual_huf" | "company_firm_other" | null;
  stateCode?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  pincode?: string | null;
  placeId?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  geoRefreshedAt?: string | null;
  geocodePrecision?: string | null;
  contactPerson?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankIfsc?: string | null;
  bankBranch?: string | null;
  creditLimit?: string | null;
  creditPeriodDays?: number | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  defaultGodownId?: string | null;
  defaultSalesperson?: string | null;
  defaultExpenseLedgerId?: string | null;
  billWiseEnabled?: boolean;
  notes?: string | null;
  code?: string | null;
  alias?: string | null;
  acknowledgeSimilar?: boolean;
  acknowledgedMatchIds?: string[];
  enforceSoftAck?: boolean;
  overrideReason?: string | null;
  userRole?: string | null;
  importBatchId?: string | null;
  bypassRbacCheck?: boolean;
}

export type ReminderDraft = {
  id: string;
  partyAccountId: string;
  partyName: string;
  channel: "whatsapp" | "email" | "sms";
  subject: string | null;
  body: string;
  amountDue: Money | null;
  createdAt: string;
};

export type PartyImportResult = {
  inserted: number;
  problems: PartyImportProblem[];
};

export type PartyImportPreview = {
  rows: Array<Pick<PartyImportRow, "line" | "name" | "side">>;
  problems: PartyImportProblem[];
};

type PartySqlRow = {
  id: string;
  name: string;
  party_type: string | null;
  account_group_id: string;
  group_name: string;
  opening_balance: string;
  opening_balance_type: "Dr" | "Cr";
  net_balance: string;
  net_balance_type: "Dr" | "Cr";
  created_at: string | null;
  gstin: string | null;
  gstin_status: string | null;
  gstin_verified_at: string | null;
  gst_taxpayer_type: string | null;
  gst_constitution: string | null;
  gst_registration_type: string | null;
  gst_return_status: PartyRow["gstReturnStatus"];
  pan: string | null;
  pan_verified_at: string | null;
  pan_status: string | null;
  aadhaar_seeding_status: string | null;
  msme_number: string | null;
  msme_category: "micro" | "small" | "medium" | null;
  msme_verified_at: string | null;
  default_tds_section: string | null;
  default_tcs_section: string | null;
  entity_status: "individual_huf" | "company_firm_other" | null;
  state_code: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  pincode: string | null;
  place_id: string | null;
  latitude: string | null;
  longitude: string | null;
  geo_refreshed_at: string | null;
  geocode_precision: string | null;
  phone_extracted_review: boolean | null;
  contact_person: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_ifsc: string | null;
  bank_branch: string | null;
  bank_account_verified_at: string | null;
  bank_beneficiary_name: string | null;
  credit_limit: string | null;
  credit_period_days: number | null;
  default_cost_centre_id: string | null;
  default_profit_centre_id: string | null;
  default_godown_id: string | null;
  default_salesperson: string | null;
  default_expense_ledger_id: string | null;
  bill_wise_enabled: boolean | null;
  description: string | null;
};

/** Reads a row back from `RETURNING` without leaving an unchecked index. */
function one<T>(rows: T[], what: string): T {
  const row = rows[0];
  if (!row) throw new Error(`${what} could not be saved.`);
  return row;
}

async function audit(
  tx: Tx,
  scope: ReportScope,
  entry: {
    action: "create" | "update" | "delete" | "inactivate";
    entityId: string;
    changes: Record<string, unknown>;
    entityType?: string;
  },
): Promise<void> {
  await recordAuditLogInTx(tx, {
    companyId: scope.companyId,
    userId: scope.userId,
    action: entry.action,
    entityType: entry.entityType ?? "party",
    entityId: entry.entityId,
    changes: entry.changes,
  });
}

/**
 * Party master data lives on the ledger itself (`account.is_party`), which is
 * what the vouchers and the ageing reports already key on. The richer `party*`
 * tables stay unused rather than becoming a second copy of the same facts.
 */
export interface PartyService {
  previewParties(
    scope: ReportScope,
    upload: PartyImportUpload,
  ): Promise<PartyImportPreview>;
  importParties(
    scope: ReportScope,
    upload: PartyImportUpload,
  ): Promise<PartyImportResult>;
  listParties(
    scope: ReportScope,
    options?: {
      side?: PartySide;
      search?: string;
      asOf?: IsoDate;
      groupId?: string;
      includeSubgroups?: boolean;
    },
  ): Promise<PartyRow[]>;
  getParty(
    scope: ReportScope,
    accountId: string,
    options?: { asOf?: IsoDate },
  ): Promise<PartyProfile>;
  createParty(
    scope: ReportScope,
    side: PartySide,
    input: PartyInput,
  ): Promise<PartyRow>;
  updateParty(
    scope: ReportScope,
    accountId: string,
    input: PartyInput,
  ): Promise<PartyRow>;
  /** Never sends anything: the reminder is a draft the owner has to approve. */
  createReminderDraft(
    scope: ReportScope,
    input: {
      partyAccountId: string;
      channel: ReminderDraft["channel"];
      subject?: string | null;
      body: string;
    },
  ): Promise<ReminderDraft>;
  listReminderDrafts(
    scope: ReportScope,
    accountId?: string,
  ): Promise<ReminderDraft[]>;
  mergeParties(
    scope: ReportScope,
    input: { keepAccountId: string; mergeAccountId: string },
  ): Promise<{ movedBills: number }>;
}

export function createPartyService(): PartyService {
  async function groupPathsForCompany(
    tx: Tx,
    companyId: string,
  ): Promise<Map<string, string>> {
    const groups = await tx.execute<{
      id: string;
      name: string;
      parent_id: string | null;
    }>(sql`
      SELECT id::text, name, parent_id::text
      FROM account_group
      WHERE company_id = ${companyId}::uuid
    `);
    const byId = new Map(groups.map((g) => [g.id, g]));
    const paths = new Map<string, string>();
    for (const g of groups) {
      const segs: string[] = [];
      const seen = new Set<string>();
      let cur: (typeof groups)[number] | undefined = g;
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        segs.unshift(cur.name);
        cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
      }
      paths.set(g.id, segs.join(" › "));
    }
    return paths;
  }

  async function resolvePartySubtreeGroupId(
    tx: Tx,
    companyId: string,
    side: PartySide,
    requestedGroupId?: string | null,
  ): Promise<string> {
    const requiredRootKey =
      side === "creditor" ? "sundry_creditors" : "sundry_debtors";
    const requiredLabel =
      side === "creditor" ? "Sundry Creditors" : "Sundry Debtors";

    if (!requestedGroupId?.trim()) {
      const roots = await tx.execute<{ id: string }>(sql`
        SELECT id::text
        FROM account_group
        WHERE company_id = ${companyId}::uuid
          AND reserved_key = ${requiredRootKey}
        LIMIT 1
      `);
      const groupId = roots[0]?.id;
      if (!groupId) {
        throw new Error(`This company is missing its ${requiredLabel} group.`);
      }
      return groupId;
    }

    const id = requestedGroupId.trim();
    const check = await tx.execute<{ ok: boolean; archived: boolean }>(sql`
      WITH RECURSIVE anc AS (
        SELECT id, parent_id, reserved_key, archived_at IS NOT NULL AS archived
        FROM account_group
        WHERE company_id = ${companyId}::uuid AND id = ${id}::uuid
        UNION ALL
        SELECT g.id, g.parent_id, g.reserved_key, g.archived_at IS NOT NULL
        FROM account_group g
        JOIN anc ON anc.parent_id = g.id
        WHERE g.company_id = ${companyId}::uuid
      )
      SELECT
        EXISTS (SELECT 1 FROM anc WHERE reserved_key = ${requiredRootKey}) AS ok,
        EXISTS (SELECT 1 FROM anc WHERE id = ${id}::uuid AND archived) AS archived
    `);
    const row = check[0];
    if (!row) throw new Error("Choose a valid account group.");
    if (row.archived) {
      throw new Error("Cannot assign a party to an archived group.");
    }
    if (!row.ok) {
      throw new Error(
        `${side === "creditor" ? "Supplier" : "Customer"} ledgers must live inside the ${requiredLabel} subtree.`,
      );
    }
    return id;
  }

  async function profiles(
    scope: ReportScope,
    options?: {
      side?: PartySide;
      search?: string;
      groupId?: string;
      includeSubgroups?: boolean;
    },
  ): Promise<{ rows: PartySqlRow[]; paths: Map<string, string> }> {
    const search = options?.search?.trim().toLowerCase();
    const includeSubgroups = options?.includeSubgroups ?? true;
    const filterGroupId = options?.groupId?.trim() || null;

    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const caps = await getCpcSchemaCapsInTx(tx);
      const paths = await groupPathsForCompany(tx, scope.companyId);
      const rows = await tx.execute<PartySqlRow>(sql`
        SELECT a.id::text, a.name, a.party_type,
               a.account_group_id::text, g.name AS group_name,
               a.opening_balance::text, a.opening_balance_type,
               COALESCE(ab.net_balance, a.opening_balance)::text AS net_balance,
               COALESCE(ab.net_balance_type, a.opening_balance_type) AS net_balance_type,
               a.created_at::text,
               a.gstin, a.gstin_status,
               a.gstin_verified_at::text, a.gst_taxpayer_type, a.gst_constitution,
               a.gst_registration_type, a.gst_return_status, a.pan,
               a.pan_verified_at::text, a.pan_status, a.aadhaar_seeding_status,
               a.msme_number, a.msme_category, a.msme_verified_at::text,
               a.default_tds_section, a.default_tcs_section, a.entity_status,
               a.state_code, a.email,
               a.phone, a.address,
               a.address_line1, a.address_line2, a.city, a.pincode, a.phone_extracted_review,
               a.place_id, a.latitude::text, a.longitude::text, a.geo_refreshed_at::text, a.geocode_precision,
               a.contact_person, a.bank_name,
               a.bank_account_number, a.bank_ifsc, a.bank_branch,
               a.bank_account_verified_at::text, a.bank_beneficiary_name,
               a.credit_limit::text,
               a.credit_period_days,
               a.default_cost_centre_id::text,
               a.default_profit_centre_id::text,
               ${
                 caps.hasPickupHydrationCols
                   ? sql`a.default_godown_id::text, a.default_salesperson, a.default_expense_ledger_id::text,`
                   : sql`NULL::text AS default_godown_id, NULL::text AS default_salesperson, NULL::text AS default_expense_ledger_id,`
               }
               a.bill_wise_enabled,
               a.description
        FROM account a
        JOIN account_group g ON g.id = a.account_group_id AND g.company_id = a.company_id
        LEFT JOIN account_balance ab ON ab.company_id = a.company_id AND ab.account_id = a.id
        WHERE a.company_id = ${scope.companyId}::uuid
          AND a.ledger_kind IN ('customer', 'supplier')
          AND a.is_party
          AND a.party_type IS NOT NULL
          ${
            options?.side === "debtor"
              ? sql`AND a.ledger_kind = 'customer' AND a.party_type = 'debtor'`
              : options?.side === "creditor"
                ? sql`AND a.ledger_kind = 'supplier' AND a.party_type = 'creditor'`
                : sql``
          }
          ${
            filterGroupId
              ? includeSubgroups
                ? sql`AND a.account_group_id IN (
                    WITH RECURSIVE sub AS (
                      SELECT id FROM account_group WHERE company_id = ${scope.companyId}::uuid AND id = ${filterGroupId}::uuid
                      UNION ALL
                      SELECT cg.id FROM account_group cg JOIN sub ON cg.parent_id = sub.id WHERE cg.company_id = ${scope.companyId}::uuid
                    )
                    SELECT id FROM sub
                  )`
                : sql`AND a.account_group_id = ${filterGroupId}::uuid`
              : sql``
          }
          ${
            search
              ? sql`AND (
                  POSITION(${search} IN LOWER(a.name)) > 0
                  OR POSITION(${search} IN LOWER(COALESCE(a.gstin, ''))) > 0
                  OR POSITION(${search} IN LOWER(COALESCE(a.phone, ''))) > 0
                )`
              : sql``
          }
        ORDER BY a.name
      `);
      return { rows, paths };
    });
  }

  async function outstandingBy(
    scope: ReportScope,
    asOf: IsoDate,
  ): Promise<Map<string, OutstandingRow>> {
    const map = new Map<string, OutstandingRow>();
    const [receivable, payable] = await Promise.all([
      reports.getReceivables(scope, asOf),
      reports.getPayables(scope, asOf),
    ]);
    for (const report of [receivable, payable]) {
      for (const row of report.rows) map.set(row.accountId, row);
    }
    return map;
  }

  function toPartyRow(
    row: PartySqlRow,
    seen: OutstandingRow | undefined,
    paths: Map<string, string>,
  ): PartyRow {
    return {
      accountId: row.id,
      name: row.name,
      side: row.party_type === "creditor" ? "creditor" : "debtor",
      groupId: row.account_group_id,
      groupName: row.group_name,
      groupPath: paths.get(row.account_group_id) ?? row.group_name,
      openingBalance: row.opening_balance as Money,
      openingBalanceType: row.opening_balance_type,
      netBalance: row.net_balance as Money,
      netBalanceType: row.net_balance_type,
      createdAt: row.created_at,
      gstin: row.gstin,
      gstinStatus: row.gstin_status,
      gstinVerifiedAt: row.gstin_verified_at,
      gstTaxpayerType: row.gst_taxpayer_type,
      gstConstitution: row.gst_constitution,
      gstRegistrationType: row.gst_registration_type,
      gstReturnStatus: row.gst_return_status,
      pan: resolvePartyPan({ pan: row.pan, gstin: row.gstin }),
      panVerifiedAt: row.pan_verified_at,
      panStatus: row.pan_status,
      aadhaarSeedingStatus: row.aadhaar_seeding_status,
      msmeNumber: row.msme_number,
      msmeCategory: row.msme_category,
      msmeVerifiedAt: row.msme_verified_at,
      defaultTdsSection: row.default_tds_section,
      defaultTcsSection: row.default_tcs_section,
      entityStatus: row.entity_status,
      stateCode: row.state_code,
      email: row.email,
      phone: row.phone,
      address: row.address,
      addressLine1: row.address_line1,
      addressLine2: row.address_line2,
      city: row.city,
      pincode: row.pincode,
      placeId: row.place_id ?? null,
      latitude: row.latitude ?? null,
      longitude: row.longitude ?? null,
      geoRefreshedAt: row.geo_refreshed_at ?? null,
      geocodePrecision: row.geocode_precision ?? null,
      phoneExtractedReview: Boolean(row.phone_extracted_review),
      contactPerson: row.contact_person,
      bankName: row.bank_name,
      bankAccountNumber: row.bank_account_number,
      bankIfsc: row.bank_ifsc,
      bankBranch: row.bank_branch,
      bankAccountVerifiedAt: row.bank_account_verified_at,
      bankBeneficiaryName: row.bank_beneficiary_name,
      creditLimit: (row.credit_limit as Money | null) ?? null,
      creditPeriodDays: row.credit_period_days,
      defaultCostCentreId: row.default_cost_centre_id ?? null,
      defaultProfitCentreId: row.default_profit_centre_id ?? null,
      defaultGodownId: row.default_godown_id ?? null,
      defaultSalesperson: row.default_salesperson ?? null,
      defaultExpenseLedgerId: row.default_expense_ledger_id ?? null,
      billWiseEnabled: row.bill_wise_enabled ?? true,
      notes: row.description,
      outstanding: seen?.totalDue ?? ("0.00" as Money),
      overdue: seen?.overdue ?? ("0.00" as Money),
      buckets: seen ? seen.buckets : { ...EMPTY_BUCKETS },
      openBillCount: seen?.openBillCount ?? 0,
      lastEntryDate: seen?.lastEntryDate ?? null,
    };
  }

  return {
    async previewParties(scope, upload) {
      const parsed = await parsePartyImport(upload);
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const existing = await tx.execute<{ name: string }>(sql`
            SELECT name
            FROM account
            WHERE company_id = ${scope.companyId}::uuid
          `);
          const names = new Set(
            existing.map((account) => account.name.toLowerCase()),
          );
          const problems = [...parsed.problems];
          const rows: PartyImportPreview["rows"] = [];
          for (const row of parsed.rows) {
            const normalizedName = row.name.toLowerCase();
            if (names.has(normalizedName)) {
              problems.push({
                line: row.line,
                message: `"${row.name}" already exists in your books.`,
              });
              continue;
            }
            names.add(normalizedName);
            rows.push({ line: row.line, name: row.name, side: row.side });
          }
          return { rows, problems };
        },
      );
    },

    async importParties(scope, upload) {
      try {
        await ensureCompanyMasters(scope.companyId, { userId: scope.userId });
      } catch (err) {
        console.error(
          "[ensureCompanyMasters] lazy setup failed in importParties:",
          err,
        );
      }
      const parsed = await parsePartyImport(upload);
      const problems = [...parsed.problems];
      const inserted = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const groups = await tx.execute<{
            id: string;
            reserved_key: string;
          }>(sql`
            SELECT id, reserved_key
            FROM account_group
            WHERE company_id = ${scope.companyId}::uuid
              AND reserved_key IN ('sundry_debtors', 'sundry_creditors')
          `);
          const groupBySide = new Map(
            groups.map((group) => [
              group.reserved_key === "sundry_debtors" ? "debtor" : "creditor",
              group.id,
            ]),
          );
          if (!groupBySide.has("debtor") || !groupBySide.has("creditor")) {
            throw new Error(
              "This company is missing its customer or supplier ledger group.",
            );
          }

          const existing = await tx.execute<{ name: string }>(sql`
            SELECT name
            FROM account
            WHERE company_id = ${scope.companyId}::uuid
          `);
          const names = new Set(
            existing.map((account) => account.name.toLowerCase()),
          );
          let count = 0;
          for (const row of parsed.rows) {
            const normalizedName = row.name.toLowerCase();
            if (names.has(normalizedName)) {
              problems.push({
                line: row.line,
                message: `"${row.name}" already exists in your books.`,
              });
              continue;
            }
            const groupId = groupBySide.get(row.side);
            if (!groupId) {
              throw new Error(`The ${row.side} ledger group is unavailable.`);
            }
            const created = await tx.execute<{ id: string }>(sql`
              INSERT INTO account (
                company_id, account_group_id, name, is_party, party_type,
                gstin, state_code, email, phone, credit_limit,
                credit_period_days, bill_wise_enabled
              ) VALUES (
                ${scope.companyId}::uuid, ${groupId}::uuid, ${row.name},
                true, ${row.side}, ${row.gstin}, ${row.stateCode}, ${row.email},
                ${row.phone},
                ${row.creditLimit === null ? null : sql`${row.creditLimit}::numeric`},
                ${row.creditPeriodDays}, true
              )
              RETURNING id
            `);
            const accountId = one(created, "The imported party").id;
            await audit(tx, scope, {
              action: "create",
              entityId: accountId,
              changes: {
                after: { name: row.name, side: row.side, source: "import" },
              },
            });
            names.add(normalizedName);
            count += 1;
          }
          return count;
        },
      );
      return { inserted, problems };
    },

    async listParties(scope, options) {
      const asOf = options?.asOf ?? scope.period.to;
      const { rows, paths } = await profiles(scope, options);
      const owed = await outstandingBy(scope, asOf);
      return rows.map((row) => toPartyRow(row, owed.get(row.id), paths));
    },

    async getParty(scope, accountId, options) {
      const asOf = options?.asOf ?? scope.period.to;
      const { rows, paths } = await profiles(scope);
      const row = rows.find((r) => r.id === accountId);
      if (!row) {
        return { party: null, entries: [], balanceCleared: true };
      }

      const [owed, ledger] = await Promise.all([
        outstandingBy(scope, asOf),
        reports.getLedger(
          { ...scope, period: { ...scope.period, to: asOf } },
          accountId,
        ),
      ]);
      const party = toPartyRow(row, owed.get(accountId), paths);
      return {
        party,
        entries: ledger.rows
          .map((line) => ({
            voucherId: line.voucherId,
            voucherNumber: line.voucherNumber,
            voucherType: line.voucherType,
            date: line.date,
            narration: line.narration,
            debit: line.debit,
            credit: line.credit,
            balance: line.balance,
            balanceType: line.balanceType,
          }))
          .reverse(),
        balanceCleared: new Decimal(ledger.closingBalance).isZero(),
      };
    },

    async createParty(scope, side, input) {
      try {
        await ensureCompanyMasters(scope.companyId, { userId: scope.userId });
      } catch (err) {
        console.error(
          "[ensureCompanyMasters] lazy setup failed in createParty:",
          err,
        );
      }
      const name = (input.name ?? "").trim();
      if (!name) throw new Error("Enter a party name.");
      if (name.length > 200) {
        throw new Error("Party names must be 200 characters or fewer.");
      }
      const gstin = input.gstin?.trim().toUpperCase() || null;
      if (gstin) {
        const check = validateGstin(gstin);
        if (!check.valid) {
          throw new Error(check.reason ?? "This GSTIN is not valid.");
        }
      }
      let creditLimit: string | null = null;
      if (input.creditLimit) {
        const value = input.creditLimit.trim();
        if (value) {
          if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(value)) {
            throw new Error(
              "Enter a non-negative credit limit with up to 2 decimal places.",
            );
          }
          creditLimit = new Decimal(value).toFixed(2);
        }
      }
      const creditPeriodDays = input.creditPeriodDays ?? null;
      if (
        creditPeriodDays !== null &&
        (!Number.isSafeInteger(creditPeriodDays) || creditPeriodDays < 0)
      ) {
        throw new Error("Credit days must be a non-negative whole number.");
      }
      let openingBalance = "0.00";
      if (input.openingBalance?.trim()) {
        const val = input.openingBalance.trim();
        if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(val)) {
          throw new Error(
            "Enter a non-negative opening balance with up to 2 decimal places.",
          );
        }
        openingBalance = new Decimal(val).toFixed(2);
      }
      const openingBalanceType: "Dr" | "Cr" =
        input.openingBalanceType ?? (side === "creditor" ? "Cr" : "Dr");

      const structuredPreview = parseAndMigratePartyAddressContact({
        address: input.address,
        addressLine1: input.addressLine1,
        addressLine2: input.addressLine2,
        city: input.city,
        pincode: input.pincode,
        phone: input.phone,
        email: input.email,
      });
      const partyGeoQuery = [
        structuredPreview.addressLine1 || structuredPreview.cleanAddress,
        structuredPreview.addressLine2,
        structuredPreview.city,
        structuredPreview.pincode,
      ]
        .filter((p) => Boolean(p && p.trim()))
        .join(", ");

      let nextPlaceId = input.placeId?.trim() || null;
      let nextLatitude = input.latitude?.trim() || null;
      let nextLongitude = input.longitude?.trim() || null;
      let nextGeoRefreshedAt =
        nextLatitude && nextLongitude
          ? (input.geoRefreshedAt ?? new Date().toISOString())
          : null;
      let nextGeocodePrecision =
        input.geocodePrecision?.trim() ||
        (nextPlaceId && nextLatitude && nextLongitude ? "PLACE_ID" : null);

      const stateCodeForGeo =
        input.stateCode?.trim() || (gstin ? gstin.slice(0, 2) : null);
      const stateNameForGeo = stateCodeForGeo
        ? (GST_STATE_MAP.get(stateCodeForGeo) ?? null)
        : null;

      if ((!nextLatitude || !nextLongitude) && (partyGeoQuery || nextPlaceId)) {
        const geo = await geocodeIndianAddress(partyGeoQuery, {
          companyId: scope.companyId,
          placeId: nextPlaceId,
          entityName: name,
          locality: structuredPreview.addressLine2,
          city: structuredPreview.city,
          stateName: stateNameForGeo,
          pincode: structuredPreview.pincode,
        });
        nextPlaceId = geo.placeId ?? nextPlaceId;
        nextLatitude = geo.latitude ?? nextLatitude;
        nextLongitude = geo.longitude ?? nextLongitude;
        nextGeoRefreshedAt = geo.geoRefreshedAt ?? nextGeoRefreshedAt;
        nextGeocodePrecision = geo.geocodePrecision ?? nextGeocodePrecision;
      }

      const accountId = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const groupId = await resolvePartySubtreeGroupId(
            tx,
            scope.companyId,
            side,
            input.groupId,
          );
          const explicitPan = input.pan?.trim().toUpperCase() || null;
          if (explicitPan && !isValidPan(explicitPan)) {
            throw new Error("PAN must be in AAAAA0000A format.");
          }
          const derivedPan = explicitPan ?? resolvePartyPan({ gstin });
          const partyDup = await enforceDuplicatesInTx(
            tx,
            scope,
            "party",
            {
              name,
              gstin,
              pan: derivedPan,
              phone: input.phone ?? null,
              email: input.email ?? null,
              city: input.city ?? null,
              code: input.code ?? null,
              alias: input.alias ?? null,
            },
            {
              acknowledgeSimilar: input.acknowledgeSimilar,
              acknowledgedMatchIds: input.acknowledgedMatchIds,
              enforceSoftAck: input.enforceSoftAck,
              overrideReason: input.overrideReason,
              userRole: input.userRole,
              importBatchId: input.importBatchId,
              bypassRbacCheck: input.bypassRbacCheck,
            },
          );
          const derivedStateCode =
            input.stateCode?.trim() || (gstin ? gstin.slice(0, 2) : null);
          const structured = parseAndMigratePartyAddressContact({
            address: input.address,
            addressLine1: input.addressLine1,
            addressLine2: input.addressLine2,
            city: input.city,
            pincode: input.pincode,
            phone: input.phone,
            email: input.email,
          });
          const caps = await getCpcSchemaCapsInTx(tx);
          const ledgerKind = side === "creditor" ? "supplier" : "customer";
          const created = await tx.execute<{ id: string }>(sql`
            INSERT INTO account (
              company_id, account_group_id, name, ledger_kind, is_party, party_type,
              opening_balance, opening_balance_type,
              gstin, pan, msme_number, msme_category,
              default_tds_section, default_tcs_section, entity_status,
              state_code, email, phone, address,
              address_line1, address_line2, city, pincode, phone_extracted_review,
              place_id, latitude, longitude, geo_refreshed_at, geocode_precision,
              contact_person,
              bank_name, bank_account_number, bank_ifsc, bank_branch,
              credit_limit, credit_period_days,
              default_cost_centre_id, default_profit_centre_id,
              ${caps.hasPickupHydrationCols ? sql`default_godown_id, default_salesperson, default_expense_ledger_id,` : sql``}
              description, bill_wise_enabled
            ) VALUES (
              ${scope.companyId}::uuid, ${groupId}::uuid, ${name},
              ${ledgerKind}, true, ${side},
              ${openingBalance}::numeric, ${openingBalanceType},
              ${gstin}, ${derivedPan},
              ${input.msmeNumber?.trim().toUpperCase() || null},
              ${input.msmeCategory ?? null},
              ${input.defaultTdsSection?.trim() || null},
              ${input.defaultTcsSection?.trim() || null},
              ${input.entityStatus ?? null},
              ${derivedStateCode},
              ${structured.email},
              ${structured.phone},
              ${structured.cleanAddress},
              ${structured.addressLine1},
              ${structured.addressLine2},
              ${structured.city},
              ${structured.pincode},
              ${structured.phoneExtractedReview},
              ${nextPlaceId},
              ${nextLatitude ? sql`${nextLatitude}::numeric` : sql`NULL`},
              ${nextLongitude ? sql`${nextLongitude}::numeric` : sql`NULL`},
              ${nextGeoRefreshedAt ? sql`${nextGeoRefreshedAt}::timestamptz` : sql`NULL`},
              ${nextGeocodePrecision},
              ${input.contactPerson?.trim() || null},
              ${input.bankName?.trim() || null},
              ${input.bankAccountNumber?.trim() || null},
              ${input.bankIfsc?.trim() || null},
              ${input.bankBranch?.trim() || null},
              ${creditLimit === null ? sql`NULL` : sql`${creditLimit}::numeric`},
              ${creditPeriodDays === null ? sql`NULL` : sql`${creditPeriodDays}`},
              ${input.defaultCostCentreId ? sql`${input.defaultCostCentreId}::uuid` : sql`NULL`},
              ${input.defaultProfitCentreId ? sql`${input.defaultProfitCentreId}::uuid` : sql`NULL`},
              ${
                caps.hasPickupHydrationCols
                  ? sql`${input.defaultGodownId ? sql`${input.defaultGodownId}::uuid` : sql`NULL`}, ${input.defaultSalesperson?.trim() || null}, ${input.defaultExpenseLedgerId ? sql`${input.defaultExpenseLedgerId}::uuid` : sql`NULL`},`
                  : sql``
              }
              ${input.notes?.trim() || null},
              ${input.billWiseEnabled ?? true}
            )
            RETURNING id
          `);
          const id = one(created, "The party").id;
          await partyDup.logOverride(id);
          await rebuildLedgerBalance(tx, scope.companyId, id);
          await audit(tx, scope, {
            action: "create",
            entityId: id,
            changes: {
              after: {
                name,
                side,
                groupId,
                openingBalance,
                openingBalanceType,
                gstin,
              },
            },
          });
          return id;
        },
      );
      const parties = await this.listParties(scope, { side });
      const saved = parties.find((p) => p.accountId === accountId);
      if (!saved) throw new Error("The party could not be read back.");
      return saved;
    },

    async updateParty(scope, accountId, input) {
      const { rows: current } = await profiles(scope);
      const row = current.find((r) => r.id === accountId);
      if (!row) throw new Error("This party no longer exists.");
      const side: PartySide =
        row.party_type === "creditor" ? "creditor" : "debtor";
      const gstin =
        input.gstin === undefined
          ? row.gstin
          : input.gstin?.trim().toUpperCase() || null;
      if (gstin) {
        const check = validateGstin(gstin);
        if (!check.valid) {
          throw new Error(check.reason ?? "This GSTIN is not valid.");
        }
      }
      const name = input.name === undefined ? row.name : input.name.trim();
      if (!name) throw new Error("Enter a party name.");
      if (name.length > 200) {
        throw new Error("Party names must be 200 characters or fewer.");
      }
      let openingBalance = row.opening_balance;
      if (input.openingBalance !== undefined) {
        const val = input.openingBalance?.trim() ?? "";
        if (!val) {
          openingBalance = "0.00";
        } else {
          if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(val)) {
            throw new Error(
              "Enter a non-negative opening balance with up to 2 decimal places.",
            );
          }
          openingBalance = new Decimal(val).toFixed(2);
        }
      }
      const openingBalanceType: "Dr" | "Cr" =
        input.openingBalanceType ?? row.opening_balance_type;

      let creditLimit = row.credit_limit;
      if (input.creditLimit !== undefined) {
        const value = input.creditLimit?.trim() ?? "";
        if (!value) {
          creditLimit = null;
        } else {
          if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(value)) {
            throw new Error(
              "Enter a non-negative credit limit with up to 2 decimal places.",
            );
          }
          creditLimit = new Decimal(value).toFixed(2);
        }
      }
      const creditPeriodDays =
        input.creditPeriodDays === undefined
          ? row.credit_period_days
          : input.creditPeriodDays;
      if (
        creditPeriodDays !== null &&
        (!Number.isSafeInteger(creditPeriodDays) || creditPeriodDays < 0)
      ) {
        throw new Error("Credit days must be a non-negative whole number.");
      }

      const prevAddressNorm = [
        row.address,
        row.address_line1,
        row.address_line2,
        row.city,
        row.pincode,
      ]
        .map((s) => (s ?? "").trim().toLowerCase())
        .join("|");
      const nextAddressNorm = [
        input.address === undefined ? row.address : input.address,
        input.addressLine1 === undefined
          ? row.address_line1
          : input.addressLine1,
        input.addressLine2 === undefined
          ? row.address_line2
          : input.addressLine2,
        input.city === undefined ? row.city : input.city,
        input.pincode === undefined ? row.pincode : input.pincode,
      ]
        .map((s) => (s ?? "").trim().toLowerCase())
        .join("|");
      const addressChanged = nextAddressNorm !== prevAddressNorm;
      const nextLine1Val =
        input.addressLine1 === undefined
          ? row.address_line1
          : input.addressLine1?.trim() || null;
      const nextLine2Val =
        input.addressLine2 === undefined
          ? row.address_line2
          : input.addressLine2?.trim() || null;
      const nextCityVal =
        input.city === undefined ? row.city : input.city?.trim() || null;
      const nextPincodeVal =
        input.pincode === undefined
          ? row.pincode
          : input.pincode?.trim() || null;
      const nextAddrVal =
        input.address === undefined
          ? row.address
          : input.address?.trim() || null;
      const partyGeoQuery = [
        nextLine1Val || nextAddrVal,
        nextLine2Val,
        nextCityVal,
        nextPincodeVal,
      ]
        .filter((p) => Boolean(p && p.trim()))
        .join(", ");

      let nextPlaceId =
        input.placeId !== undefined
          ? input.placeId?.trim() || null
          : row.place_id;
      let nextLatitude =
        input.latitude !== undefined
          ? input.latitude?.trim() || null
          : row.latitude;
      let nextLongitude =
        input.longitude !== undefined
          ? input.longitude?.trim() || null
          : row.longitude;
      let nextGeoRefreshedAt =
        input.latitude !== undefined &&
        input.longitude !== undefined &&
        input.latitude &&
        input.longitude
          ? (input.geoRefreshedAt ?? new Date().toISOString())
          : row.geo_refreshed_at;
      let nextGeocodePrecision =
        input.geocodePrecision !== undefined
          ? input.geocodePrecision?.trim() || null
          : row.geocode_precision;

      const updateStateCode = input.stateCode ?? row.state_code;
      const updateStateName = updateStateCode
        ? (GST_STATE_MAP.get(updateStateCode) ?? null)
        : null;

      if (addressChanged) {
        const callerSuppliedNewCoords = Boolean(
          input.latitude && input.longitude,
        );
        if (callerSuppliedNewCoords) {
          nextGeocodePrecision =
            input.geocodePrecision?.trim() ||
            (nextPlaceId ? "PLACE_ID" : nextGeocodePrecision);
        } else {
          if (partyGeoQuery || input.placeId?.trim()) {
            const geo = await geocodeIndianAddress(partyGeoQuery, {
              companyId: scope.companyId,
              placeId: input.placeId?.trim() || null,
              entityName: name,
              locality: nextLine2Val,
              city: nextCityVal,
              stateName: updateStateName,
              pincode: nextPincodeVal,
            });
            nextPlaceId = geo.placeId ?? nextPlaceId;
            nextLatitude = geo.latitude ?? null;
            nextLongitude = geo.longitude ?? null;
            nextGeoRefreshedAt = geo.geoRefreshedAt ?? null;
            nextGeocodePrecision = geo.geocodePrecision ?? null;
          } else {
            nextPlaceId = null;
            nextLatitude = null;
            nextLongitude = null;
            nextGeoRefreshedAt = null;
            nextGeocodePrecision = null;
          }
        }
      }

      await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const nextGroupId =
            input.groupId !== undefined &&
            input.groupId !== row.account_group_id
              ? await resolvePartySubtreeGroupId(
                  tx,
                  scope.companyId,
                  side,
                  input.groupId,
                )
              : row.account_group_id;

          await enforceDuplicatesInTx(
            tx,
            scope,
            "party",
            {
              name,
              gstin,
              pan:
                input.pan === undefined
                  ? row.pan
                  : input.pan?.trim().toUpperCase() ||
                    resolvePartyPan({ gstin }),
              phone: input.phone !== undefined ? input.phone : row.phone,
              email: input.email !== undefined ? input.email : row.email,
              city: input.city !== undefined ? input.city : row.city,
              code: input.code ?? null,
              alias: input.alias ?? null,
            },
            {
              excludeId: accountId,
              createdRecordId: accountId,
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
          await tx.execute(sql`
          UPDATE account SET
            name = ${name},
            account_group_id = ${nextGroupId}::uuid,
            opening_balance = ${openingBalance}::numeric,
            opening_balance_type = ${openingBalanceType},
            gstin = ${gstin},
            pan = ${input.pan === undefined ? row.pan : input.pan?.trim().toUpperCase() || resolvePartyPan({ gstin })},
            msme_number = ${input.msmeNumber === undefined ? row.msme_number : input.msmeNumber?.trim().toUpperCase() || null},
            msme_category = ${input.msmeCategory === undefined ? row.msme_category : input.msmeCategory},
            default_tds_section = ${input.defaultTdsSection === undefined ? row.default_tds_section : input.defaultTdsSection?.trim() || null},
            default_tcs_section = ${input.defaultTcsSection === undefined ? row.default_tcs_section : input.defaultTcsSection?.trim() || null},
            entity_status = ${input.entityStatus === undefined ? row.entity_status : input.entityStatus},
            state_code = ${input.stateCode ?? row.state_code},
            email = ${input.email ?? row.email},
            phone = ${input.phone ?? row.phone},
            address = ${input.address ?? row.address},
            address_line1 = ${input.addressLine1 === undefined ? row.address_line1 : input.addressLine1?.trim() || null},
            address_line2 = ${input.addressLine2 === undefined ? row.address_line2 : input.addressLine2?.trim() || null},
            city = ${input.city === undefined ? row.city : input.city?.trim() || null},
            pincode = ${input.pincode === undefined ? row.pincode : input.pincode?.trim() || null},
            place_id = ${nextPlaceId},
            latitude = ${nextLatitude ? sql`${nextLatitude}::numeric` : sql`NULL`},
            longitude = ${nextLongitude ? sql`${nextLongitude}::numeric` : sql`NULL`},
            geo_refreshed_at = ${nextGeoRefreshedAt ? sql`${nextGeoRefreshedAt}::timestamptz` : sql`NULL`},
            geocode_precision = ${nextGeocodePrecision},
            contact_person = ${input.contactPerson ?? row.contact_person},
            bank_name = ${input.bankName ?? row.bank_name},
            bank_account_number = ${input.bankAccountNumber ?? row.bank_account_number},
            bank_ifsc = ${input.bankIfsc ?? row.bank_ifsc},
            bank_branch = ${input.bankBranch === undefined ? row.bank_branch : input.bankBranch?.trim() || null},
            credit_limit = ${
              creditLimit === null ? sql`NULL` : sql`${creditLimit}::numeric`
            },
            credit_period_days = ${
              creditPeriodDays === null ? sql`NULL` : sql`${creditPeriodDays}`
            },
            default_cost_centre_id = ${
              input.defaultCostCentreId === undefined
                ? row.default_cost_centre_id
                  ? sql`${row.default_cost_centre_id}::uuid`
                  : sql`NULL`
                : input.defaultCostCentreId
                  ? sql`${input.defaultCostCentreId}::uuid`
                  : sql`NULL`
            },
            default_profit_centre_id = ${
              input.defaultProfitCentreId === undefined
                ? row.default_profit_centre_id
                  ? sql`${row.default_profit_centre_id}::uuid`
                  : sql`NULL`
                : input.defaultProfitCentreId
                  ? sql`${input.defaultProfitCentreId}::uuid`
                  : sql`NULL`
            },
            ${
              caps.hasPickupHydrationCols
                ? sql`
                    default_godown_id = ${
                      input.defaultGodownId === undefined
                        ? row.default_godown_id
                          ? sql`${row.default_godown_id}::uuid`
                          : sql`NULL`
                        : input.defaultGodownId
                          ? sql`${input.defaultGodownId}::uuid`
                          : sql`NULL`
                    },
                    default_salesperson = ${
                      input.defaultSalesperson === undefined
                        ? row.default_salesperson
                        : input.defaultSalesperson?.trim() || null
                    },
                    default_expense_ledger_id = ${
                      input.defaultExpenseLedgerId === undefined
                        ? row.default_expense_ledger_id
                          ? sql`${row.default_expense_ledger_id}::uuid`
                          : sql`NULL`
                        : input.defaultExpenseLedgerId
                          ? sql`${input.defaultExpenseLedgerId}::uuid`
                          : sql`NULL`
                    },
                  `
                : sql``
            }
            description = ${input.notes ?? row.description},
            bill_wise_enabled = ${input.billWiseEnabled ?? row.bill_wise_enabled ?? true},
            updated_at = NOW()
          WHERE company_id = ${scope.companyId}::uuid AND id = ${accountId}::uuid
        `);
          await rebuildLedgerBalance(tx, scope.companyId, accountId);
          await audit(tx, scope, {
            action: "update",
            entityId: accountId,
            changes: {
              before: {
                name: row.name,
                groupId: row.account_group_id,
                openingBalance: row.opening_balance,
                openingBalanceType: row.opening_balance_type,
              },
              after: {
                name,
                groupId: nextGroupId,
                openingBalance,
                openingBalanceType,
              },
            },
          });
        },
      );
      const parties = await this.listParties(scope);
      const saved = parties.find((p) => p.accountId === accountId);
      if (!saved) throw new Error("The party could not be read back.");
      return saved;
    },

    async createReminderDraft(scope, input) {
      const body = input.body.trim();
      if (!body) throw new Error("Write the reminder first.");
      const parties = await this.listParties(scope);
      const party = parties.find((p) => p.accountId === input.partyAccountId);
      if (!party) throw new Error("Choose the party to remind.");
      const row = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const created = await tx.execute<{
            id: string;
            created_at: string;
          }>(sql`
            INSERT INTO message_draft (company_id, party_account_id, channel,
                                       subject, body, amount_due, created_by)
            VALUES (${scope.companyId}::uuid, ${input.partyAccountId}::uuid,
                    ${input.channel}, ${input.subject ?? null}, ${body},
                    ${party.outstanding}::numeric, ${scope.userId})
            RETURNING id, created_at::text
          `);
          await audit(tx, scope, {
            action: "create",
            entityId: one(created, "The reminder").id,
            entityType: "message_draft",
            changes: { after: { party: party.name, channel: input.channel } },
          });
          return {
            id: one(created, "The reminder").id,
            createdAt: one(created, "The reminder").created_at,
          };
        },
      );
      return {
        id: row.id,
        partyAccountId: party.accountId,
        partyName: party.name,
        channel: input.channel,
        subject: input.subject ?? null,
        body,
        amountDue: party.outstanding,
        createdAt: row.createdAt,
      };
    },

    async listReminderDrafts(scope, accountId) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute<ReminderDraft>(sql`
          SELECT d.id, d.party_account_id AS "partyAccountId", a.name AS "partyName",
                 d.channel, d.subject, d.body, d.amount_due::text AS "amountDue",
                 d.created_at::text AS "createdAt"
          FROM message_draft d
            JOIN account a ON a.id = d.party_account_id
          WHERE d.company_id = ${scope.companyId}::uuid
            ${accountId ? sql`AND d.party_account_id = ${accountId}::uuid` : sql``}
          ORDER BY d.created_at DESC
        `),
      );
    },

    async mergeParties(scope, input) {
      const { keepAccountId, mergeAccountId } = input;
      if (keepAccountId === mergeAccountId) {
        throw new Error("Pick two different parties to merge.");
      }
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const parties = await tx.execute<{
            id: string;
            name: string;
            party_type: string | null;
            opening_balance: string;
            opening_balance_type: "Dr" | "Cr";
          }>(sql`
            SELECT id, name, party_type, opening_balance::text,
                   opening_balance_type
            FROM account
            WHERE company_id = ${scope.companyId}::uuid
              AND is_party
              AND id IN (${keepAccountId}::uuid, ${mergeAccountId}::uuid)
            ORDER BY id
            FOR UPDATE
          `);
          const keep = parties.find((party) => party.id === keepAccountId);
          const duplicate = parties.find(
            (party) => party.id === mergeAccountId,
          );
          if (!keep || !duplicate) {
            throw new Error("Both parties must exist in this company.");
          }
          if (
            !keep.party_type ||
            !duplicate.party_type ||
            keep.party_type !== duplicate.party_type
          ) {
            throw new Error(
              "A customer and a supplier cannot be merged into one ledger.",
            );
          }
          const references = await tx.execute<{ count: number }>(sql`
            SELECT COUNT(*)::int AS count
            FROM voucher_line
            WHERE company_id = ${scope.companyId}::uuid
              AND account_id = ${mergeAccountId}::uuid
          `);
          if ((references[0]?.count ?? 0) > 0) {
            throw new Error(
              "This party already has entries, so merging would rewrite the books. Reverse or re-point them first.",
            );
          }

          const signedOpening = (party: typeof keep) =>
            new Decimal(party.opening_balance).mul(
              party.opening_balance_type === "Cr" ? -1 : 1,
            );
          const mergedOpening = signedOpening(keep).plus(
            signedOpening(duplicate),
          );
          const mergedOpeningType = mergedOpening.isNegative() ? "Cr" : "Dr";

          const bills = await tx.execute<{ id: string }>(sql`
            UPDATE account_opening_bill
            SET account_id = ${keepAccountId}::uuid
            WHERE company_id = ${scope.companyId}::uuid
              AND account_id = ${mergeAccountId}::uuid
            RETURNING id
          `);
          await tx.execute(sql`
            UPDATE message_draft
            SET party_account_id = ${keepAccountId}::uuid
            WHERE company_id = ${scope.companyId}::uuid
              AND party_account_id = ${mergeAccountId}::uuid
          `);
          /** Keep whatever the survivor is missing instead of overwriting it. */
          await tx.execute(sql`
            UPDATE account keep
            SET opening_balance = ${mergedOpening.abs().toFixed(2)}::numeric,
                opening_balance_type = ${mergedOpeningType},
                gstin = COALESCE(keep.gstin, dup.gstin),
                state_code = COALESCE(keep.state_code, dup.state_code),
                email = COALESCE(keep.email, dup.email),
                phone = COALESCE(keep.phone, dup.phone),
                address = COALESCE(keep.address, dup.address),
                contact_person = COALESCE(keep.contact_person, dup.contact_person),
                bank_name = COALESCE(keep.bank_name, dup.bank_name),
                bank_account_number = COALESCE(keep.bank_account_number, dup.bank_account_number),
                bank_ifsc = COALESCE(keep.bank_ifsc, dup.bank_ifsc),
                credit_limit = COALESCE(keep.credit_limit, dup.credit_limit),
                credit_period_days = COALESCE(keep.credit_period_days, dup.credit_period_days),
                description = COALESCE(keep.description, dup.description),
                updated_at = NOW()
            FROM account dup
            WHERE keep.id = ${keepAccountId}::uuid AND dup.id = ${mergeAccountId}::uuid
              AND keep.company_id = ${scope.companyId}::uuid
              AND dup.company_id = ${scope.companyId}::uuid
          `);
          await rebuildLedgerBalance(tx, scope.companyId, keepAccountId);
          await tx.execute(sql`
            DELETE FROM account_balance
            WHERE company_id = ${scope.companyId}::uuid
              AND account_id = ${mergeAccountId}::uuid
          `);
          await tx.execute(sql`
            DELETE FROM account WHERE company_id = ${scope.companyId}::uuid
              AND id = ${mergeAccountId}::uuid
          `);
          await audit(tx, scope, {
            action: "update",
            entityId: keepAccountId,
            changes: {
              mergedParty: { id: duplicate.id, name: duplicate.name },
              removed: mergeAccountId,
              movedOpeningBills: bills.length,
              openingBalance: {
                amount: mergedOpening.abs().toFixed(2),
                type: mergedOpeningType,
              },
            },
          });
          return { movedBills: bills.length };
        },
      );
    },
  };
}

export { BUCKETS as PARTY_BUCKETS };

/**
 * The one GSTIN module (CAS-001), re-exported so a screen validates through the
 * same code the save uses instead of depending on the tax package directly.
 */
export { validateGstin } from "@coridawn/tax";
