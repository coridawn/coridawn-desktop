import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import type { ReportScope } from "@indisoftpro/contracts";
import { normaliseHeader, parseDelimitedText, type ParsedTable } from "../csv";

const pgClient = createSql();

export type OpeningBalanceImportUpload = {
  name: string;
  data: string | Buffer;
};

export type OpeningBalanceImportRow = {
  line: number;
  name: string;
  amount: string;
  type: "Dr" | "Cr";
};

export type OpeningBalanceImportProblem = { line: number; message: string };

export type ParsedOpeningBalanceImport = {
  rows: OpeningBalanceImportRow[];
  problems: OpeningBalanceImportProblem[];
};

export const OPENING_BALANCE_IMPORT_SAMPLE_CSV =
  "Account Name,Opening Balance,Type\r\n" +
  "Cash in Hand,15000.00,Dr\r\n" +
  "HDFC Bank Account,250000.00,Dr\r\n" +
  "Office Rent Payable,35000.00,Cr\r\n";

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

async function readTable(
  upload: OpeningBalanceImportUpload,
): Promise<ParsedTable> {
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
    throw new Error("Opening balance import files must be 650 KB or smaller.");
  }
  return parseDelimitedText(upload.data);
}

export async function parseOpeningBalanceImport(
  upload: OpeningBalanceImportUpload,
): Promise<ParsedOpeningBalanceImport> {
  const byteLength =
    typeof upload.data === "string"
      ? Buffer.byteLength(upload.data, "utf8")
      : upload.data.byteLength;
  if (byteLength > MAX_FILE_BYTES) {
    throw new Error("Opening balance import files must be 650 KB or smaller.");
  }

  const table = await readTable(upload);
  const columns = new Map(
    table.headers.map((header, index) => [normaliseHeader(header), index]),
  );

  const nameColumn = findColumn(columns, [
    "accountname",
    "ledgername",
    "account",
    "ledger",
    "name",
  ]);
  const balanceColumn = findColumn(columns, [
    "openingbalance",
    "amount",
    "balance",
    "opening",
    "openbal",
  ]);

  if (nameColumn === undefined || balanceColumn === undefined) {
    throw new Error(
      'The file must include "Account Name" and "Opening Balance" columns.',
    );
  }

  const typeColumn = findColumn(columns, [
    "type",
    "drcr",
    "balancetype",
    "openingbalancetype",
    "drcrindicator",
  ]);

  const rows: OpeningBalanceImportRow[] = [];
  const problems: OpeningBalanceImportProblem[] = [];
  const seenNames = new Set<string>();

  table.rows.forEach((values, index) => {
    const line = table.rowNumbers?.[index] ?? index + 2;
    const valuesAreBlank = values.every((value) => !value.trim());
    if (valuesAreBlank) return;

    const name = values[nameColumn]?.trim() ?? "";
    const balanceText = values[balanceColumn]?.trim() ?? "";
    const typeText =
      (typeColumn !== undefined
        ? values[typeColumn]?.trim().toLowerCase()
        : "") ?? "";

    const messages: string[] = [];

    if (!name) {
      messages.push("Enter an account name.");
    } else if (name.length > 200) {
      messages.push("Account names must be 200 characters or fewer.");
    }

    let amount: string | null = null;
    let inferredType: "Dr" | "Cr" = "Dr";

    if (!balanceText) {
      messages.push("Enter an opening balance.");
    } else {
      // Check if signed number
      let cleanBalance = balanceText.replace(/,/g, "");
      if (cleanBalance.startsWith("-")) {
        inferredType = "Cr";
        cleanBalance = cleanBalance.slice(1).trim();
      } else if (cleanBalance.endsWith("cr") || cleanBalance.endsWith("Cr")) {
        inferredType = "Cr";
        cleanBalance = cleanBalance.slice(0, -2).trim();
      } else if (cleanBalance.endsWith("dr") || cleanBalance.endsWith("Dr")) {
        inferredType = "Dr";
        cleanBalance = cleanBalance.slice(0, -2).trim();
      }

      if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(cleanBalance)) {
        messages.push(
          "Opening balance must be a number with up to 2 decimal places.",
        );
      } else {
        amount = new Decimal(cleanBalance).toFixed(2);
      }
    }

    let type: "Dr" | "Cr" = inferredType;
    if (typeText) {
      if (typeText === "dr" || typeText === "debit") {
        type = "Dr";
      } else if (typeText === "cr" || typeText === "credit") {
        type = "Cr";
      } else {
        messages.push('Balance Type must be "Dr" or "Cr".');
      }
    }

    const normalizedName = name.toLowerCase();
    if (name && seenNames.has(normalizedName)) {
      messages.push("This account appears more than once in the file.");
    }

    if (messages.length > 0 || !amount) {
      problems.push({ line, message: messages.join(" ") });
      return;
    }

    seenNames.add(normalizedName);
    rows.push({
      line,
      name,
      amount,
      type,
    });
  });

  return { rows, problems };
}

export async function importOpeningBalances(
  scope: ReportScope,
  upload: OpeningBalanceImportUpload,
): Promise<{
  updated: number;
  skipped: number;
  problems: OpeningBalanceImportProblem[];
}> {
  const parsed = await parseOpeningBalanceImport(upload);
  const problems = [...parsed.problems];

  const updated = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const accounts = await tx.execute<{
        id: string;
        name: string;
        is_party: boolean;
      }>(sql`
        SELECT id, name, is_party
        FROM account
        WHERE company_id = ${scope.companyId}::uuid
      `);

      const accountMap = new Map(
        accounts.map((a) => [a.name.trim().toLowerCase(), a]),
      );

      let updateCount = 0;
      for (const row of parsed.rows) {
        const matched = accountMap.get(row.name.toLowerCase());
        if (!matched) {
          problems.push({
            line: row.line,
            message: `Account "${row.name}" does not exist in this company.`,
          });
          continue;
        }

        if (matched.is_party) {
          problems.push({
            line: row.line,
            message: `Party "${row.name}" opening balances must be managed from the Parties screen.`,
          });
          continue;
        }

        await tx.execute(sql`
          UPDATE account
          SET opening_balance = ${row.amount}::numeric,
              opening_balance_type = ${row.type}
          WHERE id = ${matched.id}::uuid
            AND company_id = ${scope.companyId}::uuid
        `);

        updateCount += 1;
      }

      if (updateCount > 0) {
        await tx.execute(sql`
          INSERT INTO audit_log (
            company_id, user_id, action, entity_type, entity_id, changes
          )
          VALUES (
            ${scope.companyId}::uuid,
            ${scope.userId},
            'update',
            'opening_balances_import',
            ${scope.companyId},
            ${JSON.stringify({ count: updateCount })}::jsonb
          )
        `);
      }

      return updateCount;
    },
  );

  return {
    updated,
    skipped: problems.length,
    problems: problems.sort((a, b) => a.line - b.line),
  };
}
