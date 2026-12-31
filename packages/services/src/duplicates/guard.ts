import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { ReportScope } from "@coridawn/contracts";
import {
  createDb,
  createSql,
  recordAuditLogInTx,
  withTenantTx,
} from "@coridawn/db";
import { authorize } from "../security/rbac";
import { getDuplicatePolicy, normalizeByMode } from "./duplicate-policy";
import {
  normalizeCompactKey,
  normalizeEmailKey,
  normalizeGstinInfo,
  normalizeIdentifierKey,
  normalizeMasterNameKey,
  normalizePartyComparisonKey,
  normalizePartyLegalNameKey,
  normalizePhoneKey,
  normalizeVoucherBillKey,
} from "./normalize";
import { scoreNameSimilarity } from "./similarity";
import {
  DuplicateGuardError,
  DuplicateOverrideForbiddenError,
  type DuplicateCandidate,
  type DuplicateCheckResult,
  type DuplicateEntityType,
  type DuplicateMatch,
  type DuplicateTierClass,
  type EnforceDuplicateOptions,
} from "./types";

const pgClient = createSql();
type Tx = ReturnType<typeof createDb>;

export type RawDuplicateCandidateRow = {
  id: string;
  name: string;
  sku: string | null;
  alias: string | null;
  barcode: string | null;
  symbol: string | null;
  code: string | null;
  gstin: string | null;
  pan: string | null;
  parent_id: string | null;
  is_active: boolean;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  state_code?: string | null;
  hsn_sac?: string | null;
  party_id?: string | null;
  voucher_type?: string | null;
  voucher_number?: string | null;
  supplier_dup_key?: string | null;
  reference_no?: string | null;
  fy_key?: string | null;
  voucher_date?: string | null;
  total_amount?: string | null;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(val: string | null | undefined): val is string {
  return typeof val === "string" && UUID_RE.test(val);
}

let cachedPgTrgmAvailable: boolean | null = null;

async function isPgTrgmAvailable(tx: Tx): Promise<boolean> {
  if (cachedPgTrgmAvailable !== null) return cachedPgTrgmAvailable;
  await tx.execute(sql.raw("SAVEPOINT dup_trgm_check"));
  try {
    const rows = await tx.execute<{ ok: number }>(
      sql`SELECT 1 AS ok FROM pg_extension WHERE extname = 'pg_trgm' LIMIT 1`,
    );
    await tx.execute(sql.raw("RELEASE SAVEPOINT dup_trgm_check"));
    cachedPgTrgmAvailable = rows.length > 0;
  } catch {
    await tx.execute(sql.raw("ROLLBACK TO SAVEPOINT dup_trgm_check"));
    await tx.execute(sql.raw("RELEASE SAVEPOINT dup_trgm_check"));
    cachedPgTrgmAvailable = false;
  }
  return cachedPgTrgmAvailable;
}

async function fetchCandidatesFromDb(
  tx: Tx,
  companyId: string,
  entity: DuplicateEntityType,
  candidate: DuplicateCandidate,
  excludeId?: string | null,
): Promise<{
  rows: RawDuplicateCandidateRow[];
  engine: "pg_trgm" | "in_process";
}> {
  const trgmReady = await isPgTrgmAvailable(tx);
  const normName = normalizeMasterNameKey(candidate.name);
  const normPartyName =
    entity === "party" ? normalizePartyLegalNameKey(candidate.name) : "";
  const normPartyComp =
    entity === "party" ? normalizePartyComparisonKey(candidate.name) : "";
  const normAlias = normalizeMasterNameKey(candidate.alias);
  const normSku = normalizeIdentifierKey(candidate.sku);
  const normBarcode = normalizeIdentifierKey(candidate.barcode);
  const normSymbol = normalizeIdentifierKey(candidate.symbol);
  const normCode = normalizeIdentifierKey(candidate.code);
  const normGstin = normalizeIdentifierKey(candidate.gstin);
  const normPan = normalizeIdentifierKey(candidate.pan);
  const normPhone = normalizePhoneKey(candidate.phone);
  const normEmail = normalizeEmailKey(candidate.email);
  const normVoucherNo = normalizeVoucherBillKey(candidate.voucherNumber);
  const normSupplierBill = normalizeVoucherBillKey(candidate.supplierBillNo);

  const excludeCond = isUuid(excludeId)
    ? sql`AND id <> ${excludeId}::uuid`
    : sql``;

  if (entity === "voucher") {
    const candDate = candidate.voucherDate?.trim() || null;
    const candAmount =
      candidate.totalAmount !== null &&
      candidate.totalAmount !== undefined &&
      String(candidate.totalAmount).trim() !== ""
        ? new Decimal(String(candidate.totalAmount).replace(/[₹,\s]/g, ""))
        : null;
    const clauses = [
      normVoucherNo
        ? sql`upper(regexp_replace(voucher_number, '[^A-Za-z0-9]+', '', 'g')) = ${normVoucherNo}`
        : null,
      normSupplierBill
        ? sql`upper(regexp_replace(COALESCE(reference_no, ''), '[^A-Za-z0-9]+', '', 'g')) = ${normSupplierBill}`
        : null,
      candAmount && candDate
        ? sql`(ABS(total_amount - ${candAmount.toFixed(2)}::numeric) <= 1.00 AND ABS(date - ${candDate}::date) <= 3)`
        : null,
    ].filter((c): c is ReturnType<typeof sql> => c !== null);

    if (clauses.length === 0) {
      return { rows: [], engine: "in_process" };
    }
    const whereOr = sql.join(clauses, sql` OR `);
    const vRows = await tx.execute<RawDuplicateCandidateRow>(sql`
      SELECT id::text,
             COALESCE(party_name, voucher_number) AS name,
             NULL::text AS sku, NULL::text AS alias, NULL::text AS barcode,
             NULL::text AS symbol, NULL::text AS code,
             party_gstin AS gstin, NULL::text AS pan,
             NULL::text AS parent_id,
             (NOT COALESCE(is_cancelled, false)) AS is_active,
             voucher_type, voucher_number, supplier_dup_key, reference_no, fy_key,
             date::text AS voucher_date, total_amount::text AS total_amount
      FROM voucher
      WHERE company_id = ${companyId}::uuid
        AND COALESCE(is_cancelled, false) = false
        ${excludeCond}
        AND (${whereOr})
      LIMIT 100
    `);
    return { rows: vRows, engine: "in_process" };
  }

  if (trgmReady) {
    let trgmRows: RawDuplicateCandidateRow[] | null = null;
    await tx.execute(sql.raw("SAVEPOINT dup_trgm_query"));
    try {
      await tx.execute(
        sql`SELECT set_config('pg_trgm.similarity_threshold', '0.22', true)`,
      );

      if (entity === "stock_item") {
        const clauses = [
          normName
            ? sql`(public.norm_dup_key(name) % ${normName} OR public.norm_dup_key(name) = ${normName})`
            : null,
          normSku
            ? sql`public.norm_dup_id(COALESCE(sku, '')) = ${normSku}`
            : null,
          normBarcode
            ? sql`public.norm_dup_id(COALESCE(barcode, '')) = ${normBarcode}`
            : null,
          normAlias
            ? sql`(public.norm_dup_key(COALESCE(alias, '')) = ${normAlias} OR public.norm_dup_key(name) % ${normAlias})`
            : null,
        ].filter((c): c is ReturnType<typeof sql> => c !== null);

        if (clauses.length === 0) {
          trgmRows = [];
        } else {
          const whereOr = sql.join(clauses, sql` OR `);
          trgmRows = await tx.execute<RawDuplicateCandidateRow>(sql`
            SELECT id::text, name, sku, alias, barcode,
                   NULL::text AS symbol, NULL::text AS code,
                   NULL::text AS gstin, NULL::text AS pan,
                   NULL::text AS parent_id, COALESCE(is_active, true) AS is_active
            FROM stock_item
            WHERE company_id = ${companyId}::uuid
              AND COALESCE(is_active, true) = true
              ${excludeCond}
              AND (${whereOr})
            LIMIT 250
          `);
        }
      } else if (entity === "stock_group" || entity === "stock_category") {
        const clauses = [
          normName
            ? sql`(public.norm_dup_key(name) % ${normName} OR public.norm_dup_key(name) = ${normName})`
            : null,
          normAlias
            ? sql`public.norm_dup_key(COALESCE(alias, '')) = ${normAlias}`
            : null,
        ].filter((c): c is ReturnType<typeof sql> => c !== null);
        if (clauses.length === 0) {
          trgmRows = [];
        } else {
          const whereOr = sql.join(clauses, sql` OR `);
          const tbl =
            entity === "stock_group"
              ? sql.raw("stock_group")
              : sql.raw("stock_category");
          trgmRows = await tx.execute<RawDuplicateCandidateRow>(sql`
            SELECT id::text, name, NULL::text AS sku, alias, NULL::text AS barcode,
                   NULL::text AS symbol, NULL::text AS code,
                   NULL::text AS gstin, NULL::text AS pan,
                   parent_id::text AS parent_id, COALESCE(is_active, true) AS is_active
            FROM ${tbl}
            WHERE company_id = ${companyId}::uuid
              AND COALESCE(is_active, true) = true
              ${excludeCond}
              AND (${whereOr})
            LIMIT 200
          `);
        }
      } else if (entity === "unit") {
        const clauses = [
          normName
            ? sql`(public.norm_dup_key(name) % ${normName} OR public.norm_dup_key(name) = ${normName})`
            : null,
          normSymbol
            ? sql`public.norm_dup_id(COALESCE(symbol, '')) = ${normSymbol}`
            : null,
        ].filter((c): c is ReturnType<typeof sql> => c !== null);
        if (clauses.length === 0) {
          trgmRows = [];
        } else {
          const whereOr = sql.join(clauses, sql` OR `);
          trgmRows = await tx.execute<RawDuplicateCandidateRow>(sql`
            SELECT id::text, name, NULL::text AS sku, NULL::text AS alias,
                   NULL::text AS barcode, symbol, NULL::text AS code,
                   NULL::text AS gstin, NULL::text AS pan,
                   NULL::text AS parent_id, COALESCE(is_active, true) AS is_active
            FROM unit
            WHERE company_id = ${companyId}::uuid
              AND COALESCE(is_active, true) = true
              ${excludeCond}
              AND (${whereOr})
            LIMIT 200
          `);
        }
      } else if (entity === "godown") {
        const clauses = [
          normName
            ? sql`(public.norm_dup_key(name) % ${normName} OR public.norm_dup_key(name) = ${normName})`
            : null,
          normCode
            ? sql`public.norm_dup_id(COALESCE(code, '')) = ${normCode}`
            : null,
        ].filter((c): c is ReturnType<typeof sql> => c !== null);
        if (clauses.length === 0) {
          trgmRows = [];
        } else {
          const whereOr = sql.join(clauses, sql` OR `);
          trgmRows = await tx.execute<RawDuplicateCandidateRow>(sql`
            SELECT id::text, name, NULL::text AS sku, alias, NULL::text AS barcode,
                   NULL::text AS symbol, code,
                   NULL::text AS gstin, NULL::text AS pan,
                   parent_id::text AS parent_id, COALESCE(is_active, true) AS is_active
            FROM godown
            WHERE company_id = ${companyId}::uuid
              AND COALESCE(is_active, true) = true
              ${excludeCond}
              AND (${whereOr})
            LIMIT 200
          `);
        }
      } else if (entity === "party" || entity === "ledger") {
        const clauses = [
          normName
            ? sql`(public.norm_dup_key(name) % ${normName} OR public.norm_dup_key(name) = ${normName})`
            : null,
          normPartyName && normPartyName !== normName
            ? sql`(public.norm_dup_key(name) % ${normPartyName} OR public.norm_dup_key(name) LIKE ${`${normPartyName}%`})`
            : null,
          normPartyComp && normPartyComp !== normName
            ? sql`public.norm_dup_key(name) % ${normPartyComp}`
            : null,
          normGstin
            ? sql`public.norm_dup_id(COALESCE(gstin, '')) = ${normGstin}`
            : null,
          normPan
            ? sql`public.norm_dup_id(COALESCE(pan, '')) = ${normPan}`
            : null,
          normPhone
            ? sql`RIGHT(regexp_replace(COALESCE(phone, ''), '\D', '', 'g'), 10) = ${normPhone}`
            : null,
          normEmail
            ? sql`lower(btrim(COALESCE(email, ''))) = ${normEmail}`
            : null,
          normCode
            ? sql`public.norm_dup_id(COALESCE(code, '')) = ${normCode}`
            : null,
          normAlias
            ? sql`public.norm_dup_key(COALESCE(alias, '')) = ${normAlias}`
            : null,
        ].filter((c): c is ReturnType<typeof sql> => c !== null);
        if (clauses.length === 0) {
          trgmRows = [];
        } else {
          const whereOr = sql.join(clauses, sql` OR `);
          trgmRows = await tx.execute<RawDuplicateCandidateRow>(sql`
            SELECT id::text, name, NULL::text AS sku, alias, NULL::text AS barcode,
                   NULL::text AS symbol, code, gstin, pan,
                   phone, email, city, state_code,
                   NULL::text AS parent_id, (NOT COALESCE(is_archived, false)) AS is_active
            FROM account
            WHERE company_id = ${companyId}::uuid
              AND COALESCE(is_archived, false) = false
              ${excludeCond}
              AND (${whereOr})
            LIMIT 250
          `);
        }
      } else if (entity === "cost_centre" || entity === "profit_centre") {
        const clauses = [
          normName
            ? sql`(public.norm_dup_key(name) % ${normName} OR public.norm_dup_key(name) = ${normName})`
            : null,
          normCode
            ? sql`public.norm_dup_id(COALESCE(code, '')) = ${normCode}`
            : null,
        ].filter((c): c is ReturnType<typeof sql> => c !== null);
        if (clauses.length === 0) {
          trgmRows = [];
        } else {
          const whereOr = sql.join(clauses, sql` OR `);
          const tbl =
            entity === "cost_centre"
              ? sql.raw("cost_centre")
              : sql.raw("profit_centre");
          trgmRows = await tx.execute<RawDuplicateCandidateRow>(sql`
            SELECT id::text, name, NULL::text AS sku, NULL::text AS alias,
                   NULL::text AS barcode, NULL::text AS symbol, code,
                   NULL::text AS gstin, NULL::text AS pan,
                   parent_id::text AS parent_id,
                   (status = 'active') AS is_active
            FROM ${tbl}
            WHERE company_id = ${companyId}::uuid
              AND status = 'active'
              ${excludeCond}
              AND (${whereOr})
            LIMIT 200
          `);
        }
      }

      await tx.execute(sql.raw("RELEASE SAVEPOINT dup_trgm_query"));
      if (trgmRows !== null) {
        return { rows: trgmRows, engine: "pg_trgm" };
      }
    } catch {
      await tx.execute(sql.raw("ROLLBACK TO SAVEPOINT dup_trgm_query"));
      await tx.execute(sql.raw("RELEASE SAVEPOINT dup_trgm_query"));
      // Fallback below
    }
  }

  if (entity === "stock_item") {
    const rows = await tx.execute<RawDuplicateCandidateRow>(sql`
      SELECT id::text, name, sku, alias, barcode,
             NULL::text AS symbol, NULL::text AS code,
             NULL::text AS gstin, NULL::text AS pan,
             NULL::text AS parent_id, COALESCE(is_active, true) AS is_active
      FROM stock_item
      WHERE company_id = ${companyId}::uuid AND COALESCE(is_active, true) = true ${excludeCond}
      LIMIT 20000
    `);
    return { rows, engine: "in_process" };
  }
  if (entity === "stock_group" || entity === "stock_category") {
    const tbl =
      entity === "stock_group"
        ? sql.raw("stock_group")
        : sql.raw("stock_category");
    const rows = await tx.execute<RawDuplicateCandidateRow>(sql`
      SELECT id::text, name, NULL::text AS sku, alias, NULL::text AS barcode,
             NULL::text AS symbol, NULL::text AS code,
             NULL::text AS gstin, NULL::text AS pan,
             parent_id::text AS parent_id, COALESCE(is_active, true) AS is_active
      FROM ${tbl}
      WHERE company_id = ${companyId}::uuid AND COALESCE(is_active, true) = true ${excludeCond}
      LIMIT 20000
    `);
    return { rows, engine: "in_process" };
  }
  if (entity === "unit") {
    const rows = await tx.execute<RawDuplicateCandidateRow>(sql`
      SELECT id::text, name, NULL::text AS sku, NULL::text AS alias,
             NULL::text AS barcode, symbol, NULL::text AS code,
             NULL::text AS gstin, NULL::text AS pan,
             NULL::text AS parent_id, COALESCE(is_active, true) AS is_active
      FROM unit
      WHERE company_id = ${companyId}::uuid AND COALESCE(is_active, true) = true ${excludeCond}
      LIMIT 20000
    `);
    return { rows, engine: "in_process" };
  }
  if (entity === "godown") {
    const rows = await tx.execute<RawDuplicateCandidateRow>(sql`
      SELECT id::text, name, NULL::text AS sku, alias, NULL::text AS barcode,
             NULL::text AS symbol, code, NULL::text AS gstin, NULL::text AS pan,
             parent_id::text AS parent_id, COALESCE(is_active, true) AS is_active
      FROM godown
      WHERE company_id = ${companyId}::uuid AND COALESCE(is_active, true) = true ${excludeCond}
      LIMIT 20000
    `);
    return { rows, engine: "in_process" };
  }
  if (entity === "party" || entity === "ledger") {
    const rows = await tx.execute<RawDuplicateCandidateRow>(sql`
      SELECT id::text, name, NULL::text AS sku, alias, NULL::text AS barcode,
             NULL::text AS symbol, code, gstin, pan,
             phone, email, city, state_code,
             NULL::text AS parent_id,
             (NOT COALESCE(is_archived, false)) AS is_active
      FROM account
      WHERE company_id = ${companyId}::uuid AND COALESCE(is_archived, false) = false ${excludeCond}
      LIMIT 20000
    `);
    return { rows, engine: "in_process" };
  }
  const tbl =
    entity === "cost_centre"
      ? sql.raw("cost_centre")
      : sql.raw("profit_centre");
  const rows = await tx.execute<RawDuplicateCandidateRow>(sql`
    SELECT id::text, name, NULL::text AS sku, NULL::text AS alias,
           NULL::text AS barcode, NULL::text AS symbol, code,
           NULL::text AS gstin, NULL::text AS pan,
           parent_id::text AS parent_id, (status = 'active') AS is_active
    FROM ${tbl}
    WHERE company_id = ${companyId}::uuid AND status = 'active' ${excludeCond}
    LIMIT 20000
  `);
  return { rows, engine: "in_process" };
}

function rowFieldValue(
  row: RawDuplicateCandidateRow,
  field: string,
): string | null | undefined {
  if (field === "name") return row.name;
  if (field === "sku") return row.sku;
  if (field === "alias") return row.alias;
  if (field === "barcode") return row.barcode;
  if (field === "symbol") return row.symbol;
  if (field === "code") return row.code;
  if (field === "gstin") return row.gstin;
  if (field === "pan") return row.pan;
  if (field === "phone") return row.phone;
  if (field === "email") return row.email;
  if (field === "voucherNumber") return row.voucher_number;
  if (field === "supplierBillNo") return row.reference_no;
  return null;
}

function buildFieldDiff(
  entity: DuplicateEntityType,
  candidate: DuplicateCandidate,
  row: RawDuplicateCandidateRow,
  baseMatched: string[],
  baseDiffering: string[],
): { matchedFields: string[]; differingFields: string[] } {
  const matched = new Set<string>(baseMatched);
  const differing = new Set<string>(baseDiffering);

  const cGstin = normalizeGstinInfo(candidate.gstin);
  const rGstin = normalizeGstinInfo(row.gstin);
  if (cGstin && rGstin) {
    if (cGstin.gstin === rGstin.gstin) matched.add(`GSTIN: ${rGstin.gstin}`);
    else differing.add(`GSTIN: ${cGstin.gstin} vs ${rGstin.gstin}`);
  }

  const cPhone = normalizePhoneKey(candidate.phone);
  const rPhone = normalizePhoneKey(row.phone);
  if (cPhone && rPhone) {
    if (cPhone === rPhone) matched.add(`Phone: ${rPhone}`);
    else differing.add(`Phone: ${cPhone} vs ${rPhone}`);
  }

  const cEmail = normalizeEmailKey(candidate.email);
  const rEmail = normalizeEmailKey(row.email);
  if (cEmail && rEmail) {
    if (cEmail === rEmail) matched.add(`Email: ${rEmail}`);
    else differing.add(`Email: ${cEmail} vs ${rEmail}`);
  }

  if (candidate.city?.trim() && row.city?.trim()) {
    if (candidate.city.trim().toLowerCase() === row.city.trim().toLowerCase()) {
      matched.add(`City: ${row.city.trim()}`);
    } else {
      differing.add(`City: ${candidate.city.trim()} vs ${row.city.trim()}`);
    }
  }

  if (entity === "stock_item") {
    const cSku = normalizeIdentifierKey(candidate.sku);
    const rSku = normalizeIdentifierKey(row.sku);
    if (cSku && rSku && cSku !== rSku) {
      differing.add(`SKU: ${cSku} vs ${rSku}`);
    }
  }

  return {
    matchedFields: Array.from(matched),
    differingFields: Array.from(differing),
  };
}

function daysBetweenIsoDates(
  a?: string | null,
  b?: string | null,
): number | null {
  if (!a || !b) return null;
  const da = new Date(`${a.slice(0, 10)}T00:00:00Z`);
  const db = new Date(`${b.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(da.getTime()) || Number.isNaN(db.getTime())) return null;
  return Math.abs(Math.round((da.getTime() - db.getTime()) / 86_400_000));
}

export function evaluateDuplicateRows(
  entity: DuplicateEntityType,
  candidate: DuplicateCandidate,
  rows: RawDuplicateCandidateRow[],
  companyHandle?: string | null,
): { hard: DuplicateMatch[]; soft: DuplicateMatch[] } {
  const policy = getDuplicatePolicy(entity);
  const hardById = new Map<string, DuplicateMatch>();
  const softById = new Map<string, DuplicateMatch>();
  const candidateParent = candidate.parentId ?? null;
  const candGstin =
    entity === "party" ? normalizeGstinInfo(candidate.gstin) : null;

  for (const row of rows) {
    const rowParent = row.parent_id ?? null;
    const sameParent = rowParent === candidateParent;
    const secondary =
      [
        row.sku ? `SKU: ${row.sku}` : null,
        row.gstin ? `GSTIN: ${row.gstin}` : null,
        row.phone ? `Ph: ${row.phone}` : null,
        row.symbol ?? row.code ?? row.voucher_number ?? null,
      ]
        .filter(Boolean)
        .join(" · ") || null;
    const href = policy.buildHref(row.id, companyHandle);

    if (entity === "voucher") {
      const candVNo = normalizeVoucherBillKey(candidate.voucherNumber);
      const rowVNo = normalizeVoucherBillKey(row.voucher_number);
      const sameVType =
        !candidate.voucherType ||
        !row.voucher_type ||
        candidate.voucherType.toLowerCase() === row.voucher_type.toLowerCase();
      const sameFy =
        !candidate.financialYear ||
        !row.fy_key ||
        candidate.financialYear === row.fy_key;

      if (candVNo && rowVNo && candVNo === rowVNo && sameVType && sameFy) {
        hardById.set(row.id, {
          id: row.id,
          entity,
          label: row.voucher_number ?? row.name,
          secondaryLabel: secondary,
          field: "voucherNumber",
          severity: "hard",
          tier: "exact",
          tierClass: "HARD_BLOCK",
          overridable: false,
          score: 1,
          reasons: ["identical voucher number in the same series & FY"],
          matchedFields: [`Voucher #: ${row.voucher_number ?? candVNo}`],
          differingFields: [],
          href,
        });
        continue;
      }

      const candParty = normalizePartyLegalNameKey(candidate.name);
      const rowParty = normalizePartyLegalNameKey(row.name);
      const sameParty = Boolean(
        (candidate.partyId &&
          row.party_id &&
          candidate.partyId === row.party_id) ||
        (candParty && rowParty && candParty === rowParty),
      );
      const candBill = normalizeVoucherBillKey(candidate.supplierBillNo);
      const rowBill = normalizeVoucherBillKey(row.reference_no);

      if (sameParty && candBill && rowBill && candBill === rowBill && sameFy) {
        softById.set(row.id, {
          id: row.id,
          entity,
          label: row.reference_no ?? row.voucher_number ?? row.name,
          secondaryLabel: secondary,
          field: "supplierBillNo",
          severity: "soft",
          tier: "exact",
          tierClass: "LIKELY_DUPLICATE",
          overridable: true,
          score: 0.96,
          reasons: [
            `Supplier bill #${row.reference_no ?? candBill} already recorded for this party`,
          ],
          matchedFields: [
            `Party: ${row.name}`,
            `Bill #: ${row.reference_no ?? candBill}`,
          ],
          differingFields: [],
          href,
        });
        continue;
      }

      if (
        sameParty &&
        candidate.totalAmount !== null &&
        candidate.totalAmount !== undefined &&
        row.total_amount !== null &&
        row.total_amount !== undefined
      ) {
        try {
          const amtA = new Decimal(
            String(candidate.totalAmount).replace(/[₹,\s]/g, ""),
          );
          const amtB = new Decimal(
            String(row.total_amount).replace(/[₹,\s]/g, ""),
          );
          const dayDiff = daysBetweenIsoDates(
            candidate.voucherDate,
            row.voucher_date,
          );
          if (
            amtA.minus(amtB).abs().lte(new Decimal("1.00")) &&
            (dayDiff === null || dayDiff <= 3)
          ) {
            softById.set(row.id, {
              id: row.id,
              entity,
              label: `${row.name} · ₹${amtB.toFixed(2)}`,
              secondaryLabel: row.voucher_date ?? secondary,
              field: "totalAmount",
              severity: "soft",
              tier: "high_similarity",
              tierClass: "LIKELY_DUPLICATE",
              overridable: true,
              score: 0.9,
              reasons: [
                `Possible double entry: identical ₹${amtB.toFixed(2)} bill for this party within ${dayDiff ?? 3} days`,
              ],
              matchedFields: [
                `Party: ${row.name}`,
                `Amount: ₹${amtB.toFixed(2)}`,
              ],
              differingFields:
                candBill && rowBill && candBill !== rowBill
                  ? [`Bill #: ${candBill} vs ${rowBill}`]
                  : [],
              href,
            });
          }
        } catch {
          // Ignore unparseable amount comparison
        }
      }
      continue;
    }

    const rowGstin = entity === "party" ? normalizeGstinInfo(row.gstin) : null;
    const isDistinctValidBranchGstin = Boolean(
      entity === "party" &&
      candGstin?.valid &&
      rowGstin?.valid &&
      candGstin.gstin !== rowGstin.gstin,
    );

    for (const hk of policy.hardKeys) {
      if (hk.field === "name" && policy.scope === "parent" && !sameParent) {
        continue;
      }
      const candVal = normalizeByMode(candidate[hk.field], hk.normalizer);
      const rowVal = normalizeByMode(
        rowFieldValue(row, hk.field),
        hk.normalizer,
      );
      if (!candVal || !rowVal) continue;

      if (candVal === rowVal) {
        // Multi-branch guardrail: exact legal name with two valid distinct GSTINs is a branch, NOT a hard block
        if (hk.field === "name" && isDistinctValidBranchGstin) {
          const diff = buildFieldDiff(
            entity,
            candidate,
            row,
            [`Legal name: ${row.name}`],
            [`GSTIN: ${candGstin!.gstin} vs ${rowGstin!.gstin}`],
          );
          softById.set(row.id, {
            id: row.id,
            entity,
            label: row.name,
            secondaryLabel: secondary,
            field: "gstin",
            severity: "soft",
            tier: "high_similarity",
            tierClass: "ADVISORY_WARNING",
            overridable: true,
            isMultiBranch: true,
            score: 0.78,
            reasons: ["Same legal entity — different GST branch"],
            ...diff,
            href,
          });
          continue;
        }

        const reason =
          hk.field === "name"
            ? "exact normalized name match"
            : `identical ${hk.label.toLowerCase()}`;
        const existing = hardById.get(row.id);
        const diff = buildFieldDiff(
          entity,
          candidate,
          row,
          [`${hk.label}: ${String(rowFieldValue(row, hk.field) ?? rowVal)}`],
          [],
        );
        if (!existing) {
          hardById.set(row.id, {
            id: row.id,
            entity,
            label: row.name,
            secondaryLabel: secondary,
            field: hk.field,
            severity: "hard",
            tier: "exact",
            tierClass: "HARD_BLOCK",
            overridable: false,
            score: 1,
            reasons: [reason],
            ...diff,
            href,
          });
        } else if (!existing.reasons.includes(reason)) {
          existing.reasons.push(reason);
        }
      }
    }

    if (hardById.has(row.id)) continue;

    for (const sk of policy.softKeys) {
      const candVal = normalizeByMode(candidate[sk.field], sk.normalizer);
      const rowVal = normalizeByMode(
        rowFieldValue(row, sk.field),
        sk.normalizer,
      );
      if (!candVal || !rowVal) continue;

      if (candVal === rowVal) {
        if (sk.field === "pan" && isDistinctValidBranchGstin) {
          const diff = buildFieldDiff(
            entity,
            candidate,
            row,
            [`PAN: ${rowVal}`],
            [`GSTIN: ${candGstin!.gstin} vs ${rowGstin!.gstin}`],
          );
          softById.set(row.id, {
            id: row.id,
            entity,
            label: row.name,
            secondaryLabel: secondary,
            field: "gstin",
            severity: "soft",
            tier: "high_similarity",
            tierClass: "ADVISORY_WARNING",
            overridable: true,
            isMultiBranch: true,
            score: 0.78,
            reasons: ["Same legal entity — different GST branch"],
            ...diff,
            href,
          });
          continue;
        }

        const reason =
          sk.field === "gstin"
            ? "matching GSTIN (multi-branch parties may share a GSTIN)"
            : sk.field === "pan"
              ? "matching PAN across accounts"
              : sk.field === "phone"
                ? "same 10-digit phone number"
                : sk.field === "email"
                  ? "same email address"
                  : `matching ${sk.label.toLowerCase()}`;
        const existing = softById.get(row.id);
        const matchScore =
          sk.field === "gstin" || sk.field === "phone" || sk.field === "email"
            ? 0.94
            : 0.9;
        const tierClass: DuplicateTierClass =
          matchScore >= 0.88 ? "LIKELY_DUPLICATE" : "ADVISORY_WARNING";
        const diff = buildFieldDiff(
          entity,
          candidate,
          row,
          [`${sk.label}: ${String(rowFieldValue(row, sk.field) ?? rowVal)}`],
          [],
        );
        if (!existing || existing.score < matchScore) {
          softById.set(row.id, {
            id: row.id,
            entity,
            label: row.name,
            secondaryLabel: secondary,
            field: sk.field,
            severity: "soft",
            tier: "exact",
            tierClass,
            overridable: true,
            score: matchScore,
            reasons: existing
              ? Array.from(new Set([...existing.reasons, reason]))
              : [reason],
            ...diff,
            href,
          });
        }
      }
    }

    if (candidate.name?.trim()) {
      const candCompact = normalizeCompactKey(candidate.name);
      const rowCompact = normalizeCompactKey(row.name);
      if (candCompact && candCompact === rowCompact) {
        const diff = buildFieldDiff(
          entity,
          candidate,
          row,
          [`Name: ${row.name}`],
          [],
        );
        const reason = "same name ignoring spaces and formatting";
        const existing = softById.get(row.id);
        if (!existing || existing.score < 0.98) {
          softById.set(row.id, {
            id: row.id,
            entity,
            label: row.name,
            secondaryLabel: secondary,
            field: "name",
            severity: "soft",
            tier: "compact",
            tierClass: isDistinctValidBranchGstin
              ? "ADVISORY_WARNING"
              : "LIKELY_DUPLICATE",
            overridable: true,
            isMultiBranch: isDistinctValidBranchGstin,
            score: isDistinctValidBranchGstin ? 0.78 : 0.98,
            reasons: isDistinctValidBranchGstin
              ? ["Same legal entity — different GST branch"]
              : existing
                ? Array.from(new Set([...existing.reasons, reason]))
                : [reason],
            ...diff,
            href,
          });
        }
        continue;
      }

      const sim = scoreNameSimilarity(candidate.name, row.name, { entity });
      if (
        !sim.hasAttributeConflict &&
        !sim.isVariantOnly &&
        sim.score >= policy.softNameThreshold
      ) {
        const finalScore = isDistinctValidBranchGstin
          ? Math.min(sim.score, 0.78)
          : sim.score;
        const tierClass: DuplicateTierClass = isDistinctValidBranchGstin
          ? "ADVISORY_WARNING"
          : finalScore >= 0.88
            ? "LIKELY_DUPLICATE"
            : "ADVISORY_WARNING";
        const diff = buildFieldDiff(
          entity,
          candidate,
          row,
          [`Similar name (${Math.round(finalScore * 100)}%)`],
          sim.differingFields,
        );
        const existing = softById.get(row.id);
        if (!existing || existing.score < finalScore) {
          softById.set(row.id, {
            id: row.id,
            entity,
            label: row.name,
            secondaryLabel: secondary,
            field: "name",
            severity: "soft",
            tier: finalScore >= 0.95 ? "compact" : "high_similarity",
            tierClass,
            overridable: true,
            isMultiBranch: isDistinctValidBranchGstin,
            score: finalScore,
            reasons: isDistinctValidBranchGstin
              ? ["Same legal entity — different GST branch"]
              : sim.reasons,
            ...diff,
            href,
          });
        }
      }
    }
  }

  return {
    hard: [...hardById.values()].sort((a, b) => b.score - a.score).slice(0, 5),
    soft: [...softById.values()].sort((a, b) => b.score - a.score).slice(0, 5),
  };
}

export async function checkDuplicatesInTx(
  tx: Tx,
  companyId: string,
  entity: DuplicateEntityType,
  candidate: DuplicateCandidate,
  opts?: { excludeId?: string | null; companyHandle?: string | null },
): Promise<DuplicateCheckResult> {
  const started = performance.now();
  const { rows, engine } = await fetchCandidatesFromDb(
    tx,
    companyId,
    entity,
    candidate,
    opts?.excludeId,
  );
  const { hard, soft } = evaluateDuplicateRows(
    entity,
    candidate,
    rows,
    opts?.companyHandle,
  );
  return {
    entity,
    hard,
    soft,
    engine,
    latencyMs: Number((performance.now() - started).toFixed(2)),
  };
}

export async function checkDuplicates(
  scope: Pick<ReportScope, "companyId" | "userId">,
  entity: DuplicateEntityType,
  candidate: DuplicateCandidate,
  opts?: { excludeId?: string | null; companyHandle?: string | null },
): Promise<DuplicateCheckResult> {
  return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
    checkDuplicatesInTx(tx, scope.companyId, entity, candidate, opts),
  );
}

/**
 * Race-safe enforcement inside write transactions via `pg_advisory_xact_lock`.
 * Hard duplicates can never be bypassed; acknowledged soft matches are appended to `duplicate_override_log`.
 */
export async function enforceDuplicatesInTx(
  tx: Tx,
  scope: Pick<ReportScope, "companyId" | "userId">,
  entity: DuplicateEntityType,
  candidate: DuplicateCandidate,
  opts?: EnforceDuplicateOptions,
): Promise<{
  checkResult: DuplicateCheckResult;
  logOverride: (createdRecordId?: string | null) => Promise<void>;
}> {
  const policy = getDuplicatePolicy(entity);
  const parentScopeKey =
    policy.scope === "parent" ? (candidate.parentId ?? "root") : "company";

  const lockKeys: string[] = [];
  for (const hk of policy.hardKeys) {
    const normVal = normalizeByMode(candidate[hk.field], hk.normalizer);
    if (!normVal) continue;
    const scopePart = hk.field === "name" ? parentScopeKey : "company";
    lockKeys.push(
      `${scope.companyId}:${entity}:${scopePart}:${hk.field}:${normVal}`,
    );
  }
  lockKeys.sort();

  for (const lk of lockKeys) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lk}))`);
  }

  const checkResult = await checkDuplicatesInTx(
    tx,
    scope.companyId,
    entity,
    candidate,
    {
      excludeId: opts?.excludeId,
      companyHandle: opts?.companyHandle,
    },
  );

  const allowSoftOverride = Boolean(
    opts?.overridePolicy?.allowDuplicate ?? opts?.acknowledgeSimilar,
  );
  const effectiveAckIds =
    opts?.overridePolicy?.acknowledgedMatchIds ?? opts?.acknowledgedMatchIds;

  if (checkResult.hard.length > 0) {
    throw new DuplicateGuardError(
      "DUPLICATE_HARD_BLOCK",
      entity,
      checkResult.hard,
    );
  }

  if (checkResult.soft.length > 0 && opts?.enforceSoftAck) {
    const ackedSet = new Set(effectiveAckIds ?? []);
    const allAcked =
      ackedSet.size === 0 || checkResult.soft.every((m) => ackedSet.has(m.id));
    if (!allowSoftOverride || !allAcked) {
      throw new DuplicateGuardError(
        "DUPLICATE_SOFT_ACK_REQUIRED",
        entity,
        checkResult.soft,
      );
    }
  }

  if (
    checkResult.soft.length > 0 &&
    allowSoftOverride &&
    !opts?.bypassRbacCheck &&
    opts?.userRole !== undefined
  ) {
    const perm =
      opts.overridePolicy?.importBatchId || opts.importBatchId
        ? "imports.override_duplicates"
        : "duplicates.override";
    const decision = authorize(opts.userRole, perm);
    if (!decision.allowed) {
      throw new DuplicateOverrideForbiddenError();
    }
  }

  const logOverride = async (createdRecordId?: string | null) => {
    if (checkResult.soft.length === 0 || !allowSoftOverride) return;
    const maxScore = checkResult.soft.reduce(
      (max, m) => Math.max(max, m.score),
      0,
    );
    const reasons = Array.from(
      new Set(checkResult.soft.flatMap((m) => m.reasons)),
    ).slice(0, 10);
    const matchedIds = checkResult.soft.map((m) => m.id);
    const candidateLabel =
      candidate.name?.trim() ||
      candidate.sku?.trim() ||
      candidate.gstin?.trim() ||
      candidate.voucherNumber?.trim() ||
      entity;
    const recordUuid = isUuid(createdRecordId) ? createdRecordId : null;
    const userReason =
      opts?.overridePolicy?.reason?.trim() ||
      opts?.overrideReason?.trim() ||
      null;
    const importBatchId =
      opts?.overridePolicy?.importBatchId || opts?.importBatchId || null;
    const hasLikely = checkResult.soft.some(
      (m) => m.tierClass === "LIKELY_DUPLICATE" || m.score >= 0.88,
    );
    const overrideType =
      opts?.overridePolicy?.overrideType ??
      (hasLikely ? "LIKELY_DUPLICATE" : "SOFT_WARNING");

    const matchedIdsSql =
      matchedIds.length === 0
        ? sql`'{}'::text[]`
        : sql`ARRAY[${sql.join(
            matchedIds.map((id) => sql`${id}`),
            sql`, `,
          )}]::text[]`;

    await tx.execute(sql.raw("SAVEPOINT dup_override_insert"));
    try {
      await tx.execute(sql`
        INSERT INTO duplicate_override_log (
          company_id, user_id, entity, created_record_id,
          candidate_label, matched_ids, max_score, reasons,
          override_type, user_reason, import_batch_id
        )
        VALUES (
          ${scope.companyId}::uuid,
          ${scope.userId},
          ${entity},
          ${recordUuid ? sql`${recordUuid}::uuid` : sql`NULL`},
          ${candidateLabel},
          ${matchedIdsSql},
          ${maxScore.toFixed(4)}::numeric,
          ${JSON.stringify(reasons)}::jsonb,
          ${overrideType},
          ${userReason},
          ${isUuid(importBatchId) ? sql`${importBatchId}::uuid` : sql`NULL`}
        )
      `);
      await tx.execute(sql.raw("RELEASE SAVEPOINT dup_override_insert"));
    } catch {
      await tx.execute(sql.raw("ROLLBACK TO SAVEPOINT dup_override_insert"));
      await tx.execute(sql.raw("RELEASE SAVEPOINT dup_override_insert"));
      await tx.execute(sql`
        INSERT INTO duplicate_override_log (
          company_id, user_id, entity, created_record_id,
          candidate_label, matched_ids, max_score, reasons
        )
        VALUES (
          ${scope.companyId}::uuid,
          ${scope.userId},
          ${entity},
          ${recordUuid ? sql`${recordUuid}::uuid` : sql`NULL`},
          ${candidateLabel},
          ${matchedIdsSql},
          ${maxScore.toFixed(4)}::numeric,
          ${JSON.stringify(reasons)}::jsonb
        )
      `);
    }

    await recordAuditLogInTx(tx, {
      companyId: scope.companyId,
      userId: scope.userId,
      action: "duplicate_override",
      entityType: entity,
      entityId: recordUuid ?? (matchedIds[0] || scope.companyId),
      changes: {
        overrideType,
        candidateLabel,
        matchedExistingIds: matchedIds,
        matchScore: Number(maxScore.toFixed(4)),
        matchReasons: reasons,
        userReason,
        importBatchId,
      },
    });
  };

  if (
    opts?.createdRecordId &&
    allowSoftOverride &&
    checkResult.soft.length > 0
  ) {
    await logOverride(opts.createdRecordId);
  }

  return { checkResult, logOverride };
}
