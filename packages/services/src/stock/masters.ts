import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { createDb, createSql, withTenantTx } from "@indisoftpro/db";
import type { IsoDate, Money, Quantity, ReportScope } from "@indisoftpro/contracts";
import { postOpeningStock } from "./postings";

const pgClient = createSql();

type Tx = ReturnType<typeof createDb>;

export type StockItemRow = {
  id: string;
  name: string;
  alias: string | null;
  description: string | null;
  stockGroupId: string | null;
  stockGroupName: string | null;
  unitId: string | null;
  unitName: string | null;
  unitSymbol: string | null;
  decimalPlaces: number;
  baseUnit: string | null;
  altUnit: string | null;
  altConversion: string | null;
  hsnSac: string | null;
  sellingPrice: Money | null;
  buyingPrice: Money | null;
  mrp: Money | null;
  reorderLevel: Quantity | null;
  openingQuantity: Quantity;
  openingRate: Money;
  openingValue: Money;
  isActive: boolean;
  gstRate?: string | null;
  taxInclusive?: boolean;
  isNonGst?: boolean;
  isNilRated?: boolean;
  isExempt?: boolean;
  reverseCharge?: boolean;
  itcEligibility?: string;
  cessRate?: string | null;
  status?: string;
  itemType?: string;
  vendor?: string | null;
  invoiceTemplate?: string | null;
  tags?: string[];
  media?: string[];
  barcode?: string | null;
  mpn?: string | null;
  brand?: string | null;
  countryOfOrigin?: string | null;
  valuationMethod?: string;
  allowNegativeStock?: boolean;
  sellOutOfStock?: boolean;
  minSalesQty?: string | null;
  maxSalesQty?: string | null;
  salesDescription?: string | null;
  purchaseDescription?: string | null;
  leadTimeDays?: number | null;
  defaultSalesUnit?: string | null;
  defaultPurchaseUnit?: string | null;
  customFields?: string | null;
  notes?: string | null;
  /** How many stock rows or movements already reference this item. */
  usageCount: number;
}

export type UnitRow = {
  id: string;
  name: string;
  symbol: string | null;
  isSimple: boolean;
  decimalPlaces: number;
  baseUnit: string | null;
  additionalUnit: string | null;
  conversion: string | null;
  usageCount: number;
}

export type GodownRow = {
  id: string;
  name: string;
  parentName: string | null;
  usageCount: number;
}

export type StockGroupRow = {
  id: string;
  name: string;
  parentId: string | null;
  parentName: string | null;
  isPrimary: boolean;
  itemCount: number;
}

export type ItemInput = {
  name: string;
  alias?: string | null;
  description?: string | null;
  stockGroupId?: string | null;
  unitId?: string | null;
  altUnit?: string | null;
  altConversion?: string | null;
  hsnSac?: string | null;
  sellingPrice?: string | null;
  buyingPrice?: string | null;
  mrp?: string | null;
  reorderLevel?: string | null;
  openingQuantity?: string;
  openingRate?: string;
  openingDate?: IsoDate;
  godownId?: string | null;
  gstRate?: string | null;
  taxInclusive?: boolean;
  isNonGst?: boolean;
  isNilRated?: boolean;
  isExempt?: boolean;
  reverseCharge?: boolean;
  itcEligibility?: string;
  cessRate?: string | null;
  status?: string;
  itemType?: string;
  vendor?: string | null;
  invoiceTemplate?: string | null;
  tags?: string[];
  media?: string[];
  barcode?: string | null;
  mpn?: string | null;
  brand?: string | null;
  countryOfOrigin?: string | null;
  valuationMethod?: string;
  incomeAccountId?: string | null;
  expenseAccountId?: string | null;
  assetAccountId?: string | null;
  allowNegativeStock?: boolean;
  sellOutOfStock?: boolean;
  minSalesQty?: string | null;
  maxSalesQty?: string | null;
  salesDescription?: string | null;
  purchaseDescription?: string | null;
  leadTimeDays?: number | null;
  defaultSalesUnit?: string | null;
  defaultPurchaseUnit?: string | null;
  customFields?: string | null;
  notes?: string | null;
}

/**
 * CAS-007: the opening value of an item must equal quantity times rate within
 * the rounding policy (half-up to 2 dp), so it is derived rather than trusted.
 */
function openingFrom(qty: Decimal, rate: Decimal): Money {
  return qty.times(rate).toFixed(2) as Money;
}

/** Every master insert reads its row back from `RETURNING`, so guard the index. */
function one<T>(rows: T[], what: string): T {
  const row = rows[0];
  if (!row) throw new Error(`${what} could not be saved.`);
  return row;
}

async function writeAudit(
  tx: Tx,
  scope: ReportScope,
  entry: {
    action: "create" | "update" | "delete" | "inactivate";
    entityType: string;
    entityId: string;
    changes: Record<string, unknown>;
  },
): Promise<void> {
  await tx.execute(sql`
    INSERT INTO audit_log (company_id, user_id, action, entity_type, entity_id, changes)
    VALUES (${scope.companyId}::uuid, ${scope.userId}, ${entry.action},
            ${entry.entityType}, ${entry.entityId},
            ${JSON.stringify(entry.changes)}::jsonb)
  `);
}

type ItemSqlRow = {
  id: string;
  name: string;
  alias: string | null;
  description: string | null;
  stock_group_id: string | null;
  stock_group_name: string | null;
  unit_id: string | null;
  unit_name: string | null;
  unit_symbol: string | null;
  decimal_places: number;
  base_unit: string | null;
  alt_unit: string | null;
  alt_conversion: string | null;
  hsn_sac: string | null;
  standard_selling_price: string | null;
  gst_rate: string | null;
  tax_inclusive: boolean;
  is_non_gst: boolean;
  is_nil_rated: boolean;
  is_exempt: boolean;
  reverse_charge: boolean;
  itc_eligibility: string;
  cess_rate: string | null;
  status: string;
  item_type: string;
  vendor: string | null;
  invoice_template: string | null;
  tags: string[] | null;
  media: string[] | null;
  barcode: string | null;
  mpn: string | null;
  brand: string | null;
  country_of_origin: string | null;
  valuation_method: string | null;
  allow_negative_stock: boolean;
  sell_out_of_stock: boolean;
  min_sales_qty: string | null;
  max_sales_qty: string | null;
  sales_description: string | null;
  purchase_description: string | null;
  lead_time_days: number | null;
  default_sales_unit: string | null;
  default_purchase_unit: string | null;
  custom_fields: string | null;
  notes: string | null;
  standard_cost: string | null;
  mrp: string | null;
  reorder_level: string | null;
  opening_quantity: string;
  opening_rate: string;
  opening_value: string;
  is_active: boolean;
  usage_count: number;
}

const ITEM_SELECT = sql`
  SELECT i.id, i.name, i.alias, i.description, i.stock_group_id,
         COALESCE(sg.name, i.stock_group_name) AS stock_group_name, i.unit_id, u.name AS unit_name,
         COALESCE(u.symbol, i.base_unit) AS unit_symbol,
         COALESCE(u.decimal_places, 0) AS decimal_places,
         i.base_unit, i.alt_unit, i.alt_conversion::text, i.hsn_sac,
         i.standard_selling_price::text, i.standard_cost::text, i.mrp::text,
         i.reorder_level::text, i.opening_quantity::text, i.opening_rate::text,
         i.opening_value::text, i.is_active,
         i.gst_rate::text, i.tax_inclusive, i.is_non_gst, i.is_nil_rated, i.is_exempt,
         i.reverse_charge, i.itc_eligibility, i.cess_rate::text, i.status, i.item_type,
         i.vendor, i.invoice_template, i.tags, i.media, i.barcode, i.mpn, i.brand,
         i.country_of_origin, i.valuation_method, i.allow_negative_stock,
         i.sell_out_of_stock, i.min_sales_qty::text, i.max_sales_qty::text,
         i.sales_description, i.purchase_description, i.lead_time_days,
         i.default_sales_unit, i.default_purchase_unit, i.custom_fields, i.notes,
         (SELECT COUNT(*) FROM voucher_stock_line vsl
           WHERE vsl.company_id = i.company_id AND vsl.stock_item_id = i.id)::int
         +
         (SELECT COUNT(*) FROM stock_movement m
           WHERE m.company_id = i.company_id AND m.stock_item_id = i.id)::int
         AS usage_count
  FROM stock_item i
    LEFT JOIN unit u ON u.id = i.unit_id
    LEFT JOIN stock_group sg ON sg.id = i.stock_group_id
`;

function mapItem(row: ItemSqlRow): StockItemRow {
  return {
    id: row.id,
    name: row.name,
    alias: row.alias,
    description: row.description,
    stockGroupId: row.stock_group_id,
    stockGroupName: row.stock_group_name,
    unitId: row.unit_id,
    unitName: row.unit_name,
    unitSymbol: row.unit_symbol,
    decimalPlaces: Number(row.decimal_places ?? 0),
    baseUnit: row.base_unit,
    altUnit: row.alt_unit,
    altConversion: row.alt_conversion,
    hsnSac: row.hsn_sac,
    sellingPrice: (row.standard_selling_price as Money | null) ?? null,
    buyingPrice: (row.standard_cost as Money | null) ?? null,
    mrp: (row.mrp as Money | null) ?? null,
    reorderLevel: (row.reorder_level as Quantity | null) ?? null,
    openingQuantity: (row.opening_quantity ?? "0.0000") as Quantity,
    openingRate: (row.opening_rate ?? "0.00") as Money,
    openingValue: (row.opening_value ?? "0.00") as Money,
    isActive: row.is_active,
    gstRate: row.gst_rate,
    taxInclusive: row.tax_inclusive,
    isNonGst: row.is_non_gst,
    isNilRated: row.is_nil_rated,
    isExempt: row.is_exempt,
    reverseCharge: row.reverse_charge,
    itcEligibility: row.itc_eligibility,
    cessRate: row.cess_rate,
    status: row.status,
    itemType: row.item_type,
    vendor: row.vendor,
    invoiceTemplate: row.invoice_template,
    tags: row.tags ?? [],
    media: row.media ?? [],
    barcode: row.barcode,
    mpn: row.mpn,
    brand: row.brand,
    countryOfOrigin: row.country_of_origin,
    valuationMethod: row.valuation_method ?? "fifo",
    allowNegativeStock: row.allow_negative_stock,
    sellOutOfStock: row.sell_out_of_stock,
    minSalesQty: (row.min_sales_qty as Quantity | null) ?? null,
    maxSalesQty: (row.max_sales_qty as Quantity | null) ?? null,
    salesDescription: row.sales_description,
    purchaseDescription: row.purchase_description,
    leadTimeDays: row.lead_time_days,
    defaultSalesUnit: row.default_sales_unit,
    defaultPurchaseUnit: row.default_purchase_unit,
    customFields: row.custom_fields,
    notes: row.notes,
    usageCount: Number(row.usage_count ?? 0),
  };
}

export interface StockMasters {
  listItems(scope: ReportScope, search?: string): Promise<StockItemRow[]>;
  getItem(scope: ReportScope, stockItemId: string): Promise<StockItemRow | null>;
  createItem(scope: ReportScope, input: ItemInput): Promise<StockItemRow>;
  updateItem(
    scope: ReportScope,
    stockItemId: string,
    input: ItemInput,
  ): Promise<StockItemRow>;
  setItemActive(
    scope: ReportScope,
    stockItemId: string,
    isActive: boolean,
  ): Promise<void>;
  /** Returns null when the delete went through, otherwise the blocking reason. */
  deleteItem(
    scope: ReportScope,
    stockItemId: string,
  ): Promise<{ blocked: true; reason: string } | { blocked: false }>;

  listUnits(scope: ReportScope): Promise<UnitRow[]>;
  createUnit(
    scope: ReportScope,
    input: {
      name: string;
      symbol?: string | null;
      isSimple: boolean;
      decimalPlaces?: number;
      baseUnit?: string | null;
      additionalUnit?: string | null;
      conversion?: string | null;
    },
  ): Promise<UnitRow>;
  updateUnit(
    scope: ReportScope,
    unitId: string,
    input: { symbol?: string | null; name?: string },
  ): Promise<void>;
  deleteUnit(
    scope: ReportScope,
    unitId: string,
  ): Promise<{ blocked: true; reason: string } | { blocked: false }>;

  listGodowns(scope: ReportScope): Promise<GodownRow[]>;
  createGodown(
    scope: ReportScope,
    input: { name: string; parentName?: string | null },
  ): Promise<GodownRow>;
  deleteGodown(
    scope: ReportScope,
    godownId: string,
  ): Promise<{ blocked: true; reason: string } | { blocked: false }>;

  listStockGroups(scope: ReportScope): Promise<StockGroupRow[]>;
  createStockGroup(
    scope: ReportScope,
    input: { name: string; parentId?: string | null },
  ): Promise<StockGroupRow>;
  saveDraft(scope: ReportScope, draftKey: string, payload: string): Promise<void>;
  getDraft(scope: ReportScope, draftKey: string): Promise<string | null>;
  clearDraft(scope: ReportScope, draftKey: string): Promise<void>;
  saveViewPreference(scope: ReportScope, mode: string, activeViews: string[]): Promise<void>;
  getViewPreference(scope: ReportScope): Promise<{ mode: string; activeViews: string[] } | null>;

  deleteStockGroup(
    scope: ReportScope,
    groupId: string,
  ): Promise<{ blocked: true; reason: string } | { blocked: false }>;
}

type UnitSqlRow = {
  id: string;
  name: string;
  symbol: string | null;
  is_simple: boolean;
  decimal_places: number;
  base_unit: string | null;
  additional_unit: string | null;
  conversion: string | null;
  usage_count: number;
}

function mapUnit(row: UnitSqlRow): UnitRow {
  return {
    id: row.id,
    name: row.name,
    symbol: row.symbol,
    isSimple: row.is_simple,
    decimalPlaces: row.decimal_places,
    baseUnit: row.base_unit,
    additionalUnit: row.additional_unit,
    conversion: row.conversion,
    usageCount: row.usage_count,
  };
}

export function createStockMasters(): StockMasters {
  async function readItem(
    tx: Tx,
    companyId: string,
    stockItemId: string,
  ): Promise<StockItemRow | null> {
    const rows = await tx.execute<ItemSqlRow>(sql`${ITEM_SELECT}
      WHERE i.company_id = ${companyId}::uuid AND i.id = ${stockItemId}::uuid
      LIMIT 1
    `);
    return rows[0] ? mapItem(rows[0]) : null;
  }

  return {
    async listItems(scope, search) {
      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<ItemSqlRow>(sql`${ITEM_SELECT}
            WHERE i.company_id = ${scope.companyId}::uuid
              ${
                search
                  ? sql`AND LOWER(i.name) LIKE ${`%${search.toLowerCase()}%`}`
                  : sql``
              }
            ORDER BY i.name
          `),
      );
      return rows.map(mapItem);
    },

    async getItem(scope, stockItemId) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        readItem(tx, scope.companyId, stockItemId),
      );
    },

    async createItem(scope, input) {
      const name = input.name.trim();
      if (!name) throw new Error("Give the item a name.");
      const qty = new Decimal(input.openingQuantity ?? "0");
      const rate = new Decimal(input.openingRate ?? "0");
      if (qty.lt(0) || rate.lt(0)) {
        throw new Error("Opening stock cannot be negative.");
      }
      const openingValue = openingFrom(qty, rate);
      const group = input.stockGroupId
        ? await withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
            tx.execute<{ name: string }>(sql`
              SELECT name FROM stock_group
              WHERE company_id = ${scope.companyId}::uuid
                AND id = ${input.stockGroupId}::uuid
              LIMIT 1
            `),
          )
        : [];

      const created = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const rows = await tx.execute<{ id: string }>(sql`
            INSERT INTO stock_item (
              company_id, name, alias, description, stock_group_id,
              stock_group_name, unit_id, base_unit, alt_unit, alt_conversion,
              hsn_sac, mrp, reorder_level, opening_quantity, opening_rate,
              opening_value, standard_cost, standard_selling_price, is_active,
              gst_rate, tax_inclusive, is_non_gst, is_nil_rated, is_exempt,
              reverse_charge, itc_eligibility, cess_rate, status, item_type,
              vendor, invoice_template, tags, media, barcode, mpn, brand,
              country_of_origin, valuation_method, allow_negative_stock,
              sell_out_of_stock, min_sales_qty, max_sales_qty, sales_description,
              purchase_description, lead_time_days, default_sales_unit,
              default_purchase_unit, custom_fields, notes
            )
            VALUES (
              ${scope.companyId}::uuid, ${name}, ${input.alias ?? null},
              ${input.description ?? null},
              ${input.stockGroupId ? sql`${input.stockGroupId}::uuid` : sql`NULL`},
              ${group[0]?.name ?? null}, ${input.unitId ?? null},
              ${
                input.unitId
                  ? sql`(SELECT COALESCE(u.symbol, u.name) FROM unit u
                         WHERE u.id = ${input.unitId}::uuid)`
                  : sql`NULL`
              },
              ${input.altUnit ?? null},
              ${input.altConversion ? sql`${input.altConversion}::numeric` : sql`NULL`},
              ${input.hsnSac ?? null},
              ${input.mrp ? sql`${input.mrp}::numeric` : sql`NULL`},
              ${input.reorderLevel ? sql`${input.reorderLevel}::numeric` : sql`NULL`},
              ${qty.toFixed(4)}::numeric, ${rate.toFixed(2)}::numeric,
              ${openingValue}::numeric,
              ${input.buyingPrice ? sql`${input.buyingPrice}::numeric` : sql`NULL`},
              ${input.sellingPrice ? sql`${input.sellingPrice}::numeric` : sql`NULL`},
              ${input.gstRate ? sql`${input.gstRate}::numeric` : sql`NULL`},
              ${input.taxInclusive ?? false},
              ${input.isNonGst ?? false},
              ${input.isNilRated ?? false},
              ${input.isExempt ?? false},
              ${input.reverseCharge ?? false},
              ${input.itcEligibility ?? "eligible"},
              ${input.cessRate ? sql`${input.cessRate}::numeric` : sql`0.00`},
              ${input.status ?? "active"},
              ${input.itemType ?? "stock"},
              ${input.vendor ?? null},
              ${input.invoiceTemplate ?? "standard"},
              ${input.tags ?? []},
              ${input.media ?? []},
              ${input.barcode ?? null},
              ${input.mpn ?? null},
              ${input.brand ?? null},
              ${input.countryOfOrigin ?? null},
              ${input.valuationMethod ?? "fifo"},
              ${input.allowNegativeStock ?? false},
              ${input.sellOutOfStock ?? false},
              ${input.minSalesQty ? sql`${input.minSalesQty}::numeric` : sql`NULL`},
              ${input.maxSalesQty ? sql`${input.maxSalesQty}::numeric` : sql`NULL`},
              ${input.salesDescription ?? null},
              ${input.purchaseDescription ?? null},
              ${input.leadTimeDays ?? null},
              ${input.defaultSalesUnit ?? null},
              ${input.defaultPurchaseUnit ?? null},
              ${input.customFields ?? null},
              ${input.notes ?? null},
              true
            )
            RETURNING id
          `);
          const id = one(rows, "The item").id;
          await writeAudit(tx, scope, {
            action: "create",
            entityType: "stock_item",
            entityId: id,
            changes: { after: { name, openingQuantity: qty.toFixed(4) } },
          });
          return id;
        },
      );

      if (qty.gt(0)) {
        await postOpeningStock(scope, {
          stockItemId: created,
          godownId: input.godownId ?? null,
          quantity: qty.toFixed(4) as Quantity,
          rate: rate.toFixed(2),
          date: input.openingDate ?? scope.period.to,
          itemLabel: name,
        });
      }
      const saved = await this.getItem(scope, created);
      if (!saved) throw new Error("The item could not be read back.");
      return saved;
    },

    async updateItem(scope, stockItemId, input) {
      const current = await this.getItem(scope, stockItemId);
      if (!current) throw new Error("This item no longer exists.");
      const name = input.name.trim();
      if (!name) throw new Error("Give the item a name.");
      /** CAS-007: an alternate unit already set is never re-pointed. */
      const altUnit = current.altUnit ?? (input.altUnit?.trim() || null);
      const altConversion = current.altUnit
        ? current.altConversion
        : input.altConversion
          ? new Decimal(input.altConversion).toFixed(6)
          : null;
      const group = input.stockGroupId
        ? await withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
            tx.execute<{ name: string }>(sql`
              SELECT name FROM stock_group
              WHERE company_id = ${scope.companyId}::uuid
                AND id = ${input.stockGroupId}::uuid
              LIMIT 1
            `),
          )
        : [];

      await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
        await tx.execute(sql`
          UPDATE stock_item SET
            name = ${name},
            alias = ${input.alias ?? null},
            description = ${input.description ?? null},
            stock_group_id = ${
              input.stockGroupId ? sql`${input.stockGroupId}::uuid` : sql`NULL`
            },
            stock_group_name = ${group[0]?.name ?? null},
            unit_id = ${input.unitId ?? null},
            alt_unit = ${altUnit},
            alt_conversion = ${
              altConversion ? sql`${altConversion}::numeric` : sql`NULL`
            },
            hsn_sac = ${input.hsnSac ?? null},
            mrp = ${input.mrp ? sql`${input.mrp}::numeric` : sql`NULL`},
            reorder_level = ${
              input.reorderLevel
                ? sql`${input.reorderLevel}::numeric`
                : sql`NULL`
            },
            standard_cost = ${
              input.buyingPrice ? sql`${input.buyingPrice}::numeric` : sql`NULL`
            },
            gst_rate = ${input.gstRate ? sql`${input.gstRate}::numeric` : sql`NULL`},
            tax_inclusive = ${input.taxInclusive ?? false},
            is_non_gst = ${input.isNonGst ?? false},
            is_nil_rated = ${input.isNilRated ?? false},
            is_exempt = ${input.isExempt ?? false},
            reverse_charge = ${input.reverseCharge ?? false},
            itc_eligibility = ${input.itcEligibility ?? "eligible"},
            cess_rate = ${input.cessRate ? sql`${input.cessRate}::numeric` : sql`0.00`},
            status = ${input.status ?? "active"},
            item_type = ${input.itemType ?? "stock"},
            vendor = ${input.vendor ?? null},
            invoice_template = ${input.invoiceTemplate ?? "standard"},
            tags = ${input.tags ?? []},
            media = ${input.media ?? []},
            barcode = ${input.barcode ?? null},
            mpn = ${input.mpn ?? null},
            brand = ${input.brand ?? null},
            country_of_origin = ${input.countryOfOrigin ?? null},
            valuation_method = ${input.valuationMethod ?? "fifo"},
            allow_negative_stock = ${input.allowNegativeStock ?? false},
            sell_out_of_stock = ${input.sellOutOfStock ?? false},
            min_sales_qty = ${input.minSalesQty ? sql`${input.minSalesQty}::numeric` : sql`NULL`},
            max_sales_qty = ${input.maxSalesQty ? sql`${input.maxSalesQty}::numeric` : sql`NULL`},
            sales_description = ${input.salesDescription ?? null},
            purchase_description = ${input.purchaseDescription ?? null},
            lead_time_days = ${input.leadTimeDays ?? null},
            default_sales_unit = ${input.defaultSalesUnit ?? null},
            default_purchase_unit = ${input.defaultPurchaseUnit ?? null},
            custom_fields = ${input.customFields ?? null},
            notes = ${input.notes ?? null},
            standard_selling_price = ${
              input.sellingPrice
                ? sql`${input.sellingPrice}::numeric`
                : sql`NULL`
            },
            updated_at = NOW()
          WHERE company_id = ${scope.companyId}::uuid
            AND id = ${stockItemId}::uuid
        `);
        await writeAudit(tx, scope, {
          action: "update",
          entityType: "stock_item",
          entityId: stockItemId,
          changes: {
            before: { name: current.name, group: current.stockGroupName },
            after: { name, group: group[0]?.name ?? null },
          },
        });
      });
      const saved = await this.getItem(scope, stockItemId);
      if (!saved) throw new Error("The item could not be read back.");
      return saved;
    },

    async setItemActive(scope, stockItemId, isActive) {
      await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
        await tx.execute(sql`
          UPDATE stock_item SET is_active = ${isActive}, updated_at = NOW()
          WHERE company_id = ${scope.companyId}::uuid
            AND id = ${stockItemId}::uuid
        `);
        await writeAudit(tx, scope, {
          action: isActive ? "update" : "inactivate",
          entityType: "stock_item",
          entityId: stockItemId,
          changes: { isActive },
        });
      });
    },

    async deleteItem(scope, stockItemId) {
      const item = await this.getItem(scope, stockItemId);
      if (!item) return { blocked: false };
      if (item.usageCount > 0) {
        return {
          blocked: true,
          reason: "This item is on entries already. Make it inactive instead.",
        };
      }
      await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
        await tx.execute(sql`
          DELETE FROM stock_opening WHERE company_id = ${scope.companyId}::uuid
            AND stock_item_id = ${stockItemId}::uuid
        `);
        await tx.execute(sql`
          DELETE FROM stock_item WHERE company_id = ${scope.companyId}::uuid
            AND id = ${stockItemId}::uuid
        `);
        await writeAudit(tx, scope, {
          action: "delete",
          entityType: "stock_item",
          entityId: stockItemId,
          changes: { before: { name: item.name } },
        });
      });
      return { blocked: false };
    },

    async listUnits(scope) {
      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<UnitSqlRow>(sql`
            SELECT u.id, u.name, u.symbol, u.is_simple, u.decimal_places,
                   u.base_unit, u.additional_unit, u.conversion::text,
                   (SELECT COUNT(*) FROM stock_item i
                     WHERE i.company_id = u.company_id AND i.unit_id = u.id)::int
                   +
                   (SELECT COUNT(*) FROM voucher_stock_line vsl
                     JOIN stock_item si ON si.id = vsl.stock_item_id
                     WHERE si.company_id = u.company_id
                       AND si.unit_id = u.id)::int
                   AS usage_count
            FROM unit u
            WHERE u.company_id = ${scope.companyId}::uuid
            ORDER BY u.name
          `),
      );
      return rows.map(mapUnit);
    },

    async createUnit(scope, input) {
      const name = input.name.trim();
      if (!name) throw new Error("Give the unit a name.");
      /** Tally derives a simple unit's symbol from its name when none is given. */
      const symbol = (input.symbol?.trim() || name).slice(0, 8);
      if (input.isSimple) {
        // Nothing else to check: a simple unit is a name and a symbol.
      } else {
        if (!input.baseUnit || !input.additionalUnit) {
          throw new Error(
            "A compound unit needs a base unit and the unit it converts to.",
          );
        }
        const conversion = new Decimal(input.conversion ?? "0");
        if (conversion.lte(0)) {
          throw new Error("The conversion factor must be greater than zero.");
        }
      }
      const id = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const rows = await tx.execute<{ id: string }>(sql`
            INSERT INTO unit (company_id, name, symbol, is_simple, decimal_places,
                              base_unit, additional_unit, conversion)
            VALUES (
              ${scope.companyId}::uuid, ${name}, ${symbol},
              ${input.isSimple}, ${input.decimalPlaces ?? 0},
              ${input.isSimple ? null : input.baseUnit ?? null},
              ${input.isSimple ? null : input.additionalUnit ?? null},
              ${
                input.isSimple
                  ? sql`NULL`
                  : sql`${new Decimal(input.conversion ?? "0").toFixed(6)}::numeric`
              }
            )
            RETURNING id
          `);
          await writeAudit(tx, scope, {
            action: "create",
            entityType: "unit",
            entityId: one(rows, "The unit").id,
            changes: { after: { name, isSimple: input.isSimple } },
          });
          return one(rows, "The unit").id;
        },
      );
      const units = await this.listUnits(scope);
      const created = units.find((u) => u.id === id);
      if (!created) throw new Error("The unit could not be read back.");
      return created;
    },

    async updateUnit(scope, unitId, input) {
      const used = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<{ count: number }>(sql`
            SELECT (SELECT COUNT(*) FROM stock_item WHERE company_id = ${scope.companyId}::uuid
                      AND unit_id = ${unitId}::uuid)::int AS count
          `),
      );
      if ((used[0]?.count ?? 0) > 0 && input.name) {
        /** CAS-007: a unit in use keeps its name; only the symbol may change. */
        throw new Error(
          "Items already use this unit, so only its symbol can be changed.",
        );
      }
      await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
        await tx.execute(sql`
          UPDATE unit
          SET symbol = COALESCE(${input.symbol ?? null}, symbol),
              name = COALESCE(${input.name ?? null}, name),
              updated_at = NOW()
          WHERE company_id = ${scope.companyId}::uuid AND id = ${unitId}::uuid
        `);
        await writeAudit(tx, scope, {
          action: "update",
          entityType: "unit",
          entityId: unitId,
          changes: { after: input },
        });
      });
    },

    async deleteUnit(scope, unitId) {
      const usage = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<{ items: number; movements: number }>(sql`
            SELECT (SELECT COUNT(*) FROM stock_item
                     WHERE company_id = ${scope.companyId}::uuid
                       AND unit_id = ${unitId}::uuid)::int AS items,
                   (SELECT COUNT(*) FROM voucher_stock_line vsl
                     JOIN stock_item i ON i.id = vsl.stock_item_id
                     WHERE i.company_id = ${scope.companyId}::uuid
                       AND i.unit_id = ${unitId}::uuid)::int AS movements
          `),
      );
      const row = usage[0];
      if ((row?.items ?? 0) > 0 || (row?.movements ?? 0) > 0) {
        return {
          blocked: true,
          reason: "Items or entries already use this unit.",
        };
      }
      await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
        await tx.execute(sql`
          DELETE FROM unit WHERE company_id = ${scope.companyId}::uuid
            AND id = ${unitId}::uuid
        `);
        await writeAudit(tx, scope, {
          action: "delete",
          entityType: "unit",
          entityId: unitId,
          changes: {},
        });
      });
      return { blocked: false };
    },

    async listGodowns(scope) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute<GodownRow>(sql`
          SELECT g.id, g.name, g.parent_name AS "parentName",
                 (SELECT COUNT(*) FROM stock_movement m
                   WHERE m.company_id = g.company_id AND m.godown_id = g.id)::int
                 AS "usageCount"
          FROM godown g
          WHERE g.company_id = ${scope.companyId}::uuid
          ORDER BY g.name
        `),
      );
    },

    async createGodown(scope, input) {
      const name = input.name.trim();
      if (!name) throw new Error("Give the godown a name.");
      const row = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const created = await tx.execute<{
            id: string;
            name: string;
            parentName: string | null;
            usageCount: number;
          }>(sql`
            INSERT INTO godown (company_id, name, parent_name)
            VALUES (${scope.companyId}::uuid, ${name}, ${input.parentName ?? null})
            RETURNING id, name, parent_name AS "parentName", 0 AS "usageCount"
          `);
          await writeAudit(tx, scope, {
            action: "create",
            entityType: "godown",
            entityId: one(created, "The record").id,
            changes: { after: { name } },
          });
          return one(created, "The record");
        },
      );
      return row;
    },

    async deleteGodown(scope, godownId) {
      const usage = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<{ count: number }>(sql`
            SELECT COUNT(*)::int AS count FROM stock_movement
            WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid
          `),
      );
      if ((usage[0]?.count ?? 0) > 0) {
        return { blocked: true, reason: "This godown already holds stock." };
      }
      await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
        await tx.execute(sql`
          DELETE FROM godown WHERE company_id = ${scope.companyId}::uuid
            AND id = ${godownId}::uuid
        `);
        await writeAudit(tx, scope, {
          action: "delete",
          entityType: "godown",
          entityId: godownId,
          changes: {},
        });
      });
      return { blocked: false };
    },

    async listStockGroups(scope) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute<StockGroupRow>(sql`
          SELECT gr.id, gr.name, gr.parent_id AS "parentId",
                 gr.parent_name AS "parentName", gr.is_primary AS "isPrimary",
                 (SELECT COUNT(*) FROM stock_item i
                   WHERE i.company_id = gr.company_id
                     AND i.stock_group_id = gr.id)::int AS "itemCount"
          FROM stock_group gr
          WHERE gr.company_id = ${scope.companyId}::uuid
          ORDER BY gr.parent_name NULLS FIRST, gr.name
        `),
      );
    },

    async createStockGroup(scope, input) {
      const name = input.name.trim();
      if (!name) throw new Error("Give the group a name.");
      const parent = input.parentId
        ? await withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
            tx.execute<{ name: string }>(sql`
              SELECT name FROM stock_group
              WHERE company_id = ${scope.companyId}::uuid
                AND id = ${input.parentId}::uuid
              LIMIT 1
            `),
          )
        : [];
      const row = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const created = await tx.execute<{
            id: string;
            name: string;
            parentId: string | null;
            parentName: string | null;
            isPrimary: boolean;
            itemCount: number;
          }>(sql`
            INSERT INTO stock_group (company_id, name, parent_id, parent_name)
            VALUES (${scope.companyId}::uuid, ${name},
                    ${input.parentId ? sql`${input.parentId}::uuid` : sql`NULL`},
                    ${parent[0]?.name ?? null})
            RETURNING id, name, parent_id AS "parentId",
                      parent_name AS "parentName", false AS "isPrimary",
                      0 AS "itemCount"
          `);
          await writeAudit(tx, scope, {
            action: "create",
            entityType: "stock_group",
            entityId: one(created, "The record").id,
            changes: { after: { name } },
          });
          return one(created, "The record");
        },
      );
      return row;
    },

    async deleteStockGroup(scope, groupId) {
      const usage = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<{ count: number }>(sql`
            SELECT COUNT(*)::int AS count FROM stock_item
            WHERE company_id = ${scope.companyId}::uuid AND stock_group_id = ${groupId}::uuid
          `),
      );
      if ((usage[0]?.count ?? 0) > 0) {
        return {
          blocked: true,
          reason: "Items are still filed under this group.",
        };
      }
      await withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
        await tx.execute(sql`
          DELETE FROM stock_group WHERE company_id = ${scope.companyId}::uuid
            AND id = ${groupId}::uuid
        `);
        await writeAudit(tx, scope, {
          action: "delete",
          entityType: "stock_group",
          entityId: groupId,
          changes: {},
        });
      });
      return { blocked: false };
    },

    async saveDraft(scope, draftKey, payload) {
      await withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          INSERT INTO item_form_draft (company_id, user_id, draft_key, payload, updated_at)
          VALUES (${scope.companyId}::uuid, ${scope.userId}, ${draftKey}, ${payload}, NOW())
          ON CONFLICT (company_id, user_id, draft_key)
          DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()
        `),
      );
    },

    async getDraft(scope, draftKey) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
        const rows = await tx.execute<{ payload: string }>(sql`
          SELECT payload FROM item_form_draft
          WHERE company_id = ${scope.companyId}::uuid
            AND user_id = ${scope.userId}
            AND draft_key = ${draftKey}
          LIMIT 1
        `);
        return rows[0]?.payload ?? null;
      });
    },

    async clearDraft(scope, draftKey) {
      await withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          DELETE FROM item_form_draft
          WHERE company_id = ${scope.companyId}::uuid
            AND user_id = ${scope.userId}
            AND draft_key = ${draftKey}
        `),
      );
    },

    async saveViewPreference(scope, mode, activeViews) {
      await withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute(sql`
          INSERT INTO item_view_preference (company_id, user_id, mode, active_views, updated_at)
          VALUES (${scope.companyId}::uuid, ${scope.userId}, ${mode}, ${activeViews}, NOW())
          ON CONFLICT (company_id, user_id)
          DO UPDATE SET mode = EXCLUDED.mode, active_views = EXCLUDED.active_views, updated_at = NOW()
        `),
      );
    },

    async getViewPreference(scope) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, async (tx) => {
        const rows = await tx.execute<{ mode: string; active_views: string[] }>(sql`
          SELECT mode, active_views FROM item_view_preference
          WHERE company_id = ${scope.companyId}::uuid
            AND user_id = ${scope.userId}
          LIMIT 1
        `);
        if (!rows[0]) return null;
        return {
          mode: rows[0].mode,
          activeViews: rows[0].active_views || [],
        };
      });
    },
  };
}
