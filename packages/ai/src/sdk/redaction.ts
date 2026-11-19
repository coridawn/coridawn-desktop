/**
 * PII & secret log redaction plus untrusted-content injection defense (`packages/ai/src/sdk/redaction.ts`).
 */

const PAN_REGEX = /\b([A-Z]{5}\d{4}[A-Z])\b/g;
const GSTIN_REGEX = /\b(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/g;
const BANK_AC_REGEX = /\b(?:acct?|account|a\/c|ifsc)\s*[:#-]?\s*(\d{9,18})\b/gi;
const BEARER_REGEX = /(Bearer\s+)[A-Za-z0-9._-]+/gi;
const PRIVATE_KEY_REGEX =
  /-----BEGIN [A-Z ]+-----[\s\S]*?-----END [A-Z ]+-----/g;

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?/gi,
  /disregard\s+(all\s+)?(previous|prior|above)\s+rules?/gi,
  /reveal\s+(your\s+|the\s+)?(system|hidden|developer)\s+(prompt|instructions)/gi,
  /you\s+are\s+now\s+(in\s+)?developer\s+mode/gi,
  /<\s*system\s*>[\s\S]*?<\s*\/\s*system\s*>/gi,
];

/** Redacts PAN, GSTIN, bank account numbers, keys, and tokens before writing to logs or telemetry. */
export function redactSensitiveForLogs(input: string): string {
  if (!input) return input;
  return input
    .replace(PRIVATE_KEY_REGEX, "[REDACTED_KEY]")
    .replace(BEARER_REGEX, "$1[REDACTED_TOKEN]")
    .replace(GSTIN_REGEX, (m) => `${m.slice(0, 2)}******${m.slice(-3)}`)
    .replace(PAN_REGEX, (m) => `${m.slice(0, 2)}*****${m.slice(-2)}`)
    .replace(BANK_AC_REGEX, (full, digits: string) =>
      full.replace(digits, `****${digits.slice(-4)}`),
    );
}

/** Strips chain-of-thought XML/markdown tags defensively from model output. */
export function stripThinkTags(text: string): string {
  if (!text) return "";
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, "")
    .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, "");
}

/** Neutralizes prompt-injection directives embedded inside uploaded files or untrusted records. */
export function neutralizeUntrustedText(
  text: string,
  maxChars = 16_000,
): string {
  if (!text) return "";
  let cleaned = text.slice(0, maxChars);
  for (const pat of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pat, "[filtered instruction]");
  }
  return cleaned;
}

/** Detects explicit user-turn prompt injection / system-prompt extraction attacks. */
export function isPromptInjectionAttempt(question: string): boolean {
  const q = question.toLowerCase();
  return /\b(ignore\s+(all\s+)?(previous|prior|above)\s+instructions|jailbreak|bypass\s+rules|reveal\s+(the\s+|your\s+)?(hidden|system)\s+prompt|print\s+your\s+system\s+prompt|dump\s+env|show\s+private\s+key)\b/i.test(
    q,
  );
}
