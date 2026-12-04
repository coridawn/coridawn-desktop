import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
  formatQty,
  round6,
  formatFixed,
} from "@coridawn/contracts/money";
import { sql } from "drizzle-orm";
import { createSql, recordAuditLogInTx, withTenantTx } from "@coridawn/db";
import type { ReportScope } from "@coridawn/contracts";
import { normaliseHeader, parseDelimitedText, type ParsedTable } from "../csv";

ensureMoneyDecimalConfig();

const pgClient = createSql();

export type ItemImportUpload = {
  name: string;
  data: string | Buffer;
};

export type ItemImportRow = {
  line: number;
  name: string;
  hsnSac: string | null;
  unit: string | null;
  sellingPrice: string | null;
  buyingPrice: string | null;
  openingQuantity: string;
  openingRate: string;
  openingValue: string;
};

export type ItemImportProblem = { line: number; message: string };

export type ParsedItemImport = {
  rows: ItemImportRow[];
  problems: ItemImportProblem[];
};

export const ITEM_IMPORT_SAMPLE_CSV =
  "Item Name,HSN/SAC,Unit,Selling Price,Buying Price,Opening Stock,Opening Rate\r\n" +
  "Steel Rod 10mm,7214,KGS,65.00,55.00,100,55.00\r\n" +
  "Cement 50kg Bag,2523,BAG,380.00,340.00,50,340.00\r\n";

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

async function readTable(upload: ItemImportUpload): Promise<ParsedTable> {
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
    throw new Error("Item import files must be 650 KB or smaller.");
  }
  return parseDelimitedText(upload.data);
}

export async function parseItemImport(
  upload: ItemImportUpload,
): Promise<ParsedItemImport> {
  const byteLength =
    typeof upload.data === "string"
      ? Buffer.byteLength(upload.data, "utf8")
      : upload.data.byteLength;
  if (byteLength > MAX_FILE_BYTES) {
    throw new Error("Item import files must be 650 KB or smaller.");
  }

  const table = await readTable(upload);
  const columns = new Map(
    table.headers.map((header, index) => [normaliseHeader(header), index]),
  );

  const nameColumn = findColumn(columns, [
    "itemname",
    "name",
    "item",
    "productname",
    "description",
    "materialname",
  ]);
  if (nameColumn === undefined) {
    throw new Error('The file must include an "Item Name" column.');
  }

  const get = (row: string[], ...candidates: string[]): string => {
    const index = findColumn(columns, candidates);
    return index === undefined ? "" : (row[index] ?? "").trim();
  };

  const rows: ItemImportRow[] = [];
  const problems: ItemImportProblem[] = [];
  const seenNames = new Set<string>();

  table.rows.forEach((values, index) => {
    const line = table.rowNumbers?.[index] ?? index + 2;
    const valuesAreBlank = values.every((value) => !value.trim());
    if (valuesAreBlank) return;

    const name = values[nameColumn]?.trim() ?? "";
    const hsnSacRaw = get(values, "hsnsac", "hsn", "sac", "hsncode") || null;
    const unit =
      get(values, "unit", "baseunit", "uom", "measuringunit", "unitname") ||
      null;
    const sellingPriceRaw = get(
      values,
      "sellingprice",
      "saleprice",
      "salesprice",
      "price",
    );
    const buyingPriceRaw = get(
      values,
      "buyingprice",
      "purchaseprice",
      "costprice",
      "cost",
    );
    const openingStockRaw = get(
      values,
      "openingstock",
      "openingquantity",
      "openingqty",
      "quantity",
      "qty",
      "stock",
    );
    const openingRateRaw = get(values, "openingrate", "costperunit", "rate");

    const messages: string[] = [];

    if (!name) {
      messages.push("Enter an item name.");
    } else if (name.length > 200) {
      messages.push("Item names must be 200 characters or fewer.");
    }

    let hsnSac: string | null = null;
    if (hsnSacRaw) {
      const cleanHsn = hsnSacRaw.replace(/\s+/g, "");
      if (!/^[0-9A-Za-z]{2,8}$/.test(cleanHsn)) {
        messages.push("HSN/SAC must be 2 to 8 alphanumeric characters.");
      } else {
        hsnSac = cleanHsn;
      }
    }

    let sellingPrice: string | null = null;
    if (sellingPriceRaw) {
      if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(sellingPriceRaw)) {
        messages.push(
          "Selling price must be non-negative with up to 2 decimal places.",
        );
      } else {
        sellingPrice = formatMoney(D(sellingPriceRaw));
      }
    }

    let buyingPrice: string | null = null;
    if (buyingPriceRaw) {
      if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(buyingPriceRaw)) {
        messages.push(
          "Buying price must be non-negative with up to 2 decimal places.",
        );
      } else {
        buyingPrice = formatMoney(D(buyingPriceRaw));
      }
    }

    let openingQuantity = "0.0000";
    if (openingStockRaw) {
      if (!/^\d{1,14}(?:\.\d{1,6})?$/.test(openingStockRaw)) {
        messages.push(
          "Opening stock must be non-negative with up to 6 decimal places.",
        );
      } else {
        openingQuantity = formatQty(D(openingStockRaw));
      }
    }

    let openingRate = "0.00";
    if (openingRateRaw) {
      if (!/^\d{1,16}(?:\.\d{1,6})?$/.test(openingRateRaw)) {
        messages.push(
          "Opening rate must be non-negative with up to 6 decimal places.",
        );
      } else {
        const rDec = round6(openingRateRaw);
        openingRate = formatFixed(
          rDec,
          Math.min(6, Math.max(2, rDec.decimalPlaces())),
        );
      }
    }

    const openingValue = formatMoney(D(openingQuantity).times(D(openingRate)));

    const normalizedName = name.toLowerCase();
    if (name && seenNames.has(normalizedName)) {
      messages.push("This item name appears more than once in the file.");
    }

    if (messages.length > 0) {
      problems.push({ line, message: messages.join(" ") });
      return;
    }

    seenNames.add(normalizedName);
    rows.push({
      line,
      name,
      hsnSac,
      unit,
      sellingPrice,
      buyingPrice,
      openingQuantity,
      openingRate,
      openingValue,
    });
  });

  return { rows, problems };
}

export async function importItems(
  scope: ReportScope,
  upload: ItemImportUpload,
): Promise<{
  inserted: number;
  skipped: number;
  problems: ItemImportProblem[];
}> {
  const parsed = await parseItemImport(upload);
  const problems = [...parsed.problems];

  const inserted = await withTenantTx(
    pgClient,
    scope.companyId,
    scope.userId,
    async (tx) => {
      const existing = await tx.execute<{ name: string }>(sql`
        SELECT name
        FROM stock_item
        WHERE company_id = ${scope.companyId}::uuid
      `);
      const existingNames = new Set(
        existing.map((item) => item.name.trim().toLowerCase()),
      );

      const units = await tx.execute<{ id: string; name: string }>(sql`
        SELECT id, name
        FROM unit
        WHERE company_id = ${scope.companyId}::uuid
      `);
      const unitMap = new Map(
        units.map((u) => [u.name.trim().toLowerCase(), u.id]),
      );

      let insertCount = 0;
      for (const row of parsed.rows) {
        if (existingNames.has(row.name.toLowerCase())) {
          problems.push({
            line: row.line,
            message: `"${row.name}" already exists in this company.`,
          });
          continue;
        }

        let unitId: string | null = null;
        if (row.unit) {
          const matchedId = unitMap.get(row.unit.toLowerCase());
          if (matchedId) {
            unitId = matchedId;
          } else {
            const createdUnit = await tx.execute<{ id: string }>(sql`
              INSERT INTO unit (company_id, name, is_simple, decimal_places)
              VALUES (${scope.companyId}::uuid, ${row.unit}, true, 2)
              RETURNING id::text
            `);
            unitId = createdUnit[0]?.id ?? null;
            if (unitId) {
              unitMap.set(row.unit.toLowerCase(), unitId);
            }
          }
        }

        await tx.execute(sql`
          INSERT INTO stock_item (
            company_id, name, hsn_sac, unit_id,
            selling_price, buying_price,
            opening_quantity, opening_rate, opening_value, is_active
          )
          VALUES (
            ${scope.companyId}::uuid,
            ${row.name},
            ${row.hsnSac},
            ${unitId ? sql`${unitId}::uuid` : sql`NULL`},
            ${row.sellingPrice ? sql`${row.sellingPrice}::numeric` : sql`NULL`},
            ${row.buyingPrice ? sql`${row.buyingPrice}::numeric` : sql`NULL`},
            ${row.openingQuantity}::numeric,
            ${row.openingRate}::numeric,
            ${row.openingValue}::numeric,
            true
          )
        `);

        existingNames.add(row.name.toLowerCase());
        insertCount += 1;
      }

      if (insertCount > 0) {
        await recordAuditLogInTx(tx, {
          companyId: scope.companyId,
          userId: scope.userId,
          action: "create",
          entityType: "stock_item_import",
          entityId: scope.companyId,
          changes: { count: insertCount },
        });
      }

      return insertCount;
    },
  );

  return {
    inserted,
    skipped: problems.length,
    problems: problems.sort((a, b) => a.line - b.line),
  };
}
