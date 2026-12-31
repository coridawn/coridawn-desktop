"use client";

import * as React from "react";
import {
  formatMultiUnitStock,
  resolveItemUnitHierarchy,
  type UnitConversionInputRow,
} from "@coridawn/services/inventory/unit-conversion";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { cn } from "@coridawn/ui/lib/utils";

export interface ItemUnitConversionView {
  altUnitId?: string;
  altUnitSymbol?: string | null;
  altUnitName?: string | null;
  parentUnitId?: string | null;
  parentUnitSymbol?: string | null;
  parentUnitName?: string | null;
  parentFactor?: string | null;
  purchaseRate?: string | null;
  salesRate?: string | null;
  factor: string;
  role?: string | null;
  sortOrder?: number | null;
}

export interface ItemUnitDisplayProps {
  baseUnitSymbol?: string | null;
  baseUnitName?: string | null;
  baseDecimalPlaces?: number | null;
  /** Optional base-unit quantity to render primary + equivalent alternate breakdown */
  baseQuantity?: string | null;
  conversions?: ReadonlyArray<ItemUnitConversionView>;
  defaultPurchaseUnit?: string | null;
  defaultSalesUnit?: string | null;
  /** Controls primary headline line when baseQuantity is supplied (`base` vs `pack`). */
  displayMode?: "base" | "pack";
  /** Text alignment inside table cells (default: "left"). */
  align?: "left" | "right";
  /** Renders interactive Popover breakdown when conversions exist. */
  interactiveBreakdown?: boolean;
  compact?: boolean;
  className?: string;
}

function toConversionInputRows(
  conversions: ReadonlyArray<ItemUnitConversionView>,
): UnitConversionInputRow[] {
  return conversions
    .filter((c) =>
      Boolean((c.altUnitSymbol || c.altUnitName || c.altUnitId) && c.factor),
    )
    .map((c, idx) => ({
      altUnitId: c.altUnitId ?? `conv-${idx}`,
      altUnitSymbol: c.altUnitSymbol ?? null,
      altUnitName: c.altUnitName ?? null,
      parentUnitId: c.parentUnitId ?? null,
      parentUnitSymbol: c.parentUnitSymbol ?? null,
      parentUnitName: c.parentUnitName ?? null,
      parentFactor: c.parentFactor ?? null,
      purchaseRate: c.purchaseRate ?? null,
      salesRate: c.salesRate ?? null,
      factor: String(c.factor ?? "1"),
      role: c.role ?? "both",
      sortOrder: c.sortOrder ?? idx,
    }));
}

/**
 * Canonical multi-unit display for Items, Stock Register, Detail Views, and Reports.
 * Always computes exact Decimal.js breakdowns via `@coridawn/services/inventory/unit-conversion`.
 */
export function ItemUnitDisplay({
  baseUnitSymbol,
  baseUnitName,
  baseDecimalPlaces,
  baseQuantity,
  conversions = [],
  defaultPurchaseUnit,
  defaultSalesUnit,
  displayMode = "base",
  align = "left",
  interactiveBreakdown = true,
  compact = false,
  className,
}: ItemUnitDisplayProps): React.ReactElement {
  const baseLabel = baseUnitSymbol || baseUnitName || "Nos";

  const conversionInputs = React.useMemo(
    () => toConversionInputRows(conversions),
    [conversions],
  );

  const hierarchy = React.useMemo(
    () =>
      resolveItemUnitHierarchy({
        unitSymbol: baseLabel,
        unitName: baseUnitName ?? baseLabel,
        unitConversions: conversionInputs,
      }),
    [baseLabel, baseUnitName, conversionInputs],
  );

  const formattedStock = React.useMemo(() => {
    if (baseQuantity === undefined || baseQuantity === null) return null;
    return formatMultiUnitStock({
      baseQty: baseQuantity,
      baseUnitSymbol: baseLabel,
      baseDecimalPlaces,
      conversions: conversionInputs,
    });
  }, [baseQuantity, baseLabel, baseDecimalPlaces, conversionInputs]);

  if (formattedStock) {
    const hasPackDiff =
      formattedStock.compoundDisplay !== formattedStock.baseDisplay;
    const primaryLine =
      displayMode === "pack" && hasPackDiff
        ? formattedStock.compoundDisplay
        : formattedStock.baseDisplay;
    const secondaryLine =
      displayMode === "pack" && hasPackDiff
        ? formattedStock.baseDisplay
        : hasPackDiff
          ? formattedStock.compoundDisplay
          : null;

    const rowAlignClass =
      align === "right" ? "justify-end text-right" : "justify-start text-left";

    if (
      interactiveBreakdown &&
      (conversionInputs.length > 0 || hasPackDiff) &&
      !compact
    ) {
      return (
        <div
          className={cn("flex w-full min-w-0 flex-col", className)}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className={cn(
              "flex min-h-6 w-full items-baseline py-0.5 text-sm font-semibold leading-5 text-foreground tabular-nums",
              rowAlignClass,
            )}
          >
            <span className="truncate">{primaryLine}</span>
          </div>
          {secondaryLine && (
            <div
              className={cn(
                "flex min-h-5 w-full items-center border-t border-grid-border/70 pt-1 pb-0.5",
                rowAlignClass,
              )}
            >
              <Popover>
                <PopoverTrigger
                  render={
                    <Button
                      type="button"
                      variant="tertiary"
                      size="sm"
                      aria-label={`View multi-unit breakdown for ${formattedStock.baseDisplay}`}
                      className={cn(
                        "h-auto w-fit max-w-full p-0 text-xs font-normal leading-4 text-muted-foreground underline decoration-dotted underline-offset-2 hover:bg-transparent hover:text-foreground tabular-nums",
                        align === "right"
                          ? "justify-end text-right"
                          : "justify-start text-left",
                      )}
                    />
                  }
                >
                  <span className="truncate">{secondaryLine}</span>
                </PopoverTrigger>
                <PopoverPopup
                  align={align === "right" ? "end" : "start"}
                  className="w-64 p-3"
                >
                  <div className="flex flex-col gap-2 text-xs">
                    <div className="flex items-center justify-between border-b border-border pb-1.5">
                      <span className="font-medium text-foreground">
                        Unit Breakdown
                      </span>
                      <span className="tabular-nums font-semibold text-foreground">
                        {formattedStock.baseDisplay}
                      </span>
                    </div>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">
                          Pack breakdown
                        </span>
                        <span className="tabular-nums font-medium text-foreground">
                          {formattedStock.compoundDisplay}
                        </span>
                      </div>
                      {formattedStock.decimalEquivalents.map((eq) => (
                        <div
                          key={eq.unitSymbol}
                          className="flex items-center justify-between"
                        >
                          <span className="text-muted-foreground">
                            In {eq.unitSymbol} (1={eq.factor} {baseLabel})
                          </span>
                          <span className="tabular-nums text-foreground">
                            {eq.formatted}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </PopoverPopup>
              </Popover>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className={cn("flex w-full min-w-0 flex-col", className)}>
        <div
          className={cn(
            "flex min-h-6 w-full items-baseline py-0.5 text-sm font-semibold leading-5 text-foreground tabular-nums",
            rowAlignClass,
          )}
        >
          <span className="truncate">{primaryLine}</span>
        </div>
        {secondaryLine && (
          <div
            className={cn(
              "flex min-h-5 w-full items-center border-t border-grid-border/70 pt-1 pb-0.5 text-xs font-normal leading-4 text-muted-foreground tabular-nums",
              rowAlignClass,
            )}
          >
            <span className="truncate">{secondaryLine}</span>
          </div>
        )}
      </div>
    );
  }

  const altUnits = hierarchy.units.filter((u) => !u.isBase);

  return (
    <div className={cn("flex min-w-0 flex-col gap-0.5", className)}>
      <div className="flex flex-wrap items-center gap-1">
        <Badge variant="outline">{baseLabel}</Badge>
        {!compact &&
          defaultPurchaseUnit &&
          defaultPurchaseUnit !== baseLabel && (
            <Badge variant="info-light">Buy: {defaultPurchaseUnit}</Badge>
          )}
        {!compact && defaultSalesUnit && defaultSalesUnit !== baseLabel && (
          <Badge variant="success-light">Sell: {defaultSalesUnit}</Badge>
        )}
      </div>
      {altUnits.length > 0 && (
        <Tooltip>
          <TooltipTrigger
            render={
              <span className="w-fit max-w-full cursor-default truncate text-xs text-muted-foreground tabular-nums" />
            }
          >
            {altUnits.map((u) => u.equationLabel).join(" · ")}
          </TooltipTrigger>
          <TooltipPopup align="start">
            <div className="flex flex-col gap-1 text-xs">
              <span className="font-medium">Unit Conversion Ladder</span>
              {altUnits.map((u) => (
                <span key={u.unitSymbol} className="tabular-nums">
                  {u.equationLabel}
                </span>
              ))}
            </div>
          </TooltipPopup>
        </Tooltip>
      )}
    </div>
  );
}
