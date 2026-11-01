"use client";

import type { Observation } from "@indisoftpro/contracts";
import type { ChecklistItem } from "@indisoftpro/services/automation";
import { formatDate } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/ui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@indisoftpro/ui/components/ui/card";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import { SetupChecklistCard } from "./setup-checklist-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  RefreshCwIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import Decimal from "decimal.js";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChartCard } from "@/components/patterns/chart-card";
import { FilterBar } from "@/components/patterns/filter-bar";
import { KpiTile } from "@/components/patterns/kpi-tile";
import { RightRail } from "@/components/patterns/right-rail";
import { SceneHeader } from "@/components/shell/scene-header";
import { useAiPanel } from "@/components/shell/ai-panel-context";
import type { DashboardData, PeriodSelection } from "@/lib/dashboard-data";
import { DemoBanner } from "./demo-banner";

const LAKH = new Decimal(100_000);

/** Recharts axes only take numbers, so a decimal string ends its life here. */
const lakh = (value: string) =>
  new Decimal(value).div(LAKH).toDecimalPlaces(2).toNumber();

const PERIOD_LABELS = {
  this_month: "This month",
  last_30_days: "Last 30 days",
  this_fy: "This financial year",
  custom: "Custom range",
} as const;

const STATUS_VARIANT = {
  posted: "success",
  draft: "info",
  reversed: "outline",
  amended: "warning",
} as const;

const SEVERITY_DOT: Record<Observation["severity"], string> = {
  info: "bg-info",
  warning: "bg-warning",
  critical: "bg-destructive",
};

export function DashboardView({
  data,
  selection,
  isDemo,
  checklist,
}: {
  data: DashboardData;
  selection: PeriodSelection;
  isDemo: boolean;
  checklist?: ChecklistItem[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { ask } = useAiPanel();

  const apply = (next: Partial<PeriodSelection>) => {
    const merged = { ...selection, ...next };
    const params = new URLSearchParams({
      period: merged.key,
      compare: merged.compare ? "1" : "0",
    });
    if (merged.key === "custom" && merged.custom) {
      params.set("from", merged.custom.from);
      params.set("to", merged.custom.to);
    }
    router.replace(`${pathname}?${params.toString()}`);
  };

  const period = data.period;
  const hasEntries = data.recent.length > 0;

  const trend = data.trend.map((point) => ({
    label: point.label,
    sales: lakh(point.sales),
    purchases: lakh(point.purchases),
  }));
  const cashFlow = data.cashFlow.map((point) => ({
    label: point.label,
    inflow: lakh(point.inflow),
    outflow: lakh(point.outflow),
  }));
  const expenses = data.expenses.map((row) => ({
    label: row.accountName,
    amount: lakh(row.amount),
  }));

  return (
    <main className="flex flex-col gap-6 p-6">
      <SceneHeader
        description={`${formatDate(period.from)} to ${formatDate(period.to)}`}
        icon={
          <SparklesIcon aria-hidden="true" className="size-5 text-chart-1" />
        }
        title="Business overview"
      />

      {isDemo && <DemoBanner />}
      {checklist && <SetupChecklistCard items={checklist} />}

      <FilterBar
        end={
          <>
            <div className="flex items-center gap-2">
              <Switch
                aria-label="Compare to previous period"
                checked={selection.compare}
                onCheckedChange={(compare) => apply({ compare })}
              />
              <Label className="text-muted-foreground text-xs">
                Compare to previous period
              </Label>
            </div>
            <Button onClick={() => router.refresh()} size="sm" variant="chunky">
              <RefreshCwIcon aria-hidden="true" />
              Refresh
            </Button>
          </>
        }
        start={
          <>
            <Select
              onValueChange={(key) => {
                if (key) apply({ key: key as PeriodSelection["key"] });
              }}
              value={selection.key}
            >
              <SelectTrigger aria-label="Period" className="w-48" size="sm">
                <SelectValue>{PERIOD_LABELS[selection.key as keyof typeof PERIOD_LABELS] ?? "This month"}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {(
                  Object.keys(PERIOD_LABELS) as (keyof typeof PERIOD_LABELS)[]
                ).map((key) => (
                  <SelectItem key={key} value={key}>
                    {PERIOD_LABELS[key]}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            {selection.key === "custom" && (
              <div className="flex items-center gap-2">
                <Input
                  aria-label="From date"
                  className="w-40"
                  onChange={(event) =>
                    apply({
                      custom: {
                        from: event.target.value,
                        to: selection.custom?.to ?? period.to,
                      },
                    })
                  }
                  type="date"
                  value={selection.custom?.from ?? period.from}
                />
                <Input
                  aria-label="To date"
                  className="w-40"
                  onChange={(event) =>
                    apply({
                      custom: {
                        from: selection.custom?.from ?? period.from,
                        to: event.target.value,
                      },
                    })
                  }
                  type="date"
                  value={selection.custom?.to ?? period.to}
                />
              </div>
            )}
          </>
        }
      />

      {!hasEntries && (
        <Card>
          <CardPanel className="flex flex-col gap-3">
            <CardTitle className="text-base">Get started</CardTitle>
            <p className="text-muted-foreground text-sm">
              This company has no entries yet, so every figure below is a real
              zero. Add your first sale, enter opening balances, or import your
              Tally data to fill the dashboard.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button render={<Link href="/vouchers/new" />} size="sm">
                Add your first sale
              </Button>
              <Button
                render={<Link href="/settings/books" />}
                size="sm"
                variant="chunky"
              >
                Enter opening balances
              </Button>
              <Button
                disabled
                size="sm"
                title="Tally import arrives with the automation phase."
                variant="chunky"
              >
                Import from Tally
              </Button>
            </div>
          </CardPanel>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {data.kpis.map((kpi) => (
          <KpiTile key={kpi.key} kpi={kpi} onExplain={ask} />
        ))}
      </div>

      <div className="flex flex-col gap-6 xl:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <ChartCard
            config={{
              sales: { color: "var(--chart-1)", label: "Sales" },
              purchases: { color: "var(--chart-2)", label: "Purchases" },
            }}
            data={trend}
            kind="area"
            meta="Values in lakh"
            title="Sales vs purchases over time"
            unit="₹ L"
            xKey="label"
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <ChartCard
              config={{
                inflow: { color: "var(--chart-3)", label: "Money in" },
                outflow: { color: "var(--chart-4)", label: "Money out" },
              }}
              data={cashFlow}
              kind="bar"
              meta="Values in lakh"
              title="Cash in vs out"
              unit="₹ L"
              xKey="label"
            />
            <ChartCard
              config={{
                amount: { color: "var(--chart-5)", label: "Spend" },
              }}
              data={expenses}
              kind="bar"
              meta="Values in lakh"
              title="Expense breakdown"
              unit="₹ L"
              xKey="label"
            />
          </div>

          <Card>
            <CardHeader className="flex flex-row items-center gap-2">
              <CardTitle className="text-base">Top 5 customers</CardTitle>
              <Link
                className="ms-auto text-primary text-xs hover:underline"
                href="/reports/receivables"
              >
                Open receivables
              </Link>
            </CardHeader>
            <CardPanel>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead className="text-right">Revenue</TableHead>
                    <TableHead className="text-right">Outstanding</TableHead>
                    <TableHead className="text-right">Last entry</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.topCustomers.length === 0 ? (
                    <TableRow>
                      <TableCell className="text-muted-foreground" colSpan={4}>
                        No sales in this period.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.topCustomers.map((row) => (
                      <TableRow key={row.accountId}>
                        <TableCell>{row.name}</TableCell>
                        <TableCell className="text-right">
                          <Money value={row.revenue} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={row.outstanding} zeroAsDash />
                        </TableCell>
                        <TableCell className="text-right">
                          {row.lastEntryDate ? (
                            <DateText value={row.lastEntryDate} />
                          ) : (
                            "—"
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardPanel>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center gap-2">
              <CardTitle className="text-base">Overdue invoices</CardTitle>
              <Link
                className="ms-auto text-primary text-xs hover:underline"
                href="/reports/receivables"
              >
                Open ageing
              </Link>
            </CardHeader>
            <CardPanel>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead className="text-right">Due</TableHead>
                    <TableHead className="text-right">Outstanding</TableHead>
                    <TableHead className="text-right">Days late</TableHead>
                    <TableHead className="text-right" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.overdue.length === 0 ? (
                    <TableRow>
                      <TableCell className="text-muted-foreground" colSpan={6}>
                        Nothing is overdue.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.overdue.map((row) => (
                      <TableRow key={row.voucherId}>
                        <TableCell>
                          <Link
                            className="hover:underline"
                            href={`/vouchers/${row.voucherId}`}
                          >
                            {row.voucherNumber}
                          </Link>
                        </TableCell>
                        <TableCell>{row.partyName}</TableCell>
                        <TableCell className="text-right">
                          {row.dueDate ? <DateText value={row.dueDate} /> : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={row.outstanding} />
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.daysLate}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            disabled
                            size="xs"
                            title="Reminders arrive with the automation phase; nothing is ever sent without your approval."
                            variant="chunky"
                          >
                            Draft reminder
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardPanel>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center gap-2">
              <CardTitle className="text-base">Recent entries</CardTitle>
              <Link
                className="ms-auto text-primary text-xs hover:underline"
                href="/vouchers"
              >
                Open day book
              </Link>
            </CardHeader>
            <CardPanel>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Number</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Party</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.recent.length === 0 ? (
                    <TableRow>
                      <TableCell className="text-muted-foreground" colSpan={6}>
                        No entries in this period.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.recent.map((row) => (
                      <TableRow key={row.voucherId}>
                        <TableCell>
                          <DateText value={row.date} />
                        </TableCell>
                        <TableCell>
                          <Link
                            className="hover:underline"
                            href={`/vouchers/${row.voucherId}`}
                          >
                            {row.voucherNumber}
                          </Link>
                        </TableCell>
                        <TableCell className="capitalize">
                          {row.voucherType.replace(/_/g, " ")}
                        </TableCell>
                        <TableCell>{row.partyName ?? "—"}</TableCell>
                        <TableCell className="text-right">
                          <Money value={row.amount} />
                        </TableCell>
                        <TableCell>
                          <Badge size="sm" variant={STATUS_VARIANT[row.status]}>
                            {row.status}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardPanel>
          </Card>
        </div>

        <RightRail title="Things to look at">
          {data.observations.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Nothing needs attention for this period.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {data.observations.map((observation) => (
                <li className="flex flex-col gap-1" key={observation.id}>
                  <span className="flex items-center gap-2 text-sm">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        SEVERITY_DOT[observation.severity],
                      )}
                    />
                    {observation.title}
                  </span>
                  <p className="text-muted-foreground text-xs">
                    {observation.detail}
                  </p>
                  <span className="flex items-center gap-2">
                    {observation.href && (
                      <Link
                        className="text-primary text-xs hover:underline"
                        href={observation.href}
                      >
                        Open
                      </Link>
                    )}
                    {observation.explainQuestion && (
                      <Button
                        className="h-auto px-1 text-xs"
                        onClick={() => ask(observation.explainQuestion ?? "")}
                        size="xs"
                        variant="ghost"
                      >
                        <SparklesIcon aria-hidden="true" className="text-ai" />
                        Explain
                      </Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </RightRail>
      </div>
    </main>
  );
}
