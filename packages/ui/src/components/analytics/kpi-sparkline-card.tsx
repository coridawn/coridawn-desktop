"use client";

import * as React from "react";
import { Line, LineChart, ResponsiveContainer, Tooltip } from "recharts";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  ArrowRightIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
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
  const deltaNum =
    changePercent !== null && changePercent !== undefined
      ? Number(changePercent)
      : null;
  const hasDelta = deltaNum !== null && Number.isFinite(deltaNum);
  const isUp = hasDelta && deltaNum > 0;
  const isDown = hasDelta && deltaNum < 0;
  const isGood = invertDeltaColor ? isDown : isUp;
  const isBad = invertDeltaColor ? isUp : isDown;

  const badgeVariant = isGood
    ? "success-light"
    : isBad
      ? "destructive-light"
      : "outline";

  const formattedVal = formatIndianMetric(value, { compact, kind });
  const formattedPrev =
    previousValue !== null && previousValue !== undefined
      ? formatIndianMetric(previousValue, { compact, kind })
      : null;

  return (
    <div
      className={cn(
        "rounded-card border border-border bg-card p-4 shadow-container flex flex-col justify-between gap-3 transition-colors hover:border-border/80",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-medium text-muted-foreground truncate">
            {title}
          </p>
          <p
            className="text-xl font-semibold tracking-tight tabular-nums text-foreground truncate"
            title={formatIndianMetric(value, { compact: false, kind })}
          >
            {formattedVal}
          </p>
        </div>

        {href && (
          <a
            href={href}
            aria-label={`Open ${title} report`}
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowRightIcon className="size-3.5" aria-hidden="true" />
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
                  formatIndianMetric(Number(val ?? 0), { compact: false, kind })
                }
              />
              {sparkline.some((p) => typeof p.previous === "number") && (
                <Line
                  type="monotone"
                  dataKey="previous"
                  stroke="var(--chart-neutral)"
                  strokeWidth={1.5}
                  strokeDasharray="3 3"
                  dot={false}
                  isAnimationActive={false}
                />
              )}
              <Line
                type="monotone"
                dataKey="current"
                stroke="var(--chart-2)"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-xs">
        {hasDelta ? (
          <Badge variant={badgeVariant} className="gap-1 tabular-nums">
            {isUp ? (
              <TrendingUpIcon className="size-3" aria-hidden="true" />
            ) : isDown ? (
              <TrendingDownIcon className="size-3" aria-hidden="true" />
            ) : null}
            <span>{deltaNum > 0 ? `+${deltaNum.toFixed(1)}%` : `${deltaNum.toFixed(1)}%`}</span>
          </Badge>
        ) : (
          <span className="text-muted-foreground truncate">
            {subtitle ?? "Current period"}
          </span>
        )}

        {formattedPrev && (
          <span className="text-muted-foreground tabular-nums truncate">
            Prev: {formattedPrev}
          </span>
        )}
      </div>
    </div>
  );
}
