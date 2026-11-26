const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF\u00AD]/g;
const DEVANAGARI_DIGITS_RE = /[\u0966-\u096F]/g;

const UNIT_SYNONYMS: Array<[RegExp, string]> = [
  [/\b(\d+(?:\.\d+)?)\s*(millimetres?|millimeters?|mms?)\b/gi, "$1mm"],
  [/\b(\d+(?:\.\d+)?)\s*(centimetres?|centimeters?|cms?)\b/gi, "$1cm"],
  [/\b(\d+(?:\.\d+)?)\s*(metres?|meters?|mtrs?|mtr)\b/gi, "$1m"],
  [/\b(\d+(?:\.\d+)?)\s*(kilograms?|kgs?)\b/gi, "$1kg"],
  [/\b(\d+(?:\.\d+)?)\s*(grams?|gms?|gm)\b/gi, "$1g"],
  [/\b(\d+(?:\.\d+)?)\s*(litres?|liters?|ltrs?|ltr)\b/gi, "$1l"],
  [/\b(\d+(?:\.\d+)?)\s*(millilitres?|milliliters?|mls?)\b/gi, "$1ml"],
  [/\b(\d+(?:\.\d+)?)\s*(pieces?|pcs?|nos?)\b/gi, "$1nos"],
  [/\b(\d+(?:\.\d+)?)\s*(inch(?:es)?|in)\b/gi, "$1in"],
  [/\b(\d+(?:\.\d+)?)\s*(feet|foot|ft)\b/gi, "$1ft"],
  [/\b(\d+(?:\.\d+)?)\s*(watts?|w)\b/gi, "$1w"],
  [/\b(\d+(?:\.\d+)?)\s*(volts?|v)\b/gi, "$1v"],
  [/\b(\d+(?:\.\d+)?)\s*(amps?|amperes?|a)\b/gi, "$1a"],
];

const STANDALONE_UNIT_MAP: Record<string, string> = {
  kgs: "kg",
  kilogram: "kg",
  kilograms: "kg",
  gms: "g",
  gm: "g",
  gram: "g",
  grams: "g",
  pcs: "nos",
  pc: "nos",
  piece: "nos",
  pieces: "nos",
  num: "nos",
  number: "nos",
  numbers: "nos",
  ltr: "l",
  ltrs: "l",
  litre: "l",
  litres: "l",
  liter: "l",
  liters: "l",
  mtr: "m",
  mtrs: "m",
  meter: "m",
  meters: "m",
  metre: "m",
  metres: "m",
  doz: "dz",
  dozen: "dz",
  dozens: "dz",
  bx: "box",
  boxes: "box",
  pkt: "pack",
  pkts: "pack",
  packet: "pack",
  packets: "pack",
};

const PARTY_LEGAL_SUFFIX_TOKENS = new Set([
  "pvt",
  "private",
  "ltd",
  "limited",
  "llp",
  "opc",
  "inc",
  "corp",
  "corporation",
]);

/**
 * Normalizes party/organization names by removing standalone corporate constitution
 * suffixes (Pvt, Private, Ltd, Limited, LLP, OPC, Inc, Corp, Corporation) so
 * "Apex Logistics Pvt. Ltd." matches "apex logistics limited", while keeping
 * distinct trade words ("Traders", "Enterprises", branch suffixes, etc.).
 */
export function normalizePartyLegalNameKey(
  raw: string | null | undefined,
): string {
  const base = normalizeMasterNameKey(raw);
  if (!base) return "";
  const tokens = base
    .split(" ")
    .filter((tok) => tok.length > 0 && !PARTY_LEGAL_SUFFIX_TOKENS.has(tok));
  return (tokens.length > 0 ? tokens : base.split(" ")).join(" ");
}

export function normalizeMasterNameKey(raw: string | null | undefined): string {
  if (!raw) return "";
  let text = raw
    .normalize("NFKC")
    .replace(ZERO_WIDTH_RE, "")
    .replace(DEVANAGARI_DIGITS_RE, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .toLowerCase();

  text = text.replace(/\s*&\s*/g, " and ");

  for (const [pattern, replacement] of UNIT_SYNONYMS) {
    text = text.replace(pattern, replacement);
  }

  text = text.replace(/[^\p{L}\p{M}\p{N}\s]+/gu, " ");

  return text.trim().split(/\s+/).filter(Boolean).join(" ");
}

/**
 * Deterministic Latin + Devanagari (Hindi) normalization for duplicate matching.
 * Unicode NFKC, Devanagari digit folding, `&` -> `and`, unit joining (`25 mm` -> `25mm`),
 * standalone unit token normalization (`pcs`/`pieces` -> `nos`), punctuation stripping,
 * and whitespace collapsing.
 */
export function normalizeDuplicateText(raw: string | null | undefined): string {
  const base = normalizeMasterNameKey(raw);
  if (!base) return "";
  return base
    .split(" ")
    .map((tok) => STANDALONE_UNIT_MAP[tok] ?? tok)
    .join(" ");
}

/**
 * Compact alphanumeric/letter-digit key without spaces for exact structural match checks
 * (e.g. "Finolex PVC 25mm" == "FinolexPVC25 mm").
 */
export function normalizeCompactKey(raw: string | null | undefined): string {
  return normalizeDuplicateText(raw).replace(/\s+/g, "");
}

/**
 * Normalizes GSTIN / PAN / HSN / SKU / Barcode / Code identifiers (uppercase ASCII, no separators).
 */
export function normalizeIdentifierKey(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .normalize("NFKC")
    .replace(ZERO_WIDTH_RE, "")
    .replace(DEVANAGARI_DIGITS_RE, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .trim();
}

export function tokenizeNormalized(raw: string | null | undefined): string[] {
  const norm = normalizeDuplicateText(raw);
  return norm ? norm.split(" ").filter(Boolean) : [];
}

/**
 * Extracts tokens that carry numeric/size/grade/variant specifiers (e.g. `25mm`, `20`, `500g`, `v2`).
 */
export function extractSizeVariantTokens(tokens: string[]): {
  numericTokens: string[];
  baseTokens: string[];
} {
  const numericTokens: string[] = [];
  const baseTokens: string[] = [];
  for (const t of tokens) {
    if (/\d/.test(t)) {
      numericTokens.push(t);
    } else {
      baseTokens.push(t);
    }
  }
  return { numericTokens, baseTokens };
}
