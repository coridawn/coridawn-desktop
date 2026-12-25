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
import { createAndPostVoucher } from "@coridawn/kernel";
import {
  validateImportedReorderLevel,
  type ReportScope,
} from "@coridawn/contracts";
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
  itemType?: string | null;
  hsnSac: string | null;
  unit: string | null;
  sellingPrice: string | null;
  buyingPrice: string | null;
  openingQuantity: string;
  openingRate: string;
  openingValue: string;
  reorderLevel?: string | null;
};

export type ItemImportProblem = { line: number; message: string };

export type ParsedItemImport = {
  rows: ItemImportRow[];
  problems: ItemImportProblem[];
};

export const ITEM_IMPORT_SAMPLE_CSV =
  "Item Name,SKU / Alias,Item Type,Stock Group,Category,HSN/SAC,Unit,Alternate Unit,Alt Unit Numerator,Alt Unit Denominator,GST Rate %,Cess Rate %,Taxability,Selling Price,Buying Price,Valuation Method,Opening Stock,Opening Rate,Reorder Level,Min Stock,Max Stock,Default Godown\r\n" +
  "Steel Rod 10mm,SR-10MM,goods,Primary,Hardware,7214,KGS,TON,1,1000,18,0,taxable,65.00,55.00,weighted_average,100,55.00,20,10,500,Main Location\r\n" +
  "Cement 50kg Bag,CEM-50KG,goods,Primary,Building Materials,2523,BAG,KGS,50,1,28,0,taxable,380.00,340.00,weighted_average,50,340.00,15,10,200,Main Location\r\n";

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
    const reorderRaw = get(values, "reorderlevel", "reorderpoint");
    const itemTypeRaw = get(values, "itemtype", "type", "supplytype");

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

    let openingRate = "0.000000";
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

    const reorderCheck = validateImportedReorderLevel({
      reorderLevel: reorderRaw || null,
      baseUnitSymbol: unit,
    });
    if (!reorderCheck.valid && reorderCheck.error) {
      messages.push(reorderCheck.error);
    }
    const reorderLevel = reorderCheck.normalizedValue;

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
      itemType: itemTypeRaw || null,
      hsnSac,
      unit,
      sellingPrice,
      buyingPrice,
      openingQuantity,
      openingRate,
      openingValue,
      reorderLevel,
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

      const units = await tx.execute<{
        id: string;
        name: string;
        symbol: string | null;
      }>(sql`
        SELECT id, name, symbol
        FROM unit
        WHERE company_id = ${scope.companyId}::uuid
      `);
      const unitMap = new Map<string, string>();
      for (const u of units) {
        if (u.name) unitMap.set(u.name.trim().toLowerCase(), u.id);
        if (u.symbol) unitMap.set(u.symbol.trim().toLowerCase(), u.id);
      }

      const fyRows = await tx.execute<{ cutover_date: string }>(sql`
        SELECT COALESCE(
          (SELECT start_date::text FROM fiscal_year WHERE company_id = ${scope.companyId}::uuid ORDER BY start_date ASC LIMIT 1),
          (SELECT books_begin_date::text FROM company WHERE id = ${scope.companyId}::uuid LIMIT 1),
          CURRENT_DATE::text
        ) AS cutover_date
      `);
      const cutoverDate =
        fyRows[0]?.cutover_date ?? new Date().toISOString().slice(0, 10);

      let insertCount = 0;
      let totalImportedOpeningValue = D(0);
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
              INSERT INTO unit (company_id, name, symbol, is_simple, decimal_places)
              VALUES (${scope.companyId}::uuid, ${row.unit}, ${row.unit}, true, 2)
              RETURNING id::text
            `);
            unitId = createdUnit[0]?.id ?? null;
            if (unitId) {
              unitMap.set(row.unit.toLowerCase(), unitId);
            }
          }
        }

        const rawRowType = row.itemType?.trim().toLowerCase();
        const normalizedRowType =
          rawRowType === "service"
            ? "service"
            : rawRowType === "non-stock" || rawRowType === "non_stock"
              ? "non-stock"
              : "stock";
        const isRowStock = normalizedRowType === "stock";
        const insertedItem = await tx.execute<{ id: string }>(sql`
          INSERT INTO stock_item (
            company_id, name, hsn_sac, unit_id, base_unit,
            standard_selling_price, standard_cost, reorder_level,
            opening_quantity, opening_rate, opening_value, item_type,
            gst_supply_type, is_active
          )
          VALUES (
            ${scope.companyId}::uuid,
            ${row.name},
            ${row.hsnSac},
            ${unitId ? sql`${unitId}::uuid` : sql`NULL`},
            ${row.unit ?? null},
            ${row.sellingPrice ? sql`${row.sellingPrice}::numeric` : sql`NULL`},
            ${row.buyingPrice ? sql`${row.buyingPrice}::numeric` : sql`NULL`},
            ${row.reorderLevel ? sql`${row.reorderLevel}::numeric` : sql`NULL`},
            ${isRowStock ? sql`${row.openingQuantity}::numeric` : sql`0::numeric`},
            ${isRowStock ? sql`${row.openingRate}::numeric` : sql`0::numeric`},
            ${isRowStock ? sql`${row.openingValue}::numeric` : sql`0::numeric`},
            ${normalizedRowType},
            ${normalizedRowType === "service" ? "services" : "goods"},
            true
          )
          RETURNING id::text AS id
        `);
        const newItemId = insertedItem[0]?.id;
        const rowOpenQty = isRowStock ? D(row.openingQuantity || "0") : D(0);
        const rowOpenVal = isRowStock ? D(row.openingValue || "0") : D(0);
        if (newItemId && rowOpenQty.gt(0)) {
          await tx.execute(sql`
            INSERT INTO stock_opening (
              company_id, stock_item_id, quantity, rate, value
            )
            VALUES (
              ${scope.companyId}::uuid,
              ${newItemId}::uuid,
              ${row.openingQuantity}::numeric,
              ${row.openingRate}::numeric,
              ${row.openingValue}::numeric
            )
          `);
          await tx.execute(sql`
            INSERT INTO stock_movement (
              company_id, stock_item_id, godown_id, direction, kind,
              quantity, rate, value, occurred_on, idempotency_key
            )
            VALUES (
              ${scope.companyId}::uuid,
              ${newItemId}::uuid,
              NULL,
              'in',
              'opening',
              ${row.openingQuantity}::numeric,
              ${row.openingRate}::numeric,
              ${row.openingValue}::numeric,
              ${cutoverDate}::date,
              ${`opening:${newItemId}:primary`}
            )
            ON CONFLICT (company_id, idempotency_key) DO NOTHING
          `);
          totalImportedOpeningValue =
            totalImportedOpeningValue.plus(rowOpenVal);
        }

        existingNames.add(row.name.toLowerCase());
        insertCount += 1;
      }

      if (totalImportedOpeningValue.gt(0)) {
        const cfgRows = await tx.execute<{
          mode: string;
          stock_account_id: string | null;
          opening_account_id: string | null;
        }>(sql`
          SELECT COALESCE(inventory_accounting_mode, 'perpetual') AS mode,
                 stock_account_id::text,
                 opening_account_id::text
          FROM stock_config
          WHERE company_id = ${scope.companyId}::uuid
          LIMIT 1
        `);
        if ((cfgRows[0]?.mode ?? "perpetual") === "perpetual") {
          const findOrCreateAcc = async (
            name: string,
            groupKey: string,
            code: string,
            ob: "Dr" | "Cr",
          ) => {
            const f = await tx.execute<{ id: string }>(sql`
              SELECT id::text FROM account
              WHERE company_id = ${scope.companyId}::uuid AND LOWER(name) = LOWER(${name})
              LIMIT 1
            `);
            if (f[0]) return f[0].id;
            const g = await tx.execute<{ id: string }>(sql`
              SELECT id::text FROM account_group
              WHERE company_id = ${scope.companyId}::uuid AND reserved_key = ${groupKey}
              LIMIT 1
            `);
            if (!g[0]) return null;
            const ins = await tx.execute<{ id: string }>(sql`
              INSERT INTO account (company_id, account_group_id, name, code, opening_balance, opening_balance_type, is_system, is_party)
              VALUES (${scope.companyId}::uuid, ${g[0].id}::uuid, ${name}, ${code}, '0.00', ${ob}, true, false)
              RETURNING id::text
            `);
            return ins[0]?.id ?? null;
          };
          const stockAcc =
            cfgRows[0]?.stock_account_id ??
            (await findOrCreateAcc(
              "Stock-in-hand",
              "stock_in_hand",
              "STOCK_HAND",
              "Dr",
            ));
          let contraAcc =
            cfgRows[0]?.opening_account_id ??
            (await findOrCreateAcc(
              "Stock opening",
              "capital_account",
              "STOCK_OPEN",
              "Cr",
            ));
          if (stockAcc) {
            const subRows = await tx.execute<{ total_val: string }>(sql`
              SELECT COALESCE(SUM(value), 0)::text AS total_val
              FROM stock_opening
              WHERE company_id = ${scope.companyId}::uuid AND quantity > 0
            `);
            const subledgerTotal = D(subRows[0]?.total_val ?? "0");
            const glRows = await tx.execute<{
              gl_opening_only: string;
              gl_posted_cutover: string;
            }>(sql`
              SELECT
                COALESCE(SUM(
                  CASE WHEN a.opening_balance_type = 'Cr' THEN -a.opening_balance ELSE a.opening_balance END
                ), 0)::text AS gl_opening_only,
                COALESCE((
                  SELECT SUM(vl.debit - vl.credit)
                  FROM voucher_line vl
                  JOIN voucher v ON v.id = vl.voucher_id
                  JOIN account a2 ON a2.id = vl.account_id
                  JOIN account_group g2 ON g2.id = a2.account_group_id
                  WHERE vl.company_id = ${scope.companyId}::uuid
                    AND v.company_id = ${scope.companyId}::uuid
                    AND (g2.reserved_key = 'stock_in_hand' OR a2.id = ${stockAcc}::uuid)
                    AND v.status = 'posted'
                    AND v.is_cancelled = false
                    AND v.is_optional = false
                    AND v.is_post_dated = false
                    AND v.voucher_type <> 'memorandum'
                    AND v.date <= ${cutoverDate}::date
                ), 0)::text AS gl_posted_cutover
              FROM account a
              JOIN account_group g ON g.id = a.account_group_id
              WHERE a.company_id = ${scope.companyId}::uuid
                AND (g.reserved_key = 'stock_in_hand' OR a.id = ${stockAcc}::uuid)
            `);
            const obSigned = D(glRows[0]?.gl_opening_only ?? "0");
            const postedCutover = D(glRows[0]?.gl_posted_cutover ?? "0");
            const useRevalDiff = !obSigned.isZero() && postedCutover.isZero();
            const amtDec = subledgerTotal.minus(obSigned.plus(postedCutover));
            if (useRevalDiff) {
              contraAcc = await findOrCreateAcc(
                "Opening Stock Revaluation Difference",
                "reserves_surplus",
                "STOCK_REVAL_DIFF",
                "Cr",
              );
            }
            if (contraAcc && !amtDec.isZero()) {
              const absAmt = formatMoney(amtDec.abs());
              const drAcc = amtDec.gt(0) ? stockAcc : contraAcc;
              const crAcc = amtDec.gt(0) ? contraAcc : stockAcc;
              await createAndPostVoucher(tx, {
                companyId: scope.companyId,
                userId: scope.userId,
                voucherType: "journal",
                date: cutoverDate,
                narration: useRevalDiff
                  ? "Opening stock CSV revaluation difference (DEC-02)"
                  : "Opening stock CSV import cutover (DEC-02)",
                lines: [
                  { accountId: drAcc, debit: absAmt, credit: "0.00" },
                  { accountId: crAcc, debit: "0.00", credit: absAmt },
                ],
              });
            }
          }
        }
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
