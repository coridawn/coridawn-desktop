import Decimal from "decimal.js";
import { statementRowHash } from "../automation/schedule";

export interface ParsedTable {
  headers: string[];
  rows: string[][];
  delimiter: string;
}

export interface BankMapping {
  date: string;
  description?: string;
  reference?: string;
  debit?: string;
  credit?: string;
  amount?: string;
  type?: string;
  balance?: string;
}

export interface StatementRowInput {
  line: number;
  date: string;
  description: string;
  reference: string;
  debit: string;
  credit: string;
  balance: string;
  rowHash: string;
}

export interface RowProblem {
  line: number;
  message: string;
}

export interface PreviewResult {
  rows: StatementRowInput[];
  problems: RowProblem[];
  headers: string[];
}

/** Minimal RFC 4180 reader: quotes, escaped quotes, CRLF and a picked delimiter. */
export function parseStatementText(text: string): ParsedTable {
  const clean = text.replace(/^\uFEFF/, "");
  const lines = clean.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length === 0) throw new Error("The file is empty.");

  const delimiters = [",", ";", "\t"];
  const delimiter =
    delimiters
      .map((d) => ({ d, count: countOutsideQuotes(lines[0]!, d) }))
      .sort((a, b) => b.count - a.count)[0]?.d ?? ",";

  const table = lines.map((line) => splitLine(line, delimiter));
  const headers = table[0]!.map((h) => h.trim());
  return { headers, rows: table.slice(1), delimiter };
}

function countOutsideQuotes(line: string, delimiter: string): number {
  let quoted = false;
  let count = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') quoted = !quoted;
    else if (ch === delimiter && !quoted) count += 1;
  }
  return count;
}

function splitLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      cells.push(cell);
      cell = "";
    } else {
      cell += ch;
    }
  }
  cells.push(cell);
  return cells;
}

/** Normalises a header so "Withdrawal Amt." and "withdrawal_amt" meet. */
export function normaliseHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Guesses a mapping from common bank column names; the owner can change it. */
export function guessMapping(headers: string[]): Partial<BankMapping> {
  const byNormalised = new Map(headers.map((h) => [normaliseHeader(h), h]));
  const pick = (...names: string[]): string | undefined => {
    for (const name of names) {
      const found = byNormalised.get(normaliseHeader(name));
      if (found) return found;
    }
    return undefined;
  };
  return {
    date: pick(
      "date",
      "txn date",
      "transaction date",
      "value date",
      "posting date",
    ),
    description: pick(
      "description",
      "narration",
      "particulars",
      "details",
      "remarks",
    ),
    reference: pick(
      "reference",
      "ref no",
      "cheque no",
      "chq ref no",
      "utr",
      "transaction id",
    ),
    debit: pick(
      "debit",
      "withdrawal",
      "withdrawal amt",
      "dr",
      "paid out",
      "debit amount",
    ),
    credit: pick(
      "credit",
      "deposit",
      "deposit amt",
      "cr",
      "paid in",
      "credit amount",
    ),
    amount: pick("amount", "transaction amount"),
    type: pick("type", "dr cr", "transaction type"),
    balance: pick("balance", "closing balance", "running balance"),
  };
}

export function previewStatement(
  table: ParsedTable,
  mapping: BankMapping,
): PreviewResult {
  const index = new Map(table.headers.map((h, i) => [h, i]));
  const column = (name: string | undefined): number =>
    name && index.has(name) ? index.get(name)! : -1;

  const dateCol = column(mapping.date);
  if (dateCol < 0) {
    throw new Error("Choose the date column before importing.");
  }
  if (
    column(mapping.debit) < 0 &&
    column(mapping.credit) < 0 &&
    column(mapping.amount) < 0
  ) {
    throw new Error("Choose a debit and credit column, or an amount column.");
  }

  const rows: StatementRowInput[] = [];
  const problems: RowProblem[] = [];
  const seen = new Set<string>();

  table.rows.forEach((cells, offset) => {
    const line = offset + 2;
    if (cells.every((cell) => cell.trim() === "")) return;
    try {
      const date = parseDate(cells[dateCol] ?? "");
      const description = mapping.description
        ? (cells[column(mapping.description)] ?? "").trim()
        : "";
      const reference = mapping.reference
        ? (cells[column(mapping.reference)] ?? "").trim()
        : "";
      const balanceRaw = mapping.balance
        ? (cells[column(mapping.balance)] ?? "").trim()
        : "";

      let debit = mapping.debit
        ? parseMoney(cells[column(mapping.debit)] ?? "")
        : new Decimal(0);
      let credit = mapping.credit
        ? parseMoney(cells[column(mapping.credit)] ?? "")
        : new Decimal(0);

      if (column(mapping.amount) >= 0) {
        const amountRaw = (cells[column(mapping.amount)] ?? "").trim();
        const amount = parseMoney(amountRaw);
        if (!debit.isZero() && !credit.isZero()) {
          throw new Error("Both debit and credit are filled.");
        }
        if (debit.isZero() && credit.isZero()) {
          const type = mapping.type
            ? (cells[column(mapping.type)] ?? "").toLowerCase()
            : "";
          const isCredit = /^(cr|credit|deposit|in)/.test(type.trim());
          const isDebit = /^(dr|debit|withdrawal|out)/.test(type.trim());
          const signed = amountRaw.includes("-");
          if (isDebit || (!isCredit && signed)) {
            debit = amount.abs();
          } else {
            credit = amount.abs();
          }
        }
      }

      debit = debit.abs();
      credit = credit.abs();
      if (debit.isZero() && credit.isZero()) {
        throw new Error("The amount is empty.");
      }
      if (!debit.isZero() && !credit.isZero()) {
        throw new Error("A line cannot be both money in and money out.");
      }

      const balance = balanceRaw ? parseMoney(balanceRaw).toFixed(2) : "";
      const normalised = {
        date,
        description,
        reference,
        debit: debit.toFixed(2),
        credit: credit.toFixed(2),
        balance,
      };
      const rowHash = statementRowHash(normalised);
      if (seen.has(rowHash)) return;
      seen.add(rowHash);
      rows.push({ line, ...normalised, rowHash });
    } catch (error) {
      problems.push({
        line,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });

  return { rows, problems, headers: table.headers };
}

/** Accepts 31/10/2026, 31-10-2026 and 2026-10-31; anything else is a row error. */
export function parseDate(raw: string): string {
  const value = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  if (dmy) {
    const day = dmy[1]!.padStart(2, "0");
    const month = dmy[2]!.padStart(2, "0");
    const isoDate = `${dmy[3]}-${month}-${day}`;
    const check = new Date(`${isoDate}T00:00:00.000Z`);
    if (
      check.getUTCFullYear() === Number(dmy[3]) &&
      check.getUTCMonth() + 1 === Number(month) &&
      check.getUTCDate() === Number(day)
    ) {
      return isoDate;
    }
  }
  throw new Error(`"${raw}" is not a date. Use dd/mm/yyyy.`);
}

export function parseMoney(raw: string): Decimal {
  let value = raw.replace(/[₹,\s]/g, "");
  const negative = /^\(.*\)$/.test(value) || value.endsWith("-");
  value = value
    .replace(/[()]/g, "")
    .replace(/cr$/i, "")
    .replace(/dr$/i, "")
    .replace(/-$/, "");
  if (value === "" || value === "-") return new Decimal(0);
  let amount: Decimal;
  try {
    amount = new Decimal(value);
  } catch {
    throw new Error(`"${raw}" is not an amount.`);
  }
  return negative ? amount.abs().negated() : amount;
}
