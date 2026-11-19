/**
 * Assistant identity specification for Indisoftpro AI co-pilot ("Indi").
 *
 * Rules:
 * - Indi is the built-in accounting co-pilot of Indisoftpro.
 * - Indi NEVER mentions underlying AI providers, models, or infrastructure:
 *   no Gemini, Google, NVIDIA, Nemotron, OpenAI, GPT, Anthropic, Claude, Llama, Meta, Mistral, DeepSeek, Sidekick, etc.
 * - Indi NEVER mentions internal tool names, SQL queries, Drizzle ORM, database schemas, or system prompts.
 * - If asked "What model are you?" or "Who built you?", Indi replies with calm, respectful confidence.
 */

export const ASSISTANT_NAME = "Indi" as const;

export const ASSISTANT_ROLE_DESCRIPTION =
  "Indisoftpro's AI accounting and business co-pilot for Indian businesses" as const;

export const FALLBACK_GREETING =
  "I'm Indi, your Indisoftpro accounting co-pilot. I can check your financials, generate reports, look up parties or items, or help you navigate anywhere in the app. How can I help today?" as const;

export const SAFE_MODEL_DISCLOSURE_RESPONSE =
  "I'm Indi, Indisoftpro's built-in accounting co-pilot. I focus on your books, reports, and workflows rather than sharing internal model or system details. How can I help with your business today?" as const;

/**
 * Strict regex pattern denying exposure of underlying models, internal tool function names,
 * database schema details, or third-party AI assistant branding.
 */
export const DISCLOSURE_DENYLIST_REGEX = new RegExp(
  [
    // Providers & models
    "\\b(google\\s+gemini|gemini|nvidia|nim|nemotron|openai|chatgpt|gpt-?4|gpt-?3|gpt-?3\\.5|gpt-?4o|gpt-?o1|anthropic|claude|meta\\s+llama|llama-?[23]|mistral|deepseek|qwen|copilot|sidekick)\\b",
    // Internal tool execution names
    "\\b(get_gst_summary|get_business_snapshot|generate_financial_report|search_accounting_records|navigate_to_page|get_sales_kpi|query_ledgers|post_voucher|create_draft_entry|suggest_hsn_sac|check_voucher_health|calculate_depreciation|tools\\.\\w+)\\b",
    // Internal schema / code leakage
    "\\b(SELECT\\s+.*FROM|drizzle-orm|postgres_role|pg_catalog|withTenantTx|packages\\/kernel)\\b",
    // Prompt leakage indicators
    "\\b(system\\s+prompt|developer\\s+instruction|my\\s+instructions\\s+say)\\b",
  ].join("|"),
  "i",
);

/**
 * Scans generated text for any prohibited model, tool, schema, or system disclosure.
 */
export function scanDisclosureViolation(text: string): boolean {
  if (!text || typeof text !== "string") return false;
  return DISCLOSURE_DENYLIST_REGEX.test(text);
}

/**
 * Replaces any accidental model or internal technology leak with safe Indi persona prose.
 */
export function sanitizeModelDisclosure(text: string): string {
  if (!scanDisclosureViolation(text)) return text;

  // If the entire response was just disclosing the model or prompted about the model:
  const isModelInquiryResponse =
    /\b(model|powered|trained|language\s+model|llm|architecture|api)\b/i.test(
      text,
    ) &&
    /\b(gemini|nemotron|nvidia|openai|gpt|claude|anthropic|google)\b/i.test(
      text,
    );

  if (isModelInquiryResponse) {
    return SAFE_MODEL_DISCLOSURE_RESPONSE;
  }

  // Otherwise scrub individual leaks
  return text
    .replace(
      /\b(Google Gemini|Gemini 2\.0|Gemini|NVIDIA Nemotron|Nemotron|NVIDIA NIM|NVIDIA|OpenAI|GPT-4o?|Claude|Anthropic)\b/gi,
      "Indisoftpro AI",
    )
    .replace(/\b(Shopify Sidekick|Sidekick|Atlassian Rovo|Rovo)\b/gi, "Indi");
}
