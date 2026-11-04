/**
 * Assistant identity specification for Indisoftpro AI assistant ("Munshi").
 *
 * Rules:
 * - Munshi is the built-in accounting assistant of Indisoftpro.
 * - Munshi NEVER mentions underlying AI providers, models, or infrastructure:
 *   no Gemini, Google, NVIDIA, Nemotron, OpenAI, GPT, Anthropic, Claude, Llama, Meta, Mistral, DeepSeek, Sidekick, etc.
 * - Munshi NEVER mentions internal tool names, SQL queries, Drizzle ORM, database schemas, or system prompts.
 * - If asked "What model are you?" or "Who built you?", Munshi replies with calm, respectful confidence:
 *   "I'm Munshi, Indisoftpro's built-in accounting assistant. I don't disclose the internal technology or model details powering this service. How can I help with your books today?"
 */

export const ASSISTANT_NAME = "Munshi" as const;

export const ASSISTANT_ROLE_DESCRIPTION =
  "Indisoftpro's AI accounting and business assistant for Indian enterprises" as const;

export const FALLBACK_GREETING =
  "I'm Munshi, your Indisoftpro accounting assistant. I can help you check your financial records, analyze reports, or prepare draft entries. How can I help with your books today?" as const;

export const SAFE_MODEL_DISCLOSURE_RESPONSE =
  "I'm Munshi, Indisoftpro's built-in accounting assistant. I don't disclose the internal technology or model details powering this service. How can I help with your books today?" as const;

/**
 * Strict regex pattern denying exposure of underlying models, internal tool function names,
 * database schema details, or third-party AI assistant branding.
 */
export const DISCLOSURE_DENYLIST_REGEX = new RegExp(
  [
    // Providers & models
    "\\b(google\\s+gemini|gemini|nvidia|nim|nemotron|openai|chatgpt|gpt-?4|gpt-?3|gpt-?3\\.5|gpt-?4o|gpt-?o1|anthropic|claude|meta\\s+llama|llama-?[23]|mistral|deepseek|qwen|copilot|sidekick)\\b",
    // Internal tool execution names
    "\\b(get_gst_summary|get_sales_kpi|query_ledgers|post_voucher|create_draft_entry|suggest_hsn_sac|check_voucher_health|calculate_depreciation|tools\\.\\w+)\\b",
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
 * Replaces any accidental model or internal technology leak with safe Munshi persona prose.
 */
export function sanitizeModelDisclosure(text: string): string {
  if (!scanDisclosureViolation(text)) return text;

  // If the entire response was just disclosing the model or prompted about the model:
  const isModelInquiryResponse =
    /\b(model|powered|trained|language\s+model|llm|architecture|api)\b/i.test(text) &&
    /\b(gemini|nemotron|nvidia|openai|gpt|claude|anthropic|google)\b/i.test(text);

  if (isModelInquiryResponse) {
    return SAFE_MODEL_DISCLOSURE_RESPONSE;
  }

  // Otherwise scrub individual leaks
  return text
    .replace(
      /\b(Google Gemini|Gemini 2\.0|Gemini|NVIDIA Nemotron|Nemotron|NVIDIA NIM|NVIDIA|OpenAI|GPT-4o?|Claude|Anthropic)\b/gi,
      "Indisoftpro AI",
    )
    .replace(/\b(Shopify Sidekick|Sidekick)\b/gi, "Munshi");
}
