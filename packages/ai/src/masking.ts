/**
 * PII & Sensitive Token Masking (`packages/ai/src/masking.ts`)
 *
 * Implements P4:
 * - Masks GSTIN, PAN, Indian phone numbers, emails, IFSC, and bank account numbers
 *   with stable tokens (`[[GSTIN_1]]`, `[[PAN_1]]`, `[[PHONE_1]]`, `[[EMAIL_1]]`, `[[BANK_1]]`)
 *   before any prompt or tool output is sent to a third-party provider.
 * - Optionally masks party and item names (`[[PARTY_1]]`, `[[ITEM_1]]`) when the
 *   business owner enables `maskNames` in `/settings/assistant`.
 * - Re-hydrates tokens locally in streamed deltas and final prose so the user sees
 *   the real values while the external provider never receives them.
 * - Caps tool result arrays to top 50 rows with `{ truncated: true, totalRows }` metadata.
 */

export interface MaskingVault {
  tokenToRaw: Map<string, string>;
  rawToToken: Map<string, string>;
}

export interface MaskingOptions {
  maskNames?: boolean;
  knownPartyNames?: string[];
  knownItemNames?: string[];
}

const GSTIN_REGEX = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g;
const PAN_REGEX = /\b[A-Z]{5}\d{4}[A-Z]\b/g;
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const PHONE_REGEX = /(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g;
const IFSC_REGEX = /\b[A-Z]{4}0[A-Z0-9]{6}\b/g;
const BANK_ACCT_REGEX = /\b\d{11,18}\b/g;

export function createMaskingVault(): MaskingVault {
  return {
    tokenToRaw: new Map(),
    rawToToken: new Map(),
  };
}

function getOrAssignToken(
  vault: MaskingVault,
  prefix: string,
  rawValue: string,
): string {
  const clean = rawValue.trim();
  const existing = vault.rawToToken.get(clean);
  if (existing) return existing;

  let index = 1;
  for (const k of vault.tokenToRaw.keys()) {
    if (k.startsWith(`[[${prefix}_`)) index++;
  }
  const token = `[[${prefix}_${index}]]`;
  vault.rawToToken.set(clean, token);
  vault.tokenToRaw.set(token, clean);
  return token;
}

export function maskText(
  text: string,
  vault: MaskingVault,
  options?: MaskingOptions,
): string {
  if (!text) return text;
  let out = text;

  out = out.replace(GSTIN_REGEX, (m) => getOrAssignToken(vault, "GSTIN", m));
  out = out.replace(PAN_REGEX, (m) => getOrAssignToken(vault, "PAN", m));
  out = out.replace(EMAIL_REGEX, (m) => getOrAssignToken(vault, "EMAIL", m));
  out = out.replace(IFSC_REGEX, (m) => getOrAssignToken(vault, "IFSC", m));
  out = out.replace(PHONE_REGEX, (m) => getOrAssignToken(vault, "PHONE", m));
  out = out.replace(BANK_ACCT_REGEX, (m) => getOrAssignToken(vault, "BANK", m));

  if (options?.maskNames) {
    const parties = [...(options.knownPartyNames ?? [])]
      .filter((n) => n && n.trim().length >= 3)
      .sort((a, b) => b.length - a.length);
    for (const party of parties) {
      const escaped = party.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(escaped, "gi"), () =>
        getOrAssignToken(vault, "PARTY", party),
      );
    }

    const items = [...(options.knownItemNames ?? [])]
      .filter((n) => n && n.trim().length >= 3)
      .sort((a, b) => b.length - a.length);
    for (const item of items) {
      const escaped = item.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(escaped, "gi"), () =>
        getOrAssignToken(vault, "ITEM", item),
      );
    }
  }

  return out;
}

export function unmaskText(text: string, vault: MaskingVault): string {
  if (!text || vault.tokenToRaw.size === 0) return text;
  let out = text;
  for (const [token, raw] of vault.tokenToRaw.entries()) {
    out = out.split(token).join(raw);
  }
  return out;
}

export function maskStructuredValue<T>(
  value: T,
  vault: MaskingVault,
  options?: MaskingOptions,
): T {
  if (typeof value === "string") {
    return maskText(value, vault, options) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) =>
      maskStructuredValue(item, vault, options),
    ) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = maskStructuredValue(v, vault, options);
    }
    return out as T;
  }
  return value;
}

export const MAX_PROVIDER_TOOL_ROWS = 50;

/**
 * Caps any rows array in a tool result to 50 items before sending to an LLM,
 * preserving totals and attaching `{ truncated: true, totalRows, shownRows }`.
 */
export function summarizeAndCapToolOutput(
  output: Record<string, unknown>,
  vault: MaskingVault,
  options?: MaskingOptions,
): Record<string, unknown> {
  const masked = maskStructuredValue(output, vault, options);
  const clone: Record<string, unknown> = { ...masked };

  if (Array.isArray(clone.rows) && clone.rows.length > MAX_PROVIDER_TOOL_ROWS) {
    const totalRows = clone.rows.length;
    clone.rows = clone.rows.slice(0, MAX_PROVIDER_TOOL_ROWS);
    clone.truncated = true;
    clone.totalRows = totalRows;
    clone.shownRows = MAX_PROVIDER_TOOL_ROWS;
  }

  if (Array.isArray(clone.blocks)) {
    clone.blocks = clone.blocks.map((b: unknown) => {
      if (
        b &&
        typeof b === "object" &&
        (b as { kind?: string }).kind === "table"
      ) {
        const tb = { ...(b as Record<string, unknown>) };
        if (Array.isArray(tb.rows) && tb.rows.length > MAX_PROVIDER_TOOL_ROWS) {
          tb.totalRows = tb.rows.length;
          tb.rows = tb.rows.slice(0, MAX_PROVIDER_TOOL_ROWS);
          tb.truncated = true;
        }
        return tb;
      }
      return b;
    });
  }

  return clone;
}
