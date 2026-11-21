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
} from "@indisoftpro/services/cpc";
import type { AccountGroupRow } from "@indisoftpro/services/accounts";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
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
  ArrowRightIcon,
  CopyIcon,
  PlusIcon,
  RefreshCwIcon,
  RepeatIcon,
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
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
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
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-foreground">
              Overhead Cost Allocation
            </h1>
            <Badge variant="info-light">GL-Invariant</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Allocate shared overhead (Admin, Rent, Utilities) across departments
            using Statistical Key Figures or weights without modifying statutory
            GL vouchers.
          </p>
        </div>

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
              className="h-9 w-40 tabular-nums"
              value={periodMonth}
              onChange={(e) => setPeriodMonth(e.target.value)}
            />
          </div>
          {canRunAllocations && (
            <Button onClick={() => setCycleOpen(true)}>
              <PlusIcon className="size-4" />
              New Cycle
            </Button>
          )}
        </div>
      </div>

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
                <Empty className="border bg-muted/20">
                  <EmptyHeader>
                    <EmptyTitle>No allocation cycles configured</EmptyTitle>
                    <EmptyDescription>
                      Create an allocation cycle to distribute sender cost
                      centres (like Admin HQ) across revenue-generating
                      receivers.
                    </EmptyDescription>
                  </EmptyHeader>
                  {canRunAllocations && (
                    <Button onClick={() => setCycleOpen(true)}>
                      <PlusIcon className="size-4" />
                      Create First Cycle
                    </Button>
                  )}
                </Empty>
              ) : (
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Cycle Name</TableHead>
                        <TableHead>Sender Cost Centres</TableHead>
                        <TableHead>Receivers</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {cycles.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="text-sm font-medium">
                            {c.name}{" "}
                            <span className="text-xs text-muted-foreground">
                              v{c.version}
                            </span>
                          </TableCell>
                          <TableCell className="text-sm">
                            {c.senderCostCentreIds
                              .map((id) => ccMap.get(id)?.name ?? id)
                              .join(", ")}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {c.receivers
                              .map(
                                (r) =>
                                  `${ccMap.get(r.costCentreId)?.name ?? "Centre"} (${r.driverType})`,
                              )
                              .join(" · ")}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                c.isActive ? "success-light" : "secondary"
                              }
                            >
                              {c.isActive ? "Active" : "Inactive"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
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
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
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
                    <div className="overflow-x-auto rounded-md border bg-card">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>From Sender</TableHead>
                            <TableHead />
                            <TableHead>To Receiver</TableHead>
                            <TableHead>Driver</TableHead>
                            <TableHead className="text-right tabular-nums">
                              Share %
                            </TableHead>
                            <TableHead className="text-right tabular-nums">
                              Allocated Amount
                            </TableHead>
                            <TableHead className="text-right tabular-nums">
                              Receiver After
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {preview.transfers.map((tr, i) => (
                            <TableRow key={i}>
                              <TableCell className="text-sm">
                                {tr.fromCostCentreName}
                              </TableCell>
                              <TableCell className="w-6 text-muted-foreground">
                                <ArrowRightIcon className="size-3.5" />
                              </TableCell>
                              <TableCell className="text-sm font-medium">
                                {tr.toCostCentreName}
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground">
                                {tr.driverType} ({tr.driverWeight})
                              </TableCell>
                              <TableCell className="text-right text-sm tabular-nums">
                                {tr.sharePercent}%
                              </TableCell>
                              <TableCell className="text-right text-sm font-semibold tabular-nums">
                                {formatInr(tr.amount)}
                              </TableCell>
                              <TableCell className="text-right text-sm tabular-nums">
                                {formatInr(tr.afterBalance)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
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
                      variant="outline"
                      onClick={() => void handleCarryForward()}
                      disabled={busyAction}
                    >
                      <CopyIcon className="size-3.5" />
                      Copy from {previousMonth(periodMonth)}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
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
                <Empty className="border bg-muted/20">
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
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Key Figure</TableHead>
                        <TableHead>Cost Centre</TableHead>
                        <TableHead>Period</TableHead>
                        <TableHead className="text-right tabular-nums">
                          Value
                        </TableHead>
                        <TableHead>Unit</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {skfValues.map((v) => (
                        <TableRow key={v.id}>
                          <TableCell className="text-sm font-medium">
                            {v.keyFigureName} ({v.keyFigureCode})
                          </TableCell>
                          <TableCell className="text-sm">
                            {v.costCentreName} ({v.costCentreCode})
                          </TableCell>
                          <TableCell className="text-sm tabular-nums">
                            {v.periodMonth}
                          </TableCell>
                          <TableCell className="text-right text-sm font-semibold tabular-nums">
                            {Number(v.value).toLocaleString("en-IN", {
                              maximumFractionDigits: 4,
                            })}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {v.unit}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </TabsContent>

            <TabsContent value="runs" className="space-y-4 pt-4">
              {runs.length === 0 ? (
                <Empty className="border bg-muted/20">
                  <EmptyHeader>
                    <EmptyTitle>No allocation runs posted yet</EmptyTitle>
                    <EmptyDescription>
                      Preview and post an allocation cycle to track allocation
                      runs and reversals here.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Cycle</TableHead>
                        <TableHead>Period</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right tabular-nums">
                          Total Allocated
                        </TableHead>
                        <TableHead>Run By</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {runs.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="text-sm font-medium">
                            {r.cycleName}
                          </TableCell>
                          <TableCell className="text-sm tabular-nums">
                            {r.periodMonth}
                          </TableCell>
                          <TableCell>
                            <Badge variant={RUN_STATUS_BADGE[r.status]}>
                              {r.status.toUpperCase()}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right text-sm font-semibold tabular-nums">
                            {formatInr(r.totalAllocated)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {r.reverseReason
                              ? `Reversed: ${r.reverseReason}`
                              : r.runBy}
                          </TableCell>
                          <TableCell className="text-right">
                            {r.status === "posted" && canRunAllocations && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setReverseTarget(r)}
                              >
                                Reverse Run
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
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
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="skf-code">Code</Label>
                <Input
                  id="skf-code"
                  value={skfCode}
                  onChange={(e) => setSkfCode(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="skf-unit">Unit</Label>
                <Input
                  id="skf-unit"
                  value={skfUnit}
                  onChange={(e) => setSkfUnit(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="skf-name">Name</Label>
              <Input
                id="skf-name"
                value={skfName}
                onChange={(e) => setSkfName(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSkfOpen(false)}>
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
          <div className="space-y-3">
            <div className="space-y-1.5">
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
            <div className="space-y-1.5">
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
            <div className="space-y-1.5">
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
          <DialogFooter>
            <Button variant="outline" onClick={() => setValDialogOpen(false)}>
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
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cyc-name">Cycle Name</Label>
              <Input
                id="cyc-name"
                value={cycleName}
                onChange={(e) => setCycleName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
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
              <div className="space-y-1.5">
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

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Receivers</Label>
                <Button
                  size="xs"
                  variant="outline"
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
              <div className="space-y-2">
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
                        <SelectTrigger className="h-8 text-xs">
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
                        <SelectTrigger className="h-8 text-xs">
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
                          className="h-8 text-right text-xs tabular-nums"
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
                          <SelectTrigger className="h-8 text-xs">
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
                        size="icon-xs"
                        variant="ghost"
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
          <DialogFooter>
            <Button variant="outline" onClick={() => setCycleOpen(false)}>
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
          <div className="space-y-1.5">
            <Label htmlFor="rev-reason">Reversal Reason</Label>
            <Input
              id="rev-reason"
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="e.g. Updated April Sq Ft measurements"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReverseTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void handleReverseRun()}
              disabled={busyAction || !reverseReason.trim()}
            >
              Confirm Reversal
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
