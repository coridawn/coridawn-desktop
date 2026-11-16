"use client";

import type { Kpi } from "@indisoftpro/contracts";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { SparklesIcon } from "@indisoftpro/ui/components/ui/icons";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { PercentText } from "@indisoftpro/ui/components/ui/percent-text";
import Link from "next/link";

/**
 * One dashboard figure per U1 & U2:
 * Bordered container on L1 frame (--card fill, 1px --border).
 */
export function KpiTile({
  kpi,
  onExplain,
}: {
  kpi: Kpi;
  onExplain: (question: string) => void;
}) {
  const change = kpi.previousValue === null ? null : kpi.changePercent;
  return (
    <div className="rounded-card border-0 bg-card p-[var(--space-card-pad-sm)] shadow-container flex flex-col gap-1.5 justify-between">
      <div className="flex items-start gap-2">
        <span className="text-th text-muted-foreground">{kpi.label}</span>
        <Button
          aria-label={`Explain ${kpi.label}`}
          className="ms-auto shrink-0 size-7"
          onClick={() => onExplain(kpi.explainQuestion)}
          size="icon-xs"
          variant="ghost"
        >
          <SparklesIcon
            aria-hidden="true"
            className="text-accent-purple size-3.5"
          />
        </Button>
      </div>
      <Money className="text-kpi font-semibold" compact value={kpi.value} />
      {change === null ? (
        <span className="text-muted-foreground text-xs">
          No previous period
        </span>
      ) : (
        <span className="flex items-center gap-1 text-muted-foreground text-xs">
          <PercentText alignRight={false} showPlus value={change} />
          <span>vs previous period</span>
        </span>
      )}
      <Link
        className="text-primary text-xs hover:underline mt-1 font-medium"
        href={kpi.href}
      >
        Open report
      </Link>
    </div>
  );
}
