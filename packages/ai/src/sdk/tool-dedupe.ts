/**
 * Per-turn read-only tool deduplication cache.
 * Prevents Scout from burning redundant steps re-running identical lookups
 * (e.g. HSN/SAC rate checks or record searches) within the same turn.
 */

export const DEDUPE_NOTE = "Already fetched above — proceed to draft/respond";

export const DEDUPE_ELIGIBLE_READ_TOOLS: ReadonlySet<string> = new Set([
  "suggest_hsn_sac",
  "check_hsn_rates",
  "search_accounting_records",
  "check_records",
  "search_stock_groups",
  "read_company_settings",
  "list_my_companies",
  "get_business_snapshot",
  "get_sales",
  "get_expenses",
  "get_receivables",
  "get_payables",
  "get_gst_summary",
  "get_stock_position",
  "get_party_statement",
  "generate_financial_report",
  "get_cross_company_summary",
  "compare_my_companies",
  "cpc_summary",
  "cpc_pnl_comparison",
  "cpc_budget_variance",
  "cpc_needs_allocation",
  "cpc_suggest_reclass",
]);

/** Produces a canonical JSON string with sorted object keys. */
export function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  return `{${keys
    .filter((k) => rec[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(rec[k])}`)
    .join(",")}}`;
}

export interface TurnToolDedupeCache {
  keyFor(toolName: string, args: unknown): string;
  get(
    toolName: string,
    args: unknown,
  ): { hit: true; value: unknown } | { hit: false };
  set(toolName: string, args: unknown, value: unknown): void;
  wrapDuplicateResult(cachedValue: unknown): unknown;
  size(): number;
}

export function createTurnToolDedupeCache(): TurnToolDedupeCache {
  const store = new Map<string, unknown>();

  const keyFor = (toolName: string, args: unknown) =>
    `${toolName}:${stableStringify(args ?? {})}`;

  const wrapDuplicateResult = (cachedValue: unknown): unknown => {
    if (
      cachedValue !== null &&
      typeof cachedValue === "object" &&
      !Array.isArray(cachedValue)
    ) {
      return {
        ...(cachedValue as Record<string, unknown>),
        _dedupeNote: DEDUPE_NOTE,
      };
    }
    return {
      result: cachedValue,
      _dedupeNote: DEDUPE_NOTE,
    };
  };

  return {
    keyFor,
    get(toolName, args) {
      const key = keyFor(toolName, args);
      if (!store.has(key)) return { hit: false };
      return { hit: true, value: store.get(key) };
    },
    set(toolName, args, value) {
      store.set(keyFor(toolName, args), value);
    },
    wrapDuplicateResult,
    size: () => store.size,
  };
}
