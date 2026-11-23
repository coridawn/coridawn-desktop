"use client";

import * as React from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface CohortRow {
  cohortLabel: string;
  baseCount: number;
  baseLabel?: string;
  periods: Array<number | null>; // 0..100 percentages
}

function cellHeatClass(pct: number | null): string {
  if (pct === null) return "text-muted-foreground";
  if (pct >= 75) return "bg-chart-2/70 text-primary-foreground font-semibold";
  if (pct >= 50) return "bg-chart-2/45 text-foreground font-medium";
  if (pct >= 25) return "bg-chart-2/25 text-foreground";
  if (pct > 0) return "bg-chart-2/10 text-foreground";
  return "bg-surface-subdued text-muted-foreground";
}

export function CohortHeatmapGrid({
  rows,
  periodHeaders = ["M+0", "M+1", "M+2", "M+3", "M+4", "M+5"],
  entityLabel = "Cohort",
  countHeader = "Size",
}: {
  rows: CohortRow[];
  periodHeaders?: string[];
  entityLabel?: string;
  countHeader?: string;
}): React.ReactElement {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{entityLabel}</TableHead>
          <TableHead className="text-right">{countHeader}</TableHead>
          {periodHeaders.map((h) => (
            <TableHead key={h} className="text-center">
              {h}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.cohortLabel}>
            <TableCell className="font-medium text-xs text-foreground">
              {row.cohortLabel}
            </TableCell>
            <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
              {row.baseCount}
              {row.baseLabel ? ` ${row.baseLabel}` : ""}
            </TableCell>
            {periodHeaders.map((_, idx) => {
              const pct = row.periods[idx] ?? null;
              return (
                <TableCell
                  key={idx}
                  className={cn(
                    "text-center text-xs tabular-nums",
                    cellHeatClass(pct),
                  )}
                >
                  {pct === null ? "—" : `${pct.toFixed(0)}%`}
                </TableCell>
              );
            })}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
