"use client";

import { Card } from "@indisoftpro/ui/components/ui/card";
import { Input } from "@indisoftpro/ui/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  BarChart3Icon,
  SearchIcon,
  TableIcon,
  TrendingUpIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { useMemo, useState } from "react";
import Link from "next/link";
import { SceneHeader } from "@/components/shell/scene-header";
import { type ReportDefinition, reportCatalogue } from "@/lib/report-catalogue";

const kindIcon = {
  trend: TrendingUpIcon,
  table: TableIcon,
  bar: BarChart3Icon,
} as const;

export function ReportsIndex() {
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return reportCatalogue;
    return reportCatalogue.filter(
      (r: ReportDefinition) =>
        r.name.toLowerCase().includes(needle) ||
        r.description.toLowerCase().includes(needle),
    );
  }, [query]);

  return (
    <main className="flex flex-col gap-4 px-5 py-4">
      <SceneHeader
        description="Statements, registers and books computed from your posted entries."
        icon={
          <BarChart3Icon aria-hidden="true" className="size-5 text-chart-1" />
        }
        title="Reports"
      />
      <div className="relative w-full max-w-xs">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute start-2.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          aria-label="Search reports"
          className="ps-8"
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for reports"
          value={query}
        />
      </div>
      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-px" />
              <TableHead>Report</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  className="text-muted-foreground py-6 text-center"
                  colSpan={2}
                >
                  No report matches “{query}”.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => {
                const Icon = kindIcon[r.kind];
                return (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Icon
                        aria-hidden="true"
                        className="size-5 text-chart-1"
                      />
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <Link
                        className="font-semibold hover:underline"
                        href={`/reports/${r.id}`}
                      >
                        {r.name}
                      </Link>
                      <p className="text-muted-foreground text-xs">
                        {r.description}
                      </p>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>
    </main>
  );
}
