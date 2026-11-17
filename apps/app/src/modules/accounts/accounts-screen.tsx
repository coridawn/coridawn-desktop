"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type {
  AccountGroupRow,
  LedgerRow,
  MergePreview,
  OpeningBalanceSummary,
} from "@indisoftpro/services/accounts";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridTable } from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  BookOpenIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DownloadIcon,
  EditIcon,
  ListTreeIcon,
  LockIcon,
  SearchIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { DuplicateNameWarning } from "@/components/patterns/duplicate-name-warning";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  archiveLedgerAction,
  balanceOpeningDifferenceToSuspenseAction,
  closeFiscalYearAction,
  createLedgerAction,
  deleteLedgerAction,
  exportChartOfAccountsCsvAction,
  mergeLedgersAction,
  previewMergeLedgersAction,
  setLedgerOpeningBalanceAction,
  updateLedgerAction,
} from "@/app/(shell)/accounts/actions";
import { CoaSummaryStrip } from "./coa-summary-strip";
import { FlatLedgerGrid } from "./flat-ledger-grid";
import {
  LedgerVouchersSheet,
  type LedgerDrillTarget,
} from "./ledger-vouchers-sheet";

type EditingLedger = LedgerRow & { groupId: string };

export function AccountsScreen({
  groups,
  canWrite,
  canAdjustSuspense,
  openingBalanceSummary,
}: {
  groups: AccountGroupRow[];
  canWrite: boolean;
  canAdjustSuspense: boolean;
  openingBalanceSummary: OpeningBalanceSummary;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<EditingLedger | null>(null);
  const [openingBalanceEditing, setOpeningBalanceEditing] =
    useState<LedgerRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<LedgerRow | null>(null);
  const [merging, setMerging] = useState<LedgerRow | null>(null);
  const [confirmingSuspense, setConfirmingSuspense] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [natureFilter, setNatureFilter] = useState<
    "all" | "assets" | "liabilities" | "income" | "expenses"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"tree" | "flat">("tree");
  const [showArchived, setShowArchived] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});
  const [mergePreview, setMergePreview] = useState<MergePreview | null>(null);
  const [mergePreviewLoading, setMergePreviewLoading] = useState(false);
  const [closingFyOpen, setClosingFyOpen] = useState(false);
  const [closingFyBanner, setClosingFyBanner] = useState<{
    voucherId: string;
    voucherNumber: string;
    netResult: string;
    resultType: "Profit" | "Loss";
  } | null>(null);
  const [drillTarget, setDrillTarget] = useState<LedgerDrillTarget | null>(
    null,
  );

  const archivedCount = useMemo(
    () =>
      groups.reduce(
        (sum, group) =>
          sum + group.ledgers.filter((l) => Boolean(l.isArchived)).length,
        0,
      ),
    [groups],
  );

  useEffect(() => {
    if (!merging || !mergeTargetId) {
      setMergePreview(null);
      return;
    }
    let cancelled = false;
    setMergePreviewLoading(true);
    void previewMergeLedgersAction({
      keepAccountId: mergeTargetId,
      mergeAccountId: merging.id,
    }).then((res) => {
      if (cancelled) return;
      setMergePreviewLoading(false);
      setMergePreview(res.ok ? res.data : null);
    });
    return () => {
      cancelled = true;
    };
  }, [merging, mergeTargetId]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groups
      .filter((group) => {
        if (natureFilter === "all") return true;
        const nature = group.nature.toLowerCase();
        if (natureFilter === "assets") return nature === "asset" || nature === "assets";
        if (natureFilter === "liabilities") {
          return nature === "liability" || nature === "liabilities" || nature === "equity";
        }
        if (natureFilter === "expenses") return nature === "expense" || nature === "expenses";
        return nature === natureFilter;
      })
      .map((group) => {
        const visibleLedgers = group.ledgers.filter(
          (l) => showArchived || !l.isArchived,
        );
        if (!q) return { ...group, ledgers: visibleLedgers };
        const groupMatches = group.name.toLowerCase().includes(q);
        const matchingLedgers = visibleLedgers.filter(
          (l) =>
            l.name.toLowerCase().includes(q) ||
            (l.code ?? "").toLowerCase().includes(q) ||
            (l.scheduleIiiHead ?? "").toLowerCase().includes(q),
        );
        return {
          ...group,
          ledgers: groupMatches ? visibleLedgers : matchingLedgers,
        };
      })
      .filter((group) => !q || group.ledgers.length > 0 || group.name.toLowerCase().includes(q));
  }, [groups, natureFilter, searchQuery, showArchived]);

  const treeRows = useMemo(() => {
    const byId = new Map(filteredGroups.map((g) => [g.id, g]));
    const childrenMap = new Map<string | null, AccountGroupRow[]>();
    for (const g of filteredGroups) {
      const parent = g.parentId && byId.has(g.parentId) ? g.parentId : null;
      const list = childrenMap.get(parent) ?? [];
      list.push(g);
      childrenMap.set(parent, list);
    }

    const ordered: {
      group: AccountGroupRow;
      depth: number;
      subtotal: string;
      subtotalSide: "Dr" | "Cr";
      statementHref: string;
      statementLabel: string;
    }[] = [];

    const visit = (parentId: string | null, depth: number) => {
      const children = childrenMap.get(parentId) ?? [];
      for (const grp of children) {
        let signedDrMinusCr = new Decimal(0);
        for (const ledger of grp.ledgers) {
          const val = new Decimal(
            ledger.netBalance ?? ledger.openingBalance ?? "0",
          );
          const side = ledger.netBalanceType ?? ledger.openingBalanceType;
          signedDrMinusCr = signedDrMinusCr.plus(side === "Cr" ? val.neg() : val);
        }
        const nat = grp.nature.toLowerCase();
        const isPl = nat === "income" || nat === "expense" || nat === "expenses";
        ordered.push({
          group: grp,
          depth,
          subtotal: signedDrMinusCr.abs().toFixed(2),
          subtotalSide: signedDrMinusCr.isNegative() ? "Cr" : "Dr",
          statementHref: isPl
            ? "/reports/profit-and-loss"
            : "/reports/balance-sheet",
          statementLabel: isPl ? "Profit & Loss" : "Balance Sheet",
        });
        visit(grp.id, depth + 1);
      }
    };

    visit(null, 0);
    return ordered;
  }, [filteredGroups]);

  const groupForLedger = new Map(
    groups.flatMap((group) =>
      group.ledgers.map((ledger) => [ledger.id, group.id] as const),
    ),
  );

  const mergeTargets = merging
    ? (groups
        .find((group) => group.id === groupForLedger.get(merging.id))
        ?.ledgers.filter(
          (ledger) =>
            ledger.id !== merging.id &&
            !ledger.isSystem &&
            !ledger.isPredefined,
        ) ?? [])
    : [];

  function saveLedger(payload: {
    name: string;
    groupId: string;
    code?: string | null;
    scheduleIiiHead?: string | null;
  }) {
    setError(null);
    startTransition(async () => {
      const result = editing
        ? await updateLedgerAction({ id: editing.id, ...payload })
        : await createLedgerAction(payload);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAdding(false);
      setEditing(null);
      router.refresh();
    });
  }

  function toggleArchive(ledger: LedgerRow) {
    setError(null);
    startTransition(async () => {
      const result = await archiveLedgerAction({
        accountId: ledger.id,
        archived: !ledger.isArchived,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  function handleExportCsv() {
    setError(null);
    startTransition(async () => {
      const result = await exportChartOfAccountsCsvAction();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const blob = new Blob([result.data], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "chart-of-accounts.csv";
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  function handleCloseFiscalYear(input: {
    fromDate: string;
    toDate: string;
    lockPeriod: boolean;
  }) {
    setError(null);
    startTransition(async () => {
      const result = await closeFiscalYearAction(input);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setClosingFyOpen(false);
      setClosingFyBanner(result.data);
      router.refresh();
    });
  }

  function deleteAccount() {
    if (!deleting) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteLedgerAction(deleting.id);
      if (!result.ok) {
        setError(result.error);
        setDeleting(null);
        return;
      }
      setDeleting(null);
      router.refresh();
    });
  }

  function mergeAccounts() {
    if (!merging || !mergeTargetId) return;
    setError(null);
    startTransition(async () => {
      const result = await mergeLedgersAction({
        keepAccountId: mergeTargetId,
        mergeAccountId: merging.id,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMerging(null);
      setMergeTargetId("");
      router.refresh();
    });
  }

  function saveOpeningBalance(amount: string, type: "Dr" | "Cr") {
    if (!openingBalanceEditing) return;
    setError(null);
    startTransition(async () => {
      const result = await setLedgerOpeningBalanceAction({
        accountId: openingBalanceEditing.id,
        amount,
        type,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpeningBalanceEditing(null);
      router.refresh();
    });
  }

  function applySuspenseAdjustment() {
    setError(null);
    startTransition(async () => {
      const result = await balanceOpeningDifferenceToSuspenseAction();
      if (!result.ok) {
        setError(result.error);
        setConfirmingSuspense(false);
        return;
      }
      setConfirmingSuspense(false);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <section
        aria-labelledby="opening-balance-heading"
        className="flex flex-col gap-3 rounded-xl border bg-card p-4"
        data-testid="opening-balance-summary"
      >
        <div>
          <h2 className="text-sm font-semibold" id="opening-balance-heading">
            Opening balance check
          </h2>
          <p className="text-sm text-muted-foreground">
            Compare all ledger opening debits and credits. Party opening
            balances are managed from the Parties screen.
          </p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span>Debit total: ₹{openingBalanceSummary.debitTotal}</span>
          <span>Credit total: ₹{openingBalanceSummary.creditTotal}</span>
        </div>
        {openingBalanceSummary.isBalanced ? (
          <p
            className="text-sm text-muted-foreground"
            data-testid="opening-balance-balanced"
            role="status"
          >
            Opening balances are balanced.
          </p>
        ) : (
          <div
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3"
            data-testid="opening-balance-difference"
            role="status"
          >
            <p className="text-sm">
              Difference: ₹{openingBalanceSummary.differenceAmount}{" "}
              {openingBalanceSummary.differenceType}. No suspense adjustment has
              been applied.
            </p>
            {canAdjustSuspense && (
              <Button
                disabled={isPending}
                size="sm"
                onClick={() => setConfirmingSuspense(true)}
              >
                Review suspense adjustment
              </Button>
            )}
          </div>
        )}
      </section>

      <CoaSummaryStrip groups={groups} />

      <div className="flex flex-wrap items-center gap-3">
        <p
          className="text-sm text-muted-foreground"
          data-testid="account-group-count"
        >
          {natureFilter === "all" && !searchQuery.trim()
            ? `${groups.length} account groups`
            : `${filteredGroups.length} of ${groups.length} account groups`}
        </p>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <Button
            disabled={isPending}
            size="sm"
            variant="outline"
            onClick={handleExportCsv}
          >
            <DownloadIcon aria-hidden="true" className="size-3.5" />
            Export CSV
          </Button>
          {canWrite && (
            <Button
              disabled={isPending}
              size="sm"
              variant="outline"
              onClick={() => {
                setError(null);
                setClosingFyOpen(true);
              }}
            >
              <LockIcon aria-hidden="true" className="size-3.5" />
              Close FY
            </Button>
          )}
          {canWrite && (
            <Button
              size="sm"
              onClick={() => {
                setError(null);
                setAdding(true);
              }}
            >
              Add account
            </Button>
          )}
        </div>
      </div>

      {closingFyBanner && (
        <Alert variant="success">
          <AlertTitle>
            Fiscal year closed · {closingFyBanner.voucherNumber}
          </AlertTitle>
          <AlertDescription>
            Net {closingFyBanner.resultType.toLowerCase()} of ₹
            {closingFyBanner.netResult} carried forward to Retained Earnings.
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter by account nature"
          className="flex flex-wrap items-center gap-1.5"
        >
          {(
            [
              { id: "all", label: "All" },
              { id: "assets", label: "Assets" },
              { id: "liabilities", label: "Liabilities" },
              { id: "income", label: "Income" },
              { id: "expenses", label: "Expenses" },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.id}
              role="tab"
              aria-selected={natureFilter === tab.id}
              size="sm"
              variant={natureFilter === tab.id ? "secondary" : "ghost"}
              onClick={() => setNatureFilter(tab.id)}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-60">
            <SearchIcon
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-label="Search accounts or codes"
              className="pl-8"
              placeholder="Search ledgers or codes..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant={viewMode === "tree" ? "secondary" : "outline"}
              onClick={() => setViewMode("tree")}
            >
              <ListTreeIcon aria-hidden="true" className="size-3.5" />
              Grouped
            </Button>
            <Button
              size="sm"
              variant={viewMode === "flat" ? "secondary" : "outline"}
              onClick={() => setViewMode("flat")}
            >
              <BookOpenIcon aria-hidden="true" className="size-3.5" />
              Register
            </Button>
            <Button
              size="sm"
              variant={showArchived ? "secondary" : "outline"}
              onClick={() => setShowArchived((prev) => !prev)}
            >
              {showArchived
                ? `Hide archived (${archivedCount})`
                : `Show archived (${archivedCount})`}
            </Button>
          </div>
        </div>
      </div>

      {error && (
        <Alert variant="error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {viewMode === "flat" ? (
        <FlatLedgerGrid
          groups={filteredGroups}
          canWrite={canWrite}
          onViewVouchers={setDrillTarget}
          onEditOpeningBalance={(ledger) => {
            setError(null);
            setOpeningBalanceEditing(ledger);
          }}
          onEdit={(ledger, groupId) => {
            setError(null);
            setEditing({ ...ledger, groupId });
          }}
          onDelete={(ledger) => {
            setError(null);
            setDeleting(ledger);
          }}
          onToggleArchive={canWrite ? toggleArchive : undefined}
          onMerge={(ledger, groupId) => {
            const group = groups.find((candidate) => candidate.id === groupId);
            const target = group?.ledgers.find(
              (candidate) =>
                candidate.id !== ledger.id &&
                !candidate.isSystem &&
                !candidate.isPredefined,
            );
            if (!target) return;
            setError(null);
            setMerging(ledger);
            setMergeTargetId(target.id);
          }}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {treeRows.map(
            ({
              group,
              depth,
              subtotal,
              subtotalSide,
              statementHref,
              statementLabel,
            }) => {
              const isCollapsed = Boolean(collapsedGroups[group.id]);
              return (
                <section
                  aria-labelledby={`account-group-${group.id}`}
                  className={depth > 0 ? "flex flex-col gap-2 pl-6" : "flex flex-col gap-2"}
                  data-testid="account-group"
                  key={group.id}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      aria-expanded={!isCollapsed}
                      aria-label={
                        isCollapsed
                          ? `Expand ${group.name}`
                          : `Collapse ${group.name}`
                      }
                      size="icon-xs"
                      variant="ghost"
                      onClick={() =>
                        setCollapsedGroups((prev) => ({
                          ...prev,
                          [group.id]: !prev[group.id],
                        }))
                      }
                    >
                      {isCollapsed ? (
                        <ChevronRightIcon aria-hidden="true" className="size-3.5" />
                      ) : (
                        <ChevronDownIcon aria-hidden="true" className="size-3.5" />
                      )}
                    </Button>
                    <h2
                      className="text-sm font-semibold"
                      id={`account-group-${group.id}`}
                    >
                      {group.name}
                    </h2>
                    {group.isPredefined && (
                      <Badge variant="outline">Predefined</Badge>
                    )}
                    {!group.isPrimary && (
                      <span className="text-xs text-muted-foreground">
                        Under{" "}
                        {
                          groups.find(
                            (candidate) => candidate.id === group.parentId,
                          )?.name
                        }
                      </span>
                    )}
                    <div className="ms-auto flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
                      <span>
                        Group net: <Money value={subtotal} alignRight={false} />{" "}
                        {subtotalSide}
                      </span>
                      <Link
                        href={statementHref}
                        className="font-medium text-primary hover:underline"
                      >
                        {statementLabel}
                      </Link>
                    </div>
                  </div>
                  {!isCollapsed &&
                    (group.ledgers.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No accounts in this group.
                      </p>
                    ) : (
                      <LedgerGroupTable
                        canWrite={canWrite}
                        group={group}
                        onViewVouchers={(ledger) =>
                          setDrillTarget({ ledger, groupName: group.name })
                        }
                        onToggleArchive={canWrite ? toggleArchive : undefined}
                        onDelete={(ledger) => {
                          setError(null);
                          setDeleting(ledger);
                        }}
                        onEdit={(ledger) => {
                          setError(null);
                          setEditing({
                            ...ledger,
                            groupId: groupForLedger.get(ledger.id) ?? group.id,
                          });
                        }}
                        onEditOpeningBalance={(ledger) => {
                          setError(null);
                          setOpeningBalanceEditing(ledger);
                        }}
                        onMerge={(ledger) => {
                          const target = group.ledgers.find(
                            (candidate) =>
                              candidate.id !== ledger.id &&
                              !candidate.isSystem &&
                              !candidate.isPredefined,
                          );
                          if (!target) return;
                          setError(null);
                          setMerging(ledger);
                          setMergeTargetId(target.id);
                        }}
                      />
                    ))}
                </section>
              );
            },
          )}
        </div>
      )}

      <LedgerVouchersSheet
        target={drillTarget}
        onOpenChange={(open) => {
          if (!open) setDrillTarget(null);
        }}
      />

      <LedgerDialog
        key={editing?.id ?? (adding ? "new" : "closed")}
        groups={groups}
        isPending={isPending}
        ledger={editing}
        onOpenChange={(open) => {
          if (!open) {
            setAdding(false);
            setEditing(null);
          }
        }}
        onSave={saveLedger}
        open={adding || Boolean(editing)}
      />

      <OpeningBalanceDialog
        key={openingBalanceEditing?.id ?? "closed"}
        isPending={isPending}
        ledger={openingBalanceEditing}
        onOpenChange={(open) => {
          if (!open) setOpeningBalanceEditing(null);
        }}
        onSave={saveOpeningBalance}
        open={Boolean(openingBalanceEditing)}
      />

      <Dialog
        open={confirmingSuspense}
        onOpenChange={(open) => {
          if (!open) setConfirmingSuspense(false);
        }}
      >
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Record opening difference to suspense?</DialogTitle>
            <DialogDescription>
              This explicit adjustment will create or update an{" "}
              <strong>Opening Balance Suspense</strong> ledger in the predefined
              Suspense A/c group with an opening balance of ₹
              {openingBalanceSummary.differenceAmount}{" "}
              {openingBalanceSummary.differenceType === "Dr" ? "Cr" : "Dr"} to
              offset the ₹{openingBalanceSummary.differenceAmount}{" "}
              {openingBalanceSummary.differenceType} difference. It changes the
              opening balance only; it does not create a voucher or silently
              alter any other ledger.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              disabled={isPending}
              size="sm"
              variant="outline"
              onClick={() => setConfirmingSuspense(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={isPending || openingBalanceSummary.isBalanced}
              size="sm"
              onClick={applySuspenseAdjustment}
            >
              {isPending ? "Recording…" : "Record to suspense"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Delete account?</DialogTitle>
            <DialogDescription>
              {deleting?.name} can only be deleted if it has no entries, opening
              balance, or other references.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              disabled={isPending}
              size="sm"
              variant="outline"
              onClick={() => setDeleting(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={isPending}
              size="sm"
              variant="destructive"
              onClick={deleteAccount}
            >
              Delete account
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog
        open={Boolean(merging)}
        onOpenChange={(open) => {
          if (!open) {
            setMerging(null);
            setMergeTargetId("");
          }
        }}
      >
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Merge account?</DialogTitle>
            <DialogDescription>
              Entries, opening balances, and linked account rules from{" "}
              <strong>{merging?.name}</strong> will move into the account you
              keep. Amounts are not changed, and the source account is removed.
              Only non-party accounts in the same group can be merged.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 p-6 pt-2">
            <div className="flex flex-col gap-1.5">
              <Label>Keep account</Label>
              <Select
                items={mergeTargets.map((ledger) => ({
                  value: ledger.id,
                  label: ledger.name,
                }))}
                onValueChange={(value) => setMergeTargetId(value ?? "")}
                value={mergeTargetId}
              >
                <SelectTrigger aria-label="Keep account" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {mergeTargets.map((ledger) => (
                    <SelectItem key={ledger.id} value={ledger.id}>
                      {ledger.name}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
            {mergePreviewLoading && (
              <p className="text-xs text-muted-foreground">
                Calculating merge impact…
              </p>
            )}
            {mergePreview && !mergePreviewLoading && (
              <Alert variant="info">
                <AlertTitle>Merge preview</AlertTitle>
                <AlertDescription>
                  Moves {mergePreview.voucherLineCount} voucher line(s) and{" "}
                  {mergePreview.openBillCount} bill allocation(s) from{" "}
                  {mergePreview.mergeName} into {mergePreview.keepName}.
                  Combined opening balance: ₹
                  {mergePreview.combinedOpeningBalance}{" "}
                  {mergePreview.combinedOpeningBalanceType}.
                </AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter>
            <Button
              disabled={isPending}
              onClick={() => {
                setMerging(null);
                setMergeTargetId("");
              }}
              size="sm"
              variant="outline"
            >
              Cancel
            </Button>
            <Button
              disabled={isPending || !mergeTargetId}
              onClick={mergeAccounts}
              size="sm"
              variant="destructive"
            >
              {isPending ? "Merging…" : "Merge accounts"}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <CloseFiscalYearDialog
        isPending={isPending}
        open={closingFyOpen}
        onOpenChange={setClosingFyOpen}
        onConfirm={handleCloseFiscalYear}
      />
    </div>
  );
}

function LedgerGroupTable({
  group,
  canWrite,
  onViewVouchers,
  onEditOpeningBalance,
  onEdit,
  onDelete,
  onMerge,
  onToggleArchive,
}: {
  group: AccountGroupRow;
  canWrite: boolean;
  onViewVouchers: (ledger: LedgerRow) => void;
  onEditOpeningBalance: (ledger: LedgerRow) => void;
  onEdit: (ledger: LedgerRow) => void;
  onDelete: (ledger: LedgerRow) => void;
  onMerge: (ledger: LedgerRow) => void;
  onToggleArchive?: (ledger: LedgerRow) => void;
}) {
  const columns = useMemo<ColumnDef<DataGridFeatures, LedgerRow, unknown>[]>(
    () => {
      const columns: ColumnDef<DataGridFeatures, LedgerRow, unknown>[] = [
        {
          id: "account",
          accessorFn: (ledger) => ledger.name,
          header: "Account",
          cell: ({ row }) => (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => onViewVouchers(row.original)}
                className="justify-start font-medium text-foreground"
              >
                {row.original.name}
              </Button>
              {row.original.scheduleIiiHead && (
                <span className="text-xs text-muted-foreground">
                  {row.original.scheduleIiiHead}
                </span>
              )}
              {row.original.isArchived && (
                <Badge variant="warning-outline">Archived</Badge>
              )}
            </div>
          ),
        },
        {
          id: "code",
          accessorFn: (ledger) => ledger.code ?? "",
          header: "Code",
          cell: ({ row }) => (
            <span className="text-muted-foreground">
              {row.original.code ?? "—"}
            </span>
          ),
        },
        {
          id: "opening-balance",
          accessorFn: (ledger) =>
            `${ledger.openingBalance} ${ledger.openingBalanceType}`,
          header: "Opening balance",
          cell: ({ row }) => (
            <span className="text-muted-foreground tabular-nums">
              {row.original.openingBalance} {row.original.openingBalanceType}
            </span>
          ),
        },
        {
          id: "net-balance",
          accessorFn: (ledger) =>
            `${ledger.netBalance ?? ledger.openingBalance} ${ledger.netBalanceType ?? ledger.openingBalanceType}`,
          header: "Net balance",
          cell: ({ row }) => {
            const amount = row.original.netBalance ?? row.original.openingBalance;
            const side =
              row.original.netBalanceType ?? row.original.openingBalanceType;
            return (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => onViewVouchers(row.original)}
                className="font-medium text-foreground tabular-nums"
              >
                <Money value={amount} alignRight={false} />
                <span className="text-xs text-muted-foreground">{side}</span>
              </Button>
            );
          },
        },
      ];
      columns.push({
        id: "actions",
        accessorFn: () => "",
        header: "Actions",
        meta: {
          headerClassName: "text-end",
          cellClassName: "text-end",
        },
        cell: ({ row }) => {
          const ledger = row.original;
          return (
            <div className="flex justify-end gap-1">
              <Button
                aria-label={`View vouchers for ${ledger.name}`}
                size="sm"
                variant="ghost"
                onClick={() => onViewVouchers(ledger)}
              >
                Vouchers
              </Button>
              {canWrite && !ledger.isParty && (
                <Button
                  aria-label={`Edit opening balance for ${ledger.name}`}
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => onEditOpeningBalance(ledger)}
                >
                  <EditIcon aria-hidden="true" />
                </Button>
              )}
              {canWrite && !ledger.isSystem && !ledger.isPredefined && (
                <>
                  <Button
                    aria-label={`Edit account ${ledger.name}`}
                    size="icon-xs"
                    variant="ghost"
                    onClick={() => onEdit(ledger)}
                  >
                    <EditIcon aria-hidden="true" />
                  </Button>
                  <Button
                    aria-label={`Delete account ${ledger.name}`}
                    size="icon-xs"
                    variant="ghost"
                    onClick={() => onDelete(ledger)}
                  >
                    <TrashIcon aria-hidden="true" />
                  </Button>
                  <Button
                    aria-label={`Merge account ${ledger.name}`}
                    disabled={
                      !group.ledgers.some(
                        (candidate) =>
                          candidate.id !== ledger.id &&
                          !candidate.isSystem &&
                          !candidate.isPredefined,
                      )
                    }
                    size="sm"
                    variant="ghost"
                    onClick={() => onMerge(ledger)}
                  >
                    Merge
                  </Button>
                  {onToggleArchive && !ledger.isParty && (
                    <Button
                      aria-label={
                        ledger.isArchived
                          ? `Restore account ${ledger.name}`
                          : `Archive account ${ledger.name}`
                      }
                      size="sm"
                      variant="ghost"
                      onClick={() => onToggleArchive(ledger)}
                    >
                      {ledger.isArchived ? "Restore" : "Archive"}
                    </Button>
                  )}
                </>
              )}
            </div>
          );
        },
        enableSorting: false,
      });
      return columns;
    },
    [
      canWrite,
      group.ledgers,
      onDelete,
      onEdit,
      onEditOpeningBalance,
      onMerge,
      onToggleArchive,
      onViewVouchers,
    ],
  );
  const table = useTable({
    features: dataGridFeatures,
    data: group.ledgers,
    columns,
    getRowId: (ledger) => ledger.id,
    manualPagination: true,
  });

  return (
    <DataGrid
      table={table}
      recordCount={group.ledgers.length}
    >
      <DataGridContainer>
        <DataGridScrollArea>
          <DataGridTable />
        </DataGridScrollArea>
      </DataGridContainer>
    </DataGrid>
  );
}

function OpeningBalanceDialog({
  isPending,
  ledger,
  open,
  onOpenChange,
  onSave,
}: {
  isPending: boolean;
  ledger: LedgerRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (amount: string, type: "Dr" | "Cr") => void;
}) {
  const [amount, setAmount] = useState(ledger?.openingBalance ?? "0.00");
  const [type, setType] = useState<"Dr" | "Cr">(
    ledger?.openingBalanceType ?? "Dr",
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onOpenChange(false);
      }}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit opening balance</DialogTitle>
          <DialogDescription>
            Set the starting balance for {ledger?.name}. This does not create a
            voucher; the opening-balance check will show any difference.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="opening-balance-amount">Amount</Label>
            <Input
              id="opening-balance-amount"
              inputMode="decimal"
              min="0"
              step="0.01"
              type="number"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Balance type</Label>
            <Select
              items={[
                { value: "Dr", label: "Dr" },
                { value: "Cr", label: "Cr" },
              ]}
              value={type}
              onValueChange={(value) => {
                if (value === "Dr" || value === "Cr") setType(value);
              }}
            >
              <SelectTrigger
                aria-label="Opening balance type"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="Dr">Dr</SelectItem>
                <SelectItem value="Cr">Cr</SelectItem>
              </SelectPopup>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button
            disabled={isPending}
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            disabled={isPending}
            size="sm"
            onClick={() => onSave(amount, type)}
          >
            {isPending ? "Saving…" : "Save opening balance"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function LedgerDialog({
  groups,
  isPending,
  ledger,
  open,
  onOpenChange,
  onSave,
}: {
  groups: AccountGroupRow[];
  isPending: boolean;
  ledger: EditingLedger | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (payload: {
    name: string;
    groupId: string;
    code?: string | null;
    scheduleIiiHead?: string | null;
  }) => void;
}) {
  const [name, setName] = useState(ledger?.name ?? "");
  const [groupId, setGroupId] = useState(
    ledger?.groupId ?? groups[0]?.id ?? "",
  );
  const [code, setCode] = useState(ledger?.code ?? "");
  const [scheduleIiiHead, setScheduleIiiHead] = useState(
    ledger?.scheduleIiiHead ?? "",
  );
  const resolvedGroupId = groupId || groups[0]?.id || "";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onOpenChange(false);
          setName("");
          setGroupId("");
          setCode("");
          setScheduleIiiHead("");
        }
      }}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{ledger ? "Edit account" : "Add account"}</DialogTitle>
          <DialogDescription>
            Choose a name, account group, and optional code or Schedule III head.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="account-name">Account name</Label>
            <Input
              id="account-name"
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            {!ledger && (
              <DuplicateNameWarning entity="account" name={name} />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>Account group</Label>
            <Select
              items={groups.map((group) => ({
                value: group.id,
                label: group.name,
              }))}
              value={resolvedGroupId}
              onValueChange={(value) => setGroupId(value ?? "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {groups.map((group) => (
                  <SelectItem key={group.id} value={group.id}>
                    {group.name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="account-code">Account code (optional)</Label>
              <Input
                id="account-code"
                maxLength={32}
                placeholder="e.g. EXP-RENT"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="account-schedule-iii">
                Schedule III head (optional)
              </Label>
              <Input
                id="account-schedule-iii"
                maxLength={120}
                placeholder="e.g. Other Expenses"
                value={scheduleIiiHead}
                onChange={(event) => setScheduleIiiHead(event.target.value)}
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button
            disabled={isPending}
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            disabled={isPending || !resolvedGroupId || !name.trim()}
            size="sm"
            onClick={() =>
              onSave({
                name,
                groupId: resolvedGroupId,
                code: code.trim() || null,
                scheduleIiiHead: scheduleIiiHead.trim() || null,
              })
            }
          >
            Save account
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function defaultIndianFyRange(): { fromDate: string; toDate: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const startYear = m >= 4 ? y : y - 1;
  const fyEnd = `${startYear + 1}-03-31`;
  const todayIso = now.toISOString().slice(0, 10);
  return {
    fromDate: `${startYear}-04-01`,
    toDate: todayIso < fyEnd ? todayIso : fyEnd,
  };
}

function CloseFiscalYearDialog({
  open,
  isPending,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (input: {
    fromDate: string;
    toDate: string;
    lockPeriod: boolean;
  }) => void;
}) {
  const defaults = useMemo(() => defaultIndianFyRange(), []);
  const [fromDate, setFromDate] = useState(defaults.fromDate);
  const [toDate, setToDate] = useState(defaults.toDate);
  const [lockPeriod, setLockPeriod] = useState(true);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Close fiscal year &amp; carry forward</DialogTitle>
          <DialogDescription>
            Posts a balanced year-end closing journal entry through the
            accounting kernel transferring net Income and Expenses to{" "}
            <strong>Retained Earnings</strong>.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="fy-close-from">FY start date</Label>
              <Input
                id="fy-close-from"
                type="date"
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="fy-close-to">FY end date</Label>
              <Input
                id="fy-close-to"
                type="date"
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <Checkbox
              checked={lockPeriod}
              onCheckedChange={(checked) => setLockPeriod(Boolean(checked))}
            />
            <span>Lock period up to {toDate} after closing</span>
          </label>
        </div>
        <DialogFooter>
          <Button
            disabled={isPending}
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            disabled={isPending || !fromDate || !toDate}
            size="sm"
            onClick={() => onConfirm({ fromDate, toDate, lockPeriod })}
          >
            {isPending ? "Closing FY…" : "Post closing journal"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
