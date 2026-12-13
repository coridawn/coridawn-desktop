"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Line, LineChart, ResponsiveContainer, Tooltip } from "recharts";
import {
  ArrowDownRightIcon,
  ArrowUpRightIcon,
} from "@coridawn/ui/components/ui/icons";
import {
  StatStrip,
  type StatItem,
} from "@coridawn/ui/components/patterns/stat-strip";
import { cn } from "@coridawn/ui/lib/utils";
import { formatIndianMetric, type MetricFormatKind } from "./format-metric";

export interface SparklinePoint {
  label: string;
  current: number;
  previous?: number;
}

export interface KpiSparklineCardProps {
  title: string;
  value: string | number;
  previousValue?: string | number | null;
  changePercent?: string | null;
  kind?: MetricFormatKind;
  compact?: boolean;
  invertDeltaColor?: boolean;
  sparkline?: SparklinePoint[];
  href?: string;
  subtitle?: string;
  className?: string;
}

function parseDelta(changePercent: string | null | undefined): Decimal | null {
  if (
    changePercent === null ||
    changePercent === undefined ||
    changePercent === ""
  ) {
    return null;
  }
  try {
    const dec = new Decimal(changePercent);
    return dec.isFinite() ? dec : null;
  } catch {
    return null;
  }
}

export function KpiSparklineCard({
  title,
  value,
  previousValue,
  changePercent,
  kind = "money",
  compact = false,
  invertDeltaColor = false,
  sparkline = [],
  href,
  subtitle,
  className,
}: KpiSparklineCardProps): React.ReactElement {
  const deltaDec = parseDelta(changePercent);
  const isUp = deltaDec !== null && deltaDec.gt(0);
  const isDown = deltaDec !== null && deltaDec.lt(0);
  const isGood = invertDeltaColor ? isDown : isUp;
  const isBad = invertDeltaColor ? isUp : isDown;

  const formattedVal = formatIndianMetric(value, { compact, kind });
  const fullVal = formatIndianMetric(value, { compact: false, kind });
  const formattedPrev =
    previousValue !== null && previousValue !== undefined
      ? formatIndianMetric(previousValue, { compact, kind })
      : null;

  return (
    <div
      className={cn(
        "rounded-card bg-card p-4 shadow-container flex flex-col justify-between gap-3",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex flex-col gap-1">
          <span className="w-fit max-w-full truncate border-b-2 border-dotted border-muted-foreground/45 pb-px text-xs font-medium text-foreground/85">
            {title}
          </span>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span
              className="text-xl font-semibold tracking-tight tabular-nums text-foreground"
              title={fullVal}
            >
              {formattedVal}
            </span>
            {deltaDec !== null && (
              <span
                className={cn(
                  "inline-flex items-center gap-0.5 text-xs font-medium tabular-nums",
                  isGood && "text-success-foreground dark:text-success",
                  isBad && "text-destructive",
                  !isGood && !isBad && "text-muted-foreground",
                )}
              >
                {isUp ? (
                  <ArrowUpRightIcon aria-hidden="true" className="size-3.5" />
                ) : isDown ? (
                  <ArrowDownRightIcon aria-hidden="true" className="size-3.5" />
                ) : null}
                <span>
                  {deltaDec.gt(0)
                    ? `${deltaDec.toDecimalPlaces(1).toFixed(1)}%`
                    : `${deltaDec.abs().toDecimalPlaces(1).toFixed(1)}%`}
                </span>
              </span>
            )}
          </div>
        </div>

        {href && (
          <a
            href={href}
            aria-label={`Open ${title} report`}
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
          </a>
        )}
      </div>

      {sparkline.length > 1 && (
        <div className="h-12 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={sparkline}>
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--popover)",
                  borderColor: "var(--border)",
                  borderRadius: "var(--radius-md)",
                  fontSize: "12px",
                  color: "var(--foreground)",
                }}
                formatter={(val) =>
                  formatIndianMetric(String(val ?? 0), { compact: false, kind })
                }
              />
              {sparkline.some((p) => typeof p.previous === "number") && (
                <Line
                  type="monotone"
                  dataKey="previous"
                  stroke="var(--chart-compare)"
                  strokeOpacity={0.45}
                  strokeWidth={1.5}
                  strokeDasharray="3 3"
                  dot={false}
                  isAnimationActive={false}
                />
              )}
              <Line
                type="monotone"
                dataKey="current"
                stroke="var(--chart-1)"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {(formattedPrev || subtitle) && (
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="truncate">{subtitle ?? ""}</span>
          {formattedPrev && (
            <span className="shrink-0 tabular-nums">Prev: {formattedPrev}</span>
          )}
        </div>
      )}
    </div>
  );
}

export interface AnalyticsMetricStripItem {
  id: string;
  title: string;
  value: string | number;
  previousValue?: string | number | null;
  changePercent?: string | null;
  kind?: MetricFormatKind;
  invertDeltaColor?: boolean;
  sparkline?: SparklinePoint[];
  href?: string;
  subtitle?: string;
  tooltip?: string;
}

export function AnalyticsMetricStrip({
  items,
  compact = true,
  columns,
  "aria-label": ariaLabel = "Key metrics",
  className,
}: {
  items: AnalyticsMetricStripItem[];
  compact?: boolean;
  columns?: 2 | 3 | 4 | 5 | 6;
  "aria-label"?: string;
  className?: string;
}): React.ReactElement {
  const stripItems: StatItem[] = items.map((item) => {
    const kind = item.kind ?? "money";
    const deltaDec = parseDelta(item.changePercent);
    const isUp = deltaDec !== null && deltaDec.gt(0);
    const isDown = deltaDec !== null && deltaDec.lt(0);
    const isGood = item.invertDeltaColor ? isDown : isUp;

    const formattedPrev =
      item.previousValue !== null && item.previousValue !== undefined
        ? formatIndianMetric(item.previousValue, { compact, kind })
        : null;

    return {
      id: item.id,
      label: item.title,
      value: formatIndianMetric(item.value, { compact, kind }),
      valueTitle: formatIndianMetric(item.value, { compact: false, kind }),
      dottedLabel: true,
      tooltip:
        item.tooltip ??
        (formattedPrev ? `Previous period: ${formattedPrev}` : undefined),
      delta:
        deltaDec !== null
          ? {
              value: `${deltaDec.abs().toDecimalPlaces(1).toFixed(1)}%`,
              isPositive: isUp,
              isGood: deltaDec.isZero() ? undefined : isGood,
            }
          : undefined,
      sub:
        item.subtitle ?? (formattedPrev ? `Prev: ${formattedPrev}` : undefined),
      sparkline: item.sparkline,
      href: item.href,
    };
  });

  return (
    <StatStrip
      aria-label={ariaLabel}
      items={stripItems}
      columns={columns}
      className={className}
    />
  );
}
