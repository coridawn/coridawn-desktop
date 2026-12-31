"use client";

import * as React from "react";
import { Line, LineChart } from "recharts";
import { cn } from "@coridawn/ui/lib/utils";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Tooltip,
  TooltipPopup,
  TooltipProvider,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  ArrowDownRightIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  HelpCircleIcon,
} from "@coridawn/ui/components/ui/icons";
import type { SparklinePoint } from "../analytics/kpi-sparkline-card";

export interface StatDelta {
  value: string;
  isPositive?: boolean;
  /** Semantic override when down is good (e.g. expenses). Defaults to `isPositive`. */
  isGood?: boolean;
  period?: string;
}

export interface StatItem {
  id: string;
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tooltip?: string;
  /** Show Shopify-style dotted underline on the metric label. */
  dottedLabel?: boolean;
  delta?: StatDelta;
  sparkline?: SparklinePoint[];
  /** Optional categorical dot placed before the label. */
  dotClassName?: string;
  /** Optional status badge on the top-right of the cell. */
  badge?: React.ReactNode;
  /** Makes the metric cell interactive (filter/tab toggle). */
  onClick?: () => void;
  /** Active/selected visual state when `onClick` is used. */
  active?: boolean;
  /** Optional drill-down URL. */
  href?: string;
  /** Optional custom label for the drill-down link (defaults to arrow link). */
  hrefLabel?: string;
  /** Optional AI/explain callback. */
  onExplain?: () => void;
  /** Optional subtle proportional progress bar (0..100). */
  progressPercent?: number;
  progressClassName?: string;
  empty?: boolean;
  valueTitle?: string;
}

export interface StatStripProps {
  items: StatItem[];
  columns?: 2 | 3 | 4 | 5 | 6;
  variant?: "surface" | "embedded";
  density?: "default" | "sm";
  "aria-label"?: string;
  className?: string;
}

function resolveGridCols(count: number, columns?: 2 | 3 | 4 | 5 | 6): string {
  const target = columns ?? (count === 10 ? 5 : count);
  if (target <= 1) return "grid-cols-1";
  if (target === 2) return "grid-cols-1 sm:grid-cols-2";
  if (target === 3) return "grid-cols-1 sm:grid-cols-3";
  if (target === 4) return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4";
  if (target === 5) return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-5";
  return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6";
}

function MetricSparkline({ data }: { data: SparklinePoint[] }) {
  const hasPrevious = data.some((p) => typeof p.previous === "number");
  return (
    <div
      aria-hidden="true"
      className="h-8 w-20 shrink-0 overflow-hidden sm:w-24"
    >
      <LineChart width={88} height={32} data={data}>
        {hasPrevious && (
          <Line
            type="monotone"
            dataKey="previous"
            stroke="var(--chart-compare)"
            strokeOpacity={0.45}
            strokeWidth={1.25}
            strokeDasharray="2 2"
            dot={false}
            isAnimationActive={false}
          />
        )}
        <Line
          type="monotone"
          dataKey="current"
          stroke="var(--chart-1)"
          strokeWidth={1.75}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </div>
  );
}

function MetricDelta({ delta }: { delta: StatDelta }) {
  const isUp = delta.isPositive ?? !delta.value.trim().startsWith("-");
  const isNeutral =
    delta.value === "0%" ||
    delta.value === "0.0%" ||
    delta.value === "+0.0%" ||
    delta.value === "-0.0%";
  const isGood = isNeutral ? null : (delta.isGood ?? isUp);

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 text-xs font-medium tabular-nums",
        isGood === true && "text-success-foreground dark:text-success",
        isGood === false && "text-destructive",
        isGood === null && "text-muted-foreground",
      )}
    >
      {!isNeutral &&
        (isUp ? (
          <ArrowUpRightIcon aria-hidden="true" className="size-3.5" />
        ) : (
          <ArrowDownRightIcon aria-hidden="true" className="size-3.5" />
        ))}
      <span>{delta.value}</span>
      {delta.period && (
        <span className="font-normal text-muted-foreground">
          {delta.period}
        </span>
      )}
    </span>
  );
}

function MetricLabel({
  item,
  insideInteractiveButton,
}: {
  item: StatItem;
  insideInteractiveButton: boolean;
}) {
  const showDotted =
    item.dottedLabel ??
    Boolean(item.tooltip || item.delta || (item.sparkline?.length ?? 0) > 1);

  const labelNode = (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      {item.dotClassName && (
        <span
          aria-hidden="true"
          className={cn("size-2 shrink-0 rounded-full", item.dotClassName)}
        />
      )}
      <span
        className={cn(
          "truncate text-xs font-medium text-foreground/85",
          showDotted &&
            "border-b-2 border-dotted border-muted-foreground/45 pb-px",
        )}
      >
        {item.label}
      </span>
    </span>
  );

  if (item.tooltip && !insideInteractiveButton) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={<span className="inline-flex min-w-0 cursor-help" />}
        >
          {labelNode}
        </TooltipTrigger>
        <TooltipPopup>{item.tooltip}</TooltipPopup>
      </Tooltip>
    );
  }

  return labelNode;
}

function MetricBody({
  item,
  insideInteractiveButton,
  showCornerArrow,
  dense = false,
}: {
  item: StatItem;
  insideInteractiveButton: boolean;
  showCornerArrow?: boolean;
  dense?: boolean;
}) {
  const hasSparkline = (item.sparkline?.length ?? 0) > 1;
  const clampedProgress =
    typeof item.progressPercent === "number"
      ? Math.max(0, Math.min(100, item.progressPercent))
      : null;

  return (
    <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
      <div className="flex items-start justify-between gap-2">
        <MetricLabel
          item={item}
          insideInteractiveButton={insideInteractiveButton}
        />
        {item.badge && <div className="shrink-0">{item.badge}</div>}
        {!item.badge && showCornerArrow && (
          <ArrowUpRightIcon
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground/70 transition-colors group-hover:text-foreground"
          />
        )}
      </div>

      <div className="flex items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            {item.empty ? (
              <span className="text-xl font-semibold tracking-tight tabular-nums text-muted-foreground">
                —
              </span>
            ) : (
              <span
                title={item.valueTitle}
                className={cn(
                  "font-semibold tracking-tight tabular-nums text-foreground",
                  dense ? "text-lg" : "text-xl",
                )}
              >
                {item.value}
              </span>
            )}
            {item.delta && <MetricDelta delta={item.delta} />}
          </div>
          {item.sub && (
            <span className="truncate text-xs text-muted-foreground tabular-nums">
              {item.sub}
            </span>
          )}
          {!item.sub && item.empty && (
            <span className="text-xs text-muted-foreground">
              No entries yet
            </span>
          )}
        </div>

        {hasSparkline && item.sparkline && (
          <MetricSparkline data={item.sparkline} />
        )}
      </div>

      {clampedProgress !== null && (
        <span
          aria-hidden="true"
          className="mt-0.5 flex h-1 w-full overflow-hidden rounded-full bg-muted"
        >
          <span
            className={cn(
              "h-full rounded-full transition-colors",
              item.progressClassName ?? "bg-chart-1",
            )}
            style={{ width: `${clampedProgress}%` }}
          />
        </span>
      )}
    </div>
  );
}

/**
 * Shopify-style unified MetricStrip / StatStrip:
 * Single `rounded-card bg-card shadow-container` surface divided into crisp
 * metric cells by 1px hairline borders, supporting dotted metric labels, inline
 * diagonal delta trends, dual-line sparklines, and interactive filter/link cells.
 */
export function StatStrip({
  items,
  columns,
  variant = "surface",
  density = "default",
  "aria-label": ariaLabel,
  className,
}: StatStripProps): React.ReactElement {
  const dense = density === "sm";
  const cellPad = dense ? "p-3" : "p-4";
  const splitTopPad = dense ? "p-3 pb-1.5" : "p-4 pb-2";
  const splitFooterPad = dense ? "px-3 pb-2.5 pt-1" : "px-4 pb-3 pt-1";

  return (
    <TooltipProvider>
      <section
        aria-label={ariaLabel}
        data-container=""
        data-slot="stat-strip"
        className={cn(
          "overflow-hidden bg-card",
          variant === "surface"
            ? "rounded-card shadow-container"
            : "rounded-lg border border-border",
          className,
        )}
      >
        <div
          className={cn(
            "-ml-px -mt-px grid",
            resolveGridCols(items.length, columns),
          )}
        >
          {items.map((item) => {
            const hasOnClick = Boolean(item.onClick);
            const hasHref = Boolean(item.href);
            const hasExplain = Boolean(item.onExplain);

            // Case 1: Click-to-filter cell WITH a separate sibling drill-down link (e.g. CoA Strip)
            if (hasOnClick && hasHref) {
              return (
                <div
                  key={item.id}
                  className={cn(
                    "relative flex min-w-0 flex-col justify-between border-l border-t border-border bg-card transition-colors",
                    item.active && "bg-primary/5",
                  )}
                >
                  {item.active && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-primary"
                    />
                  )}
                  <button
                    type="button"
                    aria-pressed={item.active}
                    title={item.tooltip}
                    onClick={item.onClick}
                    className={cn(
                      "flex min-w-0 flex-1 cursor-pointer flex-col justify-between text-left transition-colors hover:bg-tint/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      splitTopPad,
                    )}
                  >
                    <MetricBody
                      item={item}
                      insideInteractiveButton
                      dense={dense}
                    />
                  </button>
                  <div
                    className={cn(
                      "flex items-center justify-between gap-2",
                      splitFooterPad,
                    )}
                  >
                    <a
                      href={item.href}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                    >
                      <span>{item.hrefLabel ?? "Open report"}</span>
                      <ArrowUpRightIcon aria-hidden="true" className="size-3" />
                    </a>
                    {item.onExplain && (
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              aria-label={`Explain ${item.label}`}
                              size="icon"
                              variant="tertiary"
                              onClick={item.onExplain}
                              className="size-6 text-muted-foreground"
                            >
                              <HelpCircleIcon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            </Button>
                          }
                        />
                        <TooltipPopup>Explain this figure</TooltipPopup>
                      </Tooltip>
                    )}
                  </div>
                </div>
              );
            }

            // Case 2: Click-to-filter / switch tab only (no sibling link)
            if (hasOnClick) {
              return (
                <div
                  key={item.id}
                  className={cn(
                    "relative flex min-w-0 flex-col border-l border-t border-border bg-card transition-colors",
                    item.active && "bg-primary/5",
                  )}
                >
                  {item.active && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-primary"
                    />
                  )}
                  <button
                    type="button"
                    aria-pressed={item.active}
                    title={item.tooltip}
                    onClick={item.onClick}
                    className={cn(
                      "group flex min-w-0 flex-1 cursor-pointer flex-col justify-between text-left transition-colors hover:bg-tint/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      cellPad,
                    )}
                  >
                    <MetricBody
                      item={item}
                      insideInteractiveButton
                      dense={dense}
                    />
                  </button>
                </div>
              );
            }

            // Case 3: Pure navigation cell (link without explain button)
            if (hasHref && !hasExplain) {
              return (
                <a
                  key={item.id}
                  href={item.href}
                  className={cn(
                    "group relative flex min-w-0 flex-col justify-between border-l border-t border-border bg-card text-left transition-colors hover:bg-tint/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    cellPad,
                  )}
                >
                  <MetricBody
                    item={item}
                    insideInteractiveButton={false}
                    showCornerArrow
                    dense={dense}
                  />
                </a>
              );
            }

            // Case 4: Static metric cell (or cell with onExplain + optional hrefLabel link)
            return (
              <div
                key={item.id}
                className={cn(
                  "group relative flex min-w-0 flex-col justify-between gap-2 border-l border-t border-border bg-card",
                  cellPad,
                )}
              >
                <div className="flex min-w-0 flex-1 items-start justify-between gap-2">
                  <MetricBody
                    item={item}
                    insideInteractiveButton={false}
                    dense={dense}
                  />
                  {item.onExplain && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            aria-label={`Explain ${item.label}`}
                            size="icon"
                            variant="tertiary"
                            onClick={item.onExplain}
                            className="size-6 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                          >
                            <HelpCircleIcon
                              aria-hidden="true"
                              className="size-3.5 text-muted-foreground"
                            />
                          </Button>
                        }
                      />
                      <TooltipPopup>Explain this figure</TooltipPopup>
                    </Tooltip>
                  )}
                </div>
                {hasHref && (
                  <a
                    href={item.href}
                    className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary transition-colors hover:underline"
                  >
                    <span>{item.hrefLabel ?? "Open report"}</span>
                    <ArrowRightIcon aria-hidden="true" className="size-3" />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </TooltipProvider>
  );
}

export { StatStrip as MetricStrip };
export type { StatItem as MetricStripItem, StatStripProps as MetricStripProps };
