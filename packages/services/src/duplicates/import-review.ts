import { sql } from "drizzle-orm";
import type { ReportScope } from "@indisoftpro/contracts";
import { createDb, createSql, withTenantTx } from "@indisoftpro/db";
import { getDuplicatePolicy, normalizeByMode } from "./duplicate-policy";
import {
  normalizeCompactKey,
  normalizeIdentifierKey,
  normalizeMasterNameKey,
  tokenizeNormalized,
} from "./normalize";
import { scoreNameSimilarity } from "./similarity";
import type {
  DuplicateCandidate,
  DuplicateEntityType,
  DuplicateMatch,
} from "./types";

const pgClient = createSql();
type Tx = ReturnType<typeof createDb>;

export type ImportReviewBucket =
  | "ready"
  | "exact_duplicate_existing"
  | "duplicate_in_file"
  | "similar_existing"
  | "invalid";

export type ImportRowResolutionAction =
  | "create"
  | "skip"
  | "update_existing"
  | "create_anyway";

export interface ExistingImportEntityRecord {
  id: string;
  name: string;
  sku: string | null;
  alias: string | null;
  barcode: string | null;
  symbol: string | null;
  code: string | null;
  gstin: string | null;
  pan: string | null;
  parentId: string | null;
  parentName: string | null;
}

export interface ImportReviewInputRow {
  rowIndex: number;
  rowNumber: number;
  values: Record<string, string>;
  rawCells: string[];
  errors: string[];
  warnings?: string[];
}

export interface ImportReviewRowItem {
  rowIndex: number;
  rowNumber: number;
  bucket: ImportReviewBucket;
  values: Record<string, string>;
  rawCells: string[];
  errors: string[];
  warnings: string[];
  reasons: string[];
  matches: DuplicateMatch[];
  duplicateInFileOfRowNumber?: number | null;
  defaultResolution: ImportRowResolutionAction;
  allowedResolutions: ImportRowResolutionAction[];
}

export interface ImportReviewSummaryCounts {
  total: number;
  ready: number;
  exact_duplicate_existing: number;
  duplicate_in_file: number;
  similar_existing: number;
  invalid: number;
  needingAttention: number;
}

export interface ImportReviewResult {
  entity: DuplicateEntityType | null;
  rows: ImportReviewRowItem[];
  counts: ImportReviewSummaryCounts;
  durationMs: number;
}

export interface ImportRowResolutionChoice {
  action: ImportRowResolutionAction;
  matchedId?: string | null;
  acknowledgedMatchIds?: string[];
}

export function mapMappableEntityToDuplicateEntity(
  entityType: string,
): DuplicateEntityType | null {
  switch (entityType) {
    case "items":
    case "goods":
    case "services":
      return "stock_item";
    case "stock_groups":
      return "stock_group";
    case "stock_categories":
      return "stock_category";
    case "units":
      return "unit";
    case "godowns":
      return "godown";
    case "parties":
      return "party";
    case "ledgers":
    case "opening_balances":
      return "ledger";
    case "cost_centres":
      return "cost_centre";
    case "profit_centres":
      return "profit_centre";
    default:
      return null;
  }
}

export function extractCandidateFromMappedValues(
  entity: DuplicateEntityType | null,
  values: Record<string, string>,
): { candidate: DuplicateCandidate; parentScopeLabel: string } {
  const name =
    (
      values["name"] ??
      values["accountName"] ??
      values["partyName"] ??
      ""
    ).trim() || null;
  const sku = (values["sku"] ?? "").trim() || null;
  const alias = (values["alias"] ?? sku ?? "").trim() || null;
  const barcode = (values["barcode"] ?? "").trim() || null;
  const symbol = (values["symbol"] ?? "").trim() || null;
  const code = (values["code"] ?? "").trim() || null;
  const gstin = (values["gstin"] ?? "").trim().toUpperCase() || null;
  const pan = (values["pan"] ?? "").trim().toUpperCase() || null;
  const parentName =
    (values["parentName"] ?? values["parent"] ?? values["categoryName"] ?? "")
      .trim()
      .toLowerCase() || "root";

  return {
    candidate: {
      name,
      sku: entity === "stock_item" ? sku : null,
      alias,
      barcode,
      symbol,
      code,
      gstin,
      pan,
      parentId: values["parentId"]?.trim() || null,
    },
    parentScopeLabel: parentName,
  };
}

function buildShortGrams(str: string): string[] {
  const grams: string[] = [];
  if (str.length < 3) return grams;
  for (let i = 0; i <= str.length - 3; i += 1) {
    grams.push(str.slice(i, i + 3));
  }
  return grams;
}

export interface FastExistingIndex {
  entity: DuplicateEntityType | null;
  companyHandle?: string | null;
  records: ExistingImportEntityRecord[];
  hardMaps: Map<string, ExistingImportEntityRecord>;
  softKeyMaps: Map<string, ExistingImportEntityRecord[]>;
  tokenPosting: Map<string, number[]>;
  gramPosting: Map<string, number[]>;
  parentNameById: Map<string, string>;
  maxTokenDocFreq: number;
}

export function buildFastExistingIndex(
  entity: DuplicateEntityType | null,
  records: ExistingImportEntityRecord[],
  companyHandle?: string | null,
): FastExistingIndex {
  const hardMaps = new Map<string, ExistingImportEntityRecord>();
  const softKeyMaps = new Map<string, ExistingImportEntityRecord[]>();
  const tokenPosting = new Map<string, number[]>();
  const gramPosting = new Map<string, number[]>();
  const parentNameById = new Map<string, string>();

  for (const r of records) {
    parentNameById.set(r.id, r.name.trim().toLowerCase());
  }

  if (!entity) {
    return {
      entity,
      companyHandle,
      records,
      hardMaps,
      softKeyMaps,
      tokenPosting,
      gramPosting,
      parentNameById,
      maxTokenDocFreq: 250,
    };
  }

  const policy = getDuplicatePolicy(entity);
  const maxTokenDocFreq = Math.max(250, Math.floor(records.length * 0.15));

  for (let idx = 0; idx < records.length; idx += 1) {
    const r = records[idx]!;
    const resolvedParentLabel =
      r.parentName?.trim().toLowerCase() ||
      (r.parentId ? parentNameById.get(r.parentId) ?? r.parentId : "root");
    const scopePart = policy.scope === "parent" ? resolvedParentLabel : "company";

    for (const hk of policy.hardKeys) {
      const rawVal = r[hk.field as keyof ExistingImportEntityRecord] as
        | string
        | null
        | undefined;
      const norm = normalizeByMode(rawVal, hk.normalizer);
      if (!norm) continue;
      const key = `${hk.field === "name" ? scopePart : "company"}::${hk.field}::${norm}`;
      if (!hardMaps.has(key)) {
        hardMaps.set(key, r);
      }
    }

    for (const sk of policy.softKeys) {
      const rawVal = r[sk.field as keyof ExistingImportEntityRecord] as
        | string
        | null
        | undefined;
      const norm = normalizeByMode(rawVal, sk.normalizer);
      if (!norm) continue;
      const key = `${sk.field}::${norm}`;
      const list = softKeyMaps.get(key) ?? [];
      list.push(r);
      softKeyMaps.set(key, list);
    }

    const normName = normalizeMasterNameKey(r.name);
    if (normName) {
      const tokens = tokenizeNormalized(normName);
      const seenTok = new Set<string>();
      for (const tok of tokens) {
        if (tok.length < 2 || seenTok.has(tok)) continue;
        seenTok.add(tok);
        const list = tokenPosting.get(tok);
        if (list) list.push(idx);
        else tokenPosting.set(tok, [idx]);
      }
      if (tokens.length <= 2) {
        const compact = normalizeCompactKey(r.name);
        const seenGram = new Set<string>();
        for (const g of buildShortGrams(compact)) {
          if (seenGram.has(g)) continue;
          seenGram.add(g);
          const list = gramPosting.get(g);
          if (list) list.push(idx);
          else gramPosting.set(g, [idx]);
        }
      }
    }
  }

  return {
    entity,
    companyHandle,
    records,
    hardMaps,
    softKeyMaps,
    tokenPosting,
    gramPosting,
    parentNameById,
    maxTokenDocFreq,
  };
}

function toDuplicateMatch(
  entity: DuplicateEntityType,
  rec: ExistingImportEntityRecord,
  companyHandle: string | null | undefined,
  opts: {
    field: string;
    severity: "hard" | "soft";
    tier: "exact" | "compact" | "high_similarity" | "variant_similar";
    score: number;
    reasons: string[];
  },
): DuplicateMatch {
  const policy = getDuplicatePolicy(entity);
  return {
    id: rec.id,
    entity,
    label: rec.name,
    secondaryLabel:
      rec.sku ?? rec.symbol ?? rec.code ?? rec.gstin ?? rec.alias ?? null,
    field: opts.field,
    severity: opts.severity,
    tier: opts.tier,
    score: opts.score,
    reasons: opts.reasons,
    href: policy.buildHref(rec.id, companyHandle),
  };
}

function classifySingleCandidate(
  index: FastExistingIndex,
  values: Record<string, string>,
  rowNumber: number,
  errors: string[],
  warnings: string[],
  fileHardKeys: Map<string, { firstRowNumber: number; firstLabel: string }>,
  recordInFile: boolean,
): {
  bucket: ImportReviewBucket;
  matches: DuplicateMatch[];
  reasons: string[];
  duplicateInFileOfRowNumber: number | null;
  defaultResolution: ImportRowResolutionAction;
  allowedResolutions: ImportRowResolutionAction[];
} {
  const entity = index.entity;
  if (errors.length > 0) {
    return {
      bucket: "invalid",
      matches: [],
      reasons: errors,
      duplicateInFileOfRowNumber: null,
      defaultResolution: "skip",
      allowedResolutions: ["skip"],
    };
  }

  if (!entity) {
    return {
      bucket: "ready",
      matches: [],
      reasons: [],
      duplicateInFileOfRowNumber: null,
      defaultResolution: "create",
      allowedResolutions: ["create", "skip"],
    };
  }

  const policy = getDuplicatePolicy(entity);
  const { candidate, parentScopeLabel } = extractCandidateFromMappedValues(
    entity,
    values,
  );
  const scopePart = policy.scope === "parent" ? parentScopeLabel : "company";

  // 1. Hard key check vs DB (O(1))
  const hardMatches: DuplicateMatch[] = [];
  for (const hk of policy.hardKeys) {
    const rawVal = candidate[hk.field as keyof DuplicateCandidate] as
      | string
      | null
      | undefined;
    const norm = normalizeByMode(rawVal, hk.normalizer);
    if (!norm) continue;
    const key = `${hk.field === "name" ? scopePart : "company"}::${hk.field}::${norm}`;
    const existing = index.hardMaps.get(key);
    if (existing) {
      hardMatches.push(
        toDuplicateMatch(entity, existing, index.companyHandle, {
          field: hk.field,
          severity: "hard",
          tier: "exact",
          score: 1,
          reasons: [
            `Matches existing ${hk.field} "${existing.name}"`,
          ],
        }),
      );
      break;
    }
  }

  if (hardMatches.length > 0) {
    return {
      bucket: "exact_duplicate_existing",
      matches: hardMatches,
      reasons: hardMatches[0]!.reasons,
      duplicateInFileOfRowNumber: null,
      defaultResolution: "skip",
      allowedResolutions: ["skip", "update_existing"],
    };
  }

  // 2. Hard key collision with earlier row in the uploaded file (O(1))
  const candidateKeys: Array<{ key: string; field: string }> = [];
  for (const hk of policy.hardKeys) {
    const rawVal = candidate[hk.field as keyof DuplicateCandidate] as
      | string
      | null
      | undefined;
    const norm = normalizeByMode(rawVal, hk.normalizer);
    if (!norm) continue;
    candidateKeys.push({
      key: `${hk.field === "name" ? scopePart : "company"}::${hk.field}::${norm}`,
      field: hk.field,
    });
  }

  for (const ck of candidateKeys) {
    const prior = fileHardKeys.get(ck.key);
    if (prior && prior.firstRowNumber !== rowNumber) {
      return {
        bucket: "duplicate_in_file",
        matches: [],
        reasons: [
          `Duplicate ${ck.field} with row ${prior.firstRowNumber} (${prior.firstLabel}) in this file`,
        ],
        duplicateInFileOfRowNumber: prior.firstRowNumber,
        defaultResolution: "skip",
        allowedResolutions: ["skip"],
      };
    }
  }

  if (recordInFile) {
    const label = candidate.name ?? candidate.sku ?? `Row ${rowNumber}`;
    for (const ck of candidateKeys) {
      if (!fileHardKeys.has(ck.key)) {
        fileHardKeys.set(ck.key, {
          firstRowNumber: rowNumber,
          firstLabel: label,
        });
      }
    }
  }

  // 3. Soft exact keys (multi-branch GSTIN/PAN etc.) + Inverted-Index fuzzy name check
  const softMatches: DuplicateMatch[] = [];
  const seenSoftIds = new Set<string>();

  for (const sk of policy.softKeys) {
    const rawVal = candidate[sk.field as keyof DuplicateCandidate] as
      | string
      | null
      | undefined;
    const norm = normalizeByMode(rawVal, sk.normalizer);
    if (!norm) continue;
    const hits = index.softKeyMaps.get(`${sk.field}::${norm}`) ?? [];
    for (const existing of hits.slice(0, 3)) {
      if (seenSoftIds.has(existing.id)) continue;
      seenSoftIds.add(existing.id);
      softMatches.push(
        toDuplicateMatch(entity, existing, index.companyHandle, {
          field: sk.field,
          severity: "soft",
          tier: "exact",
          score: 0.92,
          reasons: [
            `Shares ${sk.field.toUpperCase()} with existing ${existing.name}`,
          ],
        }),
      );
    }
  }

  const candName = candidate.name?.trim();
  if (candName && candName.length >= 2 && index.records.length > 0) {
    const normCand = normalizeMasterNameKey(candName);
    const tokens = tokenizeNormalized(normCand).filter((t) => t.length >= 2);
    const candidateIdxCounts = new Map<number, number>();

    // Sort tokens by rarity for early precision
    const rankedTokens = tokens
      .map((t) => ({ t, docs: index.tokenPosting.get(t) }))
      .filter(
        (x): x is { t: string; docs: number[] } =>
          Boolean(x.docs && x.docs.length > 0 && x.docs.length <= index.maxTokenDocFreq),
      )
      .sort((a, b) => a.docs.length - b.docs.length)
      .slice(0, 4);

    for (const rt of rankedTokens) {
      for (let i = 0; i < rt.docs.length && i < 60; i += 1) {
        const docIdx = rt.docs[i]!;
        candidateIdxCounts.set(docIdx, (candidateIdxCounts.get(docIdx) ?? 0) + 1);
      }
    }

    if (candidateIdxCounts.size === 0 && tokens.length <= 2) {
      const compact = normalizeCompactKey(candName);
      for (const g of buildShortGrams(compact).slice(0, 4)) {
        const docs = index.gramPosting.get(g);
        if (!docs || docs.length > index.maxTokenDocFreq) continue;
        for (let i = 0; i < docs.length && i < 25; i += 1) {
          const docIdx = docs[i]!;
          candidateIdxCounts.set(
            docIdx,
            (candidateIdxCounts.get(docIdx) ?? 0) + 1,
          );
        }
      }
    }

    if (candidateIdxCounts.size > 0) {
      const topDocIds = Array.from(candidateIdxCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([id]) => id);

      const candCompact = normalizeCompactKey(candName);
      for (const docIdx of topDocIds) {
        const rec = index.records[docIdx]!;
        if (seenSoftIds.has(rec.id)) continue;
        const recCompact = normalizeCompactKey(rec.name);
        if (
          candCompact &&
          recCompact &&
          candCompact === recCompact &&
          policy.scope === "company"
        ) {
          return {
            bucket: "exact_duplicate_existing",
            matches: [
              toDuplicateMatch(entity, rec, index.companyHandle, {
                field: "name",
                severity: "hard",
                tier: "compact",
                score: 0.98,
                reasons: [`Compact normalized match with existing "${rec.name}"`],
              }),
            ],
            reasons: [`Compact normalized match with existing "${rec.name}"`],
            duplicateInFileOfRowNumber: null,
            defaultResolution: "skip",
            allowedResolutions: ["skip", "update_existing"],
          };
        }
        const sim = scoreNameSimilarity(candName, rec.name);
        const threshold = sim.isVariantOnly
          ? policy.variantMinThreshold
          : policy.softNameThreshold;
        if (sim.score >= threshold) {
          seenSoftIds.add(rec.id);
          softMatches.push(
            toDuplicateMatch(entity, rec, index.companyHandle, {
              field: "name",
              severity: "soft",
              tier: sim.isVariantOnly ? "variant_similar" : "high_similarity",
              score: sim.score,
              reasons: sim.reasons,
            }),
          );
        }
      }
    }
  }

  if (softMatches.length > 0) {
    softMatches.sort((a, b) => b.score - a.score);
    const trimmed = softMatches.slice(0, 3);
    return {
      bucket: "similar_existing",
      matches: trimmed,
      reasons: trimmed[0]!.reasons,
      duplicateInFileOfRowNumber: null,
      defaultResolution: "skip",
      allowedResolutions: ["skip", "create_anyway"],
    };
  }

  return {
    bucket: "ready",
    matches: [],
    reasons: warnings,
    duplicateInFileOfRowNumber: null,
    defaultResolution: "create",
    allowedResolutions: ["create", "skip"],
  };
}

export function reviewImportRowsPure(params: {
  entity: DuplicateEntityType | null;
  existingRecords: ExistingImportEntityRecord[];
  rows: ImportReviewInputRow[];
  companyHandle?: string | null;
}): ImportReviewResult {
  const startedAt = performance.now();
  const index = buildFastExistingIndex(
    params.entity,
    params.existingRecords,
    params.companyHandle,
  );
  const fileHardKeys = new Map<
    string,
    { firstRowNumber: number; firstLabel: string }
  >();

  const counts: ImportReviewSummaryCounts = {
    total: params.rows.length,
    ready: 0,
    exact_duplicate_existing: 0,
    duplicate_in_file: 0,
    similar_existing: 0,
    invalid: 0,
    needingAttention: 0,
  };

  const reviewedRows: ImportReviewRowItem[] = new Array(params.rows.length);

  for (let i = 0; i < params.rows.length; i += 1) {
    const r = params.rows[i]!;
    const classified = classifySingleCandidate(
      index,
      r.values,
      r.rowNumber,
      r.errors,
      r.warnings ?? [],
      fileHardKeys,
      true,
    );
    counts[classified.bucket] += 1;
    if (classified.bucket !== "ready") {
      counts.needingAttention += 1;
    }

    reviewedRows[i] = {
      rowIndex: r.rowIndex,
      rowNumber: r.rowNumber,
      bucket: classified.bucket,
      values: r.values,
      rawCells: r.rawCells,
      errors: r.errors,
      warnings: r.warnings ?? [],
      reasons: classified.reasons,
      matches: classified.matches,
      duplicateInFileOfRowNumber: classified.duplicateInFileOfRowNumber,
      defaultResolution: classified.defaultResolution,
      allowedResolutions: classified.allowedResolutions,
    };
  }

  return {
    entity: params.entity,
    rows: reviewedRows,
    counts,
    durationMs: Math.round(performance.now() - startedAt),
  };
}

export function revalidateImportRowPure(params: {
  entity: DuplicateEntityType | null;
  existingRecords: ExistingImportEntityRecord[];
  row: ImportReviewInputRow;
  peerRows: Array<{ rowNumber: number; values: Record<string, string> }>;
  companyHandle?: string | null;
}): ImportReviewRowItem {
  const index = buildFastExistingIndex(
    params.entity,
    params.existingRecords,
    params.companyHandle,
  );
  const fileHardKeys = new Map<
    string,
    { firstRowNumber: number; firstLabel: string }
  >();
  if (params.entity) {
    const policy = getDuplicatePolicy(params.entity);
    for (const peer of params.peerRows) {
      if (peer.rowNumber === params.row.rowNumber) continue;
      const { candidate, parentScopeLabel } = extractCandidateFromMappedValues(
        params.entity,
        peer.values,
      );
      const scopePart = policy.scope === "parent" ? parentScopeLabel : "company";
      const label = candidate.name ?? candidate.sku ?? `Row ${peer.rowNumber}`;
      for (const hk of policy.hardKeys) {
        const rawVal = candidate[hk.field as keyof DuplicateCandidate] as
          | string
          | null
          | undefined;
        const norm = normalizeByMode(rawVal, hk.normalizer);
        if (!norm) continue;
        const k = `${hk.field === "name" ? scopePart : "company"}::${hk.field}::${norm}`;
        if (!fileHardKeys.has(k)) {
          fileHardKeys.set(k, {
            firstRowNumber: peer.rowNumber,
            firstLabel: label,
          });
        }
      }
    }
  }

  const classified = classifySingleCandidate(
    index,
    params.row.values,
    params.row.rowNumber,
    params.row.errors,
    params.row.warnings ?? [],
    fileHardKeys,
    false,
  );

  return {
    rowIndex: params.row.rowIndex,
    rowNumber: params.row.rowNumber,
    bucket: classified.bucket,
    values: params.row.values,
    rawCells: params.row.rawCells,
    errors: params.row.errors,
    warnings: params.row.warnings ?? [],
    reasons: classified.reasons,
    matches: classified.matches,
    duplicateInFileOfRowNumber: classified.duplicateInFileOfRowNumber,
    defaultResolution: classified.defaultResolution,
    allowedResolutions: classified.allowedResolutions,
  };
}

export async function loadExistingRecordsForEntity(
  tx: Tx,
  companyId: string,
  entity: DuplicateEntityType | null,
): Promise<ExistingImportEntityRecord[]> {
  if (!entity) return [];

  if (entity === "stock_item") {
    const rows = await tx.execute<{
      id: string;
      name: string;
      sku: string | null;
      alias: string | null;
      barcode: string | null;
    }>(sql`
      SELECT id::text, name, sku, alias, barcode
      FROM stock_item
      WHERE company_id = ${companyId}::uuid AND COALESCE(is_active, true) = true
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sku: r.sku,
      alias: r.alias,
      barcode: r.barcode,
      symbol: null,
      code: null,
      gstin: null,
      pan: null,
      parentId: null,
      parentName: null,
    }));
  }

  if (entity === "unit") {
    const rows = await tx.execute<{
      id: string;
      name: string;
      symbol: string | null;
    }>(sql`
      SELECT id::text, name, symbol
      FROM unit
      WHERE company_id = ${companyId}::uuid AND COALESCE(is_active, true) = true
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sku: null,
      alias: null,
      barcode: null,
      symbol: r.symbol,
      code: null,
      gstin: null,
      pan: null,
      parentId: null,
      parentName: null,
    }));
  }

  if (entity === "stock_group") {
    const rows = await tx.execute<{
      id: string;
      name: string;
      alias: string | null;
      parent_id: string | null;
      parent_name: string | null;
    }>(sql`
      SELECT g.id::text, g.name, g.alias, g.parent_id::text, p.name AS parent_name
      FROM stock_group g
      LEFT JOIN stock_group p ON p.id = g.parent_id AND p.company_id = g.company_id
      WHERE g.company_id = ${companyId}::uuid AND COALESCE(g.is_active, true) = true
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sku: null,
      alias: r.alias,
      barcode: null,
      symbol: null,
      code: null,
      gstin: null,
      pan: null,
      parentId: r.parent_id,
      parentName: r.parent_name,
    }));
  }

  if (entity === "stock_category") {
    const rows = await tx.execute<{
      id: string;
      name: string;
      alias: string | null;
      parent_id: string | null;
      parent_name: string | null;
    }>(sql`
      SELECT c.id::text, c.name, c.alias, c.parent_id::text, p.name AS parent_name
      FROM stock_category c
      LEFT JOIN stock_category p ON p.id = c.parent_id AND p.company_id = c.company_id
      WHERE c.company_id = ${companyId}::uuid AND COALESCE(c.is_active, true) = true
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sku: null,
      alias: r.alias,
      barcode: null,
      symbol: null,
      code: null,
      gstin: null,
      pan: null,
      parentId: r.parent_id,
      parentName: r.parent_name,
    }));
  }

  if (entity === "godown") {
    const rows = await tx.execute<{
      id: string;
      name: string;
      code: string | null;
      alias: string | null;
      parent_id: string | null;
      parent_name: string | null;
    }>(sql`
      SELECT g.id::text, g.name, g.code, g.alias, g.parent_id::text, p.name AS parent_name
      FROM godown g
      LEFT JOIN godown p ON p.id = g.parent_id AND p.company_id = g.company_id
      WHERE g.company_id = ${companyId}::uuid AND COALESCE(g.is_active, true) = true
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sku: null,
      alias: r.alias,
      barcode: null,
      symbol: null,
      code: r.code,
      gstin: null,
      pan: null,
      parentId: r.parent_id,
      parentName: r.parent_name,
    }));
  }

  if (entity === "party" || entity === "ledger") {
    const partyFilter = entity === "party" ? sql`AND is_party = true` : sql``;
    const rows = await tx.execute<{
      id: string;
      name: string;
      code: string | null;
      gstin: string | null;
      pan: string | null;
    }>(sql`
      SELECT id::text, name, code, gstin, pan
      FROM account
      WHERE company_id = ${companyId}::uuid AND is_archived = false
        ${partyFilter}
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sku: null,
      alias: null,
      barcode: null,
      symbol: null,
      code: r.code,
      gstin: r.gstin,
      pan: r.pan,
      parentId: null,
      parentName: null,
    }));
  }

  if (entity === "cost_centre") {
    const rows = await tx.execute<{
      id: string;
      name: string;
      code: string | null;
      parent_id: string | null;
      parent_name: string | null;
    }>(sql`
      SELECT c.id::text, c.name, c.code, c.parent_id::text, p.name AS parent_name
      FROM cost_centre c
      LEFT JOIN cost_centre p ON p.id = c.parent_id AND p.company_id = c.company_id
      WHERE c.company_id = ${companyId}::uuid AND c.status = 'active'
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sku: null,
      alias: null,
      barcode: null,
      symbol: null,
      code: r.code,
      gstin: null,
      pan: null,
      parentId: r.parent_id,
      parentName: r.parent_name,
    }));
  }

  if (entity === "profit_centre") {
    const rows = await tx.execute<{
      id: string;
      name: string;
      code: string | null;
      parent_id: string | null;
      parent_name: string | null;
    }>(sql`
      SELECT c.id::text, c.name, c.code, c.parent_id::text, p.name AS parent_name
      FROM profit_centre c
      LEFT JOIN profit_centre p ON p.id = c.parent_id AND p.company_id = c.company_id
      WHERE c.company_id = ${companyId}::uuid AND c.status = 'active'
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sku: null,
      alias: null,
      barcode: null,
      symbol: null,
      code: r.code,
      gstin: null,
      pan: null,
      parentId: r.parent_id,
      parentName: r.parent_name,
    }));
  }

  return [];
}

export async function reviewImportDataset(
  scope: Pick<ReportScope, "companyId" | "userId">,
  params: {
    entityType: string;
    rows: ImportReviewInputRow[];
    companyHandle?: string | null;
  },
): Promise<ImportReviewResult> {
  const entity = mapMappableEntityToDuplicateEntity(params.entityType);
  const existingRecords = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    (tx) => loadExistingRecordsForEntity(tx, scope.companyId, entity),
  );
  return reviewImportRowsPure({
    entity,
    existingRecords,
    rows: params.rows,
    companyHandle: params.companyHandle,
  });
}

export async function revalidateImportRow(
  scope: Pick<ReportScope, "companyId" | "userId">,
  params: {
    entityType: string;
    row: ImportReviewInputRow;
    peerRows: Array<{ rowNumber: number; values: Record<string, string> }>;
    companyHandle?: string | null;
  },
): Promise<ImportReviewRowItem> {
  const entity = mapMappableEntityToDuplicateEntity(params.entityType);
  const existingRecords = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    (tx) => loadExistingRecordsForEntity(tx, scope.companyId, entity),
  );
  return revalidateImportRowPure({
    entity,
    existingRecords,
    row: params.row,
    peerRows: params.peerRows,
    companyHandle: params.companyHandle,
  });
}

// Re-export helpers cleanly if downstream callers normalize keys directly
export { normalizeIdentifierKey, normalizeMasterNameKey };
