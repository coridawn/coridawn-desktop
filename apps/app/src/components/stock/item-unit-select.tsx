"use client";

import * as React from "react";
import Decimal from "decimal.js";
import {
  formatMultiUnitStock,
  getSelectableTransactionUnits,
  resolveItemUnitHierarchy,
  resolveLineConversionSnapshot,
  resolveUnitRate,
  type ItemUnitDescriptor,
  type UnitConversionInputRow,
} from "@coridawn/services/inventory/unit-conversion";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { cn } from "@coridawn/ui/lib/utils";

export interface ItemUnitSelectCandidate {
  id?: string;
  unitId?: string | null;
  baseUnit?: string | null;
  unitSymbol?: string | null;
  unitName?: string | null;
  defaultPurchaseUnitId?: string | null;
  defaultPurchaseUnit?: string | null;
  defaultSalesUnitId?: string | null;
  defaultSalesUnit?: string | null;
  buyingPrice?: string | null;
  standardCost?: string | null;
  sellingPrice?: string | null;
  standardSellingPrice?: string | null;
  currentStock?: string | null;
  unitConversions?: ReadonlyArray<UnitConversionInputRow> | null;
}

export interface UnitChangeSelection {
  unitId: string | null;
  unitSymbol: string;
  conversionFactorToBase: string;
  resolvedRate: string;
  equivalentBaseRate: string;
  usedExplicitRate: boolean;
  equationLabel: string;
}

export interface ItemUnitSelectProps {
  item: ItemUnitSelectCandidate | null | undefined;
  transactionKind: "purchase" | "sale";
  valueUnitId?: string | null;
  valueUnitSymbol?: string | null;
  onUnitChange: (selection: UnitChangeSelection) => void;
  ariaLabel?: string;
  disabled?: boolean;
  size?: "sm" | "md";
  className?: string;
}

export function ItemUnitSelect({
  item,
  transactionKind,
  valueUnitId,
  valueUnitSymbol,
  onUnitChange,
  ariaLabel = "Select unit",
  disabled = false,
  size = "sm",
  className,
}: ItemUnitSelectProps): React.ReactElement {
  const hierarchy = React.useMemo(
    () =>
      resolveItemUnitHierarchy({
        unitId: item?.unitId,
        baseUnit: item?.baseUnit,
        unitSymbol: item?.unitSymbol,
        unitName: item?.unitName,
        defaultPurchaseUnitId: item?.defaultPurchaseUnitId,
        defaultSalesUnitId: item?.defaultSalesUnitId,
        buyingPrice: item?.buyingPrice,
        standardCost: item?.standardCost,
        sellingPrice: item?.sellingPrice,
        standardSellingPrice: item?.standardSellingPrice,
        unitConversions: item?.unitConversions,
      }),
    [item],
  );

  const selectableUnits = React.useMemo(
    () => getSelectableTransactionUnits(hierarchy, transactionKind),
    [hierarchy, transactionKind],
  );

  const activeUnit: ItemUnitDescriptor = React.useMemo(() => {
    if (valueUnitId) {
      const byId = selectableUnits.find((u) => u.unitId === valueUnitId);
      if (byId) return byId;
    }
    const cleanSym = (valueUnitSymbol ?? "").trim().toLowerCase();
    if (cleanSym) {
      const bySym = selectableUnits.find(
        (u) =>
          u.unitSymbol.trim().toLowerCase() === cleanSym ||
          u.unitName.trim().toLowerCase() === cleanSym,
      );
      if (bySym) return bySym;
    }
    return selectableUnits[0]!;
  }, [selectableUnits, valueUnitId, valueUnitSymbol]);

  const optionValueFor = (u: ItemUnitDescriptor) =>
    u.unitId || `sym:${u.unitSymbol}`;

  const selectItems = React.useMemo(
    () =>
      selectableUnits.map((u) => {
        const factorClean = new Decimal(u.factorToBase)
          .toDecimalPlaces(4)
          .toString();
        return {
          value: optionValueFor(u),
          label: u.isBase
            ? u.unitSymbol
            : `${u.unitSymbol} (${factorClean} ${hierarchy.baseUnitSymbol})`,
          shortLabel: u.unitSymbol,
          descriptor: u,
        };
      }),
    [selectableUnits, hierarchy.baseUnitSymbol],
  );

  if (!item || selectableUnits.length <= 1) {
    return (
      <span
        className={cn(
          "inline-flex items-center px-1.5 text-xs font-medium text-muted-foreground tabular-nums",
          className,
        )}
      >
        {valueUnitSymbol || activeUnit.unitSymbol || "Nos"}
      </span>
    );
  }

  return (
    <Select
      items={selectItems.map((o) => ({ value: o.value, label: o.shortLabel }))}
      value={optionValueFor(activeUnit)}
      onValueChange={(nextVal) => {
        if (!nextVal) return;
        const matched = selectItems.find((o) => o.value === nextVal);
        if (!matched) return;
        const d = matched.descriptor;
        const rateRes = resolveUnitRate({
          targetUnitId: d.unitId,
          targetUnitSymbol: d.unitSymbol,
          transactionKind,
          item: {
            unitId: item.unitId,
            baseUnit: item.baseUnit,
            unitSymbol: item.unitSymbol,
            unitName: item.unitName,
            buyingPrice: item.buyingPrice,
            standardCost: item.standardCost,
            sellingPrice: item.sellingPrice,
            standardSellingPrice: item.standardSellingPrice,
            unitConversions: item.unitConversions,
          },
        });
        onUnitChange({
          unitId: rateRes.unitId,
          unitSymbol: rateRes.unitSymbol,
          conversionFactorToBase: rateRes.conversionFactorToBase,
          resolvedRate: rateRes.ratePerEnteredUnit,
          equivalentBaseRate: rateRes.equivalentBaseRate,
          usedExplicitRate: rateRes.usedExplicitRate,
          equationLabel: d.equationLabel,
        });
      }}
      disabled={disabled}
    >
      <SelectTrigger
        aria-label={ariaLabel}
        size={size}
        className={cn("min-w-20", className)}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectPopup align="end">
        {selectItems.map((opt) => (
          <SelectItem key={opt.value} value={opt.value}>
            <span className="tabular-nums">{opt.label}</span>
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

/**
 * Live sub-row caption showing entered -> base quantity conversion math (`5 Box = 60 Nos · 1 Box = 12 Nos`)
 * and dual-unit available stock when stock is passed.
 */
export function LineMultiUnitHint({
  item,
  enteredQty,
  enteredUnitId,
  enteredUnitSymbol,
  conversionFactor,
  showStock = false,
  className,
}: {
  item: ItemUnitSelectCandidate | null | undefined;
  enteredQty: string | null | undefined;
  enteredUnitId?: string | null;
  enteredUnitSymbol?: string | null;
  conversionFactor?: string | null;
  showStock?: boolean;
  className?: string;
}): React.ReactElement | null {
  if (!item) return null;

  const hierarchy = resolveItemUnitHierarchy({
    unitId: item.unitId,
    baseUnit: item.baseUnit,
    unitSymbol: item.unitSymbol,
    unitName: item.unitName,
    unitConversions: item.unitConversions,
  });

  const snap = resolveLineConversionSnapshot({
    enteredQty: enteredQty || "0",
    enteredUnitId,
    enteredUnitSymbol,
    explicitFactor: conversionFactor,
    item: {
      unitId: item.unitId,
      baseUnit: item.baseUnit,
      unitSymbol: item.unitSymbol,
      unitName: item.unitName,
      unitConversions: item.unitConversions,
    },
  });

  const factorDec = new Decimal(snap.conversionFactorToBase || "1");
  const qtyDec = new Decimal(snap.enteredQty || "0");
  const baseQtyDec = new Decimal(snap.baseQty || "0");
  const isConverted = !factorDec.eq(1);

  const stockFmt =
    showStock &&
    item.currentStock !== undefined &&
    item.currentStock !== null
      ? formatMultiUnitStock({
          baseQty: item.currentStock,
          baseUnitSymbol: hierarchy.baseUnitSymbol,
          conversions: item.unitConversions,
        })
      : null;

  if (!isConverted && !stockFmt) return null;

  const cleanEntered = qtyDec.toDecimalPlaces(4).toString();
  const cleanBase = baseQtyDec.toDecimalPlaces(4).toString();
  const cleanFactor = factorDec.toDecimalPlaces(4).toString();

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums",
        className,
      )}
    >
      {isConverted && (
        <span>
          {cleanEntered} {snap.enteredUnitSymbol} ={" "}
          <strong className="font-medium text-foreground">
            {cleanBase} {hierarchy.baseUnitSymbol}
          </strong>{" "}
          (1 {snap.enteredUnitSymbol} = {cleanFactor}{" "}
          {hierarchy.baseUnitSymbol})
        </span>
      )}
      {stockFmt && (
        <span>
          In stock:{" "}
          {stockFmt.compoundDisplay !== stockFmt.baseDisplay
            ? `${stockFmt.compoundDisplay} (${stockFmt.baseDisplay})`
            : stockFmt.baseDisplay}
        </span>
      )}
    </div>
  );
}
