import Decimal from "decimal.js";
import type { IsoDate } from "./common";
import {
  PACKED_DIMENSIONS_CUSTOM_FIELD_KEY,
  customFieldRowSchema,
  packedDimensionsSchema,
  type CustomFieldRow,
  type ItemBomLineRow,
  type ItemFormData,
  type ItemStatus,
  type ItemSupplierRow,
  type ItemType,
  type ItemVariantRow,
  type OpeningBalanceFormRow,
  type Taxability,
} from "./item-registry";
import type {
  ItemTaxSlabInput,
  ItemUnitConversionRow,
} from "./masters-hierarchy";

export interface CanonicalOpeningBalanceRecord {
  branchGstinId?: string | null;
  branchLabel?: string | null;
  godownId: string | null;
  godownName?: string | null;
  unitId?: string | null;
  batchName?: string | null;
  manufacturingDate?: string | null;
  expiryDate?: string | null;
  quantity: string;
  rate: string;
  value?: string;
  occurredOn?: string | null;
}

export interface CanonicalStockItemRecord {
  id: string;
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
  altRatioNumerator?: number | null;
  altRatioDenominator?: number | null;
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
  openingQuantity?: string | null;
  openingRate?: string | null;
  openingValue?: string | null;
  openingDate?: string | null;
  isBatchWise?: boolean;
  trackExpiry?: boolean;
  shelfLifeDays?: number | null;
  expiryAlertDays?: number | null;
  isSerialWise?: boolean;
  gstRate?: string | null;
  gstSupplyType?: string | null;
  taxInclusive?: boolean;
  isTaxInclusivePurchase?: boolean;
  taxability?: Taxability;
  reverseCharge?: boolean;
  itcEligibility?: string;
  cessRate?: string | null;
  cessPerUnitPaise?: number;
  taxEffectiveFrom?: string | null;
  taxSlabs?: ItemTaxSlabInput[];
  status?: string;
  itemType?: string;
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
  eanUpc?: string | null;
  asin?: string | null;
  mpn?: string | null;
  brand?: string | null;
  countryOfOrigin?: string | null;
  customsTariffDuty?: string | null;
  eInvoiceApplicable?: boolean;
  eWayBillThresholdOverride?: string | null;
  mrpBasedTax?: boolean;
  abatementRate?: string | null;
  isBomActive?: boolean;
  productionUnit?: string | null;
  byProducts?: string | null;
  valuationMethod?: string | null;
  incomeAccountId?: string | null;
  expenseAccountId?: string | null;
  assetAccountId?: string | null;
  stockAccountId?: string | null;
  cogsAccountId?: string | null;
  adjustmentAccountId?: string | null;
  ppvAccountId?: string | null;
  grirAccountId?: string | null;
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
  variants?: ItemVariantRow[];
  bomComponents?: ItemBomLineRow[];
  suppliers?: ItemSupplierRow[];
  unitConversions?: ItemUnitConversionRow[];
  usageCount?: number;
}

export interface CanonicalOpeningBalanceSaveRow {
  branchGstinId?: string | null;
  branchLabel?: string | null;
  godownId: string | null;
  unitId?: string | null;
  batchName?: string | null;
  manufacturingDate?: IsoDate | null;
  expiryDate?: IsoDate | null;
  quantity: string;
  rate?: string;
}

export interface CanonicalItemSavePayload {
  name: string;
  sku: string | null;
  alias: string | null;
  description: string | null;
  stockGroupId: string | null;
  stockCategoryId: string | null;
  defaultGodownId: string | null;
  unitId: string | null;
  altUnit: string | null;
  alternateUnitId: string | null;
  altConversion: string | null;
  altRatioNumerator?: number | null;
  altRatioDenominator?: number | null;
  unitConversions: Array<{
    altUnitId: string;
    factor: string;
    role: "both" | "purchase" | "sales" | "packaging";
    sortOrder: number;
  }>;
  hsnSac: string | null;
  hsnDescription: string | null;
  taxCalculationType: "on_value" | "on_item_rate_slab";
  sellingPrice: string | null;
  buyingPrice: string | null;
  mrp: string | null;
  reorderLevel: string | null;
  reorderQty: string | null;
  minStockLevel: string | null;
  maxStockLevel: string | null;
  minimumOrderQty: string | null;
  reorderMinOrderQty: string | null;
  reorderMaxOrderQty: string | null;
  openingQuantity: string;
  openingRate: string;
  openingDate?: IsoDate;
  godownId: string | null;
  openingBalances?: CanonicalOpeningBalanceSaveRow[];
  gstRate: string | null;
  gstSupplyType: "goods" | "services";
  taxInclusive: boolean;
  isTaxInclusivePurchase: boolean;
  taxability: Taxability;
  isNonGst: boolean;
  isNilRated: boolean;
  isExempt: boolean;
  reverseCharge: boolean;
  itcEligibility: string;
  cessRate: string;
  cessPerUnitPaise: number;
  taxEffectiveFrom: string | null;
  taxSlabs: ItemTaxSlabInput[];
  status: ItemStatus;
  itemType: ItemType;
  preferredSupplierId: string | null;
  supplierPartNumber: string | null;
  salespersonId: string | null;
  salesGroupId: string | null;
  purchasingGroupId: string | null;
  version: number;
  attachments: string[];
  invoiceTemplate: string;
  tags: string[];
  media: string[];
  barcode: string | null;
  eanUpc?: string | null;
  asin?: string | null;
  mpn: string | null;
  brand: string | null;
  countryOfOrigin: string | null;
  customsTariffDuty?: string | null;
  eInvoiceApplicable?: boolean;
  eWayBillThresholdOverride?: string | null;
  mrpBasedTax?: boolean;
  abatementRate?: string | null;
  isBomActive?: boolean;
  productionUnit?: string | null;
  byProducts?: string | null;
  valuationMethod: string;
  incomeAccountId: string | null;
  expenseAccountId: string | null;
  assetAccountId: string | null;
  stockAccountId?: string | null;
  cogsAccountId?: string | null;
  adjustmentAccountId?: string | null;
  ppvAccountId?: string | null;
  grirAccountId?: string | null;
  defaultCostCentreId: string | null;
  defaultProfitCentreId: string | null;
  allowNegativeStock: boolean;
  sellOutOfStock: boolean;
  isBatchWise: boolean;
  trackExpiry: boolean;
  shelfLifeDays: number | null;
  expiryAlertDays: number;
  isSerialWise: boolean;
  minSalesQty: string | null;
  maxSalesQty: string | null;
  salesDescription: string | null;
  purchaseDescription: string | null;
  leadTimeDays: number | null;
  defaultSalesUnit: string | null;
  defaultPurchaseUnit: string | null;
  defaultSalesUnitId: string | null;
  defaultPurchaseUnitId: string | null;
  customFields: string | null;
  notes: string | null;
  openingPoId: string | null;
  openingGrnId: string | null;
  variants: ItemVariantRow[];
  bomComponents: ItemBomLineRow[];
  suppliers: ItemSupplierRow[];
  acknowledgeSimilar?: boolean;
  acknowledgedMatchIds?: string[];
}

export interface OpeningStockSummary {
  totalQuantity: string;
  weightedAverageRate: string;
  totalValue: string;
  rowValues: string[];
}

function safeDecimal(raw: string | null | undefined, fallback = "0"): Decimal {
  if (!raw || !raw.trim()) return new Decimal(fallback);
  try {
    const d = new Decimal(raw.trim());
    return d.isFinite() ? d : new Decimal(fallback);
  } catch {
    return new Decimal(fallback);
  }
}

function trimOrNull(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const t = raw.trim();
  return t.length > 0 ? t : null;
}

export function convertOpeningRowToBase(params: {
  quantity: string;
  rate: string;
  factor?: string | number | null;
}): { baseQuantity: string; baseRate: string; lineValue: string } {
  const qty = safeDecimal(params.quantity, "0");
  const rate = safeDecimal(params.rate, "0");
  const factor = safeDecimal(
    params.factor !== null && params.factor !== undefined
      ? String(params.factor)
      : "1",
    "1",
  );
  const effectiveFactor = factor.gt(0) ? factor : new Decimal(1);
  const baseQty = qty.gt(0) ? qty.times(effectiveFactor) : new Decimal(0);
  const lineVal =
    qty.gt(0) && rate.gte(0)
      ? new Decimal(qty.times(rate).toFixed(2))
      : new Decimal(0);
  const baseRate = baseQty.gt(0) ? rate.div(effectiveFactor) : rate;
  return {
    baseQuantity: baseQty.toFixed(4),
    baseRate: baseRate.toFixed(2),
    lineValue: lineVal.toFixed(2),
  };
}

export function summarizeOpeningStockRows(
  rows: ReadonlyArray<
    Pick<OpeningBalanceFormRow, "quantity" | "rate"> & {
      unitId?: string | null;
    }
  >,
  fallbackRate?: string | null,
  unitFactorsByUnitId?: ReadonlyMap<string, string>,
): OpeningStockSummary {
  let totalQty = new Decimal(0);
  let totalVal = new Decimal(0);
  const rowValues: string[] = [];

  for (const row of rows) {
    const qty = safeDecimal(row.quantity, "0");
    const rate = safeDecimal(row.rate || fallbackRate, "0");
    const rawFactor =
      row.unitId && unitFactorsByUnitId
        ? unitFactorsByUnitId.get(row.unitId)
        : undefined;
    const factor = safeDecimal(rawFactor, "1");
    const effectiveFactor = factor.gt(0) ? factor : new Decimal(1);
    const baseQty = qty.gt(0) ? qty.times(effectiveFactor) : new Decimal(0);
    const lineVal = qty.gt(0) && rate.gte(0) ? qty.times(rate) : new Decimal(0);
    const roundedLine = new Decimal(lineVal.toFixed(2));
    rowValues.push(roundedLine.toFixed(2));
    if (baseQty.gt(0)) {
      totalQty = totalQty.plus(baseQty);
      totalVal = totalVal.plus(roundedLine);
    }
  }

  const weightedAverageRate = totalQty.gt(0)
    ? totalVal.div(totalQty).toFixed(2)
    : safeDecimal(fallbackRate, "0.00").toFixed(2);

  return {
    totalQuantity: totalQty.toFixed(4),
    weightedAverageRate,
    totalValue: totalVal.toFixed(2),
    rowValues,
  };
}

export interface DuplicateOpeningAllocationGroup {
  key: string;
  godownId: string | null;
  batchName: string | null;
  indices: number[];
}

export function findDuplicateOpeningAllocations(
  rows: ReadonlyArray<
    Pick<OpeningBalanceFormRow, "godownId" | "batchName" | "quantity">
  >,
): DuplicateOpeningAllocationGroup[] {
  const buckets = new Map<
    string,
    { godownId: string | null; batchName: string | null; indices: number[] }
  >();
  rows.forEach((row, index) => {
    const qty = safeDecimal(row.quantity, "0");
    if (qty.lte(0)) return;
    const gid = row.godownId?.trim() || null;
    const batch = row.batchName?.trim() || null;
    const key = `${gid ?? "__primary__"}::${(batch ?? "").toLowerCase()}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.indices.push(index);
    } else {
      buckets.set(key, { godownId: gid, batchName: batch, indices: [index] });
    }
  });
  return Array.from(buckets.entries())
    .filter(([, group]) => group.indices.length > 1)
    .map(([key, group]) => ({ key, ...group }));
}

export function mergeDuplicateOpeningRows(
  rows: ReadonlyArray<OpeningBalanceFormRow>,
  fallbackRate?: string | null,
  baseUnitId?: string | null,
  unitFactorsByUnitId?: ReadonlyMap<string, string>,
): OpeningBalanceFormRow[] {
  const merged = new Map<
    string,
    {
      template: OpeningBalanceFormRow;
      baseQty: Decimal;
      totalValue: Decimal;
    }
  >();

  for (const row of rows) {
    const gid = row.godownId?.trim() || null;
    const batch = row.batchName?.trim() || null;
    const key = `${gid ?? "__primary__"}::${(batch ?? "").toLowerCase()}`;
    const rawFactor =
      row.unitId && unitFactorsByUnitId
        ? unitFactorsByUnitId.get(row.unitId)
        : undefined;
    const conv = convertOpeningRowToBase({
      quantity: row.quantity || "0",
      rate: row.rate || fallbackRate || "0.00",
      factor: rawFactor,
    });
    const rowBaseQty = new Decimal(conv.baseQuantity);
    const rowVal = new Decimal(conv.lineValue);
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, {
        template: {
          ...row,
          godownId: gid,
          batchName: batch,
          unitId:
            row.unitId && rawFactor
              ? (baseUnitId ?? null)
              : (row.unitId ?? baseUnitId ?? null),
        },
        baseQty: rowBaseQty,
        totalValue: rowVal,
      });
    } else {
      existing.baseQty = existing.baseQty.plus(rowBaseQty);
      existing.totalValue = existing.totalValue.plus(rowVal);
      if (!existing.template.manufacturingDate && row.manufacturingDate) {
        existing.template.manufacturingDate = row.manufacturingDate;
      }
      if (!existing.template.expiryDate && row.expiryDate) {
        existing.template.expiryDate = row.expiryDate;
      }
      if (row.unitId !== existing.template.unitId) {
        existing.template.unitId = baseUnitId ?? null;
      }
    }
  }

  return Array.from(merged.values()).map((entry) => {
    const qty = entry.baseQty;
    const avgRate = qty.gt(0)
      ? entry.totalValue.div(qty).toFixed(2)
      : safeDecimal(entry.template.rate || fallbackRate, "0.00").toFixed(2);
    return {
      ...entry.template,
      quantity: qty.toFixed(4),
      rate: avgRate,
    };
  });
}

export function computeBatchExpiryStatus(
  expiryDate: string | null | undefined,
  asOfDate: string,
  alertDays = 30,
): {
  status: "expired" | "expiring_soon" | "healthy" | "no_expiry";
  daysToExpiry: number | null;
} {
  if (!expiryDate) {
    return { status: "no_expiry", daysToExpiry: null };
  }
  const expMs = Date.parse(`${expiryDate}T00:00:00Z`);
  const refMs = Date.parse(`${asOfDate}T00:00:00Z`);
  if (!Number.isFinite(expMs) || !Number.isFinite(refMs)) {
    return { status: "no_expiry", daysToExpiry: null };
  }
  const daysToExpiry = Math.round((expMs - refMs) / 86_400_000);
  if (daysToExpiry < 0) {
    return { status: "expired", daysToExpiry };
  }
  if (daysToExpiry <= Math.max(0, alertDays)) {
    return { status: "expiring_soon", daysToExpiry };
  }
  return { status: "healthy", daysToExpiry };
}

function parseCustomFieldsJson(raw: string | null | undefined): {
  customFields: CustomFieldRow[];
  packedDimensions: ItemFormData["packedDimensions"];
} {
  const customFields: CustomFieldRow[] = [];
  let packedDimensions: ItemFormData["packedDimensions"] = {
    length: "",
    width: "",
    height: "",
    unit: "cm",
  };

  if (!raw) return { customFields, packedDimensions };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { customFields, packedDimensions };
    for (const field of parsed) {
      const result = customFieldRowSchema.safeParse(field);
      if (!result.success) continue;
      if (result.data.key === PACKED_DIMENSIONS_CUSTOM_FIELD_KEY) {
        try {
          const dimensions = packedDimensionsSchema.safeParse(
            JSON.parse(result.data.value),
          );
          if (dimensions.success) packedDimensions = dimensions.data;
        } catch {
          // Ignore malformed legacy dimensions JSON.
        }
      } else {
        customFields.push(result.data);
      }
    }
  } catch {
    // Ignore malformed customFields JSON.
  }

  return { customFields, packedDimensions };
}

export function mapStockItemRecordToFormData(
  item: CanonicalStockItemRecord,
  options?: {
    openingBalances?: readonly CanonicalOpeningBalanceRecord[];
    booksBeginDate?: string;
  },
): ItemFormData {
  const { customFields, packedDimensions } = parseCustomFieldsJson(
    item.customFields,
  );
  const openingRecords = options?.openingBalances ?? [];
  const defaultDate =
    openingRecords.find((r) => Boolean(r.occurredOn))?.occurredOn ??
    item.openingDate ??
    options?.booksBeginDate ??
    "2026-04-01";

  const hydratedOpeningRows: OpeningBalanceFormRow[] =
    openingRecords.length > 0
      ? openingRecords.map((r, idx) => ({
          key: `opening-${idx}-${r.godownId ?? "primary"}`,
          branchGstinId: r.branchGstinId ?? null,
          branchLabel: r.branchLabel ?? null,
          godownId: r.godownId ?? null,
          batchName: r.batchName ?? null,
          manufacturingDate: r.manufacturingDate ?? null,
          expiryDate: r.expiryDate ?? null,
          quantity: r.quantity ?? "0",
          rate: r.rate ?? item.openingRate ?? item.buyingPrice ?? "0.00",
        }))
      : safeDecimal(item.openingQuantity, "0").gt(0)
        ? [
            {
              key: `opening-0-${item.defaultGodownId ?? "primary"}`,
              branchGstinId: null,
              branchLabel: null,
              godownId: item.defaultGodownId ?? null,
              batchName: null,
              manufacturingDate: null,
              expiryDate: null,
              quantity: item.openingQuantity ?? "0",
              rate: item.openingRate ?? item.buyingPrice ?? "0.00",
            },
          ]
        : [];

  const summary =
    hydratedOpeningRows.length > 0
      ? summarizeOpeningStockRows(
          hydratedOpeningRows,
          item.openingRate ?? item.buyingPrice ?? "0.00",
        )
      : null;

  const firstGodownId =
    hydratedOpeningRows.find((r) => Boolean(r.godownId))?.godownId ??
    item.defaultGodownId ??
    null;

  const normalizedMinOrder =
    trimOrNull(item.reorderMinOrderQty) ?? trimOrNull(item.minimumOrderQty);
  const normalizedMaxOrder = trimOrNull(item.reorderMaxOrderQty);

  const normalizedBatchWise =
    Boolean(item.isBatchWise) || Boolean(item.trackExpiry);
  const normalizedSerialWise = Boolean(item.isSerialWise);

  const unitConversions = (item.unitConversions ?? []).map((conv, idx) => ({
    altUnitId: conv.altUnitId,
    factor: conv.factor,
    parentUnitId: conv.parentUnitId ?? null,
    parentFactor: conv.parentFactor ?? null,
    purchaseRate: conv.purchaseRate ?? null,
    salesRate: conv.salesRate ?? null,
    role: conv.role ?? "both",
    sortOrder: conv.sortOrder ?? idx,
  }));

  return {
    id: item.id,
    version: item.version ?? 1,
    name: item.name || "",
    itemType: (item.itemType as ItemType) || "stock",
    status: (item.status as ItemStatus) || "active",
    stockGroupId: item.stockGroupId || null,
    stockCategoryId: item.stockCategoryId || null,
    defaultGodownId: item.defaultGodownId || firstGodownId || null,
    sku: item.sku || null,
    partNumber: item.mpn || item.sku || null,
    alias: item.alias || null,
    description: item.description || null,
    media: item.media || [],

    unitId: item.unitId || null,
    hasAltUnit:
      Boolean(item.altUnit) ||
      Boolean(item.alternateUnitId) ||
      unitConversions.length > 0,
    altUnitId: item.alternateUnitId || unitConversions[0]?.altUnitId || null,
    altUnitName: item.altUnit || null,
    altUnit: item.altUnit || null,
    altConversion: item.altConversion || unitConversions[0]?.factor || null,
    altRatioNumerator: item.altRatioNumerator ?? null,
    altRatioDenominator: item.altRatioDenominator ?? null,
    unitConversions,
    defaultSalesUnit: item.defaultSalesUnit || null,
    defaultPurchaseUnit: item.defaultPurchaseUnit || null,
    defaultSalesUnitId: item.defaultSalesUnitId || null,
    defaultPurchaseUnitId: item.defaultPurchaseUnitId || null,
    packedDimensions,

    sellingPrice: item.sellingPrice || null,
    buyingPrice: item.buyingPrice || null,
    mrp: item.mrp || null,
    taxInclusive: Boolean(item.taxInclusive),

    openingQuantity: summary?.totalQuantity ?? item.openingQuantity ?? "0",
    openingRate: summary?.weightedAverageRate ?? item.openingRate ?? "0.00",
    openingValue: summary?.totalValue ?? item.openingValue ?? "0.00",
    openingDate: defaultDate,
    godownId: firstGodownId,
    openingBalances: hydratedOpeningRows,
    openingPoId: item.openingPoId ?? null,
    openingGrnId: item.openingGrnId ?? null,

    hsnSac: item.hsnSac || null,
    hsnDescription: item.hsnDescription || null,
    taxCalculationType: item.taxCalculationType ?? "on_value",
    taxability: item.taxability || "taxable",
    gstRate: item.gstRate || null,
    gstSupplyType: item.gstSupplyType === "services" ? "services" : "goods",
    isTaxInclusivePurchase: Boolean(item.isTaxInclusivePurchase),
    cessRate: item.cessRate || "0.00",
    cessPerUnitPaise: Number(item.cessPerUnitPaise ?? 0),
    taxEffectiveFrom: item.taxEffectiveFrom ?? null,
    taxSlabs: item.taxSlabs ?? [],
    reverseCharge: Boolean(item.reverseCharge),
    itcEligibility:
      (item.itcEligibility as "eligible" | "ineligible" | "blocked") ||
      "eligible",
    isManualTaxAcknowledged: false,

    minSalesQty: item.minSalesQty || null,
    maxSalesQty: item.maxSalesQty || null,
    salesDescription: item.salesDescription || null,
    salesGroupId: item.salesGroupId || null,
    salespersonId: item.salespersonId || null,
    invoiceTemplate: item.invoiceTemplate || "standard",

    preferredSupplierId: item.preferredSupplierId || null,
    supplierPartNumber: item.supplierPartNumber || null,
    purchaseDescription: item.purchaseDescription || null,
    leadTimeDays: item.leadTimeDays ?? null,
    minOrderQty: normalizedMinOrder,
    minimumOrderQty: normalizedMinOrder,
    purchasingGroupId: item.purchasingGroupId || null,
    suppliers: item.suppliers || [],

    trackInventory: item.itemType !== "service",
    allowNegativeStock: Boolean(item.allowNegativeStock),
    sellOutOfStock: Boolean(item.sellOutOfStock),
    isBatchWise: normalizedBatchWise,
    isSerialWise: normalizedSerialWise,
    reorderLevel: item.reorderLevel || null,
    reorderQuantity: item.reorderQty || null,
    safetyStock: item.minStockLevel || null,
    maxStockLevel: item.maxStockLevel || null,
    reorderMinOrderQty: normalizedMinOrder,
    reorderMaxOrderQty: normalizedMaxOrder,
    hasBatchTracking: normalizedBatchWise,
    hasSerialTracking: normalizedSerialWise,
    trackExpiry: Boolean(item.trackExpiry),
    shelfLifeDays: item.shelfLifeDays ?? null,
    expiryAlertDays: Number(item.expiryAlertDays ?? 30),

    incomeAccountId: item.incomeAccountId || null,
    expenseAccountId: item.expenseAccountId || null,
    assetAccountId: item.assetAccountId || null,
    stockAccountId: item.stockAccountId || null,
    cogsAccountId: item.cogsAccountId || null,
    adjustmentAccountId: item.adjustmentAccountId || null,
    ppvAccountId: item.ppvAccountId || null,
    grirAccountId: item.grirAccountId || null,
    defaultCostCentreId: item.defaultCostCentreId || null,
    defaultProfitCentreId: item.defaultProfitCentreId || null,
    valuationMethod:
      item.valuationMethod === "fifo"
        ? "fifo"
        : item.valuationMethod === "fefo"
          ? "fefo"
          : item.valuationMethod === "standard"
            ? "standard"
            : "weighted_average",
    standardCost: item.buyingPrice || null,

    variants: item.variants || [],
    isBomActive:
      item.isBomActive ??
      Boolean(item.bomComponents && item.bomComponents.length > 0),
    productionUnit: item.productionUnit || "1 Unit",
    byProducts: item.byProducts || null,
    bomComponents: item.bomComponents || [],

    countryOfOrigin: item.countryOfOrigin || "IN",
    customsTariffDuty: item.customsTariffDuty ?? null,
    eInvoiceApplicable: item.eInvoiceApplicable ?? true,
    eWayBillThresholdOverride: item.eWayBillThresholdOverride ?? null,
    mrpBasedTax: Boolean(item.mrpBasedTax),
    abatementRate: item.abatementRate || "0.00",

    barcode: item.barcode || null,
    eanUpc: item.eanUpc ?? null,
    mpn: item.mpn || null,
    brand: item.brand || null,
    asin: item.asin ?? null,
    attachments: item.attachments || [],
    customFields,
    notes: item.notes || null,
    tags: item.tags || [],
  };
}

export function mapFormDataToItemSavePayload(
  validData: ItemFormData,
  options?: {
    units?: ReadonlyArray<{ id: string; name: string; symbol?: string | null }>;
    openingLocked?: boolean;
    acknowledgeSimilar?: boolean;
    acknowledgedMatchIds?: string[];
  },
): CanonicalItemSavePayload {
  const hasPackedDimensions = Boolean(
    validData.packedDimensions.length ||
    validData.packedDimensions.width ||
    validData.packedDimensions.height,
  );
  const persistedCustomFields = [
    ...validData.customFields.filter(
      (field) => field.key !== PACKED_DIMENSIONS_CUSTOM_FIELD_KEY,
    ),
    ...(hasPackedDimensions
      ? [
          {
            key: PACKED_DIMENSIONS_CUSTOM_FIELD_KEY,
            value: JSON.stringify(validData.packedDimensions),
            type: "text" as const,
          },
        ]
      : []),
  ];

  const firstConv = validData.unitConversions[0];
  const firstConvUnit =
    firstConv && options?.units
      ? options.units.find((u) => u.id === firstConv.altUnitId)
      : undefined;

  const isService = validData.itemType === "service";
  const trackExpiry = isService ? false : Boolean(validData.trackExpiry);
  const isBatchWise = isService
    ? false
    : Boolean(
        validData.isBatchWise || validData.hasBatchTracking || trackExpiry,
      );
  const isSerialWise = isService
    ? false
    : Boolean(validData.isSerialWise || validData.hasSerialTracking);

  const normalizedMinOrder =
    trimOrNull(validData.reorderMinOrderQty) ??
    trimOrNull(validData.minimumOrderQty) ??
    trimOrNull(validData.minOrderQty);
  const normalizedMaxOrder = trimOrNull(validData.reorderMaxOrderQty);

  const positiveOpeningRows =
    !isService && validData.openingBalances.length > 0
      ? validData.openingBalances.filter((r) =>
          safeDecimal(r.quantity, "0").gt(0),
        )
      : [];

  const unitFactorsByUnitId = new Map<string, string>();
  for (const c of validData.unitConversions) {
    if (c.altUnitId && c.factor) {
      unitFactorsByUnitId.set(c.altUnitId, c.factor);
    }
  }

  const openingSummary =
    positiveOpeningRows.length > 0
      ? summarizeOpeningStockRows(
          positiveOpeningRows,
          validData.openingRate || validData.buyingPrice || "0.00",
          unitFactorsByUnitId,
        )
      : null;

  const openingQty = isService
    ? "0.0000"
    : openingSummary
      ? openingSummary.totalQuantity
      : safeDecimal(validData.openingQuantity, "0").toFixed(4);
  const openingRate = isService
    ? "0.00"
    : openingSummary
      ? openingSummary.weightedAverageRate
      : safeDecimal(
          validData.openingRate || validData.buyingPrice,
          "0",
        ).toFixed(2);

  const primaryOpeningGodownId =
    positiveOpeningRows.find((r) => Boolean(r.godownId))?.godownId ??
    trimOrNull(validData.godownId);

  const openingBalancesPayload: CanonicalOpeningBalanceSaveRow[] | undefined =
    isService || options?.openingLocked
      ? undefined
      : positiveOpeningRows.length > 0
        ? positiveOpeningRows.map((r) => {
            const rawFactor = r.unitId
              ? unitFactorsByUnitId.get(r.unitId)
              : undefined;
            const conv = convertOpeningRowToBase({
              quantity: r.quantity || "0",
              rate:
                r.rate ||
                validData.openingRate ||
                validData.buyingPrice ||
                "0.00",
              factor: rawFactor,
            });
            return {
              branchGstinId: trimOrNull(r.branchGstinId),
              branchLabel: trimOrNull(r.branchLabel),
              godownId:
                trimOrNull(r.godownId) ?? trimOrNull(validData.godownId),
              batchName: trimOrNull(r.batchName),
              manufacturingDate: trimOrNull(r.manufacturingDate),
              expiryDate: trimOrNull(r.expiryDate),
              quantity: conv.baseQuantity,
              rate: conv.baseRate,
            };
          })
        : safeDecimal(openingQty, "0").gt(0)
          ? [
              {
                godownId: primaryOpeningGodownId,
                quantity: openingQty,
                rate: openingRate,
              },
            ]
          : [];

  return {
    name: validData.name.trim(),
    sku: trimOrNull(validData.sku) ?? trimOrNull(validData.partNumber),
    alias: trimOrNull(validData.alias),
    description: trimOrNull(validData.description),
    stockGroupId: trimOrNull(validData.stockGroupId),
    stockCategoryId: trimOrNull(validData.stockCategoryId),
    defaultGodownId:
      trimOrNull(validData.defaultGodownId) ?? primaryOpeningGodownId,
    unitId: trimOrNull(validData.unitId),
    altUnit:
      validData.unitConversions.length > 0
        ? (firstConvUnit?.symbol ?? firstConvUnit?.name ?? null)
        : null,
    alternateUnitId:
      validData.unitConversions.length > 0
        ? (firstConv?.altUnitId ?? null)
        : null,
    altConversion:
      validData.unitConversions.length > 0 ? (firstConv?.factor ?? null) : null,
    altRatioNumerator: validData.altRatioNumerator ?? null,
    altRatioDenominator: validData.altRatioDenominator ?? null,
    unitConversions: validData.unitConversions.map((c, idx) => ({
      altUnitId: c.altUnitId,
      parentUnitId: trimOrNull(c.parentUnitId),
      parentFactor: trimOrNull(c.parentFactor),
      purchaseRate: trimOrNull(c.purchaseRate),
      salesRate: trimOrNull(c.salesRate),
      factor: c.factor,
      role: c.role ?? "both",
      sortOrder: idx,
    })),
    hsnSac: trimOrNull(validData.hsnSac),
    hsnDescription: trimOrNull(validData.hsnDescription),
    taxCalculationType: validData.taxCalculationType ?? "on_value",
    sellingPrice: trimOrNull(validData.sellingPrice),
    buyingPrice: trimOrNull(validData.buyingPrice),
    mrp: trimOrNull(validData.mrp),
    reorderLevel: trimOrNull(validData.reorderLevel),
    reorderQty: trimOrNull(validData.reorderQuantity),
    minStockLevel: trimOrNull(validData.safetyStock),
    maxStockLevel: trimOrNull(validData.maxStockLevel),
    minimumOrderQty: normalizedMinOrder,
    reorderMinOrderQty: normalizedMinOrder,
    reorderMaxOrderQty: normalizedMaxOrder,
    openingQuantity: openingQty,
    openingRate,
    openingDate: trimOrNull(validData.openingDate) ?? undefined,
    godownId: primaryOpeningGodownId,
    ...(openingBalancesPayload !== undefined
      ? { openingBalances: openingBalancesPayload }
      : {}),
    gstRate: trimOrNull(validData.gstRate),
    gstSupplyType: validData.gstSupplyType,
    taxInclusive: Boolean(validData.taxInclusive),
    isTaxInclusivePurchase: Boolean(validData.isTaxInclusivePurchase),
    taxability: validData.taxability,
    isNonGst: validData.taxability === "non_gst",
    isNilRated: validData.taxability === "nil_rated",
    isExempt: validData.taxability === "exempt",
    reverseCharge: Boolean(validData.reverseCharge),
    itcEligibility: validData.itcEligibility,
    cessRate: trimOrNull(validData.cessRate) ?? "0.00",
    cessPerUnitPaise: Number(validData.cessPerUnitPaise ?? 0),
    taxEffectiveFrom: trimOrNull(validData.taxEffectiveFrom),
    taxSlabs: validData.taxSlabs ?? [],
    status: validData.status,
    itemType: validData.itemType,
    preferredSupplierId: trimOrNull(validData.preferredSupplierId),
    supplierPartNumber: trimOrNull(validData.supplierPartNumber),
    salespersonId: trimOrNull(validData.salespersonId),
    salesGroupId: trimOrNull(validData.salesGroupId),
    purchasingGroupId: trimOrNull(validData.purchasingGroupId),
    version: validData.version,
    attachments: validData.attachments || [],
    invoiceTemplate: validData.invoiceTemplate,
    tags: validData.tags || [],
    media: validData.media || [],
    barcode: trimOrNull(validData.barcode),
    eanUpc: trimOrNull(validData.eanUpc),
    asin: trimOrNull(validData.asin),
    mpn: trimOrNull(validData.mpn) ?? trimOrNull(validData.partNumber),
    brand: trimOrNull(validData.brand),
    countryOfOrigin: trimOrNull(validData.countryOfOrigin),
    customsTariffDuty: trimOrNull(validData.customsTariffDuty),
    eInvoiceApplicable: validData.eInvoiceApplicable ?? true,
    eWayBillThresholdOverride: trimOrNull(validData.eWayBillThresholdOverride),
    mrpBasedTax: Boolean(validData.mrpBasedTax),
    abatementRate: trimOrNull(validData.abatementRate) ?? "0.00",
    isBomActive: Boolean(validData.isBomActive),
    productionUnit: trimOrNull(validData.productionUnit) ?? "1 Unit",
    byProducts: trimOrNull(validData.byProducts),
    valuationMethod: validData.valuationMethod,
    incomeAccountId: trimOrNull(validData.incomeAccountId),
    expenseAccountId: trimOrNull(validData.expenseAccountId),
    assetAccountId: trimOrNull(validData.assetAccountId),
    stockAccountId: trimOrNull(validData.stockAccountId),
    cogsAccountId: trimOrNull(validData.cogsAccountId),
    adjustmentAccountId: trimOrNull(validData.adjustmentAccountId),
    ppvAccountId: trimOrNull(validData.ppvAccountId),
    grirAccountId: trimOrNull(validData.grirAccountId),
    defaultCostCentreId: trimOrNull(validData.defaultCostCentreId),
    defaultProfitCentreId: trimOrNull(validData.defaultProfitCentreId),
    allowNegativeStock: Boolean(validData.allowNegativeStock),
    sellOutOfStock: Boolean(validData.sellOutOfStock),
    isBatchWise,
    trackExpiry,
    shelfLifeDays: validData.shelfLifeDays ?? null,
    expiryAlertDays: Number(validData.expiryAlertDays ?? 30),
    isSerialWise,
    minSalesQty: trimOrNull(validData.minSalesQty),
    maxSalesQty: trimOrNull(validData.maxSalesQty),
    salesDescription: trimOrNull(validData.salesDescription),
    purchaseDescription: trimOrNull(validData.purchaseDescription),
    leadTimeDays: validData.leadTimeDays ?? null,
    defaultSalesUnit:
      trimOrNull(validData.defaultSalesUnitId) && options?.units
        ? (() => {
            const u = options.units.find(
              (x) => x.id === trimOrNull(validData.defaultSalesUnitId),
            );
            return u
              ? u.symbol || u.name
              : trimOrNull(validData.defaultSalesUnit);
          })()
        : trimOrNull(validData.defaultSalesUnit),
    defaultPurchaseUnit:
      trimOrNull(validData.defaultPurchaseUnitId) && options?.units
        ? (() => {
            const u = options.units.find(
              (x) => x.id === trimOrNull(validData.defaultPurchaseUnitId),
            );
            return u
              ? u.symbol || u.name
              : trimOrNull(validData.defaultPurchaseUnit);
          })()
        : trimOrNull(validData.defaultPurchaseUnit),
    defaultSalesUnitId: trimOrNull(validData.defaultSalesUnitId),
    defaultPurchaseUnitId: trimOrNull(validData.defaultPurchaseUnitId),
    customFields:
      persistedCustomFields.length > 0
        ? JSON.stringify(persistedCustomFields)
        : null,
    notes: trimOrNull(validData.notes),
    openingPoId: trimOrNull(validData.openingPoId),
    openingGrnId: trimOrNull(validData.openingGrnId),
    variants: validData.variants || [],
    bomComponents: validData.bomComponents || [],
    suppliers: validData.suppliers || [],
    ...(options?.acknowledgeSimilar !== undefined
      ? { acknowledgeSimilar: options.acknowledgeSimilar }
      : {}),
    ...(options?.acknowledgedMatchIds !== undefined
      ? { acknowledgedMatchIds: options.acknowledgedMatchIds }
      : {}),
  };
}
