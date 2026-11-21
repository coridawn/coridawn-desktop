"use client";

import * as React from "react";
import Link from "next/link";
import type { IsoDate } from "@indisoftpro/contracts";
import type {
  CostCategoryRow,
  CostCentreRow,
  CpcSettings,
  NeedsAllocationItem,
  NeedsAllocationQueueResult,
  ProfitCentreRow,
} from "@indisoftpro/services/cpc";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@indisoftpro/ui/components/ui/empty";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  CheckIcon,
  RefreshCwIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import type { ColumnDef } from "@tanstack/react-table";
import type { DataGridFeatures } from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import { RecordDataGrid } from "@/components/patterns/record-data-grid";
import {
  bulkAssignNeedsAllocationAction,
  getNeedsAllocationQueueAction,
  reclassifyVoucherLineAction,
} from "@/app/(shell)/accounting/cpc-actions";
import { AllocationEditorPopover } from "@/components/patterns/allocation-editor-popover";
import {
  CostCentrePicker,
  ProfitCentrePicker,
} from "@/components/patterns/centre-picker";
import { formatInr } from "@/modules/transactions/components/entry-flow/indian-states";

export interface NeedsAllocationScreenProps {
  settings: CpcSettings;
  categories: CostCategoryRow[];
  costCentres: CostCentreRow[];
  profitCentres: ProfitCentreRow[];
  initialQueue: NeedsAllocationQueueResult;
  canReclassify: boolean;
}

export function NeedsAllocationScreen({
  settings,
  categories,
  costCentres: initialCostCentres,
  profitCentres: initialProfitCentres,
  initialQueue,
  canReclassify,
}: NeedsAllocationScreenProps) {
  const [queue, setQueue] =
    React.useState<NeedsAllocationQueueResult>(initialQueue);
  const [costCentres] = React.useState(initialCostCentres);
  const [profitCentres] = React.useState(
    initialProfitCentres.filter((p) => !p.isSystem),
  );
  const [voucherTypeFilter, setVoucherTypeFilter] =
    React.useState<string>("all");
  const [fromDate, setFromDate] = React.useState<string>("");
  const [toDate, setToDate] = React.useState<string>("");
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [bulkCcId, setBulkCcId] = React.useState<string | null>(null);
  const [bulkPcId, setBulkPcId] = React.useState<string | null>(null);
  const [bulkReason, setBulkReason] = React.useState(
    "Assigned from Needs Allocation exception queue",
  );
  const [loading, setLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [busyLineId, setBusyLineId] = React.useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = React.useState(false);

  const loadQueue = React.useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await getNeedsAllocationQueueAction({
        fromDate: fromDate ? (fromDate as IsoDate) : undefined,
        toDate: toDate ? (toDate as IsoDate) : undefined,
        voucherType:
          voucherTypeFilter !== "all" ? voucherTypeFilter : undefined,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setQueue(res.data);
      setSelectedIds(new Set());
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, voucherTypeFilter]);

  if (!settings.effectiveEnabled) {
    return (
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-6">
        <Frame>
          <FrameHeader>
            <FrameTitle>Needs allocation</FrameTitle>
            <FrameDescription>
              Cost and profit centre tracking is currently turned off for this
              company.
            </FrameDescription>
          </FrameHeader>
          <FramePanel>
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Cost &amp; profit centres not enabled</EmptyTitle>
                <EmptyDescription>
                  Turn on cost &amp; profit centres in Settings to review
                  unallocated entries.
                </EmptyDescription>
              </EmptyHeader>
              <Button
                size="sm"
                render={<Link href="/settings/cost-profit-centres" />}
              >
                Open CPC settings
              </Button>
            </Empty>
          </FramePanel>
        </Frame>
      </main>
    );
  }

  const allSelected =
    queue.items.length > 0 && selectedIds.size === queue.items.length;

  const toggleAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(queue.items.map((i) => i.voucherLineId)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const toggleOne = (lineId: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(lineId);
      else next.delete(lineId);
      return next;
    });
  };

  const handleAcceptSuggestion = async (item: NeedsAllocationItem) => {
    if (!canReclassify) return;
    setBusyLineId(item.voucherLineId);
    try {
      const res = await bulkAssignNeedsAllocationAction({
        items: [
          {
            voucherLineId: item.voucherLineId,
            costCentreId: item.suggestedCostCentreId ?? undefined,
            profitCentreId: item.suggestedProfitCentreId ?? undefined,
          },
        ],
        reason: item.suggestionLabel ?? "Accepted suggested analysis",
      });
      if (!res.ok) {
        toastManager.add({ title: res.error, type: "error" });
        return;
      }
      toastManager.add({
        title: `Assigned ${item.suggestedCostCentreName || item.suggestedProfitCentreName}`,
        type: "success",
      });
      await loadQueue();
    } finally {
      setBusyLineId(null);
    }
  };

  const handleBulkAssign = async () => {
    if (!canReclassify || selectedIds.size === 0) return;
    if (!bulkCcId && !bulkPcId) {
      toastManager.add({
        title: "Choose a cost centre or profit centre to assign.",
        type: "error",
      });
      return;
    }
    setBulkBusy(true);
    try {
      const res = await bulkAssignNeedsAllocationAction({
        items: Array.from(selectedIds).map((voucherLineId) => ({
          voucherLineId,
          costCentreId: bulkCcId ?? undefined,
          profitCentreId: bulkPcId ?? undefined,
        })),
        reason:
          bulkReason.trim() || "Bulk assignment from Needs Allocation queue",
      });
      if (!res.ok) {
        toastManager.add({ title: res.error, type: "error" });
        return;
      }
      toastManager.add({
        title: `Assigned ${res.data.updated} voucher lines`,
        type: "success",
      });
      setBulkCcId(null);
      setBulkPcId(null);
      await loadQueue();
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h1 className="text-lg font-semibold tracking-tight text-foreground">
            Needs allocation
          </h1>
          <p className="text-sm text-muted-foreground">
            P&amp;L entries posted on or after your CPC start date that still
            need a cost centre or profit centre.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={loadQueue}
            disabled={loading}
          >
            <RefreshCwIcon className="size-3.5" />
            Refresh
          </Button>
          <Button
            size="sm"
            variant="outline"
            render={<Link href="/accounting/cost-centres" />}
          >
            Cost centres
            <ArrowRightIcon className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Frame>
          <FramePanel className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">
              Unallocated lines
            </span>
            <span className="text-lg font-semibold tabular-nums text-foreground">
              {queue.summary.totalCount}
            </span>
          </FramePanel>
        </Frame>
        <Frame>
          <FramePanel className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">
              Missing cost centre
            </span>
            <span className="text-lg font-semibold tabular-nums text-foreground">
              {queue.summary.missingCostCentreCount}
            </span>
          </FramePanel>
        </Frame>
        <Frame>
          <FramePanel className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">
              Missing profit centre
            </span>
            <span className="text-lg font-semibold tabular-nums text-foreground">
              {queue.summary.missingProfitCentreCount}
            </span>
          </FramePanel>
        </Frame>
        <Frame>
          <FramePanel className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">
              Unallocated value
            </span>
            <span className="text-lg font-semibold tabular-nums text-foreground">
              {formatInr(queue.summary.totalAmount)}
            </span>
          </FramePanel>
        </Frame>
      </div>

      <Frame>
        <FrameHeader className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <FrameTitle>Exception queue</FrameTitle>
              <FrameDescription>
                Assign lines individually or check multiple rows to bulk-tag
                them.
              </FrameDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={voucherTypeFilter}
                onValueChange={(v) => v && setVoucherTypeFilter(String(v))}
              >
                <SelectTrigger size="sm" className="w-40 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All voucher types</SelectItem>
                  <SelectItem value="sales">Sales</SelectItem>
                  <SelectItem value="purchases">Purchase</SelectItem>
                  <SelectItem value="journal">Journal</SelectItem>
                  <SelectItem value="credit_note">Credit Note</SelectItem>
                  <SelectItem value="debit_note">Debit Note</SelectItem>
                </SelectContent>
              </Select>
              <DateField
                ariaLabel="From date"
                value={fromDate}
                onChange={setFromDate}
                className="w-40"
              />
              <DateField
                ariaLabel="To date"
                value={toDate}
                onChange={setToDate}
                className="w-40"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={loadQueue}
              >
                Apply filters
              </Button>
            </div>
          </div>

          {canReclassify && selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <Badge variant="info-light">{selectedIds.size} selected</Badge>
              <div className="w-48">
                <CostCentrePicker
                  costCentres={costCentres}
                  value={bulkCcId}
                  onChange={(id) => setBulkCcId(id)}
                  allowClear
                  placeholder="Assign cost centre..."
                />
              </div>
              <div className="w-48">
                <ProfitCentrePicker
                  profitCentres={profitCentres}
                  value={bulkPcId}
                  onChange={(id) => setBulkPcId(id)}
                  allowClear
                  placeholder="Assign profit centre..."
                />
              </div>
              <Input
                size="sm"
                value={bulkReason}
                onChange={(e) => setBulkReason(e.target.value)}
                placeholder="Reason..."
                className="w-52 text-xs"
              />
              <Button
                type="button"
                size="sm"
                disabled={bulkBusy || (!bulkCcId && !bulkPcId)}
                onClick={handleBulkAssign}
              >
                <CheckIcon className="size-3.5" />
                {bulkBusy ? "Assigning..." : "Bulk assign"}
              </Button>
            </div>
          )}
        </FrameHeader>

        <FramePanel className="p-0">
          {errorMsg ? (
            <div className="p-4">
              <Alert variant="error">
                <AlertTriangleIcon className="size-4" />
                <AlertTitle>Could not load exception queue</AlertTitle>
                <AlertDescription>{errorMsg}</AlertDescription>
                <Button size="sm" variant="outline" onClick={loadQueue}>
                  Retry
                </Button>
              </Alert>
            </div>
          ) : loading ? (
            <div className="flex flex-col gap-3 p-4">
              {[1, 2, 3, 4].map((row) => (
                <Skeleton key={row} className="h-10 w-full" />
              ))}
            </div>
          ) : queue.items.length === 0 ? (
            <div className="p-8">
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>All entries are allocated</EmptyTitle>
                  <EmptyDescription>
                    Every eligible revenue and expense posting in this period
                    has its cost &amp; profit analysis assigned.
                  </EmptyDescription>
                </EmptyHeader>
                <Button
                  size="sm"
                  variant="outline"
                  render={<Link href="/vouchers" />}
                >
                  Browse vouchers
                </Button>
              </Empty>
            </div>
          ) : (
            <RecordDataGrid
              data={queue.items}
              getRowId={(item) => item.voucherLineId}
              paginate
              emptyMessage="No unallocated vouchers match the current filters."
              columns={
                [
                  ...(canReclassify
                    ? [
                        {
                          id: "select",
                          size: 40,
                          enableSorting: false,
                          header: () => (
                            <Checkbox
                              checked={allSelected}
                              onCheckedChange={(checked) =>
                                toggleAll(checked === true)
                              }
                              aria-label="Select all unallocated rows"
                            />
                          ),
                          cell: ({
                            row,
                          }: {
                            row: { original: NeedsAllocationItem };
                          }) => {
                            const item = row.original;
                            return (
                              <Checkbox
                                checked={selectedIds.has(item.voucherLineId)}
                                onCheckedChange={(c) =>
                                  toggleOne(item.voucherLineId, c === true)
                                }
                                aria-label={`Select ${item.voucherNumber}`}
                              />
                            );
                          },
                        } satisfies ColumnDef<
                          DataGridFeatures,
                          NeedsAllocationItem,
                          unknown
                        >,
                      ]
                    : []),
                  {
                    id: "date",
                    accessorFn: (item) => item.date,
                    size: 112,
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Date" />
                    ),
                    cell: ({ row }) => (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {row.original.date}
                      </span>
                    ),
                  },
                  {
                    id: "voucher",
                    accessorFn: (item) => item.voucherNumber,
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Voucher" />
                    ),
                    cell: ({ row }) => {
                      const item = row.original;
                      return (
                        <div className="flex flex-col gap-0.5">
                          <Link
                            href={`/vouchers/${item.voucherId}`}
                            className="text-sm font-medium text-foreground hover:underline"
                          >
                            {item.voucherNumber}
                          </Link>
                          <span className="text-xs text-muted-foreground capitalize">
                            {item.voucherType.replace(/_/g, " ")}
                            {item.partyName ? ` · ${item.partyName}` : ""}
                          </span>
                        </div>
                      );
                    },
                  },
                  {
                    id: "ledger",
                    accessorFn: (item) => item.ledgerName,
                    header: ({ column }) => (
                      <DataGridColumnHeader
                        column={column}
                        title="Ledger & Missing"
                      />
                    ),
                    cell: ({ row }) => {
                      const item = row.original;
                      return (
                        <div className="flex flex-col gap-1">
                          <span className="text-sm font-medium text-foreground">
                            {item.ledgerName}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.missingCostCentre && (
                              <Badge variant="warning-light">
                                Missing cost centre
                              </Badge>
                            )}
                            {item.missingProfitCentre && (
                              <Badge variant="warning-outline">
                                Missing profit centre
                              </Badge>
                            )}
                            {item.currentProfitCentreName && (
                              <Badge variant="secondary">
                                {item.currentProfitCentreName}
                              </Badge>
                            )}
                          </div>
                        </div>
                      );
                    },
                  },
                  {
                    id: "amount",
                    accessorFn: (item) => item.amountPaise,
                    header: ({ column }) => (
                      <DataGridColumnHeader column={column} title="Amount" />
                    ),
                    meta: {
                      headerClassName: "text-right",
                      cellClassName: "text-right font-medium tabular-nums",
                    },
                    cell: ({ row }) => (
                      <>
                        {formatInr(row.original.amount)} {row.original.side}
                      </>
                    ),
                  },
                  {
                    id: "assign",
                    header: "Assign",
                    enableSorting: false,
                    meta: {
                      headerClassName: "text-right",
                      cellClassName: "text-right",
                    },
                    cell: ({ row }) => {
                      const item = row.original;
                      const hasSuggestion = Boolean(
                        item.suggestedCostCentreId ||
                        item.suggestedProfitCentreId,
                      );
                      return (
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {canReclassify && hasSuggestion && (
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              disabled={busyLineId === item.voucherLineId}
                              onClick={() => handleAcceptSuggestion(item)}
                              title={item.suggestionLabel ?? undefined}
                              className="gap-1"
                            >
                              <SparklesIcon className="size-3" />
                              Accept{" "}
                              {item.suggestedCostCentreName ||
                                item.suggestedProfitCentreName}
                            </Button>
                          )}
                          {canReclassify && (
                            <AllocationEditorPopover
                              reclassifyMode
                              triggerVariant="button"
                              lineAmountPaise={item.amountPaise}
                              postingDate={item.date}
                              costCategories={categories}
                              costCentres={costCentres}
                              profitCentres={profitCentres}
                              allowMultiCentreSplits={
                                settings.allowMultiCentreSplits
                              }
                              trackCostCentres={settings.trackCostCentres}
                              trackProfitCentres={settings.trackProfitCentres}
                              profitCentreId={item.currentProfitCentreId}
                              allocations={[]}
                              suggestedCostCentreId={item.suggestedCostCentreId}
                              suggestedCostCentreName={
                                item.suggestedCostCentreName
                              }
                              suggestedProfitCentreId={
                                item.suggestedProfitCentreId
                              }
                              suggestedProfitCentreName={
                                item.suggestedProfitCentreName
                              }
                              suggestionLabel={item.suggestionLabel}
                              onApply={async ({
                                profitCentreId,
                                allocations,
                                reason,
                              }) => {
                                const res = await reclassifyVoucherLineAction({
                                  voucherLineId: item.voucherLineId,
                                  reason:
                                    reason ||
                                    "Assigned from Needs Allocation queue",
                                  profitCentreId,
                                  allocations: allocations.map((a) => ({
                                    costCategoryId: a.costCategoryId,
                                    costCentreId: a.costCentreId,
                                    amountPaise: a.amountPaise,
                                    amount: a.amount,
                                    percent: a.percent,
                                    shareBasis: a.shareBasis,
                                  })),
                                });
                                if (!res.ok) throw new Error(res.error);
                                toastManager.add({
                                  title: "Entry allocated",
                                  type: "success",
                                });
                                await loadQueue();
                              }}
                            />
                          )}
                        </div>
                      );
                    },
                  },
                ] satisfies ColumnDef<
                  DataGridFeatures,
                  NeedsAllocationItem,
                  unknown
                >[]
              }
            />
          )}
        </FramePanel>
      </Frame>
    </main>
  );
}
