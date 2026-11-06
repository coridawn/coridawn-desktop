"use client";

import * as React from "react";
import { Money } from "@indisoftpro/ui/components/ui/money";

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
  const isMoney = !isNaN(Number(value.replace(/[^0-9.-]/g, ""))) && value.includes(".");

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
      className={`rounded-xl border border-border bg-card p-4 shadow-(--p-shadow-100) transition-all ${className}`}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
          {label}
        </span>
        {period && (
          <span className="text-[11px] text-muted-foreground font-normal">
            {period}
          </span>
        )}
      </div>

      <div className="flex items-baseline justify-between gap-3 mt-1">
        <div className="text-2xl font-bold tracking-tight text-foreground tabular-nums">
          {isMoney ? <Money value={value} tabular /> : value}
        </div>

        {change && (
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
              isPositive
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                : "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400"
            }`}
          >
            {isPositive ? `+${change}` : change}
          </span>
        )}
      </div>

      {sparkline.length > 1 && (
        <div className="mt-3 h-8 w-full">
          <svg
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
              className={isPositive ? "text-emerald-500" : "text-primary"}
              points={points}
            />
          </svg>
        </div>
      )}
    </div>
  );
}
