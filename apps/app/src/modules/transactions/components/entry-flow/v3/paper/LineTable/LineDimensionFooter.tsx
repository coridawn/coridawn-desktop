"use client";

import * as React from "react";
import Decimal from "decimal.js";
import {
  D,
  ensureMoneyDecimalConfig,
  formatMoney,
} from "@coridawn/contracts/money";
import type { FlowAccount } from "@coridawn/services/transactions";
import {
  isBlankFlowLine,
  type FlowId,
  type FlowLine,
} from "@coridawn/services/transactions/flows";
import type { StockItemOption } from "@/app/(shell)/vouchers/actions";
import type { CpcEntryContext } from "@/components/patterns/allocation-editor-popover";
import type { GodownOption } from "@/components/patterns/godown-picker";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import { formatInr } from "../../../indian-states";
import {
  computeLineNetDecimal,
  isLineCostCentreNotApplicable,
} from "./line-dimensions";

ensureMoneyDecimalConfig();

interface BucketEntry {
  key: string;
  label: string;
  amount: Decimal;
  lineCount: number;
  isInventoryNa?: boolean;
  hasStatistical?: boolean;
}

export interface LineDimensionFooterProps {
  lines: FlowLine[];
  flowId: FlowId;
  cpcContext?: CpcEntryContext | null;
  godowns?: GodownOption[];
  accounts?: FlowAccount[];
  stockItems?: StockItemOption[];
  defaultProfitCentreId?: string | null;
  defaultCostCentreId?: string | null;
  selectedGodownId?: string | null;
  className?: string;
}

function addToBucket(
  map: Map<string, BucketEntry>,
  key: string,
  label: string,
  amount: Decimal,
  opts?: { isInventoryNa?: boolean; isStatistical?: boolean },
) {
  const existing = map.get(key);
  if (existing) {
    existing.amount = existing.amount.plus(amount);
    existing.lineCount += 1;
    if (opts?.isInventoryNa) existing.isInventoryNa = true;
    if (opts?.isStatistical) existing.hasStatistical = true;
    return;
  }
  map.set(key, {
    key,
    label,
    amount,
    lineCount: 1,
    isInventoryNa: opts?.isInventoryNa,
    hasStatistical: opts?.isStatistical,
  });
}

export function LineDimensionFooter({
  lines,
  flowId,
  cpcContext,
  godowns = [],
  accounts = [],
  stockItems = [],
  defaultProfitCentreId = null,
  defaultCostCentreId = null,
  selectedGodownId = null,
  className,
}: LineDimensionFooterProps) {
  const breakdown = React.useMemo(() => {
    const nonBlank = lines.filter((l) => !isBlankFlowLine(l));
    if (nonBlank.length === 0) return null;

    const accountsById = new Map(accounts.map((a) => [a.id, a]));
    const stockItemsById = new Map(stockItems.map((s) => [s.id, s]));
    const pcById = new Map(
      (cpcContext?.profitCentres ?? []).map((p) => [p.id, p]),
    );
    const ccById = new Map(
      (cpcContext?.costCentres ?? []).map((c) => [c.id, c]),
    );
    const godownById = new Map(godowns.map((g) => [g.id, g]));

    const pcMap = new Map<string, BucketEntry>();
    const ccExpenseMap = new Map<string, BucketEntry>();
    const ccInventoryNaMap = new Map<string, BucketEntry>();
    const whMap = new Map<string, BucketEntry>();

    for (const line of nonBlank) {
      const lineNet = computeLineNetDecimal(line);
      const lineAccount = line.accountId
        ? accountsById.get(line.accountId)
        : undefined;
      const lineItem = line.stockItemId
        ? stockItemsById.get(line.stockItemId)
        : undefined;
      const isStatistical = line.postingType === "STATISTICAL";

      // Profit Centre bucket
      if (
        cpcContext?.enabled &&
        cpcContext.settings?.trackProfitCentres !== false
      ) {
        const effPcId = line.profitCentreId ?? defaultProfitCentreId ?? null;
        if (effPcId) {
          const pcName = pcById.get(effPcId)?.name ?? "Profit Centre";
          addToBucket(pcMap, effPcId, pcName, lineNet);
        } else {
          addToBucket(pcMap, "__unassigned_pc__", "Unassigned", lineNet);
        }
      }

      // Cost Centre buckets (P&L CCs separate from Inventory / N/A)
      if (
        cpcContext?.enabled &&
        cpcContext.settings?.trackCostCentres !== false
      ) {
        const isNa = isLineCostCentreNotApplicable({
          flowId,
          account: lineAccount,
          stockItem: lineItem,
        });
        if (isNa) {
          addToBucket(
            ccInventoryNaMap,
            "__inventory_na__",
            "Inventory / N/A",
            lineNet,
            { isInventoryNa: true },
          );
        } else if (
          line.costCentreAllocations &&
          line.costCentreAllocations.length > 0
        ) {
          for (const alloc of line.costCentreAllocations) {
            if (!alloc.costCentreId) continue;
            const ccName =
              ccById.get(alloc.costCentreId)?.name ??
              alloc.costCentreName ??
              "Cost Centre";
            let shareDec: Decimal;
            if (alloc.amount && D(alloc.amount).gt(0)) {
              shareDec = D(alloc.amount);
            } else if (
              typeof alloc.amountPaise === "number" &&
              alloc.amountPaise > 0
            ) {
              shareDec = D(alloc.amountPaise).div(100);
            } else if (
              alloc.percent !== null &&
              alloc.percent !== undefined &&
              D(alloc.percent).gt(0)
            ) {
              shareDec = lineNet.times(D(alloc.percent)).div(100);
            } else {
              shareDec = lineNet.div(line.costCentreAllocations.length);
            }
            addToBucket(ccExpenseMap, alloc.costCentreId, ccName, shareDec, {
              isStatistical,
            });
          }
        } else if (defaultCostCentreId) {
          const ccName = ccById.get(defaultCostCentreId)?.name ?? "Cost Centre";
          addToBucket(ccExpenseMap, defaultCostCentreId, ccName, lineNet, {
            isStatistical,
          });
        } else {
          addToBucket(
            ccExpenseMap,
            "__unallocated_cc__",
            "Unallocated",
            lineNet,
            {
              isStatistical,
            },
          );
        }
      }

      // Warehouse / Godown bucket
      if (godowns.length > 0 && lineItem?.itemType !== "service") {
        const effWhId = line.godownId ?? selectedGodownId ?? null;
        if (effWhId) {
          const whName = godownById.get(effWhId)?.name ?? "Warehouse";
          addToBucket(whMap, effWhId, whName, lineNet);
        } else {
          addToBucket(whMap, "__default_wh__", "Unassigned Warehouse", lineNet);
        }
      }
    }

    return {
      lineCount: nonBlank.length,
      pcRows: Array.from(pcMap.values()),
      ccExpenseRows: Array.from(ccExpenseMap.values()),
      ccInventoryRows: Array.from(ccInventoryNaMap.values()),
      whRows: Array.from(whMap.values()),
    };
  }, [
    accounts,
    cpcContext,
    defaultCostCentreId,
    defaultProfitCentreId,
    flowId,
    godowns,
    lines,
    selectedGodownId,
    stockItems,
  ]);

  if (!breakdown) return null;

  const hasAnySection =
    breakdown.pcRows.length > 0 ||
    breakdown.ccExpenseRows.length > 0 ||
    breakdown.ccInventoryRows.length > 0 ||
    breakdown.whRows.length > 0;

  if (!hasAnySection) return null;

  return (
    <Frame
      data-testid="line-dimension-footer"
      data-print-hide=""
      className={className}
    >
      <FramePanel className="flex flex-col gap-3">
        <FrameHeader className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FrameTitle>Pre-Post Dimension Summary</FrameTitle>
            <Badge variant="secondary" className="tabular-nums">
              {breakdown.lineCount}{" "}
              {breakdown.lineCount === 1 ? "line" : "lines"}
            </Badge>
          </div>
          <FrameDescription className="text-xs">
            Live allocation breakdown across Profit Centres, Cost Centres, and
            Warehouses before posting.
          </FrameDescription>
        </FrameHeader>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {breakdown.pcRows.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                Profit Centre
              </span>
              <div className="flex flex-col gap-1">
                {breakdown.pcRows.map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate text-foreground">
                      {row.label}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums text-foreground">
                      {formatInr(formatMoney(row.amount))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(breakdown.ccExpenseRows.length > 0 ||
            breakdown.ccInventoryRows.length > 0) && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                Cost Centre
              </span>
              <div className="flex flex-col gap-1">
                {breakdown.ccExpenseRows.map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-foreground">
                        {row.label}
                      </span>
                      {row.hasStatistical && (
                        <Badge variant="info-light">Statistical</Badge>
                      )}
                    </div>
                    <span className="shrink-0 font-medium tabular-nums text-foreground">
                      {formatInr(formatMoney(row.amount))}
                    </span>
                  </div>
                ))}
                {breakdown.ccInventoryRows.map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Badge variant="secondary">{row.label}</Badge>
                    </div>
                    <span className="shrink-0 font-medium tabular-nums text-muted-foreground">
                      {formatInr(formatMoney(row.amount))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {breakdown.whRows.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                Warehouse / Godown
              </span>
              <div className="flex flex-col gap-1">
                {breakdown.whRows.map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate text-foreground">
                      {row.label}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums text-foreground">
                      {formatInr(formatMoney(row.amount))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </FramePanel>
    </Frame>
  );
}
