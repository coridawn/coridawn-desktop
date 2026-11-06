import Decimal from "decimal.js";
import { validateGstin } from "@indisoftpro/tax";
import { normaliseHeader, parseDelimitedText, type ParsedTable } from "../csv";

export type PartyImportUpload = {
  name: string;
  data: string | Buffer;
};

export type PartyImportRow = {
  line: number;
  name: string;
  side: "debtor" | "creditor";
  gstin: string | null;
  stateCode: string | null;
  email: string | null;
  phone: string | null;
  creditLimit: string | null;
  creditPeriodDays: number | null;
};

export type PartyImportProblem = { line: number; message: string };

export type ParsedPartyImport = {
  rows: PartyImportRow[];
  problems: PartyImportProblem[];
};

export const PARTY_IMPORT_SAMPLE_CSV =
  "Name,Party Type,GSTIN,State Code,Email,Phone,Credit Limit,Credit Days\r\n" +
  "Apex Retailers,customer,27AAPFU0939F1ZV,27,apex@example.com,9876543210,50000.00,30\r\n" +
  "Bharat Supplies,supplier,29AABCB1234F1Z4,29,bharat@example.com,9876543211,100000.00,45\r\n";

const MAX_FILE_BYTES = 650_000;

function findColumn(
  columns: Map<string, number>,
  candidates: string[],
): number | undefined {
  for (const c of candidates) {
    const idx = columns.get(normaliseHeader(c));
    if (idx !== undefined) return idx;
  }
  return undefined;
}

function cell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

async function readTable(upload: PartyImportUpload): Promise<ParsedTable> {
  if (typeof upload.data !== "string") {
    if (!/\.xlsx$/i.test(upload.name)) {
      throw new Error("Upload a CSV file or an .xlsx workbook.");
    }
    if (upload.data.subarray(0, 2).toString("latin1") !== "PK") {
      throw new Error("The .xlsx file could not be read.");
    }
    const { default: readXlsx } = await import("read-excel-file/node");
    const sheets = await readXlsx(upload.data);
    const [headerRow = [], ...dataRows] = sheets[0]?.data ?? [];
    return {
      headers: headerRow.map(cell),
      rows: dataRows.map((row) => row.map(cell)),
      delimiter: ",",
      rowNumbers: dataRows.map((_, index) => index + 2),
    };
  }

  if (!/\.csv$/i.test(upload.name)) {
    throw new Error("Upload a CSV file or an .xlsx workbook.");
  }
  if (Buffer.byteLength(upload.data, "utf8") > MAX_FILE_BYTES) {
    throw new Error("Party import files must be 650 KB or smaller.");
  }
  return parseDelimitedText(upload.data);
}

export async function parsePartyImport(
  upload: PartyImportUpload,
): Promise<ParsedPartyImport> {
  const byteLength =
    typeof upload.data === "string"
      ? Buffer.byteLength(upload.data, "utf8")
      : upload.data.byteLength;
  if (byteLength > MAX_FILE_BYTES) {
    throw new Error("Party import files must be 650 KB or smaller.");
  }

  const table = await readTable(upload);
  const columns = new Map(
    table.headers.map((header, index) => [normaliseHeader(header), index]),
  );
  const nameColumn = findColumn(columns, [
    "name",
    "partyname",
    "party",
    "customername",
    "suppliername",
    "partyledger",
  ]);
  const sideColumn = findColumn(columns, [
    "partytype",
    "type",
    "group",
    "accountgroup",
    "partygroup",
    "category",
  ]);
  if (nameColumn === undefined || sideColumn === undefined) {
    throw new Error('The file must include "Name" and "Party Type" columns.');
  }

  const get = (row: string[], ...candidates: string[]): string => {
    const index = findColumn(columns, candidates);
    return index === undefined ? "" : (row[index] ?? "").trim();
  };
  const rows: PartyImportRow[] = [];
  const problems: PartyImportProblem[] = [];
  const seenNames = new Set<string>();

  table.rows.forEach((values, index) => {
    const line = table.rowNumbers?.[index] ?? index + 2;
    const valuesAreBlank = values.every((value) => !value.trim());
    if (valuesAreBlank) return;

    const name = values[nameColumn]?.trim() ?? "";
    const sideText = values[sideColumn]?.trim().toLowerCase() ?? "";
    const gstin =
      get(values, "gstin", "gstno", "gstnumber", "taxnumber").toUpperCase() ||
      null;
    const stateCode = get(values, "statecode", "state", "pos") || null;
    const email = get(values, "email", "emailaddress", "mail") || null;
    const phone =
      get(
        values,
        "phone",
        "phonenumber",
        "mobile",
        "mobilenumber",
        "contact",
      ) || null;
    const creditLimitText = get(values, "creditlimit", "limit");
    const creditDaysText = get(
      values,
      "creditdays",
      "creditperioddays",
      "creditperiod",
      "paymentterms",
    );
    const messages: string[] = [];

    if (!name) messages.push("Enter a party name.");
    else if (name.length > 200) {
      messages.push("Party names must be 200 characters or fewer.");
    }

    let side: PartyImportRow["side"] | null = null;
    if (
      sideText === "debtor" ||
      sideText === "customer" ||
      sideText === "sundry debtors" ||
      sideText === "sundry debtor" ||
      sideText === "client"
    ) {
      side = "debtor";
    } else if (
      sideText === "creditor" ||
      sideText === "supplier" ||
      sideText === "sundry creditors" ||
      sideText === "sundry creditor" ||
      sideText === "vendor"
    ) {
      side = "creditor";
    } else {
      messages.push('Party Type must be "customer" or "supplier".');
    }

    if (gstin) {
      const check = validateGstin(gstin);
      if (!check.valid) {
        messages.push(check.reason ?? "This GSTIN is not valid.");
      }
    }
    if (stateCode && stateCode.length > 8) {
      messages.push("State Code must be 8 characters or fewer.");
    }
    if (email && email.length > 254) {
      messages.push("Email must be 254 characters or fewer.");
    }
    if (phone && phone.length > 64) {
      messages.push("Phone must be 64 characters or fewer.");
    }

    let creditLimit: string | null = null;
    if (creditLimitText) {
      if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(creditLimitText)) {
        messages.push(
          "Credit Limit must be non-negative with up to 2 decimal places.",
        );
      } else {
        creditLimit = new Decimal(creditLimitText).toFixed(2);
      }
    }

    let creditPeriodDays: number | null = null;
    if (creditDaysText) {
      if (!/^\d+$/.test(creditDaysText)) {
        messages.push("Credit Days must be a non-negative whole number.");
      } else {
        const days = Number(creditDaysText);
        if (!Number.isSafeInteger(days)) {
          messages.push("Credit Days must be a non-negative whole number.");
        } else {
          creditPeriodDays = days;
        }
      }
    }

    const normalizedName = name.toLowerCase();
    if (name && seenNames.has(normalizedName)) {
      messages.push("This party name appears more than once in the file.");
    }

    if (messages.length > 0 || !side) {
      problems.push({ line, message: messages.join(" ") });
      return;
    }

    seenNames.add(normalizedName);
    rows.push({
      line,
      name,
      side,
      gstin,
      stateCode,
      email,
      phone,
      creditLimit,
      creditPeriodDays,
    });
  });

  return { rows, problems };
}
