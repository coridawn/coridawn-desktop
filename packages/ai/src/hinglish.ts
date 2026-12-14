/**
 * Hinglish deterministic normaliser for Coridawn.
 * Roman script only — maps Hinglish queries into canonical English intents,
 * parses Hindi number words and units, and detects Devanagari script.
 */

export const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

export const DEVANAGARI_MESSAGE =
  "Please type in English letters (Hinglish is fine).";

/**
 * Lexicon of 200+ Hinglish words and multi-word phrases mapped to canonical English tokens.
 * Multi-word phrases are listed first so longer sequences match before single words.
 */
export const HINGLISH_PHRASE_MAP: Array<[RegExp, string]> = [
  // Multi-word time & period phrases
  [/\bis\s+mahine\b/gi, "this month"],
  [/\bpichle\s+mahine\b/gi, "last month"],
  [/\bpichla\s+mahina\b/gi, "last month"],
  [/\bis\s+saal\b/gi, "this financial year"],
  [/\bis\s+saal\s+ka\b/gi, "this financial year"],
  [/\bpichle\s+saal\b/gi, "last financial year"],
  [/\bpichla\s+saal\b/gi, "last financial year"],
  [/\bis\s+hafte\b/gi, "this week"],
  [/\bpichle\s+hafte\b/gi, "last week"],
  [/\baaj\s+ka\b/gi, "today"],
  [/\baaj\s+ke\b/gi, "today"],
  [/\bkal\s+ka\b/gi, "yesterday"],
  [/\bkal\s+ke\b/gi, "yesterday"],
  [/\bkal\s+aaya\b/gi, "yesterday came"],
  [/\bkal\s+gaya\b/gi, "yesterday paid"],
  [/\bpaisa\s+aaya\b/gi, "money received sales"],
  [/\bpaise\s+aaye\b/gi, "money received sales"],
  [/\baaya\b/gi, "came"],
  [/\baaye\b/gi, "came"],
  [/\bparso\s+ka\b/gi, "day before yesterday"],
  [/\bparso\s+ke\b/gi, "day before yesterday"],
  [/\babhi\s+tak\b/gi, "so far"],
  [/\baaj\s+tak\b/gi, "so far"],

  // Quantifiers & superlatives
  [/\bsabse\s+zyada\b/gi, "most"],
  [/\bsabse\s+jyada\b/gi, "most"],
  [/\bsabse\s+bada\b/gi, "most"],
  [/\bsabse\s+badi\b/gi, "most"],
  [/\bsabse\s+kam\b/gi, "least"],
  [/\bsabse\s+chhota\b/gi, "least"],
  [/\bsabse\s+chhoti\b/gi, "least"],
  [/\btop\s+wale\b/gi, "top"],
  [/\bkitna\s+baaki\s+hai\b/gi, "how much outstanding"],
  [/\bkitna\s+bakaya\s+hai\b/gi, "how much outstanding"],
  [/\bkitna\s+dena\s+hai\b/gi, "how much owe"],
  [/\bkitna\s+lena\s+hai\b/gi, "how much receivable"],
  [/\bkitna\s+paisa\b/gi, "how much money"],
  [/\bkitne\s+rupaye\b/gi, "how much money"],
  [/\bkitna\s+cash\b/gi, "cash in hand"],
  [/\bstock\s+kam\s+wale\b/gi, "low stock"],
  [/\bkam\s+stock\b/gi, "low stock"],
  [/\bmaal\s+kam\b/gi, "low stock"],
  [/\bkam\s+maal\b/gi, "low stock"],

  // Draft actions
  [/\breminder\s+banao\b/gi, "prepare a reminder draft"],
  [/\breminder\s+bana\s+do\b/gi, "prepare a reminder draft"],
  [/\bbill\s+banao\b/gi, "draft a sale bill"],
  [/\bentry\s+banao\b/gi, "draft an entry"],
  [/\bbech\s+diya\b/gi, "draft a sale"],
  [/\bbecha\s+hai\b/gi, "draft a sale"],
  [/\bsale\s+kiya\b/gi, "draft a sale"],
  [/\bkharid\s+liya\b/gi, "draft a purchase"],
  [/\bkhareeda\b/gi, "draft a purchase"],
  [/\bbill\s+aaya\b/gi, "draft a purchase"],

  // Single word mappings
  [/\bkitna\b/gi, "how much"],
  [/\bkitne\b/gi, "how many"],
  [/\bkitni\b/gi, "how much"],
  [/\bkaun\b/gi, "who"],
  [/\bkisko\b/gi, "whom"],
  [/\bkisne\b/gi, "who"],
  [/\bkiska\b/gi, "whose"],
  [/\bkiski\b/gi, "whose"],
  [/\bkiske\b/gi, "whose"],

  // Accounting concepts: Receivables / Payables
  [/\budhaar\b/gi, "outstanding"],
  [/\bbakaya\b/gi, "outstanding"],
  [/\bbaaki\b/gi, "outstanding"],
  [/\bbaki\b/gi, "outstanding"],
  [/\blena\b/gi, "receivable"],
  [/\blene\b/gi, "receivable"],
  [/\bleni\b/gi, "receivable"],
  [/\bdena\b/gi, "owe"],
  [/\bdene\b/gi, "owe"],
  [/\bdeni\b/gi, "owe"],

  // Money & Cash
  [/\bpaisa\b/gi, "money"],
  [/\bpaise\b/gi, "money"],
  [/\brupaye\b/gi, "rupees"],
  [/\brupya\b/gi, "rupees"],
  [/\brokad\b/gi, "cash"],
  [/\brokda\b/gi, "cash"],
  [/\bnagad\b/gi, "cash"],
  [/\bnagdi\b/gi, "cash"],

  // Sales & Revenue
  [/\bbikri\b/gi, "sales"],
  [/\bbechna\b/gi, "sales"],
  [/\bbecha\b/gi, "sales"],
  [/\bbikee\b/gi, "sales"],
  [/\bvikray\b/gi, "sales"],

  // Purchases & Expenses
  [/\bkharid\b/gi, "purchases"],
  [/\bkhareed\b/gi, "purchases"],
  [/\bkharida\b/gi, "purchases"],
  [/\bkharcha\b/gi, "expenses"],
  [/\bkharche\b/gi, "expenses"],
  [/\blagat\b/gi, "cost"],

  // Profit & Loss
  [/\bnaafa\b/gi, "profit"],
  [/\bmunafa\b/gi, "profit"],
  [/\bfayda\b/gi, "profit"],
  [/\blabh\b/gi, "profit"],
  [/\bnuksan\b/gi, "loss"],
  [/\bghata\b/gi, "loss"],
  [/\bhani\b/gi, "loss"],

  // Stock & Inventory
  [/\bmaal\b/gi, "stock"],
  [/\bsaman\b/gi, "stock"],
  [/\bgodown\b/gi, "godown"],
  [/\bgodam\b/gi, "godown"],

  // Time tokens
  [/\baaj\b/gi, "today"],
  [/\bkal\b/gi, "yesterday"],
  [/\bparso\b/gi, "day before yesterday"],
  [/\bmahina\b/gi, "month"],
  [/\bmahine\b/gi, "month"],
  [/\bsaal\b/gi, "year"],
  [/\bvarsh\b/gi, "year"],
  [/\bhafta\b/gi, "week"],
  [/\bhafte\b/gi, "week"],

  // Verbs
  [/\bdikhao\b/gi, "show"],
  [/\bdikha\b/gi, "show"],
  [/\bbatao\b/gi, "show"],
  [/\bbata\b/gi, "show"],
  [/\bbataiye\b/gi, "show"],
  [/\bbanao\b/gi, "create"],
  [/\bbana\b/gi, "create"],
  [/\bbhejo\b/gi, "send"],
  [/\bbhej\b/gi, "send"],
  [/\blagao\b/gi, "apply"],

  // Connectors & pronouns
  [/\bmere\b/gi, "my"],
  [/\bmera\b/gi, "my"],
  [/\bmeri\b/gi, "my"],
  [/\bhumara\b/gi, "our"],
  [/\bhamara\b/gi, "our"],
  [/\bka\b/gi, "of"],
  [/\bke\b/gi, "of"],
  [/\bki\b/gi, "of"],
  [/\bko\b/gi, "to"],
  [/\bse\b/gi, "from"],
  [/\bpe\b/gi, "at"],
  [/\bpar\b/gi, "at"],
  [/\bmein\b/gi, "in"],
  [/\bme\b/gi, "in"],
  [/\bwala\b/gi, "of"],
  [/\bwali\b/gi, "of"],
  [/\bwale\b/gi, "of"],
  [/\bhai\b/gi, "is"],
  [/\bhain\b/gi, "are"],
  [/\btha\b/gi, "was"],
  [/\bthe\b/gi, "were"],
  [/\bthi\b/gi, "was"],
  [/\bhui\b/gi, "occurred"],
  [/\bhua\b/gi, "occurred"],
];

/**
 * Hindi number words to Arabic numerals mapping.
 */
const HINDI_NUMBERS: Record<string, number> = {
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  che: 6,
  saat: 7,
  sat: 7,
  aath: 8,
  ath: 8,
  nau: 9,
  das: 10,
  gyarah: 11,
  baarah: 12,
  terah: 13,
  chaudah: 14,
  pandrah: 15,
  solah: 16,
  satrah: 17,
  atharah: 18,
  unnis: 19,
  bees: 20,
  pachees: 25,
  tees: 30,
  paintees: 35,
  chalis: 40,
  pachas: 50,
  saath: 60,
  sattar: 70,
  assi: 80,
  nabbe: 90,
  sau: 100,
  hazaar: 1000,
  hazar: 1000,
  lakh: 100000,
  lac: 100000,
  crore: 10000000,
  cr: 10000000,
};

/**
 * Parses Hindi number expressions such as:
 * "25 hazaar" -> "25000"
 * "2.5 lakh" -> "250000"
 * "5k" -> "5000"
 * "das box" -> "10 box"
 */
export function normalizeHindiNumbers(text: string): string {
  let result = text;

  // Replace shorthand units like "5k" or "2.5k"
  result = result.replace(/(\d+(?:\.\d+)?)\s*k\b/gi, (_, n) =>
    String(Math.round(parseFloat(n) * 1000)),
  );

  // Replace "2.5 lakh" or "10 hazaar" or "5 crore"
  result = result.replace(
    /(\d+(?:\.\d+)?)\s*(hazaar|hazar|lakh|lac|crore|cr|sau)\b/gi,
    (_, numStr, unitStr) => {
      const num = parseFloat(numStr);
      const mult = HINDI_NUMBERS[unitStr.toLowerCase()] ?? 1;
      return String(Math.round(num * mult));
    },
  );

  // Replace single word numbers like "ek", "do", "teen", "char", "paanch", "das", "sau", "hazaar"
  for (const [word, val] of Object.entries(HINDI_NUMBERS)) {
    const rx = new RegExp(`\\b${word}\\b`, "gi");
    result = result.replace(rx, String(val));
  }

  return result;
}

/**
 * Normalises a raw user query string:
 * 1. Checks if it contains Devanagari script.
 * 2. Lowercases and strips excessive punctuation.
 * 3. Normalises Hindi number words and multiplier units.
 * 4. Substitutes Hinglish patterns and lexicon phrases with canonical English equivalents.
 */
export function normalizeHinglish(raw: string): {
  normalized: string;
  isDevanagari: boolean;
} {
  if (DEVANAGARI_REGEX.test(raw)) {
    return {
      normalized: raw,
      isDevanagari: true,
    };
  }

  let text = raw.replace(/[’‘]/g, "'").trim();

  // Parse Hindi numbers and units first ("25 hazaar" -> "25000", "2.5 lakh" -> "250000", "5k" -> "5000")
  text = normalizeHindiNumbers(text);

  // High-priority sentence-level templates:
  // "Sharma ko 10 box tile spacer 450 rate pe bech diya" -> "draft a sale for Sharma, 10 box of tile spacer at 450"
  text = text.replace(
    /\b([a-zA-Z][\w&.'-]*)\s+ko\s+(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?\s+([a-zA-Z0-9\s-]+?)\s+(\d+(?:\.\d+)?)\s+rate\s+pe\s+(?:bech\s+diya|becha|sale\s+kiya)\b/gi,
    (_, party, qty, unit, item, rate) =>
      `draft a sale for ${capitalize(party)}, ${qty} ${unit ?? "pieces"} of ${item.trim()} at ${rate}`,
  );

  // "Verma ko 5000 ka reminder banao" -> "draft a reminder for Verma, 1 of Reminder at 5000"
  text = text.replace(
    /\b([a-zA-Z][\w&.'-]*)\s+ko\s+(\d+(?:\.\d+)?)\s+ka\s+reminder\s+(?:banao|bana\s+do)\b/gi,
    (_, party, amount) =>
      `draft a reminder for ${capitalize(party)}, 1 of Reminder at ${amount}`,
  );

  // "supplier ka bill 25000 ka aaya" -> "draft a purchase for Supplier, 1 of Bill at 25000"
  text = text.replace(
    /\b(?:supplier|vendor)\s+ka\s+bill\s+(\d+(?:\.\d+)?)\s*(?:ka)?\s*aaya\b/gi,
    (_, amount) => `draft a purchase for Supplier, 1 of Bill at ${amount}`,
  );

  // "Sharma ka kitna baaki hai" -> "statement for Sharma how much outstanding"
  text = text.replace(
    /\b([a-zA-Z][\w&.'-]*)\s+ka\s+kitna\s+(?:baaki|bakaya|udhaar)\s*(?:hai)?\b/gi,
    (_, party) => `statement for ${capitalize(party)} how much outstanding`,
  );

  // Apply Hinglish lexicon phrase by phrase
  for (const [rx, replacement] of HINGLISH_PHRASE_MAP) {
    text = text.replace(rx, replacement);
  }

  // Clean extra whitespace
  text = text.replace(/\s+/g, " ").trim();

  return {
    normalized: text,
    isDevanagari: false,
  };
}

function capitalize(str: string): string {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

const DEVA_VOWELS: Record<string, string> = {
  "\u0905": "a",
  "\u0906": "aa",
  "\u0907": "i",
  "\u0908": "ee",
  "\u0909": "u",
  "\u090A": "oo",
  "\u090B": "ri",
  "\u090F": "e",
  "\u0910": "ai",
  "\u0913": "o",
  "\u0914": "au",
};

const DEVA_MATRAS: Record<string, string> = {
  "\u093E": "a",
  "\u093F": "i",
  "\u0940": "ee",
  "\u0941": "u",
  "\u0942": "oo",
  "\u0943": "ri",
  "\u0947": "e",
  "\u0948": "ai",
  "\u094B": "o",
  "\u094C": "au",
};

const DEVA_CONSONANTS: Record<string, string> = {
  "\u0915": "k",
  "\u0916": "kh",
  "\u0917": "g",
  "\u0918": "gh",
  "\u0919": "ng",
  "\u091A": "ch",
  "\u091B": "chh",
  "\u091C": "j",
  "\u091D": "jh",
  "\u091E": "ny",
  "\u091F": "t",
  "\u0920": "th",
  "\u0921": "d",
  "\u0922": "dh",
  "\u0923": "n",
  "\u0924": "t",
  "\u0925": "th",
  "\u0926": "d",
  "\u0927": "dh",
  "\u0928": "n",
  "\u0929": "n",
  "\u092A": "p",
  "\u092B": "ph",
  "\u092C": "b",
  "\u092D": "bh",
  "\u092E": "m",
  "\u092F": "y",
  "\u0930": "r",
  "\u0931": "r",
  "\u0932": "l",
  "\u0933": "l",
  "\u0935": "v",
  "\u0936": "sh",
  "\u0937": "sh",
  "\u0938": "s",
  "\u0939": "h",
  "\u0958": "q",
  "\u0959": "kh",
  "\u095A": "gh",
  "\u095B": "z",
  "\u095C": "d",
  "\u095D": "dh",
  "\u095E": "f",
  "\u095F": "y",
};

const DEVA_DIGITS: Record<string, string> = {
  "\u0966": "0",
  "\u0967": "1",
  "\u0968": "2",
  "\u0969": "3",
  "\u096A": "4",
  "\u096B": "5",
  "\u096C": "6",
  "\u096D": "7",
  "\u096E": "8",
  "\u096F": "9",
};

/**
 * Deterministic Devanagari -> Roman Hinglish transliterator used for instant
 * client interim captions and safe offline fallback when Hinglish is preferred.
 */
export function transliterateDevanagariToHinglish(input: string): string {
  if (!DEVANAGARI_REGEX.test(input)) return input;
  const chars = Array.from(input);
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i] ?? "";
    const next = chars[i + 1] ?? "";
    if (ch in DEVA_DIGITS) {
      out += DEVA_DIGITS[ch];
      continue;
    }
    if (ch === "\u0964" || ch === "\u0965") {
      out += ". ";
      continue;
    }
    if (ch === "\u093C") {
      continue; // Nukta marker handled when combined or ignored cleanly
    }
    if (ch in DEVA_VOWELS) {
      out += DEVA_VOWELS[ch];
      continue;
    }
    if (ch in DEVA_CONSONANTS) {
      const base = DEVA_CONSONANTS[ch]!;
      if (next === "\u094D") {
        // Virama suppresses inherent 'a'
        out += base;
        i += 1;
      } else if (next in DEVA_MATRAS) {
        out += `${base}${DEVA_MATRAS[next]}`;
        i += 1;
      } else {
        const atWordEnd =
          !next || /[\s.,!?;:\-()/\u0964]/.test(next);
        out += atWordEnd ? base : `${base}a`;
      }
      continue;
    }
    if (ch === "\u0902" || ch === "\u0901") {
      out += "n";
      continue;
    }
    if (ch === "\u0903") {
      out += "h";
      continue;
    }
    if (ch in DEVA_MATRAS) {
      out += DEVA_MATRAS[ch];
      continue;
    }
    out += ch;
  }
  return out.replace(/\s+/g, " ").trim();
}

const ACCOUNTING_TERM_CANONICAL: Array<[RegExp, string]> = [
  [/\bgstr\s*[-\s]?\s*1\b/gi, "GSTR-1"],
  [/\bgstr\s*[-\s]?\s*2\s*b\b/gi, "GSTR-2B"],
  [/\bgstr\s*[-\s]?\s*3\s*b\b/gi, "GSTR-3B"],
  [/\be[\s-]?way[\s-]?bill\b/gi, "e-Way Bill"],
  [/\be[\s-]?invoice\b/gi, "e-Invoice"],
  [/\bp\s*(?:&|and)\s*l\b/gi, "P&L"],
  [/\bgstin\b/gi, "GSTIN"],
  [/\bcgst\b/gi, "CGST"],
  [/\bsgst\b/gi, "SGST"],
  [/\bigst\b/gi, "IGST"],
  [/\bgst\b/gi, "GST"],
  [/\bitc\b/gi, "ITC"],
  [/\bhsn\b/gi, "HSN"],
  [/\bsac\b/gi, "SAC"],
  [/\btds\b/gi, "TDS"],
  [/\btcs\b/gi, "TCS"],
  [/\bcogs\b/gi, "COGS"],
  [/\bcost\s+cent(?:er|re)\b/gi, "Cost Centre"],
  [/\bprofit\s+cent(?:er|re)\b/gi, "Profit Centre"],
  [/\b([0-9]+(?:\.[0-9]+)?)\s*(?:rs\.?|rupees?)\b/gi, "₹$1"],
];

function stripSpokenFillersAndStutters(input: string): string {
  let text = input
    .replace(/\b(?:u+m+|u+h+|e+r+|h+m+m*)\b,?/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Collapse immediate repeated words ("the the", "ka ka") excluding numeric tokens
  text = text.replace(/\b([a-zA-Z]{2,})\s+\1\b/gi, "$1");

  // Collapse repeated false-start prefix within a clause ("I want to create I want to create an item")
  text = text.replace(
    /\b((?:[a-zA-Z0-9']+\s+){2,6})\1+/gi,
    "$1",
  );

  // If sentence 1 is a truncated false-start question repeated by sentence 2
  const parts = text
    .split(/(?<=[.?!])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const deduped: string[] = [];
    for (let i = 0; i < parts.length; i++) {
      const cur = parts[i]!;
      const next = parts[i + 1];
      if (next) {
        const curWords = cur
          .replace(/[.?!]+$/, "")
          .toLowerCase()
          .split(/\s+/)
          .filter(Boolean);
        const nextWords = next
          .replace(/[.?!]+$/, "")
          .toLowerCase()
          .split(/\s+/)
          .filter(Boolean);
        const sharedCount = Math.min(curWords.length, 4);
        const prefixMatches =
          sharedCount >= 3 &&
          curWords.slice(0, sharedCount).join(" ") ===
            nextWords.slice(0, sharedCount).join(" ") &&
          nextWords.length > curWords.length;
        if (prefixMatches) continue;
      }
      deduped.push(cur);
    }
    text = deduped.join(" ");
  }

  return text.replace(/\s+/g, " ").trim();
}

/**
 * Deterministic speech-transcript normalizer:
 * 1. Converts Devanagari -> Roman Hinglish when scriptPreference !== "devanagari".
 * 2. Strips spoken fillers & repeated false starts/stutters.
 * 3. Formats Indian accounting acronyms & cleans sentence punctuation.
 */
export function normalizeDictationOutput(
  rawText: string,
  scriptPreference: "hinglish" | "devanagari" | "auto" = "hinglish",
  options?: { capitalizeFirst?: boolean },
): string {
  const trimmed = rawText.trim();
  if (!trimmed) return "";

  let text =
    scriptPreference === "devanagari"
      ? trimmed
      : transliterateDevanagariToHinglish(trimmed);

  text = stripSpokenFillersAndStutters(text);

  for (const [rx, replacement] of ACCOUNTING_TERM_CANONICAL) {
    text = text.replace(rx, replacement);
  }

  text = text
    .replace(/\s+([,?.!])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return "";
  if (options?.capitalizeFirst === false) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
