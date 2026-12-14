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
  ledger?: SmartLedgerContext | null;
  lineDescription?: string | null;
  documentDefaultCostCentreId?: string | null;
  documentDefaultProfitCentreId?: string | null;
  companyDefaultProfitCentreId?: string | null;
}

export interface SuggestCpcResult {
  costCentre: SmartSuggestion | null;
  profitCentre: SmartSuggestion | null;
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

export function isCentreValidForDate(
  centre: SmartCentreCandidate,
  postingDate?: string,
): boolean {
  if (centre.isSystem) return false;
  if (centre.status !== "active") return false;
  if (postingDate) {
    if (centre.validFrom && postingDate < centre.validFrom) return false;
    if (centre.validTo && postingDate > centre.validTo) return false;
  }
  return true;
}

function formatConfidenceLabel(confidence: number): string {
  return `${Math.round(confidence * 100)}% match`;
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
    confidenceLabel: formatConfidenceLabel(confidence),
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
  if (flowType === "sale" || flowType === "credit_note") return "selling";
  if (
    flowType === "purchase" ||
    flowType === "debit_note" ||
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
  const validCc = input.costCentres.filter((c) =>
    isCentreValidForDate(c, input.postingDate),
  );
  const validPc = input.profitCentres.filter((p) =>
    isCentreValidForDate(p, input.postingDate),
  );
  const ccById = new Map(validCc.map((c) => [c.id, c]));
  const pcById = new Map(validPc.map((p) => [p.id, p]));

  // 1. Resolve Cost Centre recommendation
  let costCentre: SmartSuggestion | null = null;

  const tryCc = (
    id: string | null | undefined,
    confidence: number,
    reason: string,
    source: SmartCpcSource,
  ) => {
    if (costCentre || !id) return;
    const hit = ccById.get(id);
    if (hit) {
      costCentre = buildSuggestion(hit, confidence, reason, source);
    }
  };

  tryCc(
    input.stockItem?.defaultCostCentreId,
    0.96,
    input.stockItem?.name
      ? `Default for item "${input.stockItem.name}"`
      : "From item master default",
    "item",
  );
  tryCc(
    input.stockGroup?.defaultCostCentreId,
    0.92,
    input.stockGroup?.name
      ? `From stock group "${input.stockGroup.name}"`
      : "From stock group default",
    "stock_group",
  );
  tryCc(
    input.godown?.defaultCostCentreId,
    0.94,
    `Linked to godown "${input.godown?.name ?? "selected"}"`,
    "godown",
  );
  tryCc(
    input.party?.defaultCostCentreId,
    0.92,
    input.party?.name
      ? `Default for party "${input.party.name}"`
      : "From party master",
    "party",
  );
  tryCc(
    input.party?.groupDefaultCostCentreId,
    0.87,
    "Inherited from party group",
    "party_group",
  );
  tryCc(
    input.ledger?.defaultCostCentreId,
    0.93,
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
    "From document header default",
    "document",
  );

  // Semantic keyword match across godown / party / item / ledger / description
  if (!costCentre && validCc.length > 0) {
    const sem = findSemanticCentreMatch(validCc, [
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
        `Matched with ${sem.matchedHint}`,
        "semantic",
      );
    }
  }

  // Flow / ledger functional type inference (only if unambiguous single match of that type)
  if (!costCentre && validCc.length > 0) {
    const isPurchaseFlow =
      input.flowType === "purchase" ||
      input.flowType === "purchase-order" ||
      input.flowType === "grn";
    const isSalesFlow =
      input.flowType === "sale" ||
      input.flowType === "sales" ||
      input.flowType === "sale-order";
    const isInventoryPurchase =
      isPurchaseFlow &&
      (!input.stockItem?.itemType || input.stockItem.itemType !== "service");

    if (!isInventoryPurchase) {
      const preferredType = inferPreferredCostCentreType(
        input.flowType,
        input.stockItem?.itemType,
        input.ledger?.name ?? input.lineDescription,
      );
      if (preferredType) {
        const typedMatches = validCc.filter((c) => {
          if (c.type !== preferredType) return false;
          if (
            isSalesFlow &&
            /\b(marketing|brand|advertising|demand\s*gen)\b/i.test(c.name)
          ) {
            return false;
          }
          return true;
        });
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

  // 2. Resolve Profit Centre recommendation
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
    0.96,
    input.stockItem?.name
      ? `Default for item "${input.stockItem.name}"`
      : "From item master default",
    "item",
  );
  tryPc(
    input.stockGroup?.defaultProfitCentreId,
    0.92,
    input.stockGroup?.name
      ? `From stock group "${input.stockGroup.name}"`
      : "From stock group default",
    "stock_group",
  );
  tryPc(
    input.godown?.defaultProfitCentreId,
    0.94,
    `Linked to godown "${input.godown?.name ?? "selected"}"`,
    "godown",
  );
  tryPc(
    input.party?.defaultProfitCentreId,
    0.91,
    input.party?.name
      ? `Default for party "${input.party.name}"`
      : "From party master",
    "party",
  );
  tryPc(
    input.party?.groupDefaultProfitCentreId,
    0.86,
    "Inherited from party group",
    "party_group",
  );
  tryPc(
    input.ledger?.defaultProfitCentreId,
    0.92,
    input.ledger?.name
      ? `Default for ledger "${input.ledger.name}"`
      : "From ledger master",
    "ledger",
  );
  tryPc(
    input.ledger?.groupDefaultProfitCentreId,
    0.87,
    "Inherited from account group",
    "ledger_group",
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

  tryPc(
    input.documentDefaultProfitCentreId,
    0.88,
    "From document header default",
    "document",
  );

  // Semantic match for Profit Centre (e.g. "Pune Depot" -> "Pune Branch" or "West Zone")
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
        `Matched with ${sem.matchedHint}`,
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

  return { costCentre, profitCentre };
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
        confidenceLabel: "96% match",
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
        confidenceLabel: "90% match",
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
        confidenceLabel: "84% match",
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
      confidenceLabel: "78% match",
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
      confidenceLabel: "95% match",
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
}): SmartSuggestion | null {
  const nonParty = input.accounts.filter((a) => !a.isParty && !a.isSystem);
  const byId = new Map(nonParty.map((a) => [a.id, a]));

  const isSalesFlow =
    input.flowType === "sale" || input.flowType === "credit_note";
  const preferredItemAccountId = isSalesFlow
    ? input.stockItem?.incomeAccountId
    : input.stockItem?.expenseAccountId;

  if (preferredItemAccountId) {
    const hit = byId.get(preferredItemAccountId);
    if (hit) {
      return {
        id: hit.id,
        name: hit.name,
        confidence: 0.96,
        confidenceLabel: "96% match",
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
      (a) => !a.nature || a.nature.toLowerCase() === targetNature,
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
          confidenceLabel: "85% match",
          reason: rule.reason,
          source: "semantic",
        };
      }
    }
  }

  return null;
}
