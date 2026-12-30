import { ZERO, formatMoney, toDecimal } from "./decimal";

export interface ParsedStatementLine {
  txnDate: string; // YYYY-MM-DD
  description: string;
  reference: string | null;
  debit: string; // non-negative decimal string
  credit: string; // non-negative decimal string
  balance: string | null;
  rowHash: string;
  source: "csv" | "ofx" | "aa";
}

export interface CsvParseOptions {
  dateColumn?: string;
  descriptionColumn?: string;
  referenceColumn?: string;
  debitColumn?: string;
  creditColumn?: string;
  amountColumn?: string;
  balanceColumn?: string;
  /** If true, positive signed Amount is credit (inflow) and negative is debit (outflow). */
  positiveIsCredit?: boolean;
}

export interface ParseResult {
  lines: ParsedStatementLine[];
  skippedRows: number;
  errors: string[];
}

/** Deterministic, runtime-agnostic hash (FNV-1a 64-bit hex-encoded). */
export function computeStatementRowHash(
  txnDate: string,
  debit: string,
  credit: string,
  reference: string | null,
  description: string,
  occurrenceIndex = 0,
): string {
  const payload = [
    txnDate,
    debit,
    credit,
    (reference ?? "").trim().toLowerCase(),
    description.trim().toLowerCase().replaceAll(/\s+/g, " "),
    String(occurrenceIndex),
  ].join("|");

  let h1 = 0x811c9dc5;
  let h2 = 0xcbf29ce4;
  for (let i = 0; i < payload.length; i += 1) {
    const c = payload.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c;
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

const MONTH_MAP: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

export function normalizeStatementDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or ISO timestamp
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // OFX YYYYMMDD[HHMMSS...]
  const ofxMatch = /^(\d{4})(\d{2})(\d{2})/.exec(trimmed);
  if (ofxMatch) {
    return `${ofxMatch[1]}-${ofxMatch[2]}-${ofxMatch[3]}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const dd = dmyMatch[1]!.padStart(2, "0");
    const mm = dmyMatch[2]!.padStart(2, "0");
    const yyyy = dmyMatch[3]!;
    return `${yyyy}-${mm}-${dd}`;
  }

  // DD-MMM-YYYY or DD MMM YYYY
  const dMonYMatch = /^(\d{1,2})[\s-]([A-Za-z]{3})[\s-](\d{4})$/.exec(trimmed);
  if (dMonYMatch) {
    const dd = dMonYMatch[1]!.padStart(2, "0");
    const mon = MONTH_MAP[dMonYMatch[2]!.toLowerCase()];
    if (!mon) return null;
    return `${dMonYMatch[3]}-${mon}-${dd}`;
  }

  return null;
}

function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const lowered = headers.map((h) => h.toLowerCase().trim());
  for (const candidate of candidates) {
    const target = candidate.toLowerCase().trim();
    const exact = lowered.indexOf(target);
    if (exact >= 0) return exact;
  }
  for (const candidate of candidates) {
    const target = candidate.toLowerCase().trim();
    const partial = lowered.findIndex((h) => h.includes(target));
    if (partial >= 0) return partial;
  }
  return -1;
}

/**
 * Header-aware CSV bank statement parser supporting Indian comma formatting,
 * separate Debit/Credit columns or a single signed Amount column.
 */
export function parseBankCsv(
  csvText: string,
  options: CsvParseOptions = {},
): ParseResult {
  const rawLines = csvText
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);

  if (rawLines.length < 2) {
    return {
      lines: [],
      skippedRows: 0,
      errors: ["CSV must contain a header and at least one row."],
    };
  }

  const headers = splitCsvLine(rawLines[0]!);
  const dateIdx = findColumnIndex(
    headers,
    options.dateColumn
      ? [options.dateColumn]
      : ["txn date", "transaction date", "value date", "date"],
  );
  const descIdx = findColumnIndex(
    headers,
    options.descriptionColumn
      ? [options.descriptionColumn]
      : ["narration", "description", "particulars", "remarks", "memo"],
  );
  const refIdx = findColumnIndex(
    headers,
    options.referenceColumn
      ? [options.referenceColumn]
      : ["reference", "chq/ref no", "utr", "ref no", "cheque"],
  );
  const debitIdx = findColumnIndex(
    headers,
    options.debitColumn ? [options.debitColumn] : ["debit", "withdrawal", "dr"],
  );
  const creditIdx = findColumnIndex(
    headers,
    options.creditColumn ? [options.creditColumn] : ["credit", "deposit", "cr"],
  );
  const amountIdx = findColumnIndex(
    headers,
    options.amountColumn ? [options.amountColumn] : ["amount"],
  );
  const balIdx = findColumnIndex(
    headers,
    options.balanceColumn
      ? [options.balanceColumn]
      : ["closing balance", "balance"],
  );

  const errors: string[] = [];
  if (dateIdx < 0) {
    errors.push("Could not identify a date column in CSV header.");
    return { lines: [], skippedRows: rawLines.length - 1, errors };
  }
  if (debitIdx < 0 && creditIdx < 0 && amountIdx < 0) {
    errors.push(
      "Could not identify Debit/Credit or Amount column in CSV header.",
    );
    return { lines: [], skippedRows: rawLines.length - 1, errors };
  }

  const positiveIsCredit = options.positiveIsCredit ?? true;
  const occurrenceCounter = new Map<string, number>();
  const lines: ParsedStatementLine[] = [];
  let skippedRows = 0;

  for (let i = 1; i < rawLines.length; i += 1) {
    const cols = splitCsvLine(rawLines[i]!);
    const rawDate = cols[dateIdx] ?? "";
    const txnDate = normalizeStatementDate(rawDate);
    if (!txnDate) {
      skippedRows += 1;
      errors.push(`Row ${i + 1}: invalid date "${rawDate}".`);
      continue;
    }

    const description = descIdx >= 0 ? (cols[descIdx] ?? "") : "";
    const reference = refIdx >= 0 && cols[refIdx] ? cols[refIdx]! : null;

    let debit = ZERO;
    let credit = ZERO;

    if (debitIdx >= 0 || creditIdx >= 0) {
      const drRaw = debitIdx >= 0 ? cols[debitIdx] : "";
      const crRaw = creditIdx >= 0 ? cols[creditIdx] : "";
      if (drRaw) debit = toDecimal(drRaw).abs();
      if (crRaw) credit = toDecimal(crRaw).abs();
    } else if (amountIdx >= 0) {
      const amtRaw = cols[amountIdx] ?? "";
      const amt = toDecimal(amtRaw);
      if (positiveIsCredit) {
        if (amt.gte(ZERO)) credit = amt;
        else debit = amt.abs();
      } else {
        if (amt.gte(ZERO)) debit = amt;
        else credit = amt.abs();
      }
    }

    const balance =
      balIdx >= 0 && cols[balIdx] ? formatMoney(toDecimal(cols[balIdx])) : null;
    const debitStr = formatMoney(debit);
    const creditStr = formatMoney(credit);
    const baseKey = `${txnDate}|${debitStr}|${creditStr}|${reference ?? ""}|${description}`;
    const occ = occurrenceCounter.get(baseKey) ?? 0;
    occurrenceCounter.set(baseKey, occ + 1);

    lines.push({
      txnDate,
      description,
      reference,
      debit: debitStr,
      credit: creditStr,
      balance,
      rowHash: computeStatementRowHash(
        txnDate,
        debitStr,
        creditStr,
        reference,
        description,
        occ,
      ),
      source: "csv",
    });
  }

  return { lines, skippedRows, errors };
}

function extractOfxTag(block: string, tag: string): string | null {
  const xmlRe = new RegExp(`<${tag}>([^<]*)</${tag}>`, "i");
  const xmlMatch = xmlRe.exec(block);
  if (xmlMatch?.[1]) return xmlMatch[1].trim();

  const sgmlRe = new RegExp(`<${tag}>([^\\r\\n<]*)`, "i");
  const sgmlMatch = sgmlRe.exec(block);
  if (sgmlMatch?.[1]) return sgmlMatch[1].trim();

  return null;
}

/**
 * OFX SGML/XML parser extracting `<STMTTRN>` transaction blocks.
 */
export function parseBankOfx(ofxText: string): ParseResult {
  const blocks = ofxText.split(/<STMTTRN>/i).slice(1);
  if (blocks.length === 0) {
    return {
      lines: [],
      skippedRows: 0,
      errors: ["No <STMTTRN> blocks found in OFX payload."],
    };
  }

  const occurrenceCounter = new Map<string, number>();
  const lines: ParsedStatementLine[] = [];
  const errors: string[] = [];
  let skippedRows = 0;

  blocks.forEach((rawBlock, idx) => {
    const block = rawBlock.split(/<\/STMTTRN>/i)[0] ?? rawBlock;
    const rawDate = extractOfxTag(block, "DTPOSTED");
    const txnDate = rawDate ? normalizeStatementDate(rawDate) : null;
    if (!txnDate) {
      skippedRows += 1;
      errors.push(`OFX txn #${idx + 1}: missing or invalid DTPOSTED.`);
      return;
    }

    const rawAmt = extractOfxTag(block, "TRNAMT");
    if (!rawAmt) {
      skippedRows += 1;
      errors.push(`OFX txn #${idx + 1}: missing TRNAMT.`);
      return;
    }

    const amt = toDecimal(rawAmt);
    const debit = amt.lt(ZERO) ? formatMoney(amt.abs()) : "0.00";
    const credit = amt.gte(ZERO) ? formatMoney(amt) : "0.00";
    const fitId = extractOfxTag(block, "FITID");
    const checkNum = extractOfxTag(block, "CHECKNUM");
    const name = extractOfxTag(block, "NAME") ?? "";
    const memo = extractOfxTag(block, "MEMO") ?? "";
    const description =
      [name, memo].filter(Boolean).join(" - ") || "OFX Transaction";
    const reference = fitId ?? checkNum ?? null;

    const baseKey = `${txnDate}|${debit}|${credit}|${reference ?? ""}|${description}`;
    const occ = occurrenceCounter.get(baseKey) ?? 0;
    occurrenceCounter.set(baseKey, occ + 1);

    lines.push({
      txnDate,
      description,
      reference,
      debit,
      credit,
      balance: null,
      rowHash: computeStatementRowHash(
        txnDate,
        debit,
        credit,
        reference,
        description,
        occ,
      ),
      source: "ofx",
    });
  });

  return { lines, skippedRows, errors };
}
