import Decimal from "decimal.js";
import { validateGstin, derivePanFromGstin } from "@coridawn/tax";

const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF\u00AD]/g;
const DEVANAGARI_DIGITS_RE = /[\u0966-\u096F]/g;
const NON_ASCII_RE = /[^\x20-\x7E]/;
const HAS_DIGIT_RE = /\d/;
const NON_ALNUM_ASCII_RE = /[^a-z0-9\s]+/g;
const NON_ALNUM_UNICODE_RE = /[^\p{L}\p{M}\p{N}\s]+/gu;

const UNIT_INLINE_MAP: Record<string, string> = {
  millimetre: "mm",
  millimetres: "mm",
  millimeter: "mm",
  millimeters: "mm",
  mms: "mm",
  mm: "mm",
  centimetre: "cm",
  centimetres: "cm",
  centimeter: "cm",
  centimeters: "cm",
  cms: "cm",
  cm: "cm",
  metre: "m",
  metres: "m",
  meter: "m",
  meters: "m",
  mtrs: "m",
  mtr: "m",
  m: "m",
  kilogram: "kg",
  kilograms: "kg",
  kgs: "kg",
  kg: "kg",
  milligram: "mg",
  milligrams: "mg",
  mgs: "mg",
  mg: "mg",
  gram: "g",
  grams: "g",
  gms: "g",
  gm: "g",
  g: "g",
  litre: "l",
  litres: "l",
  liter: "l",
  liters: "l",
  ltrs: "l",
  ltr: "l",
  l: "l",
  millilitre: "ml",
  millilitres: "ml",
  milliliter: "ml",
  milliliters: "ml",
  mls: "ml",
  ml: "ml",
  terabyte: "tb",
  terabytes: "tb",
  tbs: "tb",
  tb: "tb",
  gigabyte: "gb",
  gigabytes: "gb",
  gbs: "gb",
  gb: "gb",
  megabyte: "mb",
  megabytes: "mb",
  mbs: "mb",
  mb: "mb",
  piece: "nos",
  pieces: "nos",
  pcs: "nos",
  pc: "nos",
  nos: "nos",
  no: "nos",
  inch: "in",
  inches: "in",
  in: "in",
  foot: "ft",
  feet: "ft",
  ft: "ft",
  watt: "w",
  watts: "w",
  w: "w",
  volt: "v",
  volts: "v",
  v: "v",
  ampere: "a",
  amperes: "a",
  amps: "a",
  amp: "a",
  a: "a",
};

const COMBINED_UNIT_RE =
  /\b(\d+(?:\.\d+)?)\s*(millimetres?|millimeters?|mms?|mm|centimetres?|centimeters?|cms?|cm|metres?|meters?|mtrs?|mtr|m|kilograms?|kgs?|kg|milligrams?|mgs?|mg|grams?|gms?|gm|g|litres?|liters?|ltrs?|ltr|l|millilitres?|milliliters?|mls?|ml|terabytes?|tbs?|tb|gigabytes?|gbs?|gb|megabytes?|mbs?|mb|pieces?|pcs?|nos?|inch(?:es)?|in|feet|foot|ft|watts?|w|volts?|v|amps?|amperes?|a)\b/gi;

const UNIT_SYNONYMS: Array<[RegExp, string]> = [[COMBINED_UNIT_RE, ""]];

const STANDALONE_UNIT_MAP: Record<string, string> = {
  kgs: "kg",
  kilogram: "kg",
  kilograms: "kg",
  gms: "g",
  gm: "g",
  gram: "g",
  grams: "g",
  mg: "mg",
  mgs: "mg",
  milligram: "mg",
  milligrams: "mg",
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

const PARTY_NOISE_TOKENS = new Set([
  ...PARTY_LEGAL_SUFFIX_TOKENS,
  "m",
  "s",
  "ms",
  "messrs",
  "smt",
  "co",
  "company",
]);

const PARTY_TRADE_NOISE_TOKENS = new Set([
  "enterprises",
  "enterprise",
  "traders",
  "trading",
  "industries",
  "associates",
  "brothers",
  "bros",
  "sons",
  "india",
]);

const INDIAN_TRANSLITERATION_MAP: Record<string, string> = {
  shree: "sri",
  shri: "sri",
  sree: "sri",
  sri: "sri",
  laxmi: "laksmi",
  lakshmi: "laksmi",
  ganesh: "ganes",
  ganesha: "ganes",
  mahalaxmi: "mahalaksmi",
  mahalakshmi: "mahalaksmi",
  krishna: "krisna",
  krsna: "krisna",
  agarwal: "agarval",
  aggarwal: "agarval",
  agrawal: "agarval",
  choudhary: "caudari",
  chaudhary: "caudari",
  choudhury: "caudari",
  enterprizes: "enterprises",
};

const APPAREL_SIZE_TOKENS = new Set([
  "xs",
  "xxs",
  "s",
  "m",
  "l",
  "xl",
  "xxl",
  "2xl",
  "xxxl",
  "3xl",
  "4xl",
]);

const VARIANT_GRADE_TOKENS = new Set([
  "v1",
  "v2",
  "v3",
  "v4",
  "mk1",
  "mk2",
  "mk3",
  "pro",
  "air",
  "max",
  "plus",
  "ultra",
  "mini",
  "lite",
  "se",
  "fe",
  "neo",
  "heavy",
]);

const VARIANT_COLOR_TOKENS = new Set([
  "black",
  "white",
  "silver",
  "red",
  "blue",
  "green",
  "gold",
  "grey",
  "gray",
  "yellow",
  "brown",
  "pink",
  "orange",
  "purple",
  "navy",
  "beige",
]);

const EMAIL_SIMPLE_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

function foldUnicodeAndDigits(raw: string): string {
  if (!NON_ASCII_RE.test(raw)) return raw;
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFKC")
    .replace(ZERO_WIDTH_RE, "")
    .replace(DEVANAGARI_DIGITS_RE, (ch) => String(ch.charCodeAt(0) - 0x0966));
}

/**
 * Strips standalone corporate legal suffixes (`Pvt`, `Ltd`, `Limited`, `LLP`, etc.)
 * while preserving trade words (`Traders`, `Enterprises`) so `"Sharma Enterprises"` vs
 * `"Sharma Traders"` never falsely collide.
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

/**
 * Similarity-only Indian business name normalizer: strips `m/s`, `messrs`, `smt`, `co`,
 * `company`, `pvt`, `ltd`, etc., and normalizes Hindi/transliteration forms
 * (`shree`/`shri`/`sri`, `laxmi`/`lakshmi`, `ganesh`/`ganesha`, `ph`/`f`, `aggarwal`/`agarwal`).
 */
export function normalizePartyComparisonKey(
  raw: string | null | undefined,
): string {
  if (!raw) return "";
  const cleaned = foldUnicodeAndDigits(raw)
    .toLowerCase()
    .replace(/\bm\s*\/\s*s\b/gi, " ")
    .replace(/\s*&\s*sons\b/gi, " sons ")
    .replace(/\s*&\s*/g, " and ")
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, " ")
    .trim();
  if (!cleaned) return "";

  const tokens = cleaned
    .split(/\s+/)
    .filter((tok) => tok.length > 0 && !PARTY_NOISE_TOKENS.has(tok))
    .map((tok) =>
      Object.hasOwn(INDIAN_TRANSLITERATION_MAP, tok)
        ? INDIAN_TRANSLITERATION_MAP[tok]!
        : tok.replace(/ph/g, "f"),
    );

  const resolved = tokens.length > 0 ? tokens : cleaned.split(/\s+/);
  return resolved.join(" ");
}

/**
 * Strips generic business trade suffixes (`enterprises`, `traders`, `industries`, `india`, etc.)
 * strictly for multi-signal party fallback checking when secondary fields corroborate.
 */
export function normalizePartyCoreNameKey(
  raw: string | null | undefined,
): string {
  const comp = normalizePartyComparisonKey(raw);
  if (!comp) return "";
  const core = comp.split(" ").filter((t) => !PARTY_TRADE_NOISE_TOKENS.has(t));
  return (core.length > 0 ? core : comp.split(" ")).join(" ");
}

/**
 * Fast phonetic consonantal skeleton for Indian & Latin names (`shree/sri`, `aggarwal/agarwal`, `ph/f`, `v/w`).
 */
export function phoneticSkeleton(raw: string | null | undefined): string {
  const comp = normalizePartyComparisonKey(raw);
  if (!comp) return "";
  const tokens = comp.split(" ").map((tok) => {
    const mapped = Object.hasOwn(INDIAN_TRANSLITERATION_MAP, tok)
      ? INDIAN_TRANSLITERATION_MAP[tok]!
      : tok;
    const step1 = mapped
      .replace(/ph/g, "f")
      .replace(/sh/g, "s")
      .replace(/[vw]/g, "v")
      .replace(/([a-z])\1+/g, "$1");
    if (step1.length <= 2) return step1;
    const head = step1[0]!;
    const tail = step1.slice(1).replace(/[aeiou]/g, "");
    return `${head}${tail}`;
  });
  return tokens.join(" ");
}

export function normalizeMasterNameKey(raw: string | null | undefined): string {
  if (!raw) return "";
  const isAscii = !NON_ASCII_RE.test(raw);
  let text = (isAscii ? raw : foldUnicodeAndDigits(raw)).toLowerCase();

  if (text.indexOf("&") >= 0) {
    text = text.replace(/\s*&\s*/g, " and ");
  }

  if (HAS_DIGIT_RE.test(text)) {
    if (text.indexOf('"') >= 0 || text.indexOf("'") >= 0) {
      text = text.replace(/(\d+(?:\.\d+)?)\s*(?:''|"|”)\b/gi, "$1in");
    }
    text = text.replace(COMBINED_UNIT_RE, (full, num: string, u: string) => {
      const k = u.toLowerCase();
      const canon = Object.hasOwn(UNIT_INLINE_MAP, k)
        ? UNIT_INLINE_MAP[k]
        : undefined;
      return canon ? `${num}${canon}` : full;
    });
  }

  text = text.replace(isAscii ? NON_ALNUM_ASCII_RE : NON_ALNUM_UNICODE_RE, " ");

  return text.trim().split(/\s+/).filter(Boolean).join(" ");
}

/**
 * Deterministic Latin + Devanagari (Hindi) normalization for duplicate matching.
 */
export function normalizeDuplicateText(raw: string | null | undefined): string {
  const base = normalizeMasterNameKey(raw);
  if (!base) return "";
  return base
    .split(" ")
    .map((tok) =>
      Object.hasOwn(STANDALONE_UNIT_MAP, tok) ? STANDALONE_UNIT_MAP[tok]! : tok,
    )
    .join(" ");
}

export function normalizeCompactKey(raw: string | null | undefined): string {
  return normalizeDuplicateText(raw).replace(/\s+/g, "");
}

/**
 * Normalizes GSTIN / PAN / HSN / SKU / Barcode / Code identifiers (uppercase ASCII, no separators).
 */
export function normalizeIdentifierKey(raw: string | null | undefined): string {
  if (!raw) return "";
  return foldUnicodeAndDigits(raw)
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .trim();
}

export interface NormalizedGstinResult {
  gstin: string;
  valid: boolean;
  stateCode: string | null;
  pan: string | null;
  reason?: string;
}

/**
 * Canonical GSTIN normalizer backed by `@coridawn/tax` ISO-7064 Mod-36 validator.
 */
export function normalizeGstinInfo(
  raw: string | null | undefined,
): NormalizedGstinResult | null {
  const cleaned = normalizeIdentifierKey(raw);
  if (!cleaned) return null;
  const check = validateGstin(cleaned);
  return {
    gstin: cleaned,
    valid: check.valid,
    stateCode:
      check.stateCode ?? (cleaned.length >= 2 ? cleaned.slice(0, 2) : null),
    pan: check.pan ?? derivePanFromGstin(cleaned),
    reason: check.reason,
  };
}

/**
 * Strips `+91`, `0091`, leading `0`, spaces, hyphens, parens to canonical 10-digit Indian phone key.
 */
export function normalizePhoneKey(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  let digits = foldUnicodeAndDigits(raw).replace(/\D/g, "");
  if (digits.startsWith("0091") && digits.length >= 12) {
    digits = digits.slice(4);
  } else if (digits.startsWith("91") && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && digits.length === 11) {
    digits = digits.slice(1);
  }
  if (digits.length < 7) return null;
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/**
 * Canonical lowercase email normalizer; returns null for blank or malformed strings.
 */
export function normalizeEmailKey(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const cleaned = foldUnicodeAndDigits(raw).trim().toLowerCase();
  if (!cleaned || !EMAIL_SIMPLE_RE.test(cleaned)) return null;
  return cleaned;
}

/**
 * Canonical supplier bill / voucher number normalizer (`INV-0042` === `INV/0042` === `INV0042`).
 */
export function normalizeVoucherBillKey(
  raw: string | null | undefined,
): string {
  return normalizeIdentifierKey(raw);
}

/**
 * Canonical trimmed uppercase unit symbol key (`Nos` === `NOS`).
 */
export function normalizeUnitSymbolKey(raw: string | null | undefined): string {
  if (!raw) return "";
  return foldUnicodeAndDigits(raw).trim().toUpperCase();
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

function canonicalSpecKey(rawToken: string): string | null {
  const match = rawToken.match(
    /^(\d+(?:\.\d+)?)(mm|cm|m|kg|g|mg|l|ml|tb|gb|mb|in|ft|w|v|a|nos)?$/i,
  );
  if (!match) return null;
  const qty = new Decimal(match[1]!);
  const unit = (match[2] ?? "").toLowerCase();

  if (unit === "kg")
    return `mass:${qty.times(1000).toDecimalPlaces(4).toString()}g`;
  if (unit === "g") return `mass:${qty.toDecimalPlaces(4).toString()}g`;
  if (unit === "mg")
    return `mass:${qty.div(1000).toDecimalPlaces(6).toString()}g`;

  if (unit === "l")
    return `vol:${qty.times(1000).toDecimalPlaces(4).toString()}ml`;
  if (unit === "ml") return `vol:${qty.toDecimalPlaces(4).toString()}ml`;

  if (unit === "m")
    return `len:${qty.times(1000).toDecimalPlaces(4).toString()}mm`;
  if (unit === "cm")
    return `len:${qty.times(10).toDecimalPlaces(4).toString()}mm`;
  if (unit === "mm") return `len:${qty.toDecimalPlaces(4).toString()}mm`;

  if (unit === "tb")
    return `stor:${qty.times(1024).toDecimalPlaces(4).toString()}gb`;
  if (unit === "gb") return `stor:${qty.toDecimalPlaces(4).toString()}gb`;
  if (unit === "mb")
    return `stor:${qty.div(1024).toDecimalPlaces(6).toString()}gb`;

  if (unit === "in") return `dim_in:${qty.toDecimalPlaces(4).toString()}in`;
  if (unit === "ft") return `dim_ft:${qty.toDecimalPlaces(4).toString()}ft`;
  if (unit === "w") return `pow:${qty.toDecimalPlaces(4).toString()}w`;
  if (unit === "v") return `volt:${qty.toDecimalPlaces(4).toString()}v`;
  if (unit === "a") return `amp:${qty.toDecimalPlaces(4).toString()}a`;
  if (unit === "nos") return `pack:${qty.toDecimalPlaces(4).toString()}`;

  return `num:${qty.toDecimalPlaces(4).toString()}`;
}

export interface ItemSignature {
  baseTokens: string[];
  rawSpecTokens: string[];
  numericCanonicalKeys: string[];
  apparelSizes: string[];
  grades: string[];
  colors: string[];
  modelNumbers: string[];
  packMultipliers: string[];
}

/**
 * Extracts differentiating SKU attributes (numeric specs with canonical unit conversion,
 * pack multipliers, apparel sizes, grades/tiers, colors, and model numbers) BEFORE base-name matching.
 */
export function parseItemSignature(
  raw: string | null | undefined,
): ItemSignature {
  const empty: ItemSignature = {
    baseTokens: [],
    rawSpecTokens: [],
    numericCanonicalKeys: [],
    apparelSizes: [],
    grades: [],
    colors: [],
    modelNumbers: [],
    packMultipliers: [],
  };
  if (!raw) return empty;

  let preprocessed = foldUnicodeAndDigits(raw)
    .toLowerCase()
    .replace(/(\d+(?:\.\d+)?)\s*(?:''|"|”)\b/g, " $1in ")
    .replace(/\b(?:pack|box|set|carton)\s+of\s+(\d+)\b/g, " packx$1 ")
    .replace(/\b(?:x|×)\s*(\d+)\b/g, " packx$1 ")
    .replace(/\bgrade\s+([a-z0-9]+)\b/g, " grade_$1 ");

  if (HAS_DIGIT_RE.test(preprocessed)) {
    preprocessed = preprocessed.replace(
      COMBINED_UNIT_RE,
      (full, num: string, u: string) => {
        const k = u.toLowerCase();
        const canon = Object.hasOwn(UNIT_INLINE_MAP, k)
          ? UNIT_INLINE_MAP[k]
          : undefined;
        return canon ? `${num}${canon}` : full;
      },
    );
  }
  void UNIT_SYNONYMS;
  preprocessed = preprocessed.replace(/[^\p{L}\p{M}\p{N}_]+/gu, " ");
  const tokens = preprocessed
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) =>
      Object.hasOwn(STANDALONE_UNIT_MAP, tok) ? STANDALONE_UNIT_MAP[tok]! : tok,
    );

  const baseTokens: string[] = [];
  const rawSpecTokens: string[] = [];
  const numericCanonicalKeys: string[] = [];
  const apparelSizes: string[] = [];
  const grades: string[] = [];
  const colors: string[] = [];
  const modelNumbers: string[] = [];
  const packMultipliers: string[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;

    if (tok.startsWith("packx")) {
      const n = tok.slice(5);
      if (n) {
        packMultipliers.push(`pack:${n}`);
        rawSpecTokens.push(`pack of ${n}`);
      }
      continue;
    }

    if (tok.startsWith("grade_")) {
      grades.push(tok);
      rawSpecTokens.push(tok.replace("_", " "));
      continue;
    }

    const specKey = canonicalSpecKey(tok);
    if (specKey) {
      if (specKey.startsWith("pack:")) {
        packMultipliers.push(specKey);
      } else if (specKey.startsWith("num:")) {
        modelNumbers.push(tok);
        numericCanonicalKeys.push(specKey);
      } else {
        numericCanonicalKeys.push(specKey);
      }
      rawSpecTokens.push(tok);
      continue;
    }

    // Compound dimensions like `10x12` or alphanumeric models like `s24`, `a4`
    if (/\d/.test(tok)) {
      modelNumbers.push(tok);
      rawSpecTokens.push(tok);
      continue;
    }

    if (APPAREL_SIZE_TOKENS.has(tok)) {
      // Single-letter sizes (`s`, `m`, `l`) typically differentiate SKUs near end of product names
      if (tok.length >= 2 || i >= Math.max(1, tokens.length - 3)) {
        apparelSizes.push(tok);
        rawSpecTokens.push(tok.toUpperCase());
        continue;
      }
    }

    if (VARIANT_GRADE_TOKENS.has(tok)) {
      grades.push(tok);
      rawSpecTokens.push(tok);
      continue;
    }

    if (VARIANT_COLOR_TOKENS.has(tok)) {
      colors.push(tok);
      rawSpecTokens.push(tok);
      continue;
    }

    baseTokens.push(tok);
  }

  return {
    baseTokens,
    rawSpecTokens: Array.from(new Set(rawSpecTokens)),
    numericCanonicalKeys: Array.from(new Set(numericCanonicalKeys)).sort(),
    apparelSizes: Array.from(new Set(apparelSizes)).sort(),
    grades: Array.from(new Set(grades)).sort(),
    colors: Array.from(new Set(colors)).sort(),
    modelNumbers: Array.from(new Set(modelNumbers)).sort(),
    packMultipliers: Array.from(new Set(packMultipliers)).sort(),
  };
}
