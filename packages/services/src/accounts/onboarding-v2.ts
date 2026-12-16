import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import {
  isValidCompanyHandle,
  slugifyCompanyHandle,
} from "@coridawn/config/handles";
import { TRIAL_DAYS, FREE_SETUP_DAYS } from "@coridawn/config/plans";
import {
  createDb,
  createSql,
  ensureCompanyMasters,
  recordAuditLogInTx,
  schema,
  withUserTx,
} from "@coridawn/db";
import { GST_STATE_MAP, derivePanFromGstin, validateGstin } from "@coridawn/tax";
import { getScoutModelConfig, getVertexAccessToken } from "@coridawn/ai/server";
import { parseInvoiceWithDocumentAi } from "../capture/document-ai";
import { createBillingService } from "../billing/service";

const pgClient = createSql();
const db = createDb();

export type OnboardingMode = "initial" | "new-company";
export type OnboardingRoleIntent =
  | "business_owner"
  | "ca_accountant"
  | "join_team";
export type OnboardingMigrationChoice =
  | "none"
  | "tally"
  | "busy"
  | "vyapaar"
  | "invoice";
export type OnboardingPlanChoice = "free" | "pro_trial";

export interface OnboardingDraftRecord {
  id: string;
  userId: string;
  mode: OnboardingMode;
  currentStep: number;
  roleIntent: OnboardingRoleIntent | null;
  data: Record<string, unknown>;
  aiTailorResult: AiTailorResult | null;
  selectedPlan: OnboardingPlanChoice | null;
  billingInterval: "monthly" | "yearly";
  checkoutSubscriptionId: string | null;
  checkoutStatus: "pending" | "verified" | "cancelled" | "failed" | null;
  completedCompanyId: string | null;
  completedAt: string | null;
  expiresAt: string;
  updatedAt: string;
}

export interface AiTailorSampleLedger {
  name: string;
  group: string;
}

export interface AiTailorResult {
  source: "ai" | "preset";
  suggestedCategories: string[];
  defaultGstRates: number[];
  unitsOfMeasure: string[];
  enableBatches: boolean;
  enableSerialNumbers: boolean;
  enableCostCenters: boolean;
  sampleLedgers: AiTailorSampleLedger[];
  friendlySummary: string;
}

export interface HandleCheckResult {
  valid: boolean;
  available: boolean;
  normalizedHandle: string;
  reason: string | null;
  suggestions: string[];
}

export interface PendingInvitationItem {
  id: string;
  companyId: string;
  companyName: string;
  companyHandle: string;
  role: string;
  isExternalAccountant: boolean;
  expiresAt: string;
}

function mapDraftRow(row: typeof schema.onboardingDrafts.$inferSelect): OnboardingDraftRecord {
  return {
    id: row.id,
    userId: row.userId,
    mode: row.mode === "new-company" ? "new-company" : "initial",
    currentStep: Math.max(1, Math.min(6, row.currentStep)),
    roleIntent:
      row.roleIntent === "business_owner" ||
      row.roleIntent === "ca_accountant" ||
      row.roleIntent === "join_team"
        ? row.roleIntent
        : null,
    data: row.data ?? {},
    aiTailorResult: (row.aiTailorResult as AiTailorResult | null) ?? null,
    selectedPlan:
      row.selectedPlan === "free" || row.selectedPlan === "pro_trial"
        ? row.selectedPlan
        : null,
    billingInterval: row.billingInterval === "yearly" ? "yearly" : "monthly",
    checkoutSubscriptionId: row.checkoutSubscriptionId ?? null,
    checkoutStatus:
      row.checkoutStatus === "pending" ||
      row.checkoutStatus === "verified" ||
      row.checkoutStatus === "cancelled" ||
      row.checkoutStatus === "failed"
        ? row.checkoutStatus
        : null,
    completedCompanyId: row.completedCompanyId ?? null,
    completedAt: row.completedAt ? new Date(row.completedAt).toISOString() : null,
    expiresAt: new Date(row.expiresAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export async function getActiveOnboardingDraft(
  userId: string,
  mode: OnboardingMode = "initial",
): Promise<OnboardingDraftRecord | null> {
  return withUserTx(pgClient, userId, async (tx) => {
    const [row] = await tx
      .select()
      .from(schema.onboardingDrafts)
      .where(
        and(
          eq(schema.onboardingDrafts.userId, userId),
          eq(schema.onboardingDrafts.mode, mode),
          isNull(schema.onboardingDrafts.completedAt),
        ),
      )
      .orderBy(desc(schema.onboardingDrafts.updatedAt))
      .limit(1);

    if (!row) return null;
    if (new Date(row.expiresAt) < new Date()) {
      await tx
        .delete(schema.onboardingDrafts)
        .where(eq(schema.onboardingDrafts.id, row.id));
      return null;
    }
    return mapDraftRow(row);
  });
}

export const upsertDraftInputSchema = z.object({
  draftId: z.string().uuid().optional(),
  mode: z.enum(["initial", "new-company"]).default("initial"),
  currentStep: z.number().int().min(1).max(6).optional(),
  roleIntent: z
    .enum(["business_owner", "ca_accountant", "join_team"])
    .nullable()
    .optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  aiTailorResult: z.record(z.string(), z.unknown()).nullable().optional(),
  selectedPlan: z.enum(["free", "pro_trial"]).nullable().optional(),
  billingInterval: z.enum(["monthly", "yearly"]).optional(),
  checkoutSubscriptionId: z.string().max(120).nullable().optional(),
  checkoutStatus: z
    .enum(["pending", "verified", "cancelled", "failed"])
    .nullable()
    .optional(),
});

export async function upsertOnboardingDraft(
  userId: string,
  input: z.infer<typeof upsertDraftInputSchema>,
): Promise<OnboardingDraftRecord> {
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const mode = input.mode ?? "initial";

  return withUserTx(pgClient, userId, async (tx) => {
    const existingRows = input.draftId
      ? await tx
          .select()
          .from(schema.onboardingDrafts)
          .where(
            and(
              eq(schema.onboardingDrafts.id, input.draftId),
              eq(schema.onboardingDrafts.userId, userId),
              isNull(schema.onboardingDrafts.completedAt),
            ),
          )
          .limit(1)
      : await tx
          .select()
          .from(schema.onboardingDrafts)
          .where(
            and(
              eq(schema.onboardingDrafts.userId, userId),
              eq(schema.onboardingDrafts.mode, mode),
              isNull(schema.onboardingDrafts.completedAt),
            ),
          )
          .orderBy(desc(schema.onboardingDrafts.updatedAt))
          .limit(1);

    const existing = existingRows[0];
    if (existing) {
      const mergedData =
        input.data !== undefined
          ? { ...(existing.data ?? {}), ...input.data }
          : (existing.data ?? {});
      const [updated] = await tx
        .update(schema.onboardingDrafts)
        .set({
          currentStep:
            input.currentStep !== undefined
              ? Math.max(1, Math.min(6, input.currentStep))
              : existing.currentStep,
          roleIntent:
            input.roleIntent !== undefined
              ? input.roleIntent
              : existing.roleIntent,
          data: mergedData,
          aiTailorResult:
            input.aiTailorResult !== undefined
              ? input.aiTailorResult
              : existing.aiTailorResult,
          selectedPlan:
            input.selectedPlan !== undefined
              ? input.selectedPlan
              : existing.selectedPlan,
          billingInterval:
            input.billingInterval !== undefined
              ? input.billingInterval
              : existing.billingInterval,
          checkoutSubscriptionId:
            input.checkoutSubscriptionId !== undefined
              ? input.checkoutSubscriptionId
              : existing.checkoutSubscriptionId,
          checkoutStatus:
            input.checkoutStatus !== undefined
              ? input.checkoutStatus
              : existing.checkoutStatus,
          expiresAt,
          updatedAt: new Date(),
        })
        .where(eq(schema.onboardingDrafts.id, existing.id))
        .returning();

      return mapDraftRow(updated!);
    }

    const [created] = await tx
      .insert(schema.onboardingDrafts)
      .values({
        userId,
        mode,
        currentStep: Math.max(1, Math.min(6, input.currentStep ?? 1)),
        roleIntent: input.roleIntent ?? null,
        data: input.data ?? {},
        aiTailorResult: input.aiTailorResult ?? null,
        selectedPlan: input.selectedPlan ?? null,
        billingInterval: input.billingInterval ?? "monthly",
        checkoutSubscriptionId: input.checkoutSubscriptionId ?? null,
        checkoutStatus: input.checkoutStatus ?? null,
        expiresAt,
      })
      .returning();

    return mapDraftRow(created!);
  });
}

export async function clearOnboardingDraft(
  userId: string,
  mode?: OnboardingMode,
): Promise<void> {
  await withUserTx(pgClient, userId, async (tx) => {
    if (mode) {
      await tx
        .delete(schema.onboardingDrafts)
        .where(
          and(
            eq(schema.onboardingDrafts.userId, userId),
            eq(schema.onboardingDrafts.mode, mode),
          ),
        );
    } else {
      await tx
        .delete(schema.onboardingDrafts)
        .where(eq(schema.onboardingDrafts.userId, userId));
    }
  });
}

export async function checkCompanyHandleAvailability(
  rawHandle: string,
  options?: {
    checkExistsFn?: (handle: string) => Promise<boolean>;
  },
): Promise<HandleCheckResult> {
  const normalized = slugifyCompanyHandle(rawHandle);
  const direct = rawHandle.trim().toLowerCase();
  const candidate = direct || normalized;

  const isReservedOrInvalid = !isValidCompanyHandle(candidate);
  const checkTaken =
    options?.checkExistsFn ??
    (async (h: string) => {
      const rows = (await pgClient`
        SELECT id FROM company WHERE handle = ${h} LIMIT 1
      `) as Array<{ id: string }>;
      return Boolean(rows[0]);
    });

  if (isReservedOrInvalid) {
    const base = slugifyCompanyHandle(rawHandle);
    const suggestions: string[] = [];
    for (const suffix of ["in", "co", "books", "26", "biz"]) {
      const s = `${base.slice(0, 48).replace(/-+$/, "")}-${suffix}`;
      if (isValidCompanyHandle(s) && !(await checkTaken(s))) {
        suggestions.push(s);
        if (suggestions.length >= 3) break;
      }
    }
    return {
      valid: false,
      available: false,
      normalizedHandle: candidate,
      reason:
        "Handle must be 3–60 lowercase letters, numbers, or hyphens and cannot use a reserved system word.",
      suggestions,
    };
  }

  const taken = await checkTaken(candidate);
  if (!taken) {
    return {
      valid: true,
      available: true,
      normalizedHandle: candidate,
      reason: null,
      suggestions: [],
    };
  }

  const suggestions: string[] = [];
  for (const suffix of ["2", "in", "hq", "co", "26", "books"]) {
    const s = `${candidate.slice(0, 48).replace(/-+$/, "")}-${suffix}`;
    if (isValidCompanyHandle(s) && !(await checkTaken(s))) {
      suggestions.push(s);
      if (suggestions.length >= 3) break;
    }
  }

  return {
    valid: true,
    available: false,
    normalizedHandle: candidate,
    reason: `"${candidate}" is already taken.`,
    suggestions,
  };
}

interface PresetRule {
  match: RegExp;
  categories: string[];
  rates: number[];
  units: string[];
  batches: boolean;
  serials: boolean;
  costCenters: boolean;
  ledgers: AiTailorSampleLedger[];
  summary: string;
}

const STATIC_INDUSTRY_PRESETS: PresetRule[] = [
  {
    match: /pharma|medical|chemist|clinic|dawai|medicine|health/i,
    categories: ["Prescription Medicines", "OTC & Wellness", "Surgical Consumables"],
    rates: [0, 5, 12, 18],
    units: ["BOX", "NOS", "PCS"],
    batches: true,
    serials: false,
    costCenters: false,
    ledgers: [
      { name: "Cold Storage & Electricity", group: "Indirect Expenses" },
      { name: "Pharma Distributors Payable", group: "Sundry Creditors" },
      { name: "Expiry & Breakage Loss", group: "Indirect Expenses" },
    ],
    summary:
      "Configured batch & expiry tracking, 5%/12% medical GST slabs, and strip/box UQC units.",
  },
  {
    match: /electronic|mobile|phone|gadget|laptop|repair|appliance/i,
    categories: ["Mobile Handsets", "Accessories & Chargers", "Repair & Service"],
    rates: [18, 28],
    units: ["NOS", "PCS", "SET"],
    batches: false,
    serials: true,
    costCenters: false,
    ledgers: [
      { name: "IMEI & Warranty Repairs", group: "Direct Incomes" },
      { name: "Service Spares Consumed", group: "Direct Expenses" },
      { name: "Distributor Credit Notes", group: "Indirect Incomes" },
    ],
    summary:
      "Enabled IMEI/serial number tracking, 18% electronics GST rates, and service/repair income ledgers.",
  },
  {
    match: /kirana|supermarket|grocery|ration|fmcg|food|restaurant|bakery|cafe/i,
    categories: ["Staples & Grains", "Packaged FMCG", "Beverages & Dairy"],
    rates: [0, 5, 12, 18],
    units: ["KGS", "PCS", "LTR", "PAC"],
    batches: true,
    serials: false,
    costCenters: false,
    ledgers: [
      { name: "Packaging & Carry Bags", group: "Direct Expenses" },
      { name: "Counter Cash Float", group: "Cash-in-Hand" },
      { name: "Spoilage & Shrinkage", group: "Indirect Expenses" },
    ],
    summary:
      "Configured weighted/loose UQC units (KGS, LTR, PAC), zero-to-18% FMCG slabs, and shelf-life batch tracking.",
  },
  {
    match: /manufactur|factory|production|textile|garment|kapda|fabric|hardware|steel|cement/i,
    categories: ["Raw Materials", "Finished Goods", "Job Work & Processing"],
    rates: [5, 12, 18],
    units: ["KGS", "MTR", "NOS", "BOX"],
    batches: true,
    serials: false,
    costCenters: true,
    ledgers: [
      { name: "Job Work & Labour Charges", group: "Direct Expenses" },
      { name: "Freight & Cartage Inward", group: "Direct Expenses" },
      { name: "Factory Power & Fuel", group: "Direct Expenses" },
    ],
    summary:
      "Enabled Cost Centres for production batches, raw-material vs finished-goods groups, and inward freight ledgers.",
  },
  {
    match: /service|agency|consult|ca|software|it|architect|advisory|freelance/i,
    categories: ["Retainer Advisory", "Project Milestones", "Reimbursable Expenses"],
    rates: [18],
    units: ["NOS"],
    batches: false,
    serials: false,
    costCenters: true,
    ledgers: [
      { name: "Consulting & Retainer Fees", group: "Direct Incomes" },
      { name: "Software & Cloud Subscriptions", group: "Indirect Expenses" },
      { name: "Sub-contractor Payouts", group: "Direct Expenses" },
    ],
    summary:
      "Configured 18% SAC service billing, project-level Cost Centres, and retainer/sub-contractor ledgers.",
  },
  {
    match: /wholesale|distribution|trader|b2b|ecommerce|online/i,
    categories: ["Wholesale Stock", "Bulk Cartons", "Marketplace Settlements"],
    rates: [5, 12, 18],
    units: ["PCS", "BOX", "CTN"],
    batches: false,
    serials: false,
    costCenters: true,
    ledgers: [
      { name: "Packing & Dispatch Charges", group: "Direct Expenses" },
      { name: "Freight Outward", group: "Indirect Expenses" },
      { name: "Trade Discounts Allowed", group: "Indirect Expenses" },
    ],
    summary:
      "Configured carton/piece UQC units, B2B dispatch & freight ledgers, and multi-channel margin tracking.",
  },
];

export function getStaticIndustryPreset(
  industryTags: string[],
  description?: string,
): AiTailorResult {
  const combined = `${industryTags.join(" ")} ${description ?? ""}`.trim();
  const matched = STATIC_INDUSTRY_PRESETS.find((r) => r.match.test(combined));
  if (matched) {
    return {
      source: "preset",
      suggestedCategories: matched.categories,
      defaultGstRates: matched.rates,
      unitsOfMeasure: matched.units,
      enableBatches: matched.batches,
      enableSerialNumbers: matched.serials,
      enableCostCenters: matched.costCenters,
      sampleLedgers: matched.ledgers,
      friendlySummary: matched.summary,
    };
  }

  return {
    source: "preset",
    suggestedCategories: ["General Trading Goods", "Service & Ancillary"],
    defaultGstRates: [5, 12, 18],
    unitsOfMeasure: ["NOS", "PCS", "BOX"],
    enableBatches: false,
    enableSerialNumbers: false,
    enableCostCenters: false,
    sampleLedgers: [
      { name: "Freight & Delivery Charges", group: "Direct Expenses" },
      { name: "Office & Shop Rent", group: "Indirect Expenses" },
      { name: "Discount Allowed", group: "Indirect Expenses" },
    ],
    friendlySummary:
      "Prepared standard Indian GST Chart of Accounts with 5%/12%/18% slabs and standard UQC units.",
  };
}

const aiTailorSchema = z.object({
  suggestedCategories: z.array(z.string().min(1).max(60)).min(1).max(6),
  defaultGstRates: z.array(z.number().min(0).max(28)).min(1).max(5),
  unitsOfMeasure: z.array(z.string().min(1).max(12)).min(1).max(6),
  enableBatches: z.boolean(),
  enableSerialNumbers: z.boolean(),
  enableCostCenters: z.boolean(),
  sampleLedgers: z
    .array(
      z.object({
        name: z.string().min(2).max(80),
        group: z.string().min(2).max(60),
      }),
    )
    .min(1)
    .max(5),
  friendlySummary: z.string().min(10).max(240),
});

export async function tailorIndustryWithAi(params: {
  industryTags: string[];
  description?: string;
  stateCode?: string;
  fetchImpl?: typeof fetch;
}): Promise<AiTailorResult> {
  const fallback = getStaticIndustryPreset(
    params.industryTags,
    params.description,
  );
  const isTestEnv =
    process.env.QA_MODE === "1" ||
    process.env.NODE_ENV === "test" ||
    Boolean(process.env.VITEST);

  const geminiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  const cfg = getScoutModelConfig(process.env);
  if (isTestEnv && !params.fetchImpl) {
    return fallback;
  }
  if (!geminiKey && !cfg.vertexConfigured && !params.fetchImpl) {
    return fallback;
  }

  const prompt = [
    "You are an Indian Chartered Accountant & GST implementation specialist for Coridawn.",
    `Selected industry tags: ${params.industryTags.join(", ") || "general trading"}.`,
    params.description?.trim()
      ? `Business description (English/Hinglish): "${params.description.trim()}".`
      : "",
    params.stateCode
      ? `State: ${GST_STATE_MAP.get(params.stateCode) ?? params.stateCode}.`
      : "",
    "Return JSON only matching the schema: suggestedCategories (2-4 items), defaultGstRates (valid Indian GST slabs from [0,5,12,18,28]), unitsOfMeasure (Indian GST UQC codes like NOS, PCS, KGS, BOX, LTR, MTR, SET), enableBatches (true for pharma/food/FMCG), enableSerialNumbers (true for electronics/mobiles), enableCostCenters (true for manufacturing/agencies/multi-branch), sampleLedgers (2-4 realistic Indian ledger names with group from ['Direct Expenses','Indirect Expenses','Direct Incomes','Indirect Incomes','Sundry Creditors','Sundry Debtors']), and a 1-sentence friendlySummary.",
  ]
    .filter(Boolean)
    .join("\n");

  const responseSchema = {
    type: "OBJECT",
    properties: {
      suggestedCategories: { type: "ARRAY", items: { type: "STRING" } },
      defaultGstRates: { type: "ARRAY", items: { type: "NUMBER" } },
      unitsOfMeasure: { type: "ARRAY", items: { type: "STRING" } },
      enableBatches: { type: "BOOLEAN" },
      enableSerialNumbers: { type: "BOOLEAN" },
      enableCostCenters: { type: "BOOLEAN" },
      sampleLedgers: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            name: { type: "STRING" },
            group: { type: "STRING" },
          },
          required: ["name", "group"],
        },
      },
      friendlySummary: { type: "STRING" },
    },
    required: [
      "suggestedCategories",
      "defaultGstRates",
      "unitsOfMeasure",
      "enableBatches",
      "enableSerialNumbers",
      "enableCostCenters",
      "sampleLedgers",
      "friendlySummary",
    ],
  };

  const fetcher = params.fetchImpl ?? fetch;
  try {
    let url: string;
    const reqHeaders: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (geminiKey) {
      const model = (
        process.env.INDI_MODEL_FAST ?? "gemini-2.5-flash"
      ).replace(/^models\//, "");
      const safeModel = /pro|hydrogen/i.test(model) ? "gemini-2.5-flash" : model;
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
    } else if (cfg.vertexConfigured) {
      const token = await getVertexAccessToken();
      const host =
        cfg.chatLocation === "global"
          ? "aiplatform.googleapis.com"
          : `${cfg.chatLocation}-aiplatform.googleapis.com`;
      url = `https://${host}/v1beta1/projects/${encodeURIComponent(cfg.vertexProject)}/locations/${encodeURIComponent(cfg.chatLocation)}/publishers/google/models/${encodeURIComponent(cfg.fastModel)}:generateContent`;
      reqHeaders.Authorization = `Bearer ${token}`;
    } else {
      return fallback;
    }

    const res = await fetcher(url, {
      method: "POST",
      headers: reqHeaders,
      signal: AbortSignal.timeout(6_000),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 512,
          responseMimeType: "application/json",
          responseSchema,
        },
      }),
    });

    if (!res.ok) return fallback;
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    if (!rawText) return fallback;

    const parsed = aiTailorSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) return fallback;

    return {
      source: "ai",
      ...parsed.data,
    };
  } catch {
    return fallback;
  }
}

export function isDocumentExtractionConfigured(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const hasGemini = Boolean((env.GEMINI_API_KEY ?? "").trim());
  const cfg = getScoutModelConfig(env);
  const hasDocAi = Boolean(
    cfg.vertexConfigured && (env.GOOGLE_DOCUMENT_AI_PROCESSOR_ID ?? "").trim(),
  );
  return hasGemini || cfg.vertexConfigured || hasDocAi;
}

export interface OnboardingExtractedDocument {
  enabled: boolean;
  source: "document_ai" | "gemini_vision" | "disabled";
  docType: "gst_certificate" | "invoice" | "unknown";
  gstin: string | null;
  legalName: string | null;
  tradeName: string | null;
  stateCode: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  totalAmount: string | null;
  extractedFields: string[];
}

export async function extractOnboardingDocument(params: {
  bytes: Uint8Array;
  mimeType: string;
}): Promise<OnboardingExtractedDocument> {
  if (!isDocumentExtractionConfigured()) {
    return {
      enabled: false,
      source: "disabled",
      docType: "unknown",
      gstin: null,
      legalName: null,
      tradeName: null,
      stateCode: null,
      address: null,
      city: null,
      pincode: null,
      invoiceNumber: null,
      invoiceDate: null,
      totalAmount: null,
      extractedFields: [],
    };
  }

  // Try existing Document AI pipeline first if configured
  const docAi = await parseInvoiceWithDocumentAi(
    params.bytes,
    params.mimeType,
  ).catch(() => null);
  if (docAi) {
    const candidateGstin = docAi.buyerGstin ?? docAi.supplierGstin ?? null;
    const validGstin =
      candidateGstin && validateGstin(candidateGstin).valid
        ? candidateGstin
        : null;
    const extractedFields: string[] = [];
    if (validGstin) extractedFields.push("gstin");
    if (docAi.supplierName) extractedFields.push("legalName");
    if (docAi.invoiceNumber) extractedFields.push("invoiceNumber");
    return {
      enabled: true,
      source: "document_ai",
      docType: docAi.invoiceNumber ? "invoice" : "gst_certificate",
      gstin: validGstin,
      legalName: docAi.supplierName ?? null,
      tradeName: docAi.supplierName ?? null,
      stateCode: validGstin ? validGstin.slice(0, 2) : null,
      address: null,
      city: null,
      pincode: null,
      invoiceNumber: docAi.invoiceNumber ?? null,
      invoiceDate: docAi.invoiceDate ?? null,
      totalAmount: docAi.totalAmount ?? null,
      extractedFields,
    };
  }

  // Gemini Vision inlineData extraction
  const geminiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  const cfg = getScoutModelConfig(process.env);
  let url: string;
  const reqHeaders: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (geminiKey) {
    url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
  } else if (cfg.vertexConfigured) {
    const token = await getVertexAccessToken();
    const host =
      cfg.chatLocation === "global"
        ? "aiplatform.googleapis.com"
        : `${cfg.chatLocation}-aiplatform.googleapis.com`;
    url = `https://${host}/v1beta1/projects/${encodeURIComponent(cfg.vertexProject)}/locations/${encodeURIComponent(cfg.chatLocation)}/publishers/google/models/${encodeURIComponent(cfg.fastModel)}:generateContent`;
    reqHeaders.Authorization = `Bearer ${token}`;
  } else {
    return {
      enabled: false,
      source: "disabled",
      docType: "unknown",
      gstin: null,
      legalName: null,
      tradeName: null,
      stateCode: null,
      address: null,
      city: null,
      pincode: null,
      invoiceNumber: null,
      invoiceDate: null,
      totalAmount: null,
      extractedFields: [],
    };
  }

  const base64 = Buffer.from(params.bytes).toString("base64");
  const res = await fetch(url, {
    method: "POST",
    headers: reqHeaders,
    signal: AbortSignal.timeout(12_000),
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            {
              text: 'Extract Indian GST registration or invoice fields as JSON: {"docType":"gst_certificate"|"invoice"|"unknown","gstin":string|null,"legalName":string|null,"tradeName":string|null,"address":string|null,"city":string|null,"pincode":string|null,"invoiceNumber":string|null,"invoiceDate":string|null,"totalAmount":string|null}.',
            },
            { inlineData: { mimeType: params.mimeType, data: base64 } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 400,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Document extraction failed (HTTP ${res.status}).`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
  const parsed = JSON.parse(text) as Record<string, unknown>;
  const rawGstin =
    typeof parsed.gstin === "string"
      ? parsed.gstin.trim().toUpperCase().replace(/\s+/g, "")
      : null;
  const gstin = rawGstin && validateGstin(rawGstin).valid ? rawGstin : null;
  const legalName =
    typeof parsed.legalName === "string" ? parsed.legalName.trim() : null;
  const tradeName =
    typeof parsed.tradeName === "string" ? parsed.tradeName.trim() : null;
  const address =
    typeof parsed.address === "string" ? parsed.address.trim() : null;
  const city = typeof parsed.city === "string" ? parsed.city.trim() : null;
  const pincode =
    typeof parsed.pincode === "string" && /^\d{6}$/.test(parsed.pincode.trim())
      ? parsed.pincode.trim()
      : null;
  const invoiceNumber =
    typeof parsed.invoiceNumber === "string"
      ? parsed.invoiceNumber.trim()
      : null;
  const invoiceDate =
    typeof parsed.invoiceDate === "string" ? parsed.invoiceDate.trim() : null;
  const totalAmount =
    typeof parsed.totalAmount === "string" ? parsed.totalAmount.trim() : null;

  const extractedFields: string[] = [];
  if (gstin) extractedFields.push("gstin");
  if (legalName) extractedFields.push("legalName");
  if (tradeName) extractedFields.push("tradeName");
  if (address) extractedFields.push("address");
  if (city) extractedFields.push("city");
  if (pincode) extractedFields.push("pincode");
  if (invoiceNumber) extractedFields.push("invoiceNumber");

  return {
    enabled: true,
    source: "gemini_vision",
    docType:
      parsed.docType === "gst_certificate" || parsed.docType === "invoice"
        ? parsed.docType
        : "unknown",
    gstin,
    legalName,
    tradeName,
    stateCode: gstin ? gstin.slice(0, 2) : null,
    address,
    city,
    pincode,
    invoiceNumber,
    invoiceDate,
    totalAmount,
    extractedFields,
  };
}

export async function listPendingInvitationsForEmail(
  userEmail: string,
): Promise<PendingInvitationItem[]> {
  const cleanEmail = userEmail.trim().toLowerCase();
  if (!cleanEmail) return [];

  const rows = (await pgClient`
    SELECT
      ci.id::text AS id,
      ci.company_id::text AS "companyId",
      COALESCE(NULLIF(c.trade_name, ''), c.legal_name) AS "companyName",
      c.handle AS "companyHandle",
      ci.role,
      ci.is_external_accountant AS "isExternalAccountant",
      ci.expires_at::text AS "expiresAt"
    FROM company_invitation ci
    JOIN company c ON c.id = ci.company_id
    WHERE LOWER(ci.email) = ${cleanEmail}
      AND ci.accepted_at IS NULL
      AND ci.revoked_at IS NULL
      AND ci.expires_at > NOW()
    ORDER BY ci.created_at DESC
    LIMIT 20
  `.catch(() => [])) as PendingInvitationItem[];

  return rows;
}

export async function acceptInvitationByIdForUser(params: {
  invitationId: string;
  userId: string;
  userEmail: string;
}): Promise<{ companyId: string; handle: string; role: string }> {
  const cleanEmail = params.userEmail.trim().toLowerCase();

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('app.user_id', ${params.userId}, true)`,
    );

    const rows = (await tx.execute(sql`
      SELECT
        ci.id::text,
        ci.company_id::text AS "companyId",
        c.handle AS "companyHandle",
        ci.email,
        ci.role,
        (ci.expires_at <= NOW()) AS "isExpired",
        ci.accepted_at,
        ci.revoked_at
      FROM company_invitation ci
      JOIN company c ON c.id = ci.company_id
      WHERE ci.id = ${params.invitationId}::uuid
        AND LOWER(ci.email) = ${cleanEmail}
      LIMIT 1
    `)) as unknown as Array<{
      id: string;
      companyId: string;
      companyHandle: string;
      email: string;
      role: string;
      isExpired: boolean;
      accepted_at: Date | string | null;
      revoked_at: Date | string | null;
    }>;

    const inv = rows[0];
    if (!inv) throw new Error("Invitation not found for your email.");
    if (inv.revoked_at) throw new Error("This invitation was revoked.");
    if (inv.accepted_at) throw new Error("This invitation was already accepted.");
    if (inv.isExpired) throw new Error("This invitation has expired.");

    await tx.execute(
      sql`SELECT set_config('app.company_id', ${inv.companyId}, true)`,
    );

    const existing = await tx
      .select({ id: schema.membership.id })
      .from(schema.membership)
      .where(
        and(
          eq(schema.membership.companyId, inv.companyId),
          eq(schema.membership.userId, params.userId),
        ),
      )
      .limit(1);

    if (existing[0]) {
      await tx
        .update(schema.membership)
        .set({ role: inv.role, isActive: true, updatedAt: new Date() })
        .where(eq(schema.membership.id, existing[0].id));
    } else {
      await tx.insert(schema.membership).values({
        companyId: inv.companyId,
        userId: params.userId,
        role: inv.role,
        isActive: true,
      });
    }

    await tx.execute(sql`
      UPDATE company_invitation
      SET accepted_at = NOW(), accepted_by_user_id = ${params.userId}
      WHERE id = ${inv.id}::uuid
    `);

    await tx.execute(sql`
      UPDATE "user"
      SET primary_role = COALESCE(primary_role, 'join_team'),
          onboarding_completed_at = COALESCE(onboarding_completed_at, NOW()),
          default_company_id = COALESCE(default_company_id, ${inv.companyId}::uuid),
          updated_at = NOW()
      WHERE id = ${params.userId}
    `);

    await tx
      .update(schema.onboardingDrafts)
      .set({
        completedCompanyId: inv.companyId,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.onboardingDrafts.userId, params.userId),
          isNull(schema.onboardingDrafts.completedAt),
        ),
      );

    await recordAuditLogInTx(tx, {
      companyId: inv.companyId,
      userId: params.userId,
      action: "ACCEPT_INVITATION",
      entityType: "company_invitation",
      entityId: inv.id,
      changes: { email: cleanEmail, role: inv.role, via: "onboarding_v2" },
    });

    return {
      companyId: inv.companyId,
      handle: inv.companyHandle,
      role: inv.role,
    };
  });
}

export const completeOnboardingV2Schema = z.object({
  draftId: z.string().uuid(),
  idempotencyKey: z.string().trim().min(6).max(160).optional(),
  roleIntent: z
    .enum(["business_owner", "ca_accountant", "join_team"])
    .default("business_owner"),
  legalName: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters")
    .max(200),
  tradeName: z.string().trim().max(200).optional(),
  handle: z.string().trim().min(3).max(60),
  gstRegistered: z.boolean().default(true),
  gstin: z.string().trim().max(15).optional(),
  gstRegistrationType: z
    .enum(["regular", "composition", "unregistered"])
    .default("regular"),
  businessConstitution: z
    .enum([
      "proprietorship",
      "partnership",
      "llp",
      "pvt_ltd",
      "public_ltd",
      "opc",
      "huf",
      "others",
    ])
    .default("proprietorship"),
  stateCode: z
    .string()
    .trim()
    .regex(/^\d{2}$/, "Select a valid 2-digit Indian state/UT")
    .default("27"),
  address: z.string().trim().max(500).optional(),
  city: z.string().trim().max(100).optional(),
  pincode: z.string().trim().max(10).optional(),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().max(40).optional(),
  industryTags: z.array(z.string().trim().max(60)).max(20).default([]),
  industryDescription: z.string().trim().max(500).optional(),
  aiPresets: z
    .object({
      suggestedCategories: z.array(z.string()).default([]),
      defaultGstRates: z.array(z.number()).default([5, 12, 18]),
      unitsOfMeasure: z.array(z.string()).default(["NOS", "PCS"]),
      enableBatches: z.boolean().default(false),
      enableSerialNumbers: z.boolean().default(false),
      enableCostCenters: z.boolean().default(false),
      sampleLedgers: z
        .array(z.object({ name: z.string(), group: z.string() }))
        .default([]),
      friendlySummary: z.string().optional(),
    })
    .optional(),
  migration: z
    .enum(["none", "tally", "busy", "vyapaar", "invoice"])
    .default("none"),
  importJobId: z.string().uuid().optional(),
  planChoice: z.enum(["free", "pro_trial"]).default("free"),
  billingInterval: z.enum(["monthly", "yearly"]).default("monthly"),
  checkoutSubscriptionId: z.string().trim().max(120).optional(),
});

export type CompleteOnboardingV2Input = z.infer<
  typeof completeOnboardingV2Schema
>;

export interface CompleteOnboardingV2Result {
  companyId: string;
  handle: string;
  legalName: string;
  tradeName: string;
  stateCode: string;
  planName: "free" | "pro";
  subscriptionStatus: "active" | "trialing";
  migration: OnboardingMigrationChoice;
  replayed: boolean;
}

export async function completeOnboardingAtomic(params: {
  userId: string;
  idempotencyKey: string;
  input: CompleteOnboardingV2Input;
}): Promise<CompleteOnboardingV2Result> {
  const { userId, idempotencyKey, input } = params;

  let normalizedGstin: string | null = null;
  let resolvedStateCode = input.stateCode || "27";
  let resolvedPan: string | null = null;

  if (input.gstRegistered && input.gstin?.trim()) {
    const clean = input.gstin.trim().toUpperCase().replace(/\s+/g, "");
    const check = validateGstin(clean);
    if (!check.valid) {
      throw new Error(check.reason ?? "Invalid 15-character GSTIN.");
    }
    normalizedGstin = clean;
    resolvedStateCode = check.stateCode ?? resolvedStateCode;
    resolvedPan = check.pan ?? derivePanFromGstin(clean) ?? null;
  }

  if (!GST_STATE_MAP.has(resolvedStateCode)) {
    throw new Error(`Unsupported Indian state code "${resolvedStateCode}".`);
  }

  const cleanHandle = input.handle.trim().toLowerCase();
  if (!isValidCompanyHandle(cleanHandle)) {
    throw new Error(
      "Workspace URL handle must be 3–60 lowercase letters, numbers, or hyphens and cannot use a reserved word.",
    );
  }

  // Verify Cashfree checkout if pro_trial was paired with a subscriptionId
  let verifiedSubId: string | null = null;
  if (input.planChoice === "pro_trial" && input.checkoutSubscriptionId) {
    const billingSvc = createBillingService();
    const check = await billingSvc.verifyOnboardingCheckoutReturn({
      subscriptionId: input.checkoutSubscriptionId,
      statusParam: "SUCCESS",
    });
    if (check.verified) {
      verifiedSubId = input.checkoutSubscriptionId;
    }
  }

  const scopedIdempKey = `onboard_v2:${userId}:${input.draftId}:${idempotencyKey}`;
  const presets = input.aiPresets;

  return withUserTx(pgClient, userId, async (tx) => {
    const [cached] = await tx
      .select()
      .from(schema.idempotencyKey)
      .where(
        and(
          eq(schema.idempotencyKey.key, scopedIdempKey),
          gt(schema.idempotencyKey.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (cached) {
      try {
        const prev = JSON.parse(cached.response) as CompleteOnboardingV2Result;
        const [owned] = await tx
          .select({ id: schema.membership.id })
          .from(schema.membership)
          .where(
            and(
              eq(schema.membership.companyId, prev.companyId),
              eq(schema.membership.userId, userId),
              eq(schema.membership.isActive, true),
            ),
          )
          .limit(1);
        if (owned) {
          return { ...prev, replayed: true };
        }
      } catch {
        // Proceed cleanly if cached payload is corrupt
      }
    }

    const collision = await tx
      .select({ id: schema.company.id })
      .from(schema.company)
      .where(eq(schema.company.handle, cleanHandle))
      .limit(1);

    if (collision[0]) {
      throw new Error(
        `Workspace handle "${cleanHandle}" is already taken. Choose another handle.`,
      );
    }

    const effectiveTradeName = input.tradeName?.trim() || input.legalName.trim();
    const importSourceMap: Record<OnboardingMigrationChoice, string> = {
      none: "fresh",
      tally: "tally_xml",
      busy: "busy_xml",
      vyapaar: "csv",
      invoice: "fresh",
    };

    const [createdCompany] = await tx
      .insert(schema.company)
      .values({
        legalName: input.legalName.trim(),
        tradeName: effectiveTradeName,
        handle: cleanHandle,
        onboardingCompletedAt: new Date(),
        ownerUserId: userId,
        businessType: input.businessConstitution,
        industryTags: input.industryTags,
        aiPresets: (presets as Record<string, unknown> | undefined) ?? null,
        enableBatches: Boolean(presets?.enableBatches),
        enableSerialNumbers: Boolean(presets?.enableSerialNumbers),
        costProfitCentresEnabled: Boolean(presets?.enableCostCenters),
        trackCostCentres: Boolean(presets?.enableCostCenters),
        gstRegistrationType: input.gstRegistered
          ? input.gstRegistrationType
          : "unregistered",
        gstin: normalizedGstin,
        pan: resolvedPan,
        stateCode: resolvedStateCode,
        address: input.address?.trim() || null,
        city: input.city?.trim() || null,
        pincode: input.pincode?.trim() || null,
        email: input.email?.trim() || null,
        phone: input.phone?.trim() || null,
        currency: "INR",
        numberFormat: "indian",
        booksBeginDate: "2026-04-01",
        importSource: importSourceMap[input.migration],
        invoicePrefix: "INV/26-27/",
      })
      .returning();

    if (!createdCompany) {
      throw new Error("Failed to create workspace.");
    }

    const companyId = createdCompany.id;

    // 1. Owner membership before tenant RLS context
    await tx.insert(schema.membership).values({
      companyId,
      userId,
      role: "owner",
      isActive: true,
    });

    await tx.execute(
      sql`SELECT set_config('app.company_id', ${companyId}, true)`,
    );

    // 2. Seed FY 2026–27
    const [createdFy] = await tx
      .insert(schema.fiscalYear)
      .values({
        companyId,
        name: "FY 2026-27",
        startDate: "2026-04-01",
        endDate: "2027-03-31",
        isClosed: false,
      })
      .returning({ id: schema.fiscalYear.id });

    // 3. Seed standard Indian CoA & CGST/SGST/IGST state GST ledgers
    await ensureCompanyMasters({ tx, companyId, userId });

    if (createdFy?.id) {
      await tx
        .insert(schema.numberingSequence)
        .values({
          companyId,
          fiscalYearId: createdFy.id,
          voucherType: "sales",
          prefix: "INV/26-27/",
          currentValue: 0,
          padding: 4,
        })
        .onConflictDoNothing();
    }

    // 4. Seed AI industry sample ledgers safely (if provided)
    if (presets?.sampleLedgers && presets.sampleLedgers.length > 0) {
      for (const ledger of presets.sampleLedgers.slice(0, 6)) {
        const groupRows = (await tx.execute(sql`
          SELECT id FROM account_group
          WHERE company_id = ${companyId}::uuid
            AND LOWER(name) = LOWER(${ledger.group})
          LIMIT 1
        `)) as unknown as Array<{ id: string }>;

        const fallbackGroupRows = groupRows[0]
          ? groupRows
          : ((await tx.execute(sql`
              SELECT id FROM account_group
              WHERE company_id = ${companyId}::uuid
                AND name = 'Indirect Expenses'
              LIMIT 1
            `)) as unknown as Array<{ id: string }>);

        const groupId = fallbackGroupRows[0]?.id;
        if (!groupId) continue;

        await tx.execute(sql`
          INSERT INTO account (
            company_id, account_group_id, name, opening_balance,
            opening_balance_type, is_system, is_predefined, is_party
          )
          SELECT
            ${companyId}::uuid, ${groupId}::uuid, ${ledger.name.trim()},
            '0.00', 'Dr', false, false, false
          WHERE NOT EXISTS (
            SELECT 1 FROM account
            WHERE company_id = ${companyId}::uuid
              AND LOWER(name) = LOWER(${ledger.name.trim()})
          )
        `);
      }
    }

    // 5. Link importJob if uploaded
    if (input.importJobId) {
      await tx
        .update(schema.importJob)
        .set({ companyId, updatedAt: new Date() })
        .where(
          and(
            eq(schema.importJob.id, input.importJobId),
            eq(schema.importJob.userId, userId),
          ),
        );
    }

    // 6. Attach Free or Pro 14-day Trial plan in the existing subscription table
    const targetPlanName = input.planChoice === "pro_trial" ? "pro" : "free";
    let planRows = (await tx.execute(sql`
      SELECT id::text AS id, name FROM plan WHERE name = ${targetPlanName} LIMIT 1
    `)) as unknown as Array<{ id: string; name: string }>;

    if (!planRows[0]) {
      planRows = (await tx.execute(sql`
        INSERT INTO plan (name, display_name, promo_amount, sort_order)
        VALUES (
          ${targetPlanName},
          ${targetPlanName === "free" ? "Free" : "Pro"},
          ${targetPlanName === "free" ? 0 : 199},
          ${targetPlanName === "free" ? 0 : 3}
        )
        ON CONFLICT (name) DO UPDATE SET updated_at = NOW()
        RETURNING id::text AS id, name
      `)) as unknown as Array<{ id: string; name: string }>;
    }

    const planId = planRows[0]!.id;
    const subStatus: "active" | "trialing" =
      targetPlanName === "free" ? "active" : "trialing";

    if (targetPlanName === "free") {
      await tx.execute(sql`
        INSERT INTO subscription (
          company_id, plan_id, interval, status, current_period_start
        )
        VALUES (
          ${companyId}::uuid, ${planId}::uuid, 'monthly', 'active', NOW()
        )
      `);
    } else {
      const setupEnd = new Date(
        Date.now() + FREE_SETUP_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString();
      const trialEnd = new Date(
        Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString();
      await tx.execute(sql`
        INSERT INTO subscription (
          company_id, plan_id, interval, status,
          setup_ends_at, trial_ends_at, current_period_start, current_period_end,
          promo_applied, promo_plan_name,
          cashfree_subscription_id, cashfree_customer_id
        )
        VALUES (
          ${companyId}::uuid, ${planId}::uuid, ${input.billingInterval}, 'trialing',
          ${setupEnd}::timestamptz, ${trialEnd}::timestamptz, NOW(), ${trialEnd}::timestamptz,
          ${Boolean(verifiedSubId)}, ${verifiedSubId ? "pro" : null},
          ${verifiedSubId}, ${userId}
        )
      `);
    }

    // 7. Mark user onboarded & close draft
    await tx.execute(sql`
      UPDATE "user"
      SET primary_role = COALESCE(${input.roleIntent}, primary_role),
          onboarding_completed_at = COALESCE(onboarding_completed_at, NOW()),
          default_company_id = COALESCE(default_company_id, ${companyId}::uuid),
          updated_at = NOW()
      WHERE id = ${userId}
    `);

    await tx
      .update(schema.onboardingDrafts)
      .set({
        completedCompanyId: companyId,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.onboardingDrafts.id, input.draftId),
          eq(schema.onboardingDrafts.userId, userId),
        ),
      );

    await recordAuditLogInTx(tx, {
      companyId,
      userId,
      action: "ONBOARD_COMPANY_V2",
      entityType: "company",
      entityId: companyId,
      changes: {
        handle: cleanHandle,
        roleIntent: input.roleIntent,
        planChoice: input.planChoice,
        migration: input.migration,
        industryTags: input.industryTags,
      },
    });

    const out: CompleteOnboardingV2Result = {
      companyId,
      handle: cleanHandle,
      legalName: input.legalName.trim(),
      tradeName: effectiveTradeName,
      stateCode: resolvedStateCode,
      planName: targetPlanName,
      subscriptionStatus: subStatus,
      migration: input.migration,
      replayed: false,
    };

    await tx
      .insert(schema.idempotencyKey)
      .values({
        key: scopedIdempKey,
        response: JSON.stringify(out),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })
      .onConflictDoNothing();

    return out;
  });
}
