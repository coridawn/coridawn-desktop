"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatVoucherType } from "@coridawn/contracts";
import type { LiveAnalyticsPulse } from "@coridawn/services";
import {
  HorizontalRankList,
  AnalyticsMetricStrip,
  AnalyticsChartCard,
  formatIndianMetric,
} from "@coridawn/ui/components/analytics";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Switch } from "@coridawn/ui/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  ArrowLeftIcon,
  EyeIcon,
  RefreshCwIcon,
} from "@coridawn/ui/components/ui/icons";
import { SceneHeader } from "@/components/shell/scene-header";
import { useCompanyHref } from "@/lib/company-urls";

export function LiveViewClient({
  pulse,
  companyName,
}: {
  pulse: LiveAnalyticsPulse;
  companyName: string;
}) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [autoRefresh, setAutoRefresh] = React.useState(true);
  const [compactFormat, setCompactFormat] = React.useState(false);

  React.useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      router.refresh();
    }, 30_000);
    return () => window.clearInterval(id);
  }, [autoRefresh, router]);

  return (
    <div className="flex flex-col gap-5 px-4 py-4 @3xl/main:px-6 pb-8">
      <SceneHeader
        variant="analytics"
        title="Live View"
        description={`${companyName} · ${pulse.todayDate}`}
        icon={<EyeIcon aria-hidden="true" className="size-4 text-chart-1" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => router.refresh()}
            >
              <RefreshCwIcon className="size-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              render={<Link href={hrefFor("/analytics")} />}
            >
              <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
              <span>Analytics Overview</span>
            </Button>
          </div>
        }
        filterBar={
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex cursor-pointer items-center gap-2">
              <Switch
                checked={autoRefresh}
                onCheckedChange={(v) => setAutoRefresh(Boolean(v))}
              />
              <span className="font-medium text-foreground">
                Auto-refresh 30s
              </span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <Switch
                checked={compactFormat}
                onCheckedChange={(v) => setCompactFormat(Boolean(v))}
              />
              <span className="font-medium text-foreground">Compact ₹Cr/L</span>
            </label>
          </div>
        }
      />

      <AnalyticsMetricStrip
        aria-label="Live business pulse"
        columns={5}
        compact={compactFormat}
        items={[
          {
            id: "today-sales",
            title: "Sales posted today",
            value: pulse.todaySalesTotal,
            kind: "money",
            subtitle: pulse.todayDate,
            href: hrefFor("/sales/invoices"),
          },
          {
            id: "today-receipts",
            title: "Receipts collected today",
            value: pulse.todayReceiptsTotal,
            kind: "money",
            subtitle: "Customer payments",
            href: hrefFor("/sales/payments-received"),
          },
          {
            id: "today-vouchers",
            title: "Vouchers today",
            value: pulse.todayVouchersCount,
            kind: "count",
            subtitle: "Posted entries",
            href: hrefFor("/vouchers"),
          },
          {
            id: "open-drafts",
            title: "Open drafts",
            value: pulse.openDraftsCount,
            kind: "count",
            subtitle: "Awaiting post/approval",
            href: hrefFor("/vouchers?status=draft"),
          },
          {
            id: "live-cash",
            title: "Live cash & bank",
            value: pulse.cashAndBankTotal,
            kind: "money",
            subtitle: "Closing balance",
            href: hrefFor("/reports/cash-bank"),
          },
        ]}
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <AnalyticsChartCard
            title="Live entry stream"
            description="Most recent 15 vouchers across Sales, Purchases, Banking & Journals"
            isEmpty={pulse.recentStream.length === 0}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                    #
                  </TableHead>
                  <TableHead>Voucher</TableHead>
                  <TableHead>Party / Account</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pulse.recentStream.map((entry, rowIdx) => (
                  <TableRow key={entry.id}>
                    <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                      {rowIdx + 1}
                    </TableCell>
                    <TableCell className="text-xs font-medium">
                      <Link
                        href={hrefFor(`/vouchers/${entry.id}`)}
                        className="text-primary hover:underline tabular-nums"
                      >
                        {entry.voucherNumber}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs text-foreground">
                      {entry.partyName}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {formatVoucherType(entry.voucherType, "founder")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right text-xs font-semibold tabular-nums text-foreground">
                      {formatIndianMetric(entry.amount, {
                        compact: compactFormat,
                      })}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </AnalyticsChartCard>
        </div>

        <div className="lg:col-span-5">
          <AnalyticsChartCard
            title="Place of supply distribution"
            description="Month-to-date sales concentration by state"
            isEmpty={pulse.stateBreakdown.length === 0}
          >
            <HorizontalRankList
              items={pulse.stateBreakdown}
              compact={compactFormat}
            />
          </AnalyticsChartCard>
        </div>
      </div>
    </div>
  );
}
