"use client";

import * as React from "react";
import Link from "next/link";
import type {
  AllocationCycleDto,
  AllocationCyclePreview,
  AllocationCycleReceiverConfig,
  AllocationCycleRunDto,
  CostCentreRow,
  CpcSettings,
  StatisticalKeyFigureDto,
  StatisticalKeyValueDto,
} from "@coridawn/services/cpc";
import type { AccountGroupRow } from "@coridawn/services/accounts";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import {
  ArrowRightIcon,
  CopyIcon,
  PlusIcon,
  RefreshCwIcon,
  RepeatIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import type { ColumnDef } from "@tanstack/react-table";
import type { DataGridFeatures } from "@coridawn/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@coridawn/ui/components/reui/data-grid/data-grid-column-header";
import { sanitizeEntityDisplayLabel } from "@coridawn/ui/components/patterns/entity-cell";
import { RecordDataGrid } from "@/components/patterns/record-data-grid";
import { SceneHeader } from "@/components/shell/scene-header";
import { StatStrip } from "@coridawn/ui/components/patterns/stat-strip";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@coridawn/ui/components/ui/tabs";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { formatInr } from "@/modules/transactions/components/entry-flow/indian-states";
import {
  carryForwardSkfValuesAction,
  createAllocationCycleAction,
  createStatisticalKeyFigureAction,
  listAllocationCycleRunsAction,
  listAllocationCyclesAction,
  listStatisticalKeyFiguresAction,
  listStatisticalKeyValuesAction,
  previewAllocationCycleAction,
  reverseAllocationCycleRunAction,
  runAllocationCycleAction,
  upsertStatisticalKeyValuesAction,
} from "@/app/(shell)/accounting/cpc-actions";

interface AllocationsWorkspaceProps {
  settings: CpcSettings;
  costCentres: CostCentreRow[];
  groups: AccountGroupRow[];
  initialKeyFigures: StatisticalKeyFigureDto[];
  initialCycles: AllocationCycleDto[];
  initialRuns: AllocationCycleRunDto[];
  defaultPeriodMonth: string;
  canRunAllocations: boolean;
}

const RUN_STATUS_BADGE: Record<
  AllocationCycleRunDto["status"],
  "secondary" | "success-light" | "destructive-light"
> = {
  previewed: "secondary",
  posted: "success-light",
  reversed: "destructive-light",
};

function previousMonth(yyyyMm: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(yyyyMm);
  if (!m) return yyyyMm;
  let y = Number(m[1]);
  let mo = Number(m[2]) - 1;
  if (mo < 1) {
    mo = 12;
    y -= 1;
  }
  return `${y}-${String(mo).padStart(2, "0")}`;
}

export function AllocationsWorkspace({
  settings,
  costCentres,
  groups,
  initialKeyFigures,
  initialCycles,
  initialRuns,
  defaultPeriodMonth,
  canRunAllocations,
}: AllocationsWorkspaceProps) {
  const [activeTab, setActiveTab] = React.useState<"cycles" | "skf" | "runs">(
    "cycles",
  );
  const [periodMonth, setPeriodMonth] = React.useState(defaultPeriodMonth);
  const [cycles, setCycles] =
    React.useState<AllocationCycleDto[]>(initialCycles);
  const [keyFigures, setKeyFigures] =
    React.useState<StatisticalKeyFigureDto[]>(initialKeyFigures);
  const [skfValues, setSkfValues] = React.useState<StatisticalKeyValueDto[]>(
    [],
  );
  const [runs, setRuns] = React.useState<AllocationCycleRunDto[]>(initialRuns);
  const [loadingSkf, setLoadingSkf] = React.useState(false);

  const [preview, setPreview] = React.useState<AllocationCyclePreview | null>(
    null,
  );
  const [previewingId, setPreviewingId] = React.useState<string | null>(null);
  const [busyAction, setBusyAction] = React.useState(false);

  // Create SKF dialog
  const [skfOpen, setSkfOpen] = React.useState(false);
  const [skfCode, setSkfCode] = React.useState("SQFT");
  const [skfName, setSkfName] = React.useState("Floor Area");
  const [skfUnit, setSkfUnit] = React.useState("Sq Ft");

  // Record SKF value dialog
  const [valDialogOpen, setValDialogOpen] = React.useState(false);
  const [valSkfId, setValSkfId] = React.useState(
    initialKeyFigures[0]?.id ?? "",
  );
  const [valCcId, setValCcId] = React.useState(costCentres[0]?.id ?? "");
  const [valAmount, setValAmount] = React.useState("1000");

  // Create Allocation Cycle dialog
  const [cycleOpen, setCycleOpen] = React.useState(false);
  const [cycleName, setCycleName] = React.useState("Admin Overhead Allocation");
  const [senderCcId, setSenderCcId] = React.useState(costCentres[0]?.id ?? "");
  const [senderGroupId, setSenderGroupId] = React.useState<string>("all");
  const [receivers, setReceivers] = React.useState<
    AllocationCycleReceiverConfig[]
  >(() =>
    costCentres.slice(1, 3).map((c) => ({
      costCentreId: c.id,
      driverType: "equal",
    })),
  );

  // Reverse dialog
  const [reverseTarget, setReverseTarget] =
    React.useState<AllocationCycleRunDto | null>(null);
  const [reverseReason, setReverseReason] = React.useState("");

  const ccMap = React.useMemo(
    () => new Map(costCentres.map((c) => [c.id, c])),
    [costCentres],
  );
  const expenseGroups = React.useMemo(
    () =>
      groups.filter(
        (g) => g.nature === "expense" || g.reservedKey === "purchase_accounts",
      ),
    [groups],
  );

  const refreshSkfValues = React.useCallback(async (month: string) => {
    setLoadingSkf(true);
    const res = await listStatisticalKeyValuesAction({ periodMonth: month });
    setLoadingSkf(false);
    if (res.ok) setSkfValues(res.data);
  }, []);

  React.useEffect(() => {
    if (!settings.effectiveEnabled) return;
    void refreshSkfValues(periodMonth);
  }, [settings.effectiveEnabled, periodMonth, refreshSkfValues]);

  const refreshCyclesAndRuns = React.useCallback(async () => {
    const [cy, rn, kf] = await Promise.all([
      listAllocationCyclesAction(),
      listAllocationCycleRunsAction(),
      listStatisticalKeyFiguresAction(),
    ]);
    if (cy.ok) setCycles(cy.data);
    if (rn.ok) setRuns(rn.data);
    if (kf.ok) setKeyFigures(kf.data);
  }, []);

  if (!settings.effectiveEnabled) {
    return (
      <div className="mx-auto max-w-4xl p-6">
        <Empty className="border bg-card">
          <EmptyHeader>
            <EmptyTitle>Overhead Allocation is inactive</EmptyTitle>
            <EmptyDescription>
              Enable Cost &amp; Profit Centres in Settings to configure
              Statistical Key Figures (Sq Ft, Headcount) and run period-end
              overhead allocation cycles.
            </EmptyDescription>
          </EmptyHeader>
          <Button render={<Link href="/settings/cost-profit-centres" />}>
            Open Cost &amp; Profit Centre Settings
          </Button>
        </Empty>
      </div>
    );
  }

  const handlePreview = async (cycleId: string) => {
    setPreviewingId(cycleId);
    const res = await previewAllocationCycleAction(cycleId, periodMonth);
    setPreviewingId(null);
    if (!res.ok) {
      setPreview(null);
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    setPreview(res.data);
  };

  const handleRunCycle = async (cycleId: string) => {
    setBusyAction(true);
    const res = await runAllocationCycleAction({
      cycleId,
      periodMonth,
      idempotencyKey: `${cycleId}:${periodMonth}:${Date.now()}`,
    });
    setBusyAction(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    setPreview(null);
    await refreshCyclesAndRuns();
    setActiveTab("runs");
    toastManager.add({
      title: `Posted allocation of ${formatInr(res.data.totalAllocated)} for ${res.data.periodMonth}`,
      type: "success",
    });
  };

  const handleCreateSkf = async () => {
    setBusyAction(true);
    const res = await createStatisticalKeyFigureAction({
      code: skfCode,
      name: skfName,
      unit: skfUnit,
    });
    setBusyAction(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    setSkfOpen(false);
    setValSkfId(res.data.id);
    await refreshCyclesAndRuns();
    toastManager.add({
      title: `Created key figure "${res.data.name}"`,
      type: "success",
    });
  };

  const handleSaveSkfValue = async () => {
    if (!valSkfId || !valCcId) return;
    setBusyAction(true);
    const res = await upsertStatisticalKeyValuesAction([
      {
        keyFigureId: valSkfId,
        costCentreId: valCcId,
        periodMonth,
        value: valAmount,
      },
    ]);
    setBusyAction(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    setValDialogOpen(false);
    await refreshSkfValues(periodMonth);
    toastManager.add({ title: "Key figure value saved", type: "success" });
  };

  const handleCarryForward = async () => {
    const fromMonth = previousMonth(periodMonth);
    setBusyAction(true);
    const res = await carryForwardSkfValuesAction({
      fromMonth,
      toMonth: periodMonth,
    });
    setBusyAction(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    await refreshSkfValues(periodMonth);
    toastManager.add({
      title: `Copied ${res.data.copied} driver values from ${fromMonth}`,
      type: "success",
    });
  };

  const handleCreateCycle = async () => {
    setBusyAction(true);
    const res = await createAllocationCycleAction({
      name: cycleName,
      senderCostCentreIds: senderCcId ? [senderCcId] : [],
      senderAccountGroupIds: senderGroupId !== "all" ? [senderGroupId] : [],
      receivers,
    });
    setBusyAction(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    setCycleOpen(false);
    await refreshCyclesAndRuns();
    toastManager.add({
      title: `Created allocation cycle "${res.data.name}"`,
      type: "success",
    });
  };

  const handleReverseRun = async () => {
    if (!reverseTarget) return;
    setBusyAction(true);
    const res = await reverseAllocationCycleRunAction({
      runId: reverseTarget.id,
      reason: reverseReason,
    });
    setBusyAction(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    setReverseTarget(null);
    setReverseReason("");
    await refreshCyclesAndRuns();
    toastManager.add({
      title: `Reversed allocation run for ${res.data.periodMonth}`,
      type: "info",
    });
  };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <SceneHeader
        variant="index"
        title="Cost allocation"
        description="Distribute shared overhead across departments using Statistical Key Figures or weights without modifying GL vouchers."
        badge={<Badge variant="info-light">GL-Invariant</Badge>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2">
              <Label
                htmlFor="alloc-period"
                className="text-xs text-muted-foreground"
              >
                Period
              </Label>
              <Input
                id="alloc-period"
                type="month"
                className="w-36 tabular-nums"
                value={periodMonth}
                onChange={(e) => setPeriodMonth(e.target.value)}
              />
            </div>
            {canRunAllocations && (
              <Button
                size="sm"
                variant="primary"
                onClick={() => setCycleOpen(true)}
              >
                <PlusIcon aria-hidden="true" />
                New cycle
              </Button>
            )}
          </div>
        }
      />

      <StatStrip
        aria-label="Allocation engine summary"
        columns={4}
        density="sm"
        variant="surface"
        items={[
          {
            id: "active-cycles",
            label: "Allocation cycles",
            dottedLabel: true,
            value: cycles.filter((c) => c.isActive).length,
            sub: `${cycles.length} total configured`,
          },
          {
            id: "stat-key-figures",
            label: "Statistical key figures",
            dottedLabel: true,
            value: keyFigures.length,
          },
          {
            id: "posted-runs",
            label: "Posted runs",
            dottedLabel: true,
            value: runs.filter((r) => r.status === "posted").length,
            sub: `${runs.length} total runs`,
          },
          {
            id: "selected-period",
            label: "Active period",
            dottedLabel: true,
            value: periodMonth,
          },
        ]}
      />

      <Frame>
        <FrameHeader>
          <FrameTitle>Allocation Engine &amp; Key Figures</FrameTitle>
          <FrameDescription>
            Preview transfers to exact paise before posting, and compare
            Pre-allocation vs Post-allocation P&amp;L across reports.
          </FrameDescription>
        </FrameHeader>
        <FramePanel className="space-y-4">
          <Tabs
            value={activeTab}
            onValueChange={(v) =>
              setActiveTab((v as "cycles" | "skf" | "runs") ?? "cycles")
            }
          >
            <TabsList>
              <TabsTrigger value="cycles">
                Allocation Cycles ({cycles.length})
              </TabsTrigger>
              <TabsTrigger value="skf">
                Statistical Key Figures ({keyFigures.length})
              </TabsTrigger>
              <TabsTrigger value="runs">
                Run History ({runs.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="cycles" className="space-y-4 pt-4">
              {cycles.length === 0 ? (
                <Empty className="py-10">
                  <EmptyHeader>
                    <EmptyTitle>No allocation cycles configured</EmptyTitle>
                    <EmptyDescription>
                      Create an allocation cycle to distribute sender cost
                      centres (like Admin HQ) across revenue-generating
                      receivers.
                    </EmptyDescription>
                  </EmptyHeader>
                  {canRunAllocations && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => setCycleOpen(true)}
                    >
                      <PlusIcon aria-hidden="true" />
                      Create first cycle
                    </Button>
                  )}
                </Empty>
              ) : (
                <RecordDataGrid
                  data={cycles}
                  getRowId={(c) => c.id}
                  emptyMessage="No allocation cycles configured yet."
                  columns={
                    [
                      {
                        id: "name",
                        accessorFn: (c) => c.name,
                        header: ({ column }) => (
                          <DataGridColumnHeader
                            column={column}
                            title="Cycle Name"
                          />
                        ),
                        cell: ({ row }) => (
                          <span className="text-sm font-medium">
                            {row.original.name}{" "}
                            <span className="text-xs text-muted-foreground">
                              v{row.original.version}
                            </span>
                          </span>
                        ),
                      },
                      {
                        id: "senders",
                        accessorFn: (c) =>
                          c.senderCostCentreIds
                            .map((id) => ccMap.get(id)?.name ?? "Cost centre")
                            .join(", "),
                        header: "Sender Cost Centres",
                        meta: { cellClassName: "text-sm" },
                        cell: ({ row }) =>
                          row.original.senderCostCentreIds
                            .map((id) => ccMap.get(id)?.name ?? "Cost centre")
                            .join(", "),
                      },
                      {
                        id: "receivers",
                        accessorFn: (c) => c.receivers.length,
                        header: "Receivers",
                        meta: {
                          cellClassName: "text-xs text-muted-foreground",
                        },
                        cell: ({ row }) =>
                          row.original.receivers
                            .map(
                              (r) =>
                                `${ccMap.get(r.costCentreId)?.name ?? "Centre"} (${r.driverType})`,
                            )
                            .join(" · "),
                      },
                      {
                        id: "isActive",
                        accessorFn: (c) => c.isActive,
                        header: "Status",
                        cell: ({ row }) => (
                          <Badge
                            variant={
                              row.original.isActive
                                ? "success-light"
                                : "secondary"
                            }
                          >
                            {row.original.isActive ? "Active" : "Inactive"}
                          </Badge>
                        ),
                      },
                      {
                        id: "actions",
                        header: "Actions",
                        enableSorting: false,
                        meta: {
                          headerClassName: "text-right",
                          cellClassName: "text-right",
                        },
                        cell: ({ row }) => {
                          const c = row.original;
                          return (
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void handlePreview(c.id)}
                                disabled={previewingId === c.id || busyAction}
                              >
                                <RefreshCwIcon className="size-3.5" />
                                Preview ({periodMonth})
                              </Button>
                              {canRunAllocations && (
                                <Button
                                  size="sm"
                                  onClick={() => void handleRunCycle(c.id)}
                                  disabled={busyAction}
                                >
                                  <RepeatIcon className="size-3.5" />
                                  Post Cycle
                                </Button>
                              )}
                            </div>
                          );
                        },
                      },
                    ] satisfies ColumnDef<
                      DataGridFeatures,
                      AllocationCycleDto,
                      unknown
                    >[]
                  }
                />
              )}

              {preview && (
                <div className="space-y-3 rounded-md border bg-muted/20 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">
                        Dry-Run Preview: {preview.cycleName} (
                        {preview.periodMonth})
                      </span>
                      <Badge variant="info-light">
                        Pool: {formatInr(preview.totalPool)}
                      </Badge>
                    </div>
                    {canRunAllocations && preview.transfers.length > 0 && (
                      <Button
                        size="sm"
                        onClick={() => void handleRunCycle(preview.cycleId)}
                        disabled={busyAction}
                      >
                        Post Allocation ({formatInr(preview.totalPool)})
                      </Button>
                    )}
                  </div>

                  {preview.transfers.length === 0 ? (
                    <Alert variant="info">
                      <AlertTitle>Nothing left to allocate</AlertTitle>
                      <AlertDescription>
                        Sender pool available for {preview.periodMonth} is ₹0.00
                        (either no direct expenses exist or full pool is already
                        allocated).
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <RecordDataGrid
                      data={preview.transfers}
                      getRowId={(tr, i) =>
                        `${tr.fromCostCentreId}:${tr.toCostCentreId}:${i}`
                      }
                      emptyMessage="No transfers computed for this period."
                      columns={
                        [
                          {
                            id: "fromCostCentreName",
                            accessorFn: (tr) => tr.fromCostCentreName,
                            header: ({ column }) => (
                              <DataGridColumnHeader
                                column={column}
                                title="From Sender"
                              />
                            ),
                            meta: { cellClassName: "text-sm" },
                            cell: ({ row }) => row.original.fromCostCentreName,
                          },
                          {
                            id: "arrow",
                            header: "",
                            enableSorting: false,
                            size: 32,
                            meta: {
                              cellClassName: "w-6 text-muted-foreground",
                            },
                            cell: () => <ArrowRightIcon className="size-3.5" />,
                          },
                          {
                            id: "toCostCentreName",
                            accessorFn: (tr) => tr.toCostCentreName,
                            header: ({ column }) => (
                              <DataGridColumnHeader
                                column={column}
                                title="To Receiver"
                              />
                            ),
                            meta: { cellClassName: "text-sm font-medium" },
                            cell: ({ row }) => row.original.toCostCentreName,
                          },
                          {
                            id: "driver",
                            accessorFn: (tr) => tr.driverType,
                            header: "Driver",
                            meta: {
                              cellClassName: "text-xs text-muted-foreground",
                            },
                            cell: ({ row }) =>
                              `${row.original.driverType} (${row.original.driverWeight})`,
                          },
                          {
                            id: "sharePercent",
                            accessorFn: (tr) => Number(tr.sharePercent),
                            header: ({ column }) => (
                              <DataGridColumnHeader
                                column={column}
                                title="Share %"
                              />
                            ),
                            meta: {
                              headerClassName: "text-right",
                              cellClassName: "text-right text-sm tabular-nums",
                            },
                            cell: ({ row }) => `${row.original.sharePercent}%`,
                          },
                          {
                            id: "amount",
                            accessorFn: (tr) => Number(tr.amount),
                            header: ({ column }) => (
                              <DataGridColumnHeader
                                column={column}
                                title="Allocated Amount"
                              />
                            ),
                            meta: {
                              headerClassName: "text-right",
                              cellClassName:
                                "text-right text-sm font-semibold tabular-nums",
                            },
                            cell: ({ row }) => formatInr(row.original.amount),
                          },
                          {
                            id: "afterBalance",
                            accessorFn: (tr) => Number(tr.afterBalance),
                            header: ({ column }) => (
                              <DataGridColumnHeader
                                column={column}
                                title="Receiver After"
                              />
                            ),
                            meta: {
                              headerClassName: "text-right",
                              cellClassName: "text-right text-sm tabular-nums",
                            },
                            cell: ({ row }) =>
                              formatInr(row.original.afterBalance),
                          },
                        ] satisfies ColumnDef<
                          DataGridFeatures,
                          AllocationCyclePreview["transfers"][number],
                          unknown
                        >[]
                      }
                    />
                  )}
                </div>
              )}
            </TabsContent>

            <TabsContent value="skf" className="space-y-4 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {keyFigures.map((k) => (
                    <Badge key={k.id} variant="secondary">
                      {k.code} · {k.name} ({k.unit})
                    </Badge>
                  ))}
                </div>
                {canRunAllocations && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleCarryForward()}
                      disabled={busyAction}
                    >
                      <CopyIcon className="size-3.5" />
                      Copy from {previousMonth(periodMonth)}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setSkfOpen(true)}
                    >
                      <PlusIcon className="size-3.5" />
                      New Key Figure
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => setValDialogOpen(true)}
                      disabled={
                        keyFigures.length === 0 || costCentres.length === 0
                      }
                    >
                      <PlusIcon className="size-3.5" />
                      Record Value ({periodMonth})
                    </Button>
                  </div>
                )}
              </div>

              {loadingSkf ? (
                <Skeleton className="h-24 w-full" />
              ) : skfValues.length === 0 ? (
                <Empty className="py-10">
                  <EmptyHeader>
                    <EmptyTitle>
                      No driver values recorded for {periodMonth}
                    </EmptyTitle>
                    <EmptyDescription>
                      Add Sq Ft, Headcount, or kWh values per cost centre, or
                      copy values forward from {previousMonth(periodMonth)}.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <RecordDataGrid
                  data={skfValues}
                  getRowId={(v) => v.id}
                  isLoading={loadingSkf}
                  emptyMessage="No key figure values recorded for this period."
                  columns={
                    [
                      {
                        id: "keyFigureName",
                        accessorFn: (v) => v.keyFigureName,
                        header: ({ column }) => (
                          <DataGridColumnHeader
                            column={column}
                            title="Key Figure"
                          />
                        ),
                        meta: { cellClassName: "text-sm font-medium" },
                        cell: ({ row }) =>
                          `${row.original.keyFigureName} (${row.original.keyFigureCode})`,
                      },
                      {
                        id: "costCentreName",
                        accessorFn: (v) => v.costCentreName,
                        header: ({ column }) => (
                          <DataGridColumnHeader
                            column={column}
                            title="Cost Centre"
                          />
                        ),
                        meta: { cellClassName: "text-sm" },
                        cell: ({ row }) =>
                          `${row.original.costCentreName} (${row.original.costCentreCode})`,
                      },
                      {
                        id: "periodMonth",
                        accessorFn: (v) => v.periodMonth,
                        header: ({ column }) => (
                          <DataGridColumnHeader
                            column={column}
                            title="Period"
                          />
                        ),
                        meta: { cellClassName: "text-sm tabular-nums" },
                        cell: ({ row }) => row.original.periodMonth,
                      },
                      {
                        id: "value",
                        accessorFn: (v) => Number(v.value),
                        header: ({ column }) => (
                          <DataGridColumnHeader column={column} title="Value" />
                        ),
                        meta: {
                          headerClassName: "text-right",
                          cellClassName:
                            "text-right text-sm font-semibold tabular-nums",
                        },
                        cell: ({ row }) =>
                          Number(row.original.value).toLocaleString("en-IN", {
                            maximumFractionDigits: 4,
                          }),
                      },
                      {
                        id: "unit",
                        accessorFn: (v) => v.unit,
                        header: "Unit",
                        meta: {
                          cellClassName: "text-xs text-muted-foreground",
                        },
                        cell: ({ row }) => row.original.unit,
                      },
                    ] satisfies ColumnDef<
                      DataGridFeatures,
                      StatisticalKeyValueDto,
                      unknown
                    >[]
                  }
                />
              )}
            </TabsContent>

            <TabsContent value="runs" className="space-y-4 pt-4">
              {runs.length === 0 ? (
                <Empty className="py-10">
                  <EmptyHeader>
                    <EmptyTitle>No allocation runs posted yet</EmptyTitle>
                    <EmptyDescription>
                      Preview and post an allocation cycle to track allocation
                      runs and reversals here.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <RecordDataGrid
                  data={runs}
                  getRowId={(r) => r.id}
                  paginate
                  emptyMessage="No allocation runs posted yet."
                  columns={
                    [
                      {
                        id: "cycleName",
                        accessorFn: (r) => r.cycleName,
                        header: ({ column }) => (
                          <DataGridColumnHeader column={column} title="Cycle" />
                        ),
                        meta: { cellClassName: "text-sm font-medium" },
                        cell: ({ row }) => row.original.cycleName,
                      },
                      {
                        id: "periodMonth",
                        accessorFn: (r) => r.periodMonth,
                        header: ({ column }) => (
                          <DataGridColumnHeader
                            column={column}
                            title="Period"
                          />
                        ),
                        meta: { cellClassName: "text-sm tabular-nums" },
                        cell: ({ row }) => row.original.periodMonth,
                      },
                      {
                        id: "status",
                        accessorFn: (r) => r.status,
                        header: ({ column }) => (
                          <DataGridColumnHeader
                            column={column}
                            title="Status"
                          />
                        ),
                        cell: ({ row }) => (
                          <Badge
                            variant={RUN_STATUS_BADGE[row.original.status]}
                          >
                            {row.original.status.toUpperCase()}
                          </Badge>
                        ),
                      },
                      {
                        id: "totalAllocated",
                        accessorFn: (r) => Number(r.totalAllocated),
                        header: ({ column }) => (
                          <DataGridColumnHeader
                            column={column}
                            title="Total Allocated"
                          />
                        ),
                        meta: {
                          headerClassName: "text-right",
                          cellClassName:
                            "text-right text-sm font-semibold tabular-nums",
                        },
                        cell: ({ row }) =>
                          formatInr(row.original.totalAllocated),
                      },
                      {
                        id: "runBy",
                        accessorFn: (r) =>
                          sanitizeEntityDisplayLabel(r.runBy, "System"),
                        header: "Run By",
                        meta: {
                          cellClassName: "text-xs text-muted-foreground",
                        },
                        cell: ({ row }) => {
                          const r = row.original;
                          return r.reverseReason
                            ? `Reversed: ${r.reverseReason}`
                            : sanitizeEntityDisplayLabel(
                                r.runBy,
                                "Team member",
                              );
                        },
                      },
                      {
                        id: "action",
                        header: "Action",
                        enableSorting: false,
                        meta: {
                          headerClassName: "text-right",
                          cellClassName: "text-right",
                        },
                        cell: ({ row }) => {
                          const r = row.original;
                          return r.status === "posted" && canRunAllocations ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setReverseTarget(r)}
                            >
                              Reverse Run
                            </Button>
                          ) : null;
                        },
                      },
                    ] satisfies ColumnDef<
                      DataGridFeatures,
                      AllocationCycleRunDto,
                      unknown
                    >[]
                  }
                />
              )}
            </TabsContent>
          </Tabs>
        </FramePanel>
      </Frame>

      {/* New SKF Dialog */}
      <Dialog open={skfOpen} onOpenChange={setSkfOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>New Statistical Key Figure</DialogTitle>
            <DialogDescription>
              Define a measurable non-financial driver such as Floor Area (Sq
              Ft), Headcount, or Machine Hours.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="skf-code">Code</Label>
                  <Input
                    id="skf-code"
                    value={skfCode}
                    onChange={(e) => setSkfCode(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="skf-unit">Unit</Label>
                  <Input
                    id="skf-unit"
                    value={skfUnit}
                    onChange={(e) => setSkfUnit(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="skf-name">Name</Label>
                <Input
                  id="skf-name"
                  value={skfName}
                  onChange={(e) => setSkfName(e.target.value)}
                />
              </div>
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setSkfOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => void handleCreateSkf()}
              disabled={busyAction}
            >
              Create Key Figure
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Record SKF Value Dialog */}
      <Dialog open={valDialogOpen} onOpenChange={setValDialogOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Record Key Figure Value ({periodMonth})</DialogTitle>
            <DialogDescription>
              Enter the driver measurement for a receiver cost centre in{" "}
              {periodMonth}.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <Label>Key Figure</Label>
                <Select
                  value={valSkfId}
                  onValueChange={(v) => setValSkfId(v ?? "")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {keyFigures.map((k) => (
                      <SelectItem key={k.id} value={k.id}>
                        {k.name} ({k.unit})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Cost Centre</Label>
                <Select
                  value={valCcId}
                  onValueChange={(v) => setValCcId(v ?? "")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {costCentres.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} ({c.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="skf-val">Value</Label>
                <Input
                  id="skf-val"
                  type="number"
                  step="0.0001"
                  value={valAmount}
                  onChange={(e) => setValAmount(e.target.value)}
                />
              </div>
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setValDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => void handleSaveSkfValue()}
              disabled={busyAction}
            >
              Save Value
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Create Allocation Cycle Dialog */}
      <Dialog open={cycleOpen} onOpenChange={setCycleOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Create Allocation Cycle</DialogTitle>
            <DialogDescription>
              Define the sender pool cost centre and how it splits to receiver
              cost centres.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cyc-name">Cycle Name</Label>
                <Input
                  id="cyc-name"
                  value={cycleName}
                  onChange={(e) => setCycleName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label>Sender Cost Centre</Label>
                  <Select
                    value={senderCcId}
                    onValueChange={(v) => setSenderCcId(v ?? "")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {costCentres.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name} ({c.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Source Expense Group</Label>
                  <Select
                    value={senderGroupId}
                    onValueChange={(v) => setSenderGroupId(v ?? "all")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Overhead Expenses</SelectItem>
                      {expenseGroups.map((g) => (
                        <SelectItem key={g.id} value={g.id}>
                          {g.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <Label>Receivers</Label>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setReceivers((prev) => [
                        ...prev,
                        {
                          costCentreId: costCentres[0]?.id ?? "",
                          driverType: "equal",
                        },
                      ])
                    }
                  >
                    <PlusIcon className="size-3" />
                    Add Receiver
                  </Button>
                </div>
                <div className="flex flex-col gap-2">
                  {receivers.map((r, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 items-center gap-2"
                    >
                      <div className="col-span-5">
                        <Select
                          value={r.costCentreId}
                          onValueChange={(v) =>
                            setReceivers((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      costCentreId: v ?? item.costCentreId,
                                    }
                                  : item,
                              ),
                            )
                          }
                        >
                          <SelectTrigger size="sm" className="text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {costCentres.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                {c.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="col-span-4">
                        <Select
                          value={r.driverType}
                          onValueChange={(v) =>
                            setReceivers((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      driverType:
                                        (v as AllocationCycleReceiverConfig["driverType"]) ??
                                        "equal",
                                      keyFigureId:
                                        v === "key_figure"
                                          ? (item.keyFigureId ??
                                            keyFigures[0]?.id ??
                                            null)
                                          : null,
                                    }
                                  : item,
                              ),
                            )
                          }
                        >
                          <SelectTrigger size="sm" className="text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="equal">Equal</SelectItem>
                            <SelectItem value="fixed_percent">
                              Fixed % / Weight
                            </SelectItem>
                            <SelectItem value="key_figure">
                              Key Figure (SKF)
                            </SelectItem>
                            <SelectItem value="direct_cost">
                              Direct Cost
                            </SelectItem>
                            <SelectItem value="revenue">Revenue</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="col-span-2">
                        {r.driverType === "fixed_percent" ? (
                          <Input
                            type="number"
                            size="sm"
                            className="text-right text-xs tabular-nums"
                            value={r.weight ?? "50"}
                            onChange={(e) =>
                              setReceivers((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, weight: e.target.value }
                                    : item,
                                ),
                              )
                            }
                          />
                        ) : r.driverType === "key_figure" ? (
                          <Select
                            value={r.keyFigureId ?? ""}
                            onValueChange={(v) =>
                              setReceivers((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, keyFigureId: v ?? null }
                                    : item,
                                ),
                              )
                            }
                          >
                            <SelectTrigger size="sm" className="text-xs">
                              <SelectValue placeholder="SKF" />
                            </SelectTrigger>
                            <SelectContent>
                              {keyFigures.map((k) => (
                                <SelectItem key={k.id} value={k.id}>
                                  {k.code}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : null}
                      </div>
                      <div className="col-span-1 text-right">
                        <Button
                          size="icon"
                          variant="tertiary"
                          onClick={() =>
                            setReceivers((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                        >
                          <TrashIcon className="size-3.5 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setCycleOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => void handleCreateCycle()}
              disabled={busyAction}
            >
              Create Cycle
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Reverse Run Dialog */}
      <Dialog
        open={Boolean(reverseTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setReverseTarget(null);
            setReverseReason("");
          }
        }}
      >
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Reverse Allocation Run</DialogTitle>
            <DialogDescription>
              Reversing restores pre-allocation balances cleanly without
              touching GL vouchers. Provide an audit reason below.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rev-reason">Reversal Reason</Label>
              <Input
                id="rev-reason"
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                placeholder="e.g. Updated April Sq Ft measurements"
              />
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setReverseTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              tone="critical"
              onClick={() => void handleReverseRun()}
              disabled={busyAction || !reverseReason.trim()}
            >
              Confirm Reversal
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </main>
  );
}
