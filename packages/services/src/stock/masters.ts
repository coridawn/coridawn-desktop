import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  createDb,
  createSql,
  recordAuditLogInTx,
  withTenantTx,
} from "@indisoftpro/db";
import { reverseVoucher } from "@indisoftpro/kernel";
import {
  checkDuplicateName,
  type IsoDate,
  type ItemBomLineRow,
  type ItemSupplierRow,
  type ItemVariantRow,
  type Money,
  type Quantity,
  type ReportScope,
  type Taxability,
} from "@indisoftpro/contracts";
import {
  postOpeningStock,
  syncOpeningStockByGodown,
  type GodownOpeningBalanceInput,
  type GodownOpeningBalanceRow,
} from "./postings";

const pgClient = createSql();

type Tx = ReturnType<typeof createDb>;

export type StockItemRow = {
  id: string;
  name: string;
  alias: string | null;
  description: string | null;
  stockGroupId: string | null;
  stockGroupName: string | null;
  stockCategoryId: string | null;
  stockCategoryName: string | null;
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
  minimumOrderQty: Quantity | null;
  openingQuantity: Quantity;
  openingRate: Money;
  openingValue: Money;
  currentStock?: Quantity;
  stockValue?: Money;
  isBatchWise: boolean;
  isSerialWise: boolean;
  isActive: boolean;
  gstRate?: string | null;
  gstSupplyType?: string | null;
  taxInclusive?: boolean;
  isNonGst?: boolean;
  isNilRated?: boolean;
  isExempt?: boolean;
  taxability?: Taxability;
  reverseCharge?: boolean;
  itcEligibility?: string;
  cessRate?: string | null;
  status?: string;
  itemType?: string;
  vendor?: string | null;
  preferredSupplierId?: string | null;
  supplierPartNumber?: string | null;
  salespersonId?: string | null;
  salesGroupId?: string | null;
  purchasingGroupId?: string | null;
  version: number;
  attachments?: string[];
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
  openingPoId?: string | null;
  openingGrnId?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  variants?: ItemVariantRow[];
  bomComponents?: ItemBomLineRow[];
  suppliers?: ItemSupplierRow[];
  /** How many stock rows or movements already reference this item. */
  usageCount: number;
};

export type UnitRow = {
  id: string;
  name: string;
  symbol: string | null;
  uqc: string | null;
  isSimple: boolean;
  decimalPlaces: number;
  baseUnit: string | null;
  additionalUnit: string | null;
  conversion: string | null;
  usageCount: number;
};

export type GodownRow = {
  id: string;
  name: string;
  code: string | null;
  address: string | null;
  stateCode: string | null;
  parentName: string | null;
  usageCount: number;
};

export type StockGroupRow = {
  id: string;
  name: string;
  parentId: string | null;
  parentName: string | null;
  alias: string | null;
  isPrimary: boolean;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  itemCount: number;
};
export type StockCategoryRow = {
  id: string;
  name: string;
  parentName: string | null;
  alias: string | null;
  itemCount: number;
};

export type ItemInput = {
  name: string;
  alias?: string | null;
  description?: string | null;
  stockGroupId?: string | null;
  stockCategoryId?: string | null;
  unitId?: string | null;
  altUnit?: string | null;
  altConversion?: string | null;
  hsnSac?: string | null;
  sellingPrice?: string | null;
  buyingPrice?: string | null;
  mrp?: string | null;
  reorderLevel?: string | null;
  minimumOrderQty?: string | null;
  openingQuantity?: string;
  openingRate?: string;
  openingDate?: IsoDate;
  godownId?: string | null;
  openingBalances?: GodownOpeningBalanceInput[];
  gstRate?: string | null;
  gstSupplyType?: string | null;
  taxInclusive?: boolean;
  isNonGst?: boolean;
  isNilRated?: boolean;
  isExempt?: boolean;
  taxability?: Taxability;
  reverseCharge?: boolean;
  itcEligibility?: string;
  cessRate?: string | null;
  status?: string;
  itemType?: string;
  vendor?: string | null;
  preferredSupplierId?: string | null;
  supplierPartNumber?: string | null;
  salespersonId?: string | null;
  salesGroupId?: string | null;
  purchasingGroupId?: string | null;
  version?: number;
  attachments?: string[];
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
  isBatchWise?: boolean;
  isSerialWise?: boolean;
  minSalesQty?: string | null;
  maxSalesQty?: string | null;
  salesDescription?: string | null;
  purchaseDescription?: string | null;
  leadTimeDays?: number | null;
  defaultSalesUnit?: string | null;
  defaultPurchaseUnit?: string | null;
  customFields?: string | null;
  notes?: string | null;
  openingPoId?: string | null;
  openingGrnId?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  variants?: ItemVariantRow[];
  bomComponents?: ItemBomLineRow[];
  suppliers?: ItemSupplierRow[];
};

export type MissingMasterCreateInput =
  | {
      kind: "unit";
      name: string;
      symbol?: string | null;
      uqc?: string | null;
      decimalPlaces?: number;
    }
  | {
      kind: "stock_group";
      name: string;
      parentName?: string | null;
    }
  | {
      kind: "godown";
      name: string;
    };

export type CreateItemWithMissingMastersResult = {
  item: StockItemRow;
  createdUnits: UnitRow[];
  createdGroups: StockGroupRow[];
  createdGodowns: GodownRow[];
};

/**
 * CAS-007: the opening value of an item must equal quantity times rate within
 * the rounding policy (half-up to 2 dp), so it is derived rather than trusted.
 */
function openingFrom(qty: Decimal, rate: Decimal): Money {
  return qty.times(rate).toFixed(2) as Money;
}

function toPgArray(arr?: string[] | null) {
  if (!arr || arr.length === 0) return sql`'{}'::text[]`;
  return sql`ARRAY[${sql.join(
    arr.map((x) => sql`${x}`),
    sql`, `,
  )}]::text[]`;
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
  await recordAuditLogInTx(tx, {
    companyId: scope.companyId,
    userId: scope.userId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    changes: entry.changes,
  });
}

async function reserveItemAlias(
  tx: Tx,
  companyId: string,
  alias: string | null | undefined,
  exceptItemId?: string,
): Promise<string | null> {
  const normalizedAlias = alias?.trim() || null;
  if (!normalizedAlias) return null;

  await tx.execute(sql`
    SELECT pg_advisory_xact_lock(
      hashtext(${companyId} || ':stock-item-alias:' || lower(${normalizedAlias}))
    )
  `);

  const existing = await tx.execute<{ id: string }>(sql`
    SELECT id
    FROM stock_item
    WHERE company_id = ${companyId}::uuid
      AND lower(btrim(alias)) = lower(${normalizedAlias})
      ${exceptItemId ? sql`AND id <> ${exceptItemId}::uuid` : sql``}
    LIMIT 1
  `);
  if (existing.length > 0) {
    throw new Error(
      `SKU / alias "${normalizedAlias}" is already used by another item.`,
    );
  }

  return normalizedAlias;
}

type ItemSqlRow = {
  id: string;
  name: string;
  alias: string | null;
  description: string | null;
  stock_group_id: string | null;
  stock_group_name: string | null;
  stock_category_id: string | null;
  stock_category_name: string | null;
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
  gst_supply_type: string | null;
  tax_inclusive: boolean;
  is_non_gst: boolean;
  is_nil_rated: boolean;
  is_exempt: boolean;
  taxability: string | null;
  reverse_charge: boolean;
  itc_eligibility: string;
  cess_rate: string | null;
  status: string;
  item_type: string;
  vendor: string | null;
  preferred_supplier_id: string | null;
  supplier_part_number: string | null;
  salesperson_id: string | null;
  sales_group_id: string | null;
  purchasing_group_id: string | null;
  version: number | null;
  attachments: string[] | null;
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
  opening_po_id: string | null;
  opening_grn_id: string | null;
  standard_cost: string | null;
  mrp: string | null;
  reorder_level: string | null;
  minimum_order_qty: string | null;
  opening_quantity: string;
  opening_rate: string;
  opening_value: string;
  current_stock: string;
  stock_value: string;
  is_batch_wise: boolean;
  is_serial_wise: boolean;
  is_active: boolean;
  income_account_id: string | null;
  expense_account_id: string | null;
  asset_account_id: string | null;
  default_cost_centre_id: string | null;
  default_profit_centre_id: string | null;
  usage_count: number;
};

const ITEM_SELECT = sql`
  WITH sm_agg AS (
    SELECT m.company_id,
           m.stock_item_id,
           COUNT(*)::int AS total_movements,
           COUNT(*) FILTER (WHERE m.kind != 'opening')::int AS non_opening_movements,
           COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.quantity ELSE -m.quantity END), 0) AS net_qty,
           COALESCE(SUM(CASE WHEN m.direction = 'in' THEN COALESCE(m.value, 0) ELSE -COALESCE(m.value, 0) END), 0) AS net_val
    FROM stock_movement m
    GROUP BY m.company_id, m.stock_item_id
  ),
  vsl_agg AS (
    SELECT vsl.company_id,
           vsl.stock_item_id,
           COUNT(*)::int AS line_count
    FROM voucher_stock_line vsl
    GROUP BY vsl.company_id, vsl.stock_item_id
  )
  SELECT i.id, i.name, i.alias, i.description, i.stock_group_id,
         COALESCE(sg.name, i.stock_group_name) AS stock_group_name,
         i.stock_category_id,
         COALESCE(sc.name, i.stock_category_name) AS stock_category_name,
         i.unit_id, u.name AS unit_name,
         COALESCE(u.symbol, i.base_unit) AS unit_symbol,
         COALESCE(u.decimal_places, 0) AS decimal_places,
         i.base_unit, i.alt_unit, i.alt_conversion::text, i.hsn_sac,
         i.standard_selling_price::text, i.standard_cost::text, i.mrp::text,
         i.reorder_level::text, i.minimum_order_qty::text,
         i.opening_quantity::text, i.opening_rate::text, i.opening_value::text,
         ROUND(
           CASE
             WHEN (COALESCE(i.item_type, 'stock') = 'service' OR i.unit_id IS NULL OR COALESCE(i.hsn_sac, '') LIKE '99%')
               THEN 0::numeric
             WHEN COALESCE(sm.total_movements, 0) > 0
               THEN COALESCE(sm.net_qty, 0)
             ELSE COALESCE(i.opening_quantity, 0)
           END,
           4
         )::text AS current_stock,
         ROUND(
           CASE
             WHEN (COALESCE(i.item_type, 'stock') = 'service' OR i.unit_id IS NULL OR COALESCE(i.hsn_sac, '') LIKE '99%')
               THEN 0::numeric
             WHEN COALESCE(sm.total_movements, 0) > 0
               THEN COALESCE(sm.net_val, 0)
             ELSE COALESCE(
               i.opening_value,
               COALESCE(i.opening_quantity, 0) * COALESCE(NULLIF(i.opening_rate, 0), NULLIF(i.standard_cost, 0), 0),
               0
             )
           END,
           2
         )::text AS stock_value,
         COALESCE(i.is_batch_wise, false) AS is_batch_wise,
         COALESCE(i.is_serial_wise, false) AS is_serial_wise,
         i.is_active,
         i.gst_rate::text, i.gst_supply_type, i.tax_inclusive,
         i.is_non_gst, i.is_nil_rated, i.is_exempt,
         COALESCE(i.taxability, 'taxable') AS taxability,
         i.reverse_charge, i.itc_eligibility, i.cess_rate::text, i.status, i.item_type,
         i.vendor, i.preferred_supplier_id, i.supplier_part_number,
         i.salesperson_id, i.sales_group_id, i.purchasing_group_id,
         COALESCE(i.version, 1) AS version,
         COALESCE(i.attachments, '{}') AS attachments,
         i.invoice_template, i.tags, i.media, i.barcode, i.mpn, i.brand,
         i.country_of_origin, i.valuation_method,
         i.income_account_id, i.expense_account_id, i.asset_account_id,
         i.allow_negative_stock, i.sell_out_of_stock,
         i.min_sales_qty::text, i.max_sales_qty::text,
         i.sales_description, i.purchase_description, i.lead_time_days,
         i.default_sales_unit, i.default_purchase_unit, i.custom_fields, i.notes,
         i.opening_po_id::text, i.opening_grn_id::text,
         i.default_cost_centre_id::text, i.default_profit_centre_id::text,
         (COALESCE(vsl.line_count, 0) + COALESCE(sm.non_opening_movements, 0))::int AS usage_count
  FROM stock_item i
    LEFT JOIN unit u ON u.id = i.unit_id
    LEFT JOIN stock_group sg ON sg.id = i.stock_group_id
    LEFT JOIN stock_category sc ON sc.id = i.stock_category_id
    LEFT JOIN sm_agg sm ON sm.company_id = i.company_id AND sm.stock_item_id = i.id
    LEFT JOIN vsl_agg vsl ON vsl.company_id = i.company_id AND vsl.stock_item_id = i.id
`;

function mapItem(row: ItemSqlRow): StockItemRow {
  return {
    id: row.id,
    name: row.name,
    alias: row.alias,
    description: row.description,
    stockGroupId: row.stock_group_id,
    stockGroupName: row.stock_group_name,
    stockCategoryId: row.stock_category_id,
    stockCategoryName: row.stock_category_name,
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
    minimumOrderQty: (row.minimum_order_qty as Quantity | null) ?? null,
    openingQuantity: (row.opening_quantity ?? "0.0000") as Quantity,
    openingRate: (row.opening_rate ?? "0.00") as Money,
    openingValue: (row.opening_value ?? "0.00") as Money,
    currentStock: (row.current_stock ?? "0.0000") as Quantity,
    stockValue: (row.stock_value ?? "0.00") as Money,
    isBatchWise: Boolean(row.is_batch_wise),
    isSerialWise: Boolean(row.is_serial_wise),
    isActive: row.is_active,
    gstRate: row.gst_rate,
    gstSupplyType: row.gst_supply_type,
    taxInclusive: row.tax_inclusive,
    isNonGst: row.is_non_gst,
    isNilRated: row.is_nil_rated,
    isExempt: row.is_exempt,
    taxability: (row.taxability as Taxability) ?? "taxable",
    reverseCharge: row.reverse_charge,
    itcEligibility: row.itc_eligibility,
    cessRate: row.cess_rate,
    status: row.status,
    itemType: row.item_type,
    vendor: row.vendor,
    preferredSupplierId: row.preferred_supplier_id,
    supplierPartNumber: row.supplier_part_number,
    salespersonId: row.salesperson_id,
    salesGroupId: row.sales_group_id,
    purchasingGroupId: row.purchasing_group_id,
    version: Number(row.version ?? 1),
    attachments: row.attachments ?? [],
    invoiceTemplate: row.invoice_template,
    tags: row.tags ?? [],
    media: row.media ?? [],
    barcode: row.barcode,
    mpn: row.mpn,
    brand: row.brand,
    countryOfOrigin: row.country_of_origin,
    valuationMethod: row.valuation_method ?? "weighted_average",
    incomeAccountId: row.income_account_id,
    expenseAccountId: row.expense_account_id,
    assetAccountId: row.asset_account_id,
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
    openingPoId: row.opening_po_id,
    openingGrnId: row.opening_grn_id,
    defaultCostCentreId: row.default_cost_centre_id,
    defaultProfitCentreId: row.default_profit_centre_id,
    usageCount: Number(row.usage_count ?? 0),
  };
}

export interface ListItemsOptions {
  search?: string;
  limit?: number;
  offset?: number;
}

export interface StockMasters {
  listItems(
    scope: ReportScope,
    searchOrOptions?: string | ListItemsOptions,
  ): Promise<StockItemRow[]>;
  searchItemsForPicker(
    scope: ReportScope,
    query?: string,
    limit?: number,
  ): Promise<StockItemRow[]>;
  getItem(
    scope: ReportScope,
    stockItemId: string,
  ): Promise<StockItemRow | null>;
  getItemOpeningBalances(
    scope: ReportScope,
    stockItemId: string,
  ): Promise<GodownOpeningBalanceRow[]>;
  createItem(scope: ReportScope, input: ItemInput): Promise<StockItemRow>;
  createItemWithMissingMasters(
    scope: ReportScope,
    input: {
      item: ItemInput;
      missingMasters: MissingMasterCreateInput[];
    },
  ): Promise<CreateItemWithMissingMastersResult>;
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
  bulkUpdateHsnGst(
    scope: ReportScope,
    input: {
      itemIds: string[];
      hsnSac?: string | null;
      gstRate?: string | null;
    },
  ): Promise<number>;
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
      uqc?: string | null;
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
    input: {
      symbol?: string | null;
      name?: string;
      uqc?: string | null;
      decimalPlaces?: number;
    },
  ): Promise<void>;
  deleteUnit(
    scope: ReportScope,
    unitId: string,
  ): Promise<{ blocked: true; reason: string } | { blocked: false }>;

  listGodowns(scope: ReportScope): Promise<GodownRow[]>;
  createGodown(
    scope: ReportScope,
    input: {
      name: string;
      parentName?: string | null;
      code?: string | null;
      address?: string | null;
      stateCode?: string | null;
    },
  ): Promise<GodownRow>;
  updateGodown(
    scope: ReportScope,
    godownId: string,
    input: {
      name?: string;
      parentName?: string | null;
      code?: string | null;
      address?: string | null;
      stateCode?: string | null;
    },
  ): Promise<GodownRow>;
  deleteGodown(
    scope: ReportScope,
    godownId: string,
  ): Promise<{ blocked: true; reason: string } | { blocked: false }>;

  listStockGroups(scope: ReportScope): Promise<StockGroupRow[]>;
  createStockGroup(
    scope: ReportScope,
    input: {
      name: string;
      parentId?: string | null;
      alias?: string | null;
      defaultCostCentreId?: string | null;
      defaultProfitCentreId?: string | null;
    },
  ): Promise<StockGroupRow>;
  updateStockGroup(
    scope: ReportScope,
    groupId: string,
    input: {
      name?: string;
      parentId?: string | null;
      alias?: string | null;
      defaultCostCentreId?: string | null;
      defaultProfitCentreId?: string | null;
    },
  ): Promise<StockGroupRow>;
  deleteStockGroup(
    scope: ReportScope,
    groupId: string,
  ): Promise<{ blocked: true; reason: string } | { blocked: false }>;

  listStockCategories(scope: ReportScope): Promise<StockCategoryRow[]>;
  createStockCategory(
    scope: ReportScope,
    input: {
      name: string;
      parentName?: string | null;
      alias?: string | null;
    },
  ): Promise<StockCategoryRow>;
  updateStockCategory(
    scope: ReportScope,
    categoryId: string,
    input: {
      name?: string;
      parentName?: string | null;
      alias?: string | null;
    },
  ): Promise<StockCategoryRow>;
  deleteStockCategory(
    scope: ReportScope,
    categoryId: string,
  ): Promise<{ blocked: true; reason: string } | { blocked: false }>;

  listSuppliers(
    scope: ReportScope,
  ): Promise<Array<{ id: string; name: string }>>;
  listAccountsByNature(
    scope: ReportScope,
    nature: "income" | "expense" | "asset",
  ): Promise<Array<{ id: string; name: string; code: string | null }>>;
  listSalespersons(
    scope: ReportScope,
  ): Promise<Array<{ id: string; name: string }>>;

  saveDraft(
    scope: ReportScope,
    draftKey: string,
    payload: string,
  ): Promise<void>;
  getDraft(scope: ReportScope, draftKey: string): Promise<string | null>;
  clearDraft(scope: ReportScope, draftKey: string): Promise<void>;
  saveViewPreference(
    scope: ReportScope,
    mode: string,
    activeViews: string[],
  ): Promise<void>;
  getViewPreference(
    scope: ReportScope,
  ): Promise<{ mode: string; activeViews: string[] } | null>;
}

type UnitSqlRow = {
  id: string;
  name: string;
  symbol: string | null;
  uqc: string | null;
  is_simple: boolean;
  decimal_places: number;
  base_unit: string | null;
  additional_unit: string | null;
  conversion: string | null;
  usage_count: number;
};

function mapUnit(row: UnitSqlRow): UnitRow {
  return {
    id: row.id,
    name: row.name,
    symbol: row.symbol,
    uqc: row.uqc,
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
    if (!rows[0]) return null;
    const base = mapItem(rows[0]);

    // Load child tables: variants, BOM lines, suppliers
    const [variants, bomLines, suppliers] = await Promise.all([
      tx.execute<{
        id: string;
        title: string;
        option_values: string | Record<string, string>;
        sku: string | null;
        barcode: string | null;
        selling_price: string | null;
        buying_price: string | null;
        opening_quantity: string;
        is_active: boolean;
      }>(sql`
        SELECT id, title, option_values, sku, barcode,
               selling_price::text, buying_price::text, opening_quantity::text, is_active
        FROM item_variant
        WHERE company_id = ${companyId}::uuid AND stock_item_id = ${stockItemId}::uuid
        ORDER BY created_at ASC
      `),
      tx.execute<{
        id: string;
        component_item_id: string;
        component_item_name: string | null;
        quantity: string;
        scrap_percent: string;
        unit_name: string | null;
        notes: string | null;
      }>(sql`
        SELECT b.id, b.component_item_id, si.name AS component_item_name,
               b.quantity::text, b.scrap_percent::text, b.unit_name, b.notes
        FROM item_bom_line b
        LEFT JOIN stock_item si ON si.id = b.component_item_id
        WHERE b.company_id = ${companyId}::uuid AND b.parent_item_id = ${stockItemId}::uuid
        ORDER BY b.created_at ASC
      `),
      tx.execute<{
        id: string;
        supplier_party_id: string;
        supplier_name: string | null;
        supplier_part_number: string | null;
        lead_time_days: number | null;
        purchase_cost: string | null;
        is_preferred: boolean;
      }>(sql`
        SELECT s.id, s.supplier_party_id, a.name AS supplier_name,
               s.supplier_part_number, s.lead_time_days, s.purchase_cost::text, s.is_preferred
        FROM item_supplier s
        LEFT JOIN account a ON a.id = s.supplier_party_id
        WHERE s.company_id = ${companyId}::uuid AND s.stock_item_id = ${stockItemId}::uuid
        ORDER BY s.is_preferred DESC, s.created_at ASC
      `),
    ]);

    base.variants = variants.map((v) => ({
      id: v.id,
      title: v.title,
      optionValues:
        typeof v.option_values === "string"
          ? JSON.parse(v.option_values)
          : (v.option_values ?? {}),
      sku: v.sku,
      barcode: v.barcode,
      sellingPrice: v.selling_price,
      buyingPrice: v.buying_price,
      openingQuantity: v.opening_quantity,
      isActive: v.is_active,
    }));

    base.bomComponents = bomLines.map((b) => ({
      id: b.id,
      componentItemId: b.component_item_id,
      componentItemName: b.component_item_name ?? undefined,
      quantity: b.quantity,
      scrapPercent: b.scrap_percent,
      unitName: b.unit_name,
      notes: b.notes,
    }));

    base.suppliers = suppliers.map((s) => ({
      id: s.id,
      supplierPartyId: s.supplier_party_id,
      supplierName: s.supplier_name ?? undefined,
      supplierPartNumber: s.supplier_part_number,
      leadTimeDays: s.lead_time_days ?? undefined,
      purchaseCost: s.purchase_cost,
      isPreferred: s.is_preferred,
    }));

    return base;
  }

  async function insertItemInTx(
    tx: Tx,
    scope: ReportScope,
    input: ItemInput,
    qty: Decimal,
    rate: Decimal,
  ): Promise<string> {
    const name = input.name.trim();
    const openingValue = openingFrom(qty, rate);
    const group = input.stockGroupId
      ? await tx.execute<{ name: string }>(sql`
          SELECT name FROM stock_group
          WHERE company_id = ${scope.companyId}::uuid
            AND id = ${input.stockGroupId}::uuid
          LIMIT 1
        `)
      : [];
    const category = input.stockCategoryId
      ? await tx.execute<{ name: string }>(sql`
          SELECT name FROM stock_category
          WHERE company_id = ${scope.companyId}::uuid
            AND id = ${input.stockCategoryId}::uuid
          LIMIT 1
        `)
      : [];

    const existingItems = await tx.execute<{
      id: string;
      name: string;
    }>(sql`
      SELECT id, name FROM stock_item WHERE company_id = ${scope.companyId}::uuid
    `);
    const dup = checkDuplicateName(name, existingItems);
    if (dup.exact) {
      throw new Error(
        `An item named "${dup.exact.name}" already exists in your catalog.`,
      );
    }
    const alias = await reserveItemAlias(tx, scope.companyId, input.alias);
    const rows = await tx.execute<{ id: string }>(sql`
      INSERT INTO stock_item (
        company_id, name, alias, description,
        stock_group_id, stock_group_name,
        stock_category_id, stock_category_name,
        unit_id, base_unit, alt_unit, alt_conversion,
        hsn_sac, mrp, reorder_level, minimum_order_qty,
        opening_quantity, opening_rate, opening_value,
        standard_cost, standard_selling_price, is_active,
        gst_rate, gst_supply_type, tax_inclusive,
        is_non_gst, is_nil_rated, is_exempt, taxability,
        reverse_charge, itc_eligibility, cess_rate, status, item_type,
        vendor, preferred_supplier_id, supplier_part_number,
        salesperson_id, sales_group_id, purchasing_group_id,
        version, attachments,
        invoice_template, tags, media, barcode, mpn, brand, country_of_origin,
        valuation_method, income_account_id, expense_account_id, asset_account_id,
        allow_negative_stock, sell_out_of_stock,
        is_batch_wise, is_serial_wise,
        min_sales_qty, max_sales_qty,
        sales_description, purchase_description,
        lead_time_days, default_sales_unit, default_purchase_unit,
        custom_fields, notes, opening_po_id, opening_grn_id,
        default_cost_centre_id, default_profit_centre_id
      )
      VALUES (
        ${scope.companyId}::uuid, ${name}, ${alias}, ${input.description ?? null},
        ${input.stockGroupId ? sql`${input.stockGroupId}::uuid` : sql`NULL`},
        ${group[0]?.name ?? null},
        ${input.stockCategoryId ? sql`${input.stockCategoryId}::uuid` : sql`NULL`},
        ${category[0]?.name ?? null},
        ${input.unitId ? sql`${input.unitId}::uuid` : sql`NULL`},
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
        ${input.minimumOrderQty ? sql`${input.minimumOrderQty}::numeric` : sql`NULL`},
        ${qty.toFixed(4)}::numeric, ${rate.toFixed(2)}::numeric,
        ${openingValue}::numeric,
        ${input.buyingPrice ? sql`${input.buyingPrice}::numeric` : sql`NULL`},
        ${input.sellingPrice ? sql`${input.sellingPrice}::numeric` : sql`NULL`},
        true,
        ${input.gstRate ? sql`${input.gstRate}::numeric` : sql`NULL`},
        ${input.gstSupplyType ?? (input.itemType === "service" ? "services" : "goods")},
        ${input.taxInclusive ?? false},
        ${input.isNonGst ?? false},
        ${input.isNilRated ?? false},
        ${input.isExempt ?? false},
        ${input.taxability ?? "taxable"},
        ${input.reverseCharge ?? false},
        ${input.itcEligibility ?? "eligible"},
        ${input.cessRate ? sql`${input.cessRate}::numeric` : sql`0.00`},
        ${input.status ?? "active"},
        ${input.itemType ?? "stock"},
        ${input.vendor ?? null},
        ${input.preferredSupplierId ? sql`${input.preferredSupplierId}::uuid` : sql`NULL`},
        ${input.supplierPartNumber ?? null},
        ${input.salespersonId ? sql`${input.salespersonId}::uuid` : sql`NULL`},
        ${input.salesGroupId ? sql`${input.salesGroupId}::uuid` : sql`NULL`},
        ${input.purchasingGroupId ? sql`${input.purchasingGroupId}::uuid` : sql`NULL`},
        1,
        ${toPgArray(input.attachments)},
        ${input.invoiceTemplate ?? "standard"},
        ${toPgArray(input.tags)},
        ${toPgArray(input.media)},
        ${input.barcode ?? null},
        ${input.mpn ?? null},
        ${input.brand ?? null},
        ${input.countryOfOrigin ?? null},
        ${input.valuationMethod ?? "weighted_average"},
        ${input.incomeAccountId ? sql`${input.incomeAccountId}::uuid` : sql`NULL`},
        ${input.expenseAccountId ? sql`${input.expenseAccountId}::uuid` : sql`NULL`},
        ${input.assetAccountId ? sql`${input.assetAccountId}::uuid` : sql`NULL`},
        ${input.allowNegativeStock ?? false},
        ${input.sellOutOfStock ?? false},
        ${input.isBatchWise ?? false},
        ${input.isSerialWise ?? false},
        ${input.minSalesQty ? sql`${input.minSalesQty}::numeric` : sql`NULL`},
        ${input.maxSalesQty ? sql`${input.maxSalesQty}::numeric` : sql`NULL`},
        ${input.salesDescription ?? null},
        ${input.purchaseDescription ?? null},
        ${input.leadTimeDays ?? null},
        ${input.defaultSalesUnit ?? null},
        ${input.defaultPurchaseUnit ?? null},
        ${input.customFields ?? null},
        ${input.notes ?? null},
        ${input.openingPoId ? sql`${input.openingPoId}::uuid` : sql`NULL`},
        ${input.openingGrnId ? sql`${input.openingGrnId}::uuid` : sql`NULL`},
        ${input.defaultCostCentreId ? sql`${input.defaultCostCentreId}::uuid` : sql`NULL`},
        ${input.defaultProfitCentreId ? sql`${input.defaultProfitCentreId}::uuid` : sql`NULL`}
      )
      RETURNING id
    `);
    const id = one(rows, "The item").id;

    if (input.variants && input.variants.length > 0) {
      for (const v of input.variants) {
        await tx.execute(sql`
          INSERT INTO item_variant (
            company_id, stock_item_id, title, option_values,
            sku, barcode, selling_price, buying_price, opening_quantity, is_active
          ) VALUES (
            ${scope.companyId}::uuid, ${id}::uuid, ${v.title}, ${JSON.stringify(v.optionValues)},
            ${v.sku ?? null}, ${v.barcode ?? null},
            ${v.sellingPrice ? sql`${v.sellingPrice}::numeric` : sql`NULL`},
            ${v.buyingPrice ? sql`${v.buyingPrice}::numeric` : sql`NULL`},
            ${v.openingQuantity ? sql`${v.openingQuantity}::numeric` : sql`0.0000`},
            ${v.isActive ?? true}
          )
        `);
      }
    }

    if (input.bomComponents && input.bomComponents.length > 0) {
      for (const b of input.bomComponents) {
        if (b.componentItemId === id) {
          throw new Error(
            "A Bill of Materials cannot reference the parent item itself as a component.",
          );
        }
        await tx.execute(sql`
          INSERT INTO item_bom_line (
            company_id, parent_item_id, component_item_id,
            quantity, scrap_percent, unit_name, notes
          ) VALUES (
            ${scope.companyId}::uuid, ${id}::uuid, ${b.componentItemId}::uuid,
            ${b.quantity}::numeric,
            ${b.scrapPercent ? sql`${b.scrapPercent}::numeric` : sql`0.00`},
            ${b.unitName ?? null}, ${b.notes ?? null}
          )
        `);
      }
    }

    if (input.suppliers && input.suppliers.length > 0) {
      for (const s of input.suppliers) {
        await tx.execute(sql`
          INSERT INTO item_supplier (
            company_id, stock_item_id, supplier_party_id,
            supplier_part_number, lead_time_days, purchase_cost, is_preferred
          ) VALUES (
            ${scope.companyId}::uuid, ${id}::uuid, ${s.supplierPartyId}::uuid,
            ${s.supplierPartNumber ?? null}, ${s.leadTimeDays ?? null},
            ${s.purchaseCost ? sql`${s.purchaseCost}::numeric` : sql`NULL`},
            ${s.isPreferred ?? false}
          )
        `);
      }
    }

    await writeAudit(tx, scope, {
      action: "create",
      entityType: "stock_item",
      entityId: id,
      changes: { after: { name, openingQuantity: qty.toFixed(4) } },
    });
    return id;
  }

  return {
    async listItems(scope, searchOrOptions) {
      const opts: ListItemsOptions =
        typeof searchOrOptions === "string"
          ? { search: searchOrOptions }
          : (searchOrOptions ?? {});
      const search = opts.search?.trim();
      const limitClause =
        typeof opts.limit === "number" && opts.limit > 0
          ? sql`LIMIT ${Math.min(opts.limit, 5000)}`
          : sql``;
      const offsetClause =
        typeof opts.offset === "number" && opts.offset > 0
          ? sql`OFFSET ${opts.offset}`
          : sql``;
      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<ItemSqlRow>(sql`${ITEM_SELECT}
            WHERE i.company_id = ${scope.companyId}::uuid
              ${
                search
                  ? sql`AND (LOWER(i.name) LIKE ${`%${search.toLowerCase()}%`} OR LOWER(COALESCE(i.alias, '')) LIKE ${`%${search.toLowerCase()}%`})`
                  : sql``
              }
            ORDER BY i.name
            ${limitClause}
            ${offsetClause}
          `),
      );
      return rows.map(mapItem);
    },

    async searchItemsForPicker(scope, query, limit = 50) {
      return this.listItems(scope, {
        search: query,
        limit: Math.max(1, Math.min(limit, 200)),
      });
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

      const created = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) => insertItemInTx(tx, scope, input, qty, rate),
      );

      const openingRows: GodownOpeningBalanceInput[] =
        input.openingBalances && input.openingBalances.length > 0
          ? input.openingBalances
          : qty.gt(0)
            ? [
                {
                  godownId: input.godownId ?? null,
                  quantity: qty.toFixed(4),
                  rate: rate.toFixed(2),
                },
              ]
            : [];

      if (openingRows.length > 0) {
        await syncOpeningStockByGodown(scope, {
          stockItemId: created,
          itemLabel: name,
          defaultRate: rate.toFixed(2),
          date: input.openingDate ?? scope.period.from,
          rows: openingRows,
          purchaseOrderId: input.openingPoId ?? null,
          grnId: input.openingGrnId ?? null,
        });
      }
      void postOpeningStock;
      const saved = await this.getItem(scope, created);
      if (!saved) throw new Error("The item could not be read back.");
      return saved;
    },

    async createItemWithMissingMasters(scope, params) {
      const { item: rawItem, missingMasters } = params;
      const name = rawItem.name.trim();
      if (!name) throw new Error("Give the item a name.");
      const qty = new Decimal(rawItem.openingQuantity ?? "0");
      const rate = new Decimal(rawItem.openingRate ?? "0");
      if (qty.lt(0) || rate.lt(0)) {
        throw new Error("Opening stock cannot be negative.");
      }

      const txResult = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const createdUnits: UnitRow[] = [];
          const createdGroups: StockGroupRow[] = [];
          const createdGodowns: GodownRow[] = [];
          let resolvedItem: ItemInput = { ...rawItem };

          for (const candidate of missingMasters) {
            if (candidate.kind === "unit" && !resolvedItem.unitId) {
              const uName = candidate.name.trim();
              if (!uName) continue;
              const uSymbol = candidate.symbol?.trim() || uName;
              const rawUqc = candidate.uqc?.trim().toUpperCase() || null;
              if (rawUqc && !/^[A-Z]{3}$/.test(rawUqc)) {
                throw new Error(
                  "GST UQC must be a 3-letter GST code (e.g. NOS, KGS).",
                );
              }
              const dp = candidate.decimalPlaces ?? 0;
              if (dp < 0 || dp > 4) {
                throw new Error("Decimal places must be between 0 and 4.");
              }
              const existingUnit = await tx.execute<UnitRow>(sql`
                SELECT id, name, symbol, uqc, is_simple AS "isSimple",
                       decimal_places AS "decimalPlaces", base_unit AS "baseUnit",
                       additional_unit AS "additionalUnit", conversion::text,
                       0 AS "usageCount"
                FROM unit
                WHERE company_id = ${scope.companyId}::uuid
                  AND (LOWER(btrim(name)) = LOWER(${uName})
                    OR (${rawUqc ? sql`UPPER(COALESCE(uqc, '')) = ${rawUqc}` : sql`FALSE`}))
                LIMIT 1
              `);
              if (existingUnit[0]) {
                resolvedItem = { ...resolvedItem, unitId: existingUnit[0].id };
              } else {
                const insertedUnit = await tx.execute<UnitRow>(sql`
                  INSERT INTO unit (
                    company_id, name, symbol, uqc, is_simple, decimal_places
                  )
                  VALUES (
                    ${scope.companyId}::uuid, ${uName}, ${uSymbol}, ${rawUqc}, true, ${dp}
                  )
                  RETURNING id, name, symbol, uqc, is_simple AS "isSimple",
                            decimal_places AS "decimalPlaces", base_unit AS "baseUnit",
                            additional_unit AS "additionalUnit", conversion::text,
                            0 AS "usageCount"
                `);
                const unitRow = one(insertedUnit, "The unit");
                await writeAudit(tx, scope, {
                  action: "create",
                  entityType: "unit",
                  entityId: unitRow.id,
                  changes: { after: { name: uName, symbol: uSymbol, uqc: rawUqc } },
                });
                createdUnits.push(unitRow);
                resolvedItem = { ...resolvedItem, unitId: unitRow.id };
              }
            } else if (
              candidate.kind === "stock_group" &&
              !resolvedItem.stockGroupId
            ) {
              const gName = candidate.name.trim();
              if (!gName) continue;
              let parentId: string | null = null;
              let parentName: string | null = null;
              if (candidate.parentName?.trim()) {
                const pName = candidate.parentName.trim();
                const existingParent = await tx.execute<StockGroupRow>(sql`
                  SELECT id, name, parent_id AS "parentId", parent_name AS "parentName",
                         alias, COALESCE(is_primary, false) AS "isPrimary",
                         default_cost_centre_id::text AS "defaultCostCentreId",
                         default_profit_centre_id::text AS "defaultProfitCentreId",
                         0 AS "itemCount"
                  FROM stock_group
                  WHERE company_id = ${scope.companyId}::uuid
                    AND LOWER(btrim(name)) = LOWER(${pName})
                  LIMIT 1
                `);
                if (existingParent[0]) {
                  parentId = existingParent[0].id;
                  parentName = existingParent[0].name;
                } else {
                  const insertedParent = await tx.execute<StockGroupRow>(sql`
                    INSERT INTO stock_group (company_id, name, parent_id, parent_name)
                    VALUES (${scope.companyId}::uuid, ${pName}, NULL, NULL)
                    RETURNING id, name, parent_id AS "parentId", parent_name AS "parentName",
                              alias, false AS "isPrimary",
                              default_cost_centre_id::text AS "defaultCostCentreId",
                              default_profit_centre_id::text AS "defaultProfitCentreId",
                              0 AS "itemCount"
                  `);
                  const pRow = one(insertedParent, "Parent stock group");
                  await writeAudit(tx, scope, {
                    action: "create",
                    entityType: "stock_group",
                    entityId: pRow.id,
                    changes: { after: { name: pName } },
                  });
                  createdGroups.push(pRow);
                  parentId = pRow.id;
                  parentName = pRow.name;
                }
              }

              const existingGroup = await tx.execute<StockGroupRow>(sql`
                SELECT id, name, parent_id AS "parentId", parent_name AS "parentName",
                       alias, COALESCE(is_primary, false) AS "isPrimary",
                       default_cost_centre_id::text AS "defaultCostCentreId",
                       default_profit_centre_id::text AS "defaultProfitCentreId",
                       0 AS "itemCount"
                FROM stock_group
                WHERE company_id = ${scope.companyId}::uuid
                  AND LOWER(btrim(name)) = LOWER(${gName})
                LIMIT 1
              `);
              if (existingGroup[0]) {
                resolvedItem = {
                  ...resolvedItem,
                  stockGroupId: existingGroup[0].id,
                };
              } else {
                const insertedGroup = await tx.execute<StockGroupRow>(sql`
                  INSERT INTO stock_group (company_id, name, parent_id, parent_name)
                  VALUES (
                    ${scope.companyId}::uuid, ${gName},
                    ${parentId ? sql`${parentId}::uuid` : sql`NULL`},
                    ${parentName}
                  )
                  RETURNING id, name, parent_id AS "parentId", parent_name AS "parentName",
                            alias, false AS "isPrimary",
                            default_cost_centre_id::text AS "defaultCostCentreId",
                            default_profit_centre_id::text AS "defaultProfitCentreId",
                            0 AS "itemCount"
                `);
                const gRow = one(insertedGroup, "Stock group");
                await writeAudit(tx, scope, {
                  action: "create",
                  entityType: "stock_group",
                  entityId: gRow.id,
                  changes: { after: { name: gName, parentId, parentName } },
                });
                createdGroups.push(gRow);
                resolvedItem = { ...resolvedItem, stockGroupId: gRow.id };
              }
            } else if (candidate.kind === "godown" && !resolvedItem.godownId) {
              const gdName = candidate.name.trim();
              if (!gdName) continue;
              const existingGd = await tx.execute<GodownRow>(sql`
                SELECT id, name, code, address, state_code AS "stateCode",
                       parent_name AS "parentName", 0 AS "usageCount"
                FROM godown
                WHERE company_id = ${scope.companyId}::uuid
                  AND LOWER(btrim(name)) = LOWER(${gdName})
                LIMIT 1
              `);
              if (existingGd[0]) {
                resolvedItem = { ...resolvedItem, godownId: existingGd[0].id };
              } else {
                const insertedGd = await tx.execute<GodownRow>(sql`
                  INSERT INTO godown (company_id, name)
                  VALUES (${scope.companyId}::uuid, ${gdName})
                  RETURNING id, name, code, address, state_code AS "stateCode",
                            parent_name AS "parentName", 0 AS "usageCount"
                `);
                const gdRow = one(insertedGd, "Godown");
                await writeAudit(tx, scope, {
                  action: "create",
                  entityType: "godown",
                  entityId: gdRow.id,
                  changes: { after: { name: gdName } },
                });
                createdGodowns.push(gdRow);
                resolvedItem = { ...resolvedItem, godownId: gdRow.id };
              }
            }
          }

          const createdId = await insertItemInTx(
            tx,
            scope,
            resolvedItem,
            qty,
            rate,
          );
          return {
            createdId,
            resolvedItem,
            createdUnits,
            createdGroups,
            createdGodowns,
          };
        },
      );

      const openingRows: GodownOpeningBalanceInput[] =
        txResult.resolvedItem.openingBalances &&
        txResult.resolvedItem.openingBalances.length > 0
          ? txResult.resolvedItem.openingBalances
          : qty.gt(0)
            ? [
                {
                  godownId: txResult.resolvedItem.godownId ?? null,
                  quantity: qty.toFixed(4),
                  rate: rate.toFixed(2),
                },
              ]
            : [];

      if (openingRows.length > 0) {
        await syncOpeningStockByGodown(scope, {
          stockItemId: txResult.createdId,
          itemLabel: name,
          defaultRate: rate.toFixed(2),
          date: rawItem.openingDate ?? scope.period.from,
          rows: openingRows,
          purchaseOrderId: rawItem.openingPoId ?? null,
          grnId: rawItem.openingGrnId ?? null,
        });
      }

      const saved = await this.getItem(scope, txResult.createdId);
      if (!saved) throw new Error("The item could not be read back.");
      return {
        item: saved,
        createdUnits: txResult.createdUnits,
        createdGroups: txResult.createdGroups,
        createdGodowns: txResult.createdGodowns,
      };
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
      const category = input.stockCategoryId
        ? await withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
            tx.execute<{ name: string }>(sql`
              SELECT name FROM stock_category
              WHERE company_id = ${scope.companyId}::uuid
                AND id = ${input.stockCategoryId}::uuid
              LIMIT 1
            `),
          )
        : [];

      await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const alias = await reserveItemAlias(
            tx,
            scope.companyId,
            input.alias,
            stockItemId,
          );
          const versionCondition =
            input.version !== undefined
              ? sql`AND version = ${input.version}`
              : sql``;

          const updateRes = await tx.execute<{
            id: string;
            version: number;
          }>(sql`
          UPDATE stock_item SET
            name = ${name},
            alias = ${alias},
            description = ${input.description ?? null},
            stock_group_id = ${
              input.stockGroupId ? sql`${input.stockGroupId}::uuid` : sql`NULL`
            },
            stock_group_name = ${group[0]?.name ?? null},
            stock_category_id = ${
              input.stockCategoryId
                ? sql`${input.stockCategoryId}::uuid`
                : sql`NULL`
            },
            stock_category_name = ${category[0]?.name ?? null},
            unit_id = ${input.unitId ? sql`${input.unitId}::uuid` : sql`NULL`},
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
            minimum_order_qty = ${
              input.minimumOrderQty
                ? sql`${input.minimumOrderQty}::numeric`
                : sql`NULL`
            },
            standard_cost = ${
              input.buyingPrice ? sql`${input.buyingPrice}::numeric` : sql`NULL`
            },
            standard_selling_price = ${
              input.sellingPrice
                ? sql`${input.sellingPrice}::numeric`
                : sql`NULL`
            },
            gst_rate = ${input.gstRate ? sql`${input.gstRate}::numeric` : sql`NULL`},
            gst_supply_type = ${input.gstSupplyType ?? (input.itemType === "service" ? "services" : "goods")},
            tax_inclusive = ${input.taxInclusive ?? false},
            is_non_gst = ${input.isNonGst ?? false},
            is_nil_rated = ${input.isNilRated ?? false},
            is_exempt = ${input.isExempt ?? false},
            taxability = ${input.taxability ?? "taxable"},
            reverse_charge = ${input.reverseCharge ?? false},
            itc_eligibility = ${input.itcEligibility ?? "eligible"},
            cess_rate = ${input.cessRate ? sql`${input.cessRate}::numeric` : sql`0.00`},
            status = ${input.status ?? "active"},
            item_type = ${input.itemType ?? "stock"},
            vendor = ${input.vendor ?? null},
            preferred_supplier_id = ${input.preferredSupplierId ? sql`${input.preferredSupplierId}::uuid` : sql`NULL`},
            supplier_part_number = ${input.supplierPartNumber ?? null},
            salesperson_id = ${input.salespersonId ? sql`${input.salespersonId}::uuid` : sql`NULL`},
            sales_group_id = ${input.salesGroupId ? sql`${input.salesGroupId}::uuid` : sql`NULL`},
            purchasing_group_id = ${input.purchasingGroupId ? sql`${input.purchasingGroupId}::uuid` : sql`NULL`},
            version = version + 1,
            attachments = ${toPgArray(input.attachments)},
            invoice_template = ${input.invoiceTemplate ?? "standard"},
            tags = ${toPgArray(input.tags)},
            media = ${toPgArray(input.media)},
            barcode = ${input.barcode ?? null},
            mpn = ${input.mpn ?? null},
            brand = ${input.brand ?? null},
            country_of_origin = ${input.countryOfOrigin ?? null},
            valuation_method = ${input.valuationMethod ?? "weighted_average"},
            income_account_id = ${input.incomeAccountId ? sql`${input.incomeAccountId}::uuid` : sql`NULL`},
            expense_account_id = ${input.expenseAccountId ? sql`${input.expenseAccountId}::uuid` : sql`NULL`},
            asset_account_id = ${input.assetAccountId ? sql`${input.assetAccountId}::uuid` : sql`NULL`},
            allow_negative_stock = ${input.allowNegativeStock ?? false},
            sell_out_of_stock = ${input.sellOutOfStock ?? false},
            is_batch_wise = ${input.isBatchWise ?? false},
            is_serial_wise = ${input.isSerialWise ?? false},
            min_sales_qty = ${input.minSalesQty ? sql`${input.minSalesQty}::numeric` : sql`NULL`},
            max_sales_qty = ${input.maxSalesQty ? sql`${input.maxSalesQty}::numeric` : sql`NULL`},
            sales_description = ${input.salesDescription ?? null},
            purchase_description = ${input.purchaseDescription ?? null},
            lead_time_days = ${input.leadTimeDays ?? null},
            default_sales_unit = ${input.defaultSalesUnit ?? null},
            default_purchase_unit = ${input.defaultPurchaseUnit ?? null},
            custom_fields = ${input.customFields ?? null},
            notes = ${input.notes ?? null},
            opening_po_id = ${input.openingPoId ? sql`${input.openingPoId}::uuid` : sql`NULL`},
            opening_grn_id = ${input.openingGrnId ? sql`${input.openingGrnId}::uuid` : sql`NULL`},
            default_cost_centre_id = ${input.defaultCostCentreId !== undefined ? (input.defaultCostCentreId ? sql`${input.defaultCostCentreId}::uuid` : sql`NULL`) : sql`default_cost_centre_id`},
            default_profit_centre_id = ${input.defaultProfitCentreId !== undefined ? (input.defaultProfitCentreId ? sql`${input.defaultProfitCentreId}::uuid` : sql`NULL`) : sql`default_profit_centre_id`},
            updated_at = NOW()
          WHERE company_id = ${scope.companyId}::uuid
            AND id = ${stockItemId}::uuid
            ${versionCondition}
          RETURNING id, version
        `);
          if (updateRes.length === 0) {
            throw new Error(
              "STALE_DATA: This item was modified by another user or session. Please reload.",
            );
          }

          // Child rows: sync variants if provided
          if (input.variants !== undefined) {
            await tx.execute(sql`
            DELETE FROM item_variant
            WHERE company_id = ${scope.companyId}::uuid AND stock_item_id = ${stockItemId}::uuid
          `);
            for (const v of input.variants) {
              await tx.execute(sql`
              INSERT INTO item_variant (
                company_id, stock_item_id, title, option_values,
                sku, barcode, selling_price, buying_price, opening_quantity, is_active
              ) VALUES (
                ${scope.companyId}::uuid, ${stockItemId}::uuid, ${v.title}, ${JSON.stringify(v.optionValues)},
                ${v.sku ?? null}, ${v.barcode ?? null},
                ${v.sellingPrice ? sql`${v.sellingPrice}::numeric` : sql`NULL`},
                ${v.buyingPrice ? sql`${v.buyingPrice}::numeric` : sql`NULL`},
                ${v.openingQuantity ? sql`${v.openingQuantity}::numeric` : sql`0.0000`},
                ${v.isActive ?? true}
              )
            `);
            }
          }

          // Child rows: sync BOM components if provided
          if (input.bomComponents !== undefined) {
            for (const b of input.bomComponents) {
              if (b.componentItemId === stockItemId) {
                throw new Error(
                  "A Bill of Materials cannot reference the parent item itself as a component.",
                );
              }
            }
            await tx.execute(sql`
            DELETE FROM item_bom_line
            WHERE company_id = ${scope.companyId}::uuid AND parent_item_id = ${stockItemId}::uuid
          `);
            for (const b of input.bomComponents) {
              await tx.execute(sql`
              INSERT INTO item_bom_line (
                company_id, parent_item_id, component_item_id,
                quantity, scrap_percent, unit_name, notes
              ) VALUES (
                ${scope.companyId}::uuid, ${stockItemId}::uuid, ${b.componentItemId}::uuid,
                ${b.quantity}::numeric,
                ${b.scrapPercent ? sql`${b.scrapPercent}::numeric` : sql`0.00`},
                ${b.unitName ?? null}, ${b.notes ?? null}
              )
            `);
            }
          }

          // Child rows: sync suppliers if provided
          if (input.suppliers !== undefined) {
            await tx.execute(sql`
            DELETE FROM item_supplier
            WHERE company_id = ${scope.companyId}::uuid AND stock_item_id = ${stockItemId}::uuid
          `);
            for (const s of input.suppliers) {
              await tx.execute(sql`
              INSERT INTO item_supplier (
                company_id, stock_item_id, supplier_party_id,
                supplier_part_number, lead_time_days, purchase_cost, is_preferred
              ) VALUES (
                ${scope.companyId}::uuid, ${stockItemId}::uuid, ${s.supplierPartyId}::uuid,
                ${s.supplierPartNumber ?? null}, ${s.leadTimeDays ?? null},
                ${s.purchaseCost ? sql`${s.purchaseCost}::numeric` : sql`NULL`},
                ${s.isPreferred ?? false}
              )
            `);
            }
          }

          await writeAudit(tx, scope, {
            action: "update",
            entityType: "stock_item",
            entityId: stockItemId,
            changes: {
              before: { name: current.name, group: current.stockGroupName },
              after: { name, group: group[0]?.name ?? null },
            },
          });
        },
      );
      if (input.openingBalances !== undefined) {
        const defaultRate = input.buyingPrice ?? current.buyingPrice ?? "0.00";
        await syncOpeningStockByGodown(scope, {
          stockItemId,
          itemLabel: name,
          defaultRate,
          date: input.openingDate ?? scope.period.from,
          rows: input.openingBalances,
        });
      }
      const saved = await this.getItem(scope, stockItemId);
      if (!saved) throw new Error("The item could not be read back.");
      return saved;
    },

    async getItemOpeningBalances(
      scope: ReportScope,
      stockItemId: string,
    ): Promise<GodownOpeningBalanceRow[]> {
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const rows = await tx.execute<{
            godown_id: string | null;
            godown_name: string | null;
            quantity: string;
            rate: string;
            value: string;
            occurred_on: string;
          }>(sql`
            SELECT m.godown_id::text, g.name AS godown_name,
                   m.quantity::text, m.rate::text, m.value::text,
                   m.occurred_on::text
            FROM stock_movement m
            LEFT JOIN godown g ON g.id = m.godown_id
            WHERE m.company_id = ${scope.companyId}::uuid
              AND m.stock_item_id = ${stockItemId}::uuid
              AND m.kind = 'opening'
            ORDER BY g.name ASC NULLS LAST, m.id ASC
          `);
          return rows.map((r) => ({
            godownId: r.godown_id,
            godownName: r.godown_name,
            quantity: r.quantity as Quantity,
            rate: r.rate,
            value: r.value as Money,
            occurredOn: r.occurred_on as IsoDate,
          }));
        },
      );
    },

    async setItemActive(scope, stockItemId, isActive) {
      await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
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
        },
      );
    },

    async bulkUpdateHsnGst(scope, input) {
      const uniqueIds = Array.from(
        new Set(input.itemIds.map((id) => id.trim()).filter(Boolean)),
      );
      if (uniqueIds.length === 0) return 0;
      const cleanHsn =
        input.hsnSac !== undefined ? input.hsnSac?.trim() || null : undefined;
      if (cleanHsn && !/^\d{4}(\d{2})?(\d{2})?$/.test(cleanHsn)) {
        throw new Error(
          "HSN/SAC code must be 4, 6, or 8 digits (only numeric digits).",
        );
      }
      const cleanRate =
        input.gstRate !== undefined &&
        input.gstRate !== null &&
        input.gstRate.trim() !== ""
          ? new Decimal(input.gstRate.trim()).toFixed(2)
          : input.gstRate === null
            ? null
            : undefined;
      if (cleanHsn === undefined && cleanRate === undefined) return 0;

      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          let updated = 0;
          for (const itemId of uniqueIds) {
            const res = await tx.execute<{ id: string }>(sql`
              UPDATE stock_item
              SET
                hsn_sac = ${cleanHsn === undefined ? sql`hsn_sac` : cleanHsn},
                gst_rate = ${
                  cleanRate === undefined
                    ? sql`gst_rate`
                    : cleanRate === null
                      ? sql`NULL`
                      : sql`${cleanRate}::numeric`
                },
                updated_at = NOW()
              WHERE company_id = ${scope.companyId}::uuid
                AND id = ${itemId}::uuid
              RETURNING id::text AS id
            `);
            if (res[0]) updated += 1;
          }
          await writeAudit(tx, scope, {
            action: "update",
            entityType: "stock_item",
            entityId: uniqueIds[0]!,
            changes: {
              bulkCount: updated,
              itemIds: uniqueIds,
              ...(cleanHsn !== undefined ? { hsnSac: cleanHsn } : {}),
              ...(cleanRate !== undefined ? { gstRate: cleanRate } : {}),
            },
          });
          return updated;
        },
      );
    },

    async deleteItem(scope, stockItemId) {
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [lockedItem] = await tx.execute<{
            id: string;
            name: string;
            opening_value: string | null;
          }>(sql`
            SELECT id::text, name, opening_value::text
            FROM stock_item
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${stockItemId}::uuid
            FOR UPDATE
          `);
          if (!lockedItem) return { blocked: false };

          const [usage] = await tx.execute<{
            vsl_count: number;
            move_count: number;
            bom_count: number;
            po_count: number;
            grn_count: number;
            qt_count: number;
            so_count: number;
            dn_count: number;
            pl_count: number;
          }>(sql`
            SELECT
              (SELECT COUNT(*) FROM voucher_stock_line WHERE company_id = ${scope.companyId}::uuid AND stock_item_id = ${stockItemId}::uuid)::int AS vsl_count,
              (SELECT COUNT(*) FROM stock_movement WHERE company_id = ${scope.companyId}::uuid AND stock_item_id = ${stockItemId}::uuid AND kind <> 'opening')::int AS move_count,
              (SELECT COUNT(*) FROM item_bom_line WHERE company_id = ${scope.companyId}::uuid AND component_item_id = ${stockItemId}::uuid)::int AS bom_count,
              (SELECT COUNT(*) FROM purchase_order_line WHERE company_id = ${scope.companyId}::uuid AND stock_item_id = ${stockItemId}::uuid)::int AS po_count,
              (SELECT COUNT(*) FROM grn_line WHERE company_id = ${scope.companyId}::uuid AND stock_item_id = ${stockItemId}::uuid)::int AS grn_count,
              (SELECT COUNT(*) FROM sales_quotation_line WHERE company_id = ${scope.companyId}::uuid AND stock_item_id = ${stockItemId}::uuid)::int AS qt_count,
              (SELECT COUNT(*) FROM sales_order_line WHERE company_id = ${scope.companyId}::uuid AND stock_item_id = ${stockItemId}::uuid)::int AS so_count,
              (SELECT COUNT(*) FROM delivery_note_line WHERE company_id = ${scope.companyId}::uuid AND stock_item_id = ${stockItemId}::uuid)::int AS dn_count,
              (SELECT COUNT(*) FROM price_list_line WHERE company_id = ${scope.companyId}::uuid AND stock_item_id = ${stockItemId}::uuid)::int AS pl_count
          `);
          if ((usage?.bom_count ?? 0) > 0) {
            return {
              blocked: true,
              reason:
                "This item is referenced in a Bill of Materials. Remove BOM links first or make it inactive.",
            };
          }
          if (
            (usage?.vsl_count ?? 0) > 0 ||
            (usage?.move_count ?? 0) > 0 ||
            (usage?.po_count ?? 0) > 0 ||
            (usage?.grn_count ?? 0) > 0 ||
            (usage?.qt_count ?? 0) > 0 ||
            (usage?.so_count ?? 0) > 0 ||
            (usage?.dn_count ?? 0) > 0 ||
            (usage?.pl_count ?? 0) > 0
          ) {
            return {
              blocked: true,
              reason:
                "This item is used in entries, orders, or price lists. Make it inactive instead.",
            };
          }

          if (
            lockedItem.opening_value &&
            new Decimal(lockedItem.opening_value).gt(0)
          ) {
            const vouchers = await tx.execute<{ id: string }>(sql`
              SELECT id FROM voucher
              WHERE company_id = ${scope.companyId}::uuid
                AND voucher_type = 'journal'
                AND status = 'posted'
                AND NOT is_cancelled
                AND narration IN (
                  ${`Opening stock - ${lockedItem.name}`},
                  ${`Opening stock — ${lockedItem.name}`}
                )
              LIMIT 1
            `);
            if (vouchers[0]?.id) {
              await reverseVoucher(
                tx,
                scope.companyId,
                scope.userId,
                vouchers[0].id,
                `Reversal on deleting item ${lockedItem.name}`,
              );
            }
          }

          await tx.execute(sql`
            DELETE FROM stock_movement WHERE company_id = ${scope.companyId}::uuid
              AND stock_item_id = ${stockItemId}::uuid
              AND kind = 'opening'
          `);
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
            changes: { before: { name: lockedItem.name } },
          });
          return { blocked: false };
        },
      );
    },

    async listUnits(scope) {
      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<UnitSqlRow>(sql`
            SELECT u.id, u.name, u.symbol, u.uqc, u.is_simple, u.decimal_places,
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
      const symbol = input.symbol?.trim() || name;
      const rawUqc = input.uqc?.trim().toUpperCase() || null;
      if (rawUqc && !/^[A-Z]{3}$/.test(rawUqc)) {
        throw new Error("GST UQC must be a 3-letter GST code (e.g. NOS, KGS).");
      }
      const dp = input.decimalPlaces ?? 0;
      if (dp < 0 || dp > 4)
        throw new Error("Decimal places must be between 0 and 4.");
      const isSimple = input.isSimple ?? true;
      const conversion = isSimple
        ? null
        : input.conversion
          ? new Decimal(input.conversion).toFixed(6)
          : null;

      const row = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const created = await tx.execute<UnitRow>(sql`
            INSERT INTO unit (
              company_id, name, symbol, uqc, is_simple, decimal_places,
              base_unit, additional_unit, conversion
            )
            VALUES (
              ${scope.companyId}::uuid, ${name}, ${symbol}, ${rawUqc},
              ${isSimple}, ${dp},
              ${isSimple ? null : (input.baseUnit ?? null)},
              ${isSimple ? null : (input.additionalUnit ?? null)},
              ${conversion ? sql`${conversion}::numeric` : sql`NULL`}
            )
            RETURNING id, name, symbol, uqc, is_simple AS "isSimple",
                      decimal_places AS "decimalPlaces", base_unit AS "baseUnit",
                      additional_unit AS "additionalUnit", conversion::text,
                      0 AS "usageCount"
          `);
          await writeAudit(tx, scope, {
            action: "create",
            entityType: "unit",
            entityId: one(created, "The unit").id,
            changes: { after: { name, symbol, uqc: rawUqc } },
          });
          return one(created, "The unit");
        },
      );
      return row;
    },

    async updateUnit(scope, unitId, input) {
      const nextUqc =
        input.uqc === undefined
          ? undefined
          : input.uqc?.trim().toUpperCase() || null;
      if (nextUqc && !/^[A-Z]{3}$/.test(nextUqc)) {
        throw new Error("GST UQC must be a 3-letter GST code (e.g. NOS, KGS).");
      }
      if (
        input.decimalPlaces !== undefined &&
        (input.decimalPlaces < 0 || input.decimalPlaces > 4)
      ) {
        throw new Error("Decimal places must be between 0 and 4.");
      }

      await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [lockedUnit] = await tx.execute<{
            id: string;
            name: string;
            decimal_places: number;
          }>(sql`
            SELECT id::text, name, decimal_places
            FROM unit
            WHERE company_id = ${scope.companyId}::uuid AND id = ${unitId}::uuid
            FOR UPDATE
          `);
          if (!lockedUnit) throw new Error("Unit not found.");

          const used = await tx.execute<{ count: number }>(sql`
            SELECT (SELECT COUNT(*) FROM stock_item WHERE company_id = ${scope.companyId}::uuid
                      AND unit_id = ${unitId}::uuid)::int AS count
          `);
          const isUsed = (used[0]?.count ?? 0) > 0;
          const nextName = input.name?.trim();
          if (isUsed && nextName && nextName !== lockedUnit.name) {
            /** CAS-007: a unit in use keeps its name; only symbol/UQC may change. */
            throw new Error(
              "Items already use this unit, so only its symbol or UQC can be changed.",
            );
          }

          await tx.execute(sql`
            UPDATE unit
            SET symbol = ${input.symbol !== undefined ? input.symbol?.trim() || null : sql`symbol`},
                name = ${nextName ? nextName : sql`name`},
                uqc = ${nextUqc !== undefined ? sql`${nextUqc}` : sql`uqc`},
                decimal_places = ${
                  input.decimalPlaces !== undefined && !isUsed
                    ? input.decimalPlaces
                    : sql`decimal_places`
                },
                updated_at = NOW()
            WHERE company_id = ${scope.companyId}::uuid AND id = ${unitId}::uuid
          `);
          await writeAudit(tx, scope, {
            action: "update",
            entityType: "unit",
            entityId: unitId,
            changes: { after: input },
          });
        },
      );
    },

    async deleteUnit(scope, unitId) {
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [lockedUnit] = await tx.execute<{ id: string; name: string }>(
            sql`
              SELECT id::text, name FROM unit
              WHERE company_id = ${scope.companyId}::uuid
                AND id = ${unitId}::uuid
              FOR UPDATE
            `,
          );
          if (!lockedUnit) return { blocked: false };

          const [usage] = await tx.execute<{
            items: number;
            movements: number;
          }>(sql`
            SELECT (SELECT COUNT(*) FROM stock_item
                     WHERE company_id = ${scope.companyId}::uuid
                       AND unit_id = ${unitId}::uuid)::int AS items,
                   (SELECT COUNT(*) FROM voucher_stock_line vsl
                     WHERE vsl.company_id = ${scope.companyId}::uuid
                       AND (
                         vsl.unit_symbol = ${lockedUnit.name}
                         OR EXISTS (
                           SELECT 1 FROM stock_item i
                           WHERE i.id = vsl.stock_item_id
                             AND i.company_id = ${scope.companyId}::uuid
                             AND i.unit_id = ${unitId}::uuid
                         )
                       ))::int AS movements
          `);
          if ((usage?.items ?? 0) > 0 || (usage?.movements ?? 0) > 0) {
            return {
              blocked: true,
              reason: "Items or entries already use this unit.",
            };
          }
          await tx.execute(sql`
            DELETE FROM unit WHERE company_id = ${scope.companyId}::uuid
              AND id = ${unitId}::uuid
          `);
          await writeAudit(tx, scope, {
            action: "delete",
            entityType: "unit",
            entityId: unitId,
            changes: { before: { name: lockedUnit.name } },
          });
          return { blocked: false };
        },
      );
    },

    async listGodowns(scope) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute<GodownRow>(sql`
          SELECT g.id, g.name, g.code, g.address, g.state_code AS "stateCode",
                 g.parent_name AS "parentName",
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
      const code = input.code?.trim() || null;
      const address = input.address?.trim() || null;
      const stateCode = input.stateCode?.trim() || null;
      if (stateCode && !/^\d{2}$/.test(stateCode)) {
        throw new Error("Godown state code must be a valid 2-digit GST code.");
      }
      const parentName = input.parentName?.trim() || null;

      const row = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const created = await tx.execute<GodownRow>(sql`
            INSERT INTO godown (company_id, name, code, address, state_code, parent_name)
            VALUES (${scope.companyId}::uuid, ${name}, ${code}, ${address}, ${stateCode}, ${parentName})
            RETURNING id, name, code, address, state_code AS "stateCode",
                      parent_name AS "parentName", 0 AS "usageCount"
          `);
          // Auto-enable multi_godown_enabled when a company creates its 2nd+ godown
          const gdCount = await tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(*)::int AS cnt FROM godown WHERE company_id = ${scope.companyId}::uuid
          `);
          if ((gdCount[0]?.cnt ?? 0) > 1) {
            await tx.execute(sql`
              UPDATE company SET multi_godown_enabled = true WHERE id = ${scope.companyId}::uuid
            `);
            // Assign any legacy NULL godown_id opening rows to the first/default godown
            await tx.execute(sql`
              WITH first_gd AS (
                SELECT id, name FROM godown
                WHERE company_id = ${scope.companyId}::uuid
                ORDER BY CASE WHEN lower(name) = 'main location' THEN 0 ELSE 1 END, created_at ASC
                LIMIT 1
              )
              UPDATE stock_movement sm
              SET godown_id = (SELECT id FROM first_gd)
              WHERE sm.company_id = ${scope.companyId}::uuid
                AND sm.kind = 'opening'
                AND sm.godown_id IS NULL
            `);
          }
          await writeAudit(tx, scope, {
            action: "create",
            entityType: "godown",
            entityId: one(created, "The record").id,
            changes: { after: { name, code, stateCode } },
          });
          return one(created, "The record");
        },
      );
      return row;
    },

    async updateGodown(scope, godownId, input) {
      if (input.name !== undefined && !input.name.trim()) {
        throw new Error("Give the godown a name.");
      }
      const nextState =
        input.stateCode === undefined
          ? undefined
          : input.stateCode?.trim() || null;
      if (nextState && !/^\d{2}$/.test(nextState)) {
        throw new Error("Godown state code must be a valid 2-digit GST code.");
      }
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [locked] = await tx.execute<{ id: string }>(sql`
            SELECT id::text FROM godown
            WHERE company_id = ${scope.companyId}::uuid AND id = ${godownId}::uuid
            FOR UPDATE
          `);
          if (!locked) throw new Error("Godown not found.");

          const updated = await tx.execute<GodownRow>(sql`
            UPDATE godown
            SET
              name = ${input.name !== undefined ? input.name.trim() : sql`name`},
              parent_name = ${input.parentName !== undefined ? input.parentName?.trim() || null : sql`parent_name`},
              code = ${input.code !== undefined ? input.code?.trim() || null : sql`code`},
              address = ${input.address !== undefined ? input.address?.trim() || null : sql`address`},
              state_code = ${nextState !== undefined ? sql`${nextState}` : sql`state_code`},
              updated_at = NOW()
            WHERE company_id = ${scope.companyId}::uuid AND id = ${godownId}::uuid
            RETURNING id, name, code, address, state_code AS "stateCode",
                      parent_name AS "parentName",
                      (SELECT COUNT(*) FROM stock_movement m
                        WHERE m.company_id = godown.company_id AND m.godown_id = godown.id)::int
                      AS "usageCount"
          `);
          await writeAudit(tx, scope, {
            action: "update",
            entityType: "godown",
            entityId: godownId,
            changes: { after: input },
          });
          return one(updated, "Godown");
        },
      );
    },

    async deleteGodown(scope, godownId) {
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [locked] = await tx.execute<{ id: string; name: string }>(sql`
            SELECT id::text, name FROM godown
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${godownId}::uuid
            FOR UPDATE
          `);
          if (!locked) return { blocked: false };

          const [usage] = await tx.execute<{ is_used: boolean }>(sql`
            SELECT (
              EXISTS (SELECT 1 FROM stock_movement WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
              OR EXISTS (SELECT 1 FROM stock_opening WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
              OR EXISTS (SELECT 1 FROM voucher_stock_line WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
              OR EXISTS (SELECT 1 FROM purchase_order WHERE company_id = ${scope.companyId}::uuid AND delivery_godown_id = ${godownId}::uuid)
              OR EXISTS (SELECT 1 FROM purchase_order_line WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
              OR EXISTS (SELECT 1 FROM goods_receipt_note WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
              OR EXISTS (SELECT 1 FROM grn_line WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
              OR EXISTS (SELECT 1 FROM sales_quotation_line WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
              OR EXISTS (SELECT 1 FROM sales_order WHERE company_id = ${scope.companyId}::uuid AND delivery_godown_id = ${godownId}::uuid)
              OR EXISTS (SELECT 1 FROM sales_order_line WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
              OR EXISTS (SELECT 1 FROM delivery_note WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
              OR EXISTS (SELECT 1 FROM delivery_note_line WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
              OR EXISTS (SELECT 1 FROM stock_reservation WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
            ) AS is_used
          `);
          if (usage?.is_used) {
            return {
              blocked: true,
              reason: "This godown is referenced by stock, orders, or vouchers.",
            };
          }
          await tx.execute(sql`
            DELETE FROM godown WHERE company_id = ${scope.companyId}::uuid
              AND id = ${godownId}::uuid
          `);
          await writeAudit(tx, scope, {
            action: "delete",
            entityType: "godown",
            entityId: godownId,
            changes: { before: { name: locked.name } },
          });
          return { blocked: false };
        },
      );
    },

    async listStockGroups(scope) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute<StockGroupRow>(sql`
          SELECT gr.id, gr.name, gr.parent_id AS "parentId",
                 gr.parent_name AS "parentName", gr.alias,
                 gr.is_primary AS "isPrimary",
                 gr.default_cost_centre_id::text AS "defaultCostCentreId",
                 gr.default_profit_centre_id::text AS "defaultProfitCentreId",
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
      const alias = input.alias?.trim() || null;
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
          const created = await tx.execute<StockGroupRow>(sql`
            INSERT INTO stock_group (
              company_id, name, parent_id, parent_name, alias,
              default_cost_centre_id, default_profit_centre_id
            )
            VALUES (${scope.companyId}::uuid, ${name},
                    ${input.parentId ? sql`${input.parentId}::uuid` : sql`NULL`},
                    ${parent[0]?.name ?? null},
                    ${alias},
                    ${input.defaultCostCentreId ? sql`${input.defaultCostCentreId}::uuid` : sql`NULL`},
                    ${input.defaultProfitCentreId ? sql`${input.defaultProfitCentreId}::uuid` : sql`NULL`})
            RETURNING id, name, parent_id AS "parentId",
                      parent_name AS "parentName", alias, false AS "isPrimary",
                      default_cost_centre_id::text AS "defaultCostCentreId",
                      default_profit_centre_id::text AS "defaultProfitCentreId",
                      0 AS "itemCount"
          `);
          await writeAudit(tx, scope, {
            action: "create",
            entityType: "stock_group",
            entityId: one(created, "The record").id,
            changes: { after: { name, alias } },
          });
          return one(created, "The record");
        },
      );
      return row;
    },

    async updateStockGroup(scope, groupId, input) {
      if (input.name !== undefined && !input.name.trim()) {
        throw new Error("Give the group a name.");
      }
      if (input.parentId && input.parentId === groupId) {
        throw new Error("A stock group cannot be its own parent.");
      }
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [locked] = await tx.execute<{
            id: string;
            name: string;
            is_primary: boolean;
          }>(sql`
            SELECT id::text, name, is_primary FROM stock_group
            WHERE company_id = ${scope.companyId}::uuid AND id = ${groupId}::uuid
            FOR UPDATE
          `);
          if (!locked) throw new Error("Stock group not found.");
          if (locked.is_primary && input.name && input.name.trim() !== locked.name) {
            throw new Error("Primary stock group cannot be renamed.");
          }

          let nextParentName: string | null | undefined;
          if (input.parentId !== undefined) {
            if (input.parentId) {
              const [parentRow] = await tx.execute<{ name: string }>(sql`
                SELECT name FROM stock_group
                WHERE company_id = ${scope.companyId}::uuid
                  AND id = ${input.parentId}::uuid
                LIMIT 1
              `);
              if (!parentRow) throw new Error("Parent stock group not found.");
              nextParentName = parentRow.name;
            } else {
              nextParentName = null;
            }
          }

          const updated = await tx.execute<StockGroupRow>(sql`
            UPDATE stock_group
            SET
              name = ${input.name !== undefined ? input.name.trim() : sql`name`},
              parent_id = ${
                input.parentId !== undefined
                  ? input.parentId
                    ? sql`${input.parentId}::uuid`
                    : sql`NULL`
                  : sql`parent_id`
              },
              parent_name = ${
                nextParentName !== undefined ? sql`${nextParentName}` : sql`parent_name`
              },
              alias = ${
                input.alias !== undefined
                  ? input.alias?.trim() || null
                  : sql`alias`
              },
              default_cost_centre_id = ${
                input.defaultCostCentreId !== undefined
                  ? input.defaultCostCentreId
                    ? sql`${input.defaultCostCentreId}::uuid`
                    : sql`NULL`
                  : sql`default_cost_centre_id`
              },
              default_profit_centre_id = ${
                input.defaultProfitCentreId !== undefined
                  ? input.defaultProfitCentreId
                    ? sql`${input.defaultProfitCentreId}::uuid`
                    : sql`NULL`
                  : sql`default_profit_centre_id`
              },
              updated_at = NOW()
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${groupId}::uuid
            RETURNING id, name, parent_id AS "parentId",
                      parent_name AS "parentName", alias, is_primary AS "isPrimary",
                      default_cost_centre_id::text AS "defaultCostCentreId",
                      default_profit_centre_id::text AS "defaultProfitCentreId",
                      (SELECT COUNT(*) FROM stock_item i
                       WHERE i.company_id = stock_group.company_id
                         AND i.stock_group_id = stock_group.id)::int AS "itemCount"
          `);
          await writeAudit(tx, scope, {
            action: "update",
            entityType: "stock_group",
            entityId: groupId,
            changes: { after: input },
          });
          return one(updated, "Stock group");
        },
      );
    },

    async deleteStockGroup(scope, groupId) {
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [locked] = await tx.execute<{
            id: string;
            name: string;
            is_primary: boolean;
          }>(sql`
            SELECT id::text, name, is_primary FROM stock_group
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${groupId}::uuid
            FOR UPDATE
          `);
          if (!locked) return { blocked: false };
          if (locked.is_primary) {
            return {
              blocked: true,
              reason: "Primary stock group cannot be deleted.",
            };
          }
          const [usage] = await tx.execute<{
            item_count: number;
            child_count: number;
          }>(sql`
            SELECT
              (SELECT COUNT(*) FROM stock_item WHERE company_id = ${scope.companyId}::uuid AND stock_group_id = ${groupId}::uuid)::int AS item_count,
              (SELECT COUNT(*) FROM stock_group WHERE company_id = ${scope.companyId}::uuid AND parent_id = ${groupId}::uuid)::int AS child_count
          `);
          if ((usage?.child_count ?? 0) > 0) {
            return {
              blocked: true,
              reason: "Child stock groups exist under this group.",
            };
          }
          if ((usage?.item_count ?? 0) > 0) {
            return {
              blocked: true,
              reason: "Items are still filed under this group.",
            };
          }
          await tx.execute(sql`
            DELETE FROM stock_group WHERE company_id = ${scope.companyId}::uuid
              AND id = ${groupId}::uuid
          `);
          await writeAudit(tx, scope, {
            action: "delete",
            entityType: "stock_group",
            entityId: groupId,
            changes: { before: { name: locked.name } },
          });
          return { blocked: false };
        },
      );
    },

    async listStockCategories(scope) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute<StockCategoryRow>(sql`
          SELECT sc.id, sc.name, sc.parent_name AS "parentName", sc.alias,
                 (SELECT COUNT(*) FROM stock_item i
                   WHERE i.company_id = sc.company_id
                     AND i.stock_category_id = sc.id)::int AS "itemCount"
          FROM stock_category sc
          WHERE sc.company_id = ${scope.companyId}::uuid
          ORDER BY sc.name
        `),
      );
    },

    async createStockCategory(scope, input) {
      const name = input.name.trim();
      if (!name) throw new Error("Give the category a name.");
      const parentName = input.parentName?.trim() || null;
      const alias = input.alias?.trim() || null;
      const row = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const created = await tx.execute<StockCategoryRow>(sql`
            INSERT INTO stock_category (company_id, name, parent_name, alias)
            VALUES (${scope.companyId}::uuid, ${name}, ${parentName}, ${alias})
            RETURNING id, name, parent_name AS "parentName", alias, 0 AS "itemCount"
          `);
          const item = one(created, "The category");
          await writeAudit(tx, scope, {
            action: "create",
            entityType: "stock_category",
            entityId: item.id,
            changes: { after: { name, parentName, alias } },
          });
          return item;
        },
      );
      return row;
    },

    async updateStockCategory(scope, categoryId, input) {
      if (input.name !== undefined && !input.name.trim()) {
        throw new Error("Give the category a name.");
      }
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [locked] = await tx.execute<{ id: string }>(sql`
            SELECT id::text FROM stock_category
            WHERE company_id = ${scope.companyId}::uuid AND id = ${categoryId}::uuid
            FOR UPDATE
          `);
          if (!locked) throw new Error("Stock category not found.");

          const updated = await tx.execute<StockCategoryRow>(sql`
            UPDATE stock_category
            SET
              name = ${input.name !== undefined ? input.name.trim() : sql`name`},
              parent_name = ${input.parentName !== undefined ? input.parentName?.trim() || null : sql`parent_name`},
              alias = ${input.alias !== undefined ? input.alias?.trim() || null : sql`alias`},
              updated_at = NOW()
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${categoryId}::uuid
            RETURNING id, name, parent_name AS "parentName", alias,
                      (SELECT COUNT(*) FROM stock_item i
                       WHERE i.company_id = stock_category.company_id
                         AND i.stock_category_id = stock_category.id)::int AS "itemCount"
          `);
          await writeAudit(tx, scope, {
            action: "update",
            entityType: "stock_category",
            entityId: categoryId,
            changes: { after: input },
          });
          return one(updated, "Stock category");
        },
      );
    },

    async deleteStockCategory(scope, categoryId) {
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [locked] = await tx.execute<{ id: string; name: string }>(sql`
            SELECT id::text, name FROM stock_category
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${categoryId}::uuid
            FOR UPDATE
          `);
          if (!locked) return { blocked: false };

          const [usage] = await tx.execute<{ count: number }>(sql`
            SELECT COUNT(*)::int AS count FROM stock_item
            WHERE company_id = ${scope.companyId}::uuid AND stock_category_id = ${categoryId}::uuid
          `);
          if ((usage?.count ?? 0) > 0) {
            return {
              blocked: true,
              reason: "Items are still filed under this category.",
            };
          }
          await tx.execute(sql`
            DELETE FROM stock_category WHERE company_id = ${scope.companyId}::uuid
              AND id = ${categoryId}::uuid
          `);
          await writeAudit(tx, scope, {
            action: "delete",
            entityType: "stock_category",
            entityId: categoryId,
            changes: { before: { name: locked.name } },
          });
          return { blocked: false };
        },
      );
    },

    async listSuppliers(scope) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute<{ id: string; name: string }>(sql`
          SELECT a.id, a.name
          FROM account a
          WHERE a.company_id = ${scope.companyId}::uuid
            AND a.is_party = true
            AND a.party_type = 'creditor'
          ORDER BY a.name
        `),
      );
    },

    async listAccountsByNature(scope, nature) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute<{ id: string; name: string; code: string | null }>(sql`
          SELECT a.id, a.name, a.code
          FROM account a
          JOIN account_group ag ON ag.id = a.account_group_id
          WHERE a.company_id = ${scope.companyId}::uuid
            AND ag.nature = ${nature}
            AND a.is_party = false
          ORDER BY a.name
        `),
      );
    },

    async listSalespersons(scope) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        tx.execute<{ id: string; name: string }>(sql`
          SELECT m.id, COALESCE(u.name, u.email, 'Staff') AS name
          FROM membership m
          JOIN "user" u ON u.id = m.user_id
          WHERE m.company_id = ${scope.companyId}::uuid
            AND m.is_active = true
          ORDER BY name
        `),
      );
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
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const rows = await tx.execute<{ payload: string }>(sql`
          SELECT payload FROM item_form_draft
          WHERE company_id = ${scope.companyId}::uuid
            AND user_id = ${scope.userId}
            AND draft_key = ${draftKey}
          LIMIT 1
        `);
          return rows[0]?.payload ?? null;
        },
      );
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
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const rows = await tx.execute<{
            mode: string;
            active_views: string[];
          }>(sql`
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
        },
      );
    },
  };
}
