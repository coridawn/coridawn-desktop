"use client";

import * as React from "react";
import Link from "next/link";
import { FISCAL_MONTH_LABELS } from "@indisoftpro/services/cpc/types";
import type {
  BudgetDetail,
  BudgetDimension,
  BudgetPhasingMethod,
  BudgetStatus,
  BudgetSummaryRow,
  BudgetVsActualReport,
  CostCentreRow,
  CpcSettings,
  ProfitCentreRow,
} from "@indisoftpro/services/cpc";
import type { AccountGroupRow } from "@indisoftpro/services/accounts";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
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
  CalculatorIcon,
  CheckIcon,
  CopyIcon,
  LockIcon,
  PlusIcon,
  RefreshCwIcon,
  TrashIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@indisoftpro/ui/components/ui/tabs";
import type { ColumnDef } from "@tanstack/react-table";
import type { DataGridFeatures } from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import { RecordDataGrid } from "@/components/patterns/record-data-grid";
import { formatInr } from "@/modules/transactions/components/entry-flow/indian-states";
import {
  approveBudgetAction,
  computeBudgetPhasingAction,
  createBudgetAction,
  createRevisedBudgetVersionAction,
  getBudgetAction,
  getBudgetVsActualReportAction,
  listBudgetsAction,
  lockBudgetAction,
  saveBudgetLinesAction,
} from "@/app/(shell)/accounting/cpc-actions";

interface EditableBudgetLine {
  clientKey: string;
  dimensionId: string;
  accountId: string | null;
  accountGroupId: string | null;
  monthsRupees: string[];
  notes: string;
}

interface BudgetsWorkspaceProps {
  settings: CpcSettings;
  costCentres: CostCentreRow[];
  profitCentres: ProfitCentreRow[];
  groups: AccountGroupRow[];
  initialBudgets: BudgetSummaryRow[];
  defaultFiscalYearName: string;
  canManageBudgets: boolean;
  canApproveBudgets: boolean;
}

const STATUS_BADGE: Record<
  BudgetStatus,
  "secondary" | "success-light" | "info-light"
> = {
  draft: "secondary",
  approved: "success-light",
  locked: "info-light",
};

const VARIANCE_BADGE: Record<
  "within" | "warning" | "breached",
  "success-light" | "warning-light" | "destructive-light"
> = {
  within: "success-light",
  warning: "warning-light",
  breached: "destructive-light",
};

function paiseArrayToRupeeStrings(monthsPaise: number[]): string[] {
  return monthsPaise.map((p) => (p / 100).toFixed(2));
}

function rupeeStringToPaise(val: string): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

function zeroRupeeMonths(): string[] {
  return Array.from({ length: 12 }, () => "0.00");
}

function toEditableLines(detail: BudgetDetail): EditableBudgetLine[] {
  return detail.lines.map((l) => ({
    clientKey: l.id,
    dimensionId: l.dimensionId,
    accountId: l.accountId,
    accountGroupId: l.accountGroupId,
    monthsRupees: paiseArrayToRupeeStrings(l.monthsPaise),
    notes: l.notes ?? "",
  }));
}

export function BudgetsWorkspace({
  settings,
  costCentres,
  profitCentres,
  groups,
  initialBudgets,
  defaultFiscalYearName,
  canManageBudgets,
  canApproveBudgets,
}: BudgetsWorkspaceProps) {
  const [budgets, setBudgets] =
    React.useState<BudgetSummaryRow[]>(initialBudgets);
  const [selectedBudgetId, setSelectedBudgetId] = React.useState<string>(
    initialBudgets[0]?.id ?? "",
  );
  const [detail, setDetail] = React.useState<BudgetDetail | null>(null);
  const [editableLines, setEditableLines] = React.useState<
    EditableBudgetLine[]
  >([]);
  const [dirty, setDirty] = React.useState(false);

  const [activeTab, setActiveTab] = React.useState<"grid" | "variance">("grid");
  const [loadingDetail, setLoadingDetail] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busyAction, setBusyAction] = React.useState(false);

  const [variance, setVariance] = React.useState<BudgetVsActualReport | null>(
    null,
  );
  const [loadingVariance, setLoadingVariance] = React.useState(false);
  const [includeCommittedPos, setIncludeCommittedPos] = React.useState(true);

  // Create budget modal state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newName, setNewName] = React.useState("Annual Operating Budget");
  const [newFy, setNewFy] = React.useState(defaultFiscalYearName);
  const [newDim, setNewDim] = React.useState<BudgetDimension>("cost_centre");
  const [newVerLabel, setNewVerLabel] = React.useState("Original");

  // Phasing helper modal state
  const [phasingTargetKey, setPhasingTargetKey] = React.useState<string | null>(
    null,
  );
  const [phasingMethod, setPhasingMethod] =
    React.useState<BudgetPhasingMethod>("even");
  const [phasingAnnualRupees, setPhasingAnnualRupees] =
    React.useState("120000.00");
  const [phasingGrowthPct, setPhasingGrowthPct] = React.useState("0");
  const [phasingWeights, setPhasingWeights] = React.useState<string[]>(() =>
    Array.from({ length: 12 }, () => "8.33"),
  );

  // New revision modal state
  const [reviseOpen, setReviseOpen] = React.useState(false);
  const [revLabel, setRevLabel] = React.useState("");

  const expenseGroups = React.useMemo(
    () =>
      groups.filter(
        (g) => g.nature === "expense" || g.reservedKey === "purchase_accounts",
      ),
    [groups],
  );

  const expenseLedgers = React.useMemo(
    () => expenseGroups.flatMap((g) => g.ledgers),
    [expenseGroups],
  );

  const centreOptions = React.useMemo(() => {
    const dim = detail?.dimension ?? newDim;
    return dim === "profit_centre"
      ? profitCentres
          .filter((p) => !p.isSystem)
          .map((p) => ({ id: p.id, name: p.name, code: p.code }))
      : costCentres.map((c) => ({
          id: c.id,
          name: c.fullPathLabel || c.name,
          code: c.code,
        }));
  }, [costCentres, profitCentres, detail?.dimension, newDim]);

  const loadSelectedBudget = React.useCallback(async (budgetId: string) => {
    if (!budgetId) {
      setDetail(null);
      setEditableLines([]);
      return;
    }
    setLoadingDetail(true);
    setLoadError(null);
    const res = await getBudgetAction(budgetId);
    setLoadingDetail(false);
    if (!res.ok) {
      setLoadError(res.error);
      return;
    }
    setDetail(res.data);
    setEditableLines(res.data ? toEditableLines(res.data) : []);
    setDirty(false);
  }, []);

  const loadVariance = React.useCallback(
    async (budgetId: string, includePo: boolean) => {
      if (!budgetId) {
        setVariance(null);
        return;
      }
      setLoadingVariance(true);
      const res = await getBudgetVsActualReportAction({
        budgetId,
        includeCommittedPos: includePo,
      });
      setLoadingVariance(false);
      if (!res.ok) {
        toastManager.add({ title: res.error, type: "error" });
        return;
      }
      setVariance(res.data);
    },
    [],
  );

  React.useEffect(() => {
    if (!settings.effectiveEnabled) return;
    if (selectedBudgetId) {
      void loadSelectedBudget(selectedBudgetId);
    }
  }, [settings.effectiveEnabled, selectedBudgetId, loadSelectedBudget]);

  React.useEffect(() => {
    if (
      !settings.effectiveEnabled ||
      activeTab !== "variance" ||
      !selectedBudgetId
    ) {
      return;
    }
    void loadVariance(selectedBudgetId, includeCommittedPos);
  }, [
    settings.effectiveEnabled,
    activeTab,
    selectedBudgetId,
    includeCommittedPos,
    loadVariance,
  ]);

  const refreshBudgetList = React.useCallback(async (selectId?: string) => {
    const res = await listBudgetsAction();
    if (res.ok) {
      setBudgets(res.data);
      if (selectId) setSelectedBudgetId(selectId);
    }
  }, []);

  if (!settings.effectiveEnabled) {
    return (
      <div className="mx-auto max-w-4xl p-6">
        <Empty className="border bg-card">
          <EmptyHeader>
            <EmptyTitle>Budgets are inactive</EmptyTitle>
            <EmptyDescription>
              Enable Cost &amp; Profit Centres in Settings to create monthly
              budgets, configure warn/block thresholds, and track Budget vs
              Actual variance.
            </EmptyDescription>
          </EmptyHeader>
          <Button render={<Link href="/settings/cost-profit-centres" />}>
            Open Cost &amp; Profit Centre Settings
          </Button>
        </Empty>
      </div>
    );
  }

  const handleCreateBudget = async () => {
    setBusyAction(true);
    const res = await createBudgetAction({
      fiscalYearName: newFy,
      name: newName,
      dimension: newDim,
      versionLabel: newVerLabel,
    });
    setBusyAction(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    setCreateOpen(false);
    await refreshBudgetList(res.data.id);
    setDetail(res.data);
    setEditableLines(toEditableLines(res.data));
    setDirty(false);
    toastManager.add({
      title: `Created draft budget "${res.data.name}"`,
      type: "success",
    });
  };

  const handleAddLine = () => {
    const firstCentre = centreOptions[0]?.id;
    if (!firstCentre) {
      toastManager.add({
        title: "Create at least one Cost Centre or Profit Centre first.",
        type: "warning",
      });
      return;
    }
    setEditableLines((prev) => [
      ...prev,
      {
        clientKey: `new-${Date.now()}-${prev.length}`,
        dimensionId: firstCentre,
        accountId: null,
        accountGroupId: null,
        monthsRupees: zeroRupeeMonths(),
        notes: "",
      },
    ]);
    setDirty(true);
  };

  const handleRemoveLine = (key: string) => {
    setEditableLines((prev) => prev.filter((l) => l.clientKey !== key));
    setDirty(true);
  };

  const updateLineField = (key: string, patch: Partial<EditableBudgetLine>) => {
    setEditableLines((prev) =>
      prev.map((l) => (l.clientKey === key ? { ...l, ...patch } : l)),
    );
    setDirty(true);
  };

  const updateMonthCell = (key: string, monthIdx: number, val: string) => {
    setEditableLines((prev) =>
      prev.map((l) => {
        if (l.clientKey !== key) return l;
        const nextMonths = [...l.monthsRupees];
        nextMonths[monthIdx] = val;
        return { ...l, monthsRupees: nextMonths };
      }),
    );
    setDirty(true);
  };

  const handleSaveDraft = async () => {
    if (!detail) return;
    setBusyAction(true);
    const res = await saveBudgetLinesAction(
      detail.id,
      editableLines.map((l) => ({
        dimensionId: l.dimensionId,
        accountId: l.accountId,
        accountGroupId: l.accountGroupId,
        monthsPaise: l.monthsRupees.map((v) => rupeeStringToPaise(v)),
        notes: l.notes || null,
      })),
    );
    setBusyAction(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    setDetail(res.data);
    setEditableLines(toEditableLines(res.data));
    setDirty(false);
    await refreshBudgetList(res.data.id);
    toastManager.add({ title: "Budget grid saved", type: "success" });
  };

  const handleApprove = async () => {
    if (!detail) return;
    if (dirty) {
      toastManager.add({
        title: "Save your draft edits before approving.",
        type: "warning",
      });
      return;
    }
    setBusyAction(true);
    const res = await approveBudgetAction(detail.id);
    setBusyAction(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    setDetail(res.data);
    await refreshBudgetList(res.data.id);
    toastManager.add({
      title: "Budget approved and activated for control",
      type: "success",
    });
  };

  const handleLock = async () => {
    if (!detail) return;
    setBusyAction(true);
    const res = await lockBudgetAction(detail.id);
    setBusyAction(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    setDetail(res.data);
    await refreshBudgetList(res.data.id);
    toastManager.add({ title: "Budget locked", type: "success" });
  };

  const handleCreateRevision = async () => {
    if (!detail) return;
    setBusyAction(true);
    const res = await createRevisedBudgetVersionAction(
      detail.id,
      revLabel.trim() || undefined,
    );
    setBusyAction(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    setReviseOpen(false);
    setRevLabel("");
    await refreshBudgetList(res.data.id);
    setDetail(res.data);
    setEditableLines(toEditableLines(res.data));
    setDirty(false);
    toastManager.add({
      title: `Created ${res.data.versionLabel} (v${res.data.version})`,
      type: "success",
    });
  };

  const openPhasingForLine = (line: EditableBudgetLine) => {
    const sumPaise = line.monthsRupees.reduce(
      (s, v) => s + rupeeStringToPaise(v),
      0,
    );
    setPhasingTargetKey(line.clientKey);
    if (sumPaise > 0) {
      setPhasingAnnualRupees((sumPaise / 100).toFixed(2));
    }
  };

  const handleApplyPhasing = async () => {
    if (!detail || !phasingTargetKey) return;
    const line = editableLines.find((l) => l.clientKey === phasingTargetKey);
    if (!line) return;
    setBusyAction(true);
    const res = await computeBudgetPhasingAction({
      method: phasingMethod,
      fiscalYearName: detail.fiscalYearName,
      dimension: detail.dimension,
      dimensionId: line.dimensionId,
      accountId: line.accountId,
      accountGroupId: line.accountGroupId,
      annualTotalPaise: rupeeStringToPaise(phasingAnnualRupees),
      weights:
        phasingMethod === "seasonal_pct"
          ? phasingWeights.map((w) => Number(w) || 0)
          : undefined,
      growthPercent:
        phasingMethod === "same_as_last_year"
          ? Number(phasingGrowthPct) || 0
          : undefined,
    });
    setBusyAction(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    updateLineField(phasingTargetKey, {
      monthsRupees: paiseArrayToRupeeStrings(res.data.monthsPaise),
    });
    setPhasingTargetKey(null);
    if (res.data.note) {
      toastManager.add({ title: res.data.note, type: "info" });
    }
  };

  const isDraft = detail?.status === "draft";
  const grandTotalPaise = editableLines.reduce(
    (sum, l) =>
      sum + l.monthsRupees.reduce((mSum, v) => mSum + rupeeStringToPaise(v), 0),
    0,
  );
  const monthColumnTotalsPaise = FISCAL_MONTH_LABELS.map((_, idx) =>
    editableLines.reduce(
      (sum, l) => sum + rupeeStringToPaise(l.monthsRupees[idx] ?? "0"),
      0,
    ),
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-foreground">
              Cost &amp; Profit Centre Budgets
            </h1>
            <Badge variant="secondary">
              Control:{" "}
              {settings.budgetControlMode === "block"
                ? "Block Overrun"
                : settings.budgetControlMode === "warn"
                  ? "Warn Only"
                  : "Tracking Only"}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Plan Apr–Mar monthly budgets per centre, phase evenly or seasonally,
            and monitor Budget vs Actual expenditure &amp; open PO commitments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {budgets.length > 0 && (
            <Select
              value={selectedBudgetId}
              onValueChange={(v) => setSelectedBudgetId(v ?? "")}
            >
              <SelectTrigger className="w-72" aria-label="Select budget">
                <SelectValue placeholder="Choose budget version" />
              </SelectTrigger>
              <SelectContent>
                {budgets.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name} ({b.fiscalYearName} · v{b.version} {b.versionLabel}
                    )
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {canManageBudgets && (
            <Button onClick={() => setCreateOpen(true)}>
              <PlusIcon className="size-4" />
              New Budget
            </Button>
          )}
        </div>
      </div>

      {loadError && (
        <Alert variant="error">
          <AlertTitle>Unable to load budget</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
          <AlertAction>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void loadSelectedBudget(selectedBudgetId)}
            >
              Retry
            </Button>
          </AlertAction>
        </Alert>
      )}

      {budgets.length === 0 && !loadingDetail ? (
        <Empty className="border bg-card">
          <EmptyHeader>
            <EmptyTitle>No budgets created yet</EmptyTitle>
            <EmptyDescription>
              Create an Apr–Mar operating budget for your Cost Centres or Profit
              Centres with optional ledger/group targets and automated control
              rules.
            </EmptyDescription>
          </EmptyHeader>
          {canManageBudgets && (
            <Button onClick={() => setCreateOpen(true)}>
              <PlusIcon className="size-4" />
              Create First Budget
            </Button>
          )}
        </Empty>
      ) : loadingDetail ? (
        <Frame>
          <FrameHeader>
            <Skeleton className="h-5 w-64" />
          </FrameHeader>
          <FramePanel className="space-y-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </FramePanel>
        </Frame>
      ) : detail ? (
        <Frame>
          <FrameHeader className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <FrameTitle>{detail.name}</FrameTitle>
                <Badge variant={STATUS_BADGE[detail.status]}>
                  {detail.status.toUpperCase()}
                </Badge>
                <Badge variant="outline">
                  {detail.dimension === "cost_centre"
                    ? "Cost Centre"
                    : "Profit Centre"}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {detail.fiscalYearName} · v{detail.version} (
                  {detail.versionLabel})
                </span>
              </div>
              <FrameDescription>
                Annual total:{" "}
                <span className="font-medium text-foreground tabular-nums">
                  {formatInr((grandTotalPaise / 100).toFixed(2))}
                </span>
              </FrameDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isDraft && canManageBudgets && (
                <>
                  <Button
                    variant="secondary"
                    onClick={handleAddLine}
                    disabled={busyAction}
                  >
                    <PlusIcon className="size-4" />
                    Add Line
                  </Button>
                  <Button
                    onClick={() => void handleSaveDraft()}
                    disabled={busyAction || !dirty}
                  >
                    Save Draft
                  </Button>
                </>
              )}
              {isDraft && canApproveBudgets && (
                <Button
                  variant="secondary"
                  onClick={() => void handleApprove()}
                  disabled={busyAction || editableLines.length === 0}
                >
                  <CheckIcon className="size-4" />
                  Approve Budget
                </Button>
              )}
              {detail.status === "approved" && canApproveBudgets && (
                <Button
                  variant="secondary"
                  onClick={() => void handleLock()}
                  disabled={busyAction}
                >
                  <LockIcon className="size-4" />
                  Lock Budget
                </Button>
              )}
              {detail.status !== "draft" && canManageBudgets && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setRevLabel(`Rev ${detail.version}`);
                    setReviseOpen(true);
                  }}
                  disabled={busyAction}
                >
                  <CopyIcon className="size-4" />
                  New Revision
                </Button>
              )}
            </div>
          </FrameHeader>

          <FramePanel className="space-y-4">
            <Tabs
              value={activeTab}
              onValueChange={(v) =>
                setActiveTab((v as "grid" | "variance") ?? "grid")
              }
            >
              <TabsList>
                <TabsTrigger value="grid">12-Month Budget Grid</TabsTrigger>
                <TabsTrigger value="variance">Budget vs Actual</TabsTrigger>
              </TabsList>

              <TabsContent value="grid" className="pt-4">
                {editableLines.length === 0 ? (
                  <Empty className="border bg-muted/20">
                    <EmptyHeader>
                      <EmptyTitle>No budget lines yet</EmptyTitle>
                      <EmptyDescription>
                        Add a Cost or Profit Centre line and distribute amounts
                        across Apr–Mar using the phasing helper.
                      </EmptyDescription>
                    </EmptyHeader>
                    {isDraft && canManageBudgets && (
                      <Button onClick={handleAddLine}>
                        <PlusIcon className="size-4" />
                        Add Budget Line
                      </Button>
                    )}
                  </Empty>
                ) : (
                  <div className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="min-w-48">Centre</TableHead>
                          <TableHead className="min-w-44">
                            Ledger / Group (Optional)
                          </TableHead>
                          {FISCAL_MONTH_LABELS.map((m) => (
                            <TableHead
                              key={m}
                              className="min-w-24 text-right tabular-nums"
                            >
                              {m}
                            </TableHead>
                          ))}
                          <TableHead className="min-w-28 text-right tabular-nums">
                            Annual Total
                          </TableHead>
                          {isDraft && canManageBudgets && (
                            <TableHead className="w-24 text-right">
                              Actions
                            </TableHead>
                          )}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {editableLines.map((line) => {
                          const lineTotalPaise = line.monthsRupees.reduce(
                            (s, v) => s + rupeeStringToPaise(v),
                            0,
                          );
                          const scopeValue = line.accountId
                            ? `acc:${line.accountId}`
                            : line.accountGroupId
                              ? `grp:${line.accountGroupId}`
                              : "all";

                          return (
                            <TableRow key={line.clientKey}>
                              <TableCell>
                                <Select
                                  value={line.dimensionId}
                                  disabled={!isDraft || !canManageBudgets}
                                  onValueChange={(v) =>
                                    updateLineField(line.clientKey, {
                                      dimensionId: v ?? line.dimensionId,
                                    })
                                  }
                                >
                                  <SelectTrigger className="h-8 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {centreOptions.map((c) => (
                                      <SelectItem key={c.id} value={c.id}>
                                        {c.name} ({c.code})
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </TableCell>
                              <TableCell>
                                <Select
                                  value={scopeValue}
                                  disabled={!isDraft || !canManageBudgets}
                                  onValueChange={(v) => {
                                    const raw = v ?? "all";
                                    if (raw === "all") {
                                      updateLineField(line.clientKey, {
                                        accountId: null,
                                        accountGroupId: null,
                                      });
                                    } else if (raw.startsWith("acc:")) {
                                      updateLineField(line.clientKey, {
                                        accountId: raw.slice(4),
                                        accountGroupId: null,
                                      });
                                    } else if (raw.startsWith("grp:")) {
                                      updateLineField(line.clientKey, {
                                        accountId: null,
                                        accountGroupId: raw.slice(4),
                                      });
                                    }
                                  }}
                                >
                                  <SelectTrigger className="h-8 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="all">
                                      All Expense Ledgers
                                    </SelectItem>
                                    {expenseGroups.map((g) => (
                                      <SelectItem
                                        key={g.id}
                                        value={`grp:${g.id}`}
                                      >
                                        Group: {g.name}
                                      </SelectItem>
                                    ))}
                                    {expenseLedgers.map((a) => (
                                      <SelectItem
                                        key={a.id}
                                        value={`acc:${a.id}`}
                                      >
                                        Ledger: {a.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </TableCell>
                              {line.monthsRupees.map((val, idx) => (
                                <TableCell
                                  key={idx}
                                  className="text-right tabular-nums"
                                >
                                  {isDraft && canManageBudgets ? (
                                    <Input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      className="h-8 w-24 text-right text-xs tabular-nums"
                                      value={val}
                                      onChange={(e) =>
                                        updateMonthCell(
                                          line.clientKey,
                                          idx,
                                          e.target.value,
                                        )
                                      }
                                    />
                                  ) : (
                                    <span className="text-xs tabular-nums">
                                      {formatInr(val)}
                                    </span>
                                  )}
                                </TableCell>
                              ))}
                              <TableCell className="text-right text-xs font-semibold tabular-nums">
                                {formatInr((lineTotalPaise / 100).toFixed(2))}
                              </TableCell>
                              {isDraft && canManageBudgets && (
                                <TableCell className="text-right">
                                  <div className="flex items-center justify-end gap-1">
                                    <Button
                                      size="icon"
                                      variant="tertiary"
                                      title="Phase monthly amounts"
                                      onClick={() => openPhasingForLine(line)}
                                    >
                                      <CalculatorIcon className="size-3.5" />
                                    </Button>
                                    <Button
                                      size="icon"
                                      variant="tertiary"
                                      title="Remove line"
                                      onClick={() =>
                                        handleRemoveLine(line.clientKey)
                                      }
                                    >
                                      <TrashIcon className="size-3.5 text-destructive" />
                                    </Button>
                                  </div>
                                </TableCell>
                              )}
                            </TableRow>
                          );
                        })}
                        <TableRow className="bg-muted/40 font-semibold">
                          <TableCell colSpan={2} className="text-xs">
                            Monthly &amp; Annual Totals
                          </TableCell>
                          {monthColumnTotalsPaise.map((p, i) => (
                            <TableCell
                              key={i}
                              className="text-right text-xs tabular-nums"
                            >
                              {formatInr((p / 100).toFixed(2))}
                            </TableCell>
                          ))}
                          <TableCell className="text-right text-xs tabular-nums">
                            {formatInr((grandTotalPaise / 100).toFixed(2))}
                          </TableCell>
                          {isDraft && canManageBudgets && <TableCell />}
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="variance" className="space-y-4 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="include-committed-pos"
                      checked={includeCommittedPos}
                      onCheckedChange={(checked) =>
                        setIncludeCommittedPos(Boolean(checked))
                      }
                    />
                    <Label
                      htmlFor="include-committed-pos"
                      className="text-sm font-normal"
                    >
                      Include open approved Purchase Order commitments
                    </Label>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      void loadVariance(detail.id, includeCommittedPos)
                    }
                    disabled={loadingVariance}
                  >
                    <RefreshCwIcon className="size-3.5" />
                    Refresh Actuals
                  </Button>
                </div>

                {loadingVariance ? (
                  <div className="space-y-2">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                ) : !variance || variance.rows.length === 0 ? (
                  <Empty className="border bg-muted/20">
                    <EmptyHeader>
                      <EmptyTitle>No variance rows</EmptyTitle>
                      <EmptyDescription>
                        Save at least one budget line to track actuals and
                        variance.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                      <div className="rounded-md border bg-card p-3">
                        <div className="text-xs text-muted-foreground">
                          Annual Budget
                        </div>
                        <div className="text-sm font-semibold tabular-nums">
                          {formatInr(variance.totalAnnualBudget)}
                        </div>
                      </div>
                      <div className="rounded-md border bg-card p-3">
                        <div className="text-xs text-muted-foreground">
                          Posted Actuals
                        </div>
                        <div className="text-sm font-semibold tabular-nums">
                          {formatInr(variance.totalActual)}
                        </div>
                      </div>
                      <div className="rounded-md border bg-card p-3">
                        <div className="text-xs text-muted-foreground">
                          Open PO Commitments
                        </div>
                        <div className="text-sm font-semibold tabular-nums">
                          {formatInr(variance.totalCommitted)}
                        </div>
                      </div>
                      <div className="rounded-md border bg-card p-3">
                        <div className="text-xs text-muted-foreground">
                          Remaining Variance
                        </div>
                        <div className="text-sm font-semibold tabular-nums">
                          {formatInr(variance.totalVariance)}
                        </div>
                      </div>
                      <div className="rounded-md border bg-card p-3">
                        <div className="text-xs text-muted-foreground">
                          Overall Utilization
                        </div>
                        <div className="text-sm font-semibold tabular-nums">
                          {variance.overallUtilizationPercent}%
                        </div>
                      </div>
                    </div>

                    <RecordDataGrid
                      data={variance.rows}
                      getRowId={(r) => r.lineId}
                      emptyMessage="No variance lines computed for this budget."
                      columns={
                        [
                          {
                            id: "centre",
                            accessorFn: (r) => r.dimensionName,
                            header: ({ column }) => (
                              <DataGridColumnHeader
                                column={column}
                                title="Centre"
                              />
                            ),
                            cell: ({ row }) => (
                              <span className="text-sm font-medium">
                                {row.original.dimensionName}{" "}
                                <span className="text-xs text-muted-foreground">
                                  ({row.original.dimensionCode})
                                </span>
                              </span>
                            ),
                          },
                          {
                            id: "scope",
                            accessorFn: (r) =>
                              r.accountName ||
                              r.accountGroupName ||
                              "All Expense Ledgers",
                            header: ({ column }) => (
                              <DataGridColumnHeader
                                column={column}
                                title="Scope"
                              />
                            ),
                            cell: ({ row }) => (
                              <span className="text-xs text-muted-foreground">
                                {row.original.accountName
                                  ? `Ledger: ${row.original.accountName}`
                                  : row.original.accountGroupName
                                    ? `Group: ${row.original.accountGroupName}`
                                    : "All Expense Ledgers"}
                              </span>
                            ),
                          },
                          {
                            id: "annualBudget",
                            accessorFn: (r) => Number(r.annualBudget),
                            header: ({ column }) => (
                              <DataGridColumnHeader
                                column={column}
                                title="Annual Budget"
                              />
                            ),
                            meta: {
                              headerClassName: "text-right",
                              cellClassName: "text-right text-sm tabular-nums",
                            },
                            cell: ({ row }) =>
                              formatInr(row.original.annualBudget),
                          },
                          {
                            id: "ytdBudget",
                            accessorFn: (r) => Number(r.ytdBudget),
                            header: ({ column }) => (
                              <DataGridColumnHeader
                                column={column}
                                title="YTD Budget"
                              />
                            ),
                            meta: {
                              headerClassName: "text-right",
                              cellClassName: "text-right text-sm tabular-nums",
                            },
                            cell: ({ row }) =>
                              formatInr(row.original.ytdBudget),
                          },
                          {
                            id: "actual",
                            accessorFn: (r) => Number(r.actual),
                            header: ({ column }) => (
                              <DataGridColumnHeader
                                column={column}
                                title="Actual Spend"
                              />
                            ),
                            meta: {
                              headerClassName: "text-right",
                              cellClassName: "text-right text-sm tabular-nums",
                            },
                            cell: ({ row }) => formatInr(row.original.actual),
                          },
                          {
                            id: "committed",
                            accessorFn: (r) => Number(r.committed),
                            header: ({ column }) => (
                              <DataGridColumnHeader
                                column={column}
                                title="Open POs"
                              />
                            ),
                            meta: {
                              headerClassName: "text-right",
                              cellClassName: "text-right text-sm tabular-nums",
                            },
                            cell: ({ row }) =>
                              formatInr(row.original.committed),
                          },
                          {
                            id: "variance",
                            accessorFn: (r) => Number(r.variance),
                            header: ({ column }) => (
                              <DataGridColumnHeader
                                column={column}
                                title="Variance"
                              />
                            ),
                            meta: {
                              headerClassName: "text-right",
                              cellClassName:
                                "text-right text-sm font-medium tabular-nums",
                            },
                            cell: ({ row }) => formatInr(row.original.variance),
                          },
                          {
                            id: "utilizationPercent",
                            accessorFn: (r) => r.utilizationPercent,
                            header: ({ column }) => (
                              <DataGridColumnHeader
                                column={column}
                                title="Used %"
                              />
                            ),
                            meta: {
                              headerClassName: "text-right",
                              cellClassName: "text-right text-sm tabular-nums",
                            },
                            cell: ({ row }) =>
                              `${row.original.utilizationPercent}%`,
                          },
                          {
                            id: "status",
                            accessorFn: (r) => r.status,
                            header: "Status",
                            cell: ({ row }) => (
                              <Badge
                                variant={VARIANCE_BADGE[row.original.status]}
                              >
                                {row.original.status === "breached"
                                  ? "Overrun"
                                  : row.original.status === "warning"
                                    ? "Near Limit"
                                    : "Within"}
                              </Badge>
                            ),
                          },
                        ] satisfies ColumnDef<
                          DataGridFeatures,
                          BudgetVsActualReport["rows"][number],
                          unknown
                        >[]
                      }
                    />
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </FramePanel>
        </Frame>
      ) : null}

      {/* Create Budget Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Create Budget</DialogTitle>
            <DialogDescription>
              Start a draft Apr–Mar budget for Cost Centres or Profit Centres.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="budget-name">Budget Name</Label>
                <Input
                  id="budget-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="budget-fy">Fiscal Year</Label>
                  <Input
                    id="budget-fy"
                    value={newFy}
                    onChange={(e) => setNewFy(e.target.value)}
                    placeholder="FY 2026-27"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Dimension</Label>
                  <Select
                    value={newDim}
                    onValueChange={(v) =>
                      setNewDim((v as BudgetDimension) ?? "cost_centre")
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cost_centre">Cost Centres</SelectItem>
                      <SelectItem value="profit_centre">
                        Profit Centres
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="budget-ver">Version Label</Label>
                <Input
                  id="budget-ver"
                  value={newVerLabel}
                  onChange={(e) => setNewVerLabel(e.target.value)}
                />
              </div>
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => void handleCreateBudget()}
              disabled={busyAction}
            >
              Create Draft Budget
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Phasing Helper Dialog */}
      <Dialog
        open={Boolean(phasingTargetKey)}
        onOpenChange={(open) => {
          if (!open) setPhasingTargetKey(null);
        }}
      >
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Phase Monthly Budget (Apr–Mar)</DialogTitle>
            <DialogDescription>
              Distribute an annual budget evenly with exact paisa rounding, use
              seasonal percentages, or copy last year&apos;s monthly spend
              profile.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label>Phasing Method</Label>
                <Select
                  value={phasingMethod}
                  onValueChange={(v) =>
                    setPhasingMethod((v as BudgetPhasingMethod) ?? "even")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="even">Even 12-Month Split</SelectItem>
                    <SelectItem value="seasonal_pct">
                      Seasonal Percentage Weights
                    </SelectItem>
                    <SelectItem value="same_as_last_year">
                      Same as Last Year&apos;s Monthly Spend
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="phasing-total">Annual Target Amount (₹)</Label>
                <Input
                  id="phasing-total"
                  type="number"
                  step="0.01"
                  value={phasingAnnualRupees}
                  onChange={(e) => setPhasingAnnualRupees(e.target.value)}
                />
              </div>
              {phasingMethod === "same_as_last_year" && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="phasing-growth">
                    Growth / Inflation Adjustment (%)
                  </Label>
                  <Input
                    id="phasing-growth"
                    type="number"
                    step="0.5"
                    value={phasingGrowthPct}
                    onChange={(e) => setPhasingGrowthPct(e.target.value)}
                  />
                </div>
              )}
              {phasingMethod === "seasonal_pct" && (
                <div className="grid grid-cols-4 gap-2">
                  {FISCAL_MONTH_LABELS.map((lbl, idx) => (
                    <div key={lbl} className="flex flex-col gap-1">
                      <Label className="text-xs">{lbl}</Label>
                      <Input
                        type="number"
                        step="0.1"
                        size="sm"
                        className="text-right text-xs tabular-nums"
                        value={phasingWeights[idx] ?? "0"}
                        onChange={(e) => {
                          const next = [...phasingWeights];
                          next[idx] = e.target.value;
                          setPhasingWeights(next);
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => setPhasingTargetKey(null)}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void handleApplyPhasing()}
              disabled={busyAction}
            >
              Apply Phasing
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* New Revision Dialog */}
      <Dialog open={reviseOpen} onOpenChange={setReviseOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Create Revised Budget Version</DialogTitle>
            <DialogDescription>
              Clones the current budget lines into a new draft version while
              keeping the approved/locked version intact for audit history.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rev-label">Revision Label</Label>
              <Input
                id="rev-label"
                value={revLabel}
                onChange={(e) => setRevLabel(e.target.value)}
                placeholder="e.g. Q3 Revised Forecast"
              />
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setReviseOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => void handleCreateRevision()}
              disabled={busyAction}
            >
              Create Draft Revision
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
