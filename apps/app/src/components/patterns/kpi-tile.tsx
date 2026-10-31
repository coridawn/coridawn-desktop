"use client";

import type { Kpi } from "@indisoftpro/contracts";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card, CardPanel } from "@indisoftpro/ui/components/ui/card";
import { SparklesIcon } from "@indisoftpro/ui/components/ui/icons";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { PercentText } from "@indisoftpro/ui/components/ui/percent-text";
import Link from "next/link";

/**
 * One dashboard figure. The tile links to the report behind it and offers an
 * Explain action, which queues the KPI's own question for the assistant.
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
    <Card>
      <CardPanel className="flex flex-col gap-1.5">
        <div className="flex items-start gap-2">
          <span className="text-muted-foreground text-xs">{kpi.label}</span>
          <Button
            aria-label={`Explain ${kpi.label}`}
            className="ms-auto shrink-0"
            onClick={() => onExplain(kpi.explainQuestion)}
            size="icon-xs"
            variant="ghost"
          >
            <SparklesIcon aria-hidden="true" className="text-ai" />
          </Button>
        </div>
        <Money className="font-semibold text-2xl" compact value={kpi.value} />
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
        <Link className="text-primary text-xs hover:underline" href={kpi.href}>
          Open report
        </Link>
      </CardPanel>
    </Card>
  );
}
