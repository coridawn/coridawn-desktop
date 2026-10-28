"use client";

import { formatINR } from "@indisoftpro/i18n";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@indisoftpro/ui/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { Tabs, TabsList, TabsTab } from "@indisoftpro/ui/components/ui/tabs";
import {
  AlertTriangleIcon,
  CalendarIcon,
  ChevronDownIcon,
  ClockIcon,
  FilterIcon,
  GaugeIcon,
  RefreshCwIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { ChartCard } from "@/components/patterns/chart-card";
import { FilterBar } from "@/components/patterns/filter-bar";
import { KpiTile } from "@/components/patterns/kpi-tile";
import { RightRail } from "@/components/patterns/right-rail";
import { SampleBadge } from "@/components/patterns/sample-badge";
import { SceneHeader } from "@/components/shell/scene-header";
import { ageing, kpis, salesTrend, topCustomers } from "@/lib/mock";

export function DashboardView() {
  return (
    <main className="flex flex-col gap-4 px-5 py-4">
      <SceneHeader
        description="Sales, purchases, cash and dues at a glance."
        icon={<GaugeIcon aria-hidden="true" className="size-5 text-primary" />}
        title="Business overview"
      />
      <Tabs defaultValue="overview">
        <TabsList variant="underline">
          <TabsTab value="overview">Overview</TabsTab>
          <TabsTab value="cash">Cash flow</TabsTab>
          <TabsTab value="dues">Receivables</TabsTab>
        </TabsList>
      </Tabs>
      <FilterBar
        end={
          <>
            <Button size="sm" variant="chunky">
              <FilterIcon aria-hidden="true" />
              Filters
              <ChevronDownIcon aria-hidden="true" />
            </Button>
            <SampleBadge />
          </>
        }
        start={
          <>
            <Button aria-label="Refresh" size="icon-sm" variant="chunky">
              <RefreshCwIcon aria-hidden="true" />
            </Button>
            <Button size="sm" variant="chunky">
              <CalendarIcon aria-hidden="true" />
              Last 7 days
              <ChevronDownIcon aria-hidden="true" />
            </Button>
            <Button size="sm" variant="chunky">
              <ClockIcon aria-hidden="true" />
              Previous period
              <ChevronDownIcon aria-hidden="true" />
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {kpis.map((k) => (
          <KpiTile
            key={k.label}
            label={k.label}
            prior={k.prior}
            value={k.value}
          />
        ))}
      </div>
      <div className="flex flex-col gap-4 xl:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <ChartCard
            config={{
              sales: { label: "Sales", color: "var(--chart-1)" },
              purchases: { label: "Purchases", color: "var(--chart-2)" },
            }}
            data={salesTrend}
            meta="Updated 5 minutes ago · values in lakh"
            title="Sales vs purchases"
            unit="₹ L"
            xKey="day"
          />
          <div className="grid gap-4 md:grid-cols-2">
            <ChartCard
              config={{
                amount: { label: "Outstanding", color: "var(--chart-1)" },
              }}
              data={ageing}
              kind="bar"
              meta="Updated 5 minutes ago"
              title="Receivables ageing"
              unit="₹ L"
              xKey="bucket"
            />
            <Card>
              <CardHeader className="flex flex-row items-center gap-2">
                <div className="flex flex-col gap-0.5">
                  <CardTitle className="text-base">Top customers</CardTitle>
                  <span className="text-muted-foreground text-xs">
                    Updated 5 minutes ago
                  </span>
                </div>
                <span className="ms-auto">
                  <SampleBadge />
                </span>
              </CardHeader>
              <CardPanel>
                <Table>
                  <TableBody>
                    {topCustomers.map((c) => (
                      <TableRow key={c.name}>
                        <TableCell>{c.name}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatINR(c.amount)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardPanel>
            </Card>
          </div>
        </div>
        <RightRail title="Needs attention">
          <ul className="flex flex-col gap-3 text-sm">
            <li className="flex gap-2">
              <AlertTriangleIcon
                aria-hidden="true"
                className="size-4 shrink-0 text-warning"
              />
              4 bills due this week
            </li>
            <li className="flex gap-2">
              <AlertTriangleIcon
                aria-hidden="true"
                className="size-4 shrink-0 text-warning"
              />
              2 AI drafts awaiting review
            </li>
            <li className="flex gap-2">
              <AlertTriangleIcon
                aria-hidden="true"
                className="size-4 shrink-0 text-destructive"
              />
              Bank statement not reconciled
            </li>
          </ul>
          <div>
            <SampleBadge />
          </div>
        </RightRail>
      </div>
    </main>
  );
}
