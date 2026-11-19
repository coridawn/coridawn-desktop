import Decimal from "decimal.js";
import { normalizeHinglish } from "./hinglish";

export type ParsedFlowId =
  | "sale"
  | "purchase"
  | "money-in"
  | "money-out"
  | "transfer"
  | "adjustment"
  | "sale-return"
  | "purchase-return";

export interface ParsedVoucherItem {
  description: string;
  quantity: string;
  unit: string;
  rate: string;
  discount: string;
  gstPercent: number;
  taxInclusive: boolean;
  hsnSac?: string;
  stockItemId?: string | null;
}

export interface ParsedVoucherAnomaly {
  id: string;
  severity: "warning" | "error" | "info";
  message: string;
}

export interface ParsedVoucherResult {
  flowId: ParsedFlowId;
  flowNoun: string;
  partyName: string | null;
  cashOrBankName: string | null;
  toBankName: string | null;
  date: string | null; // ISO YYYY-MM-DD
  reference: string | null;
  items: ParsedVoucherItem[];
  amount: string | null; // For single-amount flows (money-in, money-out, transfer)
  narration: string | null;
  confidence: number; // 0.0 to 1.0
  anomalies: ParsedVoucherAnomaly[];
}

export interface ParserMasterContext {
  knownParties?: Array<{
    id: string;
    name: string;
    gstin?: string | null;
    partyType?: string | null;
  }>;
  knownItems?: Array<{
    id: string;
    name: string;
    baseUnit?: string | null;
    hsnSac?: string | null;
    standardRate?: string | null;
  }>;
  knownBanks?: Array<{ id: string; name: string }>;
  existingVouchers?: Array<{
    voucherNumber: string;
    partyName?: string | null;
    amount: string;
    date: string;
  }>;
}

const FLOW_NOUN_MAP: Record<ParsedFlowId, string> = {
  sale: "Tax Invoice",
  purchase: "Purchase Bill",
  "money-in": "Payment Receipt",
  "money-out": "Payment Voucher",
  transfer: "Contra Voucher",
  adjustment: "Journal Voucher",
  "sale-return": "Credit Note",
  "purchase-return": "Debit Note",
};

// Hindi number word to numeric mapping
const HINDI_NUMBER_WORDS: Record<string, number> = {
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
  barah: 12,
  pandrah: 15,
  bees: 20,
  pachees: 25,
  tees: 30,
  chalees: 40,
  pachaas: 50,
  sau: 100,
  hazaar: 1000,
  hazar: 1000,
  k: 1000,
  lakh: 100000,
  lac: 100000,
  crore: 10000000,
};

function replaceHindiNumbers(text: string): string {
  let result = text;
  // Replace combinations like "5 hazar" -> 5000, "2 lakh" -> 200000
  result = result.replace(/(\d+)\s*(?:hazaar|hazar|k)\b/gi, (_, n) =>
    String(Number(n) * 1000),
  );
  result = result.replace(/(\d+)\s*(?:lakh|lac)\b/gi, (_, n) =>
    String(Number(n) * 100000),
  );
  result = result.replace(/(\d+)\s*(?:sau)\b/gi, (_, n) =>
    String(Number(n) * 100),
  );

  // Replace standalone Hindi words
  for (const [word, val] of Object.entries(HINDI_NUMBER_WORDS)) {
    const rx = new RegExp(`\\b${word}\\b`, "gi");
    result = result.replace(rx, String(val));
  }
  return result;
}

/**
 * Determine flow type based on query vocabulary and grammar
 */
function detectFlowId(text: string): ParsedFlowId {
  const lower = text.toLowerCase();

  // 1. Returns / Notes
  if (
    lower.includes("credit note") ||
    lower.includes("sale return") ||
    lower.includes("sales return") ||
    lower.includes("customer return") ||
    lower.includes("maal wapas aaya") ||
    lower.includes("customer ne wapas kiya")
  ) {
    return "sale-return";
  }

  if (
    lower.includes("debit note") ||
    lower.includes("purchase return") ||
    lower.includes("vendor return") ||
    lower.includes("supplier return") ||
    lower.includes("supplier ko wapas") ||
    lower.includes("vendor ko wapas")
  ) {
    return "purchase-return";
  }

  // 2. Vendor bills / Purchases (checked before generic "received")
  if (
    lower.includes("vendor bill") ||
    lower.includes("received bill") ||
    lower.includes("purchase") ||
    lower.includes("bought") ||
    lower.includes("kharida") ||
    lower.includes("khareeda") ||
    lower.includes("procured") ||
    lower.includes("kharid liya")
  ) {
    return "purchase";
  }

  // 3. Transfers (Contra)
  if (
    lower.includes("transfer") ||
    lower.includes("contra") ||
    lower.includes("deposited") ||
    lower.includes("deposit") ||
    lower.includes("bank to cash") ||
    lower.includes("cash to bank") ||
    lower.includes("cash deposited") ||
    lower.includes("bank transfer") ||
    lower.includes("self transfer")
  ) {
    return "transfer";
  }

  // 4. Money In (Receipt)
  if (
    lower.includes("collected") ||
    lower.includes("collection") ||
    lower.includes("received") ||
    lower.includes("receipt") ||
    lower.includes("mila") ||
    lower.includes("mile") ||
    lower.includes("aaya") ||
    lower.includes("paisa mila") ||
    lower.includes("payment mila") ||
    lower.includes("payment received")
  ) {
    return "money-in";
  }

  // 5. Money Out (Payment / Expenses)
  if (
    lower.includes("paid") ||
    lower.includes("payment made") ||
    lower.includes("payment diya") ||
    lower.includes("diya") ||
    lower.includes("bhugtan") ||
    lower.includes("rent paid") ||
    lower.includes("salary paid") ||
    lower.includes("bill paid") ||
    lower.includes("electricity bill")
  ) {
    return "money-out";
  }

  // 6. Adjustments (Journal)
  if (
    lower.includes("journal") ||
    lower.includes("adjustment") ||
    lower.includes("accrual") ||
    lower.includes("depreciation")
  ) {
    return "adjustment";
  }

  // Default to Sale (most frequent action)
  return "sale";
}

/**
 * Extract party name from text given flow context
 */
function extractPartyName(
  text: string,
  flowId: ParsedFlowId,
  knownParties?: ParserMasterContext["knownParties"],
): string | null {
  // If known parties provided, check prioritized matches
  if (knownParties && knownParties.length > 0) {
    const textLower = text.toLowerCase();

    // 1. Full exact match
    for (const kp of knownParties) {
      if (textLower.includes(kp.name.toLowerCase())) {
        return kp.name;
      }
    }

    // 2. Clean name match (without legal entity suffixes)
    for (const kp of knownParties) {
      const cleanKp = kp.name
        .toLowerCase()
        .replace(/\s+(?:pvt|ltd|limited|llp|inc|co|corp)\b/gi, "")
        .trim();
      if (cleanKp.length > 2 && textLower.includes(cleanKp)) {
        return kp.name;
      }
    }

    // 3. First token / distinct word match (e.g. "Rohan" -> "Rohan Sharma")
    for (const kp of knownParties) {
      const firstTok = kp.name.split(/\s+/)[0]?.toLowerCase();
      if (firstTok && firstTok.length > 2) {
        const rx = new RegExp(`\\b${firstTok}\\b`, "i");
        if (rx.test(text)) {
          return kp.name;
        }
      }
    }
  }

  // Preposition-based patterns
  let match: RegExpMatchArray | null = null;

  if (flowId === "sale" || flowId === "money-out") {
    // "Sold ... to Apex Logistics", "Sharma ji ko becha"
    match =
      text.match(
        /\b(?:to|for|bill to|invoice for|ko)\s+([A-Za-z0-9\s&.-]+?)(?=\s+(?:@|at|with|ke|on|for|dated|\d|$))/i,
      ) ||
      text.match(/^([A-Za-z0-9\s&.-]+?)\s+(?:ko|ji ko|bhai ko)\b/i) ||
      text.match(/\bto\s+([A-Za-z0-9\s&.-]+)$/i);
  } else if (flowId === "purchase" || flowId === "money-in") {
    // "Bought ... from Apex", "Rohan se mila", "vendor Apex se"
    match =
      text.match(
        /\b(?:from|se|vendor|supplier)\s+([A-Za-z0-9\s&.-]+?)(?=\s+(?:@|at|with|ke|on|for|dated|\d|$))/i,
      ) ||
      text.match(/^([A-Za-z0-9\s&.-]+?)\s+(?:se|ji se|bhai se)\b/i) ||
      text.match(/\bfrom\s+([A-Za-z0-9\s&.-]+)$/i);
  }

  if (match && match[1]) {
    let name = match[1].trim();
    // Clean up trailing/leading prepositions or honorifics
    name = name
      .replace(/\b(?:ji|bhai|sir|madam|mr|mrs|shri|ko|se)\b/gi, "")
      .trim();
    // Strip trailing punctuation
    name = name.replace(/[.,;:]+$/, "").trim();
    if (
      name.length > 1 &&
      !/^(cash|bank|rent|sales|purchase|invoice|bill)$/i.test(name)
    ) {
      return name;
    }
  }

  return null;
}

/**
 * Extract Cash or Bank accounts
 */
function extractCashOrBank(
  text: string,
  knownBanks?: ParserMasterContext["knownBanks"],
): { cashOrBank: string | null; toBank: string | null } {
  let cashOrBank: string | null = null;
  let toBank: string | null = null;

  const lower = text.toLowerCase();

  if (/\bcash\b/i.test(text)) {
    cashOrBank = "Cash";
  } else if (/\bhdfc\b/i.test(text)) {
    cashOrBank = "HDFC Bank";
  } else if (/\bsbi\b/i.test(text)) {
    cashOrBank = "State Bank of India";
  } else if (/\bicici\b/i.test(text)) {
    cashOrBank = "ICICI Bank";
  } else if (/\baxis\b/i.test(text)) {
    cashOrBank = "Axis Bank";
  } else if (/\bkotak\b/i.test(text)) {
    cashOrBank = "Kotak Mahindra Bank";
  } else if (knownBanks && knownBanks.length > 0) {
    for (const b of knownBanks) {
      if (lower.includes(b.name.toLowerCase())) {
        cashOrBank = b.name;
        break;
      }
    }
  }

  // Inter-bank transfer: "cash to hdfc", "hdfc to icici"
  const transferMatch = text.match(/\b([A-Za-z]+)\s+to\s+([A-Za-z]+)\b/i);
  if (transferMatch && transferMatch[1] && transferMatch[2]) {
    const from = transferMatch[1].trim();
    const to = transferMatch[2].trim();
    if (
      /cash|hdfc|sbi|icici|axis|bank/i.test(from) &&
      /cash|hdfc|sbi|icici|axis|bank/i.test(to)
    ) {
      cashOrBank =
        from.toLowerCase() === "cash" ? "Cash" : `${from.toUpperCase()} Bank`;
      toBank =
        to.toLowerCase() === "cash" ? "Cash" : `${to.toUpperCase()} Bank`;
    }
  }

  return { cashOrBank, toBank };
}

/**
 * Extract line items from query
 */
function extractLineItems(
  text: string,
  knownItems?: ParserMasterContext["knownItems"],
): ParsedVoucherItem[] {
  const items: ParsedVoucherItem[] = [];

  // Look for tax-inclusive phrasing
  const isTaxInclusive =
    /\b(?:including\s+gst|inclusive|gst\s+included|with\s+gst\s+included)\b/i.test(
      text,
    );

  // Flat amount line-level discount phrasing only (percentage invoice discounts are handled separately)
  let discountStr = "0.00";
  const flatDiscMatch = text.match(
    /(?:flat|rs\.?|₹)\s*(\d+(?:\.\d+)?)\s*(?:disc|discount|off)\b/i,
  );
  if (flatDiscMatch && flatDiscMatch[1]) {
    discountStr = new Decimal(flatDiscMatch[1]).toFixed(2);
  }

  // GST rate extraction: "18% gst", "12% tax", "5% gst"
  let defaultGst = 18;
  const gstMatch = text.match(/(\d+(?:\.\d+)?)\s*%\s*(?:gst|igst|tax)?/i);
  if (gstMatch && gstMatch[1]) {
    const parsedGst = Number(gstMatch[1]);
    if ([0, 5, 12, 18, 28].includes(parsedGst)) {
      defaultGst = parsedGst;
    }
  }

  // Item extraction regexes
  // Pattern 1: "<Qty> [unit] <Description> [@|at|rs|₹|me] <Rate>"
  // e.g. "10 industrial pumps @ 4500", "5 borehole pumps 12000 me becha"
  const itemPattern =
    /(\d+(?:\.\d+)?)\s*(nos|pcs|kg|kgs|boxes|box|packets|pkts|mtr|meters|litres|ltr|units|sets)?\s+([A-Za-z0-9\s-]+?)\s+(?:@|at|rate|rs\.?|₹|me|mein)\s*(\d+(?:\.\d+)?)/gi;

  let match: RegExpExecArray | null;
  while ((match = itemPattern.exec(text)) !== null) {
    const qtyStr = match[1] || "1";
    const unitStr = match[2] || "Nos";
    let desc = (match[3] || "Item").trim();
    const rateStr = match[4] || "0.00";

    // Clean up description from prepositions or flow verbs
    desc = desc
      .replace(/\b(?:sold|becha|bought|kharida|with|to|from)\b/gi, "")
      .trim();

    // Check if item matches a known master
    const matchedItem = knownItems?.find(
      (k) =>
        k.name.toLowerCase() === desc.toLowerCase() ||
        k.name.toLowerCase().includes(desc.toLowerCase()) ||
        desc.toLowerCase().includes(k.name.toLowerCase()),
    );

    items.push({
      description: matchedItem?.name ?? desc,
      quantity: new Decimal(qtyStr).toString(),
      unit: matchedItem?.baseUnit ?? unitStr,
      rate: new Decimal(rateStr).toFixed(2),
      discount: discountStr,
      gstPercent: defaultGst,
      taxInclusive: isTaxInclusive,
      hsnSac: matchedItem?.hsnSac ?? undefined,
      stockItemId: matchedItem?.id ?? null,
    });
  }

  // Pattern 1B: "<Qty> [unit] <Description> <Rate> [me|mein|rate pe|pe]" (Standard Hindi grammar: "5 borehole pumps 12000 me becha")
  if (items.length === 0) {
    const hindiItemPattern =
      /(\d+(?:\.\d+)?)\s*(nos|pcs|kg|kgs|boxes|box|packets|pkts|mtr|meters|litres|ltr|units|sets|bags)?\s+([A-Za-z0-9\s-]+?)\s+(\d+(?:\.\d+)?)\s*(?:me|mein|rate\s*pe|pe|per)\b/gi;

    while ((match = hindiItemPattern.exec(text)) !== null) {
      const qtyStr = match[1] || "1";
      const unitStr = match[2] || "Nos";
      let desc = (match[3] || "Item").trim();
      const rateStr = match[4] || "0.00";

      desc = desc
        .replace(/\b(?:sold|becha|bought|kharida|with|to|from|ko|se)\b/gi, "")
        .trim();

      const matchedItem = knownItems?.find(
        (k) =>
          k.name.toLowerCase() === desc.toLowerCase() ||
          k.name.toLowerCase().includes(desc.toLowerCase()) ||
          desc.toLowerCase().includes(k.name.toLowerCase()),
      );

      items.push({
        description: matchedItem?.name ?? desc,
        quantity: new Decimal(qtyStr).toString(),
        unit: matchedItem?.baseUnit ?? unitStr,
        rate: new Decimal(rateStr).toFixed(2),
        discount: discountStr,
        gstPercent: defaultGst,
        taxInclusive: isTaxInclusive,
        hsnSac: matchedItem?.hsnSac ?? undefined,
        stockItemId: matchedItem?.id ?? null,
      });
    }
  }

  // If no items matched by pattern 1, try Pattern 2:
  // "Sold <Description> for <Rate>" or "Paid <Amount> for <Expense>"
  if (items.length === 0) {
    const simpleMatch = text.match(
      /(?:sold|bought|purchase|becha|kharida)\s+([A-Za-z0-9\s-]+?)\s+(?:for|at|@|rs\.?|₹)\s*(\d+(?:\.\d+)?)/i,
    );
    if (simpleMatch && simpleMatch[1] && simpleMatch[2]) {
      const desc = simpleMatch[1].trim();
      const rate = simpleMatch[2].trim();
      items.push({
        description: desc,
        quantity: "1",
        unit: "Nos",
        rate: new Decimal(rate).toFixed(2),
        discount: "0.00",
        gstPercent: defaultGst,
        taxInclusive: isTaxInclusive,
      });
    }
  }

  return items;
}

/**
 * Extract single amount for Money-In / Money-Out / Transfer flows
 */
function extractSingleAmount(text: string): string | null {
  // First check explicit currency indicators or action words
  const explicit =
    text.match(/(?:rs\.?|₹)\s*(\d+(?:\.\d+)?)/i) ||
    text.match(
      /\b(?:paid|received|mila|diya|amount|transfer|transferred|collected|deposited)\s*(?:salary|rent|cash)?\s*(\d+(?:\.\d+)?)\b/i,
    ) ||
    text.match(
      /\b(\d+(?:\.\d+)?)\s*(?:rs|rupees|rupaye|cash|rent|paid|mila|diya)\b/i,
    );

  if (explicit && explicit[1]) {
    try {
      const dec = new Decimal(explicit[1]);
      if (dec.greaterThan(0)) return dec.toFixed(2);
    } catch {
      // ignore
    }
  }

  // Fallback: any 3+ digit number (100 to millions)
  const anyNum = text.match(/\b(\d{3,}(?:\.\d+)?)\b/);
  if (anyNum && anyNum[1]) {
    try {
      const dec = new Decimal(anyNum[1]);
      if (dec.greaterThan(0)) return dec.toFixed(2);
    } catch {
      // ignore
    }
  }

  return null;
}

/**
 * Anomaly and compliance validation
 */
function validateAnomalies(
  result: ParsedVoucherResult,
  context?: ParserMasterContext,
): ParsedVoucherAnomaly[] {
  const anomalies: ParsedVoucherAnomaly[] = [];

  // 1. Missing GSTIN on high-value B2B sales (> ₹2,50,000)
  if (result.flowId === "sale") {
    let grandTotal = new Decimal(0);
    for (const itm of result.items) {
      const lineNet = new Decimal(itm.quantity || "1").times(
        new Decimal(itm.rate || "0"),
      );
      const taxAmt = lineNet.times(itm.gstPercent).dividedBy(100);
      grandTotal = grandTotal.plus(lineNet).plus(taxAmt);
    }

    if (grandTotal.greaterThan(250000) && result.partyName) {
      const matchedParty = context?.knownParties?.find(
        (p) => p.name.toLowerCase() === result.partyName?.toLowerCase(),
      );
      if (matchedParty && !matchedParty.gstin) {
        anomalies.push({
          id: "anom-high-val-no-gstin",
          severity: "warning",
          message: `Party ${result.partyName} has no GSTIN on record for high-value B2B sale exceeding ₹2,50,000.`,
        });
      }
    }
  }

  // 2. Duplicate invoice / payment check (same party + same amount recently)
  if (context?.existingVouchers && context.existingVouchers.length > 0) {
    const totalToCheck = result.amount || (result.items[0]?.rate ?? null);
    if (totalToCheck && result.partyName) {
      const dup = context.existingVouchers.find(
        (v) =>
          v.partyName?.toLowerCase() === result.partyName?.toLowerCase() &&
          new Decimal(v.amount).equals(new Decimal(totalToCheck)),
      );
      if (dup) {
        anomalies.push({
          id: "anom-duplicate-voucher",
          severity: "warning",
          message: `Possible duplicate voucher: Recent ${dup.voucherNumber} exists for ${result.partyName} with identical amount ₹${totalToCheck}.`,
        });
      }
    }
  }

  // 3. Rate outlier check (> 50% deviation from item master standard rate)
  if (context?.knownItems && result.items.length > 0) {
    for (const line of result.items) {
      const master = context.knownItems.find(
        (k) => k.name.toLowerCase() === line.description.toLowerCase(),
      );
      if (master?.standardRate) {
        const stdRate = new Decimal(master.standardRate);
        const actualRate = new Decimal(line.rate);
        if (stdRate.greaterThan(0)) {
          const ratio = actualRate.minus(stdRate).dividedBy(stdRate).abs();
          if (ratio.greaterThan(0.5)) {
            anomalies.push({
              id: `anom-rate-outlier-${line.description}`,
              severity: "info",
              message: `Rate for "${line.description}" (₹${line.rate}) deviates by ${(ratio.toNumber() * 100).toFixed(0)}% from standard rate (₹${master.standardRate}).`,
            });
          }
        }
      }
    }
  }

  // 4. Missing required party on credit sale or purchase
  if (
    (result.flowId === "sale" || result.flowId === "purchase") &&
    !result.partyName
  ) {
    anomalies.push({
      id: "anom-missing-party",
      severity: "info",
      message:
        "No customer/supplier specified. Will default to Cash / Walk-in party.",
    });
  }

  return anomalies;
}

function extractDateFromPrompt(text: string): string | null {
  const lower = text.toLowerCase();
  const now = new Date();

  if (/\b(?:today|aaj)\b/i.test(lower)) {
    return now.toISOString().slice(0, 10);
  }

  if (/\b(?:yesterday|kal|kal\s+becha|kal\s+kharida)\b/i.test(lower)) {
    const yest = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    return yest.toISOString().slice(0, 10);
  }

  if (/\b(?:parso|day\s+before\s+yesterday)\b/i.test(lower)) {
    const dby = new Date(now.getTime() - 48 * 60 * 60 * 1000);
    return dby.toISOString().slice(0, 10);
  }

  // ISO pattern: 2026-11-12
  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1]!;

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = text.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/);
  if (dmyMatch && dmyMatch[1] && dmyMatch[2] && dmyMatch[3]) {
    const d = dmyMatch[1].padStart(2, "0");
    const m = dmyMatch[2].padStart(2, "0");
    const y = dmyMatch[3];
    return `${y}-${m}-${d}`;
  }

  return null;
}

/**
 * Main deterministic voucher parser: handles English + Hinglish with high precision.
 */
export function parseVoucherPrompt(
  rawPrompt: string,
  context?: ParserMasterContext,
): ParsedVoucherResult {
  const cleanPrompt = rawPrompt.trim();
  if (!cleanPrompt) {
    return {
      flowId: "sale",
      flowNoun: "Tax Invoice",
      partyName: null,
      cashOrBankName: null,
      toBankName: null,
      date: null,
      reference: null,
      items: [],
      amount: null,
      narration: null,
      confidence: 0,
      anomalies: [],
    };
  }

  // Step 1: Normalize Hindi numbers and Hinglish phrasing
  const withNumbers = replaceHindiNumbers(cleanPrompt);
  const normalized = normalizeHinglish(withNumbers).normalized;

  // Step 2: Flow detection
  const flowId = detectFlowId(normalized);
  const flowNoun = FLOW_NOUN_MAP[flowId];

  // Step 3: Date extraction
  const dateIso =
    extractDateFromPrompt(withNumbers) || extractDateFromPrompt(normalized);

  // Step 4: Party extraction
  const partyName = extractPartyName(
    withNumbers,
    flowId,
    context?.knownParties,
  );

  // Step 5: Cash / Bank extraction
  const { cashOrBank, toBank } = extractCashOrBank(
    withNumbers,
    context?.knownBanks,
  );

  // Step 6: Line items or single amount
  let items: ParsedVoucherItem[] = [];
  let amount: string | null = null;

  if (
    flowId === "sale" ||
    flowId === "purchase" ||
    flowId === "sale-return" ||
    flowId === "purchase-return"
  ) {
    items = extractLineItems(withNumbers, context?.knownItems);
    // If no line items extracted, check for single lump sum
    if (items.length === 0) {
      amount = extractSingleAmount(withNumbers);
      if (amount) {
        items.push({
          description:
            flowId === "sale" ? "General Sales" : "General Purchases",
          quantity: "1",
          unit: "Nos",
          rate: amount,
          discount: "0.00",
          gstPercent: 18,
          taxInclusive: false,
        });
      }
    }
  } else {
    // Money-in, money-out, transfer
    amount = extractSingleAmount(withNumbers);
  }

  // Step 7: Confidence score
  let confidence = 0.5;
  if (partyName) confidence += 0.2;
  if (items.length > 0 || amount) confidence += 0.2;
  if (dateIso) confidence += 0.1;
  confidence = Math.min(1.0, confidence);

  const result: ParsedVoucherResult = {
    flowId,
    flowNoun,
    partyName,
    cashOrBankName: cashOrBank,
    toBankName: toBank,
    date: dateIso,
    reference: null,
    items,
    amount,
    narration: `Recorded via AI Assistant: "${cleanPrompt}"`,
    confidence,
    anomalies: [],
  };

  // Step 8: Validate anomalies against context
  result.anomalies = validateAnomalies(result, context);

  return result;
}
