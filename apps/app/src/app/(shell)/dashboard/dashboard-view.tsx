"use client";

import type { Observation } from "@coridawn/contracts";
import type { ChecklistItem } from "@coridawn/services/automation";
import { formatDate } from "@coridawn/i18n";
import { Button } from "@coridawn/ui/components/ui/button";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import { Label } from "@coridawn/ui/components/ui/label";
import { Money } from "@coridawn/ui/components/ui/money";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Switch } from "@coridawn/ui/components/ui/switch";
import type { ColumnDef } from "@tanstack/react-table";
import type { DataGridFeatures } from "@coridawn/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import { RecordDataGrid } from "@/components/patterns/record-data-grid";
import { SetupChecklistCard } from "./setup-checklist-card";
import {
  RefreshCwIcon,
  BarChart3Icon,
  SparklesIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import Decimal from "decimal.js";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { StatStrip } from "@coridawn/ui/components/patterns/stat-strip";
import { ChartCard } from "@/components/patterns/chart-card";
import { FilterBar } from "@/components/patterns/filter-bar";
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

const VOUCHER_TYPE_LABELS: Record<string, string> = {
  sales: "Sale",
  purchases: "Purchase",
  receipt: "Money in",
  payment: "Money out",
  journal: "Adjustment",
  contra: "Bank transfer",
};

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
    <main className="flex flex-col gap-6 px-4 py-4 @3xl/main:px-6">
      <SceneHeader
        variant="analytics"
        actions={
          hasEntries ? (
            <Button
              primaryCta
              render={<Link href="/vouchers/new?type=sales" />}
              size="sm"
            >
              Add sale
            </Button>
          ) : null
        }
        description={`${formatDate(period.from)} to ${formatDate(period.to)}`}
        icon={
          <BarChart3Icon aria-hidden="true" className="size-4 text-chart-1" />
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
            <Button
              onClick={() => router.refresh()}
              size="sm"
              variant="secondary"
            >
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
                <SelectValue>
                  {PERIOD_LABELS[selection.key as keyof typeof PERIOD_LABELS] ??
                    "This month"}
                </SelectValue>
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
                <DateField
                  className="w-40"
                  onChange={(from) =>
                    apply({
                      custom: {
                        from,
                        to: selection.custom?.to ?? period.to,
                      },
                    })
                  }
                  value={selection.custom?.from ?? period.from}
                />
                <DateField
                  className="w-40"
                  onChange={(to) =>
                    apply({
                      custom: {
                        from: selection.custom?.from ?? period.from,
                        to,
                      },
                    })
                  }
                  value={selection.custom?.to ?? period.to}
                />
              </div>
            )}
          </>
        }
      />

      {!hasEntries && (
        <div className="rounded-md border border-border bg-card p-4 sm:p-5 flex flex-col gap-3">
          <h2 className="text-section font-semibold text-foreground">
            Get started
          </h2>
          <p className="text-muted-foreground text-sm">
            This company has no entries yet, so every figure below is a real
            zero. Add your first sale, enter opening balances, or import your
            data to fill the dashboard.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              primaryCta
              render={<Link href="/vouchers/new?type=sales" />}
              size="md"
            >
              Add your first sale
            </Button>
            <Button
              render={<Link href="/settings/books" />}
              size="sm"
              variant="secondary"
            >
              Enter opening balances
            </Button>
            <Button
              disabled
              disabledReason="Import arrives with the automation phase."
              size="sm"
              variant="secondary"
            >
              Import data
            </Button>
          </div>
        </div>
      )}

      <StatStrip
        aria-label="Key metrics"
        columns={6}
        items={data.kpis.map((kpi) => {
          const change = kpi.previousValue === null ? null : kpi.changePercent;
          let deltaDec: Decimal | null = null;
          if (change !== null && change !== undefined && change !== "") {
            try {
              const parsed = new Decimal(change);
              if (parsed.isFinite()) deltaDec = parsed;
            } catch {
              deltaDec = null;
            }
          }
          return {
            id: kpi.key,
            label: kpi.label,
            dottedLabel: true,
            value: <Money compact value={kpi.value} alignRight={false} />,
            delta:
              deltaDec !== null
                ? {
                    value: `${deltaDec.abs().toDecimalPlaces(1).toFixed(1)}%`,
                    isPositive: deltaDec.gt(0),
                  }
                : undefined,
            sub:
              deltaDec === null ? "No previous period" : "vs previous period",
            href: kpi.href,
            hrefLabel: "Open report",
            onExplain: () => ask(kpi.explainQuestion),
          };
        })}
      />

      <div className="flex flex-col gap-6 @5xl/main:flex-row">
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

          <div className="grid gap-6 @3xl/main:grid-cols-2">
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

          <div className="rounded-md border border-border bg-card overflow-hidden">
            <div className="flex flex-row items-center justify-between gap-2 p-4 border-b border-border">
              <h3 className="text-section font-semibold text-foreground">
                Top 5 customers
              </h3>
              <Link
                className="ms-auto text-primary text-xs hover:underline font-medium"
                href="/reports/receivables"
              >
                Open receivables
              </Link>
            </div>
            <RecordDataGrid
              data={data.topCustomers}
              getRowId={(r) => r.accountId}
              emptyMessage="No sales in this period."
              columns={
                [
                  {
                    id: "name",
                    accessorFn: (r) => r.name,
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Customer" />
                    ),
                    cell: ({ row }) => row.original.name,
                  },
                  {
                    id: "revenue",
                    accessorFn: (r) => Number(r.revenue),
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Revenue" />
                    ),
                    meta: {
                      headerClassName: "text-right",
                      cellClassName: "text-right",
                    },
                    cell: ({ row }) => <Money value={row.original.revenue} />,
                  },
                  {
                    id: "outstanding",
                    accessorFn: (r) => Number(r.outstanding),
                    header: ({ column }) => (
                      <DataGridColumnHeader
                        column={column}
                        title="Outstanding"
                      />
                    ),
                    meta: {
                      headerClassName: "text-right",
                      cellClassName: "text-right",
                    },
                    cell: ({ row }) => (
                      <Money value={row.original.outstanding} zeroAsDash />
                    ),
                  },
                  {
                    id: "lastEntryDate",
                    accessorFn: (r) => r.lastEntryDate ?? "",
                    header: ({ column }) => (
                      <DataGridColumnHeader
                        column={column}
                        title="Last entry"
                      />
                    ),
                    meta: {
                      headerClassName: "text-right",
                      cellClassName: "text-right",
                    },
                    cell: ({ row }) =>
                      row.original.lastEntryDate ? (
                        <DateText value={row.original.lastEntryDate} />
                      ) : (
                        "—"
                      ),
                  },
                ] satisfies ColumnDef<
                  DataGridFeatures,
                  DashboardData["topCustomers"][number],
                  unknown
                >[]
              }
            />
          </div>

          <div className="rounded-md border border-border bg-card overflow-hidden">
            <div className="flex flex-row items-center justify-between gap-2 p-4 border-b border-border">
              <h3 className="text-section font-semibold text-foreground">
                Overdue invoices
              </h3>
              <Link
                className="ms-auto text-primary text-xs hover:underline font-medium"
                href="/reports/receivables"
              >
                Open ageing
              </Link>
            </div>
            <RecordDataGrid
              data={data.overdue}
              getRowId={(r) => r.voucherId}
              emptyMessage="Nothing is overdue."
              columns={
                [
                  {
                    id: "voucherNumber",
                    accessorFn: (r) => r.voucherNumber,
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Invoice" />
                    ),
                    cell: ({ row }) => (
                      <Link
                        className="hover:underline font-medium"
                        href={`/vouchers/${row.original.voucherId}`}
                      >
                        {row.original.voucherNumber}
                      </Link>
                    ),
                  },
                  {
                    id: "partyName",
                    accessorFn: (r) => r.partyName,
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Customer" />
                    ),
                    cell: ({ row }) => row.original.partyName,
                  },
                  {
                    id: "dueDate",
                    accessorFn: (r) => r.dueDate ?? "",
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Due" />
                    ),
                    meta: {
                      headerClassName: "text-right",
                      cellClassName: "text-right",
                    },
                    cell: ({ row }) =>
                      row.original.dueDate ? (
                        <DateText value={row.original.dueDate} />
                      ) : (
                        "—"
                      ),
                  },
                  {
                    id: "outstanding",
                    accessorFn: (r) => Number(r.outstanding),
                    header: ({ column }) => (
                      <DataGridColumnHeader
                        column={column}
                        title="Outstanding"
                      />
                    ),
                    meta: {
                      headerClassName: "text-right",
                      cellClassName: "text-right",
                    },
                    cell: ({ row }) => (
                      <Money value={row.original.outstanding} />
                    ),
                  },
                  {
                    id: "daysLate",
                    accessorFn: (r) => r.daysLate,
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Days late" />
                    ),
                    meta: {
                      headerClassName: "text-right",
                      cellClassName: "text-right tabular-nums",
                    },
                    cell: ({ row }) => row.original.daysLate,
                  },
                  {
                    id: "actions",
                    header: "",
                    enableSorting: false,
                    meta: {
                      headerClassName: "text-right",
                      cellClassName: "text-right",
                    },
                    cell: () => (
                      <Button
                        disabled
                        disabledReason="Reminders arrive with the automation phase; nothing is ever sent without your approval."
                        size="sm"
                        variant="secondary"
                      >
                        Draft reminder
                      </Button>
                    ),
                  },
                ] satisfies ColumnDef<
                  DataGridFeatures,
                  DashboardData["overdue"][number],
                  unknown
                >[]
              }
            />
          </div>

          <div className="rounded-md border border-border bg-card overflow-hidden">
            <div className="flex flex-row items-center justify-between gap-2 p-4 border-b border-border">
              <h3 className="text-section font-semibold text-foreground">
                Recent entries
              </h3>
              <Link
                className="ms-auto text-primary text-xs hover:underline font-medium"
                href="/vouchers"
              >
                Open day book
              </Link>
            </div>
            <RecordDataGrid
              data={data.recent}
              getRowId={(r) => r.voucherId}
              emptyMessage="No entries in this period."
              columns={
                [
                  {
                    id: "date",
                    accessorFn: (r) => r.date,
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Date" />
                    ),
                    cell: ({ row }) => <DateText value={row.original.date} />,
                  },
                  {
                    id: "voucherNumber",
                    accessorFn: (r) => r.voucherNumber,
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Number" />
                    ),
                    cell: ({ row }) => (
                      <Link
                        className="hover:underline font-medium"
                        href={`/vouchers/${row.original.voucherId}`}
                      >
                        {row.original.voucherNumber}
                      </Link>
                    ),
                  },
                  {
                    id: "voucherType",
                    accessorFn: (r) => r.voucherType,
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Type" />
                    ),
                    cell: ({ row }) =>
                      VOUCHER_TYPE_LABELS[row.original.voucherType] ??
                      row.original.voucherType.replace(/_/g, " "),
                  },
                  {
                    id: "partyName",
                    accessorFn: (r) => r.partyName ?? "",
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Party" />
                    ),
                    cell: ({ row }) => row.original.partyName ?? "—",
                  },
                  {
                    id: "amount",
                    accessorFn: (r) => Number(r.amount),
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Amount" />
                    ),
                    meta: {
                      headerClassName: "text-right",
                      cellClassName: "text-right",
                    },
                    cell: ({ row }) => <Money value={row.original.amount} />,
                  },
                  {
                    id: "status",
                    accessorFn: (r) => r.status,
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Status" />
                    ),
                    cell: ({ row }) => (
                      <Badge
                        variant={
                          row.original.status === "posted"
                            ? "success-light"
                            : row.original.status === "reversed"
                              ? "destructive-light"
                              : "secondary"
                        }
                      >
                        {row.original.status === "posted"
                          ? "Posted"
                          : row.original.status === "reversed"
                            ? "Cancelled"
                            : "Draft"}
                      </Badge>
                    ),
                  },
                ] satisfies ColumnDef<
                  DataGridFeatures,
                  DashboardData["recent"][number],
                  unknown
                >[]
              }
            />
          </div>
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
                  <span className="flex items-center gap-2 text-sm font-medium">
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
                        className="text-primary text-xs hover:underline font-medium"
                        href={observation.href}
                      >
                        Open
                      </Link>
                    )}
                    {observation.explainQuestion && (
                      <Button
                        className="px-1.5 text-xs"
                        onClick={() => ask(observation.explainQuestion ?? "")}
                        size="sm"
                        variant="tertiary"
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
