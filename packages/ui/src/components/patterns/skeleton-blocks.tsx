"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";

export function SkeletonTable({
  rows = 5,
  columns = 4,
  className,
}: {
  rows?: number;
  columns?: number;
  className?: string;
}): React.ReactElement {
  return (
    <div
      data-slot="skeleton-table"
      className={cn(
        "w-full rounded-md border border-border bg-card overflow-hidden",
        className,
      )}
    >
      {/* Header on L2 tint */}
      <div className="flex items-center gap-4 border-b border-border bg-tint/80 px-4 py-2.5">
        {Array.from({ length: columns }).map((_, i) => (
          <Skeleton
            key={i}
            className={cn(
              "h-3.5",
              i === 0 ? "w-32" : i === columns - 1 ? "w-20 ml-auto" : "w-24",
            )}
          />
        ))}
      </div>
      {/* Rows */}
      <div className="divide-y divide-border">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="flex items-center gap-4 px-4 py-3">
            {Array.from({ length: columns }).map((_, c) => (
              <Skeleton
                key={c}
                className={cn(
                  "h-4",
                  c === 0
                    ? "w-40"
                    : c === columns - 1
                      ? "w-16 ml-auto"
                      : "w-28",
                )}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function SkeletonStatStrip({
  count = 4,
  className,
}: {
  count?: number;
  className?: string;
}): React.ReactElement {
  const colsClass =
    count <= 2
      ? "grid-cols-1 sm:grid-cols-2"
      : count === 3
        ? "grid-cols-1 sm:grid-cols-3"
        : count === 5 || count === 10
          ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-5"
          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4";
  return (
    <div
      data-slot="skeleton-stat-strip"
      className={cn(
        "overflow-hidden rounded-card bg-card shadow-container",
        className,
      )}
    >
      <div className={cn("-ml-px -mt-px grid", colsClass)}>
        {Array.from({ length: count }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col justify-between gap-2.5 border-l border-t border-border bg-card p-4"
          >
            <Skeleton className="h-3.5 w-24" />
            <div className="flex items-end justify-between gap-3">
              <div className="flex flex-col gap-1">
                <Skeleton className="h-6 w-28" />
                <Skeleton className="h-3 w-20" />
              </div>
              <Skeleton className="h-7 w-16" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SkeletonForm({
  fields = 4,
  className,
}: {
  fields?: number;
  className?: string;
}): React.ReactElement {
  return (
    <div
      data-slot="skeleton-form"
      className={cn(
        "space-y-4 rounded-md border border-border bg-card p-6",
        className,
      )}
    >
      {Array.from({ length: fields }).map((_, i) => (
        <div key={i} className="space-y-1.5">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-8 w-full" />
        </div>
      ))}
      <div className="pt-2 flex justify-end gap-2">
        <Skeleton className="h-8 w-20" />
        <Skeleton className="h-8 w-28" />
      </div>
    </div>
  );
}

export function SkeletonChart({
  className,
}: {
  className?: string;
}): React.ReactElement {
  return (
    <div
      data-slot="skeleton-chart"
      className={cn(
        "flex flex-col gap-3 rounded-md border border-border bg-card p-5",
        className,
      )}
    >
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-6 w-24" />
      </div>
      <div className="flex items-end gap-3 h-48 pt-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton
            key={i}
            className="flex-1 rounded-t-sm"
            style={{ height: `${20 + ((i * 13) % 75)}%` }}
          />
        ))}
      </div>
    </div>
  );
}
