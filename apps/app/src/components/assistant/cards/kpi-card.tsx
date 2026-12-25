"use client";

import * as React from "react";
import { Money } from "@coridawn/ui/components/ui/money";
import { Badge } from "@coridawn/ui/components/reui/badge";

export interface KpiCardProps {
  label: string;
  value: string;
  change?: string;
  period?: string;
  sparkline?: number[];
  className?: string;
}

export function KpiCard({
  label,
  value,
  change,
  period,
  sparkline = [20, 32, 28, 45, 40, 58, 65, 80],
  className = "",
}: KpiCardProps) {
  const isPositive = change && !change.startsWith("-");
  const isMoney =
    !isNaN(Number(value.replace(/[^0-9.-]/g, ""))) && value.includes(".");

  // Generate SVG path for sparkline
  const min = Math.min(...sparkline);
  const max = Math.max(...sparkline);
  const range = max - min || 1;
  const width = 100;
  const height = 30;

  const points = sparkline
    .map((val, idx) => {
      const x = (idx / (sparkline.length - 1)) * width;
      const y = height - ((val - min) / range) * (height - 6) - 3;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <div
      data-testid="assistant-kpi-card"
      className={`rounded-xl border border-border bg-card p-3.5 transition-colors ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-caption font-medium text-muted-foreground">
          {label}
        </span>
        {period && (
          <span className="shrink-0 text-caption text-muted-foreground">
            {period}
          </span>
        )}
      </div>

      <div className="flex items-baseline justify-between gap-3 mt-1">
        <div className="text-kpi text-foreground tabular-nums">
          {isMoney ? <Money value={value} tabular /> : value}
        </div>

        {change && (
          <Badge
            className="tabular-nums"
            variant={isPositive ? "success-light" : "destructive-light"}
          >
            {isPositive ? `+${change}` : change}
          </Badge>
        )}
      </div>

      {sparkline.length > 1 && (
        <div className="mt-3 h-8 w-full">
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${width} ${height}`}
            className="h-full w-full overflow-visible"
            preserveAspectRatio="none"
          >
            <polyline
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={isPositive ? "text-success" : "text-primary"}
              points={points}
            />
          </svg>
        </div>
      )}
    </div>
  );
}
