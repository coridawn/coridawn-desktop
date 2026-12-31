"use client";

import * as React from "react";
import Link from "next/link";
import type {
  CoaGroupNode,
  CoaTreeRollupResult,
} from "@coridawn/services/reports/coa-tree";
import type {
  CashFlowReport,
  ExceptionReportsResult,
  ExtendedRegisterKind,
  GroupSummaryReport,
  HierarchicalBalanceSheetReport,
  MonthlyBucketRow,
  RatioAnalysisRow,
  RegisterVoucherRow,
  StockGroupSummaryNode,
  TradingAndPnlReport,
} from "@coridawn/services/reports/tally-reports";
import { useCompanyHref } from "@/lib/company-urls";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Money } from "@coridawn/ui/components/ui/money";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { ChevronRightIcon } from "@coridawn/ui/components/ui/icons";
import {
  ReportDrilldownShell,
  type DrilldownCrumb,
} from "./report-drilldown-shell";

function GroupRowList({
  groups,
  hrefFor,
  originLabel,
  originHref,
  depth = 0,
}: {
  groups: CoaGroupNode[];
  hrefFor: (path: string) => string;
  originLabel: string;
  originHref: string;
  depth?: number;
}) {
  return (
    <>
      {groups.map((g) => {
        const drillHref = hrefFor(
          `/reports/group-summary?groupId=${encodeURIComponent(g.id)}&fromReport=${encodeURIComponent(originLabel)}&fromHref=${encodeURIComponent(originHref)}`,
        );
        return (
          <TableRow
            key={g.id}
            tabIndex={0}
            data-drill-href={drillHref}
            className="cursor-pointer transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <TableCell>
              <Link
                href={drillHref}
                className="flex items-center gap-1.5 font-medium text-foreground"
                style={{ paddingLeft: `${depth * 16}px` }}
              >
                <ChevronRightIcon
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate">{g.name}</span>
              </Link>
            </TableCell>
            <TableCell className="text-right tabular-nums">
              <Money value={g.displayAmount} tabular />{" "}
              <span className="text-xs text-muted-foreground">
                {g.displaySide}
              </span>
            </TableCell>
          </TableRow>
        );
      })}
    </>
  );
}

export function HierarchicalBalanceSheetView({
  data,
}: {
  data: HierarchicalBalanceSheetReport;
}) {
  const hrefFor = useCompanyHref();
  const [format, setFormat] = React.useState<"t-format" | "vertical">(
    "t-format",
  );
  const selfHref = "/reports/balance-sheet";
  const crumbs: DrilldownCrumb[] = [
    { label: "Reports", href: hrefFor("/reports") },
    { label: "Balance Sheet" },
  ];

  const liabGroups = [...data.equityGroups, ...data.liabilitiesGroups];

  return (
    <ReportDrilldownShell
      title="Balance Sheet"
      subtitle={`As of ${data.to} · Liabilities & Equity vs Assets`}
      breadcrumbs={crumbs}
      parentHref={hrefFor("/reports")}
      actions={
        <div
          role="group"
          aria-label="Statement layout"
          className="inline-flex items-center gap-1 rounded-control bg-surface-secondary p-0.5"
        >
          <Button
            type="button"
            size="sm"
            shape="control"
            variant={format === "t-format" ? "secondary" : "tertiary"}
            className="h-7"
            onClick={() => setFormat("t-format")}
          >
            T-Format
          </Button>
          <Button
            type="button"
            size="sm"
            shape="control"
            variant={format === "vertical" ? "secondary" : "tertiary"}
            className="h-7"
            onClick={() => setFormat("vertical")}
          >
            Vertical
          </Button>
        </div>
      }
    >
      {!data.isBalanced && (
        <div className="rounded-xl bg-warning-soft px-4 py-2.5 text-sm text-warning-foreground">
          Opening/Closing difference of{" "}
          <span className="font-semibold tabular-nums">{data.difference}</span>{" "}
          detected. Verify unadjusted opening balances or closing stock.
        </div>
      )}

      <div
        className={
          format === "t-format"
            ? "grid grid-cols-1 gap-4 lg:grid-cols-2"
            : "flex flex-col gap-4"
        }
      >
        <section className="overflow-hidden rounded-2xl bg-card shadow-container">
          <div className="border-b border-grid-border px-4 py-3 text-sm font-semibold text-foreground">
            Liabilities &amp; Equity
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Group</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {liabGroups.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={2} className="py-10 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Illustration
                        name="reports-balance-sheet-empty"
                        size="sm"
                      />
                      <span className="text-xs text-muted-foreground">
                        No liability or capital balances in this period.
                      </span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                <GroupRowList
                  groups={liabGroups}
                  hrefFor={hrefFor}
                  originLabel="Balance Sheet"
                  originHref={selfHref}
                />
              )}
              <TableRow className="bg-surface-secondary/50 font-medium">
                <TableCell>Profit &amp; Loss A/c (Net Profit)</TableCell>
                <TableCell className="text-right tabular-nums">
                  <Money value={data.netProfitTransferred} tabular />
                </TableCell>
              </TableRow>
              <TableRow className="font-semibold">
                <TableCell>Total Liabilities &amp; Equity</TableCell>
                <TableCell className="text-right tabular-nums">
                  <Money value={data.totalLiabilitiesAndEquity} tabular />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </section>

        <section className="overflow-hidden rounded-2xl bg-card shadow-container">
          <div className="border-b border-grid-border px-4 py-3 text-sm font-semibold text-foreground">
            Assets
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Group</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.assetGroups.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={2} className="py-10 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Illustration
                        name="reports-balance-sheet-empty"
                        size="sm"
                      />
                      <span className="text-xs text-muted-foreground">
                        No asset balances in this period.
                      </span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                <GroupRowList
                  groups={data.assetGroups}
                  hrefFor={hrefFor}
                  originLabel="Balance Sheet"
                  originHref={selfHref}
                />
              )}
              <TableRow className="font-semibold">
                <TableCell>Total Assets</TableCell>
                <TableCell className="text-right tabular-nums">
                  <Money value={data.totalAssets} tabular />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </section>
      </div>
    </ReportDrilldownShell>
  );
}

export function TradingAndPnlView({ data }: { data: TradingAndPnlReport }) {
  const hrefFor = useCompanyHref();
  const [format, setFormat] = React.useState<"t-format" | "vertical">(
    "t-format",
  );
  const selfHref = "/reports/profit-loss";
  const crumbs: DrilldownCrumb[] = [
    { label: "Reports", href: hrefFor("/reports") },
    { label: "Trading & Profit & Loss A/c" },
  ];

  return (
    <ReportDrilldownShell
      title="Trading & Profit & Loss A/c"
      subtitle={`${data.from} to ${data.to} · Click any group to drill deeper`}
      breadcrumbs={crumbs}
      parentHref={hrefFor("/reports")}
      actions={
        <div
          role="group"
          aria-label="Statement layout"
          className="inline-flex items-center gap-1 rounded-control bg-surface-secondary p-0.5"
        >
          <Button
            type="button"
            size="sm"
            shape="control"
            variant={format === "t-format" ? "secondary" : "tertiary"}
            className="h-7"
            onClick={() => setFormat("t-format")}
          >
            T-Format
          </Button>
          <Button
            type="button"
            size="sm"
            shape="control"
            variant={format === "vertical" ? "secondary" : "tertiary"}
            className="h-7"
            onClick={() => setFormat("vertical")}
          >
            Vertical
          </Button>
        </div>
      }
    >
      <div
        className={
          format === "t-format"
            ? "grid grid-cols-1 gap-4 lg:grid-cols-2"
            : "flex flex-col gap-4"
        }
      >
        {/* Debit / Expenses side */}
        <section className="overflow-hidden rounded-2xl bg-card shadow-container">
          <div className="border-b border-grid-border px-4 py-3 text-sm font-semibold text-foreground">
            Purchases &amp; Expenses (Dr)
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Particulars</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="text-muted-foreground">
                  Opening Stock
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <Money value={data.openingStock} tabular />
                </TableCell>
              </TableRow>
              <GroupRowList
                groups={data.purchases.groups}
                hrefFor={hrefFor}
                originLabel="Trading & P&L"
                originHref={selfHref}
              />
              <GroupRowList
                groups={data.directExpenses.groups}
                hrefFor={hrefFor}
                originLabel="Trading & P&L"
                originHref={selfHref}
              />
              <TableRow className="bg-surface-secondary/50 font-semibold">
                <TableCell>Gross Profit c/o</TableCell>
                <TableCell className="text-right tabular-nums">
                  <Money value={data.grossProfit} tabular />
                </TableCell>
              </TableRow>
              <GroupRowList
                groups={data.indirectExpenses.groups}
                hrefFor={hrefFor}
                originLabel="Trading & P&L"
                originHref={selfHref}
              />
              <TableRow className="font-semibold">
                <TableCell>Net Profit</TableCell>
                <TableCell className="text-right tabular-nums">
                  <Money value={data.netProfit} tabular />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </section>

        {/* Credit / Income side */}
        <section className="overflow-hidden rounded-2xl bg-card shadow-container">
          <div className="border-b border-grid-border px-4 py-3 text-sm font-semibold text-foreground">
            Sales &amp; Incomes (Cr)
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Particulars</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <GroupRowList
                groups={data.sales.groups}
                hrefFor={hrefFor}
                originLabel="Trading & P&L"
                originHref={selfHref}
              />
              <GroupRowList
                groups={data.directIncomes.groups}
                hrefFor={hrefFor}
                originLabel="Trading & P&L"
                originHref={selfHref}
              />
              <TableRow>
                <TableCell className="text-muted-foreground">
                  Closing Stock
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <Money value={data.closingStock} tabular />
                </TableCell>
              </TableRow>
              <TableRow className="bg-surface-secondary/50 font-semibold">
                <TableCell>Gross Profit b/f</TableCell>
                <TableCell className="text-right tabular-nums">
                  <Money value={data.grossProfit} tabular />
                </TableCell>
              </TableRow>
              <GroupRowList
                groups={data.indirectIncomes.groups}
                hrefFor={hrefFor}
                originLabel="Trading & P&L"
                originHref={selfHref}
              />
            </TableBody>
          </Table>
        </section>
      </div>
    </ReportDrilldownShell>
  );
}

export function HierarchicalTrialBalanceView({
  tree,
  periodLabel,
}: {
  tree: CoaTreeRollupResult;
  periodLabel: string;
}) {
  const hrefFor = useCompanyHref();
  const [view, setView] = React.useState<"group" | "ledger">("group");

  const flatLedgers = React.useMemo(() => {
    const out: CoaGroupNode["ledgers"] = [];
    const walk = (g: CoaGroupNode) => {
      out.push(...g.ledgers);
      g.children.forEach(walk);
    };
    tree.roots.forEach(walk);
    return out;
  }, [tree]);

  return (
    <ReportDrilldownShell
      title="Trial Balance"
      subtitle={`${periodLabel} · Variance: Dr ${tree.varianceDr} / Cr ${tree.varianceCr}`}
      breadcrumbs={[
        { label: "Reports", href: hrefFor("/reports") },
        { label: "Trial Balance" },
      ]}
      parentHref={hrefFor("/reports")}
      actions={
        <div
          role="group"
          aria-label="Trial balance mode"
          className="inline-flex items-center gap-1 rounded-control bg-surface-secondary p-0.5"
        >
          <Button
            type="button"
            size="sm"
            shape="control"
            variant={view === "group" ? "secondary" : "tertiary"}
            className="h-7"
            onClick={() => setView("group")}
          >
            Group-wise
          </Button>
          <Button
            type="button"
            size="sm"
            shape="control"
            variant={view === "ledger" ? "secondary" : "tertiary"}
            className="h-7"
            onClick={() => setView("ledger")}
          >
            Ledger-wise
          </Button>
        </div>
      }
    >
      <section className="overflow-hidden rounded-2xl bg-card shadow-container">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                {view === "group" ? "Account Group" : "Ledger"}
              </TableHead>
              <TableHead className="text-right">Opening Dr</TableHead>
              <TableHead className="text-right">Opening Cr</TableHead>
              <TableHead className="text-right">Period Dr</TableHead>
              <TableHead className="text-right">Period Cr</TableHead>
              <TableHead className="text-right">Closing Dr</TableHead>
              <TableHead className="text-right">Closing Cr</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {view === "group"
              ? tree.roots.map((g) => {
                  const href = hrefFor(
                    `/reports/group-summary?groupId=${encodeURIComponent(g.id)}&fromReport=${encodeURIComponent("Trial Balance")}&fromHref=${encodeURIComponent("/reports/trial-balance")}`,
                  );
                  return (
                    <TableRow
                      key={g.id}
                      tabIndex={0}
                      data-drill-href={href}
                      className="cursor-pointer hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <TableCell>
                        <Link
                          href={href}
                          className="flex items-center gap-1.5 font-medium text-foreground"
                        >
                          <ChevronRightIcon
                            className="size-3.5 text-muted-foreground"
                            aria-hidden="true"
                          />
                          {g.name}
                        </Link>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Money value={g.openingDr} tabular />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Money value={g.openingCr} tabular />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Money value={g.periodDr} tabular />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Money value={g.periodCr} tabular />
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                        <Money value={g.closingDr} tabular />
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                        <Money value={g.closingCr} tabular />
                      </TableCell>
                    </TableRow>
                  );
                })
              : flatLedgers.map((l) => {
                  const href = hrefFor(
                    `/reports/ledger?account=${encodeURIComponent(l.id)}`,
                  );
                  return (
                    <TableRow
                      key={l.id}
                      tabIndex={0}
                      data-drill-href={href}
                      className="cursor-pointer hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <TableCell>
                        <Link
                          href={href}
                          className="font-medium text-foreground"
                        >
                          {l.name}
                        </Link>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Money value={l.openingDr} tabular />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Money value={l.openingCr} tabular />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Money value={l.periodDr} tabular />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Money value={l.periodCr} tabular />
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                        <Money value={l.closingDr} tabular />
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                        <Money value={l.closingCr} tabular />
                      </TableCell>
                    </TableRow>
                  );
                })}
            <TableRow className="bg-surface-secondary/50 font-semibold">
              <TableCell>Grand Total</TableCell>
              <TableCell className="text-right tabular-nums">—</TableCell>
              <TableCell className="text-right tabular-nums">—</TableCell>
              <TableCell className="text-right tabular-nums">—</TableCell>
              <TableCell className="text-right tabular-nums">—</TableCell>
              <TableCell className="text-right tabular-nums">
                <Money value={tree.totalClosingDr} tabular />
              </TableCell>
              <TableCell className="text-right tabular-nums">
                <Money value={tree.totalClosingCr} tabular />
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </section>
    </ReportDrilldownShell>
  );
}

export function GroupSummaryDrilldownView({
  data,
  fromReport = "Reports",
  fromHref = "/reports",
}: {
  data: GroupSummaryReport;
  fromReport?: string;
  fromHref?: string;
}) {
  const hrefFor = useCompanyHref();
  const crumbs: DrilldownCrumb[] = [
    { label: fromReport, href: hrefFor(fromHref) },
    ...data.breadcrumbs.map((b, idx) => ({
      label: b.label,
      href:
        idx < data.breadcrumbs.length - 1
          ? hrefFor(
              `/reports/group-summary?groupId=${encodeURIComponent(b.id)}&fromReport=${encodeURIComponent(fromReport)}&fromHref=${encodeURIComponent(fromHref)}`,
            )
          : undefined,
    })),
  ];
  const parentCrumb = data.breadcrumbs[data.breadcrumbs.length - 2];
  const parentHref = parentCrumb
    ? hrefFor(
        `/reports/group-summary?groupId=${encodeURIComponent(parentCrumb.id)}&fromReport=${encodeURIComponent(fromReport)}&fromHref=${encodeURIComponent(fromHref)}`,
      )
    : hrefFor(fromHref);

  return (
    <ReportDrilldownShell
      title={data.group.name}
      subtitle="Nested sub-groups & ledgers · Enter to drill deeper, Esc to step back"
      breadcrumbs={crumbs}
      parentHref={parentHref}
    >
      <section className="overflow-hidden rounded-2xl bg-card shadow-container">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sub-Group / Ledger</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Opening Dr/Cr</TableHead>
              <TableHead className="text-right">Period Dr</TableHead>
              <TableHead className="text-right">Period Cr</TableHead>
              <TableHead className="text-right">Closing Balance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.childGroups.map((cg) => {
              const href = hrefFor(
                `/reports/group-summary?groupId=${encodeURIComponent(cg.id)}&fromReport=${encodeURIComponent(fromReport)}&fromHref=${encodeURIComponent(fromHref)}`,
              );
              return (
                <TableRow
                  key={cg.id}
                  tabIndex={0}
                  data-drill-href={href}
                  className="cursor-pointer hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <TableCell>
                    <Link
                      href={href}
                      className="flex items-center gap-1.5 font-semibold text-foreground"
                    >
                      <ChevronRightIcon
                        className="size-3.5 text-muted-foreground"
                        aria-hidden="true"
                      />
                      {cg.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">Group</Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Money
                      value={
                        cg.openingDr !== "0.00" ? cg.openingDr : cg.openingCr
                      }
                      tabular
                    />{" "}
                    <span className="text-xs text-muted-foreground">
                      {cg.openingDr !== "0.00" ? "Dr" : "Cr"}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Money value={cg.periodDr} tabular />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Money value={cg.periodCr} tabular />
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-semibold">
                    <Money value={cg.displayAmount} tabular />{" "}
                    <span className="text-xs text-muted-foreground">
                      {cg.displaySide}
                    </span>
                  </TableCell>
                </TableRow>
              );
            })}
            {data.ledgers.map((l) => {
              const href = hrefFor(
                `/reports/ledger?account=${encodeURIComponent(l.id)}`,
              );
              return (
                <TableRow
                  key={l.id}
                  tabIndex={0}
                  data-drill-href={href}
                  className="cursor-pointer hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <TableCell>
                    <Link
                      href={href}
                      className="font-medium text-foreground ps-5"
                    >
                      {l.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge variant="info-light">Ledger</Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Money
                      value={l.openingDr !== "0.00" ? l.openingDr : l.openingCr}
                      tabular
                    />{" "}
                    <span className="text-xs text-muted-foreground">
                      {l.openingDr !== "0.00" ? "Dr" : "Cr"}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Money value={l.periodDr} tabular />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Money value={l.periodCr} tabular />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Money value={l.displayAmount} tabular />{" "}
                    <span className="text-xs text-muted-foreground">
                      {l.displaySide}
                    </span>
                  </TableCell>
                </TableRow>
              );
            })}
            <TableRow className="bg-surface-secondary/50 font-semibold">
              <TableCell colSpan={3}>Group Total</TableCell>
              <TableCell className="text-right tabular-nums">
                <Money value={data.totalPeriodDr} tabular />
              </TableCell>
              <TableCell className="text-right tabular-nums">
                <Money value={data.totalPeriodCr} tabular />
              </TableCell>
              <TableCell className="text-right tabular-nums">
                <Money value={data.group.displayAmount} tabular />{" "}
                <span className="text-xs text-muted-foreground">
                  {data.group.displaySide}
                </span>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </section>
    </ReportDrilldownShell>
  );
}

export function RegisterMonthlyAndVouchersView({
  title,
  reportSlug,
  kind: _kind,
  months,
  selectedMonth,
  vouchers,
}: {
  title: string;
  reportSlug: string;
  kind: ExtendedRegisterKind;
  months: MonthlyBucketRow[];
  selectedMonth?: string;
  vouchers?: RegisterVoucherRow[];
}) {
  void _kind;
  const hrefFor = useCompanyHref();
  const baseHref = `/reports/${reportSlug}`;
  const currentMonthUrl = selectedMonth
    ? `${baseHref}?month=${encodeURIComponent(selectedMonth)}`
    : baseHref;

  const crumbs: DrilldownCrumb[] = [
    { label: "Reports", href: hrefFor("/reports") },
    selectedMonth
      ? { label: title, href: hrefFor(baseHref) }
      : { label: title },
    ...(selectedMonth ? [{ label: selectedMonth }] : []),
  ];

  const maxNet = Math.max(
    1,
    ...months.map((m) => Number.parseFloat(m.netAmount) || 0),
  );

  return (
    <ReportDrilldownShell
      title={
        selectedMonth
          ? `${title} — ${selectedMonth}`
          : `${title} (Monthly Summary)`
      }
      subtitle={
        selectedMonth
          ? "Click any voucher to inspect or edit with Back-to-Report navigation"
          : "Apr–Mar monthly totals · Click a month to view posted vouchers"
      }
      breadcrumbs={crumbs}
      parentHref={hrefFor(selectedMonth ? baseHref : "/reports")}
    >
      <section className="overflow-hidden rounded-2xl bg-card shadow-container">
        {selectedMonth && vouchers ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                  #
                </TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Voucher #</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Narration</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Running Bal.</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {vouchers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Illustration name="reports-registers-empty" size="sm" />
                      <span className="text-xs text-muted-foreground">
                        No vouchers posted in {selectedMonth}.
                      </span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                vouchers.map((v, rowIdx) => {
                  const vHref = hrefFor(
                    `/vouchers/${v.voucherId}?returnTo=${encodeURIComponent(hrefFor(currentMonthUrl))}`,
                  );
                  return (
                    <TableRow
                      key={v.voucherId}
                      tabIndex={0}
                      data-drill-href={vHref}
                      className="cursor-pointer hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                        {rowIdx + 1}
                      </TableCell>
                      <TableCell className="tabular-nums">{v.date}</TableCell>
                      <TableCell>
                        <Link
                          href={vHref}
                          className="font-medium text-primary hover:underline"
                        >
                          {v.voucherNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="capitalize">
                        {v.voucherType.replaceAll("_", " ")}
                      </TableCell>
                      <TableCell className="max-w-xs truncate text-muted-foreground">
                        {v.narration ?? "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Money value={v.amount} tabular />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Money value={v.runningBalance} tabular />{" "}
                        <span className="text-xs text-muted-foreground">
                          {v.runningSide}
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                  #
                </TableHead>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">Vouchers</TableHead>
                <TableHead className="text-right">Debit</TableHead>
                <TableHead className="text-right">Credit</TableHead>
                <TableHead className="w-40">Trend</TableHead>
                <TableHead className="text-right">Closing Cumulative</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {months.map((m, rowIdx) => {
                const pct = Math.min(
                  100,
                  Math.round(
                    ((Number.parseFloat(m.netAmount) || 0) / maxNet) * 100,
                  ),
                );
                const mHref = hrefFor(
                  `${baseHref}?month=${encodeURIComponent(m.monthKey)}`,
                );
                return (
                  <TableRow
                    key={m.monthKey}
                    tabIndex={0}
                    data-drill-href={mHref}
                    className="cursor-pointer hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                      {rowIdx + 1}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={mHref}
                        className="font-medium text-foreground"
                      >
                        {m.label}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {m.voucherCount}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Money value={m.debitTotal} tabular />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Money value={m.creditTotal} tabular />
                    </TableCell>
                    <TableCell>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-secondary">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-medium">
                      <Money value={m.closingBalance} tabular />{" "}
                      <span className="text-xs text-muted-foreground">
                        {m.closingSide}
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </section>
    </ReportDrilldownShell>
  );
}

export function HierarchicalStockSummaryView({
  groups,
  periodLabel,
}: {
  groups: StockGroupSummaryNode[];
  periodLabel: string;
}) {
  const hrefFor = useCompanyHref();
  const renderRows = (nodes: StockGroupSummaryNode[]): React.ReactNode =>
    nodes.map((g) => (
      <React.Fragment key={g.id}>
        <TableRow className="bg-surface-secondary/40 font-semibold">
          <TableCell style={{ paddingLeft: `${12 + g.depth * 16}px` }}>
            {g.name}
          </TableCell>
          <TableCell className="text-right tabular-nums">
            {g.openingQty}
          </TableCell>
          <TableCell className="text-right tabular-nums">
            <Money value={g.openingValue} tabular />
          </TableCell>
          <TableCell className="text-right tabular-nums">
            {g.inwardQty}
          </TableCell>
          <TableCell className="text-right tabular-nums">
            {g.outwardQty}
          </TableCell>
          <TableCell className="text-right tabular-nums">
            {g.closingQty}
          </TableCell>
          <TableCell className="text-right tabular-nums">
            <Money value={g.closingValue} tabular />
          </TableCell>
        </TableRow>
        {renderRows(g.children)}
        {g.items.map((it) => (
          <TableRow key={it.stockItemId} className="hover:bg-surface-hover">
            <TableCell style={{ paddingLeft: `${28 + g.depth * 16}px` }}>
              <Link
                href={hrefFor(`/items/${it.stockItemId}`)}
                className="font-medium text-foreground hover:text-primary"
              >
                {it.name}
              </Link>
              {it.unitSymbol && (
                <span className="ms-1.5 text-xs text-muted-foreground">
                  ({it.unitSymbol})
                </span>
              )}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {it.openingQty}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              <Money value={it.openingValue} tabular />
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {it.inwardQty}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {it.outwardQty}
            </TableCell>
            <TableCell className="text-right tabular-nums font-medium">
              {it.closingQty}
            </TableCell>
            <TableCell className="text-right tabular-nums font-medium">
              <Money value={it.closingValue} tabular />
            </TableCell>
          </TableRow>
        ))}
      </React.Fragment>
    ));

  return (
    <ReportDrilldownShell
      title="Stock Summary"
      subtitle={`${periodLabel} · Opening, Inwards, Outwards, and Closing valuation`}
      breadcrumbs={[
        { label: "Reports", href: hrefFor("/reports") },
        { label: "Stock Summary" },
      ]}
      parentHref={hrefFor("/reports")}
    >
      <section className="overflow-hidden rounded-2xl bg-card shadow-container">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Stock Group / Item</TableHead>
              <TableHead className="text-right">Opening Qty</TableHead>
              <TableHead className="text-right">Opening Val</TableHead>
              <TableHead className="text-right">Inwards</TableHead>
              <TableHead className="text-right">Outwards</TableHead>
              <TableHead className="text-right">Closing Qty</TableHead>
              <TableHead className="text-right">Closing Val</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center">
                  <div className="flex flex-col items-center gap-2">
                    <Illustration name="inventory-items-empty" size="sm" />
                    <span className="text-xs text-muted-foreground">
                      No stock groups or items recorded in this period.
                    </span>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              renderRows(groups)
            )}
          </TableBody>
        </Table>
      </section>
    </ReportDrilldownShell>
  );
}

export function RatioAnalysisView({ rows }: { rows: RatioAnalysisRow[] }) {
  const hrefFor = useCompanyHref();
  return (
    <ReportDrilldownShell
      title="Ratio Analysis"
      subtitle="Liquidity, leverage, and profitability indicators computed with Decimal.js"
      breadcrumbs={[
        { label: "Reports", href: hrefFor("/reports") },
        { label: "Ratio Analysis" },
      ]}
      parentHref={hrefFor("/reports")}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <div
            key={r.id}
            className="flex flex-col gap-1.5 rounded-2xl bg-card p-5 shadow-container"
          >
            <span className="text-xs font-medium text-muted-foreground">
              {r.label}
            </span>
            <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              {r.value}
            </span>
            <span className="text-xs text-muted-foreground">{r.formula}</span>
            <span className="pt-1 text-xs text-foreground/80">
              {r.interpretation}
            </span>
          </div>
        ))}
      </div>
    </ReportDrilldownShell>
  );
}

export function CashFlowStatementView({ data }: { data: CashFlowReport }) {
  const hrefFor = useCompanyHref();
  return (
    <ReportDrilldownShell
      title="Cash Flow Statement"
      subtitle={`${data.from} to ${data.to} · Net change: ${data.netChangeInCash}`}
      breadcrumbs={[
        { label: "Reports", href: hrefFor("/reports") },
        { label: "Cash Flow" },
      ]}
      parentHref={hrefFor("/reports")}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl bg-card p-5 shadow-container">
          <p className="text-xs text-muted-foreground">
            Net Operating Cash Flow
          </p>
          <p className="mt-1 text-xl font-semibold tabular-nums">
            <Money value={data.operatingNet} tabular />
          </p>
        </div>
        <div className="rounded-2xl bg-card p-5 shadow-container">
          <p className="text-xs text-muted-foreground">
            Net Investing / Financing
          </p>
          <p className="mt-1 text-xl font-semibold tabular-nums">
            <Money value={data.investingNet} tabular />
          </p>
        </div>
        <div className="rounded-2xl bg-card p-5 shadow-container">
          <p className="text-xs text-muted-foreground">Net Change in Cash</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">
            <Money value={data.netChangeInCash} tabular />
          </p>
        </div>
      </div>
      <section className="overflow-hidden rounded-2xl bg-card shadow-container">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                #
              </TableHead>
              <TableHead>Month</TableHead>
              <TableHead className="text-right">Inflow</TableHead>
              <TableHead className="text-right">Outflow</TableHead>
              <TableHead className="text-right">Net Flow</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.months.map((m, rowIdx) => (
              <TableRow key={m.monthKey}>
                <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                  {rowIdx + 1}
                </TableCell>
                <TableCell className="font-medium">{m.label}</TableCell>
                <TableCell className="text-right tabular-nums">
                  <Money value={m.inflow} tabular />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <Money value={m.outflow} tabular />
                </TableCell>
                <TableCell className="text-right tabular-nums font-medium">
                  <Money value={m.net} tabular />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </ReportDrilldownShell>
  );
}

export function ExceptionReportsView({
  data,
}: {
  data: ExceptionReportsResult;
}) {
  const hrefFor = useCompanyHref();
  return (
    <ReportDrilldownShell
      title="Exception Reports"
      subtitle="Negative Ledgers, Negative Stock, and Draft / Optional Vouchers"
      breadcrumbs={[
        { label: "Reports", href: hrefFor("/reports") },
        { label: "Exception Reports" },
      ]}
      parentHref={hrefFor("/reports")}
    >
      <div className="flex flex-col gap-5">
        <section className="overflow-hidden rounded-2xl bg-card shadow-container">
          <div className="flex items-center justify-between border-b border-grid-border px-4 py-3">
            <h2 className="text-sm font-semibold">Negative Ledgers</h2>
            <Badge
              variant={
                data.negativeLedgers.length > 0
                  ? "warning-light"
                  : "success-light"
              }
            >
              {data.negativeLedgers.length}
            </Badge>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                  #
                </TableHead>
                <TableHead>Ledger</TableHead>
                <TableHead>Group</TableHead>
                <TableHead>Expected</TableHead>
                <TableHead className="text-right">Actual Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.negativeLedgers.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-6 text-center text-xs text-muted-foreground"
                  >
                    No negative ledger balances found.
                  </TableCell>
                </TableRow>
              ) : (
                data.negativeLedgers.map((l, rowIdx) => (
                  <TableRow key={l.accountId}>
                    <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                      {rowIdx + 1}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={hrefFor(
                          `/reports/ledger?account=${encodeURIComponent(l.accountId)}`,
                        )}
                        className="font-medium text-primary hover:underline"
                      >
                        {l.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {l.groupName}
                    </TableCell>
                    <TableCell>{l.expectedSide}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Money value={l.balance} tabular /> {l.side}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </section>

        <section className="overflow-hidden rounded-2xl bg-card shadow-container">
          <div className="flex items-center justify-between border-b border-grid-border px-4 py-3">
            <h2 className="text-sm font-semibold">Negative Stock</h2>
            <Badge
              variant={
                data.negativeStock.length > 0
                  ? "warning-light"
                  : "success-light"
              }
            >
              {data.negativeStock.length}
            </Badge>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                  #
                </TableHead>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead className="text-right">Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.negativeStock.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="py-6 text-center text-xs text-muted-foreground"
                  >
                    No negative stock quantities found.
                  </TableCell>
                </TableRow>
              ) : (
                data.negativeStock.map((s, rowIdx) => (
                  <TableRow key={s.stockItemId}>
                    <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                      {rowIdx + 1}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={hrefFor(`/items/${s.stockItemId}`)}
                        className="font-medium text-primary hover:underline"
                      >
                        {s.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {s.quantity} {s.unitSymbol ?? ""}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Money value={s.value} tabular />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </section>

        <section className="overflow-hidden rounded-2xl bg-card shadow-container">
          <div className="flex items-center justify-between border-b border-grid-border px-4 py-3">
            <h2 className="text-sm font-semibold">
              Draft &amp; Optional Vouchers
            </h2>
            <Badge variant="secondary">{data.draftVouchers.length}</Badge>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                  #
                </TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Voucher #</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.draftVouchers.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="py-6 text-center text-xs text-muted-foreground"
                  >
                    No draft or optional vouchers pending.
                  </TableCell>
                </TableRow>
              ) : (
                data.draftVouchers.map((d, rowIdx) => (
                  <TableRow key={d.voucherId}>
                    <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                      {rowIdx + 1}
                    </TableCell>
                    <TableCell className="tabular-nums">{d.date}</TableCell>
                    <TableCell>
                      <Link
                        href={hrefFor(
                          `/vouchers/${d.voucherId}?returnTo=${encodeURIComponent(hrefFor("/reports/exceptions"))}`,
                        )}
                        className="font-medium text-primary hover:underline"
                      >
                        {d.voucherNumber}
                      </Link>
                    </TableCell>
                    <TableCell className="capitalize">
                      {d.voucherType.replaceAll("_", " ")}
                    </TableCell>
                    <TableCell>
                      <Badge variant="warning-light">
                        {d.isOptional ? "Optional" : d.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Money value={d.totalAmount} tabular />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </section>
      </div>
    </ReportDrilldownShell>
  );
}
