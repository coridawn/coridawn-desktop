import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
  formatQty,
  formatRate6,
  reduceUnitRatio,
} from "@coridawn/contracts/money";
import { createHash } from "node:crypto";
import { cleanTallyXml, parseXml, nodeToJson, type XmlNode } from "./xml";

ensureMoneyDecimalConfig();
import { detectEntity, extractEntity, resolveEntity } from "./tally";
import {
  ENTITY_ORDER,
  normalizeGroupLookupKey,
  predefinedGroup,
  type CostCentreRecord,
  type CurrencyRecord,
  type EntityKind,
  type GodownRecord,
  type LedgerRecord,
  type PriceListRecord,
  type StockCategoryRecord,
  type StockGroupRecord,
  type StockItemRecord,
  type UnitRecord,
  type VoucherRecord,
  type VoucherTypeRecord,
} from "./types";
import { GST_STATES } from "@coridawn/tax";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Tx = any;
/* eslint-enable @typescript-eslint/no-explicit-any */

const MASTER_ENTITIES = ENTITY_ORDER.filter((e) => e !== "voucher");

export interface ImportRunResult {
  jobId: string;
  companyId: string;
  entities: Array<{
    entity: EntityKind;
    sourceTotal: number;
    committed: number;
    quarantined: number;
    status: string;
  }>;
  vouchers: { committed: number; quarantined: number };
  controls: Array<{
    name: string;
    source: string;
    imported: string;
    difference: string;
    status: string;
  }>;
  quarantined: number;
}

export interface StageResult {
  entity: EntityKind;
  received: number;
  staged: number;
  skipped: number;
}

function hash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function normaliseKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ").replace(/\.$/, "");
}

function normAlphaNumId(value: string): string {
  return value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

function mapStateCode(stateName?: string): string | undefined {
  if (!stateName) return undefined;
  const needle = normaliseKey(stateName);
  for (const state of GST_STATES) {
    const name = normaliseKey(state.name);
    if (name === needle || needle.includes(name) || name.includes(needle))
      return state.code;
  }
  return undefined;
}

/** Maps a Tally voucher type name to the kernel's voucher type vocabulary. */
export function normaliseVoucherType(
  typeName: string,
  baseType?: string,
): string {
  const t = `${typeName} ${baseType ?? ""}`.toLowerCase();
  if (t.includes("memorandum")) return "memorandum";
  if (t.includes("delivery note") || t.includes("deliverynote"))
    return "delivery_note";
  if (t.includes("receipt note") || t.includes("receiptnote"))
    return "receipt_note";
  if (t.includes("purchase order") || t.includes("purchaseorder"))
    return "purchase_order";
  if (t.includes("stock journal") || t.includes("manufacturing"))
    return "stock_journal";
  if (t.includes("credit note") || t.includes("creditnote"))
    return "credit_note";
  if (t.includes("debit note") || t.includes("debitnote")) return "debit_note";
  if (t.includes("sales") || t.includes("sale")) return "sales";
  if (t.includes("purchase")) return "purchase";
  if (t.includes("receipt")) return "receipt";
  if (t.includes("payment")) return "payment";
  if (t.includes("contra")) return "contra";
  if (
    t.includes("journal") ||
    t.includes("adjustment") ||
    t.includes("opening")
  )
    return "journal";
  return "journal";
}

// ---------------------------------------------------------------------------
// Staging
// ---------------------------------------------------------------------------

/**
 * Stores a raw Tally XML chunk and stages every record it contains.
 * Safe to call repeatedly: artifact content and staged records are deduplicated.
 */
export async function stageTallyXml(
  tx: Tx,
  input: {
    jobId: string;
    userId: string;
    companyId: string | null;
    entityHint?: string;
    xml: string;
    sequence?: number;
  },
): Promise<StageResult> {
  const { jobId, userId, companyId } = input;
  const xml = cleanTallyXml(input.xml);
  const entityHint = input.entityHint ? resolveEntity(input.entityHint) : null;

  let root: XmlNode;
  try {
    root = parseXml(xml);
  } catch (error) {
    throw new ImportXmlError(
      `INVALID_XML: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const entity = entityHint ?? detectEntity(root);
  if (!entity) {
    throw new ImportXmlError(
      "UNSUPPORTED_ENTITY: the upload does not contain a Tally collection the importer recognises.",
    );
  }

  const contentHash = createHash("sha256").update(xml).digest("hex");
  const artifact = await tx.execute(sql`
    INSERT INTO import_artifact (job_id, user_id, entity, sequence, content, byte_length, content_hash)
    VALUES (${jobId}, ${userId}, ${entity}, ${input.sequence ?? 0}, ${xml}, ${xml.length}, ${contentHash})
    ON CONFLICT (job_id, entity, sequence, content_hash) DO NOTHING
    RETURNING id
  `);

  const extracted = extractEntity(root, entity);
  if ((artifact as unknown[]).length === 0) {
    return {
      entity,
      received: extracted.records.length,
      staged: 0,
      skipped: extracted.records.length,
    };
  }

  let staged = 0;
  let skipped = 0;
  const seen = new Set<string>();

  for (const record of extracted.records) {
    if (seen.has(record.sourceKey)) {
      skipped += 1;
      continue;
    }
    seen.add(record.sourceKey);
    const payloadHash = hash(record.payload);
    const result = await tx.execute(sql`
      INSERT INTO import_staging
        (job_id, user_id, company_id, entity, source_key, source_guid, source_name, payload, payload_hash)
      VALUES
        (${jobId}, ${userId}, ${companyId}, ${entity}, ${record.sourceKey}, ${record.sourceGuid ?? null},
         ${record.sourceName ?? null}, ${JSON.stringify(record.payload)}::jsonb, ${payloadHash})
      ON CONFLICT (job_id, entity, source_key) DO NOTHING
      RETURNING id
    `);
    if ((result as unknown[]).length > 0) staged += 1;
    else skipped += 1;
  }

  await tx.execute(sql`
    INSERT INTO import_stage_progress (job_id, entity, source_total, staged, status, updated_at)
    VALUES (${jobId}, ${entity}, ${extracted.records.length}, ${staged}, 'staged', NOW())
    ON CONFLICT (job_id, entity) DO UPDATE
      SET source_total = import_stage_progress.source_total + EXCLUDED.source_total,
          staged = import_stage_progress.staged + EXCLUDED.staged,
          status = 'staged',
          updated_at = NOW()
  `);

  await tx.execute(sql`
    UPDATE import_job
    SET stage = 'data_received', updated_at = NOW()
    WHERE id = ${jobId}
  `);

  return { entity, received: extracted.records.length, staged, skipped };
}

/**
 * Stages every recognized Tally entity inside a combined XML export (e.g.
 * Masters + Transactions in a single `<ENVELOPE>`). Idempotent and atomic.
 */
export async function stageTallyBundle(
  tx: Tx,
  input: {
    jobId: string;
    userId: string;
    companyId: string | null;
    xml: string;
    sequence?: number;
  },
): Promise<{ results: StageResult[]; totalStaged: number }> {
  const sanitizedXml = cleanTallyXml(input.xml);
  let root: XmlNode;
  try {
    root = parseXml(sanitizedXml);
  } catch (error) {
    throw new ImportXmlError(
      `INVALID_XML: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const results: StageResult[] = [];
  let totalStaged = 0;

  for (const entity of ENTITY_ORDER) {
    const extracted = extractEntity(root, entity);
    if (extracted.records.length === 0) continue;

    const contentHash = createHash("sha256")
      .update(`${entity}:${sanitizedXml}`)
      .digest("hex");
    await tx.execute(sql`
      INSERT INTO import_artifact (job_id, user_id, entity, sequence, content, byte_length, content_hash)
      VALUES (${input.jobId}, ${input.userId}, ${entity}, ${input.sequence ?? 0},
              ${sanitizedXml}, ${sanitizedXml.length}, ${contentHash})
      ON CONFLICT (job_id, entity, sequence, content_hash) DO NOTHING
    `);

    let staged = 0;
    let skipped = 0;
    const seen = new Set<string>();

    for (const record of extracted.records) {
      if (seen.has(record.sourceKey)) {
        skipped += 1;
        continue;
      }
      seen.add(record.sourceKey);
      const res = await tx.execute(sql`
        INSERT INTO import_staging
          (job_id, user_id, company_id, entity, source_key, source_guid, source_name, payload, payload_hash)
        VALUES
          (${input.jobId}, ${input.userId}, ${input.companyId}, ${entity}, ${record.sourceKey},
           ${record.sourceGuid ?? null}, ${record.sourceName ?? null},
           ${JSON.stringify(record.payload)}::jsonb, ${hash(record.payload)})
        ON CONFLICT (job_id, entity, source_key) DO NOTHING
        RETURNING id
      `);
      if ((res as unknown[]).length > 0) staged += 1;
      else skipped += 1;
    }

    totalStaged += staged;
    await tx.execute(sql`
      INSERT INTO import_stage_progress (job_id, entity, source_total, staged, status, updated_at)
      VALUES (${input.jobId}, ${entity}, ${extracted.records.length}, ${staged}, 'staged', NOW())
      ON CONFLICT (job_id, entity) DO UPDATE
        SET source_total = import_stage_progress.source_total + EXCLUDED.source_total,
            staged = import_stage_progress.staged + EXCLUDED.staged,
            status = 'staged',
            updated_at = NOW()
    `);
    results.push({
      entity,
      received: extracted.records.length,
      staged,
      skipped,
    });
  }

  if (results.length > 0) {
    await tx.execute(sql`
      UPDATE import_job
      SET stage = 'data_received', updated_at = NOW()
      WHERE id = ${input.jobId}
    `);
  }

  return { results, totalStaged };
}

export class ImportXmlError extends Error {}

// ---------------------------------------------------------------------------
// Commit
// ---------------------------------------------------------------------------

interface CommitContext {
  companyId: string;
  jobId: string;
  userId: string;
}

async function quarantine(
  tx: Tx,
  ctx: CommitContext,
  stagingId: string,
  code: string,
  detail?: string,
): Promise<void> {
  await tx.execute(sql`
    UPDATE import_staging
    SET status = 'quarantined', reason_code = ${code}, reason_detail = ${detail ?? null},
        attempts = attempts + 1, updated_at = NOW()
    WHERE id = ${stagingId}
  `);
}

async function markCommitted(
  tx: Tx,
  stagingId: string,
  canonicalId: string,
): Promise<void> {
  await tx.execute(sql`
    UPDATE import_staging
    SET status = 'committed', canonical_id = ${canonicalId}, reason_code = NULL, reason_detail = NULL,
        attempts = attempts + 1, updated_at = NOW()
    WHERE id = ${stagingId}
  `);
}

interface StagedRow {
  id: string;
  source_key: string;
  source_guid: string | null;
  source_name: string | null;
  payload: Record<string, unknown>;
}

async function stagedRows(
  tx: Tx,
  jobId: string,
  entity: EntityKind,
): Promise<StagedRow[]> {
  const rows = (await tx.execute(sql`
    SELECT id, source_key, source_guid, source_name, payload
    FROM import_staging
    WHERE job_id = ${jobId} AND entity = ${entity} AND status = 'staged'
    ORDER BY created_at ASC, id ASC
  `)) as StagedRow[];
  return rows;
}

async function setProgress(
  tx: Tx,
  jobId: string,
  entity: EntityKind,
  values: {
    committed: number;
    quarantined: number;
    status: string;
    lastError?: string | null;
  },
): Promise<void> {
  await tx.execute(sql`
    INSERT INTO import_stage_progress
      (job_id, entity, committed, quarantined, status, last_error, started_at, finished_at, updated_at)
    VALUES
      (${jobId}, ${entity}, ${values.committed}, ${values.quarantined}, ${values.status},
       ${values.lastError ?? null}, NOW(), NOW(), NOW())
    ON CONFLICT (job_id, entity) DO UPDATE
      SET committed = EXCLUDED.committed,
          quarantined = EXCLUDED.quarantined,
          status = EXCLUDED.status,
          last_error = EXCLUDED.last_error,
          finished_at = NOW(),
          updated_at = NOW()
  `);
}

type MasterLookupTable =
  | "account_group"
  | "account"
  | "stock_group"
  | "stock_category"
  | "godown"
  | "cost_centre"
  | "currency_master"
  | "voucher_type"
  | "unit"
  | "stock_item"
  | "price_list";

interface MasterMatch {
  id: string;
  tallyGuid: string | null;
  preserveIdentity: boolean;
}

interface FindIdOpts {
  symbol?: string | null;
  code?: string | null;
  originalName?: string | null;
}

async function findMasterMatch(
  tx: Tx,
  table: MasterLookupTable,
  companyId: string,
  guid: string | null,
  name: string,
  opts: FindIdOpts = {},
): Promise<MasterMatch | null> {
  const symbol = opts.symbol?.trim() || null;
  const code = opts.code?.trim() || null;
  const originalName = opts.originalName?.trim() || null;

  let activeFilter: ReturnType<typeof sql> | null = null;
  let preserveExpr = sql`false`;
  let matchExpr = sql`lower(trim(name)) = lower(trim(${name}))`;

  switch (table) {
    case "unit":
      activeFilter = sql`is_active = true`;
      preserveExpr = sql`COALESCE(seed_source = 'product_default', false)`;
      matchExpr = sql`(
        public.norm_dup_key(name) = public.norm_dup_key(${name})
        OR (${symbol}::text IS NOT NULL AND public.norm_dup_id(${symbol}) <> '' AND symbol IS NOT NULL AND public.norm_dup_id(symbol) = public.norm_dup_id(${symbol}))
        OR (public.norm_dup_id(${name}) <> '' AND symbol IS NOT NULL AND public.norm_dup_id(symbol) = public.norm_dup_id(${name}))
        OR (${symbol}::text IS NOT NULL AND public.norm_dup_key(${symbol}) <> '' AND public.norm_dup_key(name) = public.norm_dup_key(${symbol}))
        OR (${originalName}::text IS NOT NULL AND public.norm_dup_key(${originalName}) <> '' AND public.norm_dup_key(name) = public.norm_dup_key(${originalName}))
      )`;
      break;
    case "godown":
      activeFilter = sql`is_active = true`;
      matchExpr = sql`(
        public.norm_dup_key(name) = public.norm_dup_key(${name})
        OR (${code}::text IS NOT NULL AND public.norm_dup_id(${code}) <> '' AND code IS NOT NULL AND public.norm_dup_id(code) = public.norm_dup_id(${code}))
      )`;
      break;
    case "stock_group":
    case "stock_category":
    case "stock_item":
      activeFilter = sql`is_active = true`;
      matchExpr = sql`public.norm_dup_key(name) = public.norm_dup_key(${name})`;
      break;
    case "cost_centre":
      activeFilter = sql`status = 'active'`;
      matchExpr = sql`public.norm_dup_key(name) = public.norm_dup_key(${name})`;
      break;
    case "currency_master":
      matchExpr = sql`(
        public.norm_dup_key(name) = public.norm_dup_key(${name})
        OR (${symbol}::text IS NOT NULL AND public.norm_dup_key(${symbol}) <> '' AND symbol IS NOT NULL AND public.norm_dup_key(symbol) = public.norm_dup_key(${symbol}))
      )`;
      break;
    case "voucher_type":
      activeFilter = sql`is_active = true`;
      preserveExpr = sql`COALESCE(is_predefined, false)`;
      matchExpr = sql`public.norm_dup_key(name) = public.norm_dup_key(${name})`;
      break;
    case "price_list":
      activeFilter = sql`is_active = true`;
      matchExpr = sql`public.norm_dup_key(name) = public.norm_dup_key(${name})`;
      break;
    case "account":
      activeFilter = sql`is_archived = false`;
      preserveExpr = sql`COALESCE(is_system, false)`;
      matchExpr = sql`lower(trim(name)) = lower(trim(${name}))`;
      break;
    case "account_group":
      activeFilter = sql`archived_at IS NULL`;
      preserveExpr = sql`COALESCE(is_predefined, false)`;
      matchExpr = sql`lower(trim(name)) = lower(trim(${name}))`;
      break;
  }

  const namePredicate = activeFilter
    ? sql`((${activeFilter}) AND (${matchExpr}))`
    : matchExpr;

  const orderParts = [
    sql`CASE WHEN (${guid}::text IS NOT NULL AND tally_guid = ${guid}) THEN 1 ELSE 0 END DESC`,
  ];
  if (activeFilter) {
    orderParts.push(sql`CASE WHEN (${activeFilter}) THEN 1 ELSE 0 END DESC`);
  }
  orderParts.push(sql`created_at ASC`);

  const rows = (await tx.execute(sql`
    SELECT
      id::text AS id,
      tally_guid AS "tallyGuid",
      (${preserveExpr}) AS "preserveIdentity"
    FROM ${sql.raw(`"${table}"`)}
    WHERE company_id = ${companyId}
      AND (
        (${guid}::text IS NOT NULL AND tally_guid = ${guid})
        OR (${namePredicate})
      )
    ORDER BY ${sql.join(orderParts, sql`, `)}
    LIMIT 1
  `)) as MasterMatch[];
  return rows[0] ?? null;
}

async function findId(
  tx: Tx,
  table: MasterLookupTable,
  companyId: string,
  guid: string | null,
  name: string,
  opts: FindIdOpts = {},
): Promise<string | null> {
  const match = await findMasterMatch(tx, table, companyId, guid, name, opts);
  return match?.id ?? null;
}

async function upsertSimpleMaster(
  tx: Tx,
  ctx: CommitContext,
  table:
    | "stock_group"
    | "stock_category"
    | "godown"
    | "cost_centre"
    | "currency_master"
    | "voucher_type"
    | "unit",
  row: StagedRow,
  columns: Record<string, unknown>,
): Promise<string> {
  const name = String(row.payload["name"] ?? row.source_name ?? "").trim();
  const guid = row.source_guid;
  const match = await findMasterMatch(tx, table, ctx.companyId, guid, name, {
    symbol:
      typeof columns["symbol"] === "string" ? columns["symbol"] : undefined,
    code: typeof columns["code"] === "string" ? columns["code"] : undefined,
    originalName:
      typeof columns["original_name"] === "string"
        ? columns["original_name"]
        : undefined,
  });

  const entries = Object.entries(columns).filter(
    ([, value]) => value !== undefined,
  );
  const allColumns = [
    "company_id",
    "name",
    "tally_guid",
    "import_job_id",
    ...entries.map(([k]) => k),
  ];
  const allValues: unknown[] = [
    ctx.companyId,
    name,
    guid,
    ctx.jobId,
    ...entries.map(([, v]) => v),
  ];

  if (match) {
    // Preserve seeded / predefined / pre-existing Coridawn masters (never clobber name/symbol/numbering/import_job_id)
    if (match.preserveIdentity || match.tallyGuid === null) {
      await tx.execute(sql`
        UPDATE ${sql.raw(`"${table}"`)}
        SET tally_guid = COALESCE(tally_guid, ${guid}),
            updated_at = NOW()
        WHERE id = ${match.id}
      `);
      return match.id;
    }

    const safeEntries = entries.filter(
      ([key]) =>
        key !== "import_job_id" &&
        key !== "symbol" &&
        key !== "code" &&
        key !== "seed_source",
    );
    const setFragments = safeEntries.map(
      ([key, value]) => sql`${sql.raw(`"${key}"`)} = ${value}`,
    );
    setFragments.push(sql`tally_guid = COALESCE(tally_guid, ${guid})`);
    setFragments.push(sql`updated_at = NOW()`);
    await tx.execute(sql`
      UPDATE ${sql.raw(`"${table}"`)}
      SET ${sql.join(setFragments, sql`, `)}
      WHERE id = ${match.id}
    `);
    return match.id;
  }

  const columnSql = allColumns.map((c) => sql.raw(`"${c}"`));
  const [inserted] = (await tx.execute(sql`
    INSERT INTO ${sql.raw(`"${table}"`)} (${sql.join(columnSql, sql`, `)})
    VALUES (${sql.join(
      allValues.map((v) => sql`${v}`),
      sql`, `,
    )})
    RETURNING id
  `)) as Array<{ id: string }>;
  if (!inserted) throw new Error(`Failed to insert ${table}`);
  return inserted.id;
}

// --- account groups ---------------------------------------------------------

interface ExistingGroupMeta {
  id: string;
  name: string;
  parentId: string | null;
  nature: string;
  normalBalance: string | null;
  isPredefined: boolean;
  isPartyGroup: boolean;
  affectsGrossProfit: boolean;
  reservedKey: string | null;
}

const VALID_NATURES = new Set([
  "asset",
  "liability",
  "equity",
  "income",
  "expense",
  "other",
]);

function defaultNormalForNature(nature: string): "Dr" | "Cr" | null {
  if (nature === "asset" || nature === "expense") return "Dr";
  if (nature === "liability" || nature === "equity" || nature === "income") {
    return "Cr";
  }
  return null;
}

async function commitGroups(tx: Tx, ctx: CommitContext, rows: StagedRow[]) {
  const existingRows = (await tx.execute(sql`
    SELECT id::text, name, parent_id::text AS "parentId", nature,
           normal_balance AS "normalBalance", is_predefined AS "isPredefined",
           COALESCE(is_party_group, false) AS "isPartyGroup",
           COALESCE(affects_gross_profit, false) AS "affectsGrossProfit",
           reserved_key AS "reservedKey"
    FROM account_group
    WHERE company_id = ${ctx.companyId}
  `)) as ExistingGroupMeta[];

  const dbByKey = new Map<string, ExistingGroupMeta>();
  const dbById = new Map<string, ExistingGroupMeta>();
  for (const g of existingRows) {
    dbById.set(g.id, g);
    dbByKey.set(normaliseKey(g.name), g);
  }

  const stagedByKey = new Map<
    string,
    { row: StagedRow; name: string; parentName: string | null }
  >();
  for (const row of rows) {
    const name = String(row.payload["name"] ?? "").trim();
    if (!name) continue;
    const rawParent =
      (row.payload["parent"] as string | undefined)?.trim() || null;
    const parentName =
      rawParent && normaliseKey(rawParent) !== "primary" ? rawParent : null;
    stagedByKey.set(normaliseKey(name), { row, name, parentName });
  }

  const findDbGroup = (name: string): ExistingGroupMeta | undefined => {
    const direct = dbByKey.get(normaliseKey(name));
    if (direct) return direct;
    const canonical = predefinedGroup(name);
    if (canonical) {
      const byCanonical = dbByKey.get(normaliseKey(canonical.name));
      if (byCanonical) return byCanonical;
    }
    const leafKey = normaliseKey(normalizeGroupLookupKey(name));
    return dbByKey.get(leafKey);
  };

  // Topologically order staged groups so parents commit before children
  const ordered: typeof rows = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const visit = (key: string) => {
    if (visited.has(key) || visiting.has(key)) return;
    const item = stagedByKey.get(key);
    if (!item) return;
    visiting.add(key);
    if (item.parentName) {
      const pKey = normaliseKey(item.parentName);
      if (stagedByKey.has(pKey)) visit(pKey);
    }
    visiting.delete(key);
    visited.add(key);
    ordered.push(item.row);
  };
  for (const key of stagedByKey.keys()) visit(key);
  for (const row of rows) {
    if (!ordered.includes(row)) ordered.push(row);
  }

  let committed = 0;

  for (const row of ordered) {
    const name = String(row.payload["name"] ?? "").trim();
    const rawParent =
      (row.payload["parent"] as string | undefined)?.trim() || null;
    const explicitParentId =
      (row.payload["parentGroupId"] as string | undefined)?.trim() || null;
    const parentName =
      rawParent && normaliseKey(rawParent) !== "primary" ? rawParent : null;
    const predefined = predefinedGroup(name);

    const existingId = await findId(
      tx,
      "account_group",
      ctx.companyId,
      row.source_guid,
      name,
    );
    const existingMeta = existingId
      ? dbById.get(existingId)
      : findDbGroup(name);

    // Protect existing predefined groups: enrich safe metadata without changing name/parent/nature
    if (existingMeta?.isPredefined) {
      await tx.execute(sql`
        UPDATE account_group SET
          tally_guid = COALESCE(${row.source_guid}, tally_guid),
          alias = COALESCE(${(row.payload["alias"] as string | undefined) ?? null}, alias),
          description = COALESCE(${(row.payload["description"] as string | undefined) ?? null}, description),
          updated_at = NOW()
        WHERE id = ${existingMeta.id}
      `);
      await markCommitted(tx, row.id, existingMeta.id);
      committed += 1;
      continue;
    }

    let resolvedParent: ExistingGroupMeta | undefined = explicitParentId
      ? dbById.get(explicitParentId)
      : undefined;
    if (!resolvedParent && parentName) {
      resolvedParent = findDbGroup(parentName);
    }

    if ((parentName || explicitParentId) && !resolvedParent) {
      await quarantine(
        tx,
        ctx,
        row.id,
        "UNKNOWN_PARENT_GROUP",
        `Parent group "${parentName ?? explicitParentId}" was not found. Assign an existing parent group before committing.`,
      );
      continue;
    }

    const isPrimary = !resolvedParent;
    let nature: string;
    let normalBalance: string | null;
    let isPartyGroup = false;
    let affectsGrossProfit = false;

    if (resolvedParent) {
      nature = resolvedParent.nature;
      normalBalance =
        resolvedParent.normalBalance ?? defaultNormalForNature(nature);
      isPartyGroup = resolvedParent.isPartyGroup;
      affectsGrossProfit = resolvedParent.affectsGrossProfit;
    } else if (predefined) {
      nature = predefined.nature;
      normalBalance = predefined.normalBalance;
      isPartyGroup =
        normaliseKey(predefined.name) === "sundry debtors" ||
        normaliseKey(predefined.name) === "sundry creditors";
      affectsGrossProfit = [
        "sales accounts",
        "purchase accounts",
        "direct incomes",
        "direct expenses",
      ].includes(normaliseKey(predefined.name));
    } else {
      const explicitNature = String(row.payload["nature"] ?? "")
        .trim()
        .toLowerCase();
      if (!VALID_NATURES.has(explicitNature)) {
        await quarantine(
          tx,
          ctx,
          row.id,
          "UNMAPPED_GROUP",
          `Group "${name}" has no known parent group or valid primary nature.`,
        );
        continue;
      }
      nature = explicitNature;
      normalBalance = defaultNormalForNature(nature);
    }

    const alias = (row.payload["alias"] as string | undefined) ?? null;
    const description =
      (row.payload["description"] as string | undefined) ?? null;
    const sortOrder = predefined ? 100 : 500;

    let id: string;
    if (existingMeta) {
      await tx.execute(sql`
        UPDATE account_group SET
          name = ${name},
          tally_guid = COALESCE(${row.source_guid}, tally_guid),
          parent_id = ${resolvedParent?.id ?? null},
          parent_name = ${parentName},
          alias = ${alias},
          description = ${description},
          is_primary = ${isPrimary},
          is_party_group = ${isPartyGroup},
          affects_gross_profit = ${affectsGrossProfit},
          nature = ${nature},
          normal_balance = ${normalBalance},
          sort_order = ${sortOrder},
          updated_at = NOW()
        WHERE id = ${existingMeta.id}
      `);
      id = existingMeta.id;
    } else {
      const [inserted] = (await tx.execute(sql`
        INSERT INTO account_group
          (company_id, name, tally_guid, parent_id, parent_name, alias, description,
           is_predefined, is_primary, is_party_group, affects_gross_profit,
           nature, normal_balance, sort_order, import_job_id)
        VALUES
          (${ctx.companyId}, ${name}, ${row.source_guid}, ${resolvedParent?.id ?? null},
           ${parentName}, ${alias}, ${description}, false, ${isPrimary},
           ${isPartyGroup}, ${affectsGrossProfit}, ${nature}, ${normalBalance},
           ${sortOrder}, ${ctx.jobId})
        RETURNING id::text
      `)) as Array<{ id: string }>;
      if (!inserted) throw new Error("Failed to insert account group");
      id = inserted.id;
    }

    const savedMeta: ExistingGroupMeta = {
      id,
      name,
      parentId: resolvedParent?.id ?? null,
      nature,
      normalBalance,
      isPredefined: false,
      isPartyGroup,
      affectsGrossProfit,
      reservedKey: existingMeta?.reservedKey ?? null,
    };
    dbById.set(id, savedMeta);
    dbByKey.set(normaliseKey(name), savedMeta);

    await markCommitted(tx, row.id, id);
    committed += 1;
  }
  return committed;
}

// --- ledgers ---------------------------------------------------------------

async function commitLedgers(tx: Tx, ctx: CommitContext, rows: StagedRow[]) {
  const groupRows = (await tx.execute(sql`
    SELECT id::text, name, parent_id::text AS "parentId", reserved_key AS "reservedKey",
           archived_at IS NOT NULL AS "archived"
    FROM account_group
    WHERE company_id = ${ctx.companyId}
  `)) as Array<{
    id: string;
    name: string;
    parentId: string | null;
    reservedKey: string | null;
    archived: boolean;
  }>;

  const groupById = new Map(groupRows.map((g) => [g.id, g]));
  const groupsByKey = new Map<string, string>();
  const groupsByReservedKey = new Map<string, string>();
  for (const g of groupRows) {
    if (!g.archived) {
      groupsByKey.set(normaliseKey(g.name), g.id);
      if (g.reservedKey) {
        groupsByReservedKey.set(g.reservedKey, g.id);
      }
    }
  }

  // Register full hierarchical paths (e.g., "current assets > sundry debtors")
  for (const g of groupRows) {
    if (g.archived) continue;
    const segments: string[] = [];
    const seen = new Set<string>();
    let cur: (typeof groupRows)[number] | undefined = g;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      segments.unshift(normaliseKey(cur.name));
      cur = cur.parentId ? groupById.get(cur.parentId) : undefined;
    }
    if (segments.length > 1) {
      groupsByKey.set(segments.join(" > "), g.id);
    }
  }

  const resolveSubtreePartySide = (
    groupId: string,
  ): "debtor" | "creditor" | null => {
    const seen = new Set<string>();
    let cur = groupById.get(groupId);
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      if (cur.reservedKey === "sundry_debtors") return "debtor";
      if (cur.reservedKey === "sundry_creditors") return "creditor";
      cur = cur.parentId ? groupById.get(cur.parentId) : undefined;
    }
    return null;
  };

  const resolveGroupIdForLedger = (
    parentInput: string,
    explicitGroupId?: string,
    ledgerName?: string,
  ): string | undefined => {
    if (explicitGroupId) {
      const found = groupById.get(explicitGroupId);
      if (found && !found.archived) return found.id;
    }
    const raw = parentInput.trim();
    const cleanedPrimary = raw
      .replace(/^&#4;\s*/i, "")
      .replace(String.fromCharCode(4), "")
      .trim();
    if (
      normaliseKey(ledgerName ?? "") === "profit & loss a/c" &&
      (!cleanedPrimary || normaliseKey(cleanedPrimary) === "primary")
    ) {
      return (
        groupsByReservedKey.get("capital_account") ??
        groupsByReservedKey.get("reserves_surplus")
      );
    }
    if (!raw) return undefined;
    const direct = groupsByKey.get(normaliseKey(raw));
    if (direct) return direct;
    // Normalize › path separator to " > "
    const normalizedPath = raw
      .split(/[›>]/)
      .map((s) => normaliseKey(s))
      .filter(Boolean)
      .join(" > ");
    if (normalizedPath && groupsByKey.has(normalizedPath)) {
      return groupsByKey.get(normalizedPath);
    }
    // Check Tally / BUSY canonical aliases & leaf group names
    const canonical = predefinedGroup(raw);
    if (canonical) {
      const byCanonical = groupsByKey.get(normaliseKey(canonical.name));
      if (byCanonical) return byCanonical;
    }
    const leaf = normaliseKey(normalizeGroupLookupKey(raw));
    return groupsByKey.get(leaf);
  };

  let committed = 0;

  for (const row of rows) {
    const payload = row.payload as unknown as LedgerRecord & {
      groupId?: string;
    };
    const name = payload.name.trim();
    const parentName = (payload.parent ?? "").trim();
    const groupId = resolveGroupIdForLedger(parentName, payload.groupId, name);
    if (!groupId) {
      const detail = parentName
        ? `Ledger "${name}" maps to "${parentName}", which does not match any active account group. Assign a group in Needs review.`
        : `Ledger "${name}" has no account group and cannot be imported without classification.`;
      await quarantine(tx, ctx, row.id, "UNMAPPED_GROUP", detail);
      continue;
    }

    const subtreeSide = resolveSubtreePartySide(groupId);
    if (payload.partyType && payload.partyType !== subtreeSide) {
      const grpName = groupById.get(groupId)?.name ?? parentName;
      await quarantine(
        tx,
        ctx,
        row.id,
        "PARTY_GROUP_MISMATCH",
        `Ledger "${name}" is marked as ${payload.partyType}, but "${grpName}" is not inside the matching Sundry ${payload.partyType === "debtor" ? "Debtors" : "Creditors"} subtree.`,
      );
      continue;
    }

    // Tally exports balances debit-negative: a debtor of 1,000 arrives as
    // -1000.00 and a creditor of 840 is +840.00 (verified live on TallyPrime
    // 2026-10-29: "2K Design" closing -1000.00 for a 1,000 Dr entry, "Cash"
    // +1000.00 for the matching credit). The kernel stores debit-positive, so
    // the sign is flipped exactly once, here on the way in.
    const opening = new Decimal(payload.openingBalance || "0");
    const openingType = opening.isNegative() ? "Dr" : "Cr";
    const openingAmount = formatMoney(opening.abs());
    const partyType = subtreeSide;
    const isParty = partyType !== null;
    const existing = await findId(
      tx,
      "account",
      ctx.companyId,
      payload.guid ?? null,
      name,
    );

    const values = {
      account_group_id: groupId,
      parent_group_name: parentName,
      tally_guid: payload.guid ?? null,
      alias: payload.alias ?? null,
      description: payload.description ?? null,
      is_predefined: payload.isPredefined ?? false,
      is_party: isParty,
      party_type: partyType,
      gstin: payload.gstin ?? null,
      pan: payload.pan ?? null,
      state_code: mapStateCode(payload.stateName) ?? null,
      gst_registration_type: payload.gstRegistrationType ?? null,
      bill_wise_enabled: payload.billWiseEnabled ?? false,
      credit_period_days: payload.creditPeriodDays ?? null,
      credit_limit: payload.creditLimit ?? null,
      address: payload.addresses?.join(", ") ?? null,
      email: payload.email ?? null,
      phone: payload.phone ?? null,
      contact_person: payload.contactPerson ?? null,
      bank_name: payload.bankName ?? null,
      bank_account_number: payload.bankAccountNumber ?? null,
      bank_ifsc: payload.bankIfsc ?? null,
      bank_branch: payload.bankBranch ?? null,
      closing_balance_source: payload.closingBalance ?? null,
      currency_name: payload.currencyName ?? null,
      opening_balance: openingAmount,
      opening_balance_type: openingType,
      import_job_id: ctx.jobId,
    };

    let id: string;
    if (existing) {
      await tx.execute(sql`
        UPDATE account SET
          account_group_id = ${values.account_group_id}, parent_group_name = ${values.parent_group_name},
          tally_guid = COALESCE(${values.tally_guid}, tally_guid), alias = ${values.alias},
          description = ${values.description}, is_predefined = ${values.is_predefined},
          is_party = ${values.is_party}, party_type = ${values.party_type}, gstin = ${values.gstin},
          pan = ${values.pan}, state_code = ${values.state_code},
          gst_registration_type = ${values.gst_registration_type},
          bill_wise_enabled = ${values.bill_wise_enabled},
          credit_period_days = ${values.credit_period_days}, credit_limit = ${values.credit_limit},
          address = ${values.address}, email = ${values.email}, phone = ${values.phone},
          contact_person = ${values.contact_person}, bank_name = ${values.bank_name},
          bank_account_number = ${values.bank_account_number}, bank_ifsc = ${values.bank_ifsc},
          bank_branch = ${values.bank_branch}, closing_balance_source = ${values.closing_balance_source},
          currency_name = ${values.currency_name}, opening_balance = ${values.opening_balance},
          opening_balance_type = ${values.opening_balance_type},
          updated_at = NOW()
        WHERE id = ${existing}
      `);
      id = existing;
    } else {
      const [inserted] = (await tx.execute(sql`
        INSERT INTO account
          (company_id, name, account_group_id, parent_group_name, tally_guid, alias, description,
           is_predefined, is_party, party_type, gstin, pan, state_code, gst_registration_type,
           bill_wise_enabled, credit_period_days, credit_limit, address, email, phone, contact_person,
           bank_name, bank_account_number, bank_ifsc, bank_branch, closing_balance_source,
           currency_name, opening_balance, opening_balance_type, import_job_id)
        VALUES
          (${ctx.companyId}, ${name}, ${values.account_group_id}, ${values.parent_group_name},
           ${values.tally_guid}, ${values.alias}, ${values.description}, ${values.is_predefined},
           ${values.is_party}, ${values.party_type}, ${values.gstin}, ${values.pan}, ${values.state_code},
           ${values.gst_registration_type}, ${values.bill_wise_enabled}, ${values.credit_period_days},
           ${values.credit_limit}, ${values.address}, ${values.email}, ${values.phone},
           ${values.contact_person}, ${values.bank_name}, ${values.bank_account_number},
           ${values.bank_ifsc}, ${values.bank_branch}, ${values.closing_balance_source},
           ${values.currency_name}, ${values.opening_balance}, ${values.opening_balance_type},
           ${values.import_job_id})
        RETURNING id
      `)) as Array<{ id: string }>;
      if (!inserted) throw new Error("Failed to insert ledger");
      id = inserted.id;
    }

    await tx.execute(sql`
      DELETE FROM account_opening_bill WHERE account_id = ${id} AND company_id = ${ctx.companyId}
    `);
    for (const bill of payload.openingBills ?? []) {
      const billAmount = new Decimal(bill.amount);
      await tx.execute(sql`
        INSERT INTO account_opening_bill
          (company_id, account_id, bill_name, bill_type, amount, balance_type, due_date,
           credit_period_days, import_job_id)
        VALUES
          (${ctx.companyId}, ${id}, ${bill.name}, ${bill.type ?? null}, ${formatMoney(billAmount.abs())},
           ${billAmount.isNegative() ? "Dr" : "Cr"}, ${bill.dueDate ?? null},
           ${bill.creditPeriodDays ?? null}, ${ctx.jobId})
      `);
    }

    await markCommitted(tx, row.id, id);
    committed += 1;
  }

  // DEC-09: If proprietorship has one imported non-system Capital Account ledger, map to OWNER_CAP
  const capGroupId = groupsByReservedKey.get("capital_account");
  if (capGroupId) {
    const coRows = (await tx.execute(sql`
      SELECT business_type FROM company WHERE id = ${ctx.companyId}::uuid LIMIT 1
    `)) as Array<{ business_type: string | null }>;
    const bType = coRows[0]?.business_type?.trim().toLowerCase() ?? null;
    if (!bType || bType === "proprietorship") {
      const capLedgers = (await tx.execute(sql`
        SELECT a.id::text AS id, a.code, a.import_job_id::text AS "importJobId",
               (SELECT COUNT(*)::int FROM voucher_line vl WHERE vl.account_id = a.id) AS "lineCount",
               a.opening_balance::text AS "openingBalance"
        FROM account a
        WHERE a.company_id = ${ctx.companyId}::uuid
          AND a.account_group_id = ${capGroupId}::uuid
          AND a.is_system = false
        ORDER BY a.created_at ASC
      `)) as Array<{
        id: string;
        code: string | null;
        importJobId: string | null;
        lineCount: number;
        openingBalance: string;
      }>;
      const importedCap = capLedgers.filter((l) => Boolean(l.importJobId));
      const seededDefault = capLedgers.find(
        (l) => !l.importJobId && l.code === "OWNER_CAP",
      );
      if (importedCap.length === 1) {
        if (
          seededDefault &&
          seededDefault.id !== importedCap[0]!.id &&
          seededDefault.lineCount === 0 &&
          new Decimal(seededDefault.openingBalance || "0").isZero()
        ) {
          await tx.execute(sql`
            DELETE FROM account_balance WHERE account_id = ${seededDefault.id}::uuid AND company_id = ${ctx.companyId}::uuid
          `);
          await tx.execute(sql`
            DELETE FROM account WHERE id = ${seededDefault.id}::uuid AND company_id = ${ctx.companyId}::uuid
          `);
        }
        if (importedCap[0]!.code !== "OWNER_CAP") {
          await tx.execute(sql`
            UPDATE account SET code = 'OWNER_CAP', updated_at = NOW()
            WHERE id = ${importedCap[0]!.id}::uuid AND company_id = ${ctx.companyId}::uuid
          `);
        }
      }
    }
  }

  return committed;
}

// --- inventory masters -----------------------------------------------------

async function commitUnits(tx: Tx, ctx: CommitContext, rows: StagedRow[]) {
  let committed = 0;
  const parentsToResolve: Array<{
    id: string;
    baseUnit?: string;
    additionalUnit?: string;
    row: StagedRow;
  }> = [];

  const sortedRows = [...rows].sort((a, b) => {
    const ap = a.payload as unknown as UnitRecord;
    const bp = b.payload as unknown as UnitRecord;
    return (ap.isSimple === false ? 1 : 0) - (bp.isSimple === false ? 1 : 0);
  });

  for (const row of sortedRows) {
    const payload = row.payload as unknown as UnitRecord;
    const isSimple = payload.isSimple !== false;
    if (!isSimple && (!payload.baseUnit || !payload.additionalUnit)) {
      await quarantine(
        tx,
        ctx,
        row.id,
        "MISSING_PARENT_UNIT",
        `Compound unit "${payload.name}" needs both a base and an additional unit.`,
      );
      continue;
    }
    const id = await upsertSimpleMaster(tx, ctx, "unit", row, {
      symbol: payload.symbol ?? payload.name,
      original_name: payload.originalName ?? null,
      is_simple: isSimple,
      decimal_places: payload.decimalPlaces ?? 0,
      base_unit: payload.baseUnit ?? null,
      additional_unit: payload.additionalUnit ?? null,
      conversion: payload.conversion ?? null,
    });
    parentsToResolve.push({
      id,
      baseUnit: payload.baseUnit,
      additionalUnit: payload.additionalUnit,
      row,
    });
  }

  const resolveUnitId = async (ref: string): Promise<string | null> => {
    const [found] = (await tx.execute(sql`
      SELECT id FROM unit
      WHERE company_id = ${ctx.companyId}
        AND is_active = true
        AND (
          (symbol IS NOT NULL AND public.norm_dup_id(symbol) = public.norm_dup_id(${ref}))
          OR public.norm_dup_key(name) = public.norm_dup_key(${ref})
        )
      ORDER BY created_at ASC
      LIMIT 1
    `)) as Array<{ id: string }>;
    return found?.id ?? null;
  };

  for (const item of parentsToResolve) {
    let baseUnitId: string | null = null;
    let secondaryUnitId: string | null = null;
    if (item.baseUnit) {
      baseUnitId = await resolveUnitId(item.baseUnit);
      if (!baseUnitId) {
        await quarantine(
          tx,
          ctx,
          item.row.id,
          "MISSING_PARENT_UNIT",
          `Base unit "${item.baseUnit}" is not in the imported unit set.`,
        );
        continue;
      }
    }
    if (item.additionalUnit) {
      secondaryUnitId = await resolveUnitId(item.additionalUnit);
    }
    if (baseUnitId || secondaryUnitId) {
      await tx.execute(sql`
        UPDATE unit SET
          base_unit_id = COALESCE(${baseUnitId}, base_unit_id),
          secondary_unit_id = COALESCE(${secondaryUnitId}, secondary_unit_id),
          updated_at = NOW()
        WHERE id = ${item.id}
      `);
    }
    await markCommitted(tx, item.row.id, item.id);
    committed += 1;
  }
  return committed;
}

async function commitStockGroups(
  tx: Tx,
  ctx: CommitContext,
  rows: StagedRow[],
) {
  let committed = 0;
  const pending: Array<{
    id: string;
    name: string;
    parentName: string | null;
    row: StagedRow;
  }> = [];
  for (const row of rows) {
    const payload = row.payload as unknown as StockGroupRecord;
    const id = await upsertSimpleMaster(tx, ctx, "stock_group", row, {
      parent_name: payload.parent ?? null,
      alias: payload.alias ?? null,
      is_primary:
        !payload.parent || String(payload.parent).toLowerCase() === "primary",
      should_quantities_be_added: payload.shouldQuantitiesBeAdded ?? true,
      default_hsn_sac: payload.defaultHsnSac ?? null,
      default_gst_taxability: payload.defaultGstTaxability ?? null,
      default_gst_rate: payload.defaultGstRate ?? null,
      default_valuation_method: payload.defaultValuationMethod ?? null,
    });
    pending.push({
      id,
      name: String(payload.name ?? row.source_name ?? "").trim(),
      parentName: payload.parent ?? null,
      row,
    });
    committed += 1;
  }
  const rowsNow = (await tx.execute(sql`
    SELECT id, name FROM stock_group WHERE company_id = ${ctx.companyId} AND is_active = true
  `)) as Array<{ id: string; name: string }>;
  const byName = new Map(rowsNow.map((r) => [normaliseKey(r.name), r.id]));
  for (const item of pending) {
    const cleanedParent = item.parentName?.trim() || null;
    const parentId =
      cleanedParent && normaliseKey(cleanedParent) !== "primary"
        ? byName.get(normaliseKey(cleanedParent))
        : null;
    if (parentId && parentId !== item.id) {
      const conflict = (await tx.execute(sql`
        SELECT id FROM stock_group
        WHERE company_id = ${ctx.companyId}
          AND is_active = true
          AND id <> ${item.id}
          AND parent_id = ${parentId}
          AND public.norm_dup_key(name) = public.norm_dup_key(${item.name})
        LIMIT 1
      `)) as Array<{ id: string }>;
      if (conflict.length === 0) {
        await tx.execute(
          sql`UPDATE stock_group SET parent_id = ${parentId} WHERE id = ${item.id}`,
        );
      }
    }
    await markCommitted(tx, item.row.id, item.id);
  }
  return committed;
}

async function commitStockCategories(
  tx: Tx,
  ctx: CommitContext,
  rows: StagedRow[],
) {
  let committed = 0;
  for (const row of rows) {
    const payload = row.payload as unknown as StockCategoryRecord;
    const id = await upsertSimpleMaster(tx, ctx, "stock_category", row, {
      parent_name: payload.parent ?? null,
      alias: payload.alias ?? null,
    });
    await markCommitted(tx, row.id, id);
    committed += 1;
  }
  return committed;
}

async function commitGodowns(tx: Tx, ctx: CommitContext, rows: StagedRow[]) {
  let committed = 0;
  for (const row of rows) {
    const payload = row.payload as unknown as GodownRecord;
    const stateCode =
      payload.stateCode ?? mapStateCode(payload.stateName) ?? null;
    const gstin = payload.gstin?.trim().toUpperCase() || null;
    const id = await upsertSimpleMaster(tx, ctx, "godown", row, {
      parent_name: payload.parent ?? null,
      alias: payload.alias ?? null,
      address: payload.address ?? null,
      city: payload.city ?? null,
      state_code: stateCode ?? (gstin ? gstin.slice(0, 2) : null),
      pincode: payload.pincode ?? null,
      branch_gstin: gstin,
      gstin,
    });
    await markCommitted(tx, row.id, id);
    committed += 1;
  }
  return committed;
}

async function commitCostCentres(
  tx: Tx,
  ctx: CommitContext,
  rows: StagedRow[],
) {
  let committed = 0;
  const pending: Array<{
    id: string;
    parentName: string | null;
    row: StagedRow;
  }> = [];
  for (const row of rows) {
    const payload = row.payload as unknown as CostCentreRecord;
    const id = await upsertSimpleMaster(tx, ctx, "cost_centre", row, {
      parent_name: payload.parent ?? null,
      alias: payload.alias ?? null,
    });
    pending.push({ id, parentName: payload.parent ?? null, row });
    committed += 1;
  }
  const allCentres = (await tx.execute(sql`
    SELECT id, name FROM cost_centre WHERE company_id = ${ctx.companyId}
  `)) as Array<{ id: string; name: string }>;
  const byName = new Map(allCentres.map((c) => [normaliseKey(c.name), c.id]));
  for (const item of pending) {
    const cleaned = item.parentName?.trim() || null;
    const parentId =
      cleaned && normaliseKey(cleaned) !== "primary"
        ? byName.get(normaliseKey(cleaned))
        : null;
    if (parentId && parentId !== item.id) {
      await tx.execute(
        sql`UPDATE cost_centre SET parent_id = ${parentId}, updated_at = NOW() WHERE id = ${item.id}`,
      );
    }
    await markCommitted(tx, item.row.id, item.id);
  }
  return committed;
}

async function commitCurrencies(tx: Tx, ctx: CommitContext, rows: StagedRow[]) {
  let committed = 0;
  for (const row of rows) {
    const payload = row.payload as unknown as CurrencyRecord;
    const id = await upsertSimpleMaster(tx, ctx, "currency_master", row, {
      symbol: payload.symbol ?? null,
      formal_name: payload.formalName ?? null,
      decimal_places: payload.decimalPlaces ?? 2,
      is_base: payload.isBase ?? false,
    });
    await markCommitted(tx, row.id, id);
    committed += 1;
  }
  return committed;
}

async function commitVoucherTypes(
  tx: Tx,
  ctx: CommitContext,
  rows: StagedRow[],
) {
  let committed = 0;
  for (const row of rows) {
    const payload = row.payload as unknown as VoucherTypeRecord;
    const id = await upsertSimpleMaster(tx, ctx, "voucher_type", row, {
      parent_name: payload.parent ?? null,
      base_type: payload.baseType ?? null,
      is_active: payload.isActive !== false,
      numbering_prefix: payload.numberingPrefix ?? null,
      numbering_suffix: payload.numberingSuffix ?? null,
      numbering_start: payload.numberingStart ?? null,
      numbering_padding: payload.numberingPadding ?? null,
    });
    await markCommitted(tx, row.id, id);
    committed += 1;
  }
  return committed;
}

async function commitStockItems(tx: Tx, ctx: CommitContext, rows: StagedRow[]) {
  const groups = (await tx.execute(sql`
    SELECT id, name, parent_id,
           default_hsn_sac, default_gst_taxability, default_gst_rate::text,
           default_valuation_method
    FROM stock_group WHERE company_id = ${ctx.companyId}
  `)) as Array<{
    id: string;
    name: string;
    parent_id: string | null;
    default_hsn_sac: string | null;
    default_gst_taxability: string | null;
    default_gst_rate: string | null;
    default_valuation_method: string | null;
  }>;
  const categories = (await tx.execute(sql`
    SELECT id, name FROM stock_category WHERE company_id = ${ctx.companyId}
  `)) as Array<{ id: string; name: string }>;
  const units = (await tx.execute(sql`
    SELECT id, name, symbol FROM unit WHERE company_id = ${ctx.companyId} AND is_active = true
  `)) as Array<{ id: string; name: string; symbol: string | null }>;
  const godowns = (await tx.execute(sql`
    SELECT id, name FROM godown WHERE company_id = ${ctx.companyId} AND is_active = true
  `)) as Array<{ id: string; name: string }>;

  const groupMap = new Map(groups.map((g) => [normaliseKey(g.name), g.id]));
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const resolveGroupDefaults = (groupId: string | null) => {
    let curId = groupId;
    const visited = new Set<string>();
    let hsn: string | null = null;
    let gstRate: string | null = null;
    let taxability: string | null = null;
    let valMethod: string | null = null;
    while (curId && !visited.has(curId)) {
      visited.add(curId);
      const g = groupById.get(curId);
      if (!g) break;
      hsn ??= g.default_hsn_sac;
      gstRate ??= g.default_gst_rate;
      taxability ??= g.default_gst_taxability;
      valMethod ??= g.default_valuation_method;
      curId = g.parent_id;
    }
    return { hsn, gstRate, taxability, valMethod };
  };

  const categoryMap = new Map(
    categories.map((c) => [normaliseKey(c.name), c.id]),
  );
  const unitMap = new Map<string, string>();
  for (const unit of units) {
    unitMap.set(normaliseKey(unit.name), unit.id);
    const nameId = normAlphaNumId(unit.name);
    if (nameId && !unitMap.has(nameId)) unitMap.set(nameId, unit.id);
    if (unit.symbol) {
      unitMap.set(normaliseKey(unit.symbol), unit.id);
      const symId = normAlphaNumId(unit.symbol);
      if (symId && !unitMap.has(symId)) unitMap.set(symId, unit.id);
    }
  }
  const ensureUnitId = async (
    rawUnitName: string | undefined,
  ): Promise<string | null> => {
    const clean = rawUnitName?.trim();
    if (!clean || clean.toLowerCase() === "not applicable") return null;
    const existingUnitId =
      unitMap.get(normaliseKey(clean)) ??
      unitMap.get(normAlphaNumId(clean)) ??
      null;
    if (existingUnitId) return existingUnitId;
    const insertedUnits = (await tx.execute(sql`
      INSERT INTO unit (company_id, name, symbol, is_simple, is_active, import_job_id)
      VALUES (${ctx.companyId}, ${clean}, ${clean}, true, true, ${ctx.jobId})
      ON CONFLICT DO NOTHING
      RETURNING id
    `)) as Array<{ id: string }>;
    let resolvedId = insertedUnits[0]?.id ?? null;
    if (!resolvedId) {
      const refetch = (await tx.execute(sql`
        SELECT id FROM unit
        WHERE company_id = ${ctx.companyId}
          AND is_active = true
          AND (
            (symbol IS NOT NULL AND public.norm_dup_id(symbol) = public.norm_dup_id(${clean}))
            OR public.norm_dup_key(name) = public.norm_dup_key(${clean})
          )
        LIMIT 1
      `)) as Array<{ id: string }>;
      resolvedId = refetch[0]?.id ?? null;
    }
    if (resolvedId) {
      unitMap.set(normaliseKey(clean), resolvedId);
      const idKey = normAlphaNumId(clean);
      if (idKey) unitMap.set(idKey, resolvedId);
    }
    return resolvedId;
  };
  const godownMap = new Map(godowns.map((g) => [normaliseKey(g.name), g.id]));

  let unknownCostPolicy:
    "provisional" | "block" | "last_purchase_cost" | "standard_cost" =
    "provisional";
  try {
    const cfgRows = (await tx.execute(sql`
      SELECT unknown_cost_policy FROM stock_config
      WHERE company_id = ${ctx.companyId}
      LIMIT 1
    `)) as Array<{ unknown_cost_policy?: string | null }>;
    const rawPolicy = cfgRows[0]?.unknown_cost_policy;
    if (
      rawPolicy === "provisional" ||
      rawPolicy === "block" ||
      rawPolicy === "last_purchase_cost" ||
      rawPolicy === "standard_cost"
    ) {
      unknownCostPolicy = rawPolicy;
    }
  } catch {
    unknownCostPolicy = "provisional";
  }

  let committed = 0;
  for (const row of rows) {
    const payload = row.payload as unknown as StockItemRecord;
    const name = payload.name.trim();
    const groupName = payload.parent?.trim();
    if (groupName && !groupMap.has(normaliseKey(groupName))) {
      await quarantine(
        tx,
        ctx,
        row.id,
        "UNKNOWN_PARENT_GROUP",
        `Stock item "${name}" is under "${groupName}", which is not in the imported stock group set.`,
      );
      continue;
    }
    const existing = await findId(
      tx,
      "stock_item",
      ctx.companyId,
      payload.guid ?? null,
      name,
    );
    const groupId = groupName
      ? (groupMap.get(normaliseKey(groupName)) ?? null)
      : null;
    const groupDefaults = resolveGroupDefaults(groupId);
    const categoryId = payload.category
      ? (categoryMap.get(normaliseKey(payload.category)) ?? null)
      : null;
    const unitId = await ensureUnitId(payload.baseUnit);
    const alternateUnitId = await ensureUnitId(payload.altUnit);

    const effectiveHsnSac =
      (payload.hsnSource === "group_or_company" && !payload.hsnSac
        ? groupDefaults.hsn
        : (payload.hsnSac ?? groupDefaults.hsn)) ?? null;
    const effectiveGstRate = payload.gstRate ?? groupDefaults.gstRate ?? null;
    const effectiveTaxability = (payload.taxability ??
      groupDefaults.taxability ??
      "taxable") as "taxable" | "exempt" | "nil_rated" | "non_gst";
    const effectiveValuation =
      payload.valuationMethod ?? groupDefaults.valMethod ?? "weighted_average";
    const qtyDec = new Decimal(payload.openingQuantity ?? "0");
    const valDec = new Decimal(payload.openingValue ?? "0");
    const closingQtyNonZero =
      payload.closingQuantity !== undefined &&
      !new Decimal(payload.closingQuantity).isZero();
    const closingValNonZero =
      payload.closingValue !== undefined &&
      !new Decimal(payload.closingValue).isZero();
    const hasStockFootprint =
      Boolean(unitId || alternateUnitId) ||
      Boolean(
        payload.baseUnit &&
        payload.baseUnit.trim().toLowerCase() !== "not applicable",
      ) ||
      !qtyDec.isZero() ||
      !valDec.isZero() ||
      closingQtyNonZero ||
      closingValNonZero ||
      Boolean(payload.openings && payload.openings.length > 0);
    const isService =
      !hasStockFootprint &&
      (payload.itemType === "service" ||
        payload.gstSupplyType === "services" ||
        Boolean(effectiveHsnSac && /^99\d{2,6}$/.test(effectiveHsnSac)));
    const itemType = isService ? "service" : "stock";
    const gstSupplyType =
      payload.gstSupplyType ?? (isService ? "services" : "goods");

    // DATA-01 Accountant Review Rule:
    // a stock item's opening value is quantity x rate and is never negative.
    // if the source quantity is negative, quarantine the row as "negative opening stock" for owner review.
    // if the source quantity is positive and the value is negative, treat it as the debit-negative convention,
    // store the absolute value and log it in the tie-out report.
    if (qtyDec.isNegative()) {
      await quarantine(
        tx,
        ctx,
        row.id,
        "NEGATIVE_OPENING_STOCK",
        `Stock item "${name}" has negative opening quantity (${payload.openingQuantity}). Negative opening stock is quarantined for owner review.`,
      );
      continue;
    }

    let resolvedOpeningValue = valDec;
    let resolvedOpeningRate = D(payload.openingRate ?? "0");
    let openingProvisionalSource: string | null = null;

    if (valDec.isNegative()) {
      resolvedOpeningValue = valDec.abs();
      await tx.execute(sql`
        INSERT INTO import_reconciliation
          (job_id, company_id, name, kind, source_value, imported_value, difference, status, detail)
        VALUES
          (${ctx.jobId}, ${ctx.companyId}, ${`stock:${name}`}, 'stock opening value convention',
           ${formatMoney(valDec)}, ${formatMoney(resolvedOpeningValue)}, '0.00', 'matched',
           ${JSON.stringify({
             item: name,
             rawSourceValue: formatMoney(valDec),
             normalizedValue: formatMoney(resolvedOpeningValue),
             reason:
               "Debit-negative convention converted to positive opening value per accounting rules",
           })}::jsonb)
        ON CONFLICT (job_id, name) DO UPDATE SET
          source_value = EXCLUDED.source_value, imported_value = EXCLUDED.imported_value,
          difference = EXCLUDED.difference, status = EXCLUDED.status, detail = EXCLUDED.detail
      `);
    } else if (
      resolvedOpeningValue.isZero() &&
      !qtyDec.isZero() &&
      !resolvedOpeningRate.isZero()
    ) {
      resolvedOpeningValue = qtyDec.times(resolvedOpeningRate);
    }

    if (
      resolvedOpeningRate.isZero() &&
      !qtyDec.isZero() &&
      !resolvedOpeningValue.isZero()
    ) {
      resolvedOpeningRate = resolvedOpeningValue.dividedBy(qtyDec);
    }

    const openingsHaveCost = Boolean(
      payload.openings?.some(
        (op) =>
          D(op.quantity ?? "0").gt(0) &&
          (D(op.rate ?? "0").gt(0) ||
            D(op.value ?? "0")
              .abs()
              .gt(0)),
      ),
    );
    if (
      qtyDec.gt(0) &&
      resolvedOpeningRate.isZero() &&
      resolvedOpeningValue.isZero() &&
      !openingsHaveCost
    ) {
      // DEC-13: Importers never block on unknown opening cost; use standard_cost if set else 0 with provisional flag.
      const stdCost = payload.standardCost ? D(payload.standardCost) : D(0);
      if (stdCost.gt(0) && unknownCostPolicy !== "block") {
        resolvedOpeningRate = stdCost;
        resolvedOpeningValue = qtyDec.times(stdCost);
        openingProvisionalSource = "standard_cost";
      } else {
        resolvedOpeningRate = D(0);
        resolvedOpeningValue = D(0);
        openingProvisionalSource = "provisional_zero";
      }
    }

    let ratioInt: { numerator: bigint; denominator: bigint } | null = null;
    if (payload.altRatioNumerator && payload.altRatioDenominator) {
      try {
        ratioInt = reduceUnitRatio(
          payload.altRatioNumerator,
          payload.altRatioDenominator,
        );
      } catch {
        ratioInt = null;
      }
    } else if (payload.altUnitNumerator && payload.altUnitDenominator) {
      try {
        if (
          D(payload.altUnitNumerator).gt(0) &&
          D(payload.altUnitDenominator).gt(0)
        ) {
          ratioInt = reduceUnitRatio(
            payload.altUnitNumerator,
            payload.altUnitDenominator,
          );
        }
      } catch {
        ratioInt = null;
      }
    }

    const values = {
      alias: payload.alias ?? null,
      description: payload.description ?? null,
      stock_group_id: groupId,
      stock_group_name: groupName ?? null,
      stock_category_id: categoryId,
      stock_category_name: payload.category ?? null,
      unit_id: unitId,
      base_unit: payload.baseUnit ?? null,
      alt_unit: payload.altUnit ?? null,
      alternate_unit_id: alternateUnitId,
      alt_conversion: payload.altConversion ?? null,
      alt_unit_numerator: payload.altUnitNumerator ?? null,
      alt_unit_denominator: payload.altUnitDenominator ?? null,
      alt_ratio_numerator: ratioInt ? ratioInt.numerator.toString() : null,
      alt_ratio_denominator: ratioInt ? ratioInt.denominator.toString() : null,
      hsn_sac: effectiveHsnSac,
      hsn_description: payload.hsnDescription ?? null,
      gst_rate: effectiveGstRate,
      gst_supply_type: gstSupplyType,
      taxability: effectiveTaxability,
      is_exempt: effectiveTaxability === "exempt",
      is_nil_rated: effectiveTaxability === "nil_rated",
      is_non_gst: effectiveTaxability === "non_gst",
      reverse_charge: payload.reverseCharge ?? false,
      cess_rate: payload.cessRate ?? "0.00",
      tax_effective_from: payload.taxEffectiveFrom ?? null,
      item_type: itemType,
      valuation_method: effectiveValuation,
      mrp: payload.mrp ?? null,
      reorder_level: payload.reorderLevel ?? null,
      minimum_order_qty: payload.minimumOrderQty ?? null,
      opening_quantity: formatQty(qtyDec),
      opening_rate: formatRate6(resolvedOpeningRate),
      opening_value: formatMoney(resolvedOpeningValue),
      is_batch_wise: payload.isBatchWise ?? false,
      is_serial_wise: payload.isSerialWise ?? false,
      standard_cost: payload.standardCost ?? null,
      standard_selling_price: payload.standardSellingPrice ?? null,
      tally_guid: payload.guid ?? null,
      import_job_id: ctx.jobId,
    };

    let id: string;
    if (existing) {
      await tx.execute(sql`
        UPDATE stock_item SET
          alias = ${values.alias}, description = ${values.description},
          stock_group_id = ${values.stock_group_id}, stock_group_name = ${values.stock_group_name},
          stock_category_id = ${values.stock_category_id},
          stock_category_name = ${values.stock_category_name}, unit_id = ${values.unit_id},
          base_unit = ${values.base_unit}, alt_unit = ${values.alt_unit},
          alternate_unit_id = ${values.alternate_unit_id},
          alt_conversion = ${values.alt_conversion},
          alt_unit_numerator = ${values.alt_unit_numerator},
          alt_unit_denominator = ${values.alt_unit_denominator},
          alt_ratio_numerator = ${values.alt_ratio_numerator}::bigint,
          alt_ratio_denominator = ${values.alt_ratio_denominator}::bigint,
          hsn_sac = ${values.hsn_sac}, hsn_description = ${values.hsn_description},
          gst_rate = ${values.gst_rate}, gst_supply_type = ${values.gst_supply_type},
          taxability = ${values.taxability},
          is_exempt = ${values.is_exempt}, is_nil_rated = ${values.is_nil_rated},
          is_non_gst = ${values.is_non_gst}, reverse_charge = ${values.reverse_charge},
          cess_rate = ${values.cess_rate}, tax_effective_from = ${values.tax_effective_from},
          item_type = ${values.item_type}, valuation_method = ${values.valuation_method},
          mrp = ${values.mrp}, reorder_level = ${values.reorder_level},
          minimum_order_qty = ${values.minimum_order_qty},
          opening_quantity = ${values.opening_quantity}, opening_rate = ${values.opening_rate},
          opening_value = ${values.opening_value}, is_batch_wise = ${values.is_batch_wise},
          is_serial_wise = ${values.is_serial_wise}, standard_cost = ${values.standard_cost},
          standard_selling_price = ${values.standard_selling_price},
          tally_guid = COALESCE(${values.tally_guid}, tally_guid),
          updated_at = NOW()
        WHERE id = ${existing}
      `);
      id = existing;
    } else {
      const [inserted] = (await tx.execute(sql`
        INSERT INTO stock_item
          (company_id, name, alias, description, stock_group_id, stock_group_name,
           stock_category_id, stock_category_name, unit_id, base_unit, alt_unit, alternate_unit_id,
           alt_conversion, alt_unit_numerator, alt_unit_denominator,
           alt_ratio_numerator, alt_ratio_denominator,
           hsn_sac, hsn_description, gst_rate, gst_supply_type, taxability,
           is_exempt, is_nil_rated, is_non_gst, reverse_charge, cess_rate, tax_effective_from,
           item_type, valuation_method, mrp, reorder_level, minimum_order_qty,
           opening_quantity, opening_rate, opening_value, is_batch_wise, is_serial_wise,
           standard_cost, standard_selling_price, tally_guid, import_job_id)
        VALUES
          (${ctx.companyId}, ${name}, ${values.alias}, ${values.description}, ${values.stock_group_id},
           ${values.stock_group_name}, ${values.stock_category_id}, ${values.stock_category_name},
           ${values.unit_id}, ${values.base_unit}, ${values.alt_unit}, ${values.alternate_unit_id},
           ${values.alt_conversion}, ${values.alt_unit_numerator}, ${values.alt_unit_denominator},
           ${values.alt_ratio_numerator}::bigint, ${values.alt_ratio_denominator}::bigint,
           ${values.hsn_sac}, ${values.hsn_description}, ${values.gst_rate}, ${values.gst_supply_type},
           ${values.taxability}, ${values.is_exempt}, ${values.is_nil_rated}, ${values.is_non_gst},
           ${values.reverse_charge}, ${values.cess_rate}, ${values.tax_effective_from},
           ${values.item_type}, ${values.valuation_method}, ${values.mrp},
           ${values.reorder_level}, ${values.minimum_order_qty}, ${values.opening_quantity},
           ${values.opening_rate}, ${values.opening_value}, ${values.is_batch_wise},
           ${values.is_serial_wise}, ${values.standard_cost}, ${values.standard_selling_price},
           ${values.tally_guid}, ${values.import_job_id})
        RETURNING id
      `)) as Array<{ id: string }>;
      if (!inserted) throw new Error("Failed to insert stock item");
      id = inserted.id;
    }

    if (
      unitId &&
      alternateUnitId &&
      alternateUnitId !== unitId &&
      values.alt_conversion &&
      D(values.alt_conversion).gt(0)
    ) {
      await tx.execute(sql`
        INSERT INTO item_unit_conversion
          (company_id, item_id, alt_unit_id, base_unit_id, factor, numerator, denominator, role, sort_order)
        VALUES
          (${ctx.companyId}, ${id}, ${alternateUnitId}, ${unitId},
           ${values.alt_conversion}::numeric,
           ${values.alt_ratio_numerator}::bigint,
           ${values.alt_ratio_denominator}::bigint,
           'both', 0)
        ON CONFLICT (company_id, item_id, alt_unit_id)
        DO UPDATE SET
          base_unit_id = EXCLUDED.base_unit_id,
          factor = EXCLUDED.factor,
          numerator = COALESCE(EXCLUDED.numerator, item_unit_conversion.numerator),
          denominator = COALESCE(EXCLUDED.denominator, item_unit_conversion.denominator),
          updated_at = NOW()
      `);
    }

    await tx.execute(sql`
      DELETE FROM stock_opening WHERE stock_item_id = ${id} AND company_id = ${ctx.companyId}
    `);
    const existingOpenMoves = (await tx.execute(sql`
      SELECT id::text, godown_id::text, direction, quantity::text, rate::text, value::text, occurred_on::text, batch_name
      FROM stock_movement
      WHERE stock_item_id = ${id} AND company_id = ${ctx.companyId} AND kind = 'opening'
      ORDER BY created_at ASC, id ASC
    `)) as Array<{
      id: string;
      godown_id: string | null;
      direction: "in" | "out";
      quantity: string;
      rate: string;
      value: string;
      occurred_on: string;
      batch_name: string | null;
    }>;
    const openingsRevSuffix =
      existingOpenMoves.length > 0 ? `:r${existingOpenMoves.length}` : "";
    for (const oldMove of existingOpenMoves) {
      await tx.execute(sql`
        INSERT INTO stock_movement
          (company_id, stock_item_id, godown_id, direction, kind, quantity, rate, value,
           occurred_on, batch_name, reference_note, idempotency_key)
        VALUES
          (${ctx.companyId}, ${id}, ${oldMove.godown_id},
           ${oldMove.direction === "in" ? "out" : "in"}, 'opening',
           ${oldMove.quantity}::numeric, ${oldMove.rate}::numeric, ${oldMove.value}::numeric,
           ${oldMove.occurred_on}::date, ${oldMove.batch_name},
           'Tally opening re-import counter-movement',
           ${`opening-rev:${oldMove.id}:${existingOpenMoves.length}`})
        ON CONFLICT (company_id, idempotency_key) DO NOTHING
      `);
    }
    const openings =
      payload.openings && payload.openings.length > 0
        ? payload.openings.map((op) => {
            const opQty = D(op.quantity ?? "0");
            const rawVal = D(op.value ?? "0");
            let opVal = rawVal.isNegative() ? rawVal.abs() : rawVal;
            let opRate = D(op.rate ?? "0");
            if (opVal.isZero() && !opQty.isZero() && !opRate.isZero()) {
              opVal = opQty.times(opRate);
            } else if (opRate.isZero() && !opQty.isZero() && !opVal.isZero()) {
              opRate = opVal.div(opQty.abs());
            }
            return {
              ...op,
              quantity: formatQty(opQty),
              rate: formatRate6(opRate),
              value: formatMoney(opVal),
              isProvisionalCost: op.isProvisionalCost ?? false,
            };
          })
        : !qtyDec.isZero()
          ? [
              {
                godown: "Main Location",
                quantity: formatQty(qtyDec),
                rate: formatRate6(resolvedOpeningRate),
                value: formatMoney(resolvedOpeningValue),
                isProvisionalCost: openingProvisionalSource !== null,
              },
            ]
          : [];
    for (let opIdx = 0; opIdx < openings.length; opIdx += 1) {
      const opening = openings[opIdx]!;
      const godownId = opening.godown
        ? (godownMap.get(normaliseKey(opening.godown)) ?? null)
        : (godownMap.get(normaliseKey("Main Location")) ?? null);
      await tx.execute(sql`
        INSERT INTO stock_opening
          (company_id, stock_item_id, godown_id, godown_name, batch_name, serial_number, quantity,
           rate, value, manufacturing_date, expiry_date, import_job_id)
        VALUES
          (${ctx.companyId}, ${id}, ${godownId}, ${opening.godown ?? null}, ${opening.batch ?? null},
           ${opening.serial ?? null}, ${opening.quantity}, ${opening.rate}, ${opening.value},
           ${opening.manufacturingDate ?? null}, ${opening.expiryDate ?? null}, ${ctx.jobId})
      `);

      if (D(opening.quantity).gt(0)) {
        await tx.execute(sql`
          INSERT INTO stock_movement
            (company_id, stock_item_id, godown_id, direction, kind, quantity, rate, value,
             is_provisional_cost, provisional_cost_source,
             batch_name, serial_number, manufacturing_date, expiry_date,
             occurred_on, idempotency_key)
          VALUES
            (${ctx.companyId}, ${id}, ${godownId}, 'in', 'opening',
             ${opening.quantity}::numeric, ${opening.rate}::numeric, ${opening.value}::numeric,
             ${Boolean(opening.isProvisionalCost || openingProvisionalSource !== null)},
             ${openingProvisionalSource},
             ${opening.batch ?? null}, ${opening.serial ?? null},
             ${opening.manufacturingDate ?? null}, ${opening.expiryDate ?? null},
             COALESCE((SELECT start_date FROM fiscal_year WHERE company_id = ${ctx.companyId} ORDER BY start_date ASC LIMIT 1), CURRENT_DATE),
             ${`opening:${id}:${godownId ?? "primary"}:${opIdx}${openingsRevSuffix}`})
          ON CONFLICT (company_id, idempotency_key) DO NOTHING
        `);
      }
    }

    await markCommitted(tx, row.id, id);
    committed += 1;
  }

  // DEC-02: In perpetual mode, post opening stock valuation to GL once per (company, cutoverDate).
  const cfgRows = (await tx.execute(sql`
    SELECT COALESCE(inventory_accounting_mode, 'perpetual') AS mode,
           stock_account_id::text,
           opening_account_id::text
    FROM stock_config
    WHERE company_id = ${ctx.companyId}::uuid
    LIMIT 1
  `)) as Array<{
    mode: string;
    stock_account_id: string | null;
    opening_account_id: string | null;
  }>;
  const invMode = cfgRows[0]?.mode ?? "perpetual";
  if (invMode === "perpetual") {
    const openingTotalRows = (await tx.execute(sql`
      SELECT
        COALESCE(SUM(value), 0)::text AS total_val,
        COALESCE(
          (SELECT start_date::text FROM fiscal_year WHERE company_id = ${ctx.companyId}::uuid ORDER BY start_date ASC LIMIT 1),
          (SELECT books_begin_date::text FROM company WHERE id = ${ctx.companyId}::uuid LIMIT 1),
          CURRENT_DATE::text
        ) AS cutover_date
      FROM stock_opening
      WHERE company_id = ${ctx.companyId}::uuid
        AND quantity > 0
    `)) as Array<{ total_val: string; cutover_date: string }>;
    const subledgerOpening = new Decimal(openingTotalRows[0]?.total_val ?? "0");
    const cutoverDate =
      openingTotalRows[0]?.cutover_date ??
      new Date().toISOString().slice(0, 10);

    if (subledgerOpening.gt(0)) {
      const findOrProvisionLedger = async (
        name: string,
        groupKey: string,
        code: string,
        obType: "Dr" | "Cr",
      ): Promise<string | null> => {
        const existingAcc = (await tx.execute(sql`
          SELECT id::text FROM account
          WHERE company_id = ${ctx.companyId}::uuid AND LOWER(name) = LOWER(${name})
          LIMIT 1
        `)) as Array<{ id: string }>;
        if (existingAcc[0]) return existingAcc[0].id;
        const grp = (await tx.execute(sql`
          SELECT id::text FROM account_group
          WHERE company_id = ${ctx.companyId}::uuid AND reserved_key = ${groupKey}
          LIMIT 1
        `)) as Array<{ id: string }>;
        if (!grp[0]) return null;
        const ins = (await tx.execute(sql`
          INSERT INTO account (company_id, account_group_id, name, code, opening_balance, opening_balance_type, is_system, is_party)
          VALUES (${ctx.companyId}::uuid, ${grp[0].id}::uuid, ${name}, ${code}, '0.00', ${obType}, true, false)
          RETURNING id::text
        `)) as Array<{ id: string }>;
        return ins[0]?.id ?? null;
      };

      const stockAccountId =
        cfgRows[0]?.stock_account_id ??
        (await findOrProvisionLedger(
          "Stock-in-hand",
          "stock_in_hand",
          "STOCK_HAND",
          "Dr",
        ));
      const stockOpeningId =
        cfgRows[0]?.opening_account_id ??
        (await findOrProvisionLedger(
          "Stock opening",
          "capital_account",
          "STOCK_OPEN",
          "Cr",
        ));

      const glOpeningRows = (await tx.execute(sql`
        SELECT
          COALESCE(SUM(
            CASE WHEN a.opening_balance_type = 'Cr' THEN -a.opening_balance ELSE a.opening_balance END
          ), 0)::text AS gl_opening_only,
          COALESCE((
            SELECT SUM(vl.debit - vl.credit)
            FROM voucher_line vl
            JOIN voucher v ON v.id = vl.voucher_id
            JOIN account a2 ON a2.id = vl.account_id
            JOIN account_group g2 ON g2.id = a2.account_group_id
            WHERE vl.company_id = ${ctx.companyId}::uuid
              AND v.company_id = ${ctx.companyId}::uuid
              AND (g2.reserved_key = 'stock_in_hand' OR a2.id = ${stockAccountId ?? null}::uuid)
              AND v.status = 'posted'
              AND v.is_cancelled = false
              AND v.is_optional = false
              AND v.is_post_dated = false
              AND v.voucher_type <> 'memorandum'
              AND v.date <= ${cutoverDate}::date
          ), 0)::text AS gl_posted_cutover
        FROM account a
        JOIN account_group g ON g.id = a.account_group_id
        WHERE a.company_id = ${ctx.companyId}::uuid
          AND (g.reserved_key = 'stock_in_hand' OR a.id = ${stockAccountId ?? null}::uuid)
      `)) as Array<{ gl_opening_only: string; gl_posted_cutover: string }>;
      const glOpeningOnly = new Decimal(
        glOpeningRows[0]?.gl_opening_only ?? "0",
      );
      const glPostedCutover = new Decimal(
        glOpeningRows[0]?.gl_posted_cutover ?? "0",
      );
      const existingGl = glOpeningOnly.plus(glPostedCutover);
      const postAmount = subledgerOpening.minus(existingGl);
      const glOpening = glOpeningOnly;

      if (stockAccountId && !postAmount.isZero()) {
        const useRevalDiff =
          !glOpeningOnly.isZero() && glPostedCutover.isZero();
        const counterAccountId = useRevalDiff
          ? await findOrProvisionLedger(
              "Opening Stock Revaluation Difference",
              "reserves_surplus",
              "STOCK_REVAL_DIFF",
              "Cr",
            )
          : stockOpeningId;
        const absPost = formatMoney(postAmount.abs());
        const opKey = `opening-stock-gl:${ctx.companyId}:${cutoverDate}:${ctx.jobId}`;
        const claim = (await tx.execute(sql`
          INSERT INTO idempotency_key (company_id, operation, idempotency_key, key, status, response, expires_at)
          VALUES (
            ${ctx.companyId}::uuid,
            'opening_stock_gl',
            ${opKey},
            ${`${ctx.companyId}:opening_stock_gl:${opKey}`},
            'completed',
            ${JSON.stringify({ cutoverDate, subledgerOpening: formatMoney(subledgerOpening), postAmount: formatMoney(postAmount) })},
            NOW() + INTERVAL '365 days'
          )
          ON CONFLICT (company_id, operation, idempotency_key) DO NOTHING
          RETURNING id::text AS id
        `)) as Array<{ id: string }>;

        if (claim.length > 0 && counterAccountId) {
          const vNum = `OS/${cutoverDate.slice(2, 4)}/${String(Date.now()).slice(-4)}`;
          const [vRow] = (await tx.execute(sql`
            INSERT INTO voucher (
              company_id, voucher_type, voucher_number, date, narration,
              status, total_amount, created_by
            )
            VALUES (
              ${ctx.companyId}::uuid,
              'journal',
              ${vNum},
              ${cutoverDate}::date,
              ${
                glOpening.isZero()
                  ? "Opening stock cutover posted to Stock-in-hand (DEC-02)"
                  : "Opening stock revaluation difference vs imported ledger balance (DEC-02)"
              },
              'draft',
              ${absPost}::numeric(18, 2),
              ${ctx.userId}
            )
            RETURNING id::text AS id
          `)) as Array<{ id: string }>;
          if (vRow?.id) {
            const drAcc = postAmount.gt(0) ? stockAccountId : counterAccountId;
            const crAcc = postAmount.gt(0) ? counterAccountId : stockAccountId;
            await tx.execute(sql`
              INSERT INTO voucher_line (company_id, voucher_id, account_id, debit, credit, narration)
              VALUES
                (${ctx.companyId}::uuid, ${vRow.id}::uuid, ${drAcc}::uuid, ${absPost}::numeric(18, 2), 0.00, 'Opening stock cutover'),
                (${ctx.companyId}::uuid, ${vRow.id}::uuid, ${crAcc}::uuid, 0.00, ${absPost}::numeric(18, 2), 'Opening stock cutover')
            `);
            await tx.execute(sql`
              UPDATE voucher SET status = 'posted', updated_at = NOW()
              WHERE id = ${vRow.id}::uuid AND company_id = ${ctx.companyId}::uuid
            `);
            for (const leg of [
              { accountId: drAcc, d: absPost, c: "0.00" },
              { accountId: crAcc, d: "0.00", c: absPost },
            ]) {
              await tx.execute(sql`
                INSERT INTO account_balance (company_id, account_id, debit_total, credit_total, net_balance, net_balance_type, updated_at)
                VALUES (
                  ${ctx.companyId}::uuid, ${leg.accountId}::uuid, ${leg.d}::numeric, ${leg.c}::numeric,
                  ${absPost}::numeric, ${leg.d === absPost ? "Dr" : "Cr"}, NOW()
                )
                ON CONFLICT (company_id, account_id) DO UPDATE SET
                  debit_total = account_balance.debit_total + EXCLUDED.debit_total,
                  credit_total = account_balance.credit_total + EXCLUDED.credit_total,
                  net_balance = ABS((account_balance.debit_total + EXCLUDED.debit_total) - (account_balance.credit_total + EXCLUDED.credit_total)),
                  net_balance_type = CASE
                    WHEN (account_balance.debit_total + EXCLUDED.debit_total) >= (account_balance.credit_total + EXCLUDED.credit_total) THEN 'Dr' ELSE 'Cr'
                  END,
                  updated_at = NOW()
              `);
            }
          }
          if (!glOpening.isZero()) {
            await tx.execute(sql`
              INSERT INTO import_reconciliation
                (job_id, company_id, name, kind, source_value, imported_value, difference, status, detail)
              VALUES (
                ${ctx.jobId}, ${ctx.companyId}::uuid, 'Opening Stock Revaluation Difference', 'stock_opening_gl',
                ${formatMoney(glOpening)}, ${formatMoney(subledgerOpening)}, ${formatMoney(postAmount)}, 'reconciled',
                ${JSON.stringify({ cutoverDate, counterLedger: "Opening Stock Revaluation Difference" })}::jsonb
              )
              ON CONFLICT (job_id, name) DO UPDATE SET
                source_value = EXCLUDED.source_value,
                imported_value = EXCLUDED.imported_value,
                difference = EXCLUDED.difference,
                status = EXCLUDED.status,
                detail = EXCLUDED.detail
            `);
          }
        }
      }
    }
  }
  return committed;
}

async function commitPriceLists(tx: Tx, ctx: CommitContext, rows: StagedRow[]) {
  let committed = 0;
  for (const row of rows) {
    const payload = row.payload as unknown as PriceListRecord;
    const name = String(payload.name).trim();
    const existing = await findId(
      tx,
      "price_list",
      ctx.companyId,
      payload.guid ?? null,
      name,
    );
    let id: string;
    if (existing) {
      await tx.execute(sql`
        UPDATE price_list SET applicable_from = ${payload.applicableFrom ?? null},
          tally_guid = COALESCE(${payload.guid ?? null}, tally_guid),
          updated_at = NOW()
        WHERE id = ${existing}
      `);
      id = existing;
    } else {
      const [inserted] = (await tx.execute(sql`
        INSERT INTO price_list (company_id, name, applicable_from, is_active, tally_guid, import_job_id)
        VALUES (${ctx.companyId}, ${name}, ${payload.applicableFrom ?? null}, true,
                ${payload.guid ?? null}, ${ctx.jobId})
        RETURNING id
      `)) as Array<{ id: string }>;
      if (!inserted) throw new Error("Failed to insert price list");
      id = inserted.id;
    }
    await tx.execute(
      sql`DELETE FROM price_list_line WHERE price_list_id = ${id}`,
    );
    for (const line of payload.lines ?? []) {
      const [item] = (await tx.execute(sql`
        SELECT id FROM stock_item WHERE company_id = ${ctx.companyId} AND lower(name) = lower(${line.item})
        LIMIT 1
      `)) as Array<{ id: string }>;
      await tx.execute(sql`
        INSERT INTO price_list_line
          (company_id, price_list_id, stock_item_id, stock_item_name, rate, discount_percent,
           applicable_from, import_job_id)
        VALUES
          (${ctx.companyId}, ${id}, ${item?.id ?? null}, ${line.item}, ${line.rate},
           ${line.discountPercent ?? null}, ${line.applicableFrom ?? null}, ${ctx.jobId})
      `);
    }
    await markCommitted(tx, row.id, id);
    committed += 1;
  }
  return committed;
}

// --- vouchers -------------------------------------------------------------

interface NameMap {
  get(name: string): string | undefined;
}

function buildMap(rows: Array<{ id: string; name: string }>): NameMap {
  const map = new Map<string, string>();
  for (const row of rows) map.set(normaliseKey(row.name), row.id);
  return {
    get(name: string) {
      const key = normaliseKey(name);
      if (map.has(key)) return map.get(key);
      // Tally occasionally appends a trailing space or a period to ledger names.
      const loose = [...map.entries()].find(
        ([k]) => k.replace(/[^a-z0-9]/g, "") === key.replace(/[^a-z0-9]/g, ""),
      );
      return loose?.[1];
    },
  };
}

async function commitVouchers(tx: Tx, ctx: CommitContext, rows: StagedRow[]) {
  const accounts = (await tx.execute(sql`
    SELECT id, name FROM account WHERE company_id = ${ctx.companyId}
  `)) as Array<{ id: string; name: string }>;
  const items = (await tx.execute(sql`
    SELECT id, name FROM stock_item WHERE company_id = ${ctx.companyId}
  `)) as Array<{ id: string; name: string }>;
  const voucherTypes = (await tx.execute(sql`
    SELECT id, name, base_type FROM voucher_type WHERE company_id = ${ctx.companyId}
  `)) as Array<{ id: string; name: string; base_type: string | null }>;

  const accountMap = buildMap(accounts);
  const itemMap = buildMap(items);
  const typeMap = new Map(voucherTypes.map((v) => [normaliseKey(v.name), v]));

  let committed = 0;
  let quarantined = 0;

  for (const row of rows) {
    const payload = row.payload as unknown as VoucherRecord;
    if (!payload.date) {
      await quarantine(
        tx,
        ctx,
        row.id,
        "INVALID_DATE",
        `Voucher "${payload.number}" has no parseable date.`,
      );
      quarantined += 1;
      continue;
    }
    if (payload.ledgerEntries.length === 0) {
      await quarantine(
        tx,
        ctx,
        row.id,
        "NO_LEDGER_LINES",
        `Voucher "${payload.number}" has no ledger entries.`,
      );
      quarantined += 1;
      continue;
    }

    let debit = new Decimal(0);
    let credit = new Decimal(0);
    let missingLedger: string | null = null;
    const resolved: Array<{
      entry: VoucherRecord["ledgerEntries"][number];
      accountId: string;
    }> = [];
    for (const entry of payload.ledgerEntries) {
      const accountId = accountMap.get(entry.ledger);
      if (!accountId) {
        missingLedger = entry.ledger;
        break;
      }
      if (entry.isDeemedPositive) debit = debit.plus(entry.amount);
      else credit = credit.plus(entry.amount);
      resolved.push({ entry, accountId });
    }
    if (missingLedger) {
      await quarantine(
        tx,
        ctx,
        row.id,
        "UNKNOWN_LEDGER",
        `Voucher "${payload.number}" references ledger "${missingLedger}", which was not imported.`,
      );
      quarantined += 1;
      continue;
    }
    if (!debit.equals(credit)) {
      await quarantine(
        tx,
        ctx,
        row.id,
        "UNBALANCED_VOUCHER",
        `Voucher "${payload.number}" is unbalanced: Dr ${formatMoney(debit)} vs Cr ${formatMoney(credit)}.`,
      );
      quarantined += 1;
      continue;
    }

    let missingItem: string | null = null;
    for (const stock of payload.stockEntries) {
      if (!itemMap.get(stock.item)) {
        missingItem = stock.item;
        break;
      }
    }
    if (missingItem) {
      await quarantine(
        tx,
        ctx,
        row.id,
        "NO_STOCK_ITEM",
        `Voucher "${payload.number}" references stock item "${missingItem}", which was not imported.`,
      );
      quarantined += 1;
      continue;
    }

    const typeInfo = typeMap.get(normaliseKey(payload.typeName));
    const voucherType = normaliseVoucherType(
      payload.typeName,
      typeInfo?.base_type ?? undefined,
    );
    const existing = (await tx.execute(sql`
      SELECT id, status FROM voucher
      WHERE company_id = ${ctx.companyId}
        AND (
          (${payload.guid ?? null}::text IS NOT NULL AND source_guid = ${payload.guid ?? null})
          OR (lower(voucher_type_name) = lower(${payload.typeName})
              AND voucher_number = ${payload.number}
              AND date = ${payload.date})
        )
      LIMIT 1
    `)) as Array<{ id: string; status: string }>;

    if (existing[0] && existing[0].status !== "draft") {
      await markCommitted(tx, row.id, existing[0].id);
      committed += 1;
      continue;
    }

    const voucherValues = {
      voucher_type: voucherType,
      voucher_type_name: payload.typeName,
      voucher_subtype: payload.subtype ?? null,
      voucher_number: payload.number || "AUTO",
      date: payload.date,
      effective_date: payload.effectiveDate ?? null,
      narration: payload.narration ?? null,
      party_name: payload.partyName ?? null,
      party_gstin: payload.partyGstin ?? null,
      place_of_supply: payload.placeOfSupply ?? null,
      reference_no: payload.reference ?? null,
      reference_date: payload.referenceDate ?? null,
      round_off: payload.roundOff ?? "0.00",
      total_amount: formatMoney(debit),
      is_invoice: payload.isInvoice ?? false,
      is_cancelled: payload.isCancelled ?? false,
      is_optional: payload.isOptional ?? false,
      is_post_dated: payload.isPostDated ?? false,
      source_guid: payload.guid ?? null,
      status: "draft",
      source: "tally_import",
      import_job_id: ctx.jobId,
    };

    let voucherId: string;
    if (existing[0]) {
      voucherId = existing[0].id;
      await tx.execute(sql`
        UPDATE voucher SET
          voucher_type = ${voucherValues.voucher_type},
          voucher_type_name = ${voucherValues.voucher_type_name},
          voucher_subtype = ${voucherValues.voucher_subtype},
          voucher_number = ${voucherValues.voucher_number}, date = ${voucherValues.date},
          effective_date = ${voucherValues.effective_date}, narration = ${voucherValues.narration},
          party_name = ${voucherValues.party_name}, party_gstin = ${voucherValues.party_gstin},
          place_of_supply = ${voucherValues.place_of_supply},
          reference_no = ${voucherValues.reference_no}, reference_date = ${voucherValues.reference_date},
          round_off = ${voucherValues.round_off}, total_amount = ${voucherValues.total_amount},
          is_invoice = ${voucherValues.is_invoice}, is_cancelled = ${voucherValues.is_cancelled},
          is_optional = ${voucherValues.is_optional}, is_post_dated = ${voucherValues.is_post_dated},
          source_guid = COALESCE(${voucherValues.source_guid}, source_guid),
          status = 'draft', source = 'tally_import', import_job_id = ${voucherValues.import_job_id},
          updated_at = NOW()
        WHERE id = ${voucherId}
      `);
      await tx.execute(
        sql`DELETE FROM bill_allocation WHERE voucher_id = ${voucherId}`,
      );
      await tx.execute(
        sql`DELETE FROM cost_centre_allocation WHERE voucher_id = ${voucherId}`,
      );
      await tx.execute(
        sql`DELETE FROM voucher_stock_line WHERE voucher_id = ${voucherId}`,
      );
      await tx.execute(
        sql`DELETE FROM voucher_tax_line WHERE voucher_id = ${voucherId}`,
      );
      const priorVoucherMoves = (await tx.execute(sql`
        SELECT id::text, stock_item_id::text, godown_id::text, direction, kind,
               quantity::text, rate::text, value::text, occurred_on::text
        FROM stock_movement
        WHERE company_id = ${ctx.companyId} AND voucher_id = ${voucherId}
      `)) as Array<{
        id: string;
        stock_item_id: string;
        godown_id: string | null;
        direction: "in" | "out";
        kind: string;
        quantity: string;
        rate: string;
        value: string;
        occurred_on: string;
      }>;
      for (const pm of priorVoucherMoves) {
        await tx.execute(sql`
          INSERT INTO stock_movement
            (company_id, stock_item_id, godown_id, direction, kind, quantity, rate, value,
             occurred_on, voucher_id, reference_note, idempotency_key)
          VALUES
            (${ctx.companyId}, ${pm.stock_item_id}::uuid, ${pm.godown_id},
             ${pm.direction === "in" ? "out" : "in"}, ${pm.kind},
             ${pm.quantity}::numeric, ${pm.rate}::numeric, ${pm.value}::numeric,
             ${pm.occurred_on}::date, ${voucherId}::uuid,
             'Tally re-import counter-movement',
             ${`tally-reimp-rev:${pm.id}:${priorVoucherMoves.length}`})
          ON CONFLICT (company_id, idempotency_key) DO NOTHING
        `);
      }
      await tx.execute(
        sql`DELETE FROM voucher_line WHERE voucher_id = ${voucherId}`,
      );
    } else {
      const [inserted] = (await tx.execute(sql`
        INSERT INTO voucher
          (company_id, voucher_type, voucher_type_name, voucher_subtype, voucher_number, date,
           effective_date, narration, party_name, party_gstin, place_of_supply, reference_no,
           reference_date, round_off, total_amount, is_invoice, is_cancelled, is_optional,
           is_post_dated, source_guid, status, source, import_job_id, created_by)
        VALUES
          (${ctx.companyId}, ${voucherValues.voucher_type}, ${voucherValues.voucher_type_name},
           ${voucherValues.voucher_subtype}, ${voucherValues.voucher_number}, ${voucherValues.date},
           ${voucherValues.effective_date}, ${voucherValues.narration}, ${voucherValues.party_name},
           ${voucherValues.party_gstin}, ${voucherValues.place_of_supply}, ${voucherValues.reference_no},
           ${voucherValues.reference_date}, ${voucherValues.round_off}, ${voucherValues.total_amount},
           ${voucherValues.is_invoice}, ${voucherValues.is_cancelled}, ${voucherValues.is_optional},
           ${voucherValues.is_post_dated}, ${voucherValues.source_guid}, 'draft', 'tally_import',
           ${voucherValues.import_job_id}, ${ctx.userId})
        RETURNING id
      `)) as Array<{ id: string }>;
      if (!inserted) throw new Error("Failed to insert voucher");
      voucherId = inserted.id;
    }

    for (const { entry, accountId } of resolved) {
      const [line] = (await tx.execute(sql`
        INSERT INTO voucher_line
          (company_id, voucher_id, account_id, debit, credit, narration, ledger_name, is_party,
           is_deemed_positive, gst_rate, tax_amount)
        VALUES
          (${ctx.companyId}, ${voucherId}, ${accountId},
           ${entry.isDeemedPositive ? entry.amount : "0.00"},
           ${entry.isDeemedPositive ? "0.00" : entry.amount},
           ${entry.narration ?? null}, ${entry.ledger}, ${entry.isParty ?? false},
           ${entry.isDeemedPositive}, ${entry.gstRate ?? null}, ${entry.taxAmount ?? null})
        RETURNING id
      `)) as Array<{ id: string }>;
      if (!line) throw new Error("Failed to insert voucher line");

      for (const bill of entry.billAllocations ?? []) {
        await tx.execute(sql`
          INSERT INTO bill_allocation
            (company_id, voucher_id, voucher_line_id, account_id, bill_name, bill_type, amount,
             due_date, credit_period_days, import_job_id)
          VALUES
            (${ctx.companyId}, ${voucherId}, ${line.id}, ${accountId}, ${bill.name}, ${bill.type ?? null},
             ${bill.amount}, ${bill.dueDate ?? null}, ${bill.creditPeriodDays ?? null}, ${ctx.jobId})
        `);
      }
      for (const allocation of entry.costCentres ?? []) {
        const [centre] = (await tx.execute(sql`
          SELECT id FROM cost_centre WHERE company_id = ${ctx.companyId} AND lower(name) = lower(${allocation.name})
          LIMIT 1
        `)) as Array<{ id: string }>;
        await tx.execute(sql`
          INSERT INTO cost_centre_allocation
            (company_id, voucher_id, voucher_line_id, cost_centre_id, cost_centre_name, amount, import_job_id)
          VALUES
            (${ctx.companyId}, ${voucherId}, ${line.id}, ${centre?.id ?? null}, ${allocation.name},
             ${allocation.amount}, ${ctx.jobId})
        `);
      }
    }

    const affectsStock =
      !payload.isCancelled &&
      !payload.isOptional &&
      !payload.isPostDated &&
      voucherType !== "memorandum" &&
      voucherType !== "purchase_order";
    const inwardTypes = new Set(["purchase", "credit_note", "receipt_note"]);

    for (let sIdx = 0; sIdx < payload.stockEntries.length; sIdx += 1) {
      const stock = payload.stockEntries[sIdx]!;
      const stockItemId = itemMap.get(stock.item) ?? null;
      const [godown] = stock.godown
        ? ((await tx.execute(sql`
            SELECT id FROM godown WHERE company_id = ${ctx.companyId} AND lower(name) = lower(${stock.godown})
            LIMIT 1
          `)) as Array<{ id: string }>)
        : [];
      await tx.execute(sql`
        INSERT INTO voucher_stock_line
          (company_id, voucher_id, stock_item_id, stock_item_name, godown_id, godown_name, batch_name,
           serial_number, quantity, billed_quantity, unit_symbol, rate, amount, discount, hsn_sac,
           gst_rate, is_deemed_positive, narration, import_job_id)
        VALUES
          (${ctx.companyId}, ${voucherId}, ${stockItemId}, ${stock.item},
           ${godown?.id ?? null}, ${stock.godown ?? null}, ${stock.batch ?? null},
           ${stock.serial ?? null}, ${stock.quantity}, ${stock.billedQuantity}, ${stock.unit ?? null},
           ${stock.rate}, ${stock.amount}, ${stock.discount ?? "0.00"}, ${stock.hsnSac ?? null},
           ${stock.gstRate ?? null}, ${stock.isDeemedPositive ?? null}, ${stock.narration ?? null},
           ${ctx.jobId})
      `);

      const moveQty = new Decimal(stock.quantity || "0").abs();
      if (affectsStock && stockItemId && moveQty.gt(0)) {
        const outwardTypes = new Set(["sales", "debit_note", "delivery_note"]);
        const direction = inwardTypes.has(voucherType)
          ? "in"
          : outwardTypes.has(voucherType)
            ? "out"
            : stock.isDeemedPositive
              ? "in"
              : "out";
        const moveKind =
          voucherType === "stock_journal" ? "transfer" : "document";
        const moveVal = formatMoney(D(stock.amount || "0").abs());
        const moveRate = formatRate6(D(stock.rate || "0").abs());
        await tx.execute(sql`
          INSERT INTO stock_movement
            (company_id, stock_item_id, godown_id, direction, kind, quantity, rate, value,
             occurred_on, voucher_id, batch_name, serial_number, idempotency_key)
          VALUES
            (${ctx.companyId}, ${stockItemId}, ${godown?.id ?? null}, ${direction},
             ${moveKind}, ${formatQty(moveQty)}::numeric, ${moveRate}::numeric, ${moveVal}::numeric,
             ${payload.date}::date, ${voucherId}, ${stock.batch ?? null}, ${stock.serial ?? null},
             ${`voucher:${voucherId}:${sIdx}`})
          ON CONFLICT (company_id, idempotency_key) DO NOTHING
        `);
      }
    }

    for (const tax of payload.taxDetails) {
      await tx.execute(sql`
        INSERT INTO voucher_tax_line
          (company_id, voucher_id, ledger_name, tax_type, rate, taxable_value, amount,
           is_deemed_positive, import_job_id)
        VALUES
          (${ctx.companyId}, ${voucherId}, ${tax.ledgerName}, ${tax.taxType ?? null},
           ${tax.rate ?? null}, ${tax.taxableValue}, ${tax.amount}, ${tax.isDeemedPositive ?? null},
           ${ctx.jobId})
      `);
    }

    await tx.execute(sql`
      UPDATE voucher
      SET status = 'posted', updated_at = NOW()
      WHERE id = ${voucherId}
    `);

    await markCommitted(tx, row.id, voucherId);
    committed += 1;
  }

  return { committed, quarantined };
}

// --- balances and reconciliation -------------------------------------------

/**
 * Rebuilds account_balance from posted, non-cancelled, balance-affecting vouchers
 * plus opening balances.
 * Deterministic: running the import twice yields identical rows.
 */
export async function rebuildAccountBalances(
  tx: Tx,
  companyId: string,
): Promise<void> {
  await tx.execute(
    sql`DELETE FROM account_balance WHERE company_id = ${companyId}`,
  );
  await tx.execute(sql`
    INSERT INTO account_balance (company_id, account_id, debit_total, credit_total, net_balance, net_balance_type)
    SELECT
      a.company_id,
      a.id,
      COALESCE(m.debit, 0)::numeric(18,2) + CASE WHEN a.opening_balance_type = 'Dr' THEN a.opening_balance ELSE 0 END,
      COALESCE(m.credit, 0)::numeric(18,2) + CASE WHEN a.opening_balance_type = 'Cr' THEN a.opening_balance ELSE 0 END,
      abs((COALESCE(m.debit, 0) + CASE WHEN a.opening_balance_type = 'Dr' THEN a.opening_balance ELSE 0 END)
          - (COALESCE(m.credit, 0) + CASE WHEN a.opening_balance_type = 'Cr' THEN a.opening_balance ELSE 0 END)),
      CASE
        WHEN (COALESCE(m.debit, 0) + CASE WHEN a.opening_balance_type = 'Dr' THEN a.opening_balance ELSE 0 END)
           >= (COALESCE(m.credit, 0) + CASE WHEN a.opening_balance_type = 'Cr' THEN a.opening_balance ELSE 0 END)
        THEN 'Dr' ELSE 'Cr'
      END
    FROM account a
    LEFT JOIN (
      SELECT vl.account_id, SUM(vl.debit) AS debit, SUM(vl.credit) AS credit
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id
      WHERE v.company_id = ${companyId}
        AND v.status IN ('posted', 'reversed', 'amended')
        AND v.is_cancelled = false
        AND v.is_optional = false
        AND v.is_post_dated = false
        AND v.voucher_type <> 'memorandum'
      GROUP BY vl.account_id
    ) m ON m.account_id = a.id
    WHERE a.company_id = ${companyId}
  `);
}

/** Computes closing balance in paisa-signed form: Dr positive, Cr negative. */
function closingOf(
  openingBalance: string,
  openingType: string,
  movement: string,
): string {
  const opening = D(openingBalance);
  return formatMoney(
    (openingType === "Cr" ? opening.negated() : opening).plus(movement),
  );
}

async function reconcile(
  tx: Tx,
  ctx: CommitContext,
): Promise<ImportRunResult["controls"]> {
  const controls: ImportRunResult["controls"] = [];

  const [voucherTotals] = (await tx.execute(sql`
    SELECT
      COUNT(DISTINCT v.id)::int AS vouchers,
      COALESCE(SUM(CASE WHEN v.is_cancelled THEN 0 ELSE vl.debit END), 0)::numeric(18,2) AS debit,
      COALESCE(SUM(CASE WHEN v.is_cancelled THEN 0 ELSE vl.credit END), 0)::numeric(18,2) AS credit
    FROM voucher v
    JOIN voucher_line vl ON vl.voucher_id = v.id
    WHERE v.company_id = ${ctx.companyId} AND v.import_job_id = ${ctx.jobId}
  `)) as Array<{ vouchers: number; debit: string; credit: string }>;

  const [sourceTotals] = (await tx.execute(sql`
    SELECT
      COUNT(*)::int AS vouchers,
      COALESCE(SUM(
        CASE WHEN status <> 'committed' OR (payload->>'isCancelled')::boolean IS TRUE THEN 0
        ELSE (
          SELECT COALESCE(SUM((entry->>'amount')::numeric), 0)
          FROM jsonb_array_elements(payload->'ledgerEntries') AS entry
          WHERE (entry->>'isDeemedPositive')::boolean IS TRUE
        ) END
      ), 0)::numeric(18,2) AS debit,
      COALESCE(SUM(
        CASE WHEN status <> 'committed' OR (payload->>'isCancelled')::boolean IS TRUE THEN 0
        ELSE (
          SELECT COALESCE(SUM((entry->>'amount')::numeric), 0)
          FROM jsonb_array_elements(payload->'ledgerEntries') AS entry
          WHERE (entry->>'isDeemedPositive')::boolean IS NOT TRUE
        ) END
      ), 0)::numeric(18,2) AS credit,
      COALESCE(SUM(
        CASE WHEN status <> 'committed' OR (payload->>'isCancelled')::boolean IS TRUE THEN 0
        ELSE (SELECT COUNT(*) FROM jsonb_array_elements(payload->'stockEntries'))
        END
      ), 0)::int AS stock_lines
    FROM import_staging
    WHERE job_id = ${ctx.jobId} AND entity = 'voucher'
  `)) as Array<{
    vouchers: number;
    debit: string;
    credit: string;
    stock_lines: number;
  }>;

  const [importedStockLines] = (await tx.execute(sql`
    SELECT COUNT(*)::int AS stock_lines
    FROM voucher_stock_line sl
    JOIN voucher v ON v.id = sl.voucher_id
    WHERE v.company_id = ${ctx.companyId} AND v.import_job_id = ${ctx.jobId} AND v.is_cancelled = false
  `)) as Array<{ stock_lines: number }>;

  const pairs: Array<[string, string, number | string, number | string]> = [
    [
      "control:vouchers",
      "voucher count",
      sourceTotals?.vouchers ?? 0,
      voucherTotals?.vouchers ?? 0,
    ],
    [
      "control:debit",
      "total debits",
      sourceTotals?.debit ?? "0.00",
      voucherTotals?.debit ?? "0.00",
    ],
    [
      "control:credit",
      "total credits",
      sourceTotals?.credit ?? "0.00",
      voucherTotals?.credit ?? "0.00",
    ],
    [
      "control:stock_lines",
      "inventory lines",
      sourceTotals?.stock_lines ?? 0,
      importedStockLines?.stock_lines ?? 0,
    ],
  ];

  for (const [name, kind, sourceValue, importedValue] of pairs) {
    const source = new Decimal(String(sourceValue));
    const imported = new Decimal(String(importedValue));
    const difference = imported.minus(source).abs();
    controls.push({
      name,
      source: formatMoney(source),
      imported: formatMoney(imported),
      difference: formatMoney(difference),
      status: difference.isZero() ? "matched" : "mismatch",
    });
    await tx.execute(sql`
      INSERT INTO import_reconciliation (job_id, company_id, name, kind, source_value, imported_value,
        difference, status, detail)
      VALUES (${ctx.jobId}, ${ctx.companyId}, ${name}, ${kind}, ${formatMoney(source)},
        ${formatMoney(imported)}, ${formatMoney(difference)},
        ${difference.isZero() ? "matched" : "mismatch"},
        ${JSON.stringify({ source: formatMoney(source), imported: formatMoney(imported) })}::jsonb)
      ON CONFLICT (job_id, name) DO UPDATE SET
        source_value = EXCLUDED.source_value, imported_value = EXCLUDED.imported_value,
        difference = EXCLUDED.difference, status = EXCLUDED.status, detail = EXCLUDED.detail
    `);
  }

  // Per-ledger closing balance tie-out: Tally closing (signed) vs our opening + movement.
  const ledgers = (await tx.execute(sql`
    SELECT a.id, a.name, a.opening_balance, a.opening_balance_type, a.closing_balance_source,
           COALESCE(m.movement, 0)::numeric(18,2) AS movement
    FROM account a
    LEFT JOIN (
      SELECT vl.account_id, SUM(vl.debit - vl.credit) AS movement
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id
      WHERE v.company_id = ${ctx.companyId}
        AND v.status IN ('posted', 'reversed', 'amended')
        AND v.is_cancelled = false
        AND v.is_optional = false
        AND v.is_post_dated = false
        AND v.voucher_type <> 'memorandum'
      GROUP BY vl.account_id
    ) m ON m.account_id = a.id
    WHERE a.company_id = ${ctx.companyId} AND a.closing_balance_source IS NOT NULL
    ORDER BY a.name
  `)) as Array<{
    id: string;
    name: string;
    opening_balance: string;
    opening_balance_type: string;
    closing_balance_source: string;
    movement: string;
  }>;

  for (const ledger of ledgers) {
    const ours = closingOf(
      ledger.opening_balance,
      ledger.opening_balance_type,
      ledger.movement,
    );
    // Tally sends closing balances debit-negative; `ours` is debit-positive.
    // Normalise before comparing so both sides of the tie-out are in the same
    // convention, and keep the raw value in detail for operator forensics.
    const tallyRaw = new Decimal(ledger.closing_balance_source);
    const tally = tallyRaw.negated();
    const difference = tally.minus(new Decimal(ours));
    const name = `ledger:${ledger.name}`;
    await tx.execute(sql`
      INSERT INTO import_reconciliation (job_id, company_id, name, kind, source_value, imported_value,
        difference, status, detail)
      VALUES (${ctx.jobId}, ${ctx.companyId}, ${name}, 'ledger closing balance',
        ${formatMoney(tally)}, ${ours}, ${formatMoney(difference.abs())},
        ${difference.abs().lessThan("0.01") ? "matched" : "mismatch"},
        ${JSON.stringify({ ledger: ledger.name, opening: ledger.opening_balance, openingType: ledger.opening_balance_type, movement: ledger.movement, tallyRaw: formatMoney(tallyRaw) })}::jsonb)
      ON CONFLICT (job_id, name) DO UPDATE SET
        source_value = EXCLUDED.source_value, imported_value = EXCLUDED.imported_value,
        difference = EXCLUDED.difference, status = EXCLUDED.status, detail = EXCLUDED.detail
    `);
  }

  // Post-import classification & opening balance validation report
  const groupDist = (await tx.execute(sql`
    SELECT g.name AS group_name, COUNT(a.id)::int AS ledger_count
    FROM account_group g
    LEFT JOIN account a ON a.company_id = g.company_id AND a.account_group_id = g.id
    WHERE g.company_id = ${ctx.companyId}
    GROUP BY g.name
    ORDER BY g.name
  `)) as Array<{ group_name: string; ledger_count: number }>;

  const totalLedgersInGroups = groupDist.reduce(
    (s, r) => s + r.ledger_count,
    0,
  );
  const [mismatchRow] = (await tx.execute(sql`
    WITH RECURSIVE anc AS (
      SELECT g.id, g.parent_id, g.reserved_key
      FROM account_group g
      WHERE g.company_id = ${ctx.companyId}
    )
    SELECT
      COUNT(*) FILTER (WHERE a.party_type IN ('debtor', 'creditor') AND NOT EXISTS (
        WITH RECURSIVE tree AS (
          SELECT id, parent_id, reserved_key FROM account_group WHERE id = a.account_group_id
          UNION ALL
          SELECT g.id, g.parent_id, g.reserved_key FROM account_group g JOIN tree t ON t.parent_id = g.id
        )
        SELECT 1 FROM tree WHERE reserved_key = CASE WHEN a.party_type = 'debtor' THEN 'sundry_debtors' ELSE 'sundry_creditors' END
      ))::int AS party_mismatches,
      COUNT(*) FILTER (WHERE NOT EXISTS (
        SELECT 1 FROM account_group g WHERE g.id = a.account_group_id AND g.company_id = a.company_id AND g.archived_at IS NULL
      ))::int AS orphan_ledgers
    FROM account a
    WHERE a.company_id = ${ctx.companyId}
  `)) as Array<{ party_mismatches: number; orphan_ledgers: number }>;

  const [obTotals] = (await tx.execute(sql`
    SELECT
      COALESCE(SUM(CASE WHEN opening_balance_type = 'Dr' THEN opening_balance ELSE 0 END), 0)::numeric(18,2)::text AS dr_total,
      COALESCE(SUM(CASE WHEN opening_balance_type = 'Cr' THEN opening_balance ELSE 0 END), 0)::numeric(18,2)::text AS cr_total
    FROM account
    WHERE company_id = ${ctx.companyId}
  `)) as Array<{ dr_total: string; cr_total: string }>;

  const obDr = new Decimal(obTotals?.dr_total ?? "0");
  const obCr = new Decimal(obTotals?.cr_total ?? "0");
  const obDiff = obDr.minus(obCr).abs();
  const validationEntries: Array<{
    name: string;
    kind: string;
    source: string;
    imported: string;
    diff: string;
    status: "matched" | "mismatch";
    detail: Record<string, unknown>;
  }> = [
    {
      name: "validation:groups",
      kind: "ledger count per group",
      source: String(totalLedgersInGroups),
      imported: String(totalLedgersInGroups),
      diff: "0.00",
      status: "matched",
      detail: { groups: groupDist },
    },
    {
      name: "validation:party_mismatches",
      kind: "party-vs-group check",
      source: "0.00",
      imported: String(mismatchRow?.party_mismatches ?? 0),
      diff: String(mismatchRow?.party_mismatches ?? 0),
      status:
        (mismatchRow?.party_mismatches ?? 0) === 0 ? "matched" : "mismatch",
      detail: { partyMismatches: mismatchRow?.party_mismatches ?? 0 },
    },
    {
      name: "validation:orphan_ledgers",
      kind: "orphan ledger check",
      source: "0.00",
      imported: String(mismatchRow?.orphan_ledgers ?? 0),
      diff: String(mismatchRow?.orphan_ledgers ?? 0),
      status: (mismatchRow?.orphan_ledgers ?? 0) === 0 ? "matched" : "mismatch",
      detail: { orphanLedgers: mismatchRow?.orphan_ledgers ?? 0 },
    },
    {
      name: "validation:opening_balances",
      kind: "opening balance Dr vs Cr",
      source: formatMoney(obDr),
      imported: formatMoney(obCr),
      diff: formatMoney(obDiff),
      status: obDiff.lessThan("0.01") ? "matched" : "mismatch",
      detail: { debitTotal: formatMoney(obDr), creditTotal: formatMoney(obCr) },
    },
  ];

  for (const v of validationEntries) {
    await tx.execute(sql`
      INSERT INTO import_reconciliation
        (job_id, company_id, name, kind, source_value, imported_value, difference, status, detail)
      VALUES
        (${ctx.jobId}, ${ctx.companyId}, ${v.name}, ${v.kind}, ${v.source},
         ${v.imported}, ${v.diff}, ${v.status}, ${JSON.stringify(v.detail)}::jsonb)
      ON CONFLICT (job_id, name) DO UPDATE SET
        source_value = EXCLUDED.source_value,
        imported_value = EXCLUDED.imported_value,
        difference = EXCLUDED.difference,
        status = EXCLUDED.status,
        detail = EXCLUDED.detail
    `);
  }

  return controls;
}

export async function assignQuarantinedRowGroup(
  tx: Tx,
  input: {
    companyId: string;
    jobId: string;
    stagingId: string;
    groupId: string;
  },
): Promise<{ entity: string; groupName: string }> {
  const [group] = (await tx.execute(sql`
    SELECT id::text, name, reserved_key
    FROM account_group
    WHERE id = ${input.groupId}::uuid
      AND company_id = ${input.companyId}::uuid
      AND archived_at IS NULL
    LIMIT 1
  `)) as Array<{ id: string; name: string; reserved_key: string | null }>;
  if (!group) {
    throw new Error("Selected account group was not found or is archived.");
  }

  const [staged] = (await tx.execute(sql`
    SELECT id::text, entity, payload
    FROM import_staging
    WHERE id = ${input.stagingId}::uuid
      AND job_id = ${input.jobId}::uuid
      AND status = 'quarantined'
    LIMIT 1
  `)) as Array<{
    id: string;
    entity: string;
    payload: Record<string, unknown>;
  }>;
  if (!staged) {
    throw new Error("Quarantined record not found.");
  }

  const nextPayload: Record<string, unknown> = {
    ...staged.payload,
    parent: group.name,
  };
  if (staged.entity === "account_group") {
    nextPayload["parentGroupId"] = group.id;
  } else {
    nextPayload["groupId"] = group.id;
    // Let commitLedgers derive partyType cleanly from the newly chosen group subtree
    delete nextPayload["partyType"];
  }

  await tx.execute(sql`
    UPDATE import_staging
    SET payload = ${JSON.stringify(nextPayload)}::jsonb,
        status = 'staged',
        reason_code = NULL,
        reason_detail = NULL,
        updated_at = NOW()
    WHERE id = ${staged.id}::uuid
  `);

  return { entity: staged.entity, groupName: group.name };
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

/**
 * Explicit user-invoked helper (`UR-006`): parks residual opening balance difference
 * into the statutory `Opening Balance Difference` suspense ledger only when the user
 * explicitly triggers the Suspense action. Never invoked silently during import.
 */
export async function parkOpeningDifferenceInSuspense(
  tx: Tx,
  ctx: { companyId: string; userId: string; jobId?: string | null },
): Promise<{
  difference: string;
  direction: "Dr" | "Cr" | "Balanced";
  ledgerId: string | null;
}> {
  const [totals] = (await tx.execute(sql`
    SELECT
      COALESCE(SUM(CASE WHEN opening_balance_type = 'Dr' AND lower(name) <> 'opening balance difference'
        THEN opening_balance ELSE 0 END), 0)::numeric(18,2)::text AS dr_total,
      COALESCE(SUM(CASE WHEN opening_balance_type = 'Cr' AND lower(name) <> 'opening balance difference'
        THEN opening_balance ELSE 0 END), 0)::numeric(18,2)::text AS cr_total
    FROM account
    WHERE company_id = ${ctx.companyId}
  `)) as Array<{ dr_total: string; cr_total: string }>;

  const dr = new Decimal(totals?.dr_total ?? "0");
  const cr = new Decimal(totals?.cr_total ?? "0");
  const diff = dr.minus(cr);
  const absDiff = diff.abs();

  const existingSuspense = (await tx.execute(sql`
    SELECT id FROM account
    WHERE company_id = ${ctx.companyId}
      AND lower(name) = 'opening balance difference'
    LIMIT 1
  `)) as Array<{ id: string }>;

  if (absDiff.lessThan("0.01")) {
    if (existingSuspense[0]) {
      await tx.execute(sql`
        UPDATE account
        SET opening_balance = '0.00', opening_balance_type = 'Dr', updated_at = NOW()
        WHERE id = ${existingSuspense[0].id}
      `);
    }
    return {
      difference: "0.00",
      direction: "Balanced",
      ledgerId: existingSuspense[0]?.id ?? null,
    };
  }

  const targetType = diff.greaterThan(0) ? "Cr" : "Dr";
  const targetAmount = formatMoney(absDiff);

  if (existingSuspense[0]) {
    await tx.execute(sql`
      UPDATE account
      SET opening_balance = ${targetAmount},
          opening_balance_type = ${targetType},
          updated_at = NOW()
      WHERE id = ${existingSuspense[0].id}
    `);
    return {
      difference: targetAmount,
      direction: targetType,
      ledgerId: existingSuspense[0].id,
    };
  } else {
    const [suspenseGroup] = (await tx.execute(sql`
      SELECT id FROM account_group
      WHERE company_id = ${ctx.companyId}
        AND (reserved_key IN ('suspense_account', 'suspense') OR lower(name) IN ('suspense a/c', 'current liabilities'))
      ORDER BY (reserved_key IN ('suspense_account', 'suspense')) DESC
      LIMIT 1
    `)) as Array<{ id: string }>;
    if (!suspenseGroup) {
      throw new Error(
        "Suspense group missing; cannot balance opening difference.",
      );
    }
    const inserted = (await tx.execute(sql`
      INSERT INTO account
        (company_id, account_group_id, name, opening_balance, opening_balance_type,
         is_system, is_predefined, import_job_id)
      VALUES
        (${ctx.companyId}, ${suspenseGroup.id}, 'Opening Balance Difference',
         ${targetAmount}, ${targetType}, true, true, ${ctx.jobId ?? null})
      RETURNING id::text AS id
    `)) as Array<{ id: string }>;
    return {
      difference: targetAmount,
      direction: targetType,
      ledgerId: inserted[0]?.id ?? null,
    };
  }
}

async function assertDoubleEntryBalanceInvariant(
  tx: Tx,
  companyId: string,
  options: { checkTrialBalanceParity?: boolean } = {},
): Promise<void> {
  const [voucherTotals] = (await tx.execute(sql`
    SELECT
      COALESCE(SUM(vl.debit), 0)::numeric(18,2)::text AS dr_total,
      COALESCE(SUM(vl.credit), 0)::numeric(18,2)::text AS cr_total
    FROM voucher_line vl
    JOIN voucher v ON v.id = vl.voucher_id
    WHERE v.company_id = ${companyId}
      AND v.status IN ('posted', 'reversed', 'amended')
      AND v.is_cancelled = false
      AND v.is_optional = false
      AND v.is_post_dated = false
      AND v.voucher_type <> 'memorandum'
  `)) as Array<{ dr_total: string; cr_total: string }>;

  const vchDiff = new Decimal(voucherTotals?.dr_total ?? "0")
    .minus(new Decimal(voucherTotals?.cr_total ?? "0"))
    .abs();
  if (vchDiff.greaterThanOrEqualTo("0.01")) {
    throw new Error(
      `Posted voucher invariant violated (Dr ${voucherTotals?.dr_total ?? "0.00"} vs Cr ${voucherTotals?.cr_total ?? "0.00"}).`,
    );
  }

  if (!options.checkTrialBalanceParity) {
    return;
  }

  const [tb] = (await tx.execute(sql`
    SELECT
      COALESCE(SUM(CASE WHEN net_balance_type = 'Dr' THEN net_balance ELSE 0 END), 0)::numeric(18,2)::text AS dr_total,
      COALESCE(SUM(CASE WHEN net_balance_type = 'Cr' THEN net_balance ELSE 0 END), 0)::numeric(18,2)::text AS cr_total
    FROM account_balance
    WHERE company_id = ${companyId}
  `)) as Array<{ dr_total: string; cr_total: string }>;

  const tbDiff = new Decimal(tb?.dr_total ?? "0")
    .minus(new Decimal(tb?.cr_total ?? "0"))
    .abs();
  if (tbDiff.greaterThanOrEqualTo("0.01")) {
    throw new Error(
      `Trial Balance invariant violated after commit (Dr ${tb?.dr_total ?? "0.00"} vs Cr ${tb?.cr_total ?? "0.00"}).`,
    );
  }
}

/** Runs the full commit for a job. Idempotent: committed records are never re-inserted. */
export async function runImport(
  tx: Tx,
  input: {
    jobId: string;
    userId: string;
    companyId: string;
    autoBalanceOpening?: boolean;
  },
): Promise<ImportRunResult> {
  const ctx: CommitContext = {
    companyId: input.companyId,
    jobId: input.jobId,
    userId: input.userId,
  };

  // Serialise concurrent runs for the same job.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${input.jobId}))`);

  await tx.execute(sql`
    UPDATE import_job SET status = 'running', started_at = COALESCE(started_at, NOW()),
      stage = 'importing', last_error = NULL, updated_at = NOW()
    WHERE id = ${input.jobId}
  `);

  const entities: ImportRunResult["entities"] = [];
  let totalQuarantined = 0;

  for (const entity of MASTER_ENTITIES) {
    const rows = await stagedRows(tx, input.jobId, entity);
    let committed = 0;
    switch (entity) {
      case "account_group":
        committed = await commitGroups(tx, ctx, rows);
        break;
      case "account":
        committed = await commitLedgers(tx, ctx, rows);
        break;
      case "unit":
        committed = await commitUnits(tx, ctx, rows);
        break;
      case "stock_group":
        committed = await commitStockGroups(tx, ctx, rows);
        break;
      case "stock_category":
        committed = await commitStockCategories(tx, ctx, rows);
        break;
      case "godown":
        committed = await commitGodowns(tx, ctx, rows);
        break;
      case "cost_centre":
        committed = await commitCostCentres(tx, ctx, rows);
        break;
      case "currency":
        committed = await commitCurrencies(tx, ctx, rows);
        break;
      case "voucher_type":
        committed = await commitVoucherTypes(tx, ctx, rows);
        break;
      case "stock_item":
        committed = await commitStockItems(tx, ctx, rows);
        break;
      case "price_list":
        committed = await commitPriceLists(tx, ctx, rows);
        break;
      default:
        break;
    }
    const progress = (await tx.execute(sql`
      SELECT COUNT(*) FILTER (WHERE status = 'committed')::int AS committed,
             COUNT(*) FILTER (WHERE status = 'quarantined')::int AS quarantined,
             COUNT(*)::int AS total
      FROM import_staging WHERE job_id = ${input.jobId} AND entity = ${entity}
    `)) as Array<{ committed: number; quarantined: number; total: number }>;
    const counts = progress[0] ?? {
      committed: committed,
      quarantined: 0,
      total: rows.length,
    };
    totalQuarantined += counts.quarantined;
    const status =
      counts.quarantined > 0
        ? "quarantined"
        : counts.total > 0
          ? "complete"
          : "empty";
    await setProgress(tx, input.jobId, entity, {
      committed: counts.committed,
      quarantined: counts.quarantined,
      status,
    });
    entities.push({
      entity,
      sourceTotal: counts.total,
      committed: counts.committed,
      quarantined: counts.quarantined,
      status,
    });
  }

  const voucherRows = await stagedRows(tx, input.jobId, "voucher");
  const voucherResult = await commitVouchers(tx, ctx, voucherRows);

  const voucherProgress = (await tx.execute(sql`
    SELECT COUNT(*) FILTER (WHERE status = 'committed')::int AS committed,
           COUNT(*) FILTER (WHERE status = 'quarantined')::int AS quarantined,
           COUNT(*)::int AS total
    FROM import_staging WHERE job_id = ${input.jobId} AND entity = 'voucher'
  `)) as Array<{ committed: number; quarantined: number; total: number }>;
  const voucherCounts = voucherProgress[0] ?? {
    committed: voucherResult.committed,
    quarantined: voucherResult.quarantined,
    total: voucherRows.length,
  };
  totalQuarantined += voucherCounts.quarantined;
  await setProgress(tx, input.jobId, "voucher", {
    committed: voucherCounts.committed,
    quarantined: voucherCounts.quarantined,
    status:
      voucherCounts.quarantined > 0
        ? "quarantined"
        : voucherCounts.total > 0
          ? "complete"
          : "empty",
  });

  // Standard selling prices become a real "Standard Selling" price list.
  await tx.execute(sql`
    INSERT INTO price_list (company_id, name, is_active, import_job_id)
    SELECT ${input.companyId}, 'Standard Selling', true, ${input.jobId}
    WHERE EXISTS (
      SELECT 1 FROM stock_item WHERE company_id = ${input.companyId} AND standard_selling_price IS NOT NULL
    )
    ON CONFLICT DO NOTHING
  `);
  await tx.execute(sql`
    INSERT INTO price_list_line
      (company_id, price_list_id, stock_item_id, stock_item_name, rate, import_job_id)
    SELECT ${input.companyId}, pl.id, si.id, si.name, si.standard_selling_price, ${input.jobId}
    FROM price_list pl
    JOIN stock_item si ON si.company_id = ${input.companyId} AND si.standard_selling_price IS NOT NULL
    WHERE pl.company_id = ${input.companyId} AND pl.name = 'Standard Selling'
      AND NOT EXISTS (
        SELECT 1 FROM price_list_line l WHERE l.price_list_id = pl.id AND l.stock_item_id = si.id
      )
  `);

  // OQ-06 / UR-006: Never silently plug an opening balance difference during import.
  // Differences are surfaced in reconciliation for explicit correction or user-initiated
  // parking via `parkOpeningDifferenceInSuspense(...)`.
  await rebuildAccountBalances(tx, input.companyId);
  await assertDoubleEntryBalanceInvariant(tx, input.companyId, {
    checkTrialBalanceParity: false,
  });
  const controls = await reconcile(tx, ctx);

  const [masterTotals] = (await tx.execute(sql`
    SELECT
      COUNT(*) FILTER (WHERE entity <> 'voucher' AND status = 'committed')::int AS masters,
      COUNT(*) FILTER (WHERE entity = 'voucher' AND status = 'committed')::int AS vouchers
    FROM import_staging WHERE job_id = ${input.jobId}
  `)) as Array<{ masters: number; vouchers: number }>;

  const controlsOk = controls.every((c) => c.status === "matched");
  const finalStatus =
    totalQuarantined > 0
      ? "needs_review"
      : controlsOk
        ? "done"
        : "needs_review";

  await tx.execute(sql`
    UPDATE import_job SET
      status = ${finalStatus},
      stage = ${finalStatus === "done" ? "complete" : "review"},
      total_masters = ${String(masterTotals?.masters ?? 0)},
      imported_masters = ${String(masterTotals?.masters ?? 0)},
      total_vouchers = ${String(voucherCounts.total)},
      imported_vouchers = ${String(voucherCounts.committed)},
      finished_at = NOW(),
      updated_at = NOW(),
      tally_meta = COALESCE(tally_meta, '{}'::jsonb) || ${JSON.stringify({
        lastRunAt: new Date().toISOString(),
        quarantined: totalQuarantined,
        controlsOk,
      })}::jsonb
    WHERE id = ${input.jobId}
  `);

  return {
    jobId: input.jobId,
    companyId: input.companyId,
    entities,
    vouchers: {
      committed: voucherCounts.committed,
      quarantined: voucherCounts.quarantined,
    },
    controls,
    quarantined: totalQuarantined,
  };
}

/** Re-queues one quarantined record so the next run can retry it. */
export async function retryQuarantined(
  tx: Tx,
  jobId: string,
  stagingId: string,
): Promise<boolean> {
  const rows = (await tx.execute(sql`
    UPDATE import_staging
    SET status = 'staged', reason_code = NULL, reason_detail = NULL, updated_at = NOW()
    WHERE id = ${stagingId} AND job_id = ${jobId} AND status = 'quarantined'
    RETURNING id
  `)) as Array<{ id: string }>;
  return rows.length > 0;
}

/** Re-queues every quarantined record for a job. */
export async function retryAllQuarantined(
  tx: Tx,
  jobId: string,
): Promise<number> {
  const rows = (await tx.execute(sql`
    UPDATE import_staging
    SET status = 'staged', reason_code = NULL, reason_detail = NULL, updated_at = NOW()
    WHERE job_id = ${jobId} AND status = 'quarantined'
    RETURNING id
  `)) as Array<{ id: string }>;
  return rows.length;
}

export interface ImportSummary {
  job: {
    id: string;
    companyId: string | null;
    status: string;
    stage: string;
    sourceType: string;
    sourceCompany: string | null;
    createdAt: string | null;
    finishedAt: string | null;
  } | null;
  progress: Array<{
    entity: EntityKind;
    sourceTotal: number;
    committed: number;
    quarantined: number;
    status: string;
  }>;
  quarantine: Array<{
    id: string;
    entity: string;
    sourceName: string | null;
    reasonCode: string | null;
    reasonDetail: string | null;
  }>;
  controls: Array<{
    name: string;
    kind: string;
    source: string;
    imported: string;
    difference: string;
    status: string;
  }>;
}

/** Read model for the Import Centre. */
export async function getImportSummary(
  tx: Tx,
  jobId: string,
): Promise<ImportSummary> {
  const [job] = (await tx.execute(sql`
    SELECT id, company_id, status, stage, source_type, source_company, created_at, finished_at
    FROM import_job WHERE id = ${jobId}
  `)) as Array<{
    id: string;
    company_id: string | null;
    status: string;
    stage: string;
    source_type: string;
    source_company: string | null;
    created_at: string | null;
    finished_at: string | null;
  }>;

  const progressRows = (await tx.execute(sql`
    SELECT entity, source_total, committed, quarantined, status
    FROM import_stage_progress WHERE job_id = ${jobId}
  `)) as Array<{
    entity: EntityKind;
    source_total: number;
    committed: number;
    quarantined: number;
    status: string;
  }>;

  const quarantineRows = (await tx.execute(sql`
    SELECT id, entity, source_name, reason_code, reason_detail
    FROM import_staging
    WHERE job_id = ${jobId} AND status = 'quarantined'
    ORDER BY entity, source_name
    LIMIT 200
  `)) as Array<{
    id: string;
    entity: string;
    source_name: string | null;
    reason_code: string | null;
    reason_detail: string | null;
  }>;

  const controlRows = (await tx.execute(sql`
    SELECT name, kind, source_value, imported_value, difference, status
    FROM import_reconciliation WHERE job_id = ${jobId} ORDER BY name
  `)) as Array<{
    name: string;
    kind: string;
    source_value: string;
    imported_value: string;
    difference: string;
    status: string;
  }>;

  return {
    job: job
      ? {
          id: job.id,
          companyId: job.company_id,
          status: job.status,
          stage: job.stage,
          sourceType: job.source_type,
          sourceCompany: job.source_company,
          createdAt: job.created_at,
          finishedAt: job.finished_at,
        }
      : null,
    progress: progressRows.map((row) => ({
      entity: row.entity,
      sourceTotal: row.source_total,
      committed: row.committed,
      quarantined: row.quarantined,
      status: row.status,
    })),
    quarantine: quarantineRows.map((row) => ({
      id: row.id,
      entity: row.entity,
      sourceName: row.source_name,
      reasonCode: row.reason_code,
      reasonDetail: row.reason_detail,
    })),
    controls: controlRows.map((row) => ({
      name: row.name,
      kind: row.kind,
      source: row.source_value,
      imported: row.imported_value,
      difference: row.difference,
      status: row.status,
    })),
  };
}

export interface PreCommitReconciliationReport {
  sourceSystem: "tally" | "busy" | "csv";
  counts: {
    groups: number;
    accounts: number;
    ledgers: number;
    units: number;
    stockItems: number;
    items: number;
    godowns: number;
    vouchers: number;
    quarantined: number;
    totalMasters: number;
  };
  openingBalances: {
    debitTotal: string;
    creditTotal: string;
    difference: string;
    differenceSide: "Dr" | "Cr";
    differenceType: "Dr" | "Cr" | "Balanced";
    isBalanced: boolean;
    willAutoBalanceToSuspense: boolean;
  };
  voucherCheck: {
    totalVouchers: number;
    balancedCount: number;
    unbalancedCount: number;
    totalDebit: string;
    totalCredit: string;
    sampleUnbalanced: Array<{
      number: string;
      date: string;
      debit: string;
      credit: string;
    }>;
  };
  voucherBalanceCheck: {
    checkedCount: number;
    unbalancedCount: number;
    passed: boolean;
  };
  samples: {
    ledgers: Array<{
      name: string;
      parent: string;
      opening: string;
      gstin?: string;
    }>;
    items: Array<{
      name: string;
      hsnSac?: string;
      gstRate?: string;
      openingQty: string;
    }>;
    vouchers: Array<{
      typeName: string;
      number: string;
      date: string;
      amount: string;
    }>;
  };
  sampleLedgers: Array<{ name: string; group: string; openingBalance: string }>;
  sampleItems: Array<{ name: string; hsnCode: string; unit: string }>;
  sampleVouchers: Array<{
    voucherNumber: string;
    voucherType: string;
    date: string;
    amount: string;
  }>;
  warnings: string[];
}

/**
 * Produces a read-only reconciliation verification report over staged records
 * BEFORE committing into live ledger and voucher tables.
 */
export async function computePreCommitReconciliation(
  tx: Tx,
  jobId: string,
): Promise<PreCommitReconciliationReport> {
  const jobRows = (await tx.execute(sql`
    SELECT source_type
    FROM import_job
    WHERE id = ${jobId}
    LIMIT 1
  `)) as Array<{ source_type?: string | null }>;
  const rawSourceType = (jobRows[0]?.source_type ?? "").toLowerCase();
  const sourceSystem: "tally" | "busy" | "csv" = rawSourceType.startsWith(
    "busy",
  )
    ? "busy"
    : rawSourceType === "csv"
      ? "csv"
      : "tally";

  const staged = (await tx.execute(sql`
    SELECT entity, source_name, status, payload
    FROM import_staging
    WHERE job_id = ${jobId}
    ORDER BY created_at ASC
  `)) as Array<{
    entity: EntityKind;
    source_name: string | null;
    status: string;
    payload: Record<string, unknown>;
  }>;

  let groups = 0;
  let accounts = 0;
  let units = 0;
  let stockItems = 0;
  let godowns = 0;
  let vouchers = 0;
  let quarantined = 0;

  let openingDr = new Decimal(0);
  let openingCr = new Decimal(0);

  let balancedVouchers = 0;
  let unbalancedVouchers = 0;
  let vchDrTotal = new Decimal(0);
  let vchCrTotal = new Decimal(0);
  const sampleUnbalanced: PreCommitReconciliationReport["voucherCheck"]["sampleUnbalanced"] =
    [];

  const sampleLedgers: PreCommitReconciliationReport["samples"]["ledgers"] = [];
  const sampleItems: PreCommitReconciliationReport["samples"]["items"] = [];
  const sampleVouchers: PreCommitReconciliationReport["samples"]["vouchers"] =
    [];
  const uiSampleItems: PreCommitReconciliationReport["sampleItems"] = [];

  for (const row of staged) {
    if (row.status === "quarantined") quarantined += 1;
    if (row.entity === "account_group") groups += 1;
    else if (row.entity === "unit") units += 1;
    else if (row.entity === "godown") godowns += 1;
    else if (row.entity === "stock_item") {
      stockItems += 1;
      const p = row.payload as unknown as StockItemRecord;
      if (sampleItems.length < 5) {
        sampleItems.push({
          name: p.name,
          hsnSac: p.hsnSac,
          gstRate: p.gstRate,
          openingQty: p.openingQuantity ?? "0.0000",
        });
      }
      if (uiSampleItems.length < 5) {
        uiSampleItems.push({
          name: p.name,
          hsnCode: p.hsnSac ?? "",
          unit: p.baseUnit ?? "NOS",
        });
      }
    } else if (row.entity === "account") {
      accounts += 1;
      const p = row.payload as unknown as LedgerRecord;
      const bal = new Decimal(p.openingBalance || "0");
      if (bal.isNegative()) openingDr = openingDr.plus(bal.abs());
      else openingCr = openingCr.plus(bal.abs());
      if (sampleLedgers.length < 5) {
        sampleLedgers.push({
          name: p.name,
          parent: p.parent,
          opening: `${formatMoney(bal.abs())} ${bal.isNegative() ? "Dr" : "Cr"}`,
          gstin: p.gstin,
        });
      }
    } else if (row.entity === "voucher") {
      vouchers += 1;
      const p = row.payload as unknown as VoucherRecord;
      let d = new Decimal(0);
      let c = new Decimal(0);
      for (const line of p.ledgerEntries ?? []) {
        if (line.isDeemedPositive) d = d.plus(line.amount || "0");
        else c = c.plus(line.amount || "0");
      }
      vchDrTotal = vchDrTotal.plus(d);
      vchCrTotal = vchCrTotal.plus(c);
      if (d.minus(c).abs().lessThan("0.01")) {
        balancedVouchers += 1;
      } else {
        unbalancedVouchers += 1;
        if (sampleUnbalanced.length < 5) {
          sampleUnbalanced.push({
            number: p.number || "AUTO",
            date: p.date || "",
            debit: formatMoney(d),
            credit: formatMoney(c),
          });
        }
      }
      if (sampleVouchers.length < 5) {
        sampleVouchers.push({
          typeName: p.typeName,
          number: p.number || "AUTO",
          date: p.date,
          amount: d.greaterThan(c) ? formatMoney(d) : formatMoney(c),
        });
      }
    }
  }

  const obDiff = openingDr.minus(openingCr);
  const obBalanced = obDiff.abs().lessThan("0.01");
  const differenceSide: "Dr" | "Cr" = obDiff.isNegative() ? "Cr" : "Dr";
  const differenceType: "Dr" | "Cr" | "Balanced" = obBalanced
    ? "Balanced"
    : differenceSide;
  const warnings: string[] = [];
  if (!obBalanced) {
    warnings.push(
      `Opening Trial Balance differs by ₹${formatMoney(obDiff.abs())} (${obDiff.isPositive() ? "Dr > Cr" : "Cr > Dr"}). On commit, this will auto-balance into "Opening Balance Difference".`,
    );
  }
  if (unbalancedVouchers > 0) {
    warnings.push(
      `${unbalancedVouchers} voucher(s) do not balance Dr = Cr and will be quarantined for review.`,
    );
  }

  return {
    sourceSystem,
    counts: {
      groups,
      accounts,
      ledgers: accounts,
      units,
      stockItems,
      items: stockItems,
      godowns,
      vouchers,
      quarantined,
      totalMasters: groups + accounts + units + stockItems + godowns,
    },
    openingBalances: {
      debitTotal: formatMoney(openingDr),
      creditTotal: formatMoney(openingCr),
      difference: formatMoney(obDiff.abs()),
      differenceSide,
      differenceType,
      isBalanced: obBalanced,
      willAutoBalanceToSuspense: !obBalanced,
    },
    voucherCheck: {
      totalVouchers: vouchers,
      balancedCount: balancedVouchers,
      unbalancedCount: unbalancedVouchers,
      totalDebit: formatMoney(vchDrTotal),
      totalCredit: formatMoney(vchCrTotal),
      sampleUnbalanced,
    },
    voucherBalanceCheck: {
      checkedCount: vouchers,
      unbalancedCount: unbalancedVouchers,
      passed: unbalancedVouchers === 0,
    },
    samples: {
      ledgers: sampleLedgers,
      items: sampleItems,
      vouchers: sampleVouchers,
    },
    sampleLedgers: sampleLedgers.map((l) => ({
      name: l.name,
      group: l.parent || "Uncategorized",
      openingBalance: l.opening,
    })),
    sampleItems: uiSampleItems,
    sampleVouchers: sampleVouchers.map((v) => ({
      voucherNumber: v.number,
      voucherType: v.typeName,
      date: v.date,
      amount: v.amount,
    })),
    warnings,
  };
}

export { nodeToJson };
