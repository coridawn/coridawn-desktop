import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { ReportScope } from "@coridawn/contracts";
import { createDb, createSql, withTenantTx } from "@coridawn/db";
import {
  buildPriceMedianStats,
  detectRowAnomalies,
  type ImportAnomalyItem,
  type PriceMedianStats,
} from "./anomalies";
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
  phoneticSkeleton,
  tokenizeNormalized,
} from "./normalize";
import { scoreNameSimilarity } from "./similarity";
import type {
  DuplicateCandidate,
  DuplicateEntityType,
  DuplicateMatch,
  DuplicateTierClass,
} from "./types";

const pgClient = createSql();
type Tx = ReturnType<typeof createDb>;

export type ImportReviewBucket =
  | "ready"
  | "exact_duplicate_existing"
  | "duplicate_in_file"
  | "similar_existing"
  | "invalid";

export type ImportReviewTier = "READY" | DuplicateTierClass;

export type ImportRowResolutionAction =
  "create" | "skip" | "update_existing" | "create_anyway";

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
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  stateCode?: string | null;
  hsnSac?: string | null;
  category?: string | null;
  sellingPrice?: string | null;
  partyId?: string | null;
  voucherType?: string | null;
  voucherNumber?: string | null;
  supplierBillNo?: string | null;
  financialYear?: string | null;
  voucherDate?: string | null;
  totalAmount?: string | null;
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
  tier: ImportReviewTier;
  overridable: boolean;
  values: Record<string, string>;
  rawCells: string[];
  errors: string[];
  warnings: string[];
  anomalies: ImportAnomalyItem[];
  reasons: string[];
  matchedFields?: string[];
  differingFields?: string[];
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
  likelyDuplicates?: number;
  warningsAndAnomalies?: number;
  blocked?: number;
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
  reason?: string | null;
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
    case "vouchers":
      return "voucher";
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
  const gstin =
    (values["gstin"] ?? values["partyGstin"] ?? "").trim().toUpperCase() ||
    null;
  const pan = (values["pan"] ?? "").trim().toUpperCase() || null;
  const phone = (values["phone"] ?? values["mobile"] ?? "").trim() || null;
  const email = (values["email"] ?? "").trim() || null;
  const city = (values["city"] ?? "").trim() || null;
  const stateCode =
    (values["stateCode"] ?? values["state"] ?? "").trim() || null;
  const hsnSac = (values["hsnSac"] ?? values["hsn"] ?? "").trim() || null;
  const category =
    (values["stockGroup"] ?? values["category"] ?? "").trim() || null;
  const partyId = (values["partyId"] ?? "").trim() || null;
  const voucherType = (values["voucherType"] ?? "").trim() || null;
  const voucherNumber = (values["voucherNumber"] ?? "").trim() || null;
  const supplierBillNo =
    (values["supplierBillNo"] ?? values["referenceNo"] ?? "").trim() || null;
  const financialYear =
    (values["financialYear"] ?? values["fyKey"] ?? "").trim() || null;
  const voucherDate =
    (values["voucherDate"] ?? values["date"] ?? "").trim() || null;
  const totalAmount =
    (values["totalAmount"] ?? values["amount"] ?? "").trim() || null;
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
      phone,
      email,
      city,
      stateCode,
      hsnSac,
      category,
      partyId,
      voucherType,
      voucherNumber,
      supplierBillNo,
      financialYear,
      voucherDate,
      totalAmount,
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

function roundedAmountBucket(
  raw: string | number | null | undefined,
): string | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw)
    .replace(/[₹,\s]/g, "")
    .trim();
  if (!cleaned) return null;
  try {
    return new Decimal(cleaned)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      .toString();
  } catch {
    return null;
  }
}

export interface FastExistingIndex {
  entity: DuplicateEntityType | null;
  companyHandle?: string | null;
  records: ExistingImportEntityRecord[];
  hardMaps: Map<string, ExistingImportEntityRecord>;
  softKeyMaps: Map<string, ExistingImportEntityRecord[]>;
  partyBillMap: Map<string, ExistingImportEntityRecord>;
  partyAmountMap: Map<string, ExistingImportEntityRecord[]>;
  tokenPosting: Map<string, number[]>;
  gramPosting: Map<string, number[]>;
  phoneticPosting: Map<string, number[]>;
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
  const partyBillMap = new Map<string, ExistingImportEntityRecord>();
  const partyAmountMap = new Map<string, ExistingImportEntityRecord[]>();
  const tokenPosting = new Map<string, number[]>();
  const gramPosting = new Map<string, number[]>();
  const phoneticPosting = new Map<string, number[]>();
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
      partyBillMap,
      partyAmountMap,
      tokenPosting,
      gramPosting,
      phoneticPosting,
      parentNameById,
      maxTokenDocFreq: 20,
    };
  }

  const policy = getDuplicatePolicy(entity);
  const maxTokenDocFreq = Math.max(20, Math.floor(records.length * 0.05));

  for (let idx = 0; idx < records.length; idx += 1) {
    const r = records[idx]!;
    const resolvedParentLabel =
      r.parentName?.trim().toLowerCase() ||
      (r.parentId ? (parentNameById.get(r.parentId) ?? r.parentId) : "root");
    const scopePart =
      policy.scope === "parent" ? resolvedParentLabel : "company";

    if (entity === "voucher") {
      const normVNo = normalizeVoucherBillKey(r.voucherNumber);
      const fy = (r.financialYear ?? "default").trim();
      const vType = (r.voucherType ?? "voucher").trim().toLowerCase();
      if (normVNo) {
        const k = `${vType}::${fy}::${normVNo}`;
        if (!hardMaps.has(k)) hardMaps.set(k, r);
      }
      const partyKey = r.partyId || normalizePartyLegalNameKey(r.name);
      const billKey = normalizeVoucherBillKey(r.supplierBillNo);
      if (partyKey && billKey) {
        const pk = `${partyKey}::${billKey}::${fy}`;
        if (!partyBillMap.has(pk)) partyBillMap.set(pk, r);
      }
      const amtKey = roundedAmountBucket(r.totalAmount);
      if (partyKey && amtKey) {
        const ak = `${partyKey}::${amtKey}`;
        const list = partyAmountMap.get(ak) ?? [];
        list.push(r);
        partyAmountMap.set(ak, list);
      }
      continue;
    }

    for (const hk of policy.hardKeys) {
      const rawVal = r[hk.field as keyof ExistingImportEntityRecord] as
        string | null | undefined;
      const norm = normalizeByMode(rawVal, hk.normalizer);
      if (!norm) continue;
      const key = `${hk.field === "name" ? scopePart : "company"}::${hk.field}::${norm}`;
      if (!hardMaps.has(key)) {
        hardMaps.set(key, r);
      }
    }

    for (const sk of policy.softKeys) {
      const rawVal = r[sk.field as keyof ExistingImportEntityRecord] as
        string | null | undefined;
      const norm = normalizeByMode(rawVal, sk.normalizer);
      if (!norm) continue;
      const key = `${sk.field}::${norm}`;
      const list = softKeyMaps.get(key) ?? [];
      list.push(r);
      softKeyMaps.set(key, list);
    }

    const normName =
      entity === "party" || entity === "ledger"
        ? normalizePartyComparisonKey(r.name)
        : normalizeMasterNameKey(r.name);
    if (normName) {
      const tokens = normName.split(" ").filter(Boolean);
      const seenTok = new Set<string>();
      for (const tok of tokens) {
        if (tok.length < 2 || seenTok.has(tok)) continue;
        seenTok.add(tok);
        const list = tokenPosting.get(tok);
        if (list) list.push(idx);
        else tokenPosting.set(tok, [idx]);
      }

      if (entity === "party" || entity === "ledger") {
        const skelTokens = phoneticSkeleton(r.name).split(" ").filter(Boolean);
        const seenSkel = new Set<string>();
        for (const st of skelTokens) {
          if (st.length < 2 || seenSkel.has(st)) continue;
          seenSkel.add(st);
          const list = phoneticPosting.get(st);
          if (list) list.push(idx);
          else phoneticPosting.set(st, [idx]);
        }
      }

      if (tokens.length <= 2) {
        const compact = normName.replace(/\s+/g, "");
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
    partyBillMap,
    partyAmountMap,
    tokenPosting,
    gramPosting,
    phoneticPosting,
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
    tierClass?: DuplicateTierClass;
    overridable?: boolean;
    score: number;
    reasons: string[];
    matchedFields?: string[];
    differingFields?: string[];
    isMultiBranch?: boolean;
  },
): DuplicateMatch {
  const policy = getDuplicatePolicy(entity);
  const tierClass =
    opts.tierClass ??
    (opts.severity === "hard"
      ? "HARD_BLOCK"
      : opts.score >= 0.88
        ? "LIKELY_DUPLICATE"
        : "ADVISORY_WARNING");
  return {
    id: rec.id,
    entity,
    label: rec.name,
    secondaryLabel:
      rec.sku ??
      rec.symbol ??
      rec.code ??
      rec.gstin ??
      rec.phone ??
      rec.voucherNumber ??
      rec.alias ??
      null,
    field: opts.field,
    severity: opts.severity,
    tier: opts.tier,
    tierClass,
    overridable: opts.overridable ?? tierClass !== "HARD_BLOCK",
    score: opts.score,
    reasons: opts.reasons,
    matchedFields: opts.matchedFields,
    differingFields: opts.differingFields,
    isMultiBranch: opts.isMultiBranch,
    href: policy.buildHref(rec.id, companyHandle),
  };
}

function buildImportRowDiff(
  candidate: DuplicateCandidate,
  rec: ExistingImportEntityRecord,
  baseMatched: string[],
  baseDiffering: string[],
): { matchedFields: string[]; differingFields: string[] } {
  const matched = new Set(baseMatched);
  const differing = new Set(baseDiffering);

  const cGstin = normalizeGstinInfo(candidate.gstin);
  const rGstin = normalizeGstinInfo(rec.gstin);
  if (cGstin && rGstin) {
    if (cGstin.gstin === rGstin.gstin) matched.add(`GSTIN: ${rGstin.gstin}`);
    else differing.add(`GSTIN: ${cGstin.gstin} vs ${rGstin.gstin}`);
  }
  const cPhone = normalizePhoneKey(candidate.phone);
  const rPhone = normalizePhoneKey(rec.phone);
  if (cPhone && rPhone) {
    if (cPhone === rPhone) matched.add(`Phone: ${rPhone}`);
    else differing.add(`Phone: ${cPhone} vs ${rPhone}`);
  }
  const cEmail = normalizeEmailKey(candidate.email);
  const rEmail = normalizeEmailKey(rec.email);
  if (cEmail && rEmail) {
    if (cEmail === rEmail) matched.add(`Email: ${rEmail}`);
    else differing.add(`Email: ${cEmail} vs ${rEmail}`);
  }
  const cSku = normalizeIdentifierKey(candidate.sku);
  const rSku = normalizeIdentifierKey(rec.sku);
  if (cSku && rSku && cSku !== rSku) {
    differing.add(`SKU: ${cSku} vs ${rSku}`);
  }
  return {
    matchedFields: Array.from(matched),
    differingFields: Array.from(differing),
  };
}

function anomalyEntityKind(
  entity: DuplicateEntityType | null,
): "party" | "stock_item" | "voucher" | "ledger" | "other" {
  if (entity === "party") return "party";
  if (entity === "stock_item") return "stock_item";
  if (entity === "voucher") return "voucher";
  if (entity === "ledger") return "ledger";
  return "other";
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

function isSystemKeyField(field: string): boolean {
  return (
    field === "sku" ||
    field === "barcode" ||
    field === "symbol" ||
    field === "voucherNumber"
  );
}

function classifySingleCandidate(
  index: FastExistingIndex,
  values: Record<string, string>,
  rowNumber: number,
  errors: string[],
  warnings: string[],
  fileHardKeys: Map<string, { firstRowNumber: number; firstLabel: string }>,
  recordInFile: boolean,
  medianStats?: PriceMedianStats,
  anomalyOpts?: {
    financialYearStart?: string | null;
    financialYearEnd?: string | null;
    isLockedPeriod?: boolean;
    allowNegativeStock?: boolean;
    referenceNow?: Date;
  },
): {
  bucket: ImportReviewBucket;
  tier: ImportReviewTier;
  overridable: boolean;
  anomalies: ImportAnomalyItem[];
  matches: DuplicateMatch[];
  reasons: string[];
  matchedFields: string[];
  differingFields: string[];
  duplicateInFileOfRowNumber: number | null;
  defaultResolution: ImportRowResolutionAction;
  allowedResolutions: ImportRowResolutionAction[];
} {
  const entity = index.entity;
  const anomalies = detectRowAnomalies({
    entityKind: anomalyEntityKind(entity),
    values,
    medianStats,
    financialYearStart: anomalyOpts?.financialYearStart,
    financialYearEnd: anomalyOpts?.financialYearEnd,
    isLockedPeriod: anomalyOpts?.isLockedPeriod,
    allowNegativeStock: anomalyOpts?.allowNegativeStock,
    referenceNow: anomalyOpts?.referenceNow,
  });

  const blockingAnomalies = anomalies.filter((a) => a.tier === "HARD_BLOCK");
  const warningAnomalies = anomalies.filter(
    (a) => a.tier === "ADVISORY_WARNING",
  );
  const warningMessages = [
    ...warnings,
    ...warningAnomalies.map((a) => a.message),
  ];

  if (errors.length > 0 || blockingAnomalies.length > 0) {
    return {
      bucket: "invalid",
      tier: "HARD_BLOCK",
      overridable: false,
      anomalies,
      matches: [],
      reasons: [...errors, ...blockingAnomalies.map((a) => a.message)],
      matchedFields: [],
      differingFields: [],
      duplicateInFileOfRowNumber: null,
      defaultResolution: "skip",
      allowedResolutions: ["skip"],
    };
  }

  if (!entity) {
    if (warningMessages.length > 0) {
      return {
        bucket: "ready",
        tier: "ADVISORY_WARNING",
        overridable: true,
        anomalies,
        matches: [],
        reasons: warningMessages,
        matchedFields: [],
        differingFields: [],
        duplicateInFileOfRowNumber: null,
        defaultResolution: "create_anyway",
        allowedResolutions: ["create_anyway", "skip"],
      };
    }
    return {
      bucket: "ready",
      tier: "READY",
      overridable: true,
      anomalies,
      matches: [],
      reasons: [],
      matchedFields: [],
      differingFields: [],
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
  const candGstin =
    entity === "party" ? normalizeGstinInfo(candidate.gstin) : null;

  // Special Voucher Handling (FY+Type+Number hard block; vendor bill & double-entry overridable LIKELY_DUPLICATE)
  if (entity === "voucher") {
    const fy = (candidate.financialYear ?? "default").trim();
    const vType = (candidate.voucherType ?? "voucher").trim().toLowerCase();
    const normVNo = normalizeVoucherBillKey(candidate.voucherNumber);
    if (normVNo) {
      const dbHit = index.hardMaps.get(`${vType}::${fy}::${normVNo}`);
      if (dbHit) {
        return {
          bucket: "exact_duplicate_existing",
          tier: "HARD_BLOCK",
          overridable: false,
          anomalies,
          matches: [
            toDuplicateMatch(entity, dbHit, index.companyHandle, {
              field: "voucherNumber",
              severity: "hard",
              tier: "exact",
              tierClass: "HARD_BLOCK",
              overridable: false,
              score: 1,
              reasons: [
                `Voucher #${dbHit.voucherNumber ?? normVNo} already exists in FY`,
              ],
              matchedFields: [`Voucher #: ${normVNo}`],
            }),
          ],
          reasons: [
            `Voucher #${dbHit.voucherNumber ?? normVNo} already exists in FY`,
          ],
          matchedFields: [`Voucher #: ${normVNo}`],
          differingFields: [],
          duplicateInFileOfRowNumber: null,
          defaultResolution: "skip",
          allowedResolutions: ["skip"],
        };
      }
      const fileVKey = `voucher::${vType}::${fy}::${normVNo}`;
      const priorV = fileHardKeys.get(fileVKey);
      if (priorV && priorV.firstRowNumber !== rowNumber) {
        return {
          bucket: "duplicate_in_file",
          tier: "HARD_BLOCK",
          overridable: false,
          anomalies,
          matches: [],
          reasons: [
            `Duplicate voucher number with row ${priorV.firstRowNumber} in this file`,
          ],
          matchedFields: [`Voucher #: ${normVNo}`],
          differingFields: [],
          duplicateInFileOfRowNumber: priorV.firstRowNumber,
          defaultResolution: "skip",
          allowedResolutions: ["skip"],
        };
      }
      if (recordInFile) {
        fileHardKeys.set(fileVKey, {
          firstRowNumber: rowNumber,
          firstLabel: candidate.voucherNumber ?? `Row ${rowNumber}`,
        });
      }
    }

    const partyKey =
      candidate.partyId || normalizePartyLegalNameKey(candidate.name);
    const normBill = normalizeVoucherBillKey(candidate.supplierBillNo);
    if (partyKey && normBill) {
      const billKey = `${partyKey}::${normBill}::${fy}`;
      const existingBill = index.partyBillMap.get(billKey);
      if (existingBill) {
        const m = toDuplicateMatch(entity, existingBill, index.companyHandle, {
          field: "supplierBillNo",
          severity: "soft",
          tier: "exact",
          tierClass: "LIKELY_DUPLICATE",
          overridable: true,
          score: 0.96,
          reasons: [
            `Supplier bill #${existingBill.supplierBillNo ?? normBill} already recorded for this party`,
            ...warningMessages,
          ],
          matchedFields: [
            `Party: ${candidate.name ?? partyKey}`,
            `Bill #: ${normBill}`,
          ],
        });
        return {
          bucket: "exact_duplicate_existing",
          tier: "LIKELY_DUPLICATE",
          overridable: true,
          anomalies,
          matches: [m],
          reasons: m.reasons,
          matchedFields: m.matchedFields ?? [],
          differingFields: [],
          duplicateInFileOfRowNumber: null,
          defaultResolution: "skip",
          allowedResolutions: ["skip", "create_anyway"],
        };
      }
      const fileBillKey = `partyBill::${billKey}`;
      const priorBill = fileHardKeys.get(fileBillKey);
      if (priorBill && priorBill.firstRowNumber !== rowNumber) {
        return {
          bucket: "duplicate_in_file",
          tier: "LIKELY_DUPLICATE",
          overridable: true,
          anomalies,
          matches: [],
          reasons: [
            `Duplicate supplier bill #${normBill} with row ${priorBill.firstRowNumber} for this party`,
            ...warningMessages,
          ],
          matchedFields: [
            `Party: ${candidate.name ?? partyKey}`,
            `Bill #: ${normBill}`,
          ],
          differingFields: [],
          duplicateInFileOfRowNumber: priorBill.firstRowNumber,
          defaultResolution: "skip",
          allowedResolutions: ["skip", "create_anyway"],
        };
      }
      if (recordInFile) {
        fileHardKeys.set(fileBillKey, {
          firstRowNumber: rowNumber,
          firstLabel: candidate.supplierBillNo ?? `Row ${rowNumber}`,
        });
      }
    }

    const amtBucket = roundedAmountBucket(candidate.totalAmount);
    if (partyKey && amtBucket && candidate.totalAmount) {
      const hits = index.partyAmountMap.get(`${partyKey}::${amtBucket}`) ?? [];
      for (const h of hits) {
        const dayDiff = daysBetweenIsoDates(
          candidate.voucherDate,
          h.voucherDate,
        );
        if (dayDiff === null || dayDiff <= 3) {
          const amtA = new Decimal(
            String(candidate.totalAmount).replace(/[₹,\s]/g, ""),
          );
          const amtB = new Decimal(
            String(h.totalAmount ?? "0").replace(/[₹,\s]/g, ""),
          );
          if (amtA.minus(amtB).abs().lte(new Decimal("1.00"))) {
            const m = toDuplicateMatch(entity, h, index.companyHandle, {
              field: "totalAmount",
              severity: "soft",
              tier: "high_similarity",
              tierClass: "LIKELY_DUPLICATE",
              overridable: true,
              score: 0.9,
              reasons: [
                `Possible double entry: identical ₹${amtB.toFixed(2)} bill for this party within ${dayDiff ?? 3} days`,
                ...warningMessages,
              ],
              matchedFields: [
                `Party: ${h.name}`,
                `Amount: ₹${amtB.toFixed(2)}`,
              ],
            });
            return {
              bucket: "similar_existing",
              tier: "LIKELY_DUPLICATE",
              overridable: true,
              anomalies,
              matches: [m],
              reasons: m.reasons,
              matchedFields: m.matchedFields ?? [],
              differingFields: [],
              duplicateInFileOfRowNumber: null,
              defaultResolution: "skip",
              allowedResolutions: ["skip", "create_anyway"],
            };
          }
        }
      }
    }

    if (warningMessages.length > 0) {
      return {
        bucket: "ready",
        tier: "ADVISORY_WARNING",
        overridable: true,
        anomalies,
        matches: [],
        reasons: warningMessages,
        matchedFields: [],
        differingFields: [],
        duplicateInFileOfRowNumber: null,
        defaultResolution: "create_anyway",
        allowedResolutions: ["create_anyway", "skip"],
      };
    }

    return {
      bucket: "ready",
      tier: "READY",
      overridable: true,
      anomalies,
      matches: [],
      reasons: [],
      matchedFields: [],
      differingFields: [],
      duplicateInFileOfRowNumber: null,
      defaultResolution: "create",
      allowedResolutions: ["create", "skip"],
    };
  }

  // 1. Key check vs DB (O(1)) & 2. Precompute normalized hard keys once
  const precomputedHardKeys: Array<{ key: string; field: string }> = [];
  for (const hk of policy.hardKeys) {
    const rawVal = candidate[hk.field as keyof DuplicateCandidate] as
      string | null | undefined;
    const norm = normalizeByMode(rawVal, hk.normalizer);
    if (!norm) continue;
    precomputedHardKeys.push({
      key: `${hk.field === "name" ? scopePart : "company"}::${hk.field}::${norm}`,
      field: String(hk.field),
    });
  }

  for (const ck of precomputedHardKeys) {
    const existing = index.hardMaps.get(ck.key);
    if (existing) {
      const existingGstin =
        entity === "party" ? normalizeGstinInfo(existing.gstin) : null;
      const isMultiBranch = Boolean(
        entity === "party" &&
        ck.field === "name" &&
        candGstin?.valid &&
        existingGstin?.valid &&
        candGstin.gstin !== existingGstin.gstin,
      );

      if (isMultiBranch) {
        const diff = buildImportRowDiff(
          candidate,
          existing,
          [`Legal name: ${existing.name}`],
          [`GSTIN: ${candGstin!.gstin} vs ${existingGstin!.gstin}`],
        );
        const branchMatch = toDuplicateMatch(
          entity,
          existing,
          index.companyHandle,
          {
            field: "gstin",
            severity: "soft",
            tier: "high_similarity",
            tierClass: "ADVISORY_WARNING",
            overridable: true,
            isMultiBranch: true,
            score: 0.78,
            reasons: [
              "Same legal entity — different GST branch",
              ...warningMessages,
            ],
            ...diff,
          },
        );
        return {
          bucket: "similar_existing",
          tier: "ADVISORY_WARNING",
          overridable: true,
          anomalies,
          matches: [branchMatch],
          reasons: branchMatch.reasons,
          matchedFields: diff.matchedFields,
          differingFields: diff.differingFields,
          duplicateInFileOfRowNumber: null,
          defaultResolution: "create_anyway",
          allowedResolutions: ["skip", "create_anyway"],
        };
      }

      const systemKey = isSystemKeyField(ck.field);
      const diff = buildImportRowDiff(
        candidate,
        existing,
        [`${ck.field}: ${existing.name}`],
        [],
      );
      const exactMatch = toDuplicateMatch(
        entity,
        existing,
        index.companyHandle,
        {
          field: ck.field,
          severity: systemKey ? "hard" : "soft",
          tier: "exact",
          tierClass: systemKey ? "HARD_BLOCK" : "LIKELY_DUPLICATE",
          overridable: !systemKey,
          score: 1,
          reasons: [`Matches existing ${ck.field} "${existing.name}"`],
          ...diff,
        },
      );

      return {
        bucket: "exact_duplicate_existing",
        tier: systemKey ? "HARD_BLOCK" : "LIKELY_DUPLICATE",
        overridable: !systemKey,
        anomalies,
        matches: [exactMatch],
        reasons: [
          `Matches existing ${ck.field} "${existing.name}"`,
          ...warningMessages,
        ],
        matchedFields: diff.matchedFields,
        differingFields: diff.differingFields,
        duplicateInFileOfRowNumber: null,
        defaultResolution: "skip",
        allowedResolutions: systemKey
          ? ["skip", "update_existing"]
          : ["skip", "update_existing", "create_anyway"],
      };
    }
  }

  // 2. Collision with earlier row in uploaded file (O(1))
  const candidateKeys = precomputedHardKeys;

  for (const ck of candidateKeys) {
    const prior = fileHardKeys.get(ck.key);
    if (prior && prior.firstRowNumber !== rowNumber) {
      const systemKey = isSystemKeyField(ck.field);
      return {
        bucket: "duplicate_in_file",
        tier: systemKey ? "HARD_BLOCK" : "LIKELY_DUPLICATE",
        overridable: !systemKey,
        anomalies,
        matches: [],
        reasons: [
          `Duplicate ${ck.field} with row ${prior.firstRowNumber} (${prior.firstLabel}) in this file`,
          ...warningMessages,
        ],
        matchedFields: [`Row ${prior.firstRowNumber}: ${prior.firstLabel}`],
        differingFields: [],
        duplicateInFileOfRowNumber: prior.firstRowNumber,
        defaultResolution: "skip",
        allowedResolutions: systemKey ? ["skip"] : ["skip", "create_anyway"],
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

  // 3. Soft exact keys + Phonetic / Token / Trigram Inverted-Index blocking (cap 25 candidates)
  const softMatches: DuplicateMatch[] = [];
  const seenSoftIds = new Set<string>();

  for (const sk of policy.softKeys) {
    const rawVal = candidate[sk.field as keyof DuplicateCandidate] as
      string | null | undefined;
    const norm = normalizeByMode(rawVal, sk.normalizer);
    if (!norm) continue;
    const hits = index.softKeyMaps.get(`${String(sk.field)}::${norm}`) ?? [];
    for (const existing of hits.slice(0, 3)) {
      if (seenSoftIds.has(existing.id)) continue;
      seenSoftIds.add(existing.id);

      const existingGstin =
        entity === "party" ? normalizeGstinInfo(existing.gstin) : null;
      const isMultiBranch = Boolean(
        entity === "party" &&
        candGstin?.valid &&
        existingGstin?.valid &&
        candGstin.gstin !== existingGstin.gstin,
      );
      const diff = buildImportRowDiff(
        candidate,
        existing,
        [`${sk.label}: ${norm}`],
        isMultiBranch
          ? [`GSTIN: ${candGstin!.gstin} vs ${existingGstin!.gstin}`]
          : [],
      );
      softMatches.push(
        toDuplicateMatch(entity, existing, index.companyHandle, {
          field: String(sk.field),
          severity: "soft",
          tier: isMultiBranch ? "high_similarity" : "exact",
          tierClass: isMultiBranch ? "ADVISORY_WARNING" : "LIKELY_DUPLICATE",
          overridable: true,
          isMultiBranch,
          score: isMultiBranch ? 0.78 : 0.94,
          reasons: isMultiBranch
            ? ["Same legal entity — different GST branch"]
            : [
                `Shares ${String(sk.field).toUpperCase()} with existing ${existing.name}`,
              ],
          ...diff,
        }),
      );
    }
  }

  const candName = candidate.name?.trim();
  if (candName && candName.length >= 2 && index.records.length > 0) {
    const normCand =
      entity === "party" || entity === "ledger"
        ? normalizePartyComparisonKey(candName)
        : normalizeMasterNameKey(candName);
    const tokens = tokenizeNormalized(normCand).filter((t) => t.length >= 2);
    const candidateIdxCounts = new Map<number, number>();

    const rankedTokens = tokens
      .map((t) => ({ t, docs: index.tokenPosting.get(t) }))
      .filter((x): x is { t: string; docs: number[] } =>
        Boolean(
          x.docs && x.docs.length > 0 && x.docs.length <= index.maxTokenDocFreq,
        ),
      )
      .sort((a, b) => a.docs.length - b.docs.length)
      .slice(0, 4);

    for (const rt of rankedTokens) {
      for (let i = 0; i < rt.docs.length && i < 60; i += 1) {
        const docIdx = rt.docs[i]!;
        candidateIdxCounts.set(
          docIdx,
          (candidateIdxCounts.get(docIdx) ?? 0) + 2,
        );
      }
    }

    // Phonetic bucket for Indian transliteration & near-spellings
    const skelTokens = phoneticSkeleton(candName)
      .split(" ")
      .filter((s) => s.length >= 2);
    for (const st of skelTokens.slice(0, 4)) {
      const pDocs = index.phoneticPosting.get(st);
      if (!pDocs || pDocs.length > index.maxTokenDocFreq) continue;
      for (let i = 0; i < pDocs.length && i < 40; i += 1) {
        const docIdx = pDocs[i]!;
        candidateIdxCounts.set(
          docIdx,
          (candidateIdxCounts.get(docIdx) ?? 0) + 1,
        );
      }
    }

    if (candidateIdxCounts.size === 0 && tokens.length <= 2) {
      const compact = normalizeCompactKey(normCand);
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
        .slice(0, 25)
        .map(([id]) => id);

      const candCompact = normalizeCompactKey(candName);
      for (const docIdx of topDocIds) {
        const rec = index.records[docIdx]!;
        if (seenSoftIds.has(rec.id)) continue;
        const recCompact = normalizeCompactKey(rec.name);
        if (
          candCompact &&
          recCompact &&
          candCompact.length >= 4 &&
          candCompact === recCompact &&
          policy.scope === "company"
        ) {
          const diff = buildImportRowDiff(
            candidate,
            rec,
            [`Name: ${rec.name}`],
            [],
          );
          return {
            bucket: "exact_duplicate_existing",
            tier: "LIKELY_DUPLICATE",
            overridable: true,
            anomalies,
            matches: [
              toDuplicateMatch(entity, rec, index.companyHandle, {
                field: "name",
                severity: "soft",
                tier: "compact",
                tierClass: "LIKELY_DUPLICATE",
                overridable: true,
                score: 0.98,
                reasons: [
                  `Compact normalized match with existing "${rec.name}"`,
                ],
                ...diff,
              }),
            ],
            reasons: [
              `Compact normalized match with existing "${rec.name}"`,
              ...warningMessages,
            ],
            matchedFields: diff.matchedFields,
            differingFields: diff.differingFields,
            duplicateInFileOfRowNumber: null,
            defaultResolution: "skip",
            allowedResolutions: ["skip", "update_existing", "create_anyway"],
          };
        }

        const sim = scoreNameSimilarity(candName, rec.name, { entity });
        if (
          !sim.hasAttributeConflict &&
          !sim.isVariantOnly &&
          sim.score >= policy.softNameThreshold
        ) {
          seenSoftIds.add(rec.id);
          const recGstin =
            entity === "party" ? normalizeGstinInfo(rec.gstin) : null;
          const isMultiBranch = Boolean(
            entity === "party" &&
            candGstin?.valid &&
            recGstin?.valid &&
            candGstin.gstin !== recGstin.gstin,
          );
          const finalScore = isMultiBranch
            ? Math.min(sim.score, 0.78)
            : sim.score;
          const tierClass: DuplicateTierClass = isMultiBranch
            ? "ADVISORY_WARNING"
            : finalScore >= 0.88
              ? "LIKELY_DUPLICATE"
              : "ADVISORY_WARNING";
          const diff = buildImportRowDiff(
            candidate,
            rec,
            [`Similar name (${Math.round(finalScore * 100)}%)`],
            sim.differingFields,
          );
          softMatches.push(
            toDuplicateMatch(entity, rec, index.companyHandle, {
              field: "name",
              severity: "soft",
              tier: finalScore >= 0.95 ? "compact" : "high_similarity",
              tierClass,
              overridable: true,
              isMultiBranch,
              score: finalScore,
              reasons: isMultiBranch
                ? ["Same legal entity — different GST branch"]
                : sim.reasons,
              ...diff,
            }),
          );
        }
      }
    }
  }

  if (softMatches.length > 0) {
    softMatches.sort((a, b) => b.score - a.score);
    const trimmed = softMatches.slice(0, 3);
    const topMatch = trimmed[0]!;
    const tierClass: DuplicateTierClass =
      topMatch.tierClass ??
      (topMatch.score >= 0.88 ? "LIKELY_DUPLICATE" : "ADVISORY_WARNING");
    return {
      bucket: "similar_existing",
      tier: tierClass,
      overridable: true,
      anomalies,
      matches: trimmed,
      reasons: Array.from(new Set([...topMatch.reasons, ...warningMessages])),
      matchedFields: topMatch.matchedFields ?? [],
      differingFields: topMatch.differingFields ?? [],
      duplicateInFileOfRowNumber: null,
      defaultResolution:
        tierClass === "ADVISORY_WARNING" ? "create_anyway" : "skip",
      allowedResolutions: ["skip", "create_anyway"],
    };
  }

  if (warningMessages.length > 0) {
    return {
      bucket: "ready",
      tier: "ADVISORY_WARNING",
      overridable: true,
      anomalies,
      matches: [],
      reasons: warningMessages,
      matchedFields: [],
      differingFields: [],
      duplicateInFileOfRowNumber: null,
      defaultResolution: "create_anyway",
      allowedResolutions: ["create_anyway", "skip"],
    };
  }

  return {
    bucket: "ready",
    tier: "READY",
    overridable: true,
    anomalies,
    matches: [],
    reasons: [],
    matchedFields: [],
    differingFields: [],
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
  financialYearStart?: string | null;
  financialYearEnd?: string | null;
  isLockedPeriod?: boolean;
  allowNegativeStock?: boolean;
  referenceNow?: Date;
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

  const medianStats =
    params.entity === "stock_item"
      ? buildPriceMedianStats([
          ...params.existingRecords.map((r) => ({
            category: r.category,
            price: r.sellingPrice,
          })),
          ...params.rows.map((r) => ({
            category: r.values["stockGroup"] ?? r.values["category"],
            price:
              r.values["sellingPrice"] ??
              r.values["standardSellingPrice"] ??
              r.values["purchasePrice"] ??
              r.values["standardCost"],
          })),
        ])
      : undefined;

  const counts: ImportReviewSummaryCounts = {
    total: params.rows.length,
    ready: 0,
    exact_duplicate_existing: 0,
    duplicate_in_file: 0,
    similar_existing: 0,
    invalid: 0,
    needingAttention: 0,
    likelyDuplicates: 0,
    warningsAndAnomalies: 0,
    blocked: 0,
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
      medianStats,
      {
        financialYearStart: params.financialYearStart,
        financialYearEnd: params.financialYearEnd,
        isLockedPeriod: params.isLockedPeriod,
        allowNegativeStock: params.allowNegativeStock,
        referenceNow: params.referenceNow,
      },
    );
    counts[classified.bucket] += 1;
    if (classified.tier !== "READY") {
      counts.needingAttention += 1;
    }
    if (classified.tier === "HARD_BLOCK") {
      counts.blocked = (counts.blocked ?? 0) + 1;
    } else if (classified.tier === "LIKELY_DUPLICATE") {
      counts.likelyDuplicates = (counts.likelyDuplicates ?? 0) + 1;
    } else if (classified.tier === "ADVISORY_WARNING") {
      counts.warningsAndAnomalies = (counts.warningsAndAnomalies ?? 0) + 1;
    }

    reviewedRows[i] = {
      rowIndex: r.rowIndex,
      rowNumber: r.rowNumber,
      bucket: classified.bucket,
      tier: classified.tier,
      overridable: classified.overridable,
      values: r.values,
      rawCells: r.rawCells,
      errors: r.errors,
      warnings: Array.from(
        new Set([
          ...(r.warnings ?? []),
          ...classified.anomalies
            .filter((a) => a.tier === "ADVISORY_WARNING")
            .map((a) => a.message),
        ]),
      ),
      anomalies: classified.anomalies,
      reasons: classified.reasons,
      matchedFields: classified.matchedFields,
      differingFields: classified.differingFields,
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
  financialYearStart?: string | null;
  financialYearEnd?: string | null;
  isLockedPeriod?: boolean;
  allowNegativeStock?: boolean;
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
      const scopePart =
        policy.scope === "parent" ? parentScopeLabel : "company";
      const label = candidate.name ?? candidate.sku ?? `Row ${peer.rowNumber}`;
      for (const hk of policy.hardKeys) {
        const rawVal = candidate[hk.field as keyof DuplicateCandidate] as
          string | null | undefined;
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

  const medianStats =
    params.entity === "stock_item"
      ? buildPriceMedianStats([
          ...params.existingRecords.map((r) => ({
            category: r.category,
            price: r.sellingPrice,
          })),
          ...params.peerRows.map((p) => ({
            category: p.values["stockGroup"] ?? p.values["category"],
            price:
              p.values["sellingPrice"] ??
              p.values["standardSellingPrice"] ??
              p.values["purchasePrice"] ??
              p.values["standardCost"],
          })),
        ])
      : undefined;

  const classified = classifySingleCandidate(
    index,
    params.row.values,
    params.row.rowNumber,
    params.row.errors,
    params.row.warnings ?? [],
    fileHardKeys,
    false,
    medianStats,
    {
      financialYearStart: params.financialYearStart,
      financialYearEnd: params.financialYearEnd,
      isLockedPeriod: params.isLockedPeriod,
      allowNegativeStock: params.allowNegativeStock,
    },
  );

  return {
    rowIndex: params.row.rowIndex,
    rowNumber: params.row.rowNumber,
    bucket: classified.bucket,
    tier: classified.tier,
    overridable: classified.overridable,
    values: params.row.values,
    rawCells: params.row.rawCells,
    errors: params.row.errors,
    warnings: Array.from(
      new Set([
        ...(params.row.warnings ?? []),
        ...classified.anomalies
          .filter((a) => a.tier === "ADVISORY_WARNING")
          .map((a) => a.message),
      ]),
    ),
    anomalies: classified.anomalies,
    reasons: classified.reasons,
    matchedFields: classified.matchedFields,
    differingFields: classified.differingFields,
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
      hsn_sac: string | null;
      stock_group_name: string | null;
      standard_selling_price: string | null;
    }>(sql`
      SELECT id::text, name, sku, alias, barcode, hsn_sac, stock_group_name,
             standard_selling_price::text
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
      hsnSac: r.hsn_sac,
      category: r.stock_group_name,
      sellingPrice: r.standard_selling_price,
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
      phone: string | null;
      email: string | null;
      city: string | null;
      state_code: string | null;
    }>(sql`
      SELECT id::text, name, code, gstin, pan, phone, email, city, state_code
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
      phone: r.phone,
      email: r.email,
      city: r.city,
      stateCode: r.state_code,
      parentId: null,
      parentName: null,
    }));
  }

  if (entity === "voucher") {
    const rows = await tx.execute<{
      id: string;
      party_name: string | null;
      party_gstin: string | null;
      voucher_type: string;
      voucher_number: string;
      reference_no: string | null;
      fy_key: string | null;
      voucher_date: string;
      total_amount: string;
    }>(sql`
      SELECT id::text, party_name, party_gstin, voucher_type, voucher_number,
             reference_no, fy_key, date::text AS voucher_date, total_amount::text
      FROM voucher
      WHERE company_id = ${companyId}::uuid AND COALESCE(is_cancelled, false) = false
    `);
    return rows.map((r) => ({
      id: r.id,
      name: r.party_name ?? r.voucher_number,
      sku: null,
      alias: null,
      barcode: null,
      symbol: null,
      code: null,
      gstin: r.party_gstin,
      pan: null,
      parentId: null,
      parentName: null,
      voucherType: r.voucher_type,
      voucherNumber: r.voucher_number,
      supplierBillNo: r.reference_no,
      financialYear: r.fy_key,
      voucherDate: r.voucher_date,
      totalAmount: r.total_amount,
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
