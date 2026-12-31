"use client";
"use no memo";

import * as React from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import { formatVoucherType, type LedgerRow } from "@coridawn/contracts";
import { formatDate, getMessages, isLocale } from "@coridawn/i18n";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  DataGrid,
  type DataGridColumnDef,
} from "@coridawn/ui/components/data-grid";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import { FramePanel } from "@coridawn/ui/components/ui/frame";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  FilterPill,
  TableFilterBar,
} from "@coridawn/ui/components/patterns/table-filter-bar";
import { EntityCombobox } from "@/components/patterns/entity-combobox";
import { EmptyScene } from "@/components/patterns/empty-scene";
import {
  BookOpenIcon,
  ExternalLinkIcon,
  PrinterIcon,
} from "@coridawn/ui/components/ui/icons";
import type { PeriodSelection } from "@/lib/dashboard-data";
import type { ReportPage } from "@/lib/report-data";

type LedgerTableRow = LedgerRow & {
  id: string;
};

const SIDE_OPTIONS = [
  { value: "dr", label: "Debit (Dr)" },
  { value: "cr", label: "Credit (Cr)" },
] as const;

const MIN_AMOUNT_OPTIONS = [
  { value: "1000", label: "≥ ₹1,000" },
  { value: "10000", label: "≥ ₹10,000" },
  { value: "50000", label: "≥ ₹50,000" },
] as const;

export function LedgerReportView({
  page,
  onNavigate,
}: {
  page: ReportPage;
  selection: PeriodSelection;
  onNavigate: (next: { account?: string }) => void;
}) {
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale).workhubReports;

  const ledger = page.ledgerReport ?? null;
  const [search, setSearch] = React.useState("");
  const [voucherTypes, setVoucherTypes] = React.useState<string[]>([]);
  const [sideFilter, setSideFilter] = React.useState<string[]>([]);
  const [minAmountFilter, setMinAmountFilter] = React.useState<string[]>([]);

  const accountOptions = React.useMemo(
    () =>
      page.ledgers.map((l) => ({
        id: l.id,
        label: l.name,
      })),
    [page.ledgers],
  );

  const distinctVoucherTypes = React.useMemo(() => {
    const set = new Set<string>();
    for (const r of ledger?.rows ?? []) {
      if (r.voucherType) set.add(r.voucherType);
    }
    return Array.from(set).map((vt) => ({
      value: vt,
      label: vt.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    }));
  }, [ledger?.rows]);

  const filteredRows = React.useMemo<LedgerTableRow[]>(() => {
    if (!ledger) return [];
    const q = search.trim().toLowerCase();
    const minAmt =
      minAmountFilter.length > 0
        ? Math.max(...minAmountFilter.map((v) => Number(v) || 0))
        : 0;

    return ledger.rows
      .map((r, i) => ({
        ...r,
        id: `${r.voucherId}-${i}`,
      }))
      .filter((r) => {
        if (q) {
          const hay =
            `${r.voucherNumber} ${r.narration ?? ""} ${r.voucherType}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (voucherTypes.length > 0 && !voucherTypes.includes(r.voucherType)) {
          return false;
        }
        const dr = new Decimal(r.debit || "0");
        const cr = new Decimal(r.credit || "0");
        if (sideFilter.length === 1) {
          if (sideFilter[0] === "dr" && dr.lte(0)) return false;
          if (sideFilter[0] === "cr" && cr.lte(0)) return false;
        }
        if (minAmt > 0 && Decimal.max(dr, cr).lt(minAmt)) {
          return false;
        }
        return true;
      });
  }, [ledger, search, voucherTypes, sideFilter, minAmountFilter]);

  const columns = React.useMemo<DataGridColumnDef<LedgerTableRow>[]>(
    () => [
      {
        id: "date",
        accessorKey: "date",
        label: "Date",
        header: "Date",
        size: 112,
        pin: "left",
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-foreground">
            {formatDate(row.original.date)}
          </span>
        ),
        meta: { headerTitle: "Date", dataType: "date" },
      },
      {
        id: "voucherNumber",
        accessorKey: "voucherNumber",
        label: "Voucher #",
        header: "Voucher #",
        size: 150,
        pin: "left",
        reference: {
          entity: "voucher",
          getId: (row) => row.voucherId,
          cellLabel: (row) => `Open voucher ${row.voucherNumber}`,
        },
        cell: ({ row }) => (
          <Link
            href={`/vouchers/${row.original.voucherId}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline tabular-nums"
          >
            <span>{row.original.voucherNumber}</span>
            <ExternalLinkIcon aria-hidden="true" className="size-3" />
          </Link>
        ),
        meta: { headerTitle: "Voucher #", dataType: "text" },
      },
      {
        id: "voucherType",
        accessorKey: "voucherType",
        label: m.voucherType,
        header: m.voucherType,
        size: 120,
        cell: ({ row }) => (
          <Badge variant="secondary" size="xs">
            {formatVoucherType(row.original.voucherType, "ca_pro")}
          </Badge>
        ),
        meta: { headerTitle: m.voucherType, dataType: "enum" },
      },
      {
        id: "narration",
        accessorKey: "narration",
        label: "Narration",
        header: "Narration",
        size: 280,
        cell: ({ row }) => (
          <span className="line-clamp-2 text-xs text-muted-foreground">
            {row.original.narration || "—"}
          </span>
        ),
        meta: { headerTitle: "Narration", dataType: "text" },
      },
      {
        id: "debit",
        accessorKey: "debit",
        label: "Debit",
        header: "Debit",
        size: 132,
        aggregate: "sum",
        cell: ({ row }) => {
          const val = new Decimal(row.original.debit || "0");
          return (
            <div className="text-right tabular-nums text-xs font-medium text-foreground">
              {val.isZero() ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                <Money value={val.toFixed(2)} alignRight={false} />
              )}
            </div>
          );
        },
        meta: {
          headerTitle: "Debit",
          dataType: "currency",
          rightAlign: true,
          tabularNums: true,
          aggregate: "sum",
        },
      },
      {
        id: "credit",
        accessorKey: "credit",
        label: "Credit",
        header: "Credit",
        size: 132,
        aggregate: "sum",
        cell: ({ row }) => {
          const val = new Decimal(row.original.credit || "0");
          return (
            <div className="text-right tabular-nums text-xs font-medium text-foreground">
              {val.isZero() ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                <Money value={val.toFixed(2)} alignRight={false} />
              )}
            </div>
          );
        },
        meta: {
          headerTitle: "Credit",
          dataType: "currency",
          rightAlign: true,
          tabularNums: true,
          aggregate: "sum",
        },
      },
      {
        id: "runningBalance",
        accessorFn: (row) => row.balance,
        label: "Running balance",
        header: "Running balance",
        size: 170,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1.5 tabular-nums text-xs font-semibold text-foreground">
            <Money value={row.original.balance} alignRight={false} />
            <Badge
              variant={
                row.original.balanceType === "Dr"
                  ? "info-light"
                  : "warning-light"
              }
              size="xs"
            >
              {row.original.balanceType}
            </Badge>
          </div>
        ),
        meta: {
          headerTitle: "Running balance",
          dataType: "currency",
          rightAlign: true,
          tabularNums: true,
        },
      },
    ],
    [m.voucherType],
  );

  if (!ledger) {
    return (
      <EmptyScene
        illustration="reports-empty"
        description="Choose an account or record entries in this period to inspect its ledger register."
        icon={BookOpenIcon}
        title="No ledger account selected"
        action="Add an entry"
        actionHref="/vouchers/new"
      />
    );
  }

  const clearFilters = () => {
    setSearch("");
    setVoucherTypes([]);
    setSideFilter([]);
    setMinAmountFilter([]);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Account Combobox & Print Bar */}
      <FramePanel className="flex flex-wrap items-center justify-between gap-3 p-4 print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-muted-foreground">
            {m.selectAccount}
          </span>
          <div className="w-72">
            <EntityCombobox
              id="ledger-account-picker"
              ariaLabel={m.selectAccount}
              options={accountOptions}
              value={page.selectedLedgerId ?? ledger.accountId}
              onValueChange={(nextId) => {
                if (nextId) onNavigate({ account: nextId });
              }}
              placeholder={m.selectAccount}
              searchPlaceholder={m.searchAccounts}
              entityNoun="account"
              entityPlural="accounts"
            />
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => window.print()}
        >
          <PrinterIcon aria-hidden="true" className="size-3.5" />
          <span>{m.printReport}</span>
        </Button>
      </FramePanel>

      {/* 4 KPI Summary Cards */}
      <div
        data-print-keep
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <FramePanel className="flex flex-col gap-1 p-4">
          <span className="text-xs font-medium text-muted-foreground">
            {m.openingBalance}
          </span>
          <div className="flex items-center gap-2">
            <Money
              value={ledger.openingBalance}
              alignRight={false}
              className="text-base font-semibold text-foreground tabular-nums"
            />
            <Badge
              variant={
                ledger.openingBalanceType === "Dr"
                  ? "info-light"
                  : "warning-light"
              }
              size="xs"
            >
              {ledger.openingBalanceType}
            </Badge>
          </div>
        </FramePanel>

        <FramePanel className="flex flex-col gap-1 p-4">
          <span className="text-xs font-medium text-muted-foreground">
            {m.totalDebit}
          </span>
          <Money
            value={ledger.totalDebit}
            alignRight={false}
            className="text-base font-semibold text-foreground tabular-nums"
          />
        </FramePanel>

        <FramePanel className="flex flex-col gap-1 p-4">
          <span className="text-xs font-medium text-muted-foreground">
            {m.totalCredit}
          </span>
          <Money
            value={ledger.totalCredit}
            alignRight={false}
            className="text-base font-semibold text-foreground tabular-nums"
          />
        </FramePanel>

        <FramePanel className="flex flex-col gap-1 p-4">
          <span className="text-xs font-medium text-muted-foreground">
            {m.closingBalance}
          </span>
          <div className="flex items-center gap-2">
            <Money
              value={ledger.closingBalance}
              alignRight={false}
              className="text-base font-semibold text-foreground tabular-nums"
            />
            <Badge
              variant={
                ledger.closingBalanceType === "Dr"
                  ? "info-light"
                  : "warning-light"
              }
              size="xs"
            >
              {ledger.closingBalanceType}
            </Badge>
          </div>
        </FramePanel>
      </div>

      {/* Shopify TableFilterBar */}
      <div className="print:hidden">
        <TableFilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder={m.searchEntries}
          hasActiveFilters={
            voucherTypes.length + sideFilter.length + minAmountFilter.length >
              0 || search.trim().length > 0
          }
          onClearAll={clearFilters}
          pills={
            <div className="flex flex-wrap items-center gap-1.5">
              {distinctVoucherTypes.length > 0 && (
                <FilterPill
                  label={m.voucherType}
                  options={distinctVoucherTypes}
                  selectedValues={voucherTypes}
                  onSelectedValuesChange={setVoucherTypes}
                />
              )}
              <FilterPill
                label={m.drCrSide}
                options={[...SIDE_OPTIONS]}
                selectedValues={sideFilter}
                onSelectedValuesChange={setSideFilter}
              />
              <FilterPill
                label="Min amount"
                options={[...MIN_AMOUNT_OPTIONS]}
                selectedValues={minAmountFilter}
                onSelectedValuesChange={setMinAmountFilter}
              />
            </div>
          }
        />
      </div>

      {/* Ledger DataGrid */}
      {filteredRows.length === 0 ? (
        ledger.rows.length === 0 ? (
          <EmptyScene
            illustration="reports-empty"
            description={`No entries were posted to ${ledger.accountName} between ${formatDate(ledger.from)} and ${formatDate(ledger.to)}.`}
            icon={BookOpenIcon}
            title="No entries in this period"
            action="Add an entry"
            actionHref="/vouchers/new"
          />
        ) : (
          <Empty className="rounded-lg border border-solid bg-card">
            <EmptyHeader>
              <Illustration
                name="system-search-empty"
                size="sm"
                fallback={
                  <EmptyMedia variant="icon">
                    <BookOpenIcon aria-hidden="true" />
                  </EmptyMedia>
                }
              />
              <EmptyTitle>No matching ledger entries</EmptyTitle>
              <EmptyDescription>
                No entries match your active filters.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={clearFilters}
              >
                Clear filters
              </Button>
            </EmptyContent>
          </Empty>
        )
      ) : (
        <DataGrid
          data={filteredRows}
          columns={columns}
          getRowId={(row) => row.id}
          viewStorageKey={`report:ledger:${ledger.accountId}`}
          exportFileName={`ledger-${ledger.accountName}`}
          density="comfortable"
          features={{
            sorting: true,
            columnResizing: true,
            columnPinning: true,
            columnVisibility: true,
            grouping: true,
            footerAggregates: true,
            export: true,
            fullscreen: true,
            densityControl: true,
            virtualize: "auto",
            pagination: false,
            globalSearch: false,
            columnFilters: false,
          }}
        />
      )}
    </div>
  );
}
