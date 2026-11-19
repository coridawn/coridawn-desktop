"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Money } from "@indisoftpro/ui/components/ui/money";
import type { Fact } from "@indisoftpro/ai";
import {
  ExternalLinkIcon,
  FileTextIcon,
} from "@indisoftpro/ui/components/ui/icons";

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
      className={`rounded-card border-0 bg-card p-[var(--space-card-pad-sm)] shadow-container space-y-3 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-control bg-surface-secondary text-foreground">
            <FileTextIcon className="size-4" />
          </div>
          <div>
            <h4 className="text-body font-semibold text-foreground">{title}</h4>
            <p className="text-caption">{summary}</p>
          </div>
        </div>

        <Button
          size="xs"
          variant="secondary"
          render={<Link href={link} />}
          className="shrink-0"
        >
          <ExternalLinkIcon className="size-3.5 mr-1" />
          Full Report
        </Button>
      </div>

      {totals.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-border/40">
          {totals.map((t, idx) => (
            <div
              key={idx}
              className="rounded-control bg-surface-secondary/50 p-2"
            >
              <span className="text-caption block truncate">{t.label}</span>
              <span className="text-label font-semibold text-foreground tabular-nums">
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
