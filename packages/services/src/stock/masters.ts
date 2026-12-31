import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { resolveChainedFactorsToBase } from "../inventory/unit-conversion";
import {
  D,
  ensureMoneyDecimalConfig,
  formatFixed,
  formatMoney,
  formatQty,
  formatRate6,
  reduceUnitRatio,
} from "@coridawn/contracts/money";
import {
  createDb,
  createSql,
  recordAuditLogInTx,
  withTenantTx,
} from "@coridawn/db";

ensureMoneyDecimalConfig();
import { reverseVoucher } from "@coridawn/kernel";
import {
  GODOWN_TYPE_PRESETS,
  normalizeUqcCode,
  validateDefaultTransactionUnits,
  validateReorderPolicy,
  type GodownType,
  type IsoDate,
  type ItemBomLineRow,
  type ItemSupplierRow,
  type ItemTaxSlabInput,
  type ItemTaxSlabRow,
  type ItemUnitConversionRow,
  type ItemUnitRole,
  type ItemVariantRow,
  type Money,
  type Quantity,
  type ReportScope,
  type Taxability,
} from "@coridawn/contracts";
import {
  assertNoHierarchyCycleAndDepth,
  buildFullPathMap,
  buildHierarchyTree,
  resolveInheritedGroupCpcDefaults,
  validateCompoundUnitGraph,
  validateItemUnitConversions,
  type ItemUnitConversionCandidate,
} from "./hierarchy";
import {
  postOpeningStock,
  syncOpeningStockByGodown,
  syncOpeningStockByGodownInTx,
  type GodownOpeningBalanceInput,
  type GodownOpeningBalanceRow,
} from "./postings";
import { enforceDuplicatesInTx } from "../duplicates/guard";
import { geocodeIndianAddress } from "../integrations/google-maps";
import { GST_STATE_MAP } from "@coridawn/tax";
import { getCpcSchemaCapsInTx } from "../cpc/schema-compat";

const pgClient = createSql();

type Tx = ReturnType<typeof createDb>;

export type StockItemRow = {
  id: string;
  name: string;
  sku: string | null;
  alias: string | null;
  description: string | null;
  stockGroupId: string | null;
  stockGroupName: string | null;
  stockCategoryId: string | null;
  stockCategoryName: string | null;
  defaultGodownId: string | null;
  unitId: string | null;
  unitName: string | null;
  unitSymbol: string | null;
  decimalPlaces: number;
  baseUnit: string | null;
  altUnit: string | null;
  alternateUnitId: string | null;
  altConversion: string | null;
  altUnitNumerator: string | null;
  altUnitDenominator: string | null;
  hsnSac: string | null;
  hsnDescription: string | null;
  taxCalculationType: "on_value" | "on_item_rate_slab";
  sellingPrice: Money | null;
  buyingPrice: Money | null;
  mrp: Money | null;
  reorderLevel: Quantity | null;
  reorderQty: Quantity | null;
  minStockLevel: Quantity | null;
  maxStockLevel: Quantity | null;
  minimumOrderQty: Quantity | null;
  reorderMinOrderQty: Quantity | null;
  reorderMaxOrderQty: Quantity | null;
  openingQuantity: Quantity;
  openingRate: Money;
  openingValue: Money;
  openingDate: IsoDate | null;
  currentStock?: Quantity;
  stockValue?: Money;
  isBatchWise: boolean;
  trackExpiry: boolean;
  shelfLifeDays: number | null;
  expiryAlertDays: number;
  isSerialWise: boolean;
  isActive: boolean;
  gstRate?: string | null;
  gstSupplyType?: string | null;
  taxInclusive?: boolean;
  isTaxInclusivePurchase?: boolean;
  isNonGst?: boolean;
  isNilRated?: boolean;
  isExempt?: boolean;
  taxability?: Taxability;
  reverseCharge?: boolean;
  itcEligibility?: string;
  cessRate?: string | null;
  cessPerUnitPaise?: number;
  taxEffectiveFrom?: string | null;
  taxSlabs?: ItemTaxSlabRow[];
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
  cogsAccountId?: string | null;
  defaultTdsSection?: string | null;
  allowNegativeStock?: boolean;
  sellOutOfStock?: boolean;
  minSalesQty?: string | null;
  maxSalesQty?: string | null;
  salesDescription?: string | null;
  purchaseDescription?: string | null;
  leadTimeDays?: number | null;
  defaultSalesUnit?: string | null;
  defaultPurchaseUnit?: string | null;
  defaultSalesUnitId?: string | null;
  defaultPurchaseUnitId?: string | null;
  customFields?: string | null;
  notes?: string | null;
  openingPoId?: string | null;
  openingGrnId?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  resolvedGroupCostCentreId?: string | null;
  resolvedGroupCostCentreName?: string | null;
  resolvedGroupProfitCentreId?: string | null;
  resolvedGroupProfitCentreName?: string | null;
  variants?: ItemVariantRow[];
  bomComponents?: ItemBomLineRow[];
  suppliers?: ItemSupplierRow[];
  unitConversions?: ItemUnitConversionRow[];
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
  baseUnitId: string | null;
  secondaryUnitId: string | null;
  baseUnit: string | null;
  additionalUnit: string | null;
  conversion: string | null;
  isActive: boolean;
  usageCount: number;
};

export type GodownRow = {
  id: string;
  name: string;
  code: string | null;
  parentId: string | null;
  parentName: string | null;
  hierarchyPath: string;
  fullPath?: string;
  depth: number;
  alias: string | null;
  isDefault: boolean;
  isPrimary: boolean;
  godownType: GodownType;
  allowDirectStock: boolean;
  includeInStockReports: boolean;
  includeInAvailableStock: boolean;
  rollupToParentReports: boolean;
  branchGstinId: string | null;
  branchGstin?: string | null;
  gstin?: string | null;
  address: string | null;
  city: string | null;
  stateCode: string | null;
  pincode: string | null;
  placeId?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  geoRefreshedAt?: string | null;
  geocodePrecision?: string | null;
  managerName: string | null;
  contactPhone: string | null;
  isActive: boolean;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  resolvedGroupCostCentreId?: string | null;
  resolvedGroupCostCentreName?: string | null;
  resolvedGroupProfitCentreId?: string | null;
  resolvedGroupProfitCentreName?: string | null;
  usageCount: number;
  childCount?: number;
};

/**
 * Default godown rule (D16): pick tenant default (`isDefault: true`), falling back
 * to the sole active direct-stock godown when exactly one exists.
 */
export function resolveDefaultGodown<
  T extends {
    id: string;
    isDefault?: boolean;
    isActive?: boolean;
    allowDirectStock?: boolean;
  },
>(godowns: readonly T[]): T | null {
  const active = godowns.filter(
    (g) => g.isActive !== false && g.allowDirectStock !== false,
  );
  const explicitDefault = active.find((g) => Boolean(g.isDefault));
  if (explicitDefault) return explicitDefault;
  return active.length === 1 ? active[0]! : null;
}

export type StockGroupRow = {
  id: string;
  name: string;
  parentId: string | null;
  parentName: string | null;
  hierarchyPath: string;
  fullPath?: string;
  depth: number;
  alias: string | null;
  isPrimary: boolean;
  shouldQuantitiesBeAdded: boolean;
  defaultHsnSac: string | null;
  defaultGstTaxability: string | null;
  defaultGstRate: string | null;
  defaultValuationMethod: string | null;
  isActive: boolean;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  resolvedGroupCostCentreId?: string | null;
  resolvedGroupCostCentreName?: string | null;
  resolvedGroupProfitCentreId?: string | null;
  resolvedGroupProfitCentreName?: string | null;
  defaultProfitCentreName?: string | null;
  defaultCostCentreName?: string | null;
  defaultGodownId?: string | null;
  defaultGodownName?: string | null;
  itemCount: number;
};

export type StockCategoryRow = {
  id: string;
  name: string;
  parentId: string | null;
  parentName: string | null;
  hierarchyPath: string;
  fullPath?: string;
  depth: number;
  description: string | null;
  alias: string | null;
  isActive: boolean;
  itemCount: number;
};

export type ItemInput = {
  name: string;
  sku?: string | null;
  alias?: string | null;
  description?: string | null;
  stockGroupId?: string | null;
  stockCategoryId?: string | null;
  defaultGodownId?: string | null;
  unitId?: string | null;
  altUnit?: string | null;
  alternateUnitId?: string | null;
  altConversion?: string | null;
  altUnitNumerator?: string | null;
  altUnitDenominator?: string | null;
  hsnSac?: string | null;
  hsnDescription?: string | null;
  taxCalculationType?: "on_value" | "on_item_rate_slab";
  sellingPrice?: string | null;
  buyingPrice?: string | null;
  mrp?: string | null;
  reorderLevel?: string | null;
  reorderQty?: string | null;
  minStockLevel?: string | null;
  maxStockLevel?: string | null;
  minimumOrderQty?: string | null;
  reorderMinOrderQty?: string | null;
  reorderMaxOrderQty?: string | null;
  openingQuantity?: string;
  openingRate?: string;
  openingDate?: IsoDate;
  godownId?: string | null;
  openingBalances?: GodownOpeningBalanceInput[];
  gstRate?: string | null;
  gstSupplyType?: string | null;
  taxInclusive?: boolean;
  isTaxInclusivePurchase?: boolean;
  isNonGst?: boolean;
  isNilRated?: boolean;
  isExempt?: boolean;
  taxability?: Taxability;
  reverseCharge?: boolean;
  itcEligibility?: string;
  cessRate?: string | null;
  cessPerUnitPaise?: number;
  taxEffectiveFrom?: string | null;
  taxSlabs?: ItemTaxSlabInput[];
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
  cogsAccountId?: string | null;
  defaultTdsSection?: string | null;
  allowNegativeStock?: boolean;
  sellOutOfStock?: boolean;
  isBatchWise?: boolean;
  trackExpiry?: boolean;
  shelfLifeDays?: number | null;
  expiryAlertDays?: number | null;
  isSerialWise?: boolean;
  minSalesQty?: string | null;
  maxSalesQty?: string | null;
  salesDescription?: string | null;
  purchaseDescription?: string | null;
  leadTimeDays?: number | null;
  defaultSalesUnit?: string | null;
  defaultPurchaseUnit?: string | null;
  defaultSalesUnitId?: string | null;
  defaultPurchaseUnitId?: string | null;
  customFields?: string | null;
  notes?: string | null;
  openingPoId?: string | null;
  openingGrnId?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
  resolvedGroupCostCentreId?: string | null;
  resolvedGroupCostCentreName?: string | null;
  resolvedGroupProfitCentreId?: string | null;
  resolvedGroupProfitCentreName?: string | null;
  variants?: ItemVariantRow[];
  bomComponents?: ItemBomLineRow[];
  suppliers?: ItemSupplierRow[];
  unitConversions?: ItemUnitConversionCandidate[];
  acknowledgeSimilar?: boolean;
  acknowledgedMatchIds?: string[];
  enforceSoftAck?: boolean;
  overrideReason?: string | null;
  userRole?: string | null;
  importBatchId?: string | null;
  bypassRbacCheck?: boolean;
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
      kind: "stock_category";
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
  createdCategories?: StockCategoryRow[];
  createdGodowns: GodownRow[];
};

/**
 * CAS-007: the opening value of an item must equal quantity times rate within
 * the rounding policy (half-up to 2 dp), so it is derived rather than trusted.
 */
function openingFrom(qty: Decimal, rate: Decimal): Money {
  return formatMoney(qty.times(rate)) as Money;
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
  sku: string | null;
  alias: string | null;
  description: string | null;
  stock_group_id: string | null;
  stock_group_name: string | null;
  stock_category_id: string | null;
  stock_category_name: string | null;
  default_godown_id: string | null;
  unit_id: string | null;
  unit_name: string | null;
  unit_symbol: string | null;
  decimal_places: number;
  base_unit: string | null;
  alt_unit: string | null;
  alternate_unit_id: string | null;
  alt_conversion: string | null;
  alt_unit_numerator: string | null;
  alt_unit_denominator: string | null;
  hsn_sac: string | null;
  hsn_description: string | null;
  tax_calculation_type: string;
  standard_selling_price: string | null;
  gst_rate: string | null;
  gst_supply_type: string | null;
  tax_inclusive: boolean;
  is_tax_inclusive_purchase: boolean;
  is_non_gst: boolean;
  is_nil_rated: boolean;
  is_exempt: boolean;
  taxability: string | null;
  reverse_charge: boolean;
  itc_eligibility: string;
  cess_rate: string | null;
  cess_per_unit_paise: number;
  tax_effective_from: string | null;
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
  default_sales_unit_id: string | null;
  default_purchase_unit_id: string | null;
  custom_fields: string | null;
  notes: string | null;
  opening_po_id: string | null;
  opening_grn_id: string | null;
  standard_cost: string | null;
  mrp: string | null;
  reorder_level: string | null;
  reorder_qty: string | null;
  min_stock_level: string | null;
  max_stock_level: string | null;
  minimum_order_qty: string | null;
  reorder_min_order_qty: string | null;
  reorder_max_order_qty: string | null;
  opening_quantity: string;
  opening_rate: string;
  opening_value: string;
  opening_date: string | null;
  current_stock: string;
  stock_value: string;
  is_batch_wise: boolean;
  track_expiry: boolean;
  shelf_life_days: number | null;
  expiry_alert_days: number;
  is_serial_wise: boolean;
  is_active: boolean;
  income_account_id: string | null;
  expense_account_id: string | null;
  asset_account_id: string | null;
  cogs_account_id: string | null;
  default_cost_centre_id: string | null;
  default_profit_centre_id: string | null;
  default_tds_section: string | null;
  usage_count: number;
};

function buildItemSelect(includeLineGranularityCols: boolean) {
  return sql`
  WITH sm_agg AS (
    SELECT m.company_id,
           m.stock_item_id,
           COUNT(*)::int AS total_movements,
           COUNT(*) FILTER (WHERE m.kind = 'opening')::int AS opening_movements,
           COUNT(*) FILTER (WHERE m.kind != 'opening')::int AS non_opening_movements,
           COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.quantity ELSE -m.quantity END), 0) AS net_qty,
           COALESCE(SUM(CASE WHEN m.direction = 'in' THEN COALESCE(m.value, 0) ELSE -COALESCE(m.value, 0) END), 0) AS net_val
    FROM stock_movement m
    LEFT JOIN godown g ON g.id = m.godown_id
    WHERE (m.godown_id IS NULL OR COALESCE(g.include_in_stock_reports, true))
    GROUP BY m.company_id, m.stock_item_id
  ),
  vsl_agg AS (
    SELECT vsl.company_id,
           vsl.stock_item_id,
           COUNT(*)::int AS line_count
    FROM voucher_stock_line vsl
    GROUP BY vsl.company_id, vsl.stock_item_id
  )
  SELECT i.id, i.name, i.sku, i.alias, i.description, i.stock_group_id,
         COALESCE(sg.name, i.stock_group_name) AS stock_group_name,
         i.stock_category_id,
         COALESCE(sc.name, i.stock_category_name) AS stock_category_name,
         i.default_godown_id::text,
         i.unit_id, u.name AS unit_name,
         COALESCE(u.symbol, i.base_unit) AS unit_symbol,
         COALESCE(u.decimal_places, 0) AS decimal_places,
         i.base_unit, i.alt_unit, i.alternate_unit_id::text,
         i.alt_conversion::text, i.alt_unit_numerator::text, i.alt_unit_denominator::text,
         i.hsn_sac, i.hsn_description, COALESCE(i.tax_calculation_type, 'on_value') AS tax_calculation_type,
         i.standard_selling_price::text, i.standard_cost::text, i.mrp::text,
         i.reorder_level::text, i.reorder_qty::text,
         i.min_stock_level::text, i.max_stock_level::text,
         i.minimum_order_qty::text,
         COALESCE(i.reorder_min_order_qty, i.minimum_order_qty)::text AS reorder_min_order_qty,
         i.reorder_max_order_qty::text,
         i.opening_quantity::text, i.opening_rate::text, i.opening_value::text,
         i.opening_date::text,
         ROUND(
           CASE
             WHEN (
               COALESCE(i.item_type, 'stock') <> 'stock'
               OR (i.item_type IS NULL AND COALESCE(i.hsn_sac, '') LIKE '99%' AND i.unit_id IS NULL AND COALESCE(BTRIM(i.base_unit), '') = '' AND COALESCE(i.opening_quantity, 0) = 0)
             )
               THEN 0::numeric
             WHEN COALESCE(sm.opening_movements, 0) > 0
               THEN COALESCE(sm.net_qty, 0)
             ELSE COALESCE(i.opening_quantity, 0) + COALESCE(sm.net_qty, 0)
           END,
           4
         )::text AS current_stock,
         ROUND(
           CASE
             WHEN (
               COALESCE(i.item_type, 'stock') <> 'stock'
               OR (i.item_type IS NULL AND COALESCE(i.hsn_sac, '') LIKE '99%' AND i.unit_id IS NULL AND COALESCE(BTRIM(i.base_unit), '') = '' AND COALESCE(i.opening_quantity, 0) = 0)
             )
               THEN 0::numeric
             WHEN COALESCE(sm.opening_movements, 0) > 0
               THEN COALESCE(sm.net_val, 0)
             ELSE COALESCE(
               i.opening_value,
               COALESCE(i.opening_quantity, 0) * COALESCE(NULLIF(i.opening_rate, 0), NULLIF(i.standard_cost, 0), 0),
               0
             ) + COALESCE(sm.net_val, 0)
           END,
           2
         )::text AS stock_value,
         COALESCE(i.is_batch_wise, false) AS is_batch_wise,
         COALESCE(i.track_expiry, false) AS track_expiry,
         i.shelf_life_days,
         COALESCE(i.expiry_alert_days, 30)::int AS expiry_alert_days,
         COALESCE(i.is_serial_wise, false) AS is_serial_wise,
         i.is_active,
         i.gst_rate::text, i.gst_supply_type, i.tax_inclusive,
         COALESCE(i.is_tax_inclusive_purchase, false) AS is_tax_inclusive_purchase,
         i.is_non_gst, i.is_nil_rated, i.is_exempt,
         COALESCE(i.taxability, 'taxable') AS taxability,
         i.reverse_charge, i.itc_eligibility, i.cess_rate::text,
         COALESCE(i.cess_per_unit_paise, 0)::int AS cess_per_unit_paise,
         i.tax_effective_from::text,
         i.status, i.item_type,
         i.vendor, i.preferred_supplier_id, i.supplier_part_number,
         i.salesperson_id, i.sales_group_id, i.purchasing_group_id,
         COALESCE(i.version, 1) AS version,
         COALESCE(i.attachments, '{}') AS attachments,
         i.invoice_template, i.tags, i.media, i.barcode, i.mpn, i.brand,
         i.country_of_origin, i.valuation_method,
         i.income_account_id, i.expense_account_id, i.asset_account_id, i.cogs_account_id::text,
         i.allow_negative_stock, i.sell_out_of_stock,
         i.min_sales_qty::text, i.max_sales_qty::text,
         i.sales_description, i.purchase_description, i.lead_time_days,
         i.default_sales_unit, i.default_purchase_unit,
         i.default_sales_unit_id::text, i.default_purchase_unit_id::text,
         i.custom_fields, i.notes,
         i.opening_po_id::text, i.opening_grn_id::text,
         i.default_cost_centre_id::text, i.default_profit_centre_id::text,
         ${
           includeLineGranularityCols
             ? sql`i.default_tds_section`
             : sql`NULL::text AS default_tds_section`
         },
         (COALESCE(vsl.line_count, 0) + COALESCE(sm.non_opening_movements, 0))::int AS usage_count
  FROM stock_item i
    LEFT JOIN unit u ON u.id = i.unit_id
    LEFT JOIN stock_group sg ON sg.id = i.stock_group_id
    LEFT JOIN stock_category sc ON sc.id = i.stock_category_id
    LEFT JOIN sm_agg sm ON sm.company_id = i.company_id AND sm.stock_item_id = i.id
    LEFT JOIN vsl_agg vsl ON vsl.company_id = i.company_id AND vsl.stock_item_id = i.id
`;
}

function mapItem(row: ItemSqlRow): StockItemRow {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    alias: row.alias,
    description: row.description,
    stockGroupId: row.stock_group_id,
    stockGroupName: row.stock_group_name,
    stockCategoryId: row.stock_category_id,
    stockCategoryName: row.stock_category_name,
    defaultGodownId: row.default_godown_id,
    unitId: row.unit_id,
    unitName: row.unit_name,
    unitSymbol: row.unit_symbol,
    decimalPlaces: parseInt(String(row.decimal_places ?? 0), 10) || 0,
    baseUnit: row.base_unit,
    altUnit: row.alt_unit,
    alternateUnitId: row.alternate_unit_id,
    altConversion: row.alt_conversion,
    altUnitNumerator: row.alt_unit_numerator,
    altUnitDenominator: row.alt_unit_denominator,
    hsnSac: row.hsn_sac,
    hsnDescription: row.hsn_description,
    taxCalculationType:
      row.tax_calculation_type === "on_item_rate_slab"
        ? "on_item_rate_slab"
        : "on_value",
    sellingPrice: (row.standard_selling_price as Money | null) ?? null,
    buyingPrice: (row.standard_cost as Money | null) ?? null,
    mrp: (row.mrp as Money | null) ?? null,
    reorderLevel: (row.reorder_level as Quantity | null) ?? null,
    reorderQty: (row.reorder_qty as Quantity | null) ?? null,
    minStockLevel: (row.min_stock_level as Quantity | null) ?? null,
    maxStockLevel: (row.max_stock_level as Quantity | null) ?? null,
    minimumOrderQty: (row.minimum_order_qty as Quantity | null) ?? null,
    reorderMinOrderQty:
      ((row.reorder_min_order_qty ??
        row.minimum_order_qty) as Quantity | null) ?? null,
    reorderMaxOrderQty: (row.reorder_max_order_qty as Quantity | null) ?? null,
    openingQuantity: (row.opening_quantity ?? "0.0000") as Quantity,
    openingRate: (row.opening_rate ?? "0.00") as Money,
    openingValue: (row.opening_value ?? "0.00") as Money,
    openingDate: (row.opening_date as IsoDate | null) ?? null,
    currentStock: (row.current_stock ?? "0.0000") as Quantity,
    stockValue: (row.stock_value ?? "0.00") as Money,
    isBatchWise: Boolean(row.is_batch_wise) || Boolean(row.track_expiry),
    trackExpiry: Boolean(row.track_expiry),
    shelfLifeDays:
      row.shelf_life_days !== null && row.shelf_life_days !== undefined
        ? parseInt(String(row.shelf_life_days), 10)
        : null,
    expiryAlertDays: parseInt(String(row.expiry_alert_days ?? 30), 10) || 30,
    isSerialWise: Boolean(row.is_serial_wise),
    isActive: row.is_active,
    gstRate: row.gst_rate,
    gstSupplyType: row.gst_supply_type,
    taxInclusive: row.tax_inclusive,
    isTaxInclusivePurchase: Boolean(row.is_tax_inclusive_purchase),
    isNonGst: row.is_non_gst,
    isNilRated: row.is_nil_rated,
    isExempt: row.is_exempt,
    taxability: (row.taxability as Taxability) ?? "taxable",
    reverseCharge: row.reverse_charge,
    itcEligibility: row.itc_eligibility,
    cessRate: row.cess_rate,
    cessPerUnitPaise: parseInt(String(row.cess_per_unit_paise ?? 0), 10) || 0,
    taxEffectiveFrom: row.tax_effective_from,
    status: row.status,
    itemType: row.item_type,
    vendor: row.vendor,
    preferredSupplierId: row.preferred_supplier_id,
    supplierPartNumber: row.supplier_part_number,
    salespersonId: row.salesperson_id,
    salesGroupId: row.sales_group_id,
    purchasingGroupId: row.purchasing_group_id,
    version: parseInt(String(row.version ?? 1), 10) || 1,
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
    defaultSalesUnitId: row.default_sales_unit_id,
    defaultPurchaseUnitId: row.default_purchase_unit_id,
    customFields: row.custom_fields,
    notes: row.notes,
    openingPoId: row.opening_po_id,
    openingGrnId: row.opening_grn_id,
    defaultCostCentreId: row.default_cost_centre_id,
    defaultProfitCentreId: row.default_profit_centre_id,
    cogsAccountId: row.cogs_account_id,
    defaultTdsSection: row.default_tds_section,
    usageCount: parseInt(String(row.usage_count ?? 0), 10) || 0,
  };
}

export interface ListItemsOptions {
  search?: string;
  limit?: number;
  offset?: number;
}

export interface BulkDeleteItemsResult {
  deletedIds: string[];
  skipped: Array<{ id: string; name: string; reason: string }>;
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
  updateItemReorderPolicy(
    scope: ReportScope,
    stockItemId: string,
    input: {
      reorderLevel?: string | null;
      reorderMinOrderQty?: string | null;
      reorderMaxOrderQty?: string | null;
    },
  ): Promise<StockItemRow>;
  listBranches(scope: ReportScope): Promise<
    Array<{
      id: string;
      name: string;
      kind: "container_godown" | "branch_gstin";
      branchGstin: string | null;
      stateCode: string | null;
    }>
  >;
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
  bulkDeleteItems(
    scope: ReportScope,
    itemIds: readonly string[],
  ): Promise<BulkDeleteItemsResult>;

  listItemUnitConversions(
    scope: ReportScope,
    stockItemId: string,
  ): Promise<ItemUnitConversionRow[]>;
  listAllItemUnitConversions(
    scope: ReportScope,
  ): Promise<ItemUnitConversionRow[]>;
  replaceItemUnitConversions(
    scope: ReportScope,
    stockItemId: string,
    baseUnitId: string | null,
    conversions: readonly ItemUnitConversionCandidate[],
  ): Promise<ItemUnitConversionRow[]>;

  listUnits(scope: ReportScope): Promise<UnitRow[]>;
  createUnit(
    scope: ReportScope,
    input: {
      name: string;
      symbol?: string | null;
      uqc?: string | null;
      isSimple: boolean;
      decimalPlaces?: number;
      baseUnitId?: string | null;
      secondaryUnitId?: string | null;
      baseUnit?: string | null;
      additionalUnit?: string | null;
      conversion?: string | null;
      isActive?: boolean;
      acknowledgeSimilar?: boolean;
      acknowledgedMatchIds?: string[];
      enforceSoftAck?: boolean;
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
      isActive?: boolean;
      acknowledgeSimilar?: boolean;
      acknowledgedMatchIds?: string[];
      enforceSoftAck?: boolean;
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
      parentId?: string | null;
      parentName?: string | null;
      alias?: string | null;
      code?: string | null;
      isDefault?: boolean;
      isPrimary?: boolean;
      godownType?: GodownType;
      allowDirectStock?: boolean;
      includeInStockReports?: boolean;
      includeInAvailableStock?: boolean;
      rollupToParentReports?: boolean;
      branchGstinId?: string | null;
      branchGstin?: string | null;
      address?: string | null;
      city?: string | null;
      stateCode?: string | null;
      pincode?: string | null;
      placeId?: string | null;
      latitude?: string | null;
      longitude?: string | null;
      geoRefreshedAt?: string | null;
      geocodePrecision?: string | null;
      managerName?: string | null;
      contactPhone?: string | null;
      isActive?: boolean;
      defaultCostCentreId?: string | null;
      defaultProfitCentreId?: string | null;
      acknowledgeSimilar?: boolean;
      acknowledgedMatchIds?: string[];
      enforceSoftAck?: boolean;
    },
  ): Promise<GodownRow>;
  updateGodown(
    scope: ReportScope,
    godownId: string,
    input: {
      name?: string;
      parentId?: string | null;
      parentName?: string | null;
      alias?: string | null;
      code?: string | null;
      isDefault?: boolean;
      isPrimary?: boolean;
      godownType?: GodownType;
      allowDirectStock?: boolean;
      includeInStockReports?: boolean;
      includeInAvailableStock?: boolean;
      rollupToParentReports?: boolean;
      branchGstinId?: string | null;
      branchGstin?: string | null;
      address?: string | null;
      city?: string | null;
      stateCode?: string | null;
      pincode?: string | null;
      placeId?: string | null;
      latitude?: string | null;
      longitude?: string | null;
      geoRefreshedAt?: string | null;
      geocodePrecision?: string | null;
      managerName?: string | null;
      contactPhone?: string | null;
      isActive?: boolean;
      defaultCostCentreId?: string | null;
      defaultProfitCentreId?: string | null;
      acknowledgeSimilar?: boolean;
      acknowledgedMatchIds?: string[];
      enforceSoftAck?: boolean;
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
      shouldQuantitiesBeAdded?: boolean;
      defaultHsnSac?: string | null;
      defaultGstTaxability?: string | null;
      defaultGstRate?: string | null;
      defaultValuationMethod?: string | null;
      isActive?: boolean;
      defaultCostCentreId?: string | null;
      defaultProfitCentreId?: string | null;
      defaultGodownId?: string | null;
      acknowledgeSimilar?: boolean;
      acknowledgedMatchIds?: string[];
      enforceSoftAck?: boolean;
    },
  ): Promise<StockGroupRow>;
  updateStockGroup(
    scope: ReportScope,
    groupId: string,
    input: {
      name?: string;
      parentId?: string | null;
      alias?: string | null;
      shouldQuantitiesBeAdded?: boolean;
      defaultHsnSac?: string | null;
      defaultGstTaxability?: string | null;
      defaultGstRate?: string | null;
      defaultValuationMethod?: string | null;
      isActive?: boolean;
      defaultCostCentreId?: string | null;
      defaultProfitCentreId?: string | null;
      defaultGodownId?: string | null;
      acknowledgeSimilar?: boolean;
      acknowledgedMatchIds?: string[];
      enforceSoftAck?: boolean;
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
      parentId?: string | null;
      parentName?: string | null;
      alias?: string | null;
      description?: string | null;
      isActive?: boolean;
      acknowledgeSimilar?: boolean;
      acknowledgedMatchIds?: string[];
      enforceSoftAck?: boolean;
    },
  ): Promise<StockCategoryRow>;
  updateStockCategory(
    scope: ReportScope,
    categoryId: string,
    input: {
      name?: string;
      parentId?: string | null;
      parentName?: string | null;
      alias?: string | null;
      description?: string | null;
      isActive?: boolean;
      acknowledgeSimilar?: boolean;
      acknowledgedMatchIds?: string[];
      enforceSoftAck?: boolean;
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
  base_unit_id: string | null;
  secondary_unit_id: string | null;
  base_unit: string | null;
  additional_unit: string | null;
  conversion: string | null;
  is_active: boolean;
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
    baseUnitId: row.base_unit_id,
    secondaryUnitId: row.secondary_unit_id,
    baseUnit: row.base_unit,
    additionalUnit: row.additional_unit,
    conversion: row.conversion,
    isActive: row.is_active,
    usageCount: row.usage_count,
  };
}

export function createStockMasters(): StockMasters {
  async function readItemUnitConversionsInTx(
    tx: Tx,
    companyId: string,
    stockItemId?: string,
  ): Promise<ItemUnitConversionRow[]> {
    const itemFilter = stockItemId
      ? sql`AND iuc.item_id = ${stockItemId}::uuid`
      : sql``;
    const rows = await tx.execute<{
      id: string;
      item_id: string;
      alt_unit_id: string;
      alt_unit_name: string;
      alt_unit_symbol: string | null;
      base_unit_id: string;
      base_unit_name: string;
      base_unit_symbol: string | null;
      parent_unit_id: string | null;
      parent_unit_name: string | null;
      parent_unit_symbol: string | null;
      parent_factor: string | null;
      purchase_rate: string | null;
      sales_rate: string | null;
      factor: string;
      role: ItemUnitRole;
      sort_order: number;
    }>(sql`
      SELECT iuc.id::text, iuc.item_id::text,
             iuc.alt_unit_id::text, au.name AS alt_unit_name, au.symbol AS alt_unit_symbol,
             iuc.base_unit_id::text, bu.name AS base_unit_name, bu.symbol AS base_unit_symbol,
             iuc.parent_unit_id::text, pu.name AS parent_unit_name, pu.symbol AS parent_unit_symbol,
             iuc.parent_factor::text,
             iuc.purchase_rate::text,
             iuc.sales_rate::text,
             iuc.factor::text, COALESCE(iuc.role, 'both') AS role, iuc.sort_order
      FROM item_unit_conversion iuc
      JOIN unit au ON au.id = iuc.alt_unit_id AND au.company_id = iuc.company_id
      JOIN unit bu ON bu.id = iuc.base_unit_id AND bu.company_id = iuc.company_id
      LEFT JOIN unit pu ON pu.id = iuc.parent_unit_id AND pu.company_id = iuc.company_id
      WHERE iuc.company_id = ${companyId}::uuid
        ${itemFilter}
      ORDER BY iuc.sort_order ASC, au.name ASC
    `);
    return rows.map((r) => ({
      id: r.id,
      itemId: r.item_id,
      altUnitId: r.alt_unit_id,
      altUnitName: r.alt_unit_name,
      altUnitSymbol: r.alt_unit_symbol,
      baseUnitId: r.base_unit_id,
      baseUnitName: r.base_unit_name,
      baseUnitSymbol: r.base_unit_symbol,
      parentUnitId: r.parent_unit_id ?? null,
      parentUnitName: r.parent_unit_name ?? null,
      parentUnitSymbol: r.parent_unit_symbol ?? null,
      parentFactor: r.parent_factor ?? null,
      purchaseRate: r.purchase_rate ?? null,
      salesRate: r.sales_rate ?? null,
      factor: r.factor,
      role: r.role ?? "both",
      sortOrder: parseInt(String(r.sort_order ?? 0), 10) || 0,
    }));
  }

  async function syncItemUnitConversionsInTx(
    tx: Tx,
    scope: ReportScope,
    stockItemId: string,
    baseUnitId: string | null | undefined,
    conversions: readonly ItemUnitConversionCandidate[],
  ): Promise<ItemUnitConversionRow[]> {
    await tx.execute(sql`
      DELETE FROM item_unit_conversion
      WHERE company_id = ${scope.companyId}::uuid
        AND item_id = ${stockItemId}::uuid
    `);
    const normalized = validateItemUnitConversions(baseUnitId, conversions);
    if (normalized.length === 0) return [];
    const resolvedRows = resolveChainedFactorsToBase(baseUnitId, normalized);

    const unitIds = Array.from(
      new Set(
        resolvedRows.flatMap((c) =>
          [c.altUnitId, c.baseUnitId, c.parentUnitId].filter((x): x is string =>
            Boolean(x),
          ),
        ),
      ),
    );
    const validUnits = await tx.execute<{ id: string }>(sql`
      SELECT id::text FROM unit
      WHERE company_id = ${scope.companyId}::uuid
        AND id IN (${sql.join(
          unitIds.map((u) => sql`${u}::uuid`),
          sql`, `,
        )})
    `);
    const validSet = new Set(validUnits.map((u) => u.id));
    for (const row of resolvedRows) {
      if (
        !validSet.has(row.altUnitId) ||
        !validSet.has(row.baseUnitId) ||
        (row.parentUnitId && !validSet.has(row.parentUnitId))
      ) {
        throw new Error(
          "Referenced alternate, parent, or base unit does not exist in this company.",
        );
      }
    }

    for (const row of resolvedRows) {
      const effectiveFactor = row.resolvedFactorToBase;
      let ratioNum: string | null;
      let ratioDen: string | null;
      try {
        const reduced = reduceUnitRatio(effectiveFactor, 1);
        ratioNum = reduced.numerator.toString();
        ratioDen = reduced.denominator.toString();
      } catch {
        ratioNum = null;
        ratioDen = null;
      }
      await tx.execute(sql`
        INSERT INTO item_unit_conversion (
          company_id, item_id, alt_unit_id, base_unit_id,
          parent_unit_id, parent_factor, purchase_rate, sales_rate,
          factor, numerator, denominator, role, sort_order
        ) VALUES (
          ${scope.companyId}::uuid, ${stockItemId}::uuid,
          ${row.altUnitId}::uuid, ${row.baseUnitId}::uuid,
          ${row.parentUnitId ? sql`${row.parentUnitId}::uuid` : sql`NULL`},
          ${row.parentFactor ? sql`${row.parentFactor}::numeric` : sql`NULL`},
          ${row.purchaseRate ? sql`${row.purchaseRate}::numeric` : sql`NULL`},
          ${row.salesRate ? sql`${row.salesRate}::numeric` : sql`NULL`},
          ${effectiveFactor}::numeric, ${ratioNum}::bigint, ${ratioDen}::bigint,
          ${row.role}, ${row.sortOrder}
        )
      `);
    }
    return readItemUnitConversionsInTx(tx, scope.companyId, stockItemId);
  }

  async function deleteItemInTx(
    tx: Tx,
    scope: ReportScope,
    stockItemId: string,
  ): Promise<
    | { blocked: true; name: string; reason: string }
    | { blocked: false; missing?: boolean }
  > {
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
    if (!lockedItem) return { blocked: false, missing: true };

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
        (SELECT COUNT(*) FROM stock_movement WHERE company_id = ${scope.companyId}::uuid AND stock_item_id = ${stockItemId}::uuid)::int AS move_count,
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
        name: lockedItem.name,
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
        name: lockedItem.name,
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
  }

  async function readItem(
    tx: Tx,
    companyId: string,
    stockItemId: string,
  ): Promise<StockItemRow | null> {
    const caps = await getCpcSchemaCapsInTx(tx);
    const rows =
      await tx.execute<ItemSqlRow>(sql`${buildItemSelect(caps.hasLineGranularityCols)}
      WHERE i.company_id = ${companyId}::uuid AND i.id = ${stockItemId}::uuid
      LIMIT 1
    `);
    if (!rows[0]) return null;
    const base = mapItem(rows[0]);

    // Load child tables: variants, BOM lines, suppliers, tax slabs, unit conversions
    const [variants, bomLines, suppliers, taxSlabs, unitConversions] =
      await Promise.all([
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
        tx.execute<{
          id: string;
          min_rate_paise: number;
          max_rate_paise: number | null;
          gst_rate: string;
          cess_rate: string;
          effective_from: string | null;
        }>(sql`
        SELECT id, min_rate_paise::int, max_rate_paise::int,
               gst_rate::text, cess_rate::text, effective_from::text
        FROM item_tax_slab
        WHERE company_id = ${companyId}::uuid AND stock_item_id = ${stockItemId}::uuid
        ORDER BY min_rate_paise ASC
      `),
        readItemUnitConversionsInTx(tx, companyId, stockItemId),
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

    base.taxSlabs = taxSlabs.map((ts) => ({
      id: ts.id,
      minRatePaise: parseInt(String(ts.min_rate_paise ?? 0), 10) || 0,
      maxRatePaise:
        ts.max_rate_paise === null
          ? null
          : parseInt(String(ts.max_rate_paise), 10),
      gstRate: ts.gst_rate,
      cessRate: ts.cess_rate,
      effectiveFrom: ts.effective_from,
    }));

    base.unitConversions = unitConversions;

    if (base.stockGroupId) {
      const groupRows = await tx.execute<{
        id: string;
        name: string;
        parentId: string | null;
        defaultCostCentreId: string | null;
        defaultProfitCentreId: string | null;
      }>(sql`
        SELECT id::text, name, parent_id::text AS "parentId",
               default_cost_centre_id::text AS "defaultCostCentreId",
               default_profit_centre_id::text AS "defaultProfitCentreId"
        FROM stock_group
        WHERE company_id = ${companyId}::uuid
      `);
      const grp = resolveInheritedGroupCpcDefaults(
        groupRows,
        base.stockGroupId,
      );
      base.resolvedGroupCostCentreId = grp.defaultCostCentreId;
      base.resolvedGroupCostCentreName = grp.costCentreSourceGroupName;
      base.resolvedGroupProfitCentreId = grp.defaultProfitCentreId;
      base.resolvedGroupProfitCentreName = grp.profitCentreSourceGroupName;
    }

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

    const dupGuard = await enforceDuplicatesInTx(
      tx,
      scope,
      "stock_item",
      {
        name,
        sku: input.sku ?? null,
        alias: input.alias ?? null,
        barcode: input.barcode ?? null,
        hsnSac: input.hsnSac ?? null,
      },
      {
        acknowledgeSimilar: input.acknowledgeSimilar,
        acknowledgedMatchIds: input.acknowledgedMatchIds,
        enforceSoftAck: input.enforceSoftAck,
        overrideReason: input.overrideReason,
        userRole: input.userRole,
        importBatchId: input.importBatchId,
        bypassRbacCheck: input.bypassRbacCheck,
      },
    );
    const effectiveMinOrder =
      input.reorderMinOrderQty !== undefined
        ? input.reorderMinOrderQty
        : input.minimumOrderQty;
    const reorderCheck = validateReorderPolicy({
      reorderLevel: input.reorderLevel,
      minOrderQty: effectiveMinOrder,
      maxOrderQty: input.reorderMaxOrderQty,
    });
    if (!reorderCheck.valid) {
      throw new Error(
        Object.values(reorderCheck.errors)[0] ?? "Invalid reorder policy.",
      );
    }
    const defaultUnitCheck = validateDefaultTransactionUnits({
      baseUnitId: input.unitId ?? null,
      conversions: input.unitConversions ?? [],
      defaultPurchaseUnitId: input.defaultPurchaseUnitId ?? null,
      defaultSalesUnitId: input.defaultSalesUnitId ?? null,
    });
    if (!defaultUnitCheck.valid) {
      throw new Error(
        Object.values(defaultUnitCheck.errors)[0] ??
          "Invalid default purchase or sales unit.",
      );
    }

    const rawItemType = input.itemType?.trim().toLowerCase();
    const normalizedItemType =
      rawItemType === "service"
        ? "service"
        : rawItemType === "non-stock" || rawItemType === "non_stock"
          ? "non-stock"
          : "stock";
    const isStockItem = normalizedItemType === "stock";
    const effectiveTrackExpiry = isStockItem && Boolean(input.trackExpiry);
    const effectiveBatchWise =
      isStockItem && (Boolean(input.isBatchWise) || effectiveTrackExpiry);
    const effectiveSerialWise = isStockItem && Boolean(input.isSerialWise);
    const firstOpeningGodownId = isStockItem
      ? (input.openingBalances?.find((r) => Boolean(r.godownId))?.godownId ??
        input.godownId ??
        null)
      : null;
    const effectiveDefaultGodownId = isStockItem
      ? (input.defaultGodownId ?? firstOpeningGodownId ?? null)
      : null;
    const caps = await getCpcSchemaCapsInTx(tx);
    const alias = await reserveItemAlias(tx, scope.companyId, input.alias);
    const rows = await tx.execute<{ id: string }>(sql`
      INSERT INTO stock_item (
        company_id, name, sku, alias, description,
        stock_group_id, stock_group_name,
        stock_category_id, stock_category_name, default_godown_id,
        unit_id, base_unit, alt_unit, alternate_unit_id,
        alt_conversion, alt_unit_numerator, alt_unit_denominator,
        hsn_sac, hsn_description, tax_calculation_type,
        mrp, reorder_level, reorder_qty, min_stock_level, max_stock_level,
        minimum_order_qty, reorder_min_order_qty, reorder_max_order_qty,
        opening_quantity, opening_rate, opening_value, opening_date,
        standard_cost, standard_selling_price, is_active,
        gst_rate, gst_supply_type, tax_inclusive, is_tax_inclusive_purchase,
        is_non_gst, is_nil_rated, is_exempt, taxability,
        reverse_charge, itc_eligibility, cess_rate, cess_per_unit_paise, tax_effective_from,
        status, item_type,
        vendor, preferred_supplier_id, supplier_part_number,
        salesperson_id, sales_group_id, purchasing_group_id,
        version, attachments,
        invoice_template, tags, media, barcode, mpn, brand, country_of_origin,
        valuation_method, income_account_id, expense_account_id, asset_account_id, cogs_account_id,
        allow_negative_stock, sell_out_of_stock,
        is_batch_wise, track_expiry, shelf_life_days, expiry_alert_days, is_serial_wise,
        min_sales_qty, max_sales_qty,
        sales_description, purchase_description,
        lead_time_days, default_sales_unit, default_purchase_unit,
        default_sales_unit_id, default_purchase_unit_id,
        custom_fields, notes, opening_po_id, opening_grn_id,
        default_cost_centre_id, default_profit_centre_id
        ${caps.hasLineGranularityCols ? sql`, default_tds_section` : sql``}
      )
      VALUES (
        ${scope.companyId}::uuid, ${name}, ${input.sku ?? null}, ${alias}, ${input.description ?? null},
        ${input.stockGroupId ? sql`${input.stockGroupId}::uuid` : sql`NULL`},
        ${group[0]?.name ?? null},
        ${input.stockCategoryId ? sql`${input.stockCategoryId}::uuid` : sql`NULL`},
        ${category[0]?.name ?? null},
        ${effectiveDefaultGodownId ? sql`${effectiveDefaultGodownId}::uuid` : sql`NULL`},
        ${input.unitId ? sql`${input.unitId}::uuid` : sql`NULL`},
        ${
          input.unitId
            ? sql`(SELECT COALESCE(u.symbol, u.name) FROM unit u
                   WHERE u.id = ${input.unitId}::uuid)`
            : sql`NULL`
        },
        ${input.altUnit ?? null},
        ${input.alternateUnitId ? sql`${input.alternateUnitId}::uuid` : sql`NULL`},
        ${input.altConversion ? sql`${input.altConversion}::numeric` : sql`NULL`},
        ${input.altUnitNumerator ? sql`${input.altUnitNumerator}::numeric` : sql`NULL`},
        ${input.altUnitDenominator ? sql`${input.altUnitDenominator}::numeric` : sql`NULL`},
        ${input.hsnSac ?? null},
        ${input.hsnDescription ?? null},
        ${input.taxCalculationType ?? "on_value"},
        ${input.mrp ? sql`${input.mrp}::numeric` : sql`NULL`},
        ${input.reorderLevel ? sql`${input.reorderLevel}::numeric` : sql`NULL`},
        ${input.reorderQty ? sql`${input.reorderQty}::numeric` : sql`NULL`},
        ${input.minStockLevel ? sql`${input.minStockLevel}::numeric` : sql`NULL`},
        ${input.maxStockLevel ? sql`${input.maxStockLevel}::numeric` : sql`NULL`},
        ${effectiveMinOrder ? sql`${effectiveMinOrder}::numeric` : sql`NULL`},
        ${effectiveMinOrder ? sql`${effectiveMinOrder}::numeric` : sql`NULL`},
        ${input.reorderMaxOrderQty ? sql`${input.reorderMaxOrderQty}::numeric` : sql`NULL`},
        ${formatQty(qty)}::numeric, ${formatRate6(rate)}::numeric,
        ${openingValue}::numeric,
        ${input.openingDate ? sql`${input.openingDate}::date` : sql`NULL`},
        ${input.buyingPrice ? sql`${input.buyingPrice}::numeric` : sql`NULL`},
        ${input.sellingPrice ? sql`${input.sellingPrice}::numeric` : sql`NULL`},
        true,
        ${input.gstRate ? sql`${input.gstRate}::numeric` : sql`NULL`},
        ${input.gstSupplyType ?? (normalizedItemType === "service" ? "services" : "goods")},
        ${input.taxInclusive ?? false},
        ${input.isTaxInclusivePurchase ?? false},
        ${input.isNonGst ?? false},
        ${input.isNilRated ?? false},
        ${input.isExempt ?? false},
        ${input.taxability ?? "taxable"},
        ${input.reverseCharge ?? false},
        ${input.itcEligibility ?? "eligible"},
        ${input.cessRate ? sql`${input.cessRate}::numeric` : sql`0.00`},
        ${input.cessPerUnitPaise ?? 0},
        ${input.taxEffectiveFrom ? sql`${input.taxEffectiveFrom}::date` : sql`NULL`},
        ${input.status ?? "active"},
        ${normalizedItemType},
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
        ${input.cogsAccountId ? sql`${input.cogsAccountId}::uuid` : sql`NULL`},
        ${input.allowNegativeStock ?? false},
        ${input.sellOutOfStock ?? false},
        ${effectiveBatchWise},
        ${effectiveTrackExpiry},
        ${input.shelfLifeDays ?? null},
        ${input.expiryAlertDays ?? 30},
        ${effectiveSerialWise},
        ${input.minSalesQty ? sql`${input.minSalesQty}::numeric` : sql`NULL`},
        ${input.maxSalesQty ? sql`${input.maxSalesQty}::numeric` : sql`NULL`},
        ${input.salesDescription ?? null},
        ${input.purchaseDescription ?? null},
        ${input.leadTimeDays ?? null},
        ${input.defaultSalesUnit ?? null},
        ${input.defaultPurchaseUnit ?? null},
        ${input.defaultSalesUnitId ? sql`${input.defaultSalesUnitId}::uuid` : sql`NULL`},
        ${input.defaultPurchaseUnitId ? sql`${input.defaultPurchaseUnitId}::uuid` : sql`NULL`},
        ${input.customFields ?? null},
        ${input.notes ?? null},
        ${input.openingPoId ? sql`${input.openingPoId}::uuid` : sql`NULL`},
        ${input.openingGrnId ? sql`${input.openingGrnId}::uuid` : sql`NULL`},
        ${input.defaultCostCentreId ? sql`${input.defaultCostCentreId}::uuid` : sql`NULL`},
        ${input.defaultProfitCentreId ? sql`${input.defaultProfitCentreId}::uuid` : sql`NULL`}
        ${caps.hasLineGranularityCols ? sql`, ${input.defaultTdsSection?.trim() || null}` : sql``}
      )
      RETURNING id
    `);
    const id = one(rows, "The item").id;
    await dupGuard.logOverride(id);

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

    if (input.taxSlabs && input.taxSlabs.length > 0) {
      for (const slab of input.taxSlabs) {
        await tx.execute(sql`
          INSERT INTO item_tax_slab (
            company_id, stock_item_id, min_rate_paise, max_rate_paise,
            gst_rate, cess_rate, effective_from
          ) VALUES (
            ${scope.companyId}::uuid, ${id}::uuid,
            ${slab.minRatePaise},
            ${slab.maxRatePaise === null ? sql`NULL` : slab.maxRatePaise},
            ${slab.gstRate}::numeric,
            ${slab.cessRate || "0.00"}::numeric,
            ${slab.effectiveFrom ? sql`${slab.effectiveFrom}::date` : sql`NULL`}
          )
        `);
      }
    }

    if (input.unitConversions && input.unitConversions.length > 0) {
      await syncItemUnitConversionsInTx(
        tx,
        scope,
        id,
        input.unitId ?? null,
        input.unitConversions,
      );
    }

    const openingRows: GodownOpeningBalanceInput[] =
      input.openingBalances && input.openingBalances.length > 0
        ? input.openingBalances
        : qty.gt(0)
          ? [
              {
                godownId: input.godownId ?? null,
                quantity: formatQty(qty),
                rate: formatRate6(rate),
              },
            ]
          : [];

    if (openingRows.length > 0) {
      await syncOpeningStockByGodownInTx(tx, scope, {
        stockItemId: id,
        itemLabel: name,
        defaultRate: formatRate6(rate),
        date: input.openingDate ?? scope.period.from,
        rows: openingRows,
        purchaseOrderId: input.openingPoId ?? null,
        grnId: input.openingGrnId ?? null,
      });
    }

    await writeAudit(tx, scope, {
      action: "create",
      entityType: "stock_item",
      entityId: id,
      changes: { after: { name, openingQuantity: formatQty(qty) } },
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
      const result = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const caps = await getCpcSchemaCapsInTx(tx);
          const [itemRows, groupRows, convRows] = await Promise.all([
            tx.execute<ItemSqlRow>(sql`${buildItemSelect(caps.hasLineGranularityCols)}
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
            tx.execute<{
              id: string;
              name: string;
              parentId: string | null;
              defaultCostCentreId: string | null;
              defaultProfitCentreId: string | null;
            }>(sql`
              SELECT id::text, name, parent_id::text AS "parentId",
                     default_cost_centre_id::text AS "defaultCostCentreId",
                     default_profit_centre_id::text AS "defaultProfitCentreId"
              FROM stock_group
              WHERE company_id = ${scope.companyId}::uuid
            `),
            tx.execute<{
              id: string;
              itemId: string;
              altUnitId: string;
              altUnitSymbol: string | null;
              altUnitName: string;
              baseUnitId: string;
              baseUnitSymbol: string | null;
              baseUnitName: string;
              parentUnitId: string | null;
              parentUnitSymbol: string | null;
              parentUnitName: string | null;
              parentFactor: string | null;
              purchaseRate: string | null;
              salesRate: string | null;
              factor: string;
              role: "both" | "purchase" | "sales" | "packaging";
              sortOrder: number;
            }>(sql`
              SELECT c.id::text AS id,
                     c.item_id::text AS "itemId",
                     c.alt_unit_id::text AS "altUnitId",
                     u.symbol AS "altUnitSymbol",
                     u.name AS "altUnitName",
                     c.base_unit_id::text AS "baseUnitId",
                     bu.symbol AS "baseUnitSymbol",
                     bu.name AS "baseUnitName",
                     c.parent_unit_id::text AS "parentUnitId",
                     pu.symbol AS "parentUnitSymbol",
                     pu.name AS "parentUnitName",
                     c.parent_factor::text AS "parentFactor",
                     c.purchase_rate::text AS "purchaseRate",
                     c.sales_rate::text AS "salesRate",
                     c.factor::text AS factor,
                     c.role,
                     c.sort_order::int AS "sortOrder"
              FROM item_unit_conversion c
              JOIN unit u ON u.id = c.alt_unit_id AND u.company_id = c.company_id
              LEFT JOIN unit bu ON bu.id = c.base_unit_id AND bu.company_id = c.company_id
              LEFT JOIN unit pu ON pu.id = c.parent_unit_id AND pu.company_id = c.company_id
              WHERE c.company_id = ${scope.companyId}::uuid
              ORDER BY c.sort_order ASC, c.created_at ASC
            `),
          ]);
          return { itemRows, groupRows, convRows };
        },
      );
      const convByItem = new Map<string, ItemUnitConversionRow[]>();
      for (const conv of result.convRows) {
        const list = convByItem.get(conv.itemId);
        const entry: ItemUnitConversionRow = {
          id: conv.id,
          itemId: conv.itemId,
          altUnitId: conv.altUnitId,
          altUnitSymbol: conv.altUnitSymbol ?? null,
          altUnitName: conv.altUnitName,
          baseUnitId: conv.baseUnitId,
          baseUnitSymbol: conv.baseUnitSymbol ?? null,
          baseUnitName: conv.baseUnitName ?? "",
          parentUnitId: conv.parentUnitId ?? null,
          parentUnitSymbol: conv.parentUnitSymbol ?? null,
          parentUnitName: conv.parentUnitName ?? null,
          parentFactor: conv.parentFactor ?? null,
          purchaseRate: conv.purchaseRate ?? null,
          salesRate: conv.salesRate ?? null,
          factor: conv.factor,
          role: conv.role,
          sortOrder: conv.sortOrder,
        };
        if (list) list.push(entry);
        else convByItem.set(conv.itemId, [entry]);
      }
      return result.itemRows.map((row) => {
        const mapped = mapItem(row);
        const itemConvs = convByItem.get(mapped.id);
        if (itemConvs && itemConvs.length > 0) {
          mapped.unitConversions = itemConvs;
        }
        if (mapped.stockGroupId) {
          const grp = resolveInheritedGroupCpcDefaults(
            result.groupRows,
            mapped.stockGroupId,
          );
          mapped.resolvedGroupCostCentreId = grp.defaultCostCentreId;
          mapped.resolvedGroupCostCentreName = grp.costCentreSourceGroupName;
          mapped.resolvedGroupProfitCentreId = grp.defaultProfitCentreId;
          mapped.resolvedGroupProfitCentreName =
            grp.profitCentreSourceGroupName;
        }
        return mapped;
      });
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

      void postOpeningStock;
      void syncOpeningStockByGodown;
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
          const createdCategories: StockCategoryRow[] = [];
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
                       decimal_places AS "decimalPlaces",
                       base_unit_id::text AS "baseUnitId",
                       secondary_unit_id::text AS "secondaryUnitId",
                       base_unit AS "baseUnit",
                       additional_unit AS "additionalUnit", conversion::text,
                       COALESCE(is_active, true) AS "isActive",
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
                            decimal_places AS "decimalPlaces",
                            base_unit_id::text AS "baseUnitId",
                            secondary_unit_id::text AS "secondaryUnitId",
                            base_unit AS "baseUnit",
                            additional_unit AS "additionalUnit", conversion::text,
                            is_active AS "isActive",
                            0 AS "usageCount"
                `);
                const unitRow = one(insertedUnit, "The unit");
                await writeAudit(tx, scope, {
                  action: "create",
                  entityType: "unit",
                  entityId: unitRow.id,
                  changes: {
                    after: { name: uName, symbol: uSymbol, uqc: rawUqc },
                  },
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
                         hierarchy_path AS "hierarchyPath", depth,
                         alias, COALESCE(is_primary, false) AS "isPrimary",
                         COALESCE(should_quantities_be_added, true) AS "shouldQuantitiesBeAdded",
                         default_hsn_sac AS "defaultHsnSac",
                         default_gst_taxability AS "defaultGstTaxability",
                         default_gst_rate::text AS "defaultGstRate",
                         default_valuation_method AS "defaultValuationMethod",
                         COALESCE(is_active, true) AS "isActive",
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
                              hierarchy_path AS "hierarchyPath", depth,
                              alias, false AS "isPrimary",
                              should_quantities_be_added AS "shouldQuantitiesBeAdded",
                              default_hsn_sac AS "defaultHsnSac",
                              default_gst_taxability AS "defaultGstTaxability",
                              default_gst_rate::text AS "defaultGstRate",
                              default_valuation_method AS "defaultValuationMethod",
                              is_active AS "isActive",
                              default_cost_centre_id::text AS "defaultCostCentreId",
                              default_profit_centre_id::text AS "defaultProfitCentreId",
                              0 AS "itemCount"
                  `);
                  const pRow = one(insertedParent, "Parent stock group");
                  await tx.execute(
                    sql`UPDATE stock_group SET hierarchy_path = ${pRow.id}, depth = 1 WHERE id = ${pRow.id}::uuid`,
                  );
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
                       hierarchy_path AS "hierarchyPath", depth,
                       alias, COALESCE(is_primary, false) AS "isPrimary",
                       COALESCE(should_quantities_be_added, true) AS "shouldQuantitiesBeAdded",
                       default_hsn_sac AS "defaultHsnSac",
                       default_gst_taxability AS "defaultGstTaxability",
                       default_gst_rate::text AS "defaultGstRate",
                       default_valuation_method AS "defaultValuationMethod",
                       COALESCE(is_active, true) AS "isActive",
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
                            hierarchy_path AS "hierarchyPath", depth,
                            alias, false AS "isPrimary",
                            should_quantities_be_added AS "shouldQuantitiesBeAdded",
                            default_hsn_sac AS "defaultHsnSac",
                            default_gst_taxability AS "defaultGstTaxability",
                            default_gst_rate::text AS "defaultGstRate",
                            default_valuation_method AS "defaultValuationMethod",
                            is_active AS "isActive",
                            default_cost_centre_id::text AS "defaultCostCentreId",
                            default_profit_centre_id::text AS "defaultProfitCentreId",
                            0 AS "itemCount"
                `);
                const gRow = one(insertedGroup, "Stock group");
                const gPath = parentId ? `${parentId}/${gRow.id}` : gRow.id;
                const gDepth = parentId ? 2 : 1;
                await tx.execute(
                  sql`UPDATE stock_group SET hierarchy_path = ${gPath}, depth = ${gDepth} WHERE id = ${gRow.id}::uuid`,
                );
                await writeAudit(tx, scope, {
                  action: "create",
                  entityType: "stock_group",
                  entityId: gRow.id,
                  changes: { after: { name: gName, parentId, parentName } },
                });
                createdGroups.push(gRow);
                resolvedItem = { ...resolvedItem, stockGroupId: gRow.id };
              }
            } else if (
              candidate.kind === "stock_category" &&
              !resolvedItem.stockCategoryId
            ) {
              const cName = candidate.name.trim();
              if (!cName) continue;
              let parentId: string | null = null;
              let parentName: string | null = null;
              if (candidate.parentName?.trim()) {
                const pName = candidate.parentName.trim();
                const existingParent = await tx.execute<StockCategoryRow>(sql`
                  SELECT id::text, name, parent_id::text AS "parentId",
                         parent_name AS "parentName",
                         hierarchy_path AS "hierarchyPath", depth,
                         description, alias,
                         COALESCE(is_active, true) AS "isActive",
                         0 AS "itemCount"
                  FROM stock_category
                  WHERE company_id = ${scope.companyId}::uuid
                    AND LOWER(btrim(name)) = LOWER(${pName})
                  LIMIT 1
                `);
                if (existingParent[0]) {
                  parentId = existingParent[0].id;
                  parentName = existingParent[0].name;
                } else {
                  const insertedParent = await tx.execute<StockCategoryRow>(sql`
                    INSERT INTO stock_category (company_id, name, parent_id, parent_name, depth, is_active)
                    VALUES (${scope.companyId}::uuid, ${pName}, NULL, NULL, 1, true)
                    RETURNING id::text, name, parent_id::text AS "parentId",
                              parent_name AS "parentName",
                              hierarchy_path AS "hierarchyPath", depth,
                              description, alias,
                              is_active AS "isActive", 0 AS "itemCount"
                  `);
                  const pRow = one(insertedParent, "Parent stock category");
                  await tx.execute(
                    sql`UPDATE stock_category SET hierarchy_path = ${pRow.id} WHERE id = ${pRow.id}::uuid`,
                  );
                  await writeAudit(tx, scope, {
                    action: "create",
                    entityType: "stock_category",
                    entityId: pRow.id,
                    changes: { after: { name: pName } },
                  });
                  createdCategories.push({ ...pRow, hierarchyPath: pRow.id });
                  parentId = pRow.id;
                  parentName = pRow.name;
                }
              }

              const existingCat = await tx.execute<StockCategoryRow>(sql`
                SELECT id::text, name, parent_id::text AS "parentId",
                       parent_name AS "parentName",
                       hierarchy_path AS "hierarchyPath", depth,
                       description, alias,
                       COALESCE(is_active, true) AS "isActive",
                       0 AS "itemCount"
                FROM stock_category
                WHERE company_id = ${scope.companyId}::uuid
                  AND LOWER(btrim(name)) = LOWER(${cName})
                LIMIT 1
              `);
              if (existingCat[0]) {
                resolvedItem = {
                  ...resolvedItem,
                  stockCategoryId: existingCat[0].id,
                };
              } else {
                const cDepth = parentId ? 2 : 1;
                const insertedCat = await tx.execute<StockCategoryRow>(sql`
                  INSERT INTO stock_category (
                    company_id, name, parent_id, parent_name, depth, is_active
                  )
                  VALUES (
                    ${scope.companyId}::uuid, ${cName},
                    ${parentId ? sql`${parentId}::uuid` : sql`NULL`},
                    ${parentName}, ${cDepth}, true
                  )
                  RETURNING id::text, name, parent_id::text AS "parentId",
                            parent_name AS "parentName",
                            hierarchy_path AS "hierarchyPath", depth,
                            description, alias,
                            is_active AS "isActive", 0 AS "itemCount"
                `);
                const cRow = one(insertedCat, "Stock category");
                const cPath = parentId ? `${parentId}/${cRow.id}` : cRow.id;
                await tx.execute(
                  sql`UPDATE stock_category SET hierarchy_path = ${cPath} WHERE id = ${cRow.id}::uuid`,
                );
                await writeAudit(tx, scope, {
                  action: "create",
                  entityType: "stock_category",
                  entityId: cRow.id,
                  changes: { after: { name: cName, parentId, parentName } },
                });
                createdCategories.push({ ...cRow, hierarchyPath: cPath });
                resolvedItem = { ...resolvedItem, stockCategoryId: cRow.id };
              }
            } else if (candidate.kind === "godown" && !resolvedItem.godownId) {
              const gdName = candidate.name.trim();
              if (!gdName) continue;
              const existingGd = await tx.execute<GodownRow>(sql`
                SELECT id, name, code, parent_id::text AS "parentId", parent_name AS "parentName",
                       hierarchy_path AS "hierarchyPath", depth, alias,
                       is_default AS "isDefault", is_primary AS "isPrimary",
                       godown_type AS "godownType",
                       allow_direct_stock AS "allowDirectStock",
                       include_in_stock_reports AS "includeInStockReports",
                       include_in_available_stock AS "includeInAvailableStock",
                       rollup_to_parent_reports AS "rollupToParentReports",
                       branch_gstin_id::text AS "branchGstinId",
                       address, city, state_code AS "stateCode", pincode,
                       manager_name AS "managerName", contact_phone AS "contactPhone",
                       is_active AS "isActive", 0 AS "usageCount"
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
                  RETURNING id, name, code, parent_id::text AS "parentId", parent_name AS "parentName",
                            hierarchy_path AS "hierarchyPath", depth, alias,
                            is_default AS "isDefault", is_primary AS "isPrimary",
                            godown_type AS "godownType",
                            allow_direct_stock AS "allowDirectStock",
                            include_in_stock_reports AS "includeInStockReports",
                            include_in_available_stock AS "includeInAvailableStock",
                            rollup_to_parent_reports AS "rollupToParentReports",
                            branch_gstin_id::text AS "branchGstinId",
                            address, city, state_code AS "stateCode", pincode,
                            manager_name AS "managerName", contact_phone AS "contactPhone",
                            is_active AS "isActive", 0 AS "usageCount"
                `);
                const gdRow = one(insertedGd, "Godown");
                await tx.execute(
                  sql`UPDATE godown SET hierarchy_path = ${gdRow.id}, depth = 1 WHERE id = ${gdRow.id}::uuid`,
                );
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
            createdCategories,
            createdGodowns,
          };
        },
      );

      const saved = await this.getItem(scope, txResult.createdId);
      if (!saved) throw new Error("The item could not be read back.");
      return {
        item: saved,
        createdUnits: txResult.createdUnits,
        createdGroups: txResult.createdGroups,
        createdCategories: txResult.createdCategories,
        createdGodowns: txResult.createdGodowns,
      };
    },

    async updateItem(scope, stockItemId, input) {
      const current = await this.getItem(scope, stockItemId);
      if (!current) throw new Error("This item no longer exists.");
      const name = input.name.trim();
      if (!name) throw new Error("Give the item a name.");
      const firstConv =
        input.unitConversions !== undefined
          ? (input.unitConversions[0] ?? null)
          : undefined;
      const altUnit =
        firstConv !== undefined
          ? input.altUnit?.trim() || null
          : (current.altUnit ?? (input.altUnit?.trim() || null));
      const altConversion =
        firstConv !== undefined
          ? firstConv?.factor
            ? formatFixed(D(firstConv.factor), 6)
            : null
          : current.altUnit
            ? current.altConversion
            : input.altConversion
              ? formatFixed(D(input.altConversion), 6)
              : null;

      const nextGroupId =
        input.stockGroupId !== undefined
          ? input.stockGroupId
          : current.stockGroupId;
      const nextCategoryId =
        input.stockCategoryId !== undefined
          ? input.stockCategoryId
          : current.stockCategoryId;

      const group = nextGroupId
        ? await withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
            tx.execute<{ name: string }>(sql`
              SELECT name FROM stock_group
              WHERE company_id = ${scope.companyId}::uuid
                AND id = ${nextGroupId}::uuid
              LIMIT 1
            `),
          )
        : [];
      const category = nextCategoryId
        ? await withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
            tx.execute<{ name: string }>(sql`
              SELECT name FROM stock_category
              WHERE company_id = ${scope.companyId}::uuid
                AND id = ${nextCategoryId}::uuid
              LIMIT 1
            `),
          )
        : [];

      const nextUnitId =
        input.unitId !== undefined ? input.unitId : current.unitId;
      const nextReorderLevel =
        input.reorderLevel !== undefined
          ? input.reorderLevel
          : current.reorderLevel;
      const nextMinOrder =
        input.reorderMinOrderQty !== undefined
          ? input.reorderMinOrderQty
          : input.minimumOrderQty !== undefined
            ? input.minimumOrderQty
            : (current.reorderMinOrderQty ?? current.minimumOrderQty);
      const nextMaxOrder =
        input.reorderMaxOrderQty !== undefined
          ? input.reorderMaxOrderQty
          : current.reorderMaxOrderQty;

      const reorderCheck = validateReorderPolicy({
        reorderLevel: nextReorderLevel,
        minOrderQty: nextMinOrder,
        maxOrderQty: nextMaxOrder,
      });
      if (!reorderCheck.valid) {
        throw new Error(
          Object.values(reorderCheck.errors)[0] ?? "Invalid reorder policy.",
        );
      }

      const nextTrackExpiry =
        input.trackExpiry !== undefined
          ? Boolean(input.trackExpiry)
          : Boolean(current.trackExpiry);
      const nextBatchWise =
        (input.isBatchWise !== undefined
          ? Boolean(input.isBatchWise)
          : Boolean(current.isBatchWise)) || nextTrackExpiry;
      const nextSerialWise =
        input.isSerialWise !== undefined
          ? Boolean(input.isSerialWise)
          : Boolean(current.isSerialWise);

      const nextAliasCandidate =
        input.alias !== undefined ? input.alias : current.alias;
      const nextSellingPrice =
        input.sellingPrice !== undefined
          ? input.sellingPrice
          : current.sellingPrice;
      const nextBuyingPrice =
        input.buyingPrice !== undefined
          ? input.buyingPrice
          : current.buyingPrice;
      const nextMrp = input.mrp !== undefined ? input.mrp : current.mrp;
      const nextDescription =
        input.description !== undefined
          ? input.description
          : current.description;
      const nextHsnSac =
        input.hsnSac !== undefined ? input.hsnSac : current.hsnSac;
      const nextGstRate =
        input.gstRate !== undefined ? input.gstRate : current.gstRate;
      const rawNextItemType = (
        input.itemType !== undefined
          ? input.itemType
          : (current.itemType ?? "stock")
      )
        ?.trim()
        .toLowerCase();
      const nextItemType =
        rawNextItemType === "service"
          ? "service"
          : rawNextItemType === "non-stock" || rawNextItemType === "non_stock"
            ? "non-stock"
            : "stock";
      const nextIsStockItem = nextItemType === "stock";
      const nextGstSupplyType =
        input.gstSupplyType !== undefined
          ? input.gstSupplyType
          : (current.gstSupplyType ??
            (nextItemType === "service" ? "services" : "goods"));
      const nextTaxability =
        input.taxability !== undefined
          ? input.taxability
          : (current.taxability ?? "taxable");
      const nextIsNonGst =
        input.isNonGst !== undefined
          ? input.isNonGst
          : nextTaxability === "non_gst";
      const nextIsNilRated =
        input.isNilRated !== undefined
          ? input.isNilRated
          : nextTaxability === "nil_rated";
      const nextIsExempt =
        input.isExempt !== undefined
          ? input.isExempt
          : nextTaxability === "exempt";

      await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const caps = await getCpcSchemaCapsInTx(tx);
          await enforceDuplicatesInTx(
            tx,
            scope,
            "stock_item",
            {
              name,
              sku: input.sku !== undefined ? input.sku : current.sku,
              alias: nextAliasCandidate,
              barcode:
                input.barcode !== undefined ? input.barcode : current.barcode,
            },
            {
              excludeId: stockItemId,
              createdRecordId: stockItemId,
              acknowledgeSimilar: input.acknowledgeSimilar,
              acknowledgedMatchIds: input.acknowledgedMatchIds,
              enforceSoftAck: input.enforceSoftAck,
              overrideReason: input.overrideReason,
              userRole: input.userRole,
              importBatchId: input.importBatchId,
              bypassRbacCheck: input.bypassRbacCheck,
            },
          );
          const alias = await reserveItemAlias(
            tx,
            scope.companyId,
            nextAliasCandidate,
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
            sku = ${input.sku !== undefined ? input.sku : current.sku},
            alias = ${alias},
            description = ${nextDescription},
            stock_group_id = ${
              nextGroupId ? sql`${nextGroupId}::uuid` : sql`NULL`
            },
            stock_group_name = ${group[0]?.name ?? null},
            stock_category_id = ${
              nextCategoryId ? sql`${nextCategoryId}::uuid` : sql`NULL`
            },
            stock_category_name = ${category[0]?.name ?? null},
            default_godown_id = ${
              !nextIsStockItem
                ? sql`NULL`
                : input.defaultGodownId !== undefined
                  ? input.defaultGodownId
                    ? sql`${input.defaultGodownId}::uuid`
                    : sql`NULL`
                  : sql`default_godown_id`
            },
            unit_id = ${nextUnitId ? sql`${nextUnitId}::uuid` : sql`NULL`},
            base_unit = ${
              nextUnitId
                ? sql`(SELECT COALESCE(u.symbol, u.name) FROM unit u
                       WHERE u.id = ${nextUnitId}::uuid)`
                : sql`NULL`
            },
            alt_unit = ${altUnit},
            alternate_unit_id = ${
              input.alternateUnitId !== undefined
                ? input.alternateUnitId
                  ? sql`${input.alternateUnitId}::uuid`
                  : sql`NULL`
                : sql`alternate_unit_id`
            },
            alt_conversion = ${
              altConversion ? sql`${altConversion}::numeric` : sql`NULL`
            },
            alt_unit_numerator = ${
              input.altUnitNumerator !== undefined
                ? input.altUnitNumerator
                  ? sql`${input.altUnitNumerator}::numeric`
                  : sql`NULL`
                : sql`alt_unit_numerator`
            },
            alt_unit_denominator = ${
              input.altUnitDenominator !== undefined
                ? input.altUnitDenominator
                  ? sql`${input.altUnitDenominator}::numeric`
                  : sql`NULL`
                : sql`alt_unit_denominator`
            },
            hsn_sac = ${nextHsnSac},
            hsn_description = ${
              input.hsnDescription !== undefined
                ? input.hsnDescription
                : sql`hsn_description`
            },
            tax_calculation_type = ${input.taxCalculationType ?? current.taxCalculationType ?? "on_value"},
            mrp = ${nextMrp ? sql`${nextMrp}::numeric` : sql`NULL`},
            reorder_level = ${
              nextReorderLevel ? sql`${nextReorderLevel}::numeric` : sql`NULL`
            },
            reorder_qty = ${
              input.reorderQty !== undefined
                ? input.reorderQty
                  ? sql`${input.reorderQty}::numeric`
                  : sql`NULL`
                : sql`reorder_qty`
            },
            min_stock_level = ${
              input.minStockLevel !== undefined
                ? input.minStockLevel
                  ? sql`${input.minStockLevel}::numeric`
                  : sql`NULL`
                : sql`min_stock_level`
            },
            max_stock_level = ${
              input.maxStockLevel !== undefined
                ? input.maxStockLevel
                  ? sql`${input.maxStockLevel}::numeric`
                  : sql`NULL`
                : sql`max_stock_level`
            },
            minimum_order_qty = ${
              nextMinOrder ? sql`${nextMinOrder}::numeric` : sql`NULL`
            },
            reorder_min_order_qty = ${
              nextMinOrder ? sql`${nextMinOrder}::numeric` : sql`NULL`
            },
            reorder_max_order_qty = ${
              nextMaxOrder ? sql`${nextMaxOrder}::numeric` : sql`NULL`
            },
            standard_cost = ${
              nextBuyingPrice ? sql`${nextBuyingPrice}::numeric` : sql`NULL`
            },
            standard_selling_price = ${
              nextSellingPrice ? sql`${nextSellingPrice}::numeric` : sql`NULL`
            },
            opening_date = ${
              input.openingDate !== undefined
                ? input.openingDate
                  ? sql`${input.openingDate}::date`
                  : sql`NULL`
                : sql`opening_date`
            },
            gst_rate = ${nextGstRate ? sql`${nextGstRate}::numeric` : sql`NULL`},
            gst_supply_type = ${nextGstSupplyType},
            tax_inclusive = ${
              input.taxInclusive !== undefined
                ? input.taxInclusive
                : Boolean(current.taxInclusive)
            },
            is_tax_inclusive_purchase = ${input.isTaxInclusivePurchase ?? current.isTaxInclusivePurchase ?? false},
            is_non_gst = ${nextIsNonGst},
            is_nil_rated = ${nextIsNilRated},
            is_exempt = ${nextIsExempt},
            taxability = ${nextTaxability},
            reverse_charge = ${
              input.reverseCharge !== undefined
                ? input.reverseCharge
                : Boolean(current.reverseCharge)
            },
            itc_eligibility = ${
              input.itcEligibility !== undefined
                ? input.itcEligibility
                : (current.itcEligibility ?? "eligible")
            },
            cess_rate = ${
              input.cessRate !== undefined
                ? input.cessRate
                  ? sql`${input.cessRate}::numeric`
                  : sql`0.00`
                : sql`cess_rate`
            },
            cess_per_unit_paise = ${input.cessPerUnitPaise ?? current.cessPerUnitPaise ?? 0},
            tax_effective_from = ${
              input.taxEffectiveFrom !== undefined
                ? input.taxEffectiveFrom
                  ? sql`${input.taxEffectiveFrom}::date`
                  : sql`NULL`
                : sql`tax_effective_from`
            },
            status = ${
              input.status !== undefined
                ? input.status
                : (current.status ?? "active")
            },
            item_type = ${nextItemType},
            vendor = ${input.vendor !== undefined ? input.vendor : (current.vendor ?? null)},
            preferred_supplier_id = ${
              input.preferredSupplierId !== undefined
                ? input.preferredSupplierId
                  ? sql`${input.preferredSupplierId}::uuid`
                  : sql`NULL`
                : sql`preferred_supplier_id`
            },
            supplier_part_number = ${
              input.supplierPartNumber !== undefined
                ? input.supplierPartNumber
                : (current.supplierPartNumber ?? null)
            },
            salesperson_id = ${
              input.salespersonId !== undefined
                ? input.salespersonId
                  ? sql`${input.salespersonId}::uuid`
                  : sql`NULL`
                : sql`salesperson_id`
            },
            sales_group_id = ${
              input.salesGroupId !== undefined
                ? input.salesGroupId
                  ? sql`${input.salesGroupId}::uuid`
                  : sql`NULL`
                : sql`sales_group_id`
            },
            purchasing_group_id = ${
              input.purchasingGroupId !== undefined
                ? input.purchasingGroupId
                  ? sql`${input.purchasingGroupId}::uuid`
                  : sql`NULL`
                : sql`purchasing_group_id`
            },
            version = version + 1,
            attachments = ${
              input.attachments !== undefined
                ? toPgArray(input.attachments)
                : sql`attachments`
            },
            invoice_template = ${
              input.invoiceTemplate !== undefined
                ? (input.invoiceTemplate ?? "standard")
                : sql`invoice_template`
            },
            tags = ${
              input.tags !== undefined ? toPgArray(input.tags) : sql`tags`
            },
            media = ${
              input.media !== undefined ? toPgArray(input.media) : sql`media`
            },
            barcode = ${input.barcode !== undefined ? input.barcode : (current.barcode ?? null)},
            mpn = ${input.mpn !== undefined ? input.mpn : (current.mpn ?? null)},
            brand = ${input.brand !== undefined ? input.brand : (current.brand ?? null)},
            country_of_origin = ${
              input.countryOfOrigin !== undefined
                ? input.countryOfOrigin
                : (current.countryOfOrigin ?? null)
            },
            valuation_method = ${
              input.valuationMethod !== undefined
                ? input.valuationMethod
                : (current.valuationMethod ?? "weighted_average")
            },
            income_account_id = ${
              input.incomeAccountId !== undefined
                ? input.incomeAccountId
                  ? sql`${input.incomeAccountId}::uuid`
                  : sql`NULL`
                : sql`income_account_id`
            },
            expense_account_id = ${
              input.expenseAccountId !== undefined
                ? input.expenseAccountId
                  ? sql`${input.expenseAccountId}::uuid`
                  : sql`NULL`
                : sql`expense_account_id`
            },
            asset_account_id = ${
              input.assetAccountId !== undefined
                ? input.assetAccountId
                  ? sql`${input.assetAccountId}::uuid`
                  : sql`NULL`
                : sql`asset_account_id`
            },
            cogs_account_id = ${
              input.cogsAccountId !== undefined
                ? input.cogsAccountId
                  ? sql`${input.cogsAccountId}::uuid`
                  : sql`NULL`
                : sql`cogs_account_id`
            },
            allow_negative_stock = ${
              input.allowNegativeStock !== undefined
                ? input.allowNegativeStock
                : Boolean(current.allowNegativeStock)
            },
            sell_out_of_stock = ${
              input.sellOutOfStock !== undefined
                ? input.sellOutOfStock
                : Boolean(current.sellOutOfStock)
            },
            is_batch_wise = ${nextBatchWise},
            track_expiry = ${nextTrackExpiry},
            shelf_life_days = ${
              input.shelfLifeDays !== undefined
                ? input.shelfLifeDays
                : sql`shelf_life_days`
            },
            expiry_alert_days = ${
              input.expiryAlertDays !== undefined &&
              input.expiryAlertDays !== null
                ? input.expiryAlertDays
                : sql`expiry_alert_days`
            },
            is_serial_wise = ${nextSerialWise},
            min_sales_qty = ${
              input.minSalesQty !== undefined
                ? input.minSalesQty
                  ? sql`${input.minSalesQty}::numeric`
                  : sql`NULL`
                : sql`min_sales_qty`
            },
            max_sales_qty = ${
              input.maxSalesQty !== undefined
                ? input.maxSalesQty
                  ? sql`${input.maxSalesQty}::numeric`
                  : sql`NULL`
                : sql`max_sales_qty`
            },
            sales_description = ${
              input.salesDescription !== undefined
                ? input.salesDescription
                : (current.salesDescription ?? null)
            },
            purchase_description = ${
              input.purchaseDescription !== undefined
                ? input.purchaseDescription
                : (current.purchaseDescription ?? null)
            },
            lead_time_days = ${
              input.leadTimeDays !== undefined
                ? input.leadTimeDays
                : (current.leadTimeDays ?? null)
            },
            default_sales_unit = ${
              input.defaultSalesUnit !== undefined
                ? input.defaultSalesUnit
                : (current.defaultSalesUnit ?? null)
            },
            default_purchase_unit = ${
              input.defaultPurchaseUnit !== undefined
                ? input.defaultPurchaseUnit
                : (current.defaultPurchaseUnit ?? null)
            },
            default_sales_unit_id = ${
              input.defaultSalesUnitId !== undefined
                ? input.defaultSalesUnitId
                  ? sql`${input.defaultSalesUnitId}::uuid`
                  : sql`NULL`
                : sql`default_sales_unit_id`
            },
            default_purchase_unit_id = ${
              input.defaultPurchaseUnitId !== undefined
                ? input.defaultPurchaseUnitId
                  ? sql`${input.defaultPurchaseUnitId}::uuid`
                  : sql`NULL`
                : sql`default_purchase_unit_id`
            },
            custom_fields = ${
              input.customFields !== undefined
                ? input.customFields
                : (current.customFields ?? null)
            },
            notes = ${input.notes !== undefined ? input.notes : (current.notes ?? null)},
            opening_po_id = ${
              input.openingPoId !== undefined
                ? input.openingPoId
                  ? sql`${input.openingPoId}::uuid`
                  : sql`NULL`
                : sql`opening_po_id`
            },
            opening_grn_id = ${
              input.openingGrnId !== undefined
                ? input.openingGrnId
                  ? sql`${input.openingGrnId}::uuid`
                  : sql`NULL`
                : sql`opening_grn_id`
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
            ${
              caps.hasLineGranularityCols &&
              input.defaultTdsSection !== undefined
                ? sql`default_tds_section = ${input.defaultTdsSection ? input.defaultTdsSection.trim() : null},`
                : sql``
            }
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

          if (input.taxSlabs !== undefined) {
            await tx.execute(sql`
              DELETE FROM item_tax_slab
              WHERE company_id = ${scope.companyId}::uuid AND stock_item_id = ${stockItemId}::uuid
            `);
            for (const slab of input.taxSlabs) {
              await tx.execute(sql`
                INSERT INTO item_tax_slab (
                  company_id, stock_item_id, min_rate_paise, max_rate_paise,
                  gst_rate, cess_rate, effective_from
                ) VALUES (
                  ${scope.companyId}::uuid, ${stockItemId}::uuid,
                  ${slab.minRatePaise},
                  ${slab.maxRatePaise === null ? sql`NULL` : slab.maxRatePaise},
                  ${slab.gstRate}::numeric,
                  ${slab.cessRate || "0.00"}::numeric,
                  ${slab.effectiveFrom ? sql`${slab.effectiveFrom}::date` : sql`NULL`}
                )
              `);
            }
          }

          if (input.unitConversions !== undefined) {
            await syncItemUnitConversionsInTx(
              tx,
              scope,
              stockItemId,
              input.unitId !== undefined ? input.unitId : current.unitId,
              input.unitConversions,
            );
          } else if (
            input.unitId !== undefined &&
            input.unitId !== current.unitId
          ) {
            // Keep item_unit_conversion synchronized when base unit changes alone.
            await tx.execute(sql`
              DELETE FROM item_unit_conversion
              WHERE company_id = ${scope.companyId}::uuid
                AND item_id = ${stockItemId}::uuid
                AND alt_unit_id = ${input.unitId}::uuid
            `);
            if (input.unitId) {
              await tx.execute(sql`
                UPDATE item_unit_conversion
                SET base_unit_id = ${input.unitId}::uuid,
                    updated_at = NOW()
                WHERE company_id = ${scope.companyId}::uuid
                  AND item_id = ${stockItemId}::uuid
              `);
            }
          }

          const effectiveUnitId =
            input.unitId !== undefined ? input.unitId : current.unitId;
          const effectiveConversions =
            input.unitConversions !== undefined
              ? input.unitConversions
              : (current.unitConversions ?? []);
          const effectivePurchaseUnitId =
            input.defaultPurchaseUnitId !== undefined
              ? input.defaultPurchaseUnitId
              : (current.defaultPurchaseUnitId ?? null);
          const effectiveSalesUnitId =
            input.defaultSalesUnitId !== undefined
              ? input.defaultSalesUnitId
              : (current.defaultSalesUnitId ?? null);
          const defaultUnitCheck = validateDefaultTransactionUnits({
            baseUnitId: effectiveUnitId,
            conversions: effectiveConversions,
            defaultPurchaseUnitId: effectivePurchaseUnitId,
            defaultSalesUnitId: effectiveSalesUnitId,
          });
          if (!defaultUnitCheck.valid) {
            throw new Error(
              Object.values(defaultUnitCheck.errors)[0] ??
                "Invalid default purchase or sales unit.",
            );
          }

          if (input.openingBalances !== undefined) {
            const defaultRate =
              input.openingRate ??
              input.buyingPrice ??
              current.buyingPrice ??
              "0.00";
            await syncOpeningStockByGodownInTx(tx, scope, {
              stockItemId,
              itemLabel: name,
              defaultRate,
              date:
                input.openingDate ?? current.openingDate ?? scope.period.from,
              rows: input.openingBalances,
              purchaseOrderId: input.openingPoId ?? current.openingPoId ?? null,
              grnId: input.openingGrnId ?? current.openingGrnId ?? null,
            });
          } else if (input.openingQuantity !== undefined) {
            const nextQty = new Decimal(input.openingQuantity || "0");
            const prevQty = new Decimal(current.openingQuantity || "0");
            const nextRate = new Decimal(
              input.openingRate ??
                input.buyingPrice ??
                current.openingRate ??
                "0",
            );
            const prevRate = new Decimal(current.openingRate || "0");
            if (
              !nextQty.eq(prevQty) ||
              (nextQty.gt(0) && !nextRate.eq(prevRate))
            ) {
              await syncOpeningStockByGodownInTx(tx, scope, {
                stockItemId,
                itemLabel: name,
                defaultRate: formatRate6(nextRate),
                date:
                  input.openingDate ?? current.openingDate ?? scope.period.from,
                rows: nextQty.gt(0)
                  ? [
                      {
                        godownId:
                          input.godownId !== undefined
                            ? input.godownId
                            : current.defaultGodownId,
                        quantity: formatQty(nextQty),
                        rate: formatRate6(nextRate),
                      },
                    ]
                  : [],
                purchaseOrderId:
                  input.openingPoId ?? current.openingPoId ?? null,
                grnId: input.openingGrnId ?? current.openingGrnId ?? null,
              });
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
          const itemDateRows = await tx.execute<{
            opening_date: string | null;
          }>(sql`
            SELECT opening_date::text FROM stock_item
            WHERE company_id = ${scope.companyId}::uuid AND id = ${stockItemId}::uuid
            LIMIT 1
          `);
          const openRows = await tx.execute<{
            branch_gstin_id: string | null;
            branch_label: string | null;
            godown_id: string | null;
            godown_name: string | null;
            batch_name: string | null;
            manufacturing_date: string | null;
            expiry_date: string | null;
            quantity: string;
            rate: string;
            value: string;
            occurred_on: string | null;
          }>(sql`
            SELECT o.branch_gstin_id::text,
                   COALESCE(o.branch_label, g.branch_gstin, pg.name, g.parent_name) AS branch_label,
                   o.godown_id::text,
                   COALESCE(g.name, o.godown_name) AS godown_name,
                   o.batch_name,
                   o.manufacturing_date::text,
                   o.expiry_date::text,
                   o.quantity::text,
                   o.rate::text,
                   o.value::text,
                   COALESCE(m.occurred_on::text, ${itemDateRows[0]?.opening_date ?? null}::text) AS occurred_on
            FROM stock_opening o
            LEFT JOIN godown g ON g.id = o.godown_id AND g.company_id = o.company_id
            LEFT JOIN godown pg ON pg.id = g.parent_id AND pg.company_id = g.company_id
            LEFT JOIN LATERAL (
              SELECT sm.occurred_on
              FROM stock_movement sm
              WHERE sm.company_id = o.company_id
                AND sm.stock_item_id = o.stock_item_id
                AND sm.kind = 'opening'
                AND sm.godown_id IS NOT DISTINCT FROM o.godown_id
                AND sm.batch_name IS NOT DISTINCT FROM o.batch_name
              LIMIT 1
            ) m ON true
            WHERE o.company_id = ${scope.companyId}::uuid
              AND o.stock_item_id = ${stockItemId}::uuid
            ORDER BY g.name ASC NULLS LAST, o.expiry_date ASC NULLS LAST, o.created_at ASC
          `);
          if (openRows.length > 0) {
            return openRows.map((r) => ({
              branchGstinId: r.branch_gstin_id,
              branchLabel: r.branch_label,
              godownId: r.godown_id,
              godownName: r.godown_name,
              batchName: r.batch_name,
              manufacturingDate: r.manufacturing_date as IsoDate | null,
              expiryDate: r.expiry_date as IsoDate | null,
              quantity: r.quantity as Quantity,
              rate: r.rate,
              value: r.value as Money,
              occurredOn: (r.occurred_on ?? scope.period.from) as IsoDate,
            }));
          }

          const rows = await tx.execute<{
            branch_label: string | null;
            godown_id: string | null;
            godown_name: string | null;
            batch_name: string | null;
            manufacturing_date: string | null;
            expiry_date: string | null;
            quantity: string;
            rate: string;
            value: string;
            occurred_on: string;
          }>(sql`
            SELECT COALESCE(g.branch_gstin, pg.name, g.parent_name) AS branch_label,
                   m.godown_id::text, g.name AS godown_name,
                   m.batch_name,
                   m.manufacturing_date::text,
                   m.expiry_date::text,
                   m.quantity::text, m.rate::text, m.value::text,
                   m.occurred_on::text
            FROM stock_movement m
            LEFT JOIN godown g ON g.id = m.godown_id
            LEFT JOIN godown pg ON pg.id = g.parent_id AND pg.company_id = g.company_id
            WHERE m.company_id = ${scope.companyId}::uuid
              AND m.stock_item_id = ${stockItemId}::uuid
              AND m.kind = 'opening'
            ORDER BY g.name ASC NULLS LAST, m.id ASC
          `);
          return rows.map((r) => ({
            branchGstinId: null,
            branchLabel: r.branch_label,
            godownId: r.godown_id,
            godownName: r.godown_name,
            batchName: r.batch_name,
            manufacturingDate: r.manufacturing_date as IsoDate | null,
            expiryDate: r.expiry_date as IsoDate | null,
            quantity: r.quantity as Quantity,
            rate: r.rate,
            value: r.value as Money,
            occurredOn: r.occurred_on as IsoDate,
          }));
        },
      );
    },

    async updateItemReorderPolicy(scope, stockItemId, input) {
      const reorderCheck = validateReorderPolicy({
        reorderLevel: input.reorderLevel,
        minOrderQty: input.reorderMinOrderQty,
        maxOrderQty: input.reorderMaxOrderQty,
      });
      if (!reorderCheck.valid) {
        throw new Error(
          Object.values(reorderCheck.errors)[0] ?? "Invalid reorder policy.",
        );
      }

      const norm = (v: string | null | undefined, scale = 4): string | null => {
        if (v === undefined || v === null || !v.trim()) return null;
        return formatFixed(D(v.trim()), scale);
      };

      const lvl = norm(input.reorderLevel);
      const minOrd = norm(input.reorderMinOrderQty);
      const maxOrd = norm(input.reorderMaxOrderQty);

      await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const res = await tx.execute<{ id: string }>(sql`
          UPDATE stock_item
          SET reorder_level = ${input.reorderLevel !== undefined ? (lvl ? sql`${lvl}::numeric` : sql`NULL`) : sql`reorder_level`},
              reorder_min_order_qty = ${input.reorderMinOrderQty !== undefined ? (minOrd ? sql`${minOrd}::numeric` : sql`NULL`) : sql`reorder_min_order_qty`},
              minimum_order_qty = ${input.reorderMinOrderQty !== undefined ? (minOrd ? sql`${minOrd}::numeric` : sql`NULL`) : sql`minimum_order_qty`},
              reorder_max_order_qty = ${input.reorderMaxOrderQty !== undefined ? (maxOrd ? sql`${maxOrd}::numeric` : sql`NULL`) : sql`reorder_max_order_qty`},
              version = version + 1,
              updated_at = NOW()
          WHERE company_id = ${scope.companyId}::uuid
            AND id = ${stockItemId}::uuid
          RETURNING id::text AS id
        `);
          if (res.length === 0) {
            throw new Error("Item not found.");
          }
          await writeAudit(tx, scope, {
            action: "update",
            entityType: "stock_item",
            entityId: stockItemId,
            changes: {
              reorderPolicy: {
                reorderLevel: lvl,
                reorderMinOrderQty: minOrd,
                reorderMaxOrderQty: maxOrd,
              },
            },
          });
        },
      );

      const saved = await this.getItem(scope, stockItemId);
      if (!saved)
        throw new Error("Item not found after reorder policy update.");
      return saved;
    },

    async listBranches(scope) {
      const godowns = await this.listGodowns(scope);
      const seen = new Map<
        string,
        {
          id: string;
          name: string;
          kind: "container_godown" | "branch_gstin";
          branchGstin: string | null;
          stateCode: string | null;
        }
      >();

      for (const g of godowns) {
        if (!g.isActive) continue;
        if (!g.allowDirectStock || (g.childCount ?? 0) > 0) {
          seen.set(`container:${g.id}`, {
            id: g.id,
            name: g.name,
            kind: "container_godown",
            branchGstin: g.branchGstin ?? null,
            stateCode: g.stateCode ?? null,
          });
        }
        if (g.branchGstin && !seen.has(`gstin:${g.branchGstin}`)) {
          seen.set(`gstin:${g.branchGstin}`, {
            id: g.branchGstin,
            name: g.city ? `${g.branchGstin} (${g.city})` : g.branchGstin,
            kind: "branch_gstin",
            branchGstin: g.branchGstin,
            stateCode: g.stateCode ?? null,
          });
        }
      }

      return [...seen.values()];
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
          ? formatMoney(D(input.gstRate.trim()))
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
      const outcome = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) => deleteItemInTx(tx, scope, stockItemId),
      );
      return outcome.blocked
        ? { blocked: true, reason: outcome.reason }
        : { blocked: false };
    },

    async bulkDeleteItems(scope, itemIds) {
      const uniqueIds = Array.from(
        new Set(itemIds.map((id) => id.trim()).filter(Boolean)),
      );
      const deletedIds: string[] = [];
      const skipped: Array<{ id: string; name: string; reason: string }> = [];
      const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      for (const stockItemId of uniqueIds) {
        if (!uuidPattern.test(stockItemId)) {
          skipped.push({
            id: stockItemId,
            name: stockItemId,
            reason: "Invalid item identifier.",
          });
          continue;
        }
        try {
          const outcome = await withTenantTx(
            pgClient,
            scope.companyId,
            scope.userId,
            (tx) => deleteItemInTx(tx, scope, stockItemId),
          );
          if (outcome.blocked) {
            skipped.push({
              id: stockItemId,
              name: outcome.name,
              reason: outcome.reason,
            });
          } else if (outcome.missing) {
            skipped.push({
              id: stockItemId,
              name: stockItemId,
              reason: "Item was already deleted or not found.",
            });
          } else {
            deletedIds.push(stockItemId);
          }
        } catch (err) {
          const fallbackRows = await withTenantTx(
            pgClient,
            scope.companyId,
            scope.userId,
            (tx) =>
              tx.execute<{ name: string }>(sql`
                SELECT name FROM stock_item
                WHERE company_id = ${scope.companyId}::uuid
                  AND id = ${stockItemId}::uuid
                LIMIT 1
              `),
          ).catch(() => []);
          const itemName = fallbackRows[0]?.name ?? stockItemId;
          const pgCode =
            (err as { code?: string; cause?: { code?: string } } | null)
              ?.code ??
            (err as { cause?: { code?: string } } | null)?.cause?.code;
          const reason =
            pgCode === "23503"
              ? "This item is used in existing transactions or linked records. Make it inactive instead."
              : err instanceof Error
                ? err.message
                : "Could not delete item.";
          skipped.push({ id: stockItemId, name: itemName, reason });
        }
      }

      return { deletedIds, skipped };
    },

    async listItemUnitConversions(scope, stockItemId) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        readItemUnitConversionsInTx(tx, scope.companyId, stockItemId),
      );
    },

    async listAllItemUnitConversions(scope) {
      return withTenantTx(pgClient, scope.companyId, scope.userId, (tx) =>
        readItemUnitConversionsInTx(tx, scope.companyId),
      );
    },

    async replaceItemUnitConversions(
      scope,
      stockItemId,
      baseUnitId,
      conversions,
    ) {
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const [locked] = await tx.execute<{
            id: string;
            unit_id: string | null;
          }>(sql`
            SELECT id::text, unit_id::text
            FROM stock_item
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${stockItemId}::uuid
            FOR UPDATE
          `);
          if (!locked) throw new Error("Stock item not found.");
          const effectiveBase = baseUnitId ?? locked.unit_id;
          const rows = await syncItemUnitConversionsInTx(
            tx,
            scope,
            stockItemId,
            effectiveBase,
            conversions,
          );
          await writeAudit(tx, scope, {
            action: "update",
            entityType: "item_unit_conversion",
            entityId: stockItemId,
            changes: {
              after: rows.map((r) => ({
                altUnitId: r.altUnitId,
                baseUnitId: r.baseUnitId,
                factor: r.factor,
              })),
            },
          });
          return rows;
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
                   u.base_unit_id::text, u.secondary_unit_id::text,
                   u.base_unit, u.additional_unit, u.conversion::text,
                   COALESCE(u.is_active, true) AS is_active,
                   (SELECT COUNT(*) FROM stock_item i
                     WHERE i.company_id = u.company_id
                       AND (i.unit_id = u.id OR i.alternate_unit_id = u.id))::int
                   +
                   (SELECT COUNT(*) FROM unit cu
                     WHERE cu.company_id = u.company_id
                       AND (cu.base_unit_id = u.id OR cu.secondary_unit_id = u.id))::int
                   +
                   (SELECT COUNT(*) FROM voucher_stock_line vsl
                     JOIN stock_item si ON si.id = vsl.stock_item_id
                     WHERE si.company_id = u.company_id
                       AND si.unit_id = u.id)::int
                   AS usage_count
            FROM unit u
            WHERE u.company_id = ${scope.companyId}::uuid
            ORDER BY u.is_simple DESC, u.name
          `),
      );
      return rows.map(mapUnit);
    },

    async createUnit(scope, input) {
      const name = input.name.trim();
      if (!name) throw new Error("Give the unit a name.");
      const symbol = input.symbol?.trim() || name;
      const rawUqc = input.uqc ? normalizeUqcCode(input.uqc) : null;
      if (input.uqc?.trim() && !rawUqc) {
        throw new Error("GST UQC must be a 3-letter GST code (e.g. NOS, KGS).");
      }
      const dp = input.decimalPlaces ?? 0;
      if (dp < 0 || dp > 4) {
        throw new Error("Decimal places must be between 0 and 4.");
      }
      const isSimple = input.isSimple ?? true;
      const conversion = isSimple
        ? null
        : input.conversion
          ? formatFixed(D(input.conversion), 6)
          : null;

      const row = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          let baseUnitId = input.baseUnitId ?? null;
          let secondaryUnitId = input.secondaryUnitId ?? null;
          let baseUnitLabel = input.baseUnit?.trim() || null;
          let additionalUnitLabel = input.additionalUnit?.trim() || null;

          if (!isSimple) {
            if (!conversion || new Decimal(conversion).lte(0)) {
              throw new Error(
                "Compound unit conversion factor must be greater than zero.",
              );
            }
            const existingUnits = await tx.execute<UnitSqlRow>(sql`
              SELECT id, name, symbol, uqc, is_simple, decimal_places,
                     base_unit_id::text, secondary_unit_id::text,
                     base_unit, additional_unit, conversion::text,
                     COALESCE(is_active, true) AS is_active, 0 AS usage_count
              FROM unit
              WHERE company_id = ${scope.companyId}::uuid
            `);
            if (!baseUnitId && baseUnitLabel) {
              const found = existingUnits.find(
                (u) =>
                  u.name.toLowerCase() === baseUnitLabel!.toLowerCase() ||
                  (u.symbol ?? "").toLowerCase() ===
                    baseUnitLabel!.toLowerCase(),
              );
              baseUnitId = found?.id ?? null;
            }
            if (!secondaryUnitId && additionalUnitLabel) {
              const found = existingUnits.find(
                (u) =>
                  u.name.toLowerCase() === additionalUnitLabel!.toLowerCase() ||
                  (u.symbol ?? "").toLowerCase() ===
                    additionalUnitLabel!.toLowerCase(),
              );
              secondaryUnitId = found?.id ?? null;
            }
            if (baseUnitId && secondaryUnitId) {
              validateCompoundUnitGraph(
                existingUnits.map((u) => ({
                  id: u.id,
                  name: u.name,
                  symbol: u.symbol,
                  isSimple: u.is_simple,
                  baseUnitId: u.base_unit_id,
                  secondaryUnitId: u.secondary_unit_id,
                  conversion: u.conversion,
                })),
                {
                  baseUnitId,
                  secondaryUnitId,
                  conversion,
                },
              );
              const bRow = existingUnits.find((u) => u.id === baseUnitId);
              const sRow = existingUnits.find((u) => u.id === secondaryUnitId);
              baseUnitLabel =
                baseUnitLabel ?? (bRow?.symbol || bRow?.name || null);
              additionalUnitLabel =
                additionalUnitLabel ?? (sRow?.symbol || sRow?.name || null);
            } else if (!baseUnitLabel || !additionalUnitLabel) {
              throw new Error(
                "Compound units require both primary and secondary units.",
              );
            } else if (
              baseUnitLabel.toLowerCase() === additionalUnitLabel.toLowerCase()
            ) {
              throw new Error(
                "Primary and secondary units cannot be the same.",
              );
            }
          }

          const unitDup = await enforceDuplicatesInTx(
            tx,
            scope,
            "unit",
            { name, symbol },
            {
              acknowledgeSimilar: input.acknowledgeSimilar,
              acknowledgedMatchIds: input.acknowledgedMatchIds,
              enforceSoftAck: input.enforceSoftAck,
            },
          );

          const created = await tx.execute<UnitRow>(sql`
            INSERT INTO unit (
              company_id, name, symbol, uqc, is_simple, decimal_places,
              base_unit_id, secondary_unit_id,
              base_unit, additional_unit, conversion, is_active
            )
            VALUES (
              ${scope.companyId}::uuid, ${name}, ${symbol}, ${rawUqc},
              ${isSimple}, ${dp},
              ${!isSimple && baseUnitId ? sql`${baseUnitId}::uuid` : sql`NULL`},
              ${!isSimple && secondaryUnitId ? sql`${secondaryUnitId}::uuid` : sql`NULL`},
              ${isSimple ? null : baseUnitLabel},
              ${isSimple ? null : additionalUnitLabel},
              ${conversion ? sql`${conversion}::numeric` : sql`NULL`},
              ${input.isActive ?? true}
            )
            RETURNING id, name, symbol, uqc, is_simple AS "isSimple",
                      decimal_places AS "decimalPlaces",
                      base_unit_id::text AS "baseUnitId",
                      secondary_unit_id::text AS "secondaryUnitId",
                      base_unit AS "baseUnit",
                      additional_unit AS "additionalUnit", conversion::text,
                      is_active AS "isActive",
                      0 AS "usageCount"
          `);
          const createdUnitRow = one(created, "The unit");
          await unitDup.logOverride(createdUnitRow.id);
          await writeAudit(tx, scope, {
            action: "create",
            entityType: "unit",
            entityId: createdUnitRow.id,
            changes: { after: { name, symbol, uqc: rawUqc, isSimple } },
          });
          return createdUnitRow;
        },
      );
      return row;
    },

    async updateUnit(scope, unitId, input) {
      const nextUqc =
        input.uqc === undefined
          ? undefined
          : input.uqc?.trim()
            ? normalizeUqcCode(input.uqc)
            : null;
      if (input.uqc?.trim() && !nextUqc) {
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
            symbol: string | null;
            decimal_places: number;
          }>(sql`
            SELECT id::text, name, symbol, decimal_places
            FROM unit
            WHERE company_id = ${scope.companyId}::uuid AND id = ${unitId}::uuid
            FOR UPDATE
          `);
          if (!lockedUnit) throw new Error("Unit not found.");

          const used = await tx.execute<{ count: number }>(sql`
            SELECT (
              (SELECT COUNT(*) FROM stock_item WHERE company_id = ${scope.companyId}::uuid
                 AND (unit_id = ${unitId}::uuid OR alternate_unit_id = ${unitId}::uuid))
              +
              (SELECT COUNT(*) FROM unit WHERE company_id = ${scope.companyId}::uuid
                 AND (base_unit_id = ${unitId}::uuid OR secondary_unit_id = ${unitId}::uuid))
            )::int AS count
          `);
          const isUsed = (used[0]?.count ?? 0) > 0;
          const nextName = input.name?.trim();
          if (isUsed && nextName && nextName !== lockedUnit.name) {
            throw new Error(
              "Items already use this unit, so only its symbol, UQC, or status can be changed.",
            );
          }
          if (
            isUsed &&
            input.decimalPlaces !== undefined &&
            input.decimalPlaces < lockedUnit.decimal_places
          ) {
            throw new Error(
              "Cannot reduce decimal precision on a unit that is already in use.",
            );
          }

          await enforceDuplicatesInTx(
            tx,
            scope,
            "unit",
            {
              name: nextName ?? lockedUnit.name,
              symbol:
                input.symbol !== undefined
                  ? input.symbol?.trim() || null
                  : lockedUnit.symbol,
            },
            {
              excludeId: unitId,
              createdRecordId: unitId,
              acknowledgeSimilar: input.acknowledgeSimilar,
              acknowledgedMatchIds: input.acknowledgedMatchIds,
              enforceSoftAck: input.enforceSoftAck,
            },
          );

          await tx.execute(sql`
            UPDATE unit
            SET symbol = ${input.symbol !== undefined ? input.symbol?.trim() || null : sql`symbol`},
                name = ${nextName ? nextName : sql`name`},
                uqc = ${nextUqc !== undefined ? sql`${nextUqc}` : sql`uqc`},
                decimal_places = ${
                  input.decimalPlaces !== undefined
                    ? input.decimalPlaces
                    : sql`decimal_places`
                },
                is_active = ${
                  input.isActive !== undefined ? input.isActive : sql`is_active`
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
            conversions: number;
            compounds: number;
            movements: number;
          }>(sql`
            SELECT (SELECT COUNT(*) FROM stock_item
                     WHERE company_id = ${scope.companyId}::uuid
                       AND (unit_id = ${unitId}::uuid
                            OR alternate_unit_id = ${unitId}::uuid
                            OR default_purchase_unit_id = ${unitId}::uuid
                            OR default_sales_unit_id = ${unitId}::uuid))::int AS items,
                   (SELECT COUNT(*) FROM item_unit_conversion
                     WHERE company_id = ${scope.companyId}::uuid
                       AND (alt_unit_id = ${unitId}::uuid
                            OR base_unit_id = ${unitId}::uuid))::int AS conversions,
                   (SELECT COUNT(*) FROM unit
                     WHERE company_id = ${scope.companyId}::uuid
                       AND (base_unit_id = ${unitId}::uuid OR secondary_unit_id = ${unitId}::uuid))::int AS compounds,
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
          if (
            (usage?.items ?? 0) > 0 ||
            (usage?.conversions ?? 0) > 0 ||
            (usage?.compounds ?? 0) > 0 ||
            (usage?.movements ?? 0) > 0
          ) {
            return {
              blocked: true,
              reason:
                (usage?.compounds ?? 0) > 0
                  ? "This unit is referenced by a compound unit."
                  : "Items or entries already use this unit.",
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
      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<GodownRow>(sql`
            SELECT g.id, g.name, g.code,
                   g.parent_id::text AS "parentId",
                   COALESCE(pg.name, g.parent_name) AS "parentName",
                   g.hierarchy_path AS "hierarchyPath",
                   COALESCE(g.depth, 1) AS depth,
                   g.alias,
                   COALESCE(g.is_default, false) AS "isDefault",
                   COALESCE(g.is_primary, false) AS "isPrimary",
                   COALESCE(g.godown_type, 'standard') AS "godownType",
                   COALESCE(g.allow_direct_stock, true) AS "allowDirectStock",
                   COALESCE(g.include_in_stock_reports, true) AS "includeInStockReports",
                   COALESCE(g.include_in_available_stock, true) AS "includeInAvailableStock",
                   COALESCE(g.rollup_to_parent_reports, true) AS "rollupToParentReports",
                   g.branch_gstin_id::text AS "branchGstinId",
                   g.branch_gstin AS "branchGstin",
                   COALESCE(g.gstin, g.branch_gstin) AS gstin,
                   g.address, g.city, g.state_code AS "stateCode", g.pincode,
                   g.place_id AS "placeId", g.latitude::text AS "latitude",
                   g.longitude::text AS "longitude", g.geo_refreshed_at::text AS "geoRefreshedAt",
                   g.geocode_precision AS "geocodePrecision",
                   g.manager_name AS "managerName", g.contact_phone AS "contactPhone",
                   COALESCE(g.is_active, true) AS "isActive",
                   g.default_cost_centre_id::text AS "defaultCostCentreId",
                   g.default_profit_centre_id::text AS "defaultProfitCentreId",
                   (SELECT COUNT(*) FROM stock_movement m
                     WHERE m.company_id = g.company_id AND m.godown_id = g.id)::int
                   AS "usageCount",
                   (SELECT COUNT(*) FROM godown ch
                     WHERE ch.company_id = g.company_id AND ch.parent_id = g.id)::int
                   AS "childCount"
            FROM godown g
              LEFT JOIN godown pg ON pg.id = g.parent_id AND pg.company_id = g.company_id
            WHERE g.company_id = ${scope.companyId}::uuid
            ORDER BY COALESCE(g.depth, 1) ASC, g.name ASC
          `),
      );
      const pathMap = buildFullPathMap(rows);
      return rows.map((r) => ({
        ...r,
        fullPath: pathMap.get(r.id) ?? r.name,
      }));
    },

    async createGodown(scope, input) {
      const name = input.name.trim();
      if (!name) throw new Error("Give the godown a name.");
      const code = input.code?.trim() || null;
      const address = input.address?.trim() || null;
      const city = input.city?.trim() || null;
      const pincode = input.pincode?.trim() || null;
      if (pincode && !/^\d{6}$/.test(pincode)) {
        throw new Error("Godown PIN code must be 6 digits.");
      }
      const stateCode = input.stateCode?.trim() || null;
      if (stateCode && !/^\d{2}$/.test(stateCode)) {
        throw new Error("Godown state code must be a valid 2-digit GST code.");
      }
      const godownType: GodownType = input.godownType ?? "standard";
      const preset = GODOWN_TYPE_PRESETS[godownType];
      const allowDirectStock =
        godownType === "sub_godown_group"
          ? false
          : (input.allowDirectStock ?? preset.allowDirectStock);
      const includeInStockReports =
        input.includeInStockReports ?? preset.includeInStockReports;
      const includeInAvailableStock =
        input.includeInAvailableStock ?? preset.includeInAvailableStock;
      const rollupToParentReports =
        input.rollupToParentReports ?? preset.rollupToParentReports;
      const isDefault = Boolean(input.isDefault);
      if (isDefault && !allowDirectStock) {
        throw new Error(
          "A container/grouping godown (allowDirectStock = false) cannot be the default godown.",
        );
      }

      const godownGeoQuery = [address, city, pincode]
        .filter((p) => Boolean(p && p.trim()))
        .join(", ");
      let nextPlaceId = input.placeId?.trim() || null;
      let nextLatitude = input.latitude?.trim() || null;
      let nextLongitude = input.longitude?.trim() || null;
      let nextGeoRefreshedAt =
        nextLatitude && nextLongitude
          ? (input.geoRefreshedAt ?? new Date().toISOString())
          : null;
      let nextGeocodePrecision =
        input.geocodePrecision?.trim() ||
        (nextPlaceId && nextLatitude && nextLongitude ? "PLACE_ID" : null);
      if (
        (!nextLatitude || !nextLongitude) &&
        (godownGeoQuery || nextPlaceId)
      ) {
        const geo = await geocodeIndianAddress(godownGeoQuery, {
          companyId: scope.companyId,
          placeId: nextPlaceId,
          entityName: name,
          city,
          stateName: stateCode ? (GST_STATE_MAP.get(stateCode) ?? null) : null,
          pincode,
        });
        nextPlaceId = geo.placeId ?? nextPlaceId;
        nextLatitude = geo.latitude ?? nextLatitude;
        nextLongitude = geo.longitude ?? nextLongitude;
        nextGeoRefreshedAt = geo.geoRefreshedAt ?? nextGeoRefreshedAt;
        nextGeocodePrecision = geo.geocodePrecision ?? nextGeocodePrecision;
      }

      const row = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const allGodowns = await tx.execute<{
            id: string;
            name: string;
            parentId: string | null;
          }>(sql`
            SELECT id::text, name, parent_id::text AS "parentId"
            FROM godown
            WHERE company_id = ${scope.companyId}::uuid
          `);

          let resolvedParentId = input.parentId ?? null;
          let resolvedParentName = input.parentName?.trim() || null;
          if (!resolvedParentId && resolvedParentName) {
            const pMatch = allGodowns.find(
              (g) => g.name.toLowerCase() === resolvedParentName!.toLowerCase(),
            );
            if (pMatch) {
              resolvedParentId = pMatch.id;
              resolvedParentName = pMatch.name;
            }
          } else if (resolvedParentId) {
            const pMatch = allGodowns.find((g) => g.id === resolvedParentId);
            if (!pMatch) throw new Error("Parent godown not found.");
            resolvedParentName = pMatch.name;
          }

          if (isDefault) {
            await tx.execute(sql`
              UPDATE godown SET is_default = false, updated_at = NOW()
              WHERE company_id = ${scope.companyId}::uuid AND is_default = true
            `);
          }

          const tempId = "00000000-0000-0000-0000-000000000000";
          const hierarchyCheck = assertNoHierarchyCycleAndDepth(
            allGodowns,
            tempId,
            resolvedParentId,
          );

          const gdDup = await enforceDuplicatesInTx(
            tx,
            scope,
            "godown",
            {
              name,
              code,
              alias: input.alias?.trim() || null,
            },
            {
              acknowledgeSimilar: input.acknowledgeSimilar,
              acknowledgedMatchIds: input.acknowledgedMatchIds,
              enforceSoftAck: input.enforceSoftAck,
            },
          );

          const created = await tx.execute<GodownRow>(sql`
            INSERT INTO godown (
              company_id, name, code, parent_id, parent_name, depth, alias,
              is_default, is_primary, godown_type,
              allow_direct_stock, include_in_stock_reports,
              include_in_available_stock, rollup_to_parent_reports,
              branch_gstin_id, branch_gstin, gstin, address, city, state_code, pincode,
              place_id, latitude, longitude, geo_refreshed_at, geocode_precision,
              manager_name, contact_phone, is_active,
              default_cost_centre_id, default_profit_centre_id
            )
            VALUES (
              ${scope.companyId}::uuid, ${name}, ${code},
              ${resolvedParentId ? sql`${resolvedParentId}::uuid` : sql`NULL`},
              ${resolvedParentName},
              ${hierarchyCheck.depth},
              ${input.alias?.trim() || null},
              ${isDefault},
              ${input.isPrimary ?? !resolvedParentId},
              ${godownType},
              ${allowDirectStock}, ${includeInStockReports},
              ${includeInAvailableStock}, ${rollupToParentReports},
              ${input.branchGstinId ? sql`${input.branchGstinId}::uuid` : sql`NULL`},
              ${input.branchGstin?.trim().toUpperCase() || null},
              ${input.branchGstin?.trim().toUpperCase() || null},
              ${address}, ${city}, ${stateCode}, ${pincode},
              ${nextPlaceId},
              ${nextLatitude ? sql`${nextLatitude}::numeric` : sql`NULL`},
              ${nextLongitude ? sql`${nextLongitude}::numeric` : sql`NULL`},
              ${nextGeoRefreshedAt ? sql`${nextGeoRefreshedAt}::timestamptz` : sql`NULL`},
              ${nextGeocodePrecision},
              ${input.managerName?.trim() || null},
              ${input.contactPhone?.trim() || null},
              ${input.isActive ?? true},
              ${input.defaultCostCentreId ? sql`${input.defaultCostCentreId}::uuid` : sql`NULL`},
              ${input.defaultProfitCentreId ? sql`${input.defaultProfitCentreId}::uuid` : sql`NULL`}
            )
            RETURNING id, name, code, parent_id::text AS "parentId", parent_name AS "parentName",
                      hierarchy_path AS "hierarchyPath", depth, alias,
                      is_default AS "isDefault", is_primary AS "isPrimary",
                      godown_type AS "godownType",
                      allow_direct_stock AS "allowDirectStock",
                      include_in_stock_reports AS "includeInStockReports",
                      include_in_available_stock AS "includeInAvailableStock",
                      rollup_to_parent_reports AS "rollupToParentReports",
                      branch_gstin_id::text AS "branchGstinId",
                      branch_gstin AS "branchGstin",
                      address, city, state_code AS "stateCode", pincode,
                      place_id AS "placeId", latitude::text AS "latitude",
                      longitude::text AS "longitude", geo_refreshed_at::text AS "geoRefreshedAt",
                      geocode_precision AS "geocodePrecision",
                      manager_name AS "managerName", contact_phone AS "contactPhone",
                      is_active AS "isActive",
                      default_cost_centre_id::text AS "defaultCostCentreId",
                      default_profit_centre_id::text AS "defaultProfitCentreId",
                      0 AS "usageCount", 0 AS "childCount"
          `);
          const createdRow = one(created, "Godown");
          const realPath = hierarchyCheck.hierarchyPath.replace(
            tempId,
            createdRow.id,
          );
          await tx.execute(sql`
            UPDATE godown SET hierarchy_path = ${realPath} WHERE id = ${createdRow.id}::uuid
          `);
          createdRow.hierarchyPath = realPath;
          await gdDup.logOverride(createdRow.id);

          // Auto-enable multi_godown_enabled when a company creates its 2nd+ godown
          const gdCount = await tx.execute<{ cnt: number }>(sql`
            SELECT COUNT(*)::int AS cnt FROM godown WHERE company_id = ${scope.companyId}::uuid
          `);
          if ((gdCount[0]?.cnt ?? 0) > 1) {
            await tx.execute(sql`
              UPDATE company SET multi_godown_enabled = true WHERE id = ${scope.companyId}::uuid
            `);
            await tx.execute(sql`
              WITH first_gd AS (
                SELECT id FROM godown
                WHERE company_id = ${scope.companyId}::uuid
                  AND COALESCE(allow_direct_stock, true) = true
                ORDER BY COALESCE(is_default, false) DESC,
                         CASE WHEN lower(name) = 'main location' THEN 0 ELSE 1 END,
                         created_at ASC
                LIMIT 1
              ),
              unassigned_openings AS (
                SELECT stock_item_id,
                       MIN(occurred_on) AS occurred_on,
                       SUM(CASE WHEN direction = 'in' THEN quantity ELSE -quantity END) AS net_qty,
                       SUM(CASE WHEN direction = 'in' THEN value ELSE -value END) AS net_val
                FROM stock_movement
                WHERE company_id = ${scope.companyId}::uuid
                  AND kind = 'opening'
                  AND godown_id IS NULL
                GROUP BY stock_item_id
                HAVING SUM(CASE WHEN direction = 'in' THEN quantity ELSE -quantity END) <> 0
                    OR SUM(CASE WHEN direction = 'in' THEN value ELSE -value END) <> 0
              ),
              out_moves AS (
                INSERT INTO stock_movement (
                  company_id, stock_item_id, godown_id, direction, kind,
                  quantity, rate, value, occurred_on, reference_note, idempotency_key
                )
                SELECT
                  ${scope.companyId}::uuid,
                  u.stock_item_id,
                  NULL,
                  'out',
                  'transfer',
                  ABS(u.net_qty),
                  CASE WHEN ABS(u.net_qty) > 0 THEN ROUND(ABS(u.net_val) / ABS(u.net_qty), 6) ELSE 0 END,
                  ABS(u.net_val),
                  u.occurred_on,
                  'Assign unallocated opening stock to default godown',
                  'gd-assign-out:' || u.stock_item_id::text || ':' || (SELECT id::text FROM first_gd)
                FROM unassigned_openings u
                WHERE (SELECT id FROM first_gd) IS NOT NULL
                ON CONFLICT (company_id, idempotency_key) DO NOTHING
              )
              INSERT INTO stock_movement (
                company_id, stock_item_id, godown_id, direction, kind,
                quantity, rate, value, occurred_on, reference_note, idempotency_key
              )
              SELECT
                ${scope.companyId}::uuid,
                u.stock_item_id,
                (SELECT id FROM first_gd),
                'in',
                'transfer',
                ABS(u.net_qty),
                CASE WHEN ABS(u.net_qty) > 0 THEN ROUND(ABS(u.net_val) / ABS(u.net_qty), 6) ELSE 0 END,
                ABS(u.net_val),
                u.occurred_on,
                'Assign unallocated opening stock to default godown',
                'gd-assign-in:' || u.stock_item_id::text || ':' || (SELECT id::text FROM first_gd)
              FROM unassigned_openings u
              WHERE (SELECT id FROM first_gd) IS NOT NULL
              ON CONFLICT (company_id, idempotency_key) DO NOTHING
            `);
          }
          await writeAudit(tx, scope, {
            action: "create",
            entityType: "godown",
            entityId: createdRow.id,
            changes: {
              after: { name, code, stateCode, godownType, allowDirectStock },
            },
          });
          return createdRow;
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
      const nextPin =
        input.pincode === undefined ? undefined : input.pincode?.trim() || null;
      if (nextPin && !/^\d{6}$/.test(nextPin)) {
        throw new Error("Godown PIN code must be 6 digits.");
      }

      const [existingGd] = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<{
            address: string | null;
            city: string | null;
            stateCode: string | null;
            pincode: string | null;
            placeId: string | null;
            latitude: string | null;
            longitude: string | null;
            geoRefreshedAt: string | null;
            geocodePrecision: string | null;
          }>(sql`
            SELECT address, city, state_code AS "stateCode", pincode,
                   place_id AS "placeId", latitude::text AS "latitude",
                   longitude::text AS "longitude", geo_refreshed_at::text AS "geoRefreshedAt",
                   geocode_precision AS "geocodePrecision"
            FROM godown
            WHERE company_id = ${scope.companyId}::uuid AND id = ${godownId}::uuid
            LIMIT 1
          `),
      );
      if (!existingGd) throw new Error("Godown not found.");

      const nextAddress =
        input.address === undefined
          ? existingGd.address
          : input.address?.trim() || null;
      const nextCity =
        input.city === undefined ? existingGd.city : input.city?.trim() || null;
      const nextPincodeVal =
        nextPin === undefined ? existingGd.pincode : nextPin;

      const prevGdNorm = [
        existingGd.address,
        existingGd.city,
        existingGd.pincode,
      ]
        .map((s) => (s ?? "").trim().toLowerCase())
        .join("|");
      const nextGdNorm = [nextAddress, nextCity, nextPincodeVal]
        .map((s) => (s ?? "").trim().toLowerCase())
        .join("|");
      const gdAddressChanged = nextGdNorm !== prevGdNorm;
      const gdGeoQuery = [nextAddress, nextCity, nextPincodeVal]
        .filter((p) => Boolean(p && p.trim()))
        .join(", ");

      let nextPlaceId =
        input.placeId !== undefined
          ? input.placeId?.trim() || null
          : existingGd.placeId;
      let nextLatitude =
        input.latitude !== undefined
          ? input.latitude?.trim() || null
          : existingGd.latitude;
      let nextLongitude =
        input.longitude !== undefined
          ? input.longitude?.trim() || null
          : existingGd.longitude;
      let nextGeoRefreshedAt =
        input.latitude !== undefined &&
        input.longitude !== undefined &&
        input.latitude &&
        input.longitude
          ? (input.geoRefreshedAt ?? new Date().toISOString())
          : existingGd.geoRefreshedAt;
      let nextGeocodePrecision =
        input.geocodePrecision !== undefined
          ? input.geocodePrecision?.trim() || null
          : existingGd.geocodePrecision;

      if (gdAddressChanged) {
        if (input.latitude && input.longitude) {
          nextGeocodePrecision =
            input.geocodePrecision?.trim() ||
            (nextPlaceId ? "PLACE_ID" : nextGeocodePrecision);
        } else if (gdGeoQuery || input.placeId?.trim()) {
          const resolvedStateCode =
            nextState === undefined ? existingGd.stateCode : nextState;
          const geo = await geocodeIndianAddress(gdGeoQuery, {
            companyId: scope.companyId,
            placeId: input.placeId?.trim() || null,
            city: nextCity,
            stateName: resolvedStateCode
              ? (GST_STATE_MAP.get(resolvedStateCode) ?? null)
              : null,
            pincode: nextPincodeVal,
          });
          nextPlaceId = geo.placeId ?? nextPlaceId;
          nextLatitude = geo.latitude ?? null;
          nextLongitude = geo.longitude ?? null;
          nextGeoRefreshedAt = geo.geoRefreshedAt ?? null;
          nextGeocodePrecision = geo.geocodePrecision ?? null;
        } else {
          nextPlaceId = null;
          nextLatitude = null;
          nextLongitude = null;
          nextGeoRefreshedAt = null;
          nextGeocodePrecision = null;
        }
      }

      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const allGodowns = await tx.execute<{
            id: string;
            name: string;
            code: string | null;
            alias: string | null;
            parentId: string | null;
            allowDirectStock: boolean;
            isDefault: boolean;
          }>(sql`
            SELECT id::text, name, code, alias, parent_id::text AS "parentId",
                   COALESCE(allow_direct_stock, true) AS "allowDirectStock",
                   COALESCE(is_default, false) AS "isDefault"
            FROM godown
            WHERE company_id = ${scope.companyId}::uuid
            FOR UPDATE
          `);
          const locked = allGodowns.find((g) => g.id === godownId);
          if (!locked) throw new Error("Godown not found.");

          const nextParentId =
            input.parentId !== undefined
              ? input.parentId
              : input.parentName !== undefined
                ? (allGodowns.find(
                    (g) =>
                      g.name.toLowerCase() ===
                      (input.parentName ?? "").trim().toLowerCase(),
                  )?.id ?? null)
                : locked.parentId;
          const nextParentName = nextParentId
            ? (allGodowns.find((g) => g.id === nextParentId)?.name ?? null)
            : input.parentName !== undefined
              ? input.parentName?.trim() || null
              : undefined;

          const hierarchyCheck = assertNoHierarchyCycleAndDepth(
            allGodowns,
            godownId,
            nextParentId ?? null,
          );

          const nextDirectStock =
            input.godownType === "sub_godown_group"
              ? false
              : input.allowDirectStock !== undefined
                ? input.allowDirectStock
                : locked.allowDirectStock;

          if (locked.allowDirectStock && !nextDirectStock) {
            const [used] = await tx.execute<{ has_stock: boolean }>(sql`
              SELECT (
                EXISTS (SELECT 1 FROM stock_movement WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
                OR EXISTS (SELECT 1 FROM stock_opening WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
              ) AS has_stock
            `);
            if (used?.has_stock) {
              throw new Error(
                "Cannot mark this godown as Container-Only because it already has stock movements or opening stock. Transfer stock out first.",
              );
            }
          }

          if (input.isDefault === true) {
            if (!nextDirectStock) {
              throw new Error(
                "A container/grouping godown cannot be set as the default godown.",
              );
            }
            await tx.execute(sql`
              UPDATE godown SET is_default = false, updated_at = NOW()
              WHERE company_id = ${scope.companyId}::uuid
                AND id <> ${godownId}::uuid
                AND is_default = true
            `);
          } else if (input.isDefault === false && locked.isDefault) {
            const otherExists = allGodowns.some(
              (g) => g.id !== godownId && g.isDefault,
            );
            if (!otherExists) {
              throw new Error(
                "At least one active godown must remain the default. Set another godown as default first.",
              );
            }
          }

          await enforceDuplicatesInTx(
            tx,
            scope,
            "godown",
            {
              name: input.name !== undefined ? input.name.trim() : locked.name,
              code:
                input.code !== undefined
                  ? input.code?.trim() || null
                  : locked.code,
              alias:
                input.alias !== undefined
                  ? input.alias?.trim() || null
                  : locked.alias,
            },
            {
              excludeId: godownId,
              createdRecordId: godownId,
              acknowledgeSimilar: input.acknowledgeSimilar,
              acknowledgedMatchIds: input.acknowledgedMatchIds,
              enforceSoftAck: input.enforceSoftAck,
            },
          );

          const updated = await tx.execute<GodownRow>(sql`
            UPDATE godown
            SET
              name = ${input.name !== undefined ? input.name.trim() : sql`name`},
              parent_id = ${
                input.parentId !== undefined || input.parentName !== undefined
                  ? nextParentId
                    ? sql`${nextParentId}::uuid`
                    : sql`NULL`
                  : sql`parent_id`
              },
              parent_name = ${
                nextParentName !== undefined
                  ? sql`${nextParentName}`
                  : sql`parent_name`
              },
              hierarchy_path = ${hierarchyCheck.hierarchyPath},
              depth = ${hierarchyCheck.depth},
              alias = ${input.alias !== undefined ? input.alias?.trim() || null : sql`alias`},
              code = ${input.code !== undefined ? input.code?.trim() || null : sql`code`},
              is_default = ${input.isDefault !== undefined ? input.isDefault : sql`is_default`},
              is_primary = ${input.isPrimary !== undefined ? input.isPrimary : sql`is_primary`},
              godown_type = ${input.godownType !== undefined ? input.godownType : sql`godown_type`},
              allow_direct_stock = ${nextDirectStock},
              include_in_stock_reports = ${input.includeInStockReports !== undefined ? input.includeInStockReports : sql`include_in_stock_reports`},
              include_in_available_stock = ${input.includeInAvailableStock !== undefined ? input.includeInAvailableStock : sql`include_in_available_stock`},
              rollup_to_parent_reports = ${input.rollupToParentReports !== undefined ? input.rollupToParentReports : sql`rollup_to_parent_reports`},
              branch_gstin_id = ${
                input.branchGstinId !== undefined
                  ? input.branchGstinId
                    ? sql`${input.branchGstinId}::uuid`
                    : sql`NULL`
                  : sql`branch_gstin_id`
              },
              branch_gstin = ${
                input.branchGstin !== undefined
                  ? input.branchGstin?.trim().toUpperCase() || null
                  : sql`branch_gstin`
              },
              address = ${input.address !== undefined ? input.address?.trim() || null : sql`address`},
              city = ${input.city !== undefined ? input.city?.trim() || null : sql`city`},
              state_code = ${nextState !== undefined ? sql`${nextState}` : sql`state_code`},
              pincode = ${nextPin !== undefined ? sql`${nextPin}` : sql`pincode`},
              place_id = ${nextPlaceId},
              latitude = ${nextLatitude ? sql`${nextLatitude}::numeric` : sql`NULL`},
              longitude = ${nextLongitude ? sql`${nextLongitude}::numeric` : sql`NULL`},
              geo_refreshed_at = ${nextGeoRefreshedAt ? sql`${nextGeoRefreshedAt}::timestamptz` : sql`NULL`},
              geocode_precision = ${nextGeocodePrecision},
              manager_name = ${input.managerName !== undefined ? input.managerName?.trim() || null : sql`manager_name`},
              contact_phone = ${input.contactPhone !== undefined ? input.contactPhone?.trim() || null : sql`contact_phone`},
              is_active = ${input.isActive !== undefined ? input.isActive : sql`is_active`},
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
            WHERE company_id = ${scope.companyId}::uuid AND id = ${godownId}::uuid
            RETURNING id, name, code, parent_id::text AS "parentId", parent_name AS "parentName",
                      hierarchy_path AS "hierarchyPath", depth, alias,
                      is_default AS "isDefault", is_primary AS "isPrimary",
                      godown_type AS "godownType",
                      allow_direct_stock AS "allowDirectStock",
                      include_in_stock_reports AS "includeInStockReports",
                      include_in_available_stock AS "includeInAvailableStock",
                      rollup_to_parent_reports AS "rollupToParentReports",
                      branch_gstin_id::text AS "branchGstinId",
                      branch_gstin AS "branchGstin",
                      address, city, state_code AS "stateCode", pincode,
                      place_id AS "placeId", latitude::text AS "latitude",
                      longitude::text AS "longitude", geo_refreshed_at::text AS "geoRefreshedAt",
                      geocode_precision AS "geocodePrecision",
                      manager_name AS "managerName", contact_phone AS "contactPhone",
                      is_active AS "isActive",
                      default_cost_centre_id::text AS "defaultCostCentreId",
                      default_profit_centre_id::text AS "defaultProfitCentreId",
                      (SELECT COUNT(*) FROM stock_movement m
                        WHERE m.company_id = godown.company_id AND m.godown_id = godown.id)::int
                      AS "usageCount",
                      (SELECT COUNT(*) FROM godown ch
                        WHERE ch.company_id = godown.company_id AND ch.parent_id = godown.id)::int
                      AS "childCount"
          `);

          // Recompute descendant hierarchy_path & depth if parent changed
          const updatedTree = buildHierarchyTree(
            allGodowns.map((g) =>
              g.id === godownId ? { ...g, parentId: nextParentId ?? null } : g,
            ),
          );
          for (const node of updatedTree) {
            if (
              node.node.id !== godownId &&
              node.hierarchyPath.includes(godownId)
            ) {
              await tx.execute(sql`
                UPDATE godown
                SET hierarchy_path = ${node.hierarchyPath}, depth = ${node.depth}
                WHERE company_id = ${scope.companyId}::uuid AND id = ${node.node.id}::uuid
              `);
            }
          }

          await writeAudit(tx, scope, {
            action: "update",
            entityType: "godown",
            entityId: godownId,
            changes: {
              after: input,
              ...(locked.parentId !== (nextParentId ?? null)
                ? {
                    parentMoved: {
                      fromParentId: locked.parentId,
                      toParentId: nextParentId ?? null,
                    },
                  }
                : {}),
            },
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
          const [locked] = await tx.execute<{
            id: string;
            name: string;
            is_default: boolean;
          }>(sql`
            SELECT id::text, name, COALESCE(is_default, false) AS is_default FROM godown
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${godownId}::uuid
            FOR UPDATE
          `);
          if (!locked) return { blocked: false };
          if (locked.is_default) {
            return {
              blocked: true,
              reason:
                "Default godown cannot be deleted. Make another godown default first.",
            };
          }

          const [usage] = await tx.execute<{
            has_children: boolean;
            is_used: boolean;
          }>(sql`
            SELECT
              EXISTS (SELECT 1 FROM godown WHERE company_id = ${scope.companyId}::uuid AND parent_id = ${godownId}::uuid) AS has_children,
              (
                EXISTS (SELECT 1 FROM stock_movement WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
                OR EXISTS (SELECT 1 FROM stock_opening WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
                OR EXISTS (SELECT 1 FROM voucher_stock_line WHERE company_id = ${scope.companyId}::uuid AND godown_id = ${godownId}::uuid)
                OR EXISTS (SELECT 1 FROM stock_item WHERE company_id = ${scope.companyId}::uuid AND default_godown_id = ${godownId}::uuid)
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
          if (usage?.has_children) {
            return {
              blocked: true,
              reason:
                "Sub-godowns exist under this godown. Reassign or remove child godowns first.",
            };
          }
          if (usage?.is_used) {
            return {
              blocked: true,
              reason:
                "This godown is referenced by stock, items, orders, or vouchers. Archive it instead.",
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
      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const caps = await getCpcSchemaCapsInTx(tx);
          return tx.execute<StockGroupRow>(sql`
            SELECT gr.id, gr.name, gr.parent_id AS "parentId",
                   gr.parent_name AS "parentName",
                   gr.hierarchy_path AS "hierarchyPath",
                   COALESCE(gr.depth, 1) AS depth,
                   gr.alias,
                   gr.is_primary AS "isPrimary",
                   COALESCE(gr.should_quantities_be_added, true) AS "shouldQuantitiesBeAdded",
                   gr.default_hsn_sac AS "defaultHsnSac",
                   gr.default_gst_taxability AS "defaultGstTaxability",
                   gr.default_gst_rate::text AS "defaultGstRate",
                   gr.default_valuation_method AS "defaultValuationMethod",
                   COALESCE(gr.is_active, true) AS "isActive",
                   gr.default_cost_centre_id::text AS "defaultCostCentreId",
                   gr.default_profit_centre_id::text AS "defaultProfitCentreId",
                   pc.name AS "defaultProfitCentreName",
                   cc.name AS "defaultCostCentreName",
                   ${
                     caps.hasLineGranularityCols
                       ? sql`gr.default_godown_id::text AS "defaultGodownId", dg.name AS "defaultGodownName",`
                       : sql`NULL::text AS "defaultGodownId", NULL::text AS "defaultGodownName",`
                   }
                   (SELECT COUNT(*) FROM stock_item i
                     WHERE i.company_id = gr.company_id
                       AND i.stock_group_id = gr.id)::int AS "itemCount"
            FROM stock_group gr
              LEFT JOIN profit_centre pc
                ON pc.company_id = gr.company_id AND pc.id = gr.default_profit_centre_id
              LEFT JOIN cost_centre cc
                ON cc.company_id = gr.company_id AND cc.id = gr.default_cost_centre_id
              ${
                caps.hasLineGranularityCols
                  ? sql`LEFT JOIN godown dg ON dg.company_id = gr.company_id AND dg.id = gr.default_godown_id`
                  : sql``
              }
            WHERE gr.company_id = ${scope.companyId}::uuid
            ORDER BY COALESCE(gr.depth, 1) ASC, gr.parent_name NULLS FIRST, gr.name ASC
          `);
        },
      );
      const pathMap = buildFullPathMap(rows);
      return rows.map((r) => ({
        ...r,
        fullPath: pathMap.get(r.id) ?? r.name,
      }));
    },

    async createStockGroup(scope, input) {
      const name = input.name.trim();
      if (!name) throw new Error("Give the group a name.");
      const alias = input.alias?.trim() || null;
      const row = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const allGroups = await tx.execute<{
            id: string;
            name: string;
            parentId: string | null;
          }>(sql`
            SELECT id::text, name, parent_id::text AS "parentId"
            FROM stock_group
            WHERE company_id = ${scope.companyId}::uuid
          `);
          const parentRow = input.parentId
            ? allGroups.find((g) => g.id === input.parentId)
            : undefined;
          if (input.parentId && !parentRow) {
            throw new Error("Parent stock group not found.");
          }
          const tempId = "00000000-0000-0000-0000-000000000000";
          const hierarchyCheck = assertNoHierarchyCycleAndDepth(
            allGroups,
            tempId,
            input.parentId ?? null,
          );

          const sgDup = await enforceDuplicatesInTx(
            tx,
            scope,
            "stock_group",
            {
              name,
              alias,
              parentId: input.parentId ?? null,
            },
            {
              acknowledgeSimilar: input.acknowledgeSimilar,
              acknowledgedMatchIds: input.acknowledgedMatchIds,
              enforceSoftAck: input.enforceSoftAck,
            },
          );

          const caps = await getCpcSchemaCapsInTx(tx);
          const created = await tx.execute<StockGroupRow>(sql`
            INSERT INTO stock_group (
              company_id, name, parent_id, parent_name, depth, alias,
              should_quantities_be_added, default_hsn_sac, default_gst_taxability,
              default_gst_rate, default_valuation_method, is_active,
              default_cost_centre_id, default_profit_centre_id
              ${caps.hasLineGranularityCols ? sql`, default_godown_id` : sql``}
            )
            VALUES (${scope.companyId}::uuid, ${name},
                    ${input.parentId ? sql`${input.parentId}::uuid` : sql`NULL`},
                    ${parentRow?.name ?? null},
                    ${hierarchyCheck.depth},
                    ${alias},
                    ${input.shouldQuantitiesBeAdded ?? true},
                    ${input.defaultHsnSac?.trim() || null},
                    ${input.defaultGstTaxability ?? null},
                    ${input.defaultGstRate ? sql`${input.defaultGstRate}::numeric` : sql`NULL`},
                    ${input.defaultValuationMethod ?? null},
                    ${input.isActive ?? true},
                    ${input.defaultCostCentreId ? sql`${input.defaultCostCentreId}::uuid` : sql`NULL`},
                    ${input.defaultProfitCentreId ? sql`${input.defaultProfitCentreId}::uuid` : sql`NULL`}
                    ${
                      caps.hasLineGranularityCols
                        ? sql`, ${input.defaultGodownId ? sql`${input.defaultGodownId}::uuid` : sql`NULL`}`
                        : sql``
                    })
            RETURNING id, name, parent_id AS "parentId",
                      parent_name AS "parentName",
                      hierarchy_path AS "hierarchyPath", depth,
                      alias, false AS "isPrimary",
                      should_quantities_be_added AS "shouldQuantitiesBeAdded",
                      default_hsn_sac AS "defaultHsnSac",
                      default_gst_taxability AS "defaultGstTaxability",
                      default_gst_rate::text AS "defaultGstRate",
                      default_valuation_method AS "defaultValuationMethod",
                      is_active AS "isActive",
                      default_cost_centre_id::text AS "defaultCostCentreId",
                      default_profit_centre_id::text AS "defaultProfitCentreId",
                      ${
                        caps.hasLineGranularityCols
                          ? sql`default_godown_id::text AS "defaultGodownId",`
                          : sql`NULL::text AS "defaultGodownId",`
                      }
                      0 AS "itemCount"
          `);
          const createdRow = one(created, "Stock group");
          const realPath = hierarchyCheck.hierarchyPath.replace(
            tempId,
            createdRow.id,
          );
          await tx.execute(sql`
            UPDATE stock_group SET hierarchy_path = ${realPath} WHERE id = ${createdRow.id}::uuid
          `);
          createdRow.hierarchyPath = realPath;
          await sgDup.logOverride(createdRow.id);
          await writeAudit(tx, scope, {
            action: "create",
            entityType: "stock_group",
            entityId: createdRow.id,
            changes: {
              after: { name, alias, parentId: input.parentId ?? null },
            },
          });
          return createdRow;
        },
      );
      return row;
    },

    async updateStockGroup(scope, groupId, input) {
      if (input.name !== undefined && !input.name.trim()) {
        throw new Error("Give the group a name.");
      }
      return withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const allGroups = await tx.execute<{
            id: string;
            name: string;
            parentId: string | null;
            isPrimary: boolean;
          }>(sql`
            SELECT id::text, name, parent_id::text AS "parentId", is_primary AS "isPrimary"
            FROM stock_group
            WHERE company_id = ${scope.companyId}::uuid
            FOR UPDATE
          `);
          const locked = allGroups.find((g) => g.id === groupId);
          if (!locked) throw new Error("Stock group not found.");
          if (
            locked.isPrimary &&
            input.name &&
            input.name.trim() !== locked.name
          ) {
            throw new Error("Primary stock group cannot be renamed.");
          }

          const nextParentId =
            input.parentId !== undefined ? input.parentId : locked.parentId;
          const hierarchyCheck = assertNoHierarchyCycleAndDepth(
            allGroups,
            groupId,
            nextParentId ?? null,
          );
          const nextParentName = nextParentId
            ? (allGroups.find((g) => g.id === nextParentId)?.name ?? null)
            : null;

          await enforceDuplicatesInTx(
            tx,
            scope,
            "stock_group",
            {
              name: input.name !== undefined ? input.name.trim() : locked.name,
              alias:
                input.alias !== undefined
                  ? input.alias?.trim() || null
                  : undefined,
              parentId: nextParentId ?? null,
            },
            {
              excludeId: groupId,
              createdRecordId: groupId,
              acknowledgeSimilar: input.acknowledgeSimilar,
              acknowledgedMatchIds: input.acknowledgedMatchIds,
              enforceSoftAck: input.enforceSoftAck,
            },
          );

          const caps = await getCpcSchemaCapsInTx(tx);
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
                input.parentId !== undefined
                  ? sql`${nextParentName}`
                  : sql`parent_name`
              },
              hierarchy_path = ${hierarchyCheck.hierarchyPath},
              depth = ${hierarchyCheck.depth},
              alias = ${
                input.alias !== undefined
                  ? input.alias?.trim() || null
                  : sql`alias`
              },
              should_quantities_be_added = ${
                input.shouldQuantitiesBeAdded !== undefined
                  ? input.shouldQuantitiesBeAdded
                  : sql`should_quantities_be_added`
              },
              default_hsn_sac = ${
                input.defaultHsnSac !== undefined
                  ? input.defaultHsnSac?.trim() || null
                  : sql`default_hsn_sac`
              },
              default_gst_taxability = ${
                input.defaultGstTaxability !== undefined
                  ? input.defaultGstTaxability || null
                  : sql`default_gst_taxability`
              },
              default_gst_rate = ${
                input.defaultGstRate !== undefined
                  ? input.defaultGstRate
                    ? sql`${input.defaultGstRate}::numeric`
                    : sql`NULL`
                  : sql`default_gst_rate`
              },
              default_valuation_method = ${
                input.defaultValuationMethod !== undefined
                  ? input.defaultValuationMethod || null
                  : sql`default_valuation_method`
              },
              is_active = ${
                input.isActive !== undefined ? input.isActive : sql`is_active`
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
              ${
                caps.hasLineGranularityCols &&
                input.defaultGodownId !== undefined
                  ? sql`default_godown_id = ${input.defaultGodownId ? sql`${input.defaultGodownId}::uuid` : sql`NULL`},`
                  : sql``
              }
              updated_at = NOW()
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${groupId}::uuid
            RETURNING id, name, parent_id AS "parentId",
                      parent_name AS "parentName",
                      hierarchy_path AS "hierarchyPath", depth,
                      alias, is_primary AS "isPrimary",
                      should_quantities_be_added AS "shouldQuantitiesBeAdded",
                      default_hsn_sac AS "defaultHsnSac",
                      default_gst_taxability AS "defaultGstTaxability",
                      default_gst_rate::text AS "defaultGstRate",
                      default_valuation_method AS "defaultValuationMethod",
                      is_active AS "isActive",
                      default_cost_centre_id::text AS "defaultCostCentreId",
                      default_profit_centre_id::text AS "defaultProfitCentreId",
                      ${
                        caps.hasLineGranularityCols
                          ? sql`default_godown_id::text AS "defaultGodownId",`
                          : sql`NULL::text AS "defaultGodownId",`
                      }
                      (SELECT COUNT(*) FROM stock_item i
                       WHERE i.company_id = stock_group.company_id
                         AND i.stock_group_id = stock_group.id)::int AS "itemCount"
          `);

          const updatedTree = buildHierarchyTree(
            allGroups.map((g) =>
              g.id === groupId ? { ...g, parentId: nextParentId ?? null } : g,
            ),
          );
          for (const node of updatedTree) {
            if (
              node.node.id !== groupId &&
              node.hierarchyPath.includes(groupId)
            ) {
              await tx.execute(sql`
                UPDATE stock_group
                SET hierarchy_path = ${node.hierarchyPath}, depth = ${node.depth}
                WHERE company_id = ${scope.companyId}::uuid AND id = ${node.node.id}::uuid
              `);
            }
          }

          await writeAudit(tx, scope, {
            action: "update",
            entityType: "stock_group",
            entityId: groupId,
            changes: {
              after: input,
              ...(locked.parentId !== (nextParentId ?? null)
                ? {
                    parentMoved: {
                      fromParentId: locked.parentId,
                      toParentId: nextParentId ?? null,
                    },
                  }
                : {}),
            },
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
      const rows = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        (tx) =>
          tx.execute<StockCategoryRow>(sql`
            SELECT sc.id, sc.name,
                   sc.parent_id::text AS "parentId",
                   COALESCE(psc.name, sc.parent_name) AS "parentName",
                   sc.hierarchy_path AS "hierarchyPath",
                   COALESCE(sc.depth, 1) AS depth,
                   sc.description,
                   sc.alias,
                   COALESCE(sc.is_active, true) AS "isActive",
                   (SELECT COUNT(*) FROM stock_item i
                     WHERE i.company_id = sc.company_id
                       AND i.stock_category_id = sc.id)::int AS "itemCount"
            FROM stock_category sc
              LEFT JOIN stock_category psc ON psc.id = sc.parent_id AND psc.company_id = sc.company_id
            WHERE sc.company_id = ${scope.companyId}::uuid
            ORDER BY COALESCE(sc.depth, 1) ASC, sc.name ASC
          `),
      );
      const pathMap = buildFullPathMap(rows);
      return rows.map((r) => ({
        ...r,
        fullPath: pathMap.get(r.id) ?? r.name,
      }));
    },

    async createStockCategory(scope, input) {
      const name = input.name.trim();
      if (!name) throw new Error("Give the category a name.");
      const alias = input.alias?.trim() || null;
      const description = input.description?.trim() || null;
      const row = await withTenantTx(
        pgClient,
        scope.companyId,
        scope.userId,
        async (tx) => {
          const allCategories = await tx.execute<{
            id: string;
            name: string;
            parentId: string | null;
          }>(sql`
            SELECT id::text, name, parent_id::text AS "parentId"
            FROM stock_category
            WHERE company_id = ${scope.companyId}::uuid
          `);
          let resolvedParentId = input.parentId ?? null;
          let resolvedParentName = input.parentName?.trim() || null;
          if (!resolvedParentId && resolvedParentName) {
            const pMatch = allCategories.find(
              (c) => c.name.toLowerCase() === resolvedParentName!.toLowerCase(),
            );
            if (pMatch) {
              resolvedParentId = pMatch.id;
              resolvedParentName = pMatch.name;
            }
          } else if (resolvedParentId) {
            const pMatch = allCategories.find((c) => c.id === resolvedParentId);
            if (!pMatch) throw new Error("Parent stock category not found.");
            resolvedParentName = pMatch.name;
          }

          const tempId = "00000000-0000-0000-0000-000000000000";
          const hierarchyCheck = assertNoHierarchyCycleAndDepth(
            allCategories,
            tempId,
            resolvedParentId,
          );

          const scDup = await enforceDuplicatesInTx(
            tx,
            scope,
            "stock_category",
            {
              name,
              alias,
              parentId: resolvedParentId,
            },
            {
              acknowledgeSimilar: input.acknowledgeSimilar,
              acknowledgedMatchIds: input.acknowledgedMatchIds,
              enforceSoftAck: input.enforceSoftAck,
            },
          );

          const created = await tx.execute<StockCategoryRow>(sql`
            INSERT INTO stock_category (
              company_id, name, parent_id, parent_name, depth, description, alias, is_active
            )
            VALUES (
              ${scope.companyId}::uuid, ${name},
              ${resolvedParentId ? sql`${resolvedParentId}::uuid` : sql`NULL`},
              ${resolvedParentName},
              ${hierarchyCheck.depth},
              ${description}, ${alias}, ${input.isActive ?? true}
            )
            RETURNING id, name, parent_id::text AS "parentId", parent_name AS "parentName",
                      hierarchy_path AS "hierarchyPath", depth, description, alias,
                      is_active AS "isActive", 0 AS "itemCount"
          `);
          const item = one(created, "The category");
          const realPath = hierarchyCheck.hierarchyPath.replace(
            tempId,
            item.id,
          );
          await tx.execute(sql`
            UPDATE stock_category SET hierarchy_path = ${realPath} WHERE id = ${item.id}::uuid
          `);
          item.hierarchyPath = realPath;
          await scDup.logOverride(item.id);
          await writeAudit(tx, scope, {
            action: "create",
            entityType: "stock_category",
            entityId: item.id,
            changes: {
              after: {
                name,
                parentId: resolvedParentId,
                parentName: resolvedParentName,
                alias,
              },
            },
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
          const allCategories = await tx.execute<{
            id: string;
            name: string;
            parentId: string | null;
          }>(sql`
            SELECT id::text, name, parent_id::text AS "parentId"
            FROM stock_category
            WHERE company_id = ${scope.companyId}::uuid
            FOR UPDATE
          `);
          const locked = allCategories.find((c) => c.id === categoryId);
          if (!locked) throw new Error("Stock category not found.");

          const nextParentId =
            input.parentId !== undefined
              ? input.parentId
              : input.parentName !== undefined
                ? (allCategories.find(
                    (c) =>
                      c.name.toLowerCase() ===
                      (input.parentName ?? "").trim().toLowerCase(),
                  )?.id ?? null)
                : locked.parentId;
          const nextParentName = nextParentId
            ? (allCategories.find((c) => c.id === nextParentId)?.name ?? null)
            : input.parentName !== undefined
              ? input.parentName?.trim() || null
              : undefined;

          const hierarchyCheck = assertNoHierarchyCycleAndDepth(
            allCategories,
            categoryId,
            nextParentId ?? null,
          );

          await enforceDuplicatesInTx(
            tx,
            scope,
            "stock_category",
            {
              name: input.name !== undefined ? input.name.trim() : locked.name,
              alias:
                input.alias !== undefined
                  ? input.alias?.trim() || null
                  : undefined,
              parentId: nextParentId ?? null,
            },
            {
              excludeId: categoryId,
              createdRecordId: categoryId,
              acknowledgeSimilar: input.acknowledgeSimilar,
              acknowledgedMatchIds: input.acknowledgedMatchIds,
              enforceSoftAck: input.enforceSoftAck,
            },
          );

          const updated = await tx.execute<StockCategoryRow>(sql`
            UPDATE stock_category
            SET
              name = ${input.name !== undefined ? input.name.trim() : sql`name`},
              parent_id = ${
                input.parentId !== undefined || input.parentName !== undefined
                  ? nextParentId
                    ? sql`${nextParentId}::uuid`
                    : sql`NULL`
                  : sql`parent_id`
              },
              parent_name = ${
                nextParentName !== undefined
                  ? sql`${nextParentName}`
                  : sql`parent_name`
              },
              hierarchy_path = ${hierarchyCheck.hierarchyPath},
              depth = ${hierarchyCheck.depth},
              description = ${input.description !== undefined ? input.description?.trim() || null : sql`description`},
              alias = ${input.alias !== undefined ? input.alias?.trim() || null : sql`alias`},
              is_active = ${input.isActive !== undefined ? input.isActive : sql`is_active`},
              updated_at = NOW()
            WHERE company_id = ${scope.companyId}::uuid
              AND id = ${categoryId}::uuid
            RETURNING id, name, parent_id::text AS "parentId", parent_name AS "parentName",
                      hierarchy_path AS "hierarchyPath", depth, description, alias,
                      is_active AS "isActive",
                      (SELECT COUNT(*) FROM stock_item i
                       WHERE i.company_id = stock_category.company_id
                         AND i.stock_category_id = stock_category.id)::int AS "itemCount"
          `);

          const updatedTree = buildHierarchyTree(
            allCategories.map((c) =>
              c.id === categoryId
                ? { ...c, parentId: nextParentId ?? null }
                : c,
            ),
          );
          for (const node of updatedTree) {
            if (
              node.node.id !== categoryId &&
              node.hierarchyPath.includes(categoryId)
            ) {
              await tx.execute(sql`
                UPDATE stock_category
                SET hierarchy_path = ${node.hierarchyPath}, depth = ${node.depth}
                WHERE company_id = ${scope.companyId}::uuid AND id = ${node.node.id}::uuid
              `);
            }
          }

          await writeAudit(tx, scope, {
            action: "update",
            entityType: "stock_category",
            entityId: categoryId,
            changes: {
              after: input,
              ...(locked.parentId !== (nextParentId ?? null)
                ? {
                    parentMoved: {
                      fromParentId: locked.parentId,
                      toParentId: nextParentId ?? null,
                    },
                  }
                : {}),
            },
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

          const [usage] = await tx.execute<{
            item_count: number;
            child_count: number;
          }>(sql`
            SELECT
              (SELECT COUNT(*) FROM stock_item WHERE company_id = ${scope.companyId}::uuid AND stock_category_id = ${categoryId}::uuid)::int AS item_count,
              (SELECT COUNT(*) FROM stock_category WHERE company_id = ${scope.companyId}::uuid AND parent_id = ${categoryId}::uuid)::int AS child_count
          `);
          if ((usage?.child_count ?? 0) > 0) {
            return {
              blocked: true,
              reason: "Child stock categories exist under this category.",
            };
          }
          if ((usage?.item_count ?? 0) > 0) {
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
