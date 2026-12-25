"use client";

import * as React from "react";
import {
  formatConversionRatioLabel,
  formatMultiUnitBreakdown,
} from "@coridawn/contracts/unit-conversion";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { cn } from "@coridawn/ui/lib/utils";

export interface ItemUnitConversionView {
  altUnitId?: string;
  altUnitSymbol?: string | null;
  altUnitName?: string | null;
  factor: string;
  role?: string | null;
}

export interface ItemUnitDisplayProps {
  baseUnitSymbol?: string | null;
  baseUnitName?: string | null;
  /** Optional base-unit quantity to render primary + equivalent alternate breakdown */
  baseQuantity?: string | null;
  conversions?: ReadonlyArray<ItemUnitConversionView>;
  defaultPurchaseUnit?: string | null;
  defaultSalesUnit?: string | null;
  compact?: boolean;
  className?: string;
}

/**
 * Canonical multi-unit display for Items, Stock Register, Detail Views, and Reports.
 * Always shows Base Unit as primary and equivalent alternate / buy / sell units via Decimal.js.
 */
export function ItemUnitDisplay({
  baseUnitSymbol,
  baseUnitName,
  baseQuantity,
  conversions = [],
  defaultPurchaseUnit,
  defaultSalesUnit,
  compact = false,
  className,
}: ItemUnitDisplayProps): React.ReactElement {
  const baseLabel = baseUnitSymbol || baseUnitName || "Nos";

  const normalized = React.useMemo(
    () =>
      conversions
        .map((c) => ({
          unitSymbol: (c.altUnitSymbol || c.altUnitName || "").trim(),
          factor: String(c.factor ?? "").trim(),
          role: c.role ?? null,
        }))
        .filter((c) => Boolean(c.unitSymbol && c.factor)),
    [conversions],
  );

  if (baseQuantity !== undefined && baseQuantity !== null) {
    const breakdown = formatMultiUnitBreakdown(
      baseQuantity,
      baseLabel,
      normalized,
    );
    return (
      <div className={cn("flex min-w-0 flex-col gap-0.5", className)}>
        <span className="tabular-nums font-medium text-foreground">
          {breakdown.primary}
        </span>
        {breakdown.equivalents.length > 0 && (
          <span className="truncate text-xs text-muted-foreground tabular-nums">
            {breakdown.equivalents
              .map((eq) => `${eq.quantity} ${eq.unitSymbol}`)
              .join(" · ")}
          </span>
        )}
      </div>
    );
  }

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
      {normalized.length > 0 && (
        <span className="truncate text-xs text-muted-foreground tabular-nums">
          {normalized
            .map((c) =>
              formatConversionRatioLabel(c.unitSymbol, c.factor, baseLabel),
            )
            .join(" · ")}
        </span>
      )}
    </div>
  );
}
