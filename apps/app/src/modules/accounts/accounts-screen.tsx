"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import type { TrialBalanceRow } from "@coridawn/contracts";
import type {
  AccountGroupRow,
  LedgerReclassifyPreview,
  LedgerRow,
  MergePreview,
  MoveGroupPreview,
  OpeningBalanceSummary,
} from "@coridawn/services/accounts";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@coridawn/ui/components/ui/alert-dialog";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { DateField } from "@coridawn/ui/components/ui/date-field";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { FramePanel } from "@coridawn/ui/components/ui/frame";
import {
  BookOpenIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DownloadIcon,
  EditIcon,
  ListTreeIcon,
  LockIcon,
  MoreHorizontalIcon,
  PlusIcon,
  SearchIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "@coridawn/ui/components/ui/menu";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { Switch } from "@coridawn/ui/components/ui/switch";
import type { AnalysisMode } from "@coridawn/services/cpc";
import { DuplicateHint } from "@/components/duplicates/duplicate-hint";
import { useDuplicateCheck } from "@/components/duplicates/use-duplicate-check";
import { useAiFormAutofill } from "@/hooks/use-ai-form-autofill";
import { CpcAnalysisDefaultsSection } from "@/components/patterns/cpc-defaults-fields";
import {
  AccountGroupCombobox,
  natureBadgeVariant,
  natureLabel,
} from "@/components/patterns/account-group-combobox";
import { describeLedgerPickerAvailability } from "@/lib/accounting/ledger-eligibility";
import {
  archiveAccountGroupAction,
  archiveLedgerAction,
  balanceOpeningDifferenceToSuspenseAction,
  closeFiscalYearAction,
  createAccountGroupAction,
  createLedgerAction,
  deleteLedgerAction,
  exportChartOfAccountsCsvAction,
  mergeLedgersAction,
  moveAccountGroupAction,
  previewLedgerReclassificationAction,
  previewMergeLedgersAction,
  previewMoveAccountGroupAction,
  setLedgerOpeningBalanceAction,
  updateAccountGroupAction,
  updateLedgerAction,
} from "@/app/(shell)/accounts/actions";
import { CoaSummaryStrip } from "./coa-summary-strip";
import { CoaTreeTable } from "./coa-tree-table";
import { FlatLedgerGrid } from "./flat-ledger-grid";
import type { CoaRootBucket } from "@coridawn/services/reports/coa-tree";
import { UniversalImportDialog } from "@/components/import/universal-import-dialog";
import {
  LedgerVouchersSheet,
  type LedgerDrillTarget,
} from "./ledger-vouchers-sheet";

type EditingLedger = LedgerRow & { groupId: string };
type NatureFilter = "all" | CoaRootBucket;

function natureDotClass(nature: string): string {
  switch (nature.toLowerCase()) {
    case "asset":
      return "bg-chart-1";
    case "liability":
      return "bg-chart-4";
    case "equity":
      return "bg-primary";
    case "income":
      return "bg-chart-2";
    case "expense":
      return "bg-chart-5";
    default:
      return "bg-muted-foreground";
  }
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

function groupMatchesNatureFilter(
  groupNature: string,
  filter: NatureFilter,
): boolean {
  if (filter === "all") return true;
  const n = groupNature.toLowerCase();
  if (filter === "assets") return n === "asset" || n === "assets";
  if (filter === "liabilities") return n === "liability" || n === "liabilities";
  if (filter === "equity") return n === "equity" || n === "capital";
  if (filter === "income") return n === "income";
  if (filter === "expenses") return n === "expense" || n === "expenses";
  return n === filter;
}

export function AccountsScreen({
  groups,
  canWrite,
  canAdjustSuspense,
  openingBalanceSummary,
  trialBalanceRows,
}: {
  groups: AccountGroupRow[];
  canWrite: boolean;
  canAdjustSuspense: boolean;
  openingBalanceSummary: OpeningBalanceSummary;
  trialBalanceRows?: TrialBalanceRow[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Filters & navigation state
  const [natureFilter, setNatureFilter] = useState<NatureFilter>("all");
  const [kindFilter, setKindFilter] = useState<
    "all" | "general" | "customer" | "supplier"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [treeSearch, setTreeSearch] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [includeSubgroups, setIncludeSubgroups] = useState(true);
  const [viewMode, setViewMode] = useState<"grouped" | "flat" | "tree">(
    "grouped",
  );
  const [showArchived, setShowArchived] = useState(false);
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<Set<string>>(
    () => new Set(),
  );

  // Dialog & action state
  const [error, setError] = useState<string | null>(null);
  const [addChooserOpen, setAddChooserOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<EditingLedger | null>(null);
  const [movingLedger, setMovingLedger] = useState<EditingLedger | null>(null);
  const [openingBalanceEditing, setOpeningBalanceEditing] =
    useState<LedgerRow | null>(null);
  const [deleting, setDeleting] = useState<LedgerRow | null>(null);
  const [merging, setMerging] = useState<LedgerRow | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergePreview, setMergePreview] = useState<MergePreview | null>(null);
  const [mergePreviewLoading, setMergePreviewLoading] = useState(false);
  const [confirmingSuspense, setConfirmingSuspense] = useState(false);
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

  // Safe ledger reclassification confirmation state
  const [reclassifyDialog, setReclassifyDialog] = useState<{
    preview: LedgerReclassifyPreview;
    pendingPayload: {
      id: string;
      name: string;
      groupId: string;
      code?: string | null;
      scheduleIiiHead?: string | null;
      costCentreModeOverride?: AnalysisMode | null;
      profitCentreModeOverride?: AnalysisMode | null;
      defaultCostCentreId?: string | null;
      defaultProfitCentreId?: string | null;
    };
  } | null>(null);

  // Group CRUD & Move preview state
  const [addingGroupParentId, setAddingGroupParentId] = useState<string | null>(
    null,
  );
  const [editingGroup, setEditingGroup] = useState<AccountGroupRow | null>(
    null,
  );
  const [movingGroupSource, setMovingGroupSource] =
    useState<AccountGroupRow | null>(null);
  const [moveTargetParentId, setMoveTargetParentId] = useState<string>("");
  const [moveGroupPreview, setMoveGroupPreview] =
    useState<MoveGroupPreview | null>(null);
  const [moveGroupPreviewLoading, setMoveGroupPreviewLoading] = useState(false);
  const [draggedGroupId, setDraggedGroupId] = useState<string | null>(null);

  const activeGroups = useMemo(
    () => groups.filter((g) => showArchived || !g.archivedAt),
    [groups, showArchived],
  );

  const groupById = useMemo(
    () => new Map(activeGroups.map((g) => [g.id, g])),
    [activeGroups],
  );

  const archivedCount = useMemo(
    () =>
      groups.reduce(
        (sum, g) => sum + g.ledgers.filter((l) => Boolean(l.isArchived)).length,
        0,
      ),
    [groups],
  );

  const totalLedgerCount = useMemo(
    () =>
      activeGroups.reduce(
        (sum, g) =>
          sum + g.ledgers.filter((l) => showArchived || !l.isArchived).length,
        0,
      ),
    [activeGroups, showArchived],
  );

  // Rolled-up stats per group (count & signed Dr-Cr balance including subtree)
  const rollupByGroup = useMemo(() => {
    const childrenMap = new Map<string, AccountGroupRow[]>();
    for (const g of activeGroups) {
      const p =
        g.parentId && groupById.has(g.parentId) ? g.parentId : "__root__";
      const arr = childrenMap.get(p) ?? [];
      arr.push(g);
      childrenMap.set(p, arr);
    }

    const stats = new Map<
      string,
      { ledgerCount: number; signedDr: Decimal; subtreeIds: Set<string> }
    >();

    const compute = (
      grp: AccountGroupRow,
    ): {
      ledgerCount: number;
      signedDr: Decimal;
      subtreeIds: Set<string>;
    } => {
      const existing = stats.get(grp.id);
      if (existing) return existing;

      let ledgerCount = 0;
      let signedDr = new Decimal(0);
      const subtreeIds = new Set<string>([grp.id]);

      for (const l of grp.ledgers) {
        if (!showArchived && l.isArchived) continue;
        ledgerCount += 1;
        const val = new Decimal(l.netBalance ?? l.openingBalance ?? "0");
        const side = l.netBalanceType ?? l.openingBalanceType;
        signedDr = signedDr.plus(side === "Cr" ? val.neg() : val);
      }

      for (const child of childrenMap.get(grp.id) ?? []) {
        const sub = compute(child);
        ledgerCount += sub.ledgerCount;
        signedDr = signedDr.plus(sub.signedDr);
        for (const id of sub.subtreeIds) subtreeIds.add(id);
      }

      const res = { ledgerCount, signedDr, subtreeIds };
      stats.set(grp.id, res);
      return res;
    };

    for (const g of activeGroups) compute(g);
    return { childrenMap, stats };
  }, [activeGroups, groupById, showArchived]);

  // Visible tree rows on the left pane (auto-expands when searching tree)
  const visibleTreeNodes = useMemo(() => {
    const tq = treeSearch.trim().toLowerCase();
    const natureGroups = activeGroups.filter((g) =>
      groupMatchesNatureFilter(g.nature, natureFilter),
    );
    const matchingIds = new Set<string>();
    if (tq) {
      for (const g of natureGroups) {
        if (
          g.name.toLowerCase().includes(tq) ||
          g.path.toLowerCase().includes(tq)
        ) {
          let cur: AccountGroupRow | undefined = g;
          const seen = new Set<string>();
          while (cur && !seen.has(cur.id)) {
            seen.add(cur.id);
            matchingIds.add(cur.id);
            cur = cur.parentId ? groupById.get(cur.parentId) : undefined;
          }
        }
      }
    }

    const out: Array<{
      group: AccountGroupRow;
      depth: number;
      hasChildren: boolean;
      isExpanded: boolean;
    }> = [];

    const walk = (parentKey: string, depth: number) => {
      const list = rollupByGroup.childrenMap.get(parentKey) ?? [];
      for (const g of list) {
        if (!groupMatchesNatureFilter(g.nature, natureFilter)) continue;
        if (tq && !matchingIds.has(g.id)) continue;

        const kids = (rollupByGroup.childrenMap.get(g.id) ?? []).filter((k) =>
          groupMatchesNatureFilter(k.nature, natureFilter),
        );
        const hasChildren = kids.length > 0;
        const isExpanded = tq ? true : !collapsedGroupIds.has(g.id);
        out.push({ group: g, depth, hasChildren, isExpanded });
        if (hasChildren && isExpanded) {
          walk(g.id, depth + 1);
        }
      }
    };

    walk("__root__", 0);
    return out;
  }, [
    activeGroups,
    collapsedGroupIds,
    groupById,
    natureFilter,
    rollupByGroup,
    treeSearch,
  ]);

  // Groups/ledgers displayed on the right pane
  const rightPaneGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const selectedStats = selectedGroupId
      ? rollupByGroup.stats.get(selectedGroupId)
      : undefined;

    return activeGroups
      .filter((g) => {
        if (!groupMatchesNatureFilter(g.nature, natureFilter)) return false;
        if (selectedGroupId) {
          if (includeSubgroups) {
            return (
              selectedStats?.subtreeIds.has(g.id) ?? g.id === selectedGroupId
            );
          }
          return g.id === selectedGroupId;
        }
        return true;
      })
      .map((g) => {
        const visibleLedgers = g.ledgers.filter((l) => {
          if (!showArchived && l.isArchived) return false;
          if (
            kindFilter !== "all" &&
            (l.ledgerKind ?? "general") !== kindFilter
          ) {
            return false;
          }
          return true;
        });
        if (!q) return { ...g, ledgers: visibleLedgers };
        const grpMatch =
          g.name.toLowerCase().includes(q) || g.path.toLowerCase().includes(q);
        const matched = visibleLedgers.filter(
          (l) =>
            l.name.toLowerCase().includes(q) ||
            (l.code ?? "").toLowerCase().includes(q) ||
            (l.scheduleIiiHead ?? "").toLowerCase().includes(q),
        );
        return { ...g, ledgers: grpMatch ? visibleLedgers : matched };
      });
  }, [
    activeGroups,
    includeSubgroups,
    kindFilter,
    natureFilter,
    rollupByGroup.stats,
    searchQuery,
    selectedGroupId,
    showArchived,
  ]);

  const selectedGroup = selectedGroupId
    ? (groupById.get(selectedGroupId) ?? null)
    : null;
  const selectedRollup = selectedGroupId
    ? rollupByGroup.stats.get(selectedGroupId)
    : undefined;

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

  useEffect(() => {
    if (!movingGroupSource || !moveTargetParentId) {
      setMoveGroupPreview(null);
      return;
    }
    let cancelled = false;
    setMoveGroupPreviewLoading(true);
    void previewMoveAccountGroupAction({
      groupId: movingGroupSource.id,
      newParentId: moveTargetParentId,
    }).then((res) => {
      if (cancelled) return;
      setMoveGroupPreviewLoading(false);
      setMoveGroupPreview(res.ok ? res.data : null);
    });
    return () => {
      cancelled = true;
    };
  }, [movingGroupSource, moveTargetParentId]);

  const groupForLedger = useMemo(
    () =>
      new Map(
        groups.flatMap((group) =>
          group.ledgers.map((ledger) => [ledger.id, group.id] as const),
        ),
      ),
    [groups],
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
    billWiseEnabled?: boolean;
    openingBalance?: string;
    openingBalanceType?: "Dr" | "Cr";
    asOfDate?: string | null;
    costCentreModeOverride?: AnalysisMode | null;
    profitCentreModeOverride?: AnalysisMode | null;
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
    acknowledgeSimilar?: boolean;
    acknowledgedMatchIds?: string[];
  }) {
    setError(null);
    const target = editing ?? movingLedger;
    if (!target) {
      startTransition(async () => {
        const res = await createLedgerAction(payload);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setAdding(false);
        router.refresh();
      });
      return;
    }

    if (payload.groupId !== target.groupId) {
      startTransition(async () => {
        const previewRes = await previewLedgerReclassificationAction({
          ledgerId: target.id,
          targetGroupId: payload.groupId,
        });
        if (!previewRes.ok) {
          setError(previewRes.error);
          return;
        }
        const preview = previewRes.data;
        if (!preview.allowed) {
          setError(
            preview.blockedReason ??
              "This ledger cannot be moved to the selected group.",
          );
          return;
        }
        if (preview.requiresConfirmation) {
          setReclassifyDialog({
            preview,
            pendingPayload: { id: target.id, ...payload },
          });
          return;
        }
        const res = await updateLedgerAction({
          id: target.id,
          ...payload,
          confirmReclassify: true,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setEditing(null);
        setMovingLedger(null);
        router.refresh();
      });
      return;
    }

    startTransition(async () => {
      const res = await updateLedgerAction({ id: target.id, ...payload });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setEditing(null);
      setMovingLedger(null);
      router.refresh();
    });
  }

  function confirmReclassification() {
    if (!reclassifyDialog) return;
    setError(null);
    startTransition(async () => {
      const res = await updateLedgerAction({
        ...reclassifyDialog.pendingPayload,
        confirmReclassify: true,
      });
      if (!res.ok) {
        setError(res.error);
        setReclassifyDialog(null);
        return;
      }
      setReclassifyDialog(null);
      setEditing(null);
      setMovingLedger(null);
      router.refresh();
    });
  }

  function confirmMoveGroup() {
    if (!movingGroupSource || !moveTargetParentId) return;
    setError(null);
    startTransition(async () => {
      const res = await moveAccountGroupAction({
        groupId: movingGroupSource.id,
        newParentId: moveTargetParentId,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMovingGroupSource(null);
      setMoveTargetParentId("");
      setMoveGroupPreview(null);
      router.refresh();
    });
  }

  function handleArchiveGroup(grp: AccountGroupRow) {
    setError(null);
    startTransition(async () => {
      const res = await archiveAccountGroupAction({
        groupId: grp.id,
        archive: !grp.archivedAt,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (selectedGroupId === grp.id) setSelectedGroupId(null);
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
    <div className="flex flex-col gap-6">
      {/* Opening Balance Trial Parity Card */}
      <section
        aria-labelledby="opening-balance-heading"
        className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4"
        data-testid="opening-balance-summary"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-sm font-semibold" id="opening-balance-heading">
              Opening balance check
            </h2>
            <p className="text-xs text-muted-foreground">
              Compare all ledger opening debits and credits. Customer and
              supplier opening balances are managed on Parties.
            </p>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums">
            <span>Debit total: ₹{openingBalanceSummary.debitTotal}</span>
            <span>Credit total: ₹{openingBalanceSummary.creditTotal}</span>
          </div>
        </div>
        {openingBalanceSummary.isBalanced ? (
          <p
            className="text-xs text-muted-foreground"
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
            <p className="text-sm tabular-nums">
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

      {/* Clickable 4-Bucket Summary Strip */}
      <CoaSummaryStrip
        groups={activeGroups}
        trialBalanceRows={trialBalanceRows}
        activeNature={natureFilter}
        onSelectNature={setNatureFilter}
      />

      {/* Global Action Header & Accurate Separate Counts */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          className="text-sm font-medium text-foreground tabular-nums"
          data-testid="account-group-count"
        >
          {activeGroups.length} {activeGroups.length === 1 ? "group" : "groups"}{" "}
          · {totalLedgerCount} {totalLedgerCount === 1 ? "ledger" : "ledgers"}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <>
              <UniversalImportDialog
                entityType="account_groups"
                triggerLabel="Import groups"
                onSuccess={() => router.refresh()}
              />
              <UniversalImportDialog
                entityType="ledgers"
                triggerLabel="Import ledgers"
                onSuccess={() => router.refresh()}
              />
              <UniversalImportDialog
                entityType="opening_balances"
                triggerLabel="Import balances"
                onSuccess={() => router.refresh()}
              />
            </>
          )}
          <Button
            disabled={isPending}
            size="sm"
            variant="secondary"
            onClick={handleExportCsv}
          >
            <DownloadIcon aria-hidden="true" className="size-3.5" />
            Export CSV
          </Button>
          {canWrite && (
            <Button
              disabled={isPending}
              size="sm"
              variant="secondary"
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
              variant="secondary"
              onClick={() => {
                setError(null);
                setAddingGroupParentId(
                  selectedGroupId ?? activeGroups[0]?.id ?? "",
                );
              }}
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
              Add group
            </Button>
          )}
          {canWrite && (
            <Button
              size="sm"
              data-testid="add-account-btn"
              onClick={() => {
                setError(null);
                setAddChooserOpen(true);
              }}
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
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

      {error && (
        <Alert variant="error" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Two-Pane Chart of Accounts Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[310px_minmax(0,1fr)] items-start">
        {/* Left Pane: Hierarchical Group Tree */}
        <FramePanel className="flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Account groups
            </span>
            {selectedGroupId && (
              <Button
                type="button"
                variant="tertiary"
                size="sm"
                onClick={() => setSelectedGroupId(null)}
              >
                Show all
              </Button>
            )}
          </div>

          <div className="border-b border-border px-3 py-2">
            <div className="relative">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                aria-label="Search account groups"
                placeholder="Filter groups…"
                size="sm"
                value={treeSearch}
                onChange={(e) => setTreeSearch(e.target.value)}
                className="pl-8"
              />
            </div>
          </div>

          <div
            role="tree"
            aria-label="Account group hierarchy"
            className="max-h-160 overflow-y-auto p-1.5 flex flex-col gap-0.5"
          >
            {visibleTreeNodes.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                <p className="text-xs text-muted-foreground">
                  No groups match the current filter.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setTreeSearch("");
                    setNatureFilter("all");
                  }}
                >
                  Clear filters
                </Button>
              </div>
            ) : (
              visibleTreeNodes.map(
                ({ group, depth, hasChildren, isExpanded }) => {
                  const stats = rollupByGroup.stats.get(group.id);
                  const isSelected = selectedGroupId === group.id;
                  const bal = stats?.signedDr ?? new Decimal(0);
                  const count = stats?.ledgerCount ?? 0;

                  return (
                    <div
                      key={group.id}
                      role="treeitem"
                      aria-selected={isSelected}
                      aria-expanded={hasChildren ? isExpanded : undefined}
                      draggable={canWrite && !group.isPredefined}
                      onDragStart={() => setDraggedGroupId(group.id)}
                      onDragEnd={() => setDraggedGroupId(null)}
                      onDragOver={(e) => {
                        if (draggedGroupId && draggedGroupId !== group.id) {
                          e.preventDefault();
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (!draggedGroupId || draggedGroupId === group.id)
                          return;
                        const src = groupById.get(draggedGroupId);
                        if (src) {
                          setError(null);
                          setMovingGroupSource(src);
                          setMoveTargetParentId(group.id);
                        }
                        setDraggedGroupId(null);
                      }}
                      style={{ paddingLeft: `${depth * 14 + 6}px` }}
                      className={`group flex items-center justify-between gap-1.5 rounded-lg pr-1.5 py-1.5 text-xs transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-primary/10 text-foreground font-medium"
                          : "text-foreground hover:bg-muted/70"
                      }`}
                      onClick={() =>
                        setSelectedGroupId((prev) =>
                          prev === group.id ? null : group.id,
                        )
                      }
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        {depth > 0 && (
                          <span
                            aria-hidden="true"
                            className="h-4 w-px bg-border/80 shrink-0"
                          />
                        )}
                        {hasChildren ? (
                          <Button
                            type="button"
                            variant="tertiary"
                            size="icon"
                            aria-label={
                              isExpanded
                                ? `Collapse ${group.name}`
                                : `Expand ${group.name}`
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              setCollapsedGroupIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(group.id)) next.delete(group.id);
                                else next.add(group.id);
                                return next;
                              });
                            }}
                            className="size-4 shrink-0 text-muted-foreground hover:bg-background"
                          >
                            {isExpanded ? (
                              <ChevronDownIcon className="size-3.5" />
                            ) : (
                              <ChevronRightIcon className="size-3.5" />
                            )}
                          </Button>
                        ) : (
                          <span className="size-4 shrink-0" />
                        )}
                        <span
                          aria-hidden="true"
                          className={`size-2 shrink-0 rounded-full ${natureDotClass(group.nature)}`}
                        />
                        <span className="truncate">{group.name}</span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {count}
                        </span>
                        {!bal.isZero() && (
                          <span className="hidden sm:inline text-xs text-muted-foreground tabular-nums">
                            <Money
                              value={bal.abs().toFixed(2)}
                              alignRight={false}
                            />
                          </span>
                        )}
                        {canWrite && (
                          <div
                            className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-colors"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Menu>
                              <MenuTrigger
                                render={
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="tertiary"
                                    aria-label={`Actions for ${group.name}`}
                                  >
                                    <MoreHorizontalIcon className="size-3.5" />
                                  </Button>
                                }
                              />
                              <MenuPopup align="end" className="w-44">
                                <MenuItem
                                  onClick={() =>
                                    setAddingGroupParentId(group.id)
                                  }
                                >
                                  <PlusIcon
                                    aria-hidden="true"
                                    className="size-3.5"
                                  />
                                  Add sub-group
                                </MenuItem>
                                {!group.isPredefined && (
                                  <>
                                    <MenuItem
                                      onClick={() => setEditingGroup(group)}
                                    >
                                      <EditIcon
                                        aria-hidden="true"
                                        className="size-3.5"
                                      />
                                      Edit group
                                    </MenuItem>
                                    <MenuItem
                                      onClick={() => {
                                        setMovingGroupSource(group);
                                        setMoveTargetParentId(
                                          group.parentId ?? "",
                                        );
                                      }}
                                    >
                                      <ListTreeIcon
                                        aria-hidden="true"
                                        className="size-3.5"
                                      />
                                      Move group
                                    </MenuItem>
                                    <MenuSeparator />
                                    <MenuItem
                                      onClick={() => handleArchiveGroup(group)}
                                    >
                                      {group.archivedAt
                                        ? "Restore group"
                                        : "Archive group"}
                                    </MenuItem>
                                  </>
                                )}
                              </MenuPopup>
                            </Menu>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                },
              )
            )}
          </div>
        </FramePanel>

        {/* Right Pane: Breadcrumb Header, Filters, Grouped / Flat Ledger Grid */}
        <div className="flex flex-col gap-4 min-w-0">
          {/* Breadcrumb & Rolled-up Group Summary */}
          <FramePanel className="flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-foreground truncate">
                    {selectedGroup ? selectedGroup.path : "All account groups"}
                  </h3>
                  {selectedGroup && (
                    <Badge
                      variant={natureBadgeVariant(selectedGroup.nature)}
                      size="xs"
                    >
                      {natureLabel(selectedGroup.nature)}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {selectedGroup
                    ? `${selectedRollup?.ledgerCount ?? 0} ledgers · Rolled-up balance ₹${(selectedRollup?.signedDr ?? new Decimal(0)).abs().toFixed(2)} ${(selectedRollup?.signedDr ?? new Decimal(0)).isNegative() ? "Cr" : "Dr"}`
                    : "Select any group on the left to narrow ledgers and see rolled-up group totals."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                  <Switch
                    aria-label="Include sub-groups"
                    checked={includeSubgroups}
                    onCheckedChange={(checked) =>
                      setIncludeSubgroups(Boolean(checked))
                    }
                  />
                  <span>Include sub-groups</span>
                </label>

                <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={viewMode === "grouped" ? "secondary" : "tertiary"}
                    onClick={() => setViewMode("grouped")}
                  >
                    <ListTreeIcon aria-hidden="true" className="size-3.5" />
                    Grouped
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={viewMode === "flat" ? "secondary" : "tertiary"}
                    onClick={() => setViewMode("flat")}
                  >
                    <BookOpenIcon aria-hidden="true" className="size-3.5" />
                    Flat
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={viewMode === "tree" ? "secondary" : "tertiary"}
                    onClick={() => setViewMode("tree")}
                  >
                    <ListTreeIcon aria-hidden="true" className="size-3.5" />
                    Tree report
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative w-full sm:w-64">
                <SearchIcon
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  aria-label="Search accounts or codes"
                  placeholder="Search ledgers or codes…"
                  size="sm"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8"
                />
              </div>

              <div
                className="flex flex-wrap items-center gap-1"
                role="group"
                aria-label="Filter by account type"
              >
                {(
                  [
                    { id: "all", label: "All types" },
                    { id: "general", label: "Ledger" },
                    { id: "customer", label: "Customer" },
                    { id: "supplier", label: "Supplier" },
                  ] as const
                ).map((opt) => (
                  <Button
                    key={opt.id}
                    type="button"
                    size="sm"
                    variant={kindFilter === opt.id ? "secondary" : "tertiary"}
                    onClick={() => setKindFilter(opt.id)}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>

              <Button
                type="button"
                size="sm"
                variant={showArchived ? "secondary" : "secondary"}
                onClick={() => setShowArchived((prev) => !prev)}
              >
                {showArchived
                  ? `Hide archived (${archivedCount})`
                  : `Show archived (${archivedCount})`}
              </Button>
            </div>
          </FramePanel>

          {viewMode === "tree" ? (
            <CoaTreeTable
              groups={activeGroups}
              activeNature={natureFilter}
              onSelectNature={setNatureFilter}
              showPeriodColumns={false}
            />
          ) : (
            <FlatLedgerGrid
              groups={rightPaneGroups}
              allGroups={groups}
              viewMode={viewMode}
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
              onMoveToGroup={(ledger, groupId) => {
                setError(null);
                setMovingLedger({ ...ledger, groupId });
              }}
              onDelete={(ledger) => {
                setError(null);
                setDeleting(ledger);
              }}
              onToggleArchive={canWrite ? toggleArchive : undefined}
              onMerge={(ledger, groupId) => {
                const group = groups.find(
                  (candidate) => candidate.id === groupId,
                );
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
              onCreateAccount={canWrite ? () => setAdding(true) : undefined}
            />
          )}
        </div>
      </div>

      <LedgerVouchersSheet
        target={drillTarget}
        onOpenChange={(open) => {
          if (!open) setDrillTarget(null);
        }}
      />

      {/* 3-Card Add Account Chooser Dialog (v11 Phase 2) */}
      <Dialog open={addChooserOpen} onOpenChange={setAddChooserOpen}>
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>What would you like to add?</DialogTitle>
            <DialogDescription>
              Keep your Chart of Accounts clean by choosing the right account
              type. Customers and Suppliers get GSTIN, credit terms, and
              bill-wise tracking automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 py-3 sm:grid-cols-3">
            <Button
              type="button"
              variant="secondary"
              className="h-auto flex-col items-start gap-1.5 p-3.5 text-left"
              onClick={() => {
                setAddChooserOpen(false);
                setAdding(true);
              }}
            >
              <span className="text-sm font-semibold text-foreground">
                Ledger account
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                Bank, expense, income, capital, loan, or asset ledger.
              </span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="h-auto flex-col items-start gap-1.5 p-3.5 text-left"
              render={<Link href="/customers?new=1" />}
            >
              <span className="text-sm font-semibold text-foreground">
                Customer
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                Sundry Debtor with GSTIN, credit days, and sales receivables.
              </span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="h-auto flex-col items-start gap-1.5 p-3.5 text-left"
              render={<Link href="/suppliers?new=1" />}
            >
              <span className="text-sm font-semibold text-foreground">
                Supplier
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                Sundry Creditor with GSTIN, payment terms, and PO/GRN bills.
              </span>
            </Button>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => setAddChooserOpen(false)}
            >
              Cancel
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Add / Edit / Move Ledger Dialog */}
      <LedgerDialog
        key={
          editing?.id ??
          movingLedger?.id ??
          (adding ? `new-${selectedGroupId ?? "none"}` : "ledger-dialog-closed")
        }
        groups={activeGroups}
        isPending={isPending}
        ledger={editing ?? movingLedger}
        prefilledGroupId={selectedGroupId ?? ""}
        moveOnly={Boolean(movingLedger && !editing)}
        onOpenChange={(open) => {
          if (!open) {
            setAdding(false);
            setEditing(null);
            setMovingLedger(null);
          }
        }}
        onSave={saveLedger}
        open={adding || Boolean(editing) || Boolean(movingLedger)}
      />

      {/* Safe Ledger Reclassification Confirmation */}
      <AlertDialog
        open={Boolean(reclassifyDialog)}
        onOpenChange={(open) => {
          if (!open && !isPending) setReclassifyDialog(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm ledger reclassification</AlertDialogTitle>
            <AlertDialogDescription>
              {reclassifyDialog && (
                <>
                  Moving <strong>{reclassifyDialog.preview.ledgerName}</strong>{" "}
                  from <strong>{reclassifyDialog.preview.fromGroupPath}</strong>{" "}
                  ({reclassifyDialog.preview.beforeStatement}) to{" "}
                  <strong>{reclassifyDialog.preview.toGroupPath}</strong> (
                  {reclassifyDialog.preview.afterStatement}). Current net
                  balance: ₹{reclassifyDialog.preview.netBalance}{" "}
                  {reclassifyDialog.preview.netBalanceType}.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isPending}
              onClick={() => setReclassifyDialog(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={confirmReclassification}
              loading={isPending}
            >
              Confirm move
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>

      {/* Group Add / Edit Dialog */}
      <GroupDialog
        key={
          editingGroup?.id ??
          (addingGroupParentId !== null
            ? `add-${addingGroupParentId}`
            : "group-dialog-closed")
        }
        groups={activeGroups}
        group={editingGroup}
        defaultParentId={addingGroupParentId ?? ""}
        open={Boolean(editingGroup) || addingGroupParentId !== null}
        isPending={isPending}
        onOpenChange={(open) => {
          if (!open) {
            setEditingGroup(null);
            setAddingGroupParentId(null);
          }
        }}
        onSave={(payload) => {
          setError(null);
          startTransition(async () => {
            const res = editingGroup
              ? await updateAccountGroupAction({
                  id: editingGroup.id,
                  name: payload.name,
                  code: payload.code,
                  scheduleIiiHead: payload.scheduleIiiHead,
                  costCentreMode: payload.costCentreMode,
                  profitCentreMode: payload.profitCentreMode,
                  defaultCostCentreId: payload.defaultCostCentreId,
                  defaultProfitCentreId: payload.defaultProfitCentreId,
                })
              : await createAccountGroupAction(payload);
            if (!res.ok) {
              setError(res.error);
              return;
            }
            setEditingGroup(null);
            setAddingGroupParentId(null);
            router.refresh();
          });
        }}
      />

      {/* Group Move Preview Dialog */}
      <Dialog
        open={Boolean(movingGroupSource)}
        onOpenChange={(open) => {
          if (!open) {
            setMovingGroupSource(null);
            setMoveTargetParentId("");
            setMoveGroupPreview(null);
          }
        }}
      >
        <DialogPopup className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Move account group</DialogTitle>
            <DialogDescription>
              Choose a destination parent group of the same nature for{" "}
              <strong>{movingGroupSource?.name}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 p-6 pt-2">
            <div className="flex flex-col gap-1.5">
              <Label>Target parent group</Label>
              <AccountGroupCombobox
                groups={activeGroups}
                value={moveTargetParentId}
                excludedGroupIds={
                  movingGroupSource
                    ? [
                        ...(rollupByGroup.stats.get(movingGroupSource.id)
                          ?.subtreeIds ?? [movingGroupSource.id]),
                      ]
                    : []
                }
                allowCreateGroup={false}
                onValueChange={(id) => setMoveTargetParentId(id)}
              />
            </div>

            {moveGroupPreviewLoading && (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            )}

            {moveGroupPreview && !moveGroupPreviewLoading && (
              <Alert variant={moveGroupPreview.allowed ? "info" : "error"}>
                <AlertTitle>
                  {moveGroupPreview.allowed
                    ? "Move impact preview"
                    : "Move blocked"}
                </AlertTitle>
                <AlertDescription>
                  {moveGroupPreview.allowed
                    ? `${moveGroupPreview.ledgerCount} ${moveGroupPreview.ledgerCount === 1 ? "ledger" : "ledgers"} and ₹${moveGroupPreview.balanceAmount} ${moveGroupPreview.balanceType} will move from "${moveGroupPreview.fromParentName ?? "Primary"}" to "${moveGroupPreview.toParentName}".`
                    : moveGroupPreview.blockedReason}
                </AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isPending}
              onClick={() => setMovingGroupSource(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isPending || !moveGroupPreview?.allowed}
              onClick={confirmMoveGroup}
              loading={isPending}
            >
              Confirm move
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <OpeningBalanceDialog
        key={openingBalanceEditing?.id ?? "opening-balance-dialog-closed"}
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
              Creates or updates an <strong>Opening Balance Suspense</strong>{" "}
              ledger in Suspense A/c for ₹
              {openingBalanceSummary.differenceAmount}{" "}
              {openingBalanceSummary.differenceType === "Dr" ? "Cr" : "Dr"} to
              offset the ₹{openingBalanceSummary.differenceAmount}{" "}
              {openingBalanceSummary.differenceType} difference.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              disabled={isPending}
              size="sm"
              variant="secondary"
              onClick={() => setConfirmingSuspense(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={isPending || openingBalanceSummary.isBalanced}
              size="sm"
              onClick={applySuspenseAdjustment}
              loading={isPending}
            >
              Record to suspense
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
              variant="secondary"
              onClick={() => setDeleting(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={isPending}
              size="sm"
              variant="primary" tone="critical"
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
              Entries, opening balances, and linked rules from{" "}
              <strong>{merging?.name}</strong> will move into the kept account.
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
            {mergePreviewLoading && <Skeleton className="h-12 w-full" />}
            {mergePreview && !mergePreviewLoading && (
              <Alert variant="info">
                <AlertTitle>Merge preview</AlertTitle>
                <AlertDescription>
                  Moves {mergePreview.voucherLineCount} voucher line(s) and{" "}
                  {mergePreview.openBillCount} bill allocation(s). Combined
                  opening balance: ₹{mergePreview.combinedOpeningBalance}{" "}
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
              variant="secondary"
            >
              Cancel
            </Button>
            <Button
              disabled={isPending || !mergeTargetId}
              onClick={mergeAccounts}
              size="sm"
              variant="primary" tone="critical"
              loading={isPending}
            >
              Merge accounts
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

function GroupDialog({
  groups,
  group,
  defaultParentId,
  open,
  isPending,
  onOpenChange,
  onSave,
}: {
  groups: AccountGroupRow[];
  group: AccountGroupRow | null;
  defaultParentId: string;
  open: boolean;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (payload: {
    name: string;
    parentId: string;
    nature?: string;
    code?: string | null;
    scheduleIiiHead?: string | null;
    costCentreMode?: AnalysisMode;
    profitCentreMode?: AnalysisMode;
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
    acknowledgeSimilar?: boolean;
    acknowledgedMatchIds?: string[];
  }) => void;
}) {
  const [name, setName] = useState(group?.name ?? "");
  const [parentId, setParentId] = useState(
    group?.parentId ?? defaultParentId ?? "",
  );
  const [code, setCode] = useState(group?.code ?? "");
  const [scheduleIiiHead, setScheduleIiiHead] = useState(
    group?.scheduleIiiHead ?? "",
  );
  const [costCentreMode, setCostCentreMode] = useState<AnalysisMode>(
    group?.costCentreMode ?? "none",
  );
  const [profitCentreMode, setProfitCentreMode] = useState<AnalysisMode>(
    group?.profitCentreMode ?? "none",
  );
  const [defaultCostCentreId, setDefaultCostCentreId] = useState<string | null>(
    group?.defaultCostCentreId ?? null,
  );
  const [defaultProfitCentreId, setDefaultProfitCentreId] = useState<
    string | null
  >(group?.defaultProfitCentreId ?? null);

  const selectedParent = groups.find((g) => g.id === parentId) ?? null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {group ? "Edit account group" : "Add account group"}
          </DialogTitle>
          <DialogDescription>
            {group
              ? "Update this group's name, code, or Schedule III mapping."
              : "Sub-groups always inherit accounting nature from their parent group."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="group-name">Group name</Label>
            <Input
              id="group-name"
              maxLength={120}
              placeholder="e.g. Export Receivables"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          {!group && (
            <div className="flex flex-col gap-1.5">
              <Label>Parent group</Label>
              <AccountGroupCombobox
                groups={groups}
                value={parentId}
                allowCreateGroup={false}
                placeholder="Choose parent group…"
                onValueChange={(id) => setParentId(id)}
              />
              {selectedParent && (
                <p className="text-xs text-muted-foreground">
                  Inherited nature:{" "}
                  <strong className="text-foreground">
                    {natureLabel(selectedParent.nature)}
                  </strong>
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="group-code">Code (optional)</Label>
              <Input
                id="group-code"
                maxLength={32}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="group-schedule-iii">
                Schedule III head (optional)
              </Label>
              <Input
                id="group-schedule-iii"
                maxLength={120}
                value={scheduleIiiHead}
                onChange={(e) => setScheduleIiiHead(e.target.value)}
              />
            </div>
          </div>

          {group && (
            <CpcAnalysisDefaultsSection
              showModes
              allowInheritMode={false}
              costCentreMode={costCentreMode}
              profitCentreMode={profitCentreMode}
              onCostCentreModeChange={(m) => setCostCentreMode(m ?? "none")}
              onProfitCentreModeChange={(m) => setProfitCentreMode(m ?? "none")}
              defaultCostCentreId={defaultCostCentreId}
              defaultProfitCentreId={defaultProfitCentreId}
              onDefaultCostCentreChange={setDefaultCostCentreId}
              onDefaultProfitCentreChange={setDefaultProfitCentreId}
              helperText="Ledgers in this group inherit these rules and defaults unless overridden."
            />
          )}
        </div>
        <DialogFooter>
          <Button
            type="button"
            disabled={isPending}
            size="sm"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={isPending || !name.trim() || (!group && !parentId)}
            size="sm"
            onClick={() =>
              onSave({
                name: name.trim(),
                parentId,
                nature: selectedParent?.nature,
                code: code.trim() || null,
                scheduleIiiHead: scheduleIiiHead.trim() || null,
                ...(group
                  ? {
                      costCentreMode,
                      profitCentreMode,
                      defaultCostCentreId,
                      defaultProfitCentreId,
                    }
                  : {}),
              })
            }
            loading={isPending}
          >
            Save group
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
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
            Set the starting balance for {ledger?.name}. Opening balance changes
            reflect immediately in the Opening balance check.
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
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            disabled={isPending}
            size="sm"
            onClick={() => onSave(amount, type)}
            loading={isPending}
          >
            Save opening balance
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
  prefilledGroupId,
  moveOnly = false,
  open,
  onOpenChange,
  onSave,
}: {
  groups: AccountGroupRow[];
  isPending: boolean;
  ledger: EditingLedger | null;
  prefilledGroupId?: string;
  moveOnly?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (payload: {
    name: string;
    groupId: string;
    code?: string | null;
    scheduleIiiHead?: string | null;
    billWiseEnabled?: boolean;
    openingBalance?: string;
    openingBalanceType?: "Dr" | "Cr";
    asOfDate?: string | null;
    costCentreModeOverride?: AnalysisMode | null;
    profitCentreModeOverride?: AnalysisMode | null;
    defaultCostCentreId?: string | null;
    defaultProfitCentreId?: string | null;
    acknowledgeSimilar?: boolean;
    acknowledgedMatchIds?: string[];
  }) => void;
}) {
  const fyStart = useMemo(() => defaultIndianFyRange().fromDate, []);
  const [name, setName] = useState(ledger?.name ?? "");
  // Never default to Branch/Divisions: require explicit selection unless opened from a selected tree group
  const [groupId, setGroupId] = useState(
    ledger?.groupId ?? prefilledGroupId ?? "",
  );
  const [code, setCode] = useState(ledger?.code ?? "");
  const [scheduleIiiHead, setScheduleIiiHead] = useState(
    ledger?.scheduleIiiHead ?? "",
  );
  const [billWiseEnabled, setBillWiseEnabled] = useState<boolean>(
    ledger?.billWiseEnabled ?? Boolean(ledger?.isParty),
  );
  const [costCentreModeOverride, setCostCentreModeOverride] =
    useState<AnalysisMode | null>(ledger?.costCentreModeOverride ?? null);
  const [profitCentreModeOverride, setProfitCentreModeOverride] =
    useState<AnalysisMode | null>(ledger?.profitCentreModeOverride ?? null);
  const [defaultCostCentreId, setDefaultCostCentreId] = useState<string | null>(
    ledger?.defaultCostCentreId ?? null,
  );
  const [defaultProfitCentreId, setDefaultProfitCentreId] = useState<
    string | null
  >(ledger?.defaultProfitCentreId ?? null);
  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === groupId) ?? null,
    [groups, groupId],
  );
  const defaultDrCr: "Dr" | "Cr" =
    selectedGroup?.normalBalance ??
    (selectedGroup?.nature === "asset" || selectedGroup?.nature === "expense"
      ? "Dr"
      : "Cr");

  const [openingBalance, setOpeningBalance] = useState("");
  const [openingBalanceType, setOpeningBalanceType] = useState<"Dr" | "Cr">(
    ledger?.openingBalanceType ?? defaultDrCr,
  );
  const [asOfDate, setAsOfDate] = useState(fyStart);

  const accountAi = useAiFormAutofill({
    formType: "account",
    triggerKey: name,
    values: { name, groupId, scheduleIiiHead },
    context: {
      availableAccountGroups: groups.map((g) => ({
        id: g.id,
        name: g.name,
        nature: g.nature,
        normalBalance: g.normalBalance,
        isPartyGroup: g.isPartyGroup,
        path: g.path,
      })),
    },
    enabled: open && !ledger && !moveOnly,
    onApplyFields: (fields) => {
      if (typeof fields.groupId === "string" && fields.groupId) {
        setGroupId(fields.groupId);
      }
      if (
        fields.openingBalanceType === "Dr" ||
        fields.openingBalanceType === "Cr"
      ) {
        setOpeningBalanceType(fields.openingBalanceType);
      }
      if (typeof fields.scheduleIiiHead === "string") {
        setScheduleIiiHead(fields.scheduleIiiHead);
      }
    },
  });

  const duplicateCheck = useDuplicateCheck({
    entity: "ledger",
    candidate: { name, code },
    excludeId: ledger?.id ?? null,
    enabled: open && !moveOnly,
  });

  useEffect(() => {
    if (!ledger && selectedGroup) {
      setOpeningBalanceType(
        selectedGroup.normalBalance ??
          (selectedGroup.nature === "asset" ||
          selectedGroup.nature === "expense"
            ? "Dr"
            : "Cr"),
      );
      setBillWiseEnabled(Boolean(selectedGroup.isPartyGroup));
    }
  }, [ledger, selectedGroup]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onOpenChange(false);
        }
      }}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {moveOnly
              ? "Move ledger to group"
              : ledger
                ? "Edit account"
                : "Add account"}
          </DialogTitle>
          <DialogDescription>
            {moveOnly
              ? "Reclassifying a posted ledger validates accounting nature parity before saving."
              : "Choose an account name, required hierarchical group, and optional opening balance."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          {!moveOnly && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="account-name">Account name</Label>
              <Input
                id="account-name"
                maxLength={200}
                placeholder="e.g. Office Rent, HDFC Current A/c"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              {!ledger && <DuplicateHint state={duplicateCheck} compact />}
              {ledger && <DuplicateHint state={duplicateCheck} compact />}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ledger-group-picker">Account group *</Label>
            <AccountGroupCombobox
              id="ledger-group-picker"
              groups={groups}
              value={groupId}
              ai={accountAi.isAiField("groupId")}
              placeholder="Choose account group…"
              onValueChange={(nextId) => {
                accountAi.markUserEdited("groupId");
                setGroupId(nextId);
              }}
            />
            {selectedGroup && (
              <p className="text-xs text-muted-foreground">
                {describeLedgerPickerAvailability(selectedGroup)}
              </p>
            )}
          </div>

          {!ledger && selectedGroup?.isPartyGroup && (
            <Alert variant="info">
              <AlertTitle>Party opening balances stay in Parties</AlertTitle>
              <AlertDescription>
                {selectedGroup.name} is a party group. Leave opening balance at
                zero here or{" "}
                <Link className="font-medium underline" href="/parties">
                  open Customers &amp; Suppliers
                </Link>{" "}
                to create a party with bill-wise opening balances.
              </AlertDescription>
            </Alert>
          )}

          {!ledger && !selectedGroup?.isPartyGroup && (
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3">
              <span className="text-xs font-medium text-foreground">
                Opening balance (optional)
              </span>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_92px_1fr]">
                <div className="flex flex-col gap-1">
                  <Label
                    htmlFor="add-account-opening-balance"
                    className="text-xs"
                  >
                    Amount
                  </Label>
                  <Input
                    id="add-account-opening-balance"
                    inputMode="decimal"
                    placeholder="0.00"
                    size="sm"
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label className="text-xs">Dr / Cr</Label>
                  <Select
                    items={[
                      { value: "Dr", label: "Dr" },
                      { value: "Cr", label: "Cr" },
                    ]}
                    value={openingBalanceType}
                    onValueChange={(val) => {
                      if (val === "Dr" || val === "Cr") {
                        setOpeningBalanceType(val);
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label="Opening Dr or Cr"
                      size="sm"
                      ai={accountAi.isAiField("openingBalanceType")}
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
                <div className="flex flex-col gap-1">
                  <Label htmlFor="add-account-as-on" className="text-xs">
                    As on
                  </Label>
                  <DateField
                    id="add-account-as-on"
                    value={asOfDate}
                    onChange={setAsOfDate}
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Opening balance will be added to the opening trial balance.
              </p>
            </div>
          )}

          {!moveOnly && (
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
                  ai={accountAi.isAiField("scheduleIiiHead")}
                  placeholder="e.g. Other Expenses"
                  value={scheduleIiiHead}
                  onChange={(event) => {
                    accountAi.markUserEdited("scheduleIiiHead");
                    setScheduleIiiHead(event.target.value);
                  }}
                />
              </div>
            </div>
          )}

          {!moveOnly && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 p-3">
              <div className="flex flex-col gap-0.5">
                <Label
                  htmlFor="account-billwise-switch"
                  className="text-xs font-medium"
                >
                  Maintain balances bill-by-bill
                </Label>
                <span className="text-xs text-muted-foreground">
                  Track invoice-level ageing, New Ref / Against Ref settlements,
                  and overdue alerts on this ledger.
                </span>
              </div>
              <Switch
                id="account-billwise-switch"
                checked={billWiseEnabled}
                onCheckedChange={(checked) =>
                  setBillWiseEnabled(Boolean(checked))
                }
              />
            </div>
          )}

          {!moveOnly && !selectedGroup?.isPartyGroup && (
            <CpcAnalysisDefaultsSection
              showModes
              allowInheritMode
              costCentreMode={costCentreModeOverride}
              profitCentreMode={profitCentreModeOverride}
              onCostCentreModeChange={setCostCentreModeOverride}
              onProfitCentreModeChange={setProfitCentreModeOverride}
              defaultCostCentreId={defaultCostCentreId}
              defaultProfitCentreId={defaultProfitCentreId}
              onDefaultCostCentreChange={setDefaultCostCentreId}
              onDefaultProfitCentreChange={setDefaultProfitCentreId}
              helperText="Overrides this group's cost/profit centre rule and pre-fills lines for this ledger."
            />
          )}
        </div>
        <DialogFooter>
          <Button
            disabled={isPending}
            size="sm"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            disabled={
              isPending ||
              !groupId ||
              !name.trim() ||
              (!moveOnly && !duplicateCheck.canSubmit)
            }
            size="sm"
            data-testid="save-account-btn"
            onClick={() =>
              onSave({
                name: name.trim(),
                groupId,
                code: code.trim() || null,
                scheduleIiiHead: scheduleIiiHead.trim() || null,
                billWiseEnabled: moveOnly ? undefined : billWiseEnabled,
                openingBalance:
                  !ledger && !selectedGroup?.isPartyGroup
                    ? openingBalance.trim() || undefined
                    : undefined,
                openingBalanceType:
                  !ledger && !selectedGroup?.isPartyGroup
                    ? openingBalanceType
                    : undefined,
                asOfDate: !ledger ? asOfDate : undefined,
                acknowledgeSimilar: duplicateCheck.acknowledged,
                acknowledgedMatchIds: duplicateCheck.acknowledgedMatchIds,
                ...(moveOnly || selectedGroup?.isPartyGroup
                  ? {}
                  : {
                      costCentreModeOverride,
                      profitCentreModeOverride,
                      defaultCostCentreId,
                      defaultProfitCentreId,
                    }),
              })
            }
          >
            {isPending ? "Saving…" : moveOnly ? "Move account" : "Save account"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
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
            Posts a balanced year-end closing journal entry transferring net
            Income and Expenses to <strong>Retained Earnings</strong>.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 p-6 pt-2">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="fy-close-from">FY start date</Label>
              <DateField
                id="fy-close-from"
                value={fromDate}
                onChange={setFromDate}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="fy-close-to">FY end date</Label>
              <DateField id="fy-close-to" value={toDate} onChange={setToDate} />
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
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            disabled={isPending || !fromDate || !toDate}
            size="sm"
            onClick={() => onConfirm({ fromDate, toDate, lockPeriod })}
            loading={isPending}
          >
            Post closing journal
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
