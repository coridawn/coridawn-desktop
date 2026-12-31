import Decimal from "decimal.js";
import type { FlowId, FlowLine } from "@coridawn/services/transactions/flows";
import {
  resolveItemUnitHierarchy,
  resolveUnitRate,
} from "@coridawn/services/inventory/unit-conversion";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import type { TaxRateOption } from "../../../types";

type StockItemBadge = {
  label: string;
  variant: "outline" | "warning-light" | "destructive-light";
};

export function getStockItemOptionState(
  item: StockItemOption,
  flowId: FlowId,
): { disabled: boolean; badge?: StockItemBadge } {
  const stockQuantity =
    item.itemType === "stock" ? new Decimal(item.currentStock) : null;
  const isOutOfStock =
    flowId === "sale" &&
    stockQuantity !== null &&
    !item.allowNegativeStock &&
    stockQuantity.lte(0);

  if (!item.isActive) {
    return {
      disabled: true,
      badge: { label: "Inactive", variant: "outline" },
    };
  }
  if (isOutOfStock) {
    return {
      disabled: true,
      badge: { label: "Out of stock", variant: "destructive-light" },
    };
  }

  const isLowStock =
    stockQuantity !== null &&
    item.reorderLevel !== null &&
    stockQuantity.gt(0) &&
    stockQuantity.lte(new Decimal(item.reorderLevel));

  return {
    disabled: false,
    ...(isLowStock
      ? { badge: { label: "Low stock", variant: "warning-light" as const } }
      : {}),
  };
}

export function getStockItemSelection(
  item: StockItemOption,
  flowId: FlowId,
  line: FlowLine,
  defaultLedgerId: string,
  taxRates: TaxRateOption[],
): {
  line: Partial<FlowLine>;
  meta: {
    hsnSac: string;
    unit: string;
    unitId?: string | null;
    conversionFactor?: string | null;
  };
} {
  const isSalesFlow = flowId === "sale" || flowId === "sale-return";
  const txKind = isSalesFlow ? "sale" : "purchase";
  const itemAccountId = isSalesFlow
    ? item.incomeAccountId
    : item.expenseAccountId;
  const gstRate = item.gstRate;
  const matchedTaxRate = gstRate
    ? taxRates.find((taxRate) =>
        new Decimal(taxRate.rate).eq(new Decimal(gstRate)),
      )
    : undefined;

  const hierarchy = resolveItemUnitHierarchy({
    unitId: item.unitId,
    baseUnit: item.baseUnit,
    defaultPurchaseUnitId: item.defaultPurchaseUnitId,
    defaultSalesUnitId: item.defaultSalesUnitId,
    buyingPrice: item.standardCost,
    sellingPrice: item.standardSellingPrice,
    unitConversions: item.unitConversions,
  });

  const preferredUnitId = isSalesFlow
    ? hierarchy.defaultSalesUnitId
    : hierarchy.defaultPurchaseUnitId;
  const preferredUnit = isSalesFlow
    ? item.defaultSalesUnit
    : item.defaultPurchaseUnit;

  const hasConfiguredUnits = Boolean(
    item.unitId ||
    item.defaultPurchaseUnitId ||
    item.defaultSalesUnitId ||
    item.defaultPurchaseUnit ||
    item.defaultSalesUnit ||
    (item.unitConversions && item.unitConversions.length > 0),
  );

  const resolvedRate = resolveUnitRate({
    targetUnitId: preferredUnitId,
    targetUnitSymbol: preferredUnit,
    transactionKind: txKind,
    item: {
      unitId: item.unitId,
      baseUnit: item.baseUnit,
      buyingPrice: item.standardCost,
      sellingPrice: item.standardSellingPrice,
      unitConversions: item.unitConversions,
    },
    fallbackBaseRate: line.rate || "0.00",
  });

  const effectiveRate =
    resolvedRate.ratePerEnteredUnit &&
    resolvedRate.ratePerEnteredUnit !== "0.00"
      ? resolvedRate.ratePerEnteredUnit
      : (isSalesFlow ? item.standardSellingPrice : item.standardCost) ||
        line.rate ||
        "0.00";

  const unitLabel =
    preferredUnit ||
    resolvedRate.unitSymbol ||
    item.baseUnit ||
    (item.itemType === "service" ? "Hrs" : "Nos");

  const isManualPc = line.profitCentreSource === "user";
  const derivedPcId =
    item.defaultProfitCentreId ?? item.resolvedGroupProfitCentreId ?? null;

  return {
    line: {
      stockItemId: item.id,
      description: item.name,
      rate: effectiveRate,
      accountId: itemAccountId || defaultLedgerId,
      taxRateId: matchedTaxRate?.id ?? line.taxRateId,
      ...(hasConfiguredUnits
        ? {
            uomId:
              resolvedRate.unitId ?? preferredUnitId ?? item.unitId ?? null,
            unitSymbol: unitLabel,
            conversionFactor: resolvedRate.conversionFactorToBase,
          }
        : {}),
      ...(!line.godownOverridden && item.defaultGodownId
        ? { godownId: item.defaultGodownId }
        : {}),
      ...(!isManualPc && derivedPcId
        ? { profitCentreId: derivedPcId, profitCentreSource: "rule" }
        : {}),
    },
    meta: {
      hsnSac: item.hsnSac ?? "",
      unit: unitLabel,
      ...(hasConfiguredUnits
        ? {
            unitId:
              resolvedRate.unitId ?? preferredUnitId ?? item.unitId ?? null,
            conversionFactor: resolvedRate.conversionFactorToBase,
          }
        : {}),
    },
  };
}
