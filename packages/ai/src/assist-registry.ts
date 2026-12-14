import {
  neutralizeUntrustedText,
  redactSensitiveForLogs,
} from "./sdk/redaction";

export type AssistHsnEntry = {
  code: string;
  description: string;
  isService: boolean;
  gstRate: string;
  unit: string | null;
  category: string;
  notificationRef: string;
};

export type AssistFieldSpec = {
  fieldKey: string;
  entity: "stock_item" | "party";
  label: string;
  description: string;
  supportsDuplicateCheck: boolean;
  supportsHosted: boolean;
};

export const ASSIST_FIELD_REGISTRY: Record<string, AssistFieldSpec> = {
  "item.name": {
    fieldKey: "item.name",
    entity: "stock_item",
    label: "Item title",
    description: "Checks duplicate names and cleans formatting.",
    supportsDuplicateCheck: true,
    supportsHosted: false,
  },
  "item.hsnSac": {
    fieldKey: "item.hsnSac",
    entity: "stock_item",
    label: "HSN / SAC code",
    description: "Matches CBIC HSN/SAC directory entries from item title.",
    supportsDuplicateCheck: false,
    supportsHosted: true,
  },
  "item.gstRate": {
    fieldKey: "item.gstRate",
    entity: "stock_item",
    label: "GST rate",
    description: "Suggests CBIC rate matching selected HSN/SAC code.",
    supportsDuplicateCheck: false,
    supportsHosted: false,
  },
  "item.unitId": {
    fieldKey: "item.unitId",
    entity: "stock_item",
    label: "Base unit",
    description: "Hints standard UQC unit from CBIC directory.",
    supportsDuplicateCheck: false,
    supportsHosted: false,
  },
  "item.stockGroupId": {
    fieldKey: "item.stockGroupId",
    entity: "stock_item",
    label: "Stock group",
    description: "Hints product classification group from CBIC category.",
    supportsDuplicateCheck: false,
    supportsHosted: false,
  },
  "item.description": {
    fieldKey: "item.description",
    entity: "stock_item",
    label: "Item description",
    description:
      "Suggests concise statutory description from HSN or item title.",
    supportsDuplicateCheck: false,
    supportsHosted: true,
  },
  "party.name": {
    fieldKey: "party.name",
    entity: "party",
    label: "Party name",
    description: "Checks duplicate party records and whitespace normalization.",
    supportsDuplicateCheck: true,
    supportsHosted: false,
  },
  "party.gstin": {
    fieldKey: "party.gstin",
    entity: "party",
    label: "Party GSTIN",
    description: "Normalizes 15-character GSTIN format and checks duplicates.",
    supportsDuplicateCheck: true,
    supportsHosted: false,
  },
};

const DENYLIST_PATTERN =
  /(?:^|[._-])(pass(?:word|wd|phrase)?|secret|otp|token|api[_-]?key|auth[_-]?key|bank|ifsc|account[_-]?no|account[_-]?number|acct|pan|aadha?ar|cvv|cvc|pin|ssn|private[_-]?key|credential)(?:$|[._-])/i;

function normalizeForDenylist(val: string): string {
  return val
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase();
}

/**
 * Hard security denylist: password, secret, OTP, tokens, bank details, PAN, Aadhaar.
 * Denylisted fields must NEVER reach model callers or store field values.
 */
export function isFieldDenylisted(
  fieldKey: string,
  inputType?: string | null,
  fieldName?: string | null,
): boolean {
  if (inputType && inputType.trim().toLowerCase() === "password") {
    return true;
  }
  if (DENYLIST_PATTERN.test(normalizeForDenylist(fieldKey))) {
    return true;
  }
  if (fieldName && DENYLIST_PATTERN.test(normalizeForDenylist(fieldName))) {
    return true;
  }
  return false;
}

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const IN_PHONE_RE = /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g;
const AADHAAR_RE = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g;
const LONG_DIGITS_RE = /\b\d{9,18}\b/g;

/**
 * Strips PII and credentials from field text before any optional hosted model call.
 */
export function redactPiiForAssist(input: string, maxChars = 400): string {
  if (!input) return "";
  const preMasked = neutralizeUntrustedText(input, maxChars)
    .replace(EMAIL_RE, "[REDACTED_EMAIL]")
    .replace(IN_PHONE_RE, "[REDACTED_PHONE]")
    .replace(AADHAAR_RE, "[REDACTED_AADHAAR]")
    .replace(LONG_DIGITS_RE, "[REDACTED_NUMBER]");
  return redactSensitiveForLogs(preMasked).trim();
}

export type LocalAssistHint = {
  suggestedValue: string | null;
  hintTitle: string;
  hintDetail: string;
  confidence: "deterministic" | "high" | "medium";
};

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

export function matchHsnDirectoryByHint(
  query: string,
  entries: readonly AssistHsnEntry[] = [],
): AssistHsnEntry | null {
  const clean = query.trim();
  if (!clean || entries.length === 0) return null;

  // Direct HSN/SAC prefix match
  if (/^\d{4,8}$/.test(clean)) {
    const exact = entries.find((e) => e.code === clean);
    if (exact) return exact;
    const prefix = entries.find(
      (e) => clean.startsWith(e.code) || e.code.startsWith(clean),
    );
    if (prefix) return prefix;
  }

  const tokens = tokenize(clean);
  if (tokens.length === 0) return null;

  let best: { entry: AssistHsnEntry; score: number } | null = null;
  for (const entry of entries) {
    const hay = entry.description.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (hay.includes(tok)) {
        score += tok.length >= 5 ? 2 : 1;
      }
    }
    if (score >= 2 && (!best || score > best.score)) {
      best = { entry, score };
    }
  }
  return best?.entry ?? null;
}

/**
 * Deterministic, zero-token field hints grounded in CBIC HSN_DIRECTORY and formatting rules.
 */
export function getLocalAssistHint(input: {
  fieldKey: string;
  value: string;
  context?: Record<string, string>;
  hsnDirectory?: readonly AssistHsnEntry[];
}): LocalAssistHint | null {
  const { fieldKey, value, context, hsnDirectory = [] } = input;
  const trimmed = value.trim();

  if (fieldKey === "item.name" || fieldKey === "party.name") {
    const collapsed = trimmed.replace(/\s+/g, " ");
    if (trimmed && collapsed !== value && collapsed.length >= 2) {
      return {
        suggestedValue: collapsed,
        hintTitle: "Clean extra spacing",
        hintDetail: `Standardize to "${collapsed}".`,
        confidence: "deterministic",
      };
    }
    return null;
  }

  if (fieldKey === "party.gstin") {
    const compact = value.replace(/\s+/g, "").toUpperCase();
    if (compact.length > 0 && compact !== value) {
      return {
        suggestedValue: compact,
        hintTitle: "Format GSTIN uppercase",
        hintDetail: `Normalize to "${compact}".`,
        confidence: "deterministic",
      };
    }
    return null;
  }

  const titleOrQuery = context?.itemName || context?.title || trimmed;

  if (fieldKey === "item.hsnSac") {
    const match =
      matchHsnDirectoryByHint(trimmed, hsnDirectory) ??
      matchHsnDirectoryByHint(titleOrQuery, hsnDirectory);
    if (match && match.code !== trimmed) {
      return {
        suggestedValue: match.code,
        hintTitle: `HSN/SAC ${match.code} (${match.gstRate}% GST)`,
        hintDetail: `${match.description} · ${match.notificationRef}`,
        confidence: "deterministic",
      };
    }
    return null;
  }

  if (fieldKey === "item.gstRate") {
    const hsnVal = context?.hsnSac || "";
    const match = matchHsnDirectoryByHint(hsnVal || titleOrQuery, hsnDirectory);
    if (match && match.gstRate !== trimmed) {
      return {
        suggestedValue: match.gstRate,
        hintTitle: `CBIC GST rate: ${match.gstRate}%`,
        hintDetail: `Matches HSN/SAC ${match.code} (${match.notificationRef}).`,
        confidence: "deterministic",
      };
    }
    return null;
  }

  if (fieldKey === "item.unitId") {
    const hsnVal = context?.hsnSac || "";
    const match = matchHsnDirectoryByHint(hsnVal || titleOrQuery, hsnDirectory);
    if (match?.unit) {
      return {
        suggestedValue: null,
        hintTitle: `Suggested unit: ${match.unit}`,
        hintDetail: `Standard unit for HSN ${match.code} (${match.description}).`,
        confidence: "deterministic",
      };
    }
    return null;
  }

  if (fieldKey === "item.stockGroupId") {
    const hsnVal = context?.hsnSac || "";
    const match = matchHsnDirectoryByHint(hsnVal || titleOrQuery, hsnDirectory);
    if (match) {
      return {
        suggestedValue: null,
        hintTitle: `Suggested group: ${match.category}`,
        hintDetail: `Category matching HSN ${match.code}.`,
        confidence: "deterministic",
      };
    }
    return null;
  }

  if (fieldKey === "item.description") {
    const hsnVal = context?.hsnSac || "";
    const match = matchHsnDirectoryByHint(hsnVal || titleOrQuery, hsnDirectory);
    if (match && match.description !== trimmed) {
      return {
        suggestedValue: match.description,
        hintTitle: `Fill CBIC description (HSN ${match.code})`,
        hintDetail: match.description,
        confidence: "deterministic",
      };
    }
    return null;
  }

  return null;
}
