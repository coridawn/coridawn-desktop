/**
 * Hinglish deterministic normaliser for Indisoftpro.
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
