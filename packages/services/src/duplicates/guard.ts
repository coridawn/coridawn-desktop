import { sql } from "drizzle-orm";
import type { ReportScope } from "@coridawn/contracts";
import { createDb, createSql, withTenantTx } from "@coridawn/db";
import { getDuplicatePolicy, normalizeByMode } from "./duplicate-policy";
import {
  normalizeCompactKey,
  normalizeIdentifierKey,
  normalizeMasterNameKey,
  normalizePartyLegalNameKey,
} from "./normalize";
import { scoreNameSimilarity } from "./similarity";
import {
  DuplicateGuardError,
  type DuplicateCandidate,
  type DuplicateCheckResult,
  type DuplicateEntityType,
  type DuplicateMatch,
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
  const normAlias = normalizeMasterNameKey(candidate.alias);
  const normSku = normalizeIdentifierKey(candidate.sku);
  const normBarcode = normalizeIdentifierKey(candidate.barcode);
  const normSymbol = normalizeIdentifierKey(candidate.symbol);
  const normCode = normalizeIdentifierKey(candidate.code);
  const normGstin = normalizeIdentifierKey(candidate.gstin);
  const normPan = normalizeIdentifierKey(candidate.pan);

  const excludeCond = isUuid(excludeId)
    ? sql`AND id <> ${excludeId}::uuid`
    : sql``;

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
          normGstin
            ? sql`public.norm_dup_id(COALESCE(gstin, '')) = ${normGstin}`
            : null,
          normPan
            ? sql`public.norm_dup_id(COALESCE(pan, '')) = ${normPan}`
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
             NULL::text AS symbol, code, gstin, pan, NULL::text AS parent_id,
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
  return null;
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

  for (const row of rows) {
    const rowParent = row.parent_id ?? null;
    const sameParent = rowParent === candidateParent;
    const secondary =
      [
        row.sku ? `SKU: ${row.sku}` : null,
        row.gstin ? `GSTIN: ${row.gstin}` : null,
        row.symbol ?? row.code ?? null,
      ]
        .filter(Boolean)
        .join(" · ") || null;
    const href = policy.buildHref(row.id, companyHandle);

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
        const existing = hardById.get(row.id);
        const reason =
          hk.field === "name"
            ? "exact normalized name match"
            : `identical ${hk.label.toLowerCase()}`;
        if (!existing) {
          hardById.set(row.id, {
            id: row.id,
            entity,
            label: row.name,
            secondaryLabel: secondary,
            field: hk.field,
            severity: "hard",
            tier: "exact",
            score: 1,
            reasons: [reason],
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
        const reason =
          sk.field === "gstin"
            ? "matching GSTIN (multi-branch parties may share a prefix or branch GSTIN)"
            : sk.field === "pan"
              ? "matching PAN across accounts"
              : `matching ${sk.label.toLowerCase()}`;
        const existing = softById.get(row.id);
        if (!existing || existing.score < 0.92) {
          softById.set(row.id, {
            id: row.id,
            entity,
            label: row.name,
            secondaryLabel: secondary,
            field: sk.field,
            severity: "soft",
            tier: "exact",
            score: 0.92,
            reasons: existing
              ? Array.from(new Set([...existing.reasons, reason]))
              : [reason],
            href,
          });
        }
      }
    }

    if (candidate.name?.trim()) {
      const candCompact = normalizeCompactKey(candidate.name);
      const rowCompact = normalizeCompactKey(row.name);
      if (candCompact && candCompact === rowCompact) {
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
            score: 0.98,
            reasons: existing
              ? Array.from(new Set([...existing.reasons, reason]))
              : [reason],
            href,
          });
        }
        continue;
      }

      const sim = scoreNameSimilarity(candidate.name, row.name);
      if (sim.isVariantOnly && sim.score >= policy.variantMinThreshold) {
        const existing = softById.get(row.id);
        if (!existing || existing.score < sim.score) {
          softById.set(row.id, {
            id: row.id,
            entity,
            label: row.name,
            secondaryLabel: secondary,
            field: "name",
            severity: "soft",
            tier: "variant_similar",
            score: sim.score,
            reasons: sim.reasons,
            href,
          });
        }
      } else if (!sim.isVariantOnly && sim.score >= policy.softNameThreshold) {
        const existing = softById.get(row.id);
        if (!existing || existing.score < sim.score) {
          softById.set(row.id, {
            id: row.id,
            entity,
            label: row.name,
            secondaryLabel: secondary,
            field: "name",
            severity: "soft",
            tier: sim.score >= 0.95 ? "compact" : "high_similarity",
            score: sim.score,
            reasons: sim.reasons,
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

  if (checkResult.hard.length > 0) {
    throw new DuplicateGuardError(
      "DUPLICATE_HARD_BLOCK",
      entity,
      checkResult.hard,
    );
  }

  if (checkResult.soft.length > 0 && opts?.enforceSoftAck) {
    const ackedSet = new Set(opts.acknowledgedMatchIds ?? []);
    const allAcked =
      ackedSet.size === 0 || checkResult.soft.every((m) => ackedSet.has(m.id));
    if (!opts.acknowledgeSimilar || !allAcked) {
      throw new DuplicateGuardError(
        "DUPLICATE_SOFT_ACK_REQUIRED",
        entity,
        checkResult.soft,
      );
    }
  }

  const logOverride = async (createdRecordId?: string | null) => {
    if (checkResult.soft.length === 0 || !opts?.acknowledgeSimilar) return;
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
      entity;
    const recordUuid = isUuid(createdRecordId) ? createdRecordId : null;

    const matchedIdsSql =
      matchedIds.length === 0
        ? sql`'{}'::text[]`
        : sql`ARRAY[${sql.join(
            matchedIds.map((id) => sql`${id}`),
            sql`, `,
          )}]::text[]`;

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
  };

  if (
    opts?.createdRecordId &&
    opts?.acknowledgeSimilar &&
    checkResult.soft.length > 0
  ) {
    await logOverride(opts.createdRecordId);
  }

  return { checkResult, logOverride };
}
