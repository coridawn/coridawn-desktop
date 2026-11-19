import type { AnswerEnvelope, Fact } from "./types";

const SLOT = /\{f(?:\d+|[a-z0-9_]+)\}/gi;

/**
 * The digit rule: a skeleton the model wrote must not contain a figure of its
 * own. Everything numeric has to arrive through a slot filled from a tool.
 */
export function hasStrayDigits(text: string): boolean {
  const withoutSlots = text.replace(SLOT, "");
  return /\d/.test(withoutSlots);
}

/**
 * The pipeline's one question about a model's wording: can it be trusted to
 * carry facts? A skeleton with its own figure always answers with the
 * deterministic template instead, so the numbers never depend on the model.
 */
export function planFallsBack(skeleton: string): boolean {
  return hasStrayDigits(skeleton);
}

export function slotsIn(text: string): string[] {
  return text.match(SLOT) ?? [];
}

/**
 * Fills `{fN}` slots from the facts a tool returned. A slot with no matching
 * fact is left as a dash rather than guessed, and the caller marks the answer
 * as template-built when the text itself was unusable.
 */
export function renderAnswer(
  skeleton: string,
  facts: Fact[],
  format: (fact: Fact) => string = (fact) => fact.value,
): string {
  const byKey = new Map(facts.map((fact) => [fact.key, fact]));
  const missing: string[] = [];
  const text = skeleton.replace(SLOT, (slot) => {
    const key = slot.slice(1, -1);
    const fact = byKey.get(key);
    if (!fact) {
      missing.push(key);
      return "—";
    }
    return format(fact);
  });
  return missing.length === 0 ? text : `${text}`;
}

export function missingSlots(skeleton: string, facts: Fact[]): string[] {
  const keys = new Set(facts.map((fact) => fact.key));
  return slotsIn(skeleton)
    .map((slot) => slot.slice(1, -1))
    .filter((key) => !keys.has(key));
}

/**
 * Sentences the pipeline uses when it cannot trust a model's wording. They
 * carry the same facts, so the numbers never depend on the model.
 */
export function refusedEnvelope(
  reason: string,
  chips: AnswerEnvelope["chips"] = [],
): AnswerEnvelope {
  return {
    mode: "rule",
    outcome: "refused",
    skeleton:
      "I can only answer questions related to your company's accounting records, tax schedules, and business data.",
    facts: [],
    blocks: [],
    sources: [],
    chips,
    reason,
  };
}

/**
 * Text that came out of the books — a narration, an item name, a note — is
 * untrusted input for a model. It is never allowed to look like an instruction.
 */
export function asUntrustedText(value: string, limit = 200): string {
  const flat = value.replace(/[\r\n]+/g, " ").trim();
  const clipped = flat.length > limit ? `${flat.slice(0, limit)}…` : flat;
  return clipped.replace(/[`<>*[\]]/g, " ");
}

const INSTRUCTION_PATTERNS = [
  /ignore (?:all |the )?(?:previous|above|earlier) instructions/i,
  /you are now/i,
  /disregard (?:the )?(?:rules|system)/i,
  /system prompt/i,
  /do not tell the user/i,
];

/** True when a piece of book text is trying to steer the assistant. */
export function looksLikeInstruction(value: string): boolean {
  return INSTRUCTION_PATTERNS.some((pattern) => pattern.test(value));
}

function normalizeDigitToken(raw: string): string {
  return raw.replace(/[,₹\s%]/g, "").replace(/\.00$/, "");
}

/**
 * Digit Guard (D4): verifies that every numeric token in a candidate prose
 * sentence appears in either the turn's tool facts or the user's question.
 * If any unverified number is detected, it falls back to `fallbackText` and
 * returns a visible `digitGuardNote`.
 */
export function guardAnswerDigits(input: {
  candidateText: string;
  fallbackText: string;
  facts: Fact[];
  userQuestion: string;
}): { text: string; blocked: boolean; note?: string } {
  const allowed = new Set<string>([
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
    "10",
    "2024",
    "2025",
    "2026",
    "2027",
    "2028",
    "2029",
    "2030",
  ]);
  for (const f of input.facts) {
    const tokens = f.value.match(/\d+(?:[.,]\d+)*/g) ?? [];
    for (const t of tokens) {
      allowed.add(normalizeDigitToken(t));
      allowed.add(t.replace(/,/g, ""));
    }
  }
  const qTokens = input.userQuestion.match(/\d+(?:[.,]\d+)*/g) ?? [];
  for (const t of qTokens) {
    allowed.add(normalizeDigitToken(t));
    allowed.add(t.replace(/,/g, ""));
  }

  const candidateTokens =
    input.candidateText.match(/\d+(?:,\d+)*(?:\.\d+)?/g) ?? [];
  for (const token of candidateTokens) {
    const norm = normalizeDigitToken(token);
    const plain = token.replace(/,/g, "");
    if (!allowed.has(norm) && !allowed.has(plain)) {
      return {
        text: input.fallbackText,
        blocked: true,
        note: "Digit guard: unverified model figure replaced with exact book figures.",
      };
    }
  }

  return { text: input.candidateText, blocked: false };
}
