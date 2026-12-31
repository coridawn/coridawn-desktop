"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@coridawn/ui/components/ui/button";
import { Money } from "@coridawn/ui/components/ui/money";
import type { Fact } from "@coridawn/ai";
import {
  ArrowUpRightIcon,
  FileTextIcon,
} from "@coridawn/ui/components/ui/icons";

export interface ReportCardProps {
  title: string;
  summary: string;
  totals?: Fact[];
  link?: string;
  className?: string;
}

export function ReportCard({
  title,
  summary,
  totals = [],
  link = "/reports",
  className = "",
}: ReportCardProps) {
  return (
    <div
      data-testid="assistant-report-card"
      className={`flex flex-col overflow-hidden rounded-2xl border border-border bg-card ${className}`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border-subdued px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <FileTextIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h4 className="truncate text-label font-semibold text-foreground">
              {title}
            </h4>
            <p className="truncate text-caption text-muted-foreground">
              {summary}
            </p>
          </div>
        </div>

        <Button
          size="sm"
          shape="control"
          variant="secondary"
          render={<Link href={link} />}
          className="shrink-0"
        >
          <span>Open report</span>
          <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
        </Button>
      </div>

      {totals.length > 0 && (
        <div className="grid grid-cols-2 divide-x divide-y divide-border-subdued sm:grid-cols-3">
          {totals.map((t, idx) => (
            <div
              key={idx}
              className="flex min-w-0 flex-col gap-0.5 px-3.5 py-2.5"
            >
              <span className="truncate text-caption text-muted-foreground">
                {t.label}
              </span>
              <span className="truncate text-label font-semibold tabular-nums text-foreground">
                {t.kind === "money" ? (
                  <Money value={t.value} tabular />
                ) : (
                  t.value
                )}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
