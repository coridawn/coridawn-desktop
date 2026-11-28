"use client";

import { Button } from "@indisoftpro/ui/components/ui/button";
import { ChartPanel } from "@indisoftpro/ui/components/patterns/chart-panel";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@indisoftpro/ui/components/ui/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { TableIcon } from "@indisoftpro/ui/components/ui/icons";
import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts";

type Row = Record<string, string | number>;

export function ChartCard({
  title,
  data,
  xKey,
  config,
  kind = "area",
  meta,
  unit,
}: {
  title: string;
  data: Row[];
  xKey: string;
  config: ChartConfig;
  kind?: "area" | "bar";
  meta?: string;
  unit?: string;
}) {
  const [details, setDetails] = useState(false);
  const keys = Object.keys(config);

  return (
    <ChartPanel
      action={
        data.length > 0 ? (
          <Button
            aria-pressed={details}
            onClick={() => setDetails((d) => !d)}
            size="sm"
            variant="secondary"
          >
            <TableIcon aria-hidden="true" />
            {details ? "Hide details" : "Show details"}
          </Button>
        ) : undefined
      }
      description={meta}
      emptyDescription="No entries in this period."
      isEmpty={data.length === 0}
      title={title}
    >
      <div className="flex flex-col gap-4">
        <ChartContainer className="aspect-auto h-64 w-full" config={config}>
          {kind === "area" ? (
            <AreaChart
              accessibilityLayer
              data={data}
              margin={{ left: 0, right: 8 }}
            >
              <CartesianGrid vertical={false} />
              <XAxis
                axisLine={false}
                dataKey={xKey}
                tickLine={false}
                tickMargin={8}
              />
              <YAxis axisLine={false} tickLine={false} width={32} />
              <ChartTooltip content={<ChartTooltipContent />} />
              {keys.map((k, i) => (
                <Area
                  dataKey={k}
                  fill={
                    i === 0
                      ? `color-mix(in oklch, var(--color-${k}) 10%, transparent)`
                      : "transparent"
                  }
                  key={k}
                  stroke={`var(--color-${k})`}
                  strokeWidth={2}
                  type="monotone"
                />
              ))}
              <ChartLegend content={<ChartLegendContent />} />
            </AreaChart>
          ) : (
            <BarChart accessibilityLayer data={data}>
              <CartesianGrid vertical={false} />
              <XAxis
                axisLine={false}
                dataKey={xKey}
                tickLine={false}
                tickMargin={8}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              {keys.map((k) => (
                <Bar
                  dataKey={k}
                  fill={`var(--color-${k})`}
                  key={k}
                  radius={4}
                  stroke="var(--background)"
                  strokeWidth={1}
                />
              ))}
            </BarChart>
          )}
        </ChartContainer>

        {details && data.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{xKey}</TableHead>
                {keys.map((k) => (
                  <TableHead className="text-right" key={k}>
                    {String(config[k]?.label ?? k)}
                    {unit ? ` (${unit})` : ""}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((row) => (
                <TableRow key={String(row[xKey])}>
                  <TableCell>{row[xKey]}</TableCell>
                  {keys.map((k) => (
                    <TableCell className="text-right tabular-nums" key={k}>
                      {row[k]}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </ChartPanel>
  );
}
