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

const MAX_FILE_BYTES = 650_000;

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
  const nameColumn = columns.get("name");
  const sideColumn = columns.get("partytype");
  if (nameColumn === undefined || sideColumn === undefined) {
    throw new Error(
      'The file must include "Name" and "Party Type" columns.',
    );
  }

  const get = (row: string[], key: string): string => {
    const index = columns.get(key);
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
    const gstin = get(values, "gstin").toUpperCase() || null;
    const stateCode = get(values, "statecode") || null;
    const email = get(values, "email") || null;
    const phone = get(values, "phone") || null;
    const creditLimitText = get(values, "creditlimit");
    const creditDaysText =
      get(values, "creditdays") || get(values, "creditperioddays");
    const messages: string[] = [];

    if (!name) messages.push("Enter a party name.");
    else if (name.length > 200) {
      messages.push("Party names must be 200 characters or fewer.");
    }

    let side: PartyImportRow["side"] | null = null;
    if (sideText === "debtor" || sideText === "customer") side = "debtor";
    else if (sideText === "creditor" || sideText === "supplier") {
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
