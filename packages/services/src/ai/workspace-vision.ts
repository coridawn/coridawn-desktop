import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import type { ReportScope } from "@coridawn/contracts";
import type {
  CopilotWorkspaceSnapshot,
  StagedWorkspaceEntityType,
} from "@coridawn/ai";

const pgClient = createSql();

/**
 * Fetches authoritative entity counts, active FY label, and company state inside a tenant transaction
 * so the Copilot prompt immediately knows if a workspace has 0 records.
 */
export async function readWorkspaceSnapshot(
  scope: ReportScope,
  userRole?: string,
): Promise<CopilotWorkspaceSnapshot> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const rows = await tx.execute<{
      parties: number;
      items: number;
      stockGroups: number;
      vouchers: number;
      stateCode: string | null;
      fyLabel: string | null;
    }>(sql`
      SELECT
        (SELECT COUNT(*)::int FROM account WHERE company_id = ${scope.companyId}::uuid AND is_party = true AND ledger_kind IN ('customer', 'supplier') AND party_type IS NOT NULL AND COALESCE(is_system, false) = false) AS parties,
        (SELECT COUNT(*)::int FROM stock_item WHERE company_id = ${scope.companyId}::uuid) AS items,
        (SELECT COUNT(*)::int FROM stock_group WHERE company_id = ${scope.companyId}::uuid) AS "stockGroups",
        (SELECT COUNT(*)::int FROM voucher WHERE company_id = ${scope.companyId}::uuid) AS vouchers,
        (SELECT state_code FROM company WHERE id = ${scope.companyId}::uuid LIMIT 1) AS "stateCode",
        (SELECT name FROM fiscal_year WHERE company_id = ${scope.companyId}::uuid AND is_closed = false ORDER BY start_date DESC LIMIT 1) AS "fyLabel"
    `);

    const row = rows[0];
    return {
      fyLabel: row?.fyLabel ?? null,
      stateCode: row?.stateCode ?? null,
      userRole: userRole ?? null,
      counts: {
        parties: Number(row?.parties ?? 0),
        items: Number(row?.items ?? 0),
        stockGroups: Number(row?.stockGroups ?? 0),
        vouchers: Number(row?.vouchers ?? 0),
      },
    };
  });
}

/**
 * Reads statutory & accounting settings for the active company inside `withTenantTx`.
 */
export async function readCompanySettingsSummary(scope: ReportScope) {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const companyRows = await tx.execute<{
      legalName: string;
      tradeName: string | null;
      gstin: string | null;
      pan: string | null;
      stateCode: string | null;
      registrationType: string | null;
      currency: string | null;
      multiGodownEnabled: boolean | null;
      booksBeginDate: string | null;
    }>(sql`
      SELECT c.legal_name AS "legalName",
             c.trade_name AS "tradeName",
             c.gstin,
             c.pan,
             c.state_code AS "stateCode",
             c.gst_registration_type AS "registrationType",
             c.currency,
             c.multi_godown_enabled AS "multiGodownEnabled",
             c.books_begin_date AS "booksBeginDate"
      FROM company c
      JOIN membership m
        ON m.company_id = c.id
       AND m.user_id = ${scope.userId}
       AND m.is_active = true
      WHERE c.id = ${scope.companyId}::uuid
      LIMIT 1
    `);

    if (companyRows.length === 0) {
      return { company: null, fiscalYears: [] };
    }

    const fyRows = await tx.execute<{
      name: string;
      startDate: string;
      endDate: string;
      isClosed: boolean;
    }>(sql`
      SELECT name,
             start_date::text AS "startDate",
             end_date::text AS "endDate",
             is_closed AS "isClosed"
      FROM fiscal_year
      WHERE company_id = ${scope.companyId}::uuid
      ORDER BY is_closed ASC, start_date DESC
      LIMIT 3
    `);

    const comp = companyRows[0]!;
    return {
      company: {
        name: comp.tradeName ?? comp.legalName,
        gstin: comp.gstin ?? "Unregistered",
        pan: comp.pan ?? null,
        stateCode: comp.stateCode ?? null,
        registrationType: comp.registrationType ?? "regular",
        currency: comp.currency ?? "INR",
        multiGodownEnabled: Boolean(comp.multiGodownEnabled),
        booksBeginDate: comp.booksBeginDate,
      },
      fiscalYears: fyRows,
    };
  });
}

/**
 * Reads back a committed entity after the user saves a staged Workspace Change
 * so Scout can verify exact persisted state inside the active tenant boundary.
 */
export async function verifyCommittedWorkspaceEntity(
  scope: ReportScope,
  input: {
    entityType: StagedWorkspaceEntityType;
    entityName?: string;
  },
) {
  return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
    const q = (input.entityName ?? "").trim();
    if (input.entityType === "stock_group") {
      const rows = await tx.execute<{
        name: string;
        parentName: string | null;
        defaultGstRate: string | null;
        defaultHsnSac: string | null;
        shouldQuantitiesBeAdded: boolean;
      }>(sql`
        SELECT name,
               parent_name AS "parentName",
               default_gst_rate::text AS "defaultGstRate",
               default_hsn_sac AS "defaultHsnSac",
               COALESCE(should_quantities_be_added, true) AS "shouldQuantitiesBeAdded"
        FROM stock_group
        WHERE company_id = ${scope.companyId}::uuid
          AND (${q} = '' OR LOWER(name) = LOWER(${q}))
        ORDER BY updated_at DESC NULLS LAST, created_at DESC
        LIMIT 1
      `);
      return rows[0]
        ? {
            found: true,
            kind: "stock_group",
            record: rows[0],
            href: "/inventory/groups",
          }
        : { found: false, kind: "stock_group", href: "/inventory/groups" };
    }

    if (input.entityType === "stock_item") {
      const rows = await tx.execute<{
        name: string;
        itemType: string;
        hsnSac: string | null;
        gstRate: string | null;
        sellingPrice: string | null;
        status: string;
      }>(sql`
        SELECT name,
               item_type AS "itemType",
               hsn_sac AS "hsnSac",
               gst_rate::text AS "gstRate",
               selling_price::text AS "sellingPrice",
               status
        FROM stock_item
        WHERE company_id = ${scope.companyId}::uuid
          AND (${q} = '' OR LOWER(name) = LOWER(${q}))
        ORDER BY updated_at DESC NULLS LAST, created_at DESC
        LIMIT 1
      `);
      return rows[0]
        ? { found: true, kind: "stock_item", record: rows[0], href: "/items" }
        : { found: false, kind: "stock_item", href: "/items" };
    }

    if (input.entityType === "party") {
      const rows = await tx.execute<{
        name: string;
        role: string | null;
        gstin: string | null;
        stateCode: string | null;
      }>(sql`
        SELECT name,
               COALESCE(party_type, ledger_kind) AS role,
               gstin,
               state_code AS "stateCode"
        FROM account
        WHERE company_id = ${scope.companyId}::uuid
          AND is_party = true
          AND (${q} = '' OR LOWER(name) = LOWER(${q}))
        ORDER BY updated_at DESC NULLS LAST, created_at DESC
        LIMIT 1
      `);
      return rows[0]
        ? { found: true, kind: "party", record: rows[0], href: "/parties" }
        : { found: false, kind: "party", href: "/parties" };
    }

    const voucherRows = await tx.execute<{
      voucherNumber: string;
      voucherType: string;
      status: string;
      totalAmount: string;
      date: string;
    }>(sql`
      SELECT voucher_number AS "voucherNumber",
             voucher_type AS "voucherType",
             status,
             total_amount::text AS "totalAmount",
             date::text AS date
      FROM voucher
      WHERE company_id = ${scope.companyId}::uuid
        AND (${q} = '' OR LOWER(voucher_number) = LOWER(${q}) OR LOWER(COALESCE(narration, '')) LIKE LOWER(${`%${q}%`}))
      ORDER BY updated_at DESC NULLS LAST, created_at DESC
      LIMIT 1
    `);
    return voucherRows[0]
      ? {
          found: true,
          kind: "draft_invoice",
          record: voucherRows[0],
          href: "/vouchers",
        }
      : { found: false, kind: "draft_invoice", href: "/vouchers" };
  });
}
