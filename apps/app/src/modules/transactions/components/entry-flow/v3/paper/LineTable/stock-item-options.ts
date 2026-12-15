import Decimal from "decimal.js";
import type { FlowId, FlowLine } from "@coridawn/services/transactions/flows";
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
  meta: { hsnSac: string; unit: string };
} {
  const isSalesFlow = flowId === "sale" || flowId === "sale-return";
  const itemRate = isSalesFlow ? item.standardSellingPrice : item.standardCost;
  const itemAccountId = isSalesFlow
    ? item.incomeAccountId
    : item.expenseAccountId;
  const gstRate = item.gstRate;
  const matchedTaxRate = gstRate
    ? taxRates.find((taxRate) =>
        new Decimal(taxRate.rate).eq(new Decimal(gstRate)),
      )
    : undefined;

  const preferredUnit = isSalesFlow
    ? item.defaultSalesUnit
    : item.defaultPurchaseUnit;

  const isManualPc = line.profitCentreSource === "user";
  const derivedPcId =
    item.defaultProfitCentreId ?? item.resolvedGroupProfitCentreId ?? null;

  return {
    line: {
      stockItemId: item.id,
      description: item.name,
      rate: itemRate || line.rate || "0.00",
      accountId: itemAccountId || defaultLedgerId,
      taxRateId: matchedTaxRate?.id ?? line.taxRateId,
      ...(!line.godownOverridden && item.defaultGodownId
        ? { godownId: item.defaultGodownId }
        : {}),
      ...(!isManualPc && derivedPcId
        ? { profitCentreId: derivedPcId, profitCentreSource: "rule" }
        : {}),
    },
    meta: {
      hsnSac: item.hsnSac ?? "",
      unit:
        preferredUnit ||
        item.baseUnit ||
        (item.itemType === "service" ? "Hrs" : "Nos"),
    },
  };
}
