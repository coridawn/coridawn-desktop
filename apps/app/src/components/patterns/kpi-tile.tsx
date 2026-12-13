"use client";

import type { Kpi } from "@coridawn/contracts";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  ArrowDownRightIcon,
  ArrowUpRightIcon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { Money } from "@coridawn/ui/components/ui/money";
import { cn } from "@coridawn/ui/lib/utils";
import Decimal from "decimal.js";
import Link from "next/link";

/**
 * One dashboard metric card styled to match Shopify's clean dotted-label +
 * inline trend indicator aesthetic.
 */
export function KpiTile({
  kpi,
  onExplain,
}: {
  kpi: Kpi;
  onExplain: (question: string) => void;
}) {
  const change = kpi.previousValue === null ? null : kpi.changePercent;
  let changeDec: Decimal | null = null;
  if (change !== null && change !== undefined && change !== "") {
    try {
      const parsed = new Decimal(change);
      if (parsed.isFinite()) changeDec = parsed;
    } catch {
      changeDec = null;
    }
  }
  const isUp = changeDec !== null && changeDec.gt(0);
  const isDown = changeDec !== null && changeDec.lt(0);

  return (
    <div className="rounded-card bg-card p-card-pad-sm shadow-container flex flex-col gap-2 justify-between">
      <div className="flex items-start justify-between gap-2">
        <span className="w-fit border-b-2 border-dotted border-muted-foreground/45 pb-px text-xs font-medium text-foreground/85">
          {kpi.label}
        </span>
        <Button
          aria-label={`Explain ${kpi.label}`}
          className="ms-auto shrink-0 size-7"
          onClick={() => onExplain(kpi.explainQuestion)}
          size="icon"
          variant="tertiary"
        >
          <SparklesIcon aria-hidden="true" className="text-ai" />
        </Button>
      </div>
      <div className="flex flex-wrap items-baseline gap-2">
        <Money
          className="text-xl font-semibold tracking-tight"
          compact
          value={kpi.value}
          alignRight={false}
        />
        {changeDec !== null && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-xs font-medium tabular-nums",
              isUp && "text-success-foreground dark:text-success",
              isDown && "text-destructive",
              !isUp && !isDown && "text-muted-foreground",
            )}
          >
            {isUp ? (
              <ArrowUpRightIcon aria-hidden="true" className="size-3.5" />
            ) : isDown ? (
              <ArrowDownRightIcon aria-hidden="true" className="size-3.5" />
            ) : null}
            <span>{changeDec.abs().toDecimalPlaces(1).toFixed(1)}%</span>
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground truncate">
          {changeDec === null ? "No previous period" : "vs previous period"}
        </span>
        <Link
          className="text-primary hover:underline font-medium shrink-0 inline-flex items-center gap-0.5"
          href={kpi.href}
        >
          <span>Report</span>
          <ArrowUpRightIcon aria-hidden="true" className="size-3" />
        </Link>
      </div>
    </div>
  );
}
