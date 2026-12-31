export interface SmartCentreCandidate {
  id: string;
  parentId?: string | null;
  code?: string | null;
  name: string;
  alias?: string | null;
  fullPathLabel?: string;
  type?: string | null;
  status: string;
  validFrom?: string | null;
  validTo?: string | null;
  isSystem?: boolean;
  defaultProfitCentreId?: string | null;
  lifecycleState?: string | null;
  lockActualPrimaryCosts?: boolean;
  lockActualRevenues?: boolean;
}

export interface SmartGodownCandidate {
  id: string;
  name: string;
  allowDirectStock?: boolean;
  isActive?: boolean;
  isDefault?: boolean;
  stateCode?: string | null;
  city?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
}

export interface SmartPartyContext {
  id?: string | null;
  name?: string | null;
  stateCode?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  groupDefaultCostCentreId?: string | null;
  groupDefaultProfitCentreId?: string | null;
}

export interface SmartItemContext {
  id?: string | null;
  name?: string | null;
  itemType?: "stock" | "service" | string | null;
  defaultGodownId?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  stockGroupId?: string | null;
  stockGroupName?: string | null;
  stockCategoryId?: string | null;
  stockCategoryName?: string | null;
  resolvedGroupCostCentreId?: string | null;
  resolvedGroupCostCentreName?: string | null;
  resolvedGroupProfitCentreId?: string | null;
  resolvedGroupProfitCentreName?: string | null;
  resolvedCategoryCostCentreId?: string | null;
  resolvedCategoryCostCentreName?: string | null;
  resolvedCategoryProfitCentreId?: string | null;
  resolvedCategoryProfitCentreName?: string | null;
  incomeAccountId?: string | null;
  expenseAccountId?: string | null;
}

export interface SmartStockGroupContext {
  id?: string | null;
  name?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
}

export interface SmartLedgerContext {
  id?: string | null;
  name?: string | null;
  nature?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  groupDefaultCostCentreId?: string | null;
  groupDefaultProfitCentreId?: string | null;
}

export type SmartCpcSource =
  | "item"
  | "stock_group"
  | "stock_category"
  | "godown"
  | "party"
  | "party_group"
  | "ledger"
  | "ledger_group"
  | "document"
  | "cost_centre_cascade"
  | "semantic"
  | "flow_type"
  | "company";

export interface SmartSuggestion {
  id: string;
  name: string;
  confidence: number;
  confidenceLabel: string;
  reason: string;
  source: SmartCpcSource;
}

export interface SuggestCpcInput {
  flowType?: string;
  postingDate?: string;
  costCentres: readonly SmartCentreCandidate[];
  profitCentres: readonly SmartCentreCandidate[];
  selectedCostCentreId?: string | null;
  party?: SmartPartyContext | null;
  godown?: SmartGodownCandidate | null;
  stockItem?: SmartItemContext | null;
  stockGroup?: SmartStockGroupContext | null;
  stockCategory?: SmartStockGroupContext | null;
  ledger?: SmartLedgerContext | null;
  lineDescription?: string | null;
  upstreamCostCentreId?: string | null;
  upstreamProfitCentreId?: string | null;
  upstreamDocumentLabel?: string | null;
  documentDefaultCostCentreId?: string | null;
  documentDefaultProfitCentreId?: string | null;
  companyDefaultProfitCentreId?: string | null;
}

export interface SuggestCpcResult {
  costCentre: SmartSuggestion | null;
  profitCentre: SmartSuggestion | null;
  recommendedCostCentreNa?: boolean;
  naReason?: string | null;
  sharedOverheadNote?: string | null;
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "pvt",
  "ltd",
  "llp",
  "inc",
  "private",
  "limited",
  "india",
  "traders",
  "trading",
  "enterprise",
  "enterprises",
  "industry",
  "industries",
  "industrial",
  "solution",
  "solutions",
  "service",
  "services",
  "supply",
  "supplies",
  "product",
  "products",
  "general",
  "global",
  "national",
  "international",
  "corp",
  "corporation",
  "company",
  "associates",
  "agency",
  "agencies",
  "dealer",
  "dealers",
  "distributor",
  "distributors",
  "wholesaler",
  "wholesalers",
  "retailer",
  "retailers",
  "manufacturing",
  "works",
  "pack",
  "packs",
  "box",
  "boxes",
  "pcs",
  "nos",
  "account",
  "ledger",
  "group",
  "unit",
  "hub",
  "depot",
  "warehouse",
  "godown",
  "store",
  "branch",
  "centre",
  "center",
  "cost",
  "profit",
  "expenses",
  "expense",
  "income",
  "a/c",
]);

function tokenize(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

const MARKETING_DEMAND_GEN_RE =
  /\b(marketing|brand|advertising|ad\s*spend|demand\s*gen|promotion|promo)\b/i;

const SHARED_OVERHEAD_RE =
  /\b(hq\s*rent|office\s*rent|head\s*office|rent|staff\s*salary|salaries|wages|payroll|audit|legal|general\s*overhead)\b/i;

export function isCentreValidForDate(
  centre: SmartCentreCandidate,
  postingDate?: string,
): boolean {
  if (centre.isSystem) return false;
  if (centre.status !== "active") return false;
  if (
    centre.lifecycleState &&
    centre.lifecycleState.toUpperCase() !== "ACTIVE"
  ) {
    return false;
  }
  if (postingDate) {
    if (centre.validFrom && postingDate < centre.validFrom) return false;
    if (centre.validTo && postingDate > centre.validTo) return false;
  }
  return true;
}

function formatConfidenceLabel(
  confidence: number,
  source?: SmartCpcSource,
): string {
  if (
    source === "item" ||
    source === "stock_group" ||
    source === "stock_category" ||
    source === "godown" ||
    source === "party" ||
    source === "party_group" ||
    source === "ledger" ||
    source === "ledger_group" ||
    source === "document" ||
    source === "cost_centre_cascade"
  ) {
    return "Rule";
  }
  if (confidence >= 0.85) return "High";
  if (confidence >= 0.65) return "Medium";
  return "Low";
}

function buildSuggestion(
  centre: SmartCentreCandidate | undefined,
  confidence: number,
  reason: string,
  source: SmartCpcSource,
): SmartSuggestion | null {
  if (!centre) return null;
  return {
    id: centre.id,
    name: centre.fullPathLabel || centre.name,
    confidence,
    confidenceLabel: formatConfidenceLabel(confidence, source),
    reason,
    source,
  };
}

function findSemanticCentreMatch(
  centres: readonly SmartCentreCandidate[],
  hints: Array<{ text: string | null | undefined; label: string }>,
): { centre: SmartCentreCandidate; matchedHint: string; score: number } | null {
  const hintTokenSets = hints
    .map((h) => ({ label: h.label, tokens: new Set(tokenize(h.text)) }))
    .filter((h) => h.tokens.size > 0);
  if (hintTokenSets.length === 0) return null;

  let best: {
    centre: SmartCentreCandidate;
    matchedHint: string;
    score: number;
  } | null = null;

  for (const centre of centres) {
    const centreTokens = new Set([
      ...tokenize(centre.name),
      ...tokenize(centre.alias),
      ...tokenize(centre.code),
      ...tokenize(centre.fullPathLabel),
    ]);
    if (centreTokens.size === 0) continue;

    for (const h of hintTokenSets) {
      let overlap = 0;
      for (const t of h.tokens) {
        if (centreTokens.has(t)) overlap++;
      }
      if (overlap > 0 && (!best || overlap > best.score)) {
        best = { centre, matchedHint: h.label, score: overlap };
      }
    }
  }
  return best;
}

function inferPreferredCostCentreType(
  flowType?: string,
  itemType?: string | null,
  ledgerName?: string | null,
): string | null {
  const nameLower = (ledgerName ?? "").toLowerCase();
  if (
    /\b(marketing|advert|promo|commission|freight outward|sales|showroom|dispatch|delivery)\b/.test(
      nameLower,
    )
  ) {
    return "selling";
  }
  if (
    /\b(raw material|job work|factory|manufacturing|machining|production|freight inward|carriage)\b/.test(
      nameLower,
    )
  ) {
    return "production";
  }
  if (
    /\b(rent|salary|audit|legal|software|saas|internet|telephone|electricity|office|admin|stationery)\b/.test(
      nameLower,
    )
  ) {
    return "administration";
  }
  if (itemType === "service") return "service";
  if (
    flowType === "sale" ||
    flowType === "sales" ||
    flowType === "credit_note" ||
    flowType === "credit-note" ||
    flowType === "sale-return" ||
    flowType === "sale_return"
  ) {
    return "selling";
  }
  if (
    flowType === "purchase" ||
    flowType === "purchase-order" ||
    flowType === "purchase_order" ||
    flowType === "debit_note" ||
    flowType === "debit-note" ||
    flowType === "purchase-return" ||
    flowType === "purchase_return" ||
    flowType === "po" ||
    flowType === "grn"
  ) {
    return "production";
  }
  return null;
}

/**
 * Deterministic + heuristic AI recommendation engine for Cost Centres & Profit Centres.
 * Combines explicit master defaults (Item, Stock Group, Godown, Party, Ledger, Document),
 * Cost-Centre -> Profit-Centre cascades, and semantic / flow-type inference.
 */
export function suggestCpcForContext(input: SuggestCpcInput): SuggestCpcResult {
  const isPurchaseFlow =
    input.flowType === "purchase" ||
    input.flowType === "purchase-order" ||
    input.flowType === "purchase_order" ||
    input.flowType === "grn" ||
    input.flowType === "debit_note" ||
    input.flowType === "debit-note" ||
    input.flowType === "purchase-return" ||
    input.flowType === "purchase_return";
  const isSalesFlow =
    input.flowType === "sale" ||
    input.flowType === "sales" ||
    input.flowType === "sale-order" ||
    input.flowType === "sales_order" ||
    input.flowType === "credit_note" ||
    input.flowType === "credit-note" ||
    input.flowType === "sale-return" ||
    input.flowType === "sale_return";

  const validCc = input.costCentres.filter((c) => {
    if (!isCentreValidForDate(c, input.postingDate)) return false;
    if (isSalesFlow && c.lockActualRevenues) return false;
    if (isPurchaseFlow && c.lockActualPrimaryCosts) return false;
    return true;
  });
  const salesSafeCc = isSalesFlow
    ? validCc.filter((c) => !MARKETING_DEMAND_GEN_RE.test(c.name))
    : validCc;
  const validPc = input.profitCentres.filter((p) => {
    if (!isCentreValidForDate(p, input.postingDate)) return false;
    if (isSalesFlow && p.lockActualRevenues) return false;
    if (isPurchaseFlow && p.lockActualPrimaryCosts) return false;
    return true;
  });
  const ccById = new Map(salesSafeCc.map((c) => [c.id, c]));
  const pcById = new Map(validPc.map((p) => [p.id, p]));

  const isPurchaseStockLedger =
    /\b(purchase|purchases|stock[-\s]?in[-\s]?trade|raw\s+material)\b/i.test(
      input.ledger?.name ?? "",
    );
  const isInventoryPurchase =
    isPurchaseFlow &&
    (isPurchaseStockLedger ||
      (Boolean(input.stockItem) && input.stockItem?.itemType !== "service") ||
      (!input.stockItem && !input.ledger));

  const ledgerOrDesc = `${input.ledger?.name ?? ""} ${input.lineDescription ?? ""}`;
  const sharedOverheadNote =
    SHARED_OVERHEAD_RE.test(ledgerOrDesc) &&
    (!input.ledger?.nature || input.ledger.nature === "expense")
      ? "General overhead (e.g. HQ Rent / Staff Salary) — assign to a Shared/HO Profit Centre or distribute via Period-End Allocation Cycle."
      : null;

  // 1. Resolve Cost Centre recommendation
  let costCentre: SmartSuggestion | null = null;
  let recommendedCostCentreNa = false;
  let naReason: string | null = null;

  const tryCc = (
    id: string | null | undefined,
    confidence: number,
    reason: string,
    source: SmartCpcSource,
  ) => {
    if (costCentre || recommendedCostCentreNa || !id) return;
    const hit = ccById.get(id);
    if (hit) {
      costCentre = buildSuggestion(hit, confidence, reason, source);
    }
  };

  // Purchase of resale/tracked stock items -> Real Cost Centre is N/A (excluded from P&L expense centres)
  if (isInventoryPurchase) {
    recommendedCostCentreNa = true;
    naReason = "Inventory stock-in-trade purchases default to Cost Centre N/A";
  }

  if (!recommendedCostCentreNa) {
    tryCc(
      input.stockItem?.defaultCostCentreId,
      0.98,
      "From item master",
      "item",
    );
    const groupCcId =
      input.stockGroup?.defaultCostCentreId ??
      input.stockItem?.resolvedGroupCostCentreId;
    const groupCcName =
      input.stockGroup?.name ??
      input.stockItem?.resolvedGroupCostCentreName ??
      input.stockItem?.stockGroupName;
    tryCc(
      groupCcId,
      0.95,
      groupCcName ? `From stock group: ${groupCcName}` : "From stock group",
      "stock_group",
    );
    const catCcId =
      input.stockCategory?.defaultCostCentreId ??
      input.stockItem?.resolvedCategoryCostCentreId;
    const catCcName =
      input.stockCategory?.name ??
      input.stockItem?.resolvedCategoryCostCentreName ??
      input.stockItem?.stockCategoryName;
    tryCc(
      catCcId,
      0.94,
      catCcName ? `From category: ${catCcName}` : "From category",
      "stock_category",
    );
    tryCc(
      input.upstreamCostCentreId,
      0.93,
      `From ${input.upstreamDocumentLabel ?? "linked document"}`,
      "document",
    );
    tryCc(
      input.ledger?.defaultCostCentreId,
      0.92,
      input.ledger?.name
        ? `Default for ledger "${input.ledger.name}"`
        : "From ledger master",
      "ledger",
    );
    tryCc(
      input.ledger?.groupDefaultCostCentreId,
      0.88,
      "Inherited from account group",
      "ledger_group",
    );
    tryCc(
      input.documentDefaultCostCentreId,
      0.89,
      "From header default",
      "document",
    );
    tryCc(
      input.godown?.defaultCostCentreId,
      0.87,
      `Linked to godown "${input.godown?.name ?? "selected"}"`,
      "godown",
    );
    tryCc(
      input.party?.defaultCostCentreId,
      0.86,
      input.party?.name
        ? `Default for party "${input.party.name}"`
        : "From party master",
      "party",
    );
    tryCc(
      input.party?.groupDefaultCostCentreId,
      0.84,
      "Inherited from party group",
      "party_group",
    );
  }

  // Semantic keyword match across godown / party / item / ledger / description
  if (!costCentre && !recommendedCostCentreNa && salesSafeCc.length > 0) {
    const sem = findSemanticCentreMatch(salesSafeCc, [
      { text: input.godown?.name, label: `godown "${input.godown?.name}"` },
      { text: input.godown?.city, label: `city "${input.godown?.city}"` },
      { text: input.party?.name, label: `party "${input.party?.name}"` },
      {
        text: input.stockItem?.name,
        label: `item "${input.stockItem?.name}"`,
      },
      { text: input.ledger?.name, label: `ledger "${input.ledger?.name}"` },
      { text: input.lineDescription, label: "line description" },
    ]);
    if (sem) {
      costCentre = buildSuggestion(
        sem.centre,
        sem.score >= 2 ? 0.86 : 0.79,
        "Auto-matched",
        "semantic",
      );
    }
  }

  // Flow / ledger functional type inference (only if unambiguous single match of that type)
  if (!costCentre && !recommendedCostCentreNa && salesSafeCc.length > 0) {
    if (!isInventoryPurchase) {
      const preferredType = inferPreferredCostCentreType(
        input.flowType,
        input.stockItem?.itemType,
        input.ledger?.name ?? input.lineDescription,
      );
      if (preferredType) {
        const typedMatches = salesSafeCc.filter(
          (c) => c.type === preferredType,
        );
        if (typedMatches.length === 1) {
          costCentre = buildSuggestion(
            typedMatches[0],
            0.76,
            `Matches ${preferredType} department for this ${input.flowType ?? "entry"}`,
            "flow_type",
          );
        }
      }
    }
  }

  // 2. Deterministic Profit Centre Resolution:
  //    Item -> Stock Group hierarchy -> Stock Category -> Upstream Doc -> Explicit Header -> AI/Fallback
  let profitCentre: SmartSuggestion | null = null;

  const tryPc = (
    id: string | null | undefined,
    confidence: number,
    reason: string,
    source: SmartCpcSource,
  ) => {
    if (profitCentre || !id) return;
    const hit = pcById.get(id);
    if (hit) {
      profitCentre = buildSuggestion(hit, confidence, reason, source);
    }
  };

  tryPc(
    input.stockItem?.defaultProfitCentreId,
    0.99,
    "From item master",
    "item",
  );
  const groupPcId =
    input.stockGroup?.defaultProfitCentreId ??
    input.stockItem?.resolvedGroupProfitCentreId;
  const groupPcName =
    input.stockGroup?.name ??
    input.stockItem?.resolvedGroupProfitCentreName ??
    input.stockItem?.stockGroupName;
  tryPc(
    groupPcId,
    0.97,
    groupPcName ? `From stock group: ${groupPcName}` : "From stock group",
    "stock_group",
  );
  const catPcId =
    input.stockCategory?.defaultProfitCentreId ??
    input.stockItem?.resolvedCategoryProfitCentreId;
  const catPcName =
    input.stockCategory?.name ??
    input.stockItem?.resolvedCategoryProfitCentreName ??
    input.stockItem?.stockCategoryName;
  tryPc(
    catPcId,
    0.96,
    catPcName ? `From category: ${catPcName}` : "From category",
    "stock_category",
  );
  tryPc(
    input.upstreamProfitCentreId,
    0.95,
    `From ${input.upstreamDocumentLabel ?? "linked document"}`,
    "document",
  );
  tryPc(
    input.documentDefaultProfitCentreId,
    0.93,
    "From header default",
    "document",
  );
  tryPc(
    input.ledger?.defaultProfitCentreId,
    0.91,
    input.ledger?.name
      ? `Default for ledger "${input.ledger.name}"`
      : "From ledger master",
    "ledger",
  );
  tryPc(
    input.ledger?.groupDefaultProfitCentreId,
    0.88,
    "Inherited from account group",
    "ledger_group",
  );
  tryPc(
    input.godown?.defaultProfitCentreId,
    0.87,
    `Linked to godown "${input.godown?.name ?? "selected"}"`,
    "godown",
  );
  tryPc(
    input.party?.defaultProfitCentreId,
    0.86,
    input.party?.name
      ? `Default for party "${input.party.name}"`
      : "From party master",
    "party",
  );
  tryPc(
    input.party?.groupDefaultProfitCentreId,
    0.84,
    "Inherited from party group",
    "party_group",
  );

  // Cascade from the resolved AI cost centre if it links to a profit centre
  if (!profitCentre && costCentre) {
    const resolvedCc = ccById.get((costCentre as SmartSuggestion).id);
    if (resolvedCc?.defaultProfitCentreId) {
      tryPc(
        resolvedCc.defaultProfitCentreId,
        0.9,
        `Linked to suggested cost centre "${resolvedCc.name}"`,
        "cost_centre_cascade",
      );
    }
  }

  // Semantic match for Profit Centre (ONLY when deterministic item/group/category/doc masters didn't match)
  if (!profitCentre && validPc.length > 0) {
    const sem = findSemanticCentreMatch(validPc, [
      { text: input.godown?.name, label: `godown "${input.godown?.name}"` },
      { text: input.godown?.city, label: `city "${input.godown?.city}"` },
      { text: input.party?.name, label: `party "${input.party?.name}"` },
      {
        text: input.stockItem?.name,
        label: `item "${input.stockItem?.name}"`,
      },
      { text: input.ledger?.name, label: `ledger "${input.ledger?.name}"` },
    ]);
    if (sem) {
      profitCentre = buildSuggestion(
        sem.centre,
        sem.score >= 2 ? 0.85 : 0.78,
        "Auto-matched",
        "semantic",
      );
    }
  }

  // Company default Profit Centre fallback
  tryPc(
    input.companyDefaultProfitCentreId,
    0.72,
    "Company default profit centre",
    "company",
  );

  return {
    costCentre,
    profitCentre,
    recommendedCostCentreNa,
    naReason,
    sharedOverheadNote,
  };
}

export interface SuggestGodownInput {
  godowns: readonly SmartGodownCandidate[];
  stockItem?: SmartItemContext | null;
  party?: SmartPartyContext | null;
  headerGodownId?: string | null;
}

export function suggestGodownForContext(
  input: SuggestGodownInput,
): SmartSuggestion | null {
  const directActive = input.godowns.filter(
    (g) => g.isActive !== false && g.allowDirectStock !== false,
  );
  if (directActive.length === 0) return null;
  const byId = new Map(directActive.map((g) => [g.id, g]));

  if (input.stockItem?.defaultGodownId) {
    const hit = byId.get(input.stockItem.defaultGodownId);
    if (hit) {
      return {
        id: hit.id,
        name: hit.name,
        confidence: 0.96,
        confidenceLabel: formatConfidenceLabel(0.96, "item"),
        reason: input.stockItem.name
          ? `Default godown for "${input.stockItem.name}"`
          : "From item master default",
        source: "item",
      };
    }
  }

  if (input.headerGodownId) {
    const hit = byId.get(input.headerGodownId);
    if (hit) {
      return {
        id: hit.id,
        name: hit.name,
        confidence: 0.9,
        confidenceLabel: formatConfidenceLabel(0.9, "document"),
        reason: "Matches document header godown",
        source: "document",
      };
    }
  }

  if (input.party?.stateCode) {
    const stateMatch = directActive.find(
      (g) => g.stateCode && g.stateCode === input.party?.stateCode,
    );
    if (stateMatch) {
      return {
        id: stateMatch.id,
        name: stateMatch.name,
        confidence: 0.84,
        confidenceLabel: formatConfidenceLabel(0.84, "semantic"),
        reason: `Located in party state (${input.party.stateCode})`,
        source: "semantic",
      };
    }
  }

  const companyDefault = directActive.find((g) => g.isDefault);
  if (companyDefault) {
    return {
      id: companyDefault.id,
      name: companyDefault.name,
      confidence: 0.78,
      confidenceLabel: formatConfidenceLabel(0.78, "company"),
      reason: "Primary default godown",
      source: "company",
    };
  }

  if (directActive.length === 1) {
    const only = directActive[0]!;
    return {
      id: only.id,
      name: only.name,
      confidence: 0.95,
      confidenceLabel: formatConfidenceLabel(0.95, "company"),
      reason: "Only active stock godown",
      source: "company",
    };
  }

  return null;
}

export interface SmartLedgerCandidate {
  id: string;
  name: string;
  nature?: string | null;
  isParty?: boolean;
  isSystem?: boolean;
}

const LEDGER_KEYWORD_RULES: Array<{
  pattern: RegExp;
  preferredLedgerTokens: string[];
  reason: string;
}> = [
  {
    pattern:
      /\b(freight|courier|shipping|logistics|transport|delivery|cartage)\b/i,
    preferredLedgerTokens: [
      "freight",
      "courier",
      "carriage",
      "logistics",
      "transport",
    ],
    reason: "Logistics / freight description match",
  },
  {
    pattern: /\b(rent|lease|warehouse rent|office rent)\b/i,
    preferredLedgerTokens: ["rent", "lease"],
    reason: "Rent / lease keyword match",
  },
  {
    pattern:
      /\b(software|saas|cloud|aws|azure|gcp|subscription|hosting|domain)\b/i,
    preferredLedgerTokens: ["software", "saas", "it", "subscription", "cloud"],
    reason: "Software / SaaS keyword match",
  },
  {
    pattern:
      /\b(consult|audit|legal|advocate|chartered|professional|advisory)\b/i,
    preferredLedgerTokens: ["professional", "consult", "legal", "audit"],
    reason: "Professional fees keyword match",
  },
  {
    pattern:
      /\b(electricity|power|water|internet|broadband|telephone|mobile|utility)\b/i,
    preferredLedgerTokens: [
      "electricity",
      "power",
      "internet",
      "telephone",
      "utility",
    ],
    reason: "Utility expense keyword match",
  },
  {
    pattern: /\b(travel|flight|train|hotel|conveyance|fuel|petrol|diesel)\b/i,
    preferredLedgerTokens: ["travel", "conveyance", "fuel"],
    reason: "Travel / conveyance keyword match",
  },
  {
    pattern: /\b(repair|maintenance|service charge|amc)\b/i,
    preferredLedgerTokens: ["repair", "maintenance"],
    reason: "Repairs & maintenance match",
  },
];

export function suggestLedgerForLineContext(input: {
  flowType?: string;
  stockItem?: SmartItemContext | null;
  description?: string | null;
  accounts: readonly SmartLedgerCandidate[];
  isImport?: boolean;
  supplyType?: string | null;
  supplierCountry?: string | null;
  billOfEntryNumber?: string | null;
}): SmartSuggestion | null {
  const isImport =
    input.isImport === true ||
    input.supplyType?.trim().toUpperCase() === "IMPORT" ||
    input.supplyType?.trim().toUpperCase() === "IMPORT_GOODS" ||
    input.supplyType?.trim().toUpperCase() === "IMPORT_SERVICES" ||
    Boolean(
      input.supplierCountry &&
      !["IN", "INDIA"].includes(input.supplierCountry.trim().toUpperCase()),
    ) ||
    Boolean(input.billOfEntryNumber?.trim());

  const isImportAccount = (a: SmartLedgerCandidate) =>
    /\bimports?\b/i.test(a.name);

  const nonParty = input.accounts.filter((a) => !a.isParty && !a.isSystem);
  const byId = new Map(nonParty.map((a) => [a.id, a]));

  const isSalesFlow =
    input.flowType === "sale" ||
    input.flowType === "sales" ||
    input.flowType === "credit_note" ||
    input.flowType === "credit-note" ||
    input.flowType === "sale-return" ||
    input.flowType === "sale_return";
  const preferredItemAccountId = isSalesFlow
    ? input.stockItem?.incomeAccountId
    : input.stockItem?.expenseAccountId;

  if (preferredItemAccountId) {
    const hit = byId.get(preferredItemAccountId);
    const blockedImportOnDomestic =
      !isSalesFlow && !isImport && hit && isImportAccount(hit);
    if (hit && !blockedImportOnDomestic) {
      return {
        id: hit.id,
        name: hit.name,
        confidence: 0.96,
        confidenceLabel: formatConfidenceLabel(0.96, "item"),
        reason: isSalesFlow
          ? "Item default income ledger"
          : "Item default expense ledger",
        source: "item",
      };
    }
  }

  const desc = (input.description ?? "").trim();
  if (desc.length >= 3) {
    const targetNature = isSalesFlow ? "income" : "expense";
    const candidates = nonParty.filter(
      (a) =>
        (!a.nature || a.nature.toLowerCase() === targetNature) &&
        (isSalesFlow || isImport || !isImportAccount(a)),
    );
    for (const rule of LEDGER_KEYWORD_RULES) {
      if (!rule.pattern.test(desc)) continue;
      const hit = candidates.find((a) => {
        const lower = a.name.toLowerCase();
        return rule.preferredLedgerTokens.some((tok) => lower.includes(tok));
      });
      if (hit) {
        return {
          id: hit.id,
          name: hit.name,
          confidence: 0.85,
          confidenceLabel: formatConfidenceLabel(0.85, "semantic"),
          reason: rule.reason,
          source: "semantic",
        };
      }
    }
  }

  return null;
}

export interface SmartStockGroupMaster extends SmartStockGroupContext {
  id: string;
  name: string;
  parentId?: string | null;
  alias?: string | null;
  defaultHsnSac?: string | null;
  defaultGstRate?: string | null;
  defaultGstTaxability?: string | null;
}

export interface SmartUnitMaster {
  id: string;
  name: string;
  symbol?: string | null;
}

export interface SmartStockItemDefaultsResult {
  stockGroup: SmartSuggestion | null;
  profitCentre: SmartSuggestion | null;
  uom: {
    id: string;
    name: string;
    symbol: string | null;
    confidenceLabel: string;
    reason: string;
  } | null;
  /** Strictly inherited from matched Stock Group configured defaults; never invented. */
  hsnSac: string | null;
  gstRate: string | null;
  gstTaxability: string | null;
}

export function suggestStockItemDefaultsForContext(input: {
  itemName: string;
  itemType?: "stock" | "service" | string | null;
  postingDate?: string;
  stockGroups: readonly SmartStockGroupMaster[];
  existingItems?: ReadonlyArray<{
    name: string;
    stockGroupId?: string | null;
    unitId?: string | null;
  }>;
  units: readonly SmartUnitMaster[];
  profitCentres: readonly SmartCentreCandidate[];
}): SmartStockItemDefaultsResult {
  const tokens = new Set(tokenize(input.itemName));
  const groupById = new Map(input.stockGroups.map((g) => [g.id, g]));
  const validPcById = new Map(
    input.profitCentres
      .filter((p) => isCentreValidForDate(p, input.postingDate))
      .map((p) => [p.id, p]),
  );
  const unitById = new Map(input.units.map((u) => [u.id, u]));

  let matchedGroup: SmartStockGroupMaster | null = null;
  let groupConfidence = 0;
  let groupReason = "";
  let groupSource: SmartCpcSource = "stock_group";

  if (tokens.size > 0) {
    let bestOverlap = 0;
    for (const g of input.stockGroups) {
      const gTokens = new Set([...tokenize(g.name), ...tokenize(g.alias)]);
      let overlap = 0;
      for (const t of tokens) {
        if (gTokens.has(t)) overlap++;
      }
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        matchedGroup = g;
        groupConfidence = overlap >= 2 ? 0.91 : 0.85;
        groupReason = `Matched stock group "${g.name}"`;
        groupSource = "stock_group";
      }
    }

    if (!matchedGroup && input.existingItems) {
      let bestSiblingOverlap = 0;
      for (const it of input.existingItems) {
        if (!it.stockGroupId || !groupById.has(it.stockGroupId)) continue;
        const iTokens = new Set(tokenize(it.name));
        let overlap = 0;
        for (const t of tokens) {
          if (iTokens.has(t)) overlap++;
        }
        if (overlap > bestSiblingOverlap) {
          bestSiblingOverlap = overlap;
          matchedGroup = groupById.get(it.stockGroupId)!;
          groupConfidence = overlap >= 2 ? 0.87 : 0.78;
          groupReason = `Similar to items in "${matchedGroup.name}"`;
          groupSource = "semantic";
        }
      }
    }
  }

  let profitCentre: SmartSuggestion | null = null;
  let hsnSac: string | null = null;
  let gstRate: string | null = null;
  let gstTaxability: string | null = null;

  if (matchedGroup) {
    const visited = new Set<string>();
    let cur: SmartStockGroupMaster | undefined = matchedGroup;
    while (cur && !visited.has(cur.id)) {
      visited.add(cur.id);
      if (!profitCentre && cur.defaultProfitCentreId) {
        const pc = validPcById.get(cur.defaultProfitCentreId);
        if (pc) {
          profitCentre = buildSuggestion(
            pc,
            0.92,
            `Inherited from stock group "${cur.name}"`,
            "stock_group",
          );
        }
      }
      if (!hsnSac && cur.defaultHsnSac) hsnSac = cur.defaultHsnSac;
      if (!gstRate && cur.defaultGstRate) gstRate = cur.defaultGstRate;
      if (!gstTaxability && cur.defaultGstTaxability) {
        gstTaxability = cur.defaultGstTaxability;
      }
      cur = cur.parentId ? groupById.get(cur.parentId) : undefined;
    }
  }

  let uom: SmartStockItemDefaultsResult["uom"] = null;
  if (matchedGroup && input.existingItems) {
    const counts = new Map<string, number>();
    for (const it of input.existingItems) {
      if (
        it.stockGroupId === matchedGroup.id &&
        it.unitId &&
        unitById.has(it.unitId)
      ) {
        counts.set(it.unitId, (counts.get(it.unitId) ?? 0) + 1);
      }
    }
    let bestUid = "";
    let bestCnt = 0;
    for (const [uid, cnt] of counts.entries()) {
      if (cnt > bestCnt) {
        bestUid = uid;
        bestCnt = cnt;
      }
    }
    if (bestUid) {
      const u = unitById.get(bestUid)!;
      uom = {
        id: u.id,
        name: u.name,
        symbol: u.symbol ?? null,
        confidenceLabel: bestCnt >= 2 ? "High" : "Medium",
        reason: `Common UOM in "${matchedGroup.name}"`,
      };
    }
  }
  if (!uom) {
    const stdUnit =
      input.units.find((u) =>
        /^(nos|pcs|units?|each)$/i.test(u.symbol ?? u.name),
      ) ??
      (input.itemType === "service"
        ? input.units.find((u) =>
            /^(hrs?|hours?|nos|service)$/i.test(u.symbol ?? u.name),
          )
        : undefined);
    if (stdUnit) {
      uom = {
        id: stdUnit.id,
        name: stdUnit.name,
        symbol: stdUnit.symbol ?? null,
        confidenceLabel: "Medium",
        reason: "Standard company unit",
      };
    }
  }

  return {
    stockGroup: matchedGroup
      ? {
          id: matchedGroup.id,
          name: matchedGroup.name,
          confidence: groupConfidence,
          confidenceLabel: formatConfidenceLabel(groupConfidence, groupSource),
          reason: groupReason,
          source: groupSource,
        }
      : null,
    profitCentre,
    uom,
    hsnSac,
    gstRate,
    gstTaxability,
  };
}

export interface SmartPaymentTermsResult {
  creditDays: number;
  dueDate: string;
  confidence: number;
  confidenceLabel: string;
  reason: string;
  source: "party" | "semantic";
}

export function suggestPaymentTermsForContext(input: {
  postingDate: string;
  party?: (SmartPartyContext & { creditPeriodDays?: number | null }) | null;
  recentCreditDays?: readonly number[];
}): SmartPaymentTermsResult | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.postingDate)) return null;
  const addDays = (days: number) => {
    const [y, m, d] = input.postingDate.split("-");
    const dt = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d) + days));
    return dt.toISOString().slice(0, 10);
  };

  if (
    typeof input.party?.creditPeriodDays === "number" &&
    input.party.creditPeriodDays > 0
  ) {
    const days = input.party.creditPeriodDays;
    return {
      creditDays: days,
      dueDate: addDays(days),
      confidence: 0.96,
      confidenceLabel: "Rule",
      reason: `Party master credit period (${days} days)`,
      source: "party",
    };
  }

  const validRecent = (input.recentCreditDays ?? []).filter(
    (d) => Number.isInteger(d) && d >= 0 && d <= 365,
  );
  if (validRecent.length >= 2) {
    const freq = new Map<number, number>();
    for (const d of validRecent) freq.set(d, (freq.get(d) ?? 0) + 1);
    let bestD = 0;
    let bestC = 0;
    for (const [d, c] of freq.entries()) {
      if (c > bestC) {
        bestD = d;
        bestC = c;
      }
    }
    const ratio = bestC / validRecent.length;
    if (ratio >= 0.6) {
      return {
        creditDays: bestD,
        dueDate: addDays(bestD),
        confidence: ratio,
        confidenceLabel: ratio >= 0.85 ? "High" : "Medium",
        reason: `Recent vouchers used ${bestD}-day terms`,
        source: "semantic",
      };
    }
  }

  return null;
}

export interface SmartSplitTemplateCandidate {
  id: string;
  name: string;
  costCategoryId?: string | null;
  rows: Array<{
    costCentreId: string;
    costCentreName?: string;
    percent: string;
  }>;
  isActive?: boolean;
}

export interface SmartSplitTemplateResult {
  id: string;
  name: string;
  costCategoryId: string | null;
  rows: SmartSplitTemplateCandidate["rows"];
  confidence: number;
  confidenceLabel: string;
  reason: string;
}

export function suggestSplitTemplateForContext(input: {
  templates: readonly SmartSplitTemplateCandidate[];
  costCentres: readonly SmartCentreCandidate[];
  postingDate?: string;
  ledgerName?: string | null;
  partyName?: string | null;
  description?: string | null;
}): SmartSplitTemplateResult | null {
  const validCcIds = new Set(
    input.costCentres
      .filter((c) => isCentreValidForDate(c, input.postingDate))
      .map((c) => c.id),
  );
  const validTemplates = input.templates.filter(
    (t) =>
      t.isActive !== false &&
      t.rows.length > 0 &&
      t.rows.every((r) => validCcIds.has(r.costCentreId)),
  );
  if (validTemplates.length === 0) return null;

  const contextTokens = new Set([
    ...tokenize(input.ledgerName),
    ...tokenize(input.partyName),
    ...tokenize(input.description),
  ]);
  if (contextTokens.size === 0) return null;

  let best: { tpl: SmartSplitTemplateCandidate; score: number } | null = null;
  for (const tpl of validTemplates) {
    const tplTokens = new Set(tokenize(tpl.name));
    let overlap = 0;
    for (const t of tplTokens) {
      if (contextTokens.has(t)) overlap++;
    }
    if (overlap > 0 && (!best || overlap > best.score)) {
      best = { tpl, score: overlap };
    }
  }
  if (!best) return null;

  const confidence = best.score >= 2 ? 0.9 : 0.82;
  return {
    id: best.tpl.id,
    name: best.tpl.name,
    costCategoryId: best.tpl.costCategoryId ?? null,
    rows: best.tpl.rows,
    confidence,
    confidenceLabel: formatConfidenceLabel(confidence),
    reason: `Matches split template "${best.tpl.name}"`,
  };
}
