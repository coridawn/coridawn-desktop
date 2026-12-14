import { eq, sql } from "drizzle-orm";
import type { ReportScope } from "@coridawn/contracts";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import { validateGstin } from "@coridawn/tax";
import {
  applyRecommendedPatchSafe,
  evaluateRecommendedFields,
  type RecommendedEntityType,
  type RecommendedFieldContext,
  type RecommendedFieldEvaluation,
  type RecommendedImpact,
} from "@coridawn/validation";
import { createPartyService } from "../parties/index";
import { createStockMasters } from "../stock/index";
import { getHsnCandidates, reRankCandidates } from "../stock/hsn-suggestions";
import {
  extractPrimaryItemToken,
  getLearnedQuickFixOverrides,
  recordAdaptationSignalBackground,
} from "../ai/adaptation";

const pgClient = createSql();
const partyService = createPartyService();
const stockMasters = createStockMasters();

export type QuickFixRecordGroup = "company" | "party" | "item" | "voucher";
export type QuickFixProvenance = "rule" | "history" | "ai";

export interface QuickFixSuggestionDto {
  label: string;
  fields: Record<string, string | number | null>;
  displaySummary: string;
  provenance: QuickFixProvenance;
  confidence: number;
  reason: string;
  fieldLabels: Record<string, string>;
}

export interface QuickFixMissingFieldDto {
  field: string;
  label: string;
  hint: string;
  inputType: "text" | "number" | "select";
  impact: RecommendedImpact;
  options?: Array<{ value: string; label: string }>;
}

export interface QuickFixItemDto {
  id: string;
  group: QuickFixRecordGroup;
  entityType: RecommendedEntityType;
  recordId: string;
  recordTitle: string;
  recordSubtitle: string;
  href: string;
  canApplyInline: boolean;
  missingFields: QuickFixMissingFieldDto[];
  suggestion: QuickFixSuggestionDto | null;
  impact: RecommendedImpact;
}

export interface QuickFixGroupBucketDto {
  group: QuickFixRecordGroup;
  label: string;
  description: string;
  count: number;
  items: QuickFixItemDto[];
}

export interface HomeQuickFixSummaryDto {
  totalRecordsNeedingAttention: number;
  totalMissingFields: number;
  groups: QuickFixGroupBucketDto[];
}

export interface ApplyQuickFixInput {
  group: QuickFixRecordGroup;
  recordId: string;
  patch: Record<string, unknown>;
  isUndo?: boolean;
}

export interface ApplyQuickFixResult {
  appliedFields: string[];
  skippedUserFields: string[];
  undoPatch: Record<string, unknown>;
  updatedRecordTitle: string;
}

const GST_RATE_OPTIONS = [
  { value: "0", label: "0%" },
  { value: "5", label: "5%" },
  { value: "12", label: "12%" },
  { value: "18", label: "18%" },
  { value: "28", label: "28%" },
];

function mapSourceToProvenance(
  src: "deterministic" | "historical" | "ai" | undefined,
): QuickFixProvenance {
  if (src === "ai") return "ai";
  if (src === "historical") return "history";
  return "rule";
}

function buildCombinedSuggestion(
  ev: RecommendedFieldEvaluation,
  fallbackLabelMap: Record<string, string>,
): QuickFixSuggestionDto | null {
  const entries = ev.findings.filter((f) => f.suggestion);
  if (entries.length === 0) return null;

  const fields: Record<string, string | number | null> = {};
  const fieldLabels: Record<string, string> = {};
  const parts: string[] = [];
  let maxConfidence = 0;
  let primarySource: QuickFixProvenance = "rule";
  const reasons: string[] = [];

  for (const finding of entries) {
    const sug = finding.suggestion!;
    maxConfidence = Math.max(maxConfidence, sug.confidence);
    const prov = mapSourceToProvenance(sug.source);
    if (prov === "ai") primarySource = "ai";
    else if (prov === "history" && primarySource !== "ai") {
      primarySource = "history";
    }
    reasons.push(sug.reason);

    for (const [k, v] of Object.entries(sug.patch)) {
      if (
        v === undefined ||
        (typeof v !== "string" && typeof v !== "number" && v !== null)
      ) {
        continue;
      }
      if (!(k in fields)) {
        fields[k] = v;
        fieldLabels[k] = fallbackLabelMap[k] ?? finding.label;
      }
    }
    parts.push(`${finding.label}: ${sug.displayValue}`);
  }

  if (Object.keys(fields).length === 0) return null;

  return {
    label:
      entries.length === 1
        ? entries[0]!.suggestion!.label
        : `Auto-fill ${Object.keys(fields).length} fields`,
    fields,
    displaySummary: parts.slice(0, 3).join(" · "),
    provenance: primarySource,
    confidence: Number(maxConfidence.toFixed(2)),
    reason:
      reasons[0] ??
      "Derived automatically without overwriting existing values.",
    fieldLabels,
  };
}

function highestImpact(
  findings: RecommendedFieldEvaluation["findings"],
): RecommendedImpact {
  if (findings.some((f) => f.impact === "high")) return "high";
  if (findings.some((f) => f.impact === "medium")) return "medium";
  return "low";
}

function toMissingDtos(
  ev: RecommendedFieldEvaluation,
): QuickFixMissingFieldDto[] {
  return ev.findings.map((f) => ({
    field: f.field,
    label: f.label,
    hint: f.hint,
    inputType: f.inputType,
    impact: f.impact,
    ...(f.field === "gstRate" ? { options: GST_RATE_OPTIONS } : {}),
  }));
}

export interface LearnedQuickFixProvider {
  getLearnedOverridesForEntity?: (
    scope: ReportScope,
    entityType: RecommendedEntityType,
    record: Record<string, unknown>,
  ) => Promise<RecommendedFieldContext["learnedOverrides"]>;
}

/**
 * Computes tenant-scoped Home Quick-Fix candidates from Company Profile,
 * active Parties, active Stock Items, and recent Draft Vouchers.
 * Missing optional fields NEVER block saves/posts.
 */
export async function listHomeQuickFixes(
  scope: ReportScope,
  opts?: {
    maxItemsPerGroup?: number;
    learnedProvider?: LearnedQuickFixProvider;
  },
): Promise<HomeQuickFixSummaryDto> {
  const maxPerGroup = Math.min(Math.max(opts?.maxItemsPerGroup ?? 5, 1), 15);

  const [companyRows, partyRows, items, draftRows, historicalTermsRows] =
    await Promise.all([
      withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx
          .select({
            id: schema.company.id,
            legalName: schema.company.legalName,
            tradeName: schema.company.tradeName,
            gstin: schema.company.gstin,
            gstRegistrationType: schema.company.gstRegistrationType,
            pan: schema.company.pan,
            stateCode: schema.company.stateCode,
            phone: schema.company.phone,
            email: schema.company.email,
            address: schema.company.address,
            pincode: schema.company.pincode,
          })
          .from(schema.company)
          .where(eq(schema.company.id, scope.companyId))
          .limit(1),
      ),
      partyService.listParties(scope),
      stockMasters.listItems(scope),
      withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute<{
          id: string;
          voucher_type: string;
          voucher_number: string;
          date: string;
          reference_no: string | null;
          place_of_supply: string | null;
          party_account_id: string | null;
          party_name: string | null;
          party_gstin: string | null;
        }>(sql`
          SELECT v.id, v.voucher_type, v.voucher_number, v.date::text AS date,
                 v.reference_no, v.place_of_supply, v.party_name, v.party_gstin,
                 (
                   SELECT vl.account_id
                   FROM voucher_line vl
                   JOIN account a ON a.id = vl.account_id
                   WHERE vl.voucher_id = v.id AND a.is_party = true
                   LIMIT 1
                 ) AS party_account_id
          FROM voucher v
          WHERE v.company_id = ${scope.companyId}::uuid
            AND v.status = 'draft'
            AND v.is_cancelled = false
            AND (v.reference_no IS NULL OR v.reference_no = '' OR v.place_of_supply IS NULL OR v.place_of_supply = '')
          ORDER BY v.updated_at DESC
          LIMIT 15
        `),
      ),
      withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute<{
          party_account_id: string;
          avg_credit_days: number | null;
          last_date: string;
        }>(sql`
          SELECT vl.account_id AS party_account_id,
                 ROUND(AVG(COALESCE(v.credit_days, GREATEST(0, (v.due_date::date - v.date::date)))))::int AS avg_credit_days,
                 MAX(v.date)::text AS last_date
          FROM voucher v
          JOIN voucher_line vl ON vl.voucher_id = v.id
          JOIN account a ON a.id = vl.account_id
          WHERE v.company_id = ${scope.companyId}::uuid
            AND a.is_party = true
            AND v.status = 'posted'
            AND v.is_cancelled = false
            AND (v.credit_days IS NOT NULL OR v.due_date IS NOT NULL)
          GROUP BY vl.account_id
        `),
      ),
    ]);

  const historicalDaysByParty = new Map<string, number>();
  for (const row of historicalTermsRows) {
    if (
      row.party_account_id &&
      typeof row.avg_credit_days === "number" &&
      Number.isFinite(row.avg_credit_days) &&
      row.avg_credit_days > 0
    ) {
      historicalDaysByParty.set(row.party_account_id, row.avg_credit_days);
    }
  }

  const companyRow = companyRows[0];
  const companyStateCode = companyRow?.stateCode ?? null;

  // 1. Company profile group
  const companyItems: QuickFixItemDto[] = [];
  if (companyRow) {
    const companyRecord: Record<string, unknown> = {
      legalName: companyRow.legalName,
      gstin: companyRow.gstin,
      gstRegistrationType: companyRow.gstRegistrationType,
      stateCode: companyRow.stateCode,
      phone: companyRow.phone,
      email: companyRow.email,
      address: companyRow.address,
      pincode: companyRow.pincode,
    };
    const ev = evaluateRecommendedFields("company", companyRecord, {
      companyStateCode,
    });
    if (ev.missingCount > 0) {
      companyItems.push({
        id: `company:${companyRow.id}`,
        group: "company",
        entityType: "company",
        recordId: companyRow.id,
        recordTitle: companyRow.tradeName || companyRow.legalName,
        recordSubtitle: "Business profile",
        href: "/settings/business-profile",
        canApplyInline: true,
        missingFields: toMissingDtos(ev),
        suggestion: buildCombinedSuggestion(ev, {
          gstin: "Business GSTIN",
          stateCode: "Home state",
          phone: "Business phone",
          email: "Business email",
          address: "Registered address",
          pincode: "PIN code",
        }),
        impact: highestImpact(ev.findings),
      });
    }
  }

  // 2. Parties group
  const allPartiesNeedingFix: QuickFixItemDto[] = [];
  for (const p of partyRows.slice(0, 60)) {
    const record: Record<string, unknown> = {
      name: p.name,
      gstin: p.gstin,
      gstRegistrationType: p.gstRegistrationType ?? null,
      pan: p.pan,
      stateCode: p.stateCode,
      phone: p.phone,
      email: p.email,
      creditPeriodDays: p.creditPeriodDays,
    };
    const learnedOverrides = await (
      opts?.learnedProvider?.getLearnedOverridesForEntity ??
      getLearnedQuickFixOverrides
    )(scope, "party", { ...record, id: p.accountId, side: p.side }).catch(
      () => undefined,
    );
    const histDays = historicalDaysByParty.get(p.accountId);
    const ev = evaluateRecommendedFields("party", record, {
      companyStateCode,
      historicalDefaults:
        histDays !== undefined
          ? {
              creditPeriodDays: histDays,
              sourceLabel: `Matched average payment term (${histDays} days) from posted bills`,
            }
          : undefined,
      learnedOverrides,
    });
    if (ev.missingCount > 0) {
      allPartiesNeedingFix.push({
        id: `party:${p.accountId}`,
        group: "party",
        entityType: "party",
        recordId: p.accountId,
        recordTitle: p.name,
        recordSubtitle: p.side === "creditor" ? "Supplier" : "Customer",
        href: `/parties/${p.accountId}`,
        canApplyInline: true,
        missingFields: toMissingDtos(ev),
        suggestion: buildCombinedSuggestion(ev, {
          gstin: "GSTIN",
          stateCode: "State code",
          pan: "PAN",
          phone: "Phone number",
          email: "Email",
          creditPeriodDays: "Payment terms (days)",
        }),
        impact: highestImpact(ev.findings),
      });
    }
  }
  allPartiesNeedingFix.sort((a, b) => {
    const sugDiff =
      Number(Boolean(b.suggestion)) - Number(Boolean(a.suggestion));
    if (sugDiff !== 0) return sugDiff;
    return b.missingFields.length - a.missingFields.length;
  });

  // 3. Items group
  const allItemsNeedingFix: QuickFixItemDto[] = [];
  for (const it of items) {
    if (!it.isActive) continue;
    const record: Record<string, unknown> = {
      name: it.name,
      description: it.description,
      itemType: it.itemType ?? "stock",
      hsnSac: it.hsnSac,
      gstRate: it.gstRate,
      reorderLevel: it.reorderLevel,
      sellingPrice: it.sellingPrice,
    };
    const learnedOverrides = await (
      opts?.learnedProvider?.getLearnedOverridesForEntity ??
      getLearnedQuickFixOverrides
    )(scope, "item", {
      ...record,
      id: it.id,
    }).catch(() => undefined);
    const ev = evaluateRecommendedFields("item", record, { learnedOverrides });
    if (ev.missingCount > 0) {
      allItemsNeedingFix.push({
        id: `item:${it.id}`,
        group: "item",
        entityType: "item",
        recordId: it.id,
        recordTitle: it.name,
        recordSubtitle:
          it.itemType === "service" ? "Service item" : "Inventory item",
        href: `/items/${it.id}`,
        canApplyInline: true,
        missingFields: toMissingDtos(ev),
        suggestion: buildCombinedSuggestion(ev, {
          hsnSac: "HSN / SAC",
          gstRate: "GST %",
          reorderLevel: "Reorder level",
          sellingPrice: "Selling rate",
        }),
        impact: highestImpact(ev.findings),
      });
    }
  }
  allItemsNeedingFix.sort((a, b) => {
    const sugDiff =
      Number(Boolean(b.suggestion)) - Number(Boolean(a.suggestion));
    if (sugDiff !== 0) return sugDiff;
    return b.missingFields.length - a.missingFields.length;
  });

  // 4. Draft Vouchers group
  const partyById = new Map(partyRows.map((p) => [p.accountId, p]));
  const allDraftsNeedingFix: QuickFixItemDto[] = [];
  for (const d of draftRows) {
    const p = d.party_account_id ? partyById.get(d.party_account_id) : null;
    const ev = evaluateRecommendedFields(
      "voucher",
      {
        reference: d.reference_no,
        placeOfSupplyStateCode: d.place_of_supply,
      },
      {
        companyStateCode,
        partyStateCode: p?.stateCode ?? null,
        partyGstin: p?.gstin ?? d.party_gstin ?? null,
      },
    );
    if (ev.missingCount > 0) {
      allDraftsNeedingFix.push({
        id: `voucher:${d.id}`,
        group: "voucher",
        entityType: "voucher",
        recordId: d.id,
        recordTitle: `${d.voucher_number}${p ? ` · ${p.name}` : d.party_name ? ` · ${d.party_name}` : ""}`,
        recordSubtitle: `Draft ${d.voucher_type} · ${d.date}`,
        href: `/vouchers/${d.id}`,
        canApplyInline: true,
        missingFields: toMissingDtos(ev),
        suggestion: buildCombinedSuggestion(ev, {
          reference: "Reference / Bill #",
          placeOfSupplyStateCode: "Place of supply",
        }),
        impact: highestImpact(ev.findings),
      });
    }
  }

  const rawBuckets: QuickFixGroupBucketDto[] = [
    {
      group: "company",
      label: "Business profile",
      description:
        "Your company GSTIN, home state, and contact details on bills.",
      count: companyItems.length,
      items: companyItems.slice(0, maxPerGroup),
    },
    {
      group: "party",
      label: "Customers & Suppliers",
      description:
        "GSTIN, state, phone, email, and payment terms for reminders.",
      count: allPartiesNeedingFix.length,
      items: allPartiesNeedingFix.slice(0, maxPerGroup),
    },
    {
      group: "item",
      label: "Items & Services",
      description:
        "HSN/SAC codes, GST slabs, reorder alerts, and selling rates.",
      count: allItemsNeedingFix.length,
      items: allItemsNeedingFix.slice(0, maxPerGroup),
    },
    {
      group: "voucher",
      label: "Draft vouchers",
      description:
        "Optional references and Place of Supply on unposted drafts.",
      count: allDraftsNeedingFix.length,
      items: allDraftsNeedingFix.slice(0, maxPerGroup),
    },
  ];
  const buckets = rawBuckets.filter((g) => g.count > 0);

  const totalRecordsNeedingAttention =
    companyItems.length +
    allPartiesNeedingFix.length +
    allItemsNeedingFix.length +
    allDraftsNeedingFix.length;

  const totalMissingFields = [
    ...companyItems,
    ...allPartiesNeedingFix,
    ...allItemsNeedingFix,
    ...allDraftsNeedingFix,
  ].reduce((acc, item) => acc + item.missingFields.length, 0);

  return {
    totalRecordsNeedingAttention,
    totalMissingFields,
    groups: buckets,
  };
}

/**
 * Requests an AI-assisted suggestion for a specific record (Item HSN/GST or Party terms)
 * when deterministic lookup had no match, never touching already-filled fields.
 */
export async function suggestAiQuickFixForRecord(
  scope: ReportScope,
  input: {
    group: QuickFixRecordGroup;
    recordId: string;
  },
): Promise<QuickFixSuggestionDto | null> {
  if (input.group === "item") {
    const item = await stockMasters.getItem(scope, input.recordId);
    if (!item) return null;
    const hints = {
      unitHint: item.baseUnit ?? undefined,
      groupHint: item.stockGroupName ?? undefined,
      categoryHint: item.stockCategoryName ?? undefined,
    };
    const candidates = await getHsnCandidates(
      scope,
      item.name,
      item.description ?? undefined,
      hints,
    );
    const hits = await reRankCandidates(
      item.name,
      item.description ?? "",
      candidates,
      { allowAiFallback: true, hints },
    );
    const top = hits[0];
    if (!top) return null;
    const patch: Record<string, string | number | null> = {};
    if (!item.hsnSac) patch.hsnSac = top.code;
    if (!item.gstRate) patch.gstRate = String(Number(top.gstRate));
    if (Object.keys(patch).length === 0) return null;

    return {
      label: `Use HSN ${top.code} (${Number(top.gstRate)}% GST)`,
      fields: patch,
      displaySummary: `${top.code} · ${Number(top.gstRate)}% GST`,
      provenance: top.source === "ai" ? "ai" : "rule",
      confidence: Number(top.confidence.toFixed(2)),
      reason: top.reason,
      fieldLabels: { hsnSac: "HSN / SAC", gstRate: "GST %" },
    };
  }

  if (input.group === "party") {
    const { party } = await partyService.getParty(scope, input.recordId);
    if (!party) return null;
    const patch: Record<string, string | number | null> = {};
    const reasons: string[] = [];
    if (party.gstin) {
      const check = validateGstin(party.gstin);
      if (check.valid) {
        if (!party.stateCode && check.stateCode) {
          patch.stateCode = check.stateCode;
          reasons.push(`Derived state ${check.stateCode} from GSTIN`);
        }
        if (!party.pan && check.pan) {
          patch.pan = check.pan;
          reasons.push(`Derived PAN ${check.pan} from GSTIN`);
        }
      }
    }
    if (
      party.creditPeriodDays === null ||
      party.creditPeriodDays === undefined
    ) {
      patch.creditPeriodDays = 30;
      reasons.push("Standard 30-day Indian trade credit term");
    }
    if (Object.keys(patch).length === 0) return null;
    return {
      label: `Suggest ${Object.keys(patch).length} field${Object.keys(patch).length === 1 ? "" : "s"}`,
      fields: patch,
      displaySummary: Object.entries(patch)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(" · "),
      provenance: "rule",
      confidence: 0.78,
      reason: reasons.join("; "),
      fieldLabels: {
        stateCode: "State code",
        pan: "PAN",
        creditPeriodDays: "Payment terms (days)",
      },
    };
  }

  return null;
}

/**
 * Applies a Quick-Fix patch cleanly using existing master/draft persistence paths,
 * preserving user-entered non-empty fields (unless `isUndo` is true) and returning
 * an exact `undoPatch` for 1-click Undo.
 */
export async function applyQuickFixPatch(
  scope: ReportScope,
  input: ApplyQuickFixInput,
): Promise<ApplyQuickFixResult> {
  const isUndo = Boolean(input.isUndo);

  if (input.group === "company") {
    const [row] = await withTenantTx(
      pgClient,
      scope.companyId,
      scope.userId,
      (tx) =>
        tx
          .select({
            id: schema.company.id,
            legalName: schema.company.legalName,
            tradeName: schema.company.tradeName,
            gstin: schema.company.gstin,
            pan: schema.company.pan,
            stateCode: schema.company.stateCode,
            phone: schema.company.phone,
            email: schema.company.email,
            address: schema.company.address,
            pincode: schema.company.pincode,
          })
          .from(schema.company)
          .where(eq(schema.company.id, scope.companyId))
          .limit(1),
    );
    if (!row || row.id !== input.recordId) {
      throw new Error("Company profile not found.");
    }

    const current: Record<string, unknown> = {
      gstin: row.gstin,
      pan: row.pan,
      stateCode: row.stateCode,
      phone: row.phone,
      email: row.email,
      address: row.address,
      pincode: row.pincode,
    };
    const { nextRecord, appliedFields, skippedUserFields, undoPatch } =
      applyRecommendedPatchSafe(current, input.patch, { isUndo });

    if (appliedFields.length === 0) {
      return {
        appliedFields,
        skippedUserFields,
        undoPatch,
        updatedRecordTitle: row.tradeName || row.legalName,
      };
    }

    const nextGstin =
      typeof nextRecord.gstin === "string"
        ? nextRecord.gstin.trim().toUpperCase() || null
        : null;
    if (nextGstin) {
      const check = validateGstin(nextGstin);
      if (!check.valid) {
        throw new Error(check.reason ?? "Invalid 15-character GSTIN.");
      }
    }

    await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      await tx
        .update(schema.company)
        .set({
          gstin: nextGstin,
          pan:
            typeof nextRecord.pan === "string"
              ? nextRecord.pan.trim().toUpperCase() || null
              : null,
          stateCode:
            typeof nextRecord.stateCode === "string"
              ? nextRecord.stateCode.trim() || null
              : null,
          phone:
            typeof nextRecord.phone === "string"
              ? nextRecord.phone.trim() || null
              : null,
          email:
            typeof nextRecord.email === "string"
              ? nextRecord.email.trim() || null
              : null,
          address:
            typeof nextRecord.address === "string"
              ? nextRecord.address.trim() || null
              : null,
          pincode:
            typeof nextRecord.pincode === "string"
              ? nextRecord.pincode.trim() || null
              : null,
          updatedAt: new Date(),
        })
        .where(eq(schema.company.id, scope.companyId));

      await tx.insert(schema.auditLog).values({
        companyId: scope.companyId,
        userId: scope.userId,
        action: isUndo ? "quick_fix_undo" : "quick_fix_update",
        entityType: "company",
        entityId: scope.companyId,
        changes: { after: nextRecord },
      });
    });

    return {
      appliedFields,
      skippedUserFields,
      undoPatch,
      updatedRecordTitle: row.tradeName || row.legalName,
    };
  }

  if (input.group === "party") {
    const { party } = await partyService.getParty(scope, input.recordId);
    if (!party) throw new Error("Party not found.");
    const current: Record<string, unknown> = {
      gstin: party.gstin,
      pan: party.pan,
      stateCode: party.stateCode,
      phone: party.phone,
      email: party.email,
      creditPeriodDays: party.creditPeriodDays,
    };
    const { nextRecord, appliedFields, skippedUserFields, undoPatch } =
      applyRecommendedPatchSafe(current, input.patch, { isUndo });

    if (appliedFields.length === 0) {
      return {
        appliedFields,
        skippedUserFields,
        undoPatch,
        updatedRecordTitle: party.name,
      };
    }

    await partyService.updateParty(scope, input.recordId, {
      ...(appliedFields.includes("gstin")
        ? {
            gstin:
              typeof nextRecord.gstin === "string"
                ? nextRecord.gstin.trim().toUpperCase() || null
                : null,
          }
        : {}),
      ...(appliedFields.includes("pan")
        ? {
            pan:
              typeof nextRecord.pan === "string"
                ? nextRecord.pan.trim().toUpperCase() || null
                : null,
          }
        : {}),
      ...(appliedFields.includes("stateCode")
        ? {
            stateCode:
              typeof nextRecord.stateCode === "string"
                ? nextRecord.stateCode.trim() || null
                : null,
          }
        : {}),
      ...(appliedFields.includes("phone")
        ? {
            phone:
              typeof nextRecord.phone === "string"
                ? nextRecord.phone.trim() || null
                : null,
          }
        : {}),
      ...(appliedFields.includes("email")
        ? {
            email:
              typeof nextRecord.email === "string"
                ? nextRecord.email.trim() || null
                : null,
          }
        : {}),
      ...(appliedFields.includes("creditPeriodDays")
        ? {
            creditPeriodDays:
              nextRecord.creditPeriodDays === null ||
              nextRecord.creditPeriodDays === ""
                ? null
                : Number(nextRecord.creditPeriodDays),
          }
        : {}),
      enforceSoftAck: true,
    });

    // Ensure explicit NULL undo clears fields that updateParty merges with `??`
    if (isUndo) {
      const nullFields = appliedFields.filter((f) => nextRecord[f] === null);
      if (nullFields.length > 0) {
        await withTenantTx(
          pgClient,
          scope.companyId,
          scope.userId,
          async (tx) => {
            await tx.execute(sql`
              UPDATE account SET
                gstin = ${nullFields.includes("gstin") ? null : sql`gstin`},
                pan = ${nullFields.includes("pan") ? null : sql`pan`},
                state_code = ${nullFields.includes("stateCode") ? null : sql`state_code`},
                phone = ${nullFields.includes("phone") ? null : sql`phone`},
                email = ${nullFields.includes("email") ? null : sql`email`},
                updated_at = NOW()
              WHERE company_id = ${scope.companyId}::uuid
                AND id = ${input.recordId}::uuid
            `);
          },
        );
      }
    }

    // Background learning signal capture (zero added latency)
    for (const f of appliedFields) {
      const val = isUndo ? input.patch[f] : nextRecord[f];
      const origVal = current[f];
      const signalVal = isUndo ? origVal : val;
      if (
        (f === "creditPeriodDays" || f === "stateCode") &&
        signalVal !== null &&
        signalVal !== undefined &&
        String(signalVal).trim() !== ""
      ) {
        recordAdaptationSignalBackground(scope, {
          signalKind: "party_default",
          subjectKey: `party:${input.recordId}`,
          featureKey: f,
          candidateValue: String(signalVal),
          candidateLabel: `${party.name}: ${f}=${String(signalVal)}`,
          outcome: isUndo ? "dismissed" : "accepted",
        });
      }
    }

    return {
      appliedFields,
      skippedUserFields,
      undoPatch,
      updatedRecordTitle: party.name,
    };
  }

  if (input.group === "item") {
    const item = await stockMasters.getItem(scope, input.recordId);
    if (!item) throw new Error("Item not found.");
    const current: Record<string, unknown> = {
      hsnSac: item.hsnSac,
      gstRate: item.gstRate,
      reorderLevel: item.reorderLevel,
      sellingPrice: item.sellingPrice,
    };
    const { nextRecord, appliedFields, skippedUserFields, undoPatch } =
      applyRecommendedPatchSafe(current, input.patch, { isUndo });

    if (appliedFields.length === 0) {
      return {
        appliedFields,
        skippedUserFields,
        undoPatch,
        updatedRecordTitle: item.name,
      };
    }

    await stockMasters.updateItem(scope, input.recordId, {
      name: item.name,
      ...(appliedFields.includes("hsnSac")
        ? {
            hsnSac:
              typeof nextRecord.hsnSac === "string"
                ? nextRecord.hsnSac.trim() || null
                : null,
          }
        : {}),
      ...(appliedFields.includes("gstRate")
        ? {
            gstRate:
              nextRecord.gstRate === null || nextRecord.gstRate === ""
                ? null
                : String(nextRecord.gstRate),
          }
        : {}),
      ...(appliedFields.includes("reorderLevel")
        ? {
            reorderLevel:
              nextRecord.reorderLevel === null || nextRecord.reorderLevel === ""
                ? null
                : String(nextRecord.reorderLevel),
          }
        : {}),
      ...(appliedFields.includes("sellingPrice")
        ? {
            sellingPrice:
              nextRecord.sellingPrice === null || nextRecord.sellingPrice === ""
                ? null
                : String(nextRecord.sellingPrice),
          }
        : {}),
      enforceSoftAck: true,
    });

    // Background learning signal capture (zero added latency)
    const token = extractPrimaryItemToken(item.name);
    for (const f of appliedFields) {
      const val = isUndo ? current[f] : nextRecord[f];
      if (
        (f === "hsnSac" || f === "gstRate" || f === "reorderLevel") &&
        val !== null &&
        val !== undefined &&
        String(val).trim() !== ""
      ) {
        recordAdaptationSignalBackground(scope, {
          signalKind: "item_pattern",
          subjectKey: `item_token:${token}`,
          featureKey: f,
          candidateValue: String(val),
          candidateLabel: `${item.name} -> ${f}: ${String(val)}`,
          outcome: isUndo ? "dismissed" : "accepted",
        });
      }
    }

    return {
      appliedFields,
      skippedUserFields,
      undoPatch,
      updatedRecordTitle: item.name,
    };
  }

  if (input.group === "voucher") {
    return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
      const [row] = await tx.execute<{
        id: string;
        voucher_number: string;
        status: string;
        reference_no: string | null;
        place_of_supply: string | null;
      }>(sql`
        SELECT id, voucher_number, status, reference_no, place_of_supply
        FROM voucher
        WHERE company_id = ${scope.companyId}::uuid
          AND id = ${input.recordId}::uuid
        LIMIT 1
      `);
      if (!row) throw new Error("Voucher not found.");
      if (row.status !== "draft") {
        throw new Error(
          "Only draft vouchers can be quick-fixed inline; edit posted vouchers through the voucher editor.",
        );
      }

      const current: Record<string, unknown> = {
        reference: row.reference_no,
        placeOfSupplyStateCode: row.place_of_supply,
      };
      const { nextRecord, appliedFields, skippedUserFields, undoPatch } =
        applyRecommendedPatchSafe(current, input.patch, { isUndo });

      if (appliedFields.length > 0) {
        const nextRef =
          typeof nextRecord.reference === "string"
            ? nextRecord.reference.trim() || null
            : null;
        const nextPos =
          typeof nextRecord.placeOfSupplyStateCode === "string"
            ? nextRecord.placeOfSupplyStateCode.trim() || null
            : null;
        await tx.execute(sql`
          UPDATE voucher SET
            reference_no = ${nextRef},
            place_of_supply = ${nextPos},
            updated_at = NOW()
          WHERE company_id = ${scope.companyId}::uuid
            AND id = ${input.recordId}::uuid
        `);
      }

      return {
        appliedFields,
        skippedUserFields,
        undoPatch,
        updatedRecordTitle: row.voucher_number,
      };
    });
  }

  throw new Error(`Unsupported Quick-Fix group: ${input.group}`);
}
