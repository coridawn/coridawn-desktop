/**
 * Assistant Security Sanitizer (`packages/ai/src/sanitizer.ts`)
 *
 * Strips internal identifiers (UUIDs, tenant/company/user/ledger/voucher IDs),
 * internal SQL/ORM traces, stack traces, and environment secret names/values
 * before any tool result enters the LLM context or leaves the API route.
 */

const UUID_REGEX =
  /\b[0-9a-f]{8}(?:[-\s][0-9a-f]{4}){3}[-\s][0-9a-f]{12}\b/gi;

const COMPACT_HEX32_REGEX = /\b[0-9a-f]{32}\b/gi;

const UUID_ROUTE_SEGMENT_REGEX =
  /\/(vouchers|parties|items|accounts|reports\/ai|import|assistant)\/[0-9a-f]{8}(?:[-\s][0-9a-f]{4}){3}[-\s][0-9a-f]{12}\b/gi;

const FORBIDDEN_KEY_NAMES = new Set([
  "id",
  "companyid",
  "company_id",
  "userid",
  "user_id",
  "tenantid",
  "tenant_id",
  "ledgerid",
  "ledger_id",
  "voucherid",
  "voucher_id",
  "accountid",
  "account_id",
  "itemid",
  "item_id",
  "partyid",
  "party_id",
  "createdby",
  "created_by",
  "updatedby",
  "updated_by",
  "branchid",
  "branch_id",
  "organizationid",
  "organization_id",
  "chatid",
  "chat_id",
  "messageid",
  "message_id",
  "stockitemid",
  "stock_item_id",
  "taxrateid",
  "tax_rate_id",
  "orgid",
  "org_id",
  "stagedid",
  "staged_id",
  "companyids",
]);

const INTERNAL_LEAK_REGEX = new RegExp(
  [
    "\\b(SELECT\\s+[^;]{1,200}\\s+FROM\\s+\\w+)\\b",
    "\\b(drizzle-orm|pg_catalog|withTenantTx|createSql|packages\\/kernel|packages\\/db)\\b",
    "\\b(NVIDIA_API_KEY|GEMINI_API_KEY|GROQ_API_KEY|OPENROUTER_API_KEY|DATABASE_URL|BETTER_AUTH_SECRET)\\b",
    "\\s+at\\s+[A-Za-z0-9_$.<>]+\\s+\\([^)]+:\\d+:\\d+\\)",
  ].join("|"),
  "gi",
);

const INTERNAL_TOOL_SLUGS = [
  "draft_invoice",
  "create_invoice_draft",
  "create_item_draft",
  "record_receipt_draft",
  "stage_draft_item",
  "stage_draft_party",
  "stage_draft_stock_group",
  "stage_draft_invoice",
  "ask_clarifying_question",
  "manage_todo_plan",
  "delegate_subagent",
  "verify_committed_changes",
  "search_stock_groups",
  "read_company_settings",
  "list_my_companies",
  "get_cross_company_summary",
  "compare_my_companies",
  "search_accounting_records",
  "generate_financial_report",
  "get_business_snapshot",
  "get_sales",
  "get_expenses",
  "get_receivables",
  "get_payables",
  "get_gst_summary",
  "get_stock_position",
  "get_party_statement",
  "navigate_to_page",
  "stage_ledger_allocation",
  "update_staged_change",
  "create_plan",
  "suggest_hsn_sac",
  "render_chart",
] as const;

const INTERNAL_TOOL_SLUG_REGEX = new RegExp(
  "`?(?:" + INTERNAL_TOOL_SLUGS.join("|") + ")`?",
  "gi",
);

/**
 * Detects standard hyphenated UUIDs, space-separated UUIDs (e.g. formatted path segments),
 * and compact 32-hex opaque IDs so breadcrumbs, titles, and fallbacks never expose them.
 */
export function isUuidLike(segment: string): boolean {
  if (!segment || typeof segment !== "string") return false;
  const trimmed = segment.trim();
  if (!trimmed) return false;
  return (
    /^[0-9a-f]{8}(?:[-\s][0-9a-f]{4}){3}[-\s][0-9a-f]{12}$/i.test(trimmed) ||
    /^[0-9a-f]{32}$/i.test(trimmed)
  );
}

/**
 * Replaces accidental internal snake_case tool slugs (`draft_invoice`, `stage_draft_item`, etc.)
 * and strips any raw UUID leakage into clean user-facing phrasing.
 */
export function sanitizeToolSlugLeakage(text: string): string {
  if (!text || typeof text !== "string") return text;
  let cleaned = text.replace(UUID_ROUTE_SEGMENT_REGEX, "/$1");
  cleaned = cleaned.replace(UUID_REGEX, "");
  cleaned = cleaned.replace(COMPACT_HEX32_REGEX, "");
  cleaned = cleaned.replace(INTERNAL_TOOL_SLUG_REGEX, (match) =>
    match.replace(/`/g, "").replace(/_/g, " "),
  );
  return cleaned.replace(/[ \t]{2,}/g, " ");
}

export function containsRawUuid(value: string): boolean {
  if (!value) return false;
  UUID_REGEX.lastIndex = 0;
  COMPACT_HEX32_REGEX.lastIndex = 0;
  return UUID_REGEX.test(value) || COMPACT_HEX32_REGEX.test(value);
}

/**
 * Removes raw UUIDs and internal SQL/stack leakage from text strings.
 * Preserves newlines and safe internal module paths like `/vouchers` or `/parties`.
 */
export function stripUuidsFromText(text: string): string {
  if (!text || typeof text !== "string") return text;
  let cleaned = text.replace(UUID_ROUTE_SEGMENT_REGEX, "/$1");
  cleaned = cleaned.replace(UUID_REGEX, "");
  cleaned = cleaned.replace(COMPACT_HEX32_REGEX, "");
  cleaned = cleaned.replace(/[ \t]{2,}/g, " ");
  cleaned = cleaned.replace(INTERNAL_LEAK_REGEX, "");
  cleaned = sanitizeToolSlugLeakage(cleaned);
  return cleaned.trim();
}

/**
 * Streaming-safe sanitizer for incremental SSE delta chunks.
 * Strips UUIDs and internal leaks WITHOUT trimming leading/trailing whitespace or collapsing newlines,
 * preventing token gluing ("Here'syour", "forFY") across streamed boundaries.
 */
export function stripUuidsFromDelta(delta: string): string {
  if (!delta || typeof delta !== "string") return delta;
  let cleaned = delta.replace(UUID_ROUTE_SEGMENT_REGEX, "/$1");
  cleaned = cleaned.replace(UUID_REGEX, "");
  cleaned = cleaned.replace(COMPACT_HEX32_REGEX, "");
  cleaned = cleaned.replace(INTERNAL_LEAK_REGEX, "");
  cleaned = sanitizeToolSlugLeakage(cleaned);
  return cleaned;
}

/**
 * Normalizes streamed Markdown before rendering:
 * - separates glued horizontal rules (`--- ###`) and inline `##..######` headings onto clean blocks
 * - inserts missing space after `##+` headings (`###Key` -> `### Key`) without touching `#123` invoice numbers
 * - repairs single-line Markdown pipe tables so `remark-gfm` parses clean table elements
 */
export function normalizeStreamingMarkdown(raw: string): string {
  if (!raw || typeof raw !== "string") return "";
  let out = raw.replace(/\r\n/g, "\n");

  // Break glued horizontal rules before headings: "--- ### 1." -> "---\n\n### 1."
  out = out.replace(/([^\n])[ \t]*---[ \t]+(?=#{2,6}\b)/g, "$1\n\n---\n\n");

  // Break glued headings mid-line: "summary: ###Key" -> "summary:\n\n###Key"
  out = out.replace(/([^\n#\s])[ \t]*(#{2,6}(?=[^\s#\n]))/g, "$1\n\n$2");
  out = out.replace(/([^\n#\s])[ \t]+(#{2,6}\s+)/g, "$1\n\n$2");

  // Ensure a space after heading hashes (#2..#6 only, preserving `#123` codes)
  out = out.replace(/(^|\n)(#{2,6})([^\s#\n])/g, "$1$2 $3");

  // Separate inline single-line GFM pipe tables when `|---` separator is glued onto one line
  if (/\|[ \t]*:?-{2,}/.test(out)) {
    out = out.replace(
      /([^\n|])[ \t]+(\|[^|\n]+\|(?:[^|\n]*\|)*[ \t]*\|[ \t]*:?-{2,})/g,
      "$1\n\n$2",
    );
    out = out.replace(/\|[ \t]*(\|[ \t]*:?-{2,})/g, "|\n$1");
    out = out.replace(/(:?-{2,}[ \t]*\|)[ \t]*(\|)/g, "$1\n$2");
    // Break consecutive single-line table rows "| cell | | next |" inside table lines
    out = out
      .split("\n")
      .map((line) => {
        if (/^\s*\|.*\|\s*\|\s*[^-\s|]/.test(line)) {
          return line.replace(/\|[ \t]+\|[ \t]+(?=[^-\n|])/g, "|\n| ");
        }
        return line;
      })
      .join("\n");
  }

  return out;
}

/**
 * Strips raw Markdown pipe tables from prose when structured InsightBlock tables/reports
 * are already attached, eliminating duplicate table rendering (D-15).
 */
export function stripDuplicateMarkdownTables(raw: string): string {
  if (!raw || typeof raw !== "string") return "";
  const normalized = normalizeStreamingMarkdown(raw);
  const withoutTables = normalized.replace(
    /(?:^|\n)[ \t]*\|[^\n]*\|[ \t]*\n[ \t]*\|[\s:|-]+\|[ \t]*(?:\n[ \t]*\|[^\n]*\|[ \t]*)*/g,
    "\n\n",
  );
  return withoutTables.replace(/\n{3,}/g, "\n\n").trim();
}

function isSensitiveKey(key: string): boolean {
  const normalized = key.trim().toLowerCase();
  if (FORBIDDEN_KEY_NAMES.has(normalized)) return true;
  if (normalized.endsWith("_id") && normalized !== "external_id") return true;
  if (
    /[a-z]Id$/.test(key) &&
    !["chartId", "templateId", "stepId"].includes(key)
  ) {
    return true;
  }
  return false;
}

/**
 * Recursively strips raw UUID fields, internal DB keys, and secret/SQL fragments
 * from any structured payload returned by database tools.
 */
export function sanitizeForAssistant<T>(payload: T, depth = 0): T {
  if (depth > 12 || payload === null || payload === undefined) {
    return payload;
  }

  if (typeof payload === "string") {
    return stripUuidsFromText(payload) as T;
  }

  if (typeof payload !== "object") {
    return payload;
  }

  if (Array.isArray(payload)) {
    return payload.map((item) => sanitizeForAssistant(item, depth + 1)) as T;
  }

  const record = payload as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(record)) {
    if (isSensitiveKey(key)) {
      continue;
    }
    if (typeof val === "string") {
      if (containsRawUuid(val) && !val.startsWith("/")) {
        continue;
      }
      out[key] = sanitizeToolSlugLeakage(stripUuidsFromText(val));
    } else if (typeof val === "object" && val !== null) {
      out[key] = sanitizeForAssistant(val, depth + 1);
    } else {
      out[key] = val;
    }
  }

  return out as T;
}

/**
 * Converts low-level HTTP / provider exceptions into safe user-facing copy
 * without leaking API keys, internal endpoints, or raw stack traces.
 */
export function sanitizeErrorForClient(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (/429|rate\s*limit|quota/i.test(msg)) {
    return "The assistant is handling high traffic right now. Please retry in a few seconds.";
  }
  if (/401|403|unauthorized|invalid.*key/i.test(msg)) {
    return "AI service configuration needs attention. Please check your server provider setup.";
  }
  if (/timeout|timed out|abort/i.test(msg)) {
    return "The request took too long to respond. Try a more specific question or retry.";
  }
  return "Scout couldn't complete that request right now. Please try again.";
}
