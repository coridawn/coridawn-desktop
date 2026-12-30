import Decimal from "decimal.js";
import {
  computeTallyParityReport,
  type TallyParityReport,
} from "../tally/router";

const MoneyDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

export type ErpMigrationSource = "busy" | "vyapaar" | "marg" | "zoho_books";

export interface NormalizedParty {
  sourceId: string;
  name: string;
  gstin?: string;
  openingBalance: string;
  balanceSide: "Dr" | "Cr";
}

export interface NormalizedItem {
  sourceId: string;
  sku?: string;
  name: string;
  hsnSac?: string;
  openingQty: string;
  openingValue: string;
}

export interface NormalizedVoucher {
  sourceId: string;
  voucherType: string;
  voucherNumber: string;
  dateIso: string;
  partyName?: string;
  totalDebit: string;
  totalCredit: string;
}

export interface NormalizedErpBatch {
  source: ErpMigrationSource;
  parties: NormalizedParty[];
  items: NormalizedItem[];
  vouchers: NormalizedVoucher[];
  warnings: string[];
  totals: {
    totalDebit: string;
    totalCredit: string;
    totalStockValue: string;
  };
}

function formatDecimal2(value: InstanceType<typeof MoneyDecimal>): string {
  const s = value.toDecimalPlaces(2).toString();
  const [intPart, fracPart = ""] = s.split(".");
  return `${intPart}.${fracPart.padEnd(2, "0")}`;
}

function parseSafeDecimal(raw: unknown, fallback = "0.00"): string {
  const str = String(raw ?? "")
    .replace(/,/g, "")
    .trim();
  if (!str) return fallback;
  if (!/^-?\d+(?:\.\d{1,4})?$/.test(str)) return fallback;
  return formatDecimal2(new MoneyDecimal(str));
}

function parseCsvRows(csvText: string): Array<Record<string, string>> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const cells: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitLine(lines[0]!).map((h) => h.toLowerCase());
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const values = splitLine(lines[i]!);
    const row: Record<string, string> = {};
    headers.forEach((header, idx) => {
      row[header] = values[idx] ?? "";
    });
    rows.push(row);
  }
  return rows;
}

function pickField(
  row: Record<string, unknown>,
  keys: readonly string[],
): string | undefined {
  const lowerEntries = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    lowerEntries.set(k.toLowerCase().trim(), v);
  }
  for (const key of keys) {
    const val = lowerEntries.get(key.toLowerCase());
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  return undefined;
}

const SOURCE_FIELD_MAP: Record<
  ErpMigrationSource,
  {
    partyName: readonly string[];
    gstin: readonly string[];
    openingBalance: readonly string[];
    itemName: readonly string[];
    sku: readonly string[];
    hsn: readonly string[];
    openingQty: readonly string[];
    openingValue: readonly string[];
    voucherType: readonly string[];
    voucherNo: readonly string[];
    date: readonly string[];
    debit: readonly string[];
    credit: readonly string[];
    total: readonly string[];
  }
> = {
  busy: {
    partyName: ["account name", "party_name", "name"],
    gstin: ["gstin", "gst no"],
    openingBalance: ["op. bal.", "opening_balance", "openingbalance"],
    itemName: ["item name", "item_name", "name"],
    sku: ["item code", "sku"],
    hsn: ["hsn code", "hsn"],
    openingQty: ["op. qty.", "opening_qty"],
    openingValue: ["op. amt.", "opening_value"],
    voucherType: ["vch type", "voucher_type"],
    voucherNo: ["vch no", "voucher_number"],
    date: ["vch date", "date"],
    debit: ["debit", "dr"],
    credit: ["credit", "cr"],
    total: ["amount", "total"],
  },
  vyapaar: {
    partyName: ["party name", "name"],
    gstin: ["gstin", "gst number"],
    openingBalance: ["opening balance", "balance"],
    itemName: ["item name", "name"],
    sku: ["item code", "sku"],
    hsn: ["hsn/sac", "hsn"],
    openingQty: ["opening quantity", "qty"],
    openingValue: ["stock value", "opening_value"],
    voucherType: ["type", "transaction type"],
    voucherNo: ["ref no", "invoice no", "number"],
    date: ["date"],
    debit: ["debit", "received"],
    credit: ["credit", "paid"],
    total: ["total amount", "total"],
  },
  marg: {
    partyName: ["party", "ledger name", "name"],
    gstin: ["gstin", "gst_no"],
    openingBalance: ["opbal", "opening_balance"],
    itemName: ["product", "item_name", "name"],
    sku: ["code", "sku"],
    hsn: ["hsn", "hsn_code"],
    openingQty: ["opqty", "qty"],
    openingValue: ["opval", "opening_value"],
    voucherType: ["vtype", "voucher_type"],
    voucherNo: ["billno", "voucher_number"],
    date: ["vdate", "date"],
    debit: ["dramt", "debit"],
    credit: ["cramt", "credit"],
    total: ["billamt", "total"],
  },
  zoho_books: {
    partyName: ["contact name", "display_name", "name"],
    gstin: ["gstin", "gst_no"],
    openingBalance: ["opening_balance", "opening balance"],
    itemName: ["item name", "name"],
    sku: ["sku", "item_id"],
    hsn: ["hsn/sac", "hsn_or_sac"],
    openingQty: ["initial stock", "opening_qty"],
    openingValue: ["initial stock value", "opening_value"],
    voucherType: ["transaction_type", "voucher_type"],
    voucherNo: ["invoice_number", "voucher_number"],
    date: ["invoice_date", "date"],
    debit: ["debit", "total_debit"],
    credit: ["credit", "total_credit"],
    total: ["total", "amount"],
  },
};

export interface ErpNormalizationInput {
  source: ErpMigrationSource;
  parties?: Array<Record<string, unknown>> | string;
  items?: Array<Record<string, unknown>> | string;
  vouchers?: Array<Record<string, unknown>> | string;
}

function toRows(
  data?: Array<Record<string, unknown>> | string,
): Array<Record<string, unknown>> {
  if (!data) return [];
  if (typeof data === "string") return parseCsvRows(data);
  return data;
}

/**
 * Deterministic Decimal.js normalizer for BUSY, Vyapaar, Marg, and Zoho Books
 * CSV/JSON exports into a unified `NormalizedErpBatch` contract.
 */
export function normalizeErpMigrationBatch(
  input: ErpNormalizationInput,
): NormalizedErpBatch {
  const map = SOURCE_FIELD_MAP[input.source];
  const warnings: string[] = [];

  const parties: NormalizedParty[] = [];
  for (const [idx, row] of toRows(input.parties).entries()) {
    const name = pickField(row, map.partyName);
    if (!name) {
      warnings.push(
        `${input.source}: skipped party row ${String(idx + 1)} without name.`,
      );
      continue;
    }
    const rawBal = new MoneyDecimal(
      parseSafeDecimal(pickField(row, map.openingBalance), "0.00"),
    );
    parties.push({
      sourceId:
        pickField(row, ["id", "source_id", "code"]) ??
        `${input.source}-party-${String(idx + 1)}`,
      name,
      ...(pickField(row, map.gstin)
        ? { gstin: pickField(row, map.gstin)! }
        : {}),
      openingBalance: formatDecimal2(rawBal.abs()),
      balanceSide: rawBal.isNegative() ? "Cr" : "Dr",
    });
  }

  let stockSum = new MoneyDecimal(0);
  const items: NormalizedItem[] = [];
  for (const [idx, row] of toRows(input.items).entries()) {
    const name = pickField(row, map.itemName);
    if (!name) {
      warnings.push(
        `${input.source}: skipped item row ${String(idx + 1)} without name.`,
      );
      continue;
    }
    const openingValue = parseSafeDecimal(
      pickField(row, map.openingValue),
      "0.00",
    );
    stockSum = stockSum.plus(new MoneyDecimal(openingValue));
    items.push({
      sourceId:
        pickField(row, ["id", "source_id", "code"]) ??
        `${input.source}-item-${String(idx + 1)}`,
      name,
      ...(pickField(row, map.sku) ? { sku: pickField(row, map.sku)! } : {}),
      ...(pickField(row, map.hsn) ? { hsnSac: pickField(row, map.hsn)! } : {}),
      openingQty: parseSafeDecimal(pickField(row, map.openingQty), "0.00"),
      openingValue,
    });
  }

  let debitSum = new MoneyDecimal(0);
  let creditSum = new MoneyDecimal(0);
  const vouchers: NormalizedVoucher[] = [];
  for (const [idx, row] of toRows(input.vouchers).entries()) {
    const voucherNumber =
      pickField(row, map.voucherNo) ?? `${input.source}-vch-${String(idx + 1)}`;
    const dateIso = pickField(row, map.date) ?? "";
    if (!dateIso) {
      warnings.push(`${input.source}: voucher ${voucherNumber} missing date.`);
    }
    const explicitDebit = pickField(row, map.debit);
    const explicitCredit = pickField(row, map.credit);
    const fallbackTotal = parseSafeDecimal(pickField(row, map.total), "0.00");
    const totalDebit = explicitDebit
      ? parseSafeDecimal(explicitDebit, "0.00")
      : fallbackTotal;
    const totalCredit = explicitCredit
      ? parseSafeDecimal(explicitCredit, "0.00")
      : fallbackTotal;

    debitSum = debitSum.plus(new MoneyDecimal(totalDebit));
    creditSum = creditSum.plus(new MoneyDecimal(totalCredit));

    vouchers.push({
      sourceId: pickField(row, ["id", "source_id"]) ?? voucherNumber,
      voucherType: pickField(row, map.voucherType) ?? "journal",
      voucherNumber,
      dateIso,
      ...(pickField(row, map.partyName)
        ? { partyName: pickField(row, map.partyName)! }
        : {}),
      totalDebit,
      totalCredit,
    });
  }

  return {
    source: input.source,
    parties,
    items,
    vouchers,
    warnings,
    totals: {
      totalDebit: formatDecimal2(debitSum),
      totalCredit: formatDecimal2(creditSum),
      totalStockValue: formatDecimal2(stockSum),
    },
  };
}

/**
 * Verifies Trial Balance and Stock Value parity between a normalized source ERP batch
 * and the staged Coridawn import totals by reusing `computeTallyParityReport`.
 */
export function verifyErpBatchParity(
  batch: NormalizedErpBatch,
  coridawnTotals: {
    totalDebit: string;
    totalCredit: string;
    totalStockValue: string;
  },
  tolerance = "0.00",
): TallyParityReport {
  return computeTallyParityReport({
    coridawnTotalDebit: coridawnTotals.totalDebit,
    coridawnTotalCredit: coridawnTotals.totalCredit,
    coridawnStockValue: coridawnTotals.totalStockValue,
    tallyTotalDebit: batch.totals.totalDebit,
    tallyTotalCredit: batch.totals.totalCredit,
    tallyStockValue: batch.totals.totalStockValue,
    tolerance,
  });
}
