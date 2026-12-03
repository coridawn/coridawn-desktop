"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DEFAULT_DERIVATION_ORDER } from "@indisoftpro/services/cpc/types";
import type {
  AnalysisMode,
  BackfillPreviewResult,
  BudgetControlMode,
  CpcSettings,
  DerivationStep,
  ProfitCentreRow,
} from "@indisoftpro/services/cpc";
import type { AccountGroupRow } from "@indisoftpro/services/accounts";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import type { ColumnDef } from "@tanstack/react-table";
import type { DataGridFeatures } from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import { DataGridColumnHeader } from "@indisoftpro/ui/components/reui/data-grid/data-grid-column-header";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import { RecordDataGrid } from "@/components/patterns/record-data-grid";
import { ProfitCentrePicker } from "@/components/patterns/centre-picker";
import { useShell } from "@/components/shell/shell-context";
import {
  applyDefaultBackfillAction,
  previewDefaultBackfillAction,
  updateCpcSettingsAction,
  updateGroupAnalysisModesAction,
} from "@/app/(shell)/accounting/cpc-actions";

const STEP_LABELS: Record<DerivationStep, string> = {
  user: "Manual choice on entry",
  template: "Split template / rule",
  cost_centre_default_pc: "Cost centre's default profit centre",
  item: "Item or item group default",
  party: "Customer / supplier default",
  document: "Document header default",
  ledger: "Ledger or account group default",
  company: "Company default",
  unassigned: "System Unassigned fallback",
};

export interface GroupWithModes extends AccountGroupRow {
  costCentreMode?: AnalysisMode;
  profitCentreMode?: AnalysisMode;
}

export function CpcSettingsPanel({
  initialSettings,
  profitCentres,
  groups,
  canManage,
}: {
  initialSettings: CpcSettings;
  profitCentres: ProfitCentreRow[];
  groups: GroupWithModes[];
  canManage: boolean;
}) {
  const router = useRouter();
  const { hideAdvanced } = useShell();
  const [settings, setSettings] = React.useState<CpcSettings>(initialSettings);
  const [groupModes, setGroupModes] = React.useState<
    Record<string, { cc: AnalysisMode; pc: AnalysisMode }>
  >(() =>
    Object.fromEntries(
      groups.map((g) => [
        g.id,
        {
          cc:
            g.costCentreMode ?? (g.nature === "expense" ? "optional" : "none"),
          pc:
            g.profitCentreMode ??
            (g.nature === "income" || g.nature === "expense"
              ? "optional"
              : "none"),
        },
      ]),
    ),
  );
  const [saving, setSaving] = React.useState(false);
  const costTrackingActive =
    settings.costProfitCentresEnabled && settings.trackCostCentres;
  const profitTrackingActive =
    settings.costProfitCentresEnabled && settings.trackProfitCentres;
  const anyTrackingActive = costTrackingActive || profitTrackingActive;

  const handleSaveSettings = async (patch?: Partial<CpcSettings>) => {
    const next = { ...settings, ...(patch ?? {}) };
    setSettings(next);
    setSaving(true);
    try {
      const res = await updateCpcSettingsAction({
        costProfitCentresEnabled: next.costProfitCentresEnabled,
        trackCostCentres: next.trackCostCentres,
        trackProfitCentres: next.trackProfitCentres,
        trackCostCategories: next.trackCostCategories,
        cpcApplyFromDate: next.cpcApplyFromDate,
        defaultProfitCentreId: next.defaultProfitCentreId,
        allowMultiCentreSplits: next.allowMultiCentreSplits,
        budgetControlMode: next.budgetControlMode,
        cpcDerivationOrder: next.cpcDerivationOrder,
        cpcSplitRoundingRule: next.cpcSplitRoundingRule,
      });
      if (!res.ok) {
        toastManager.add({ title: res.error, type: "error" });
        return;
      }
      setSettings(res.data);
      toastManager.add({
        title: "Cost & profit centre settings saved.",
        type: "success",
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGroupModes = async () => {
    setSaving(true);
    try {
      const payload = Object.entries(groupModes).map(([groupId, modes]) => ({
        groupId,
        costCentreMode: modes.cc,
        profitCentreMode: modes.pc,
      }));
      const res = await updateGroupAnalysisModesAction(payload);
      if (!res.ok) {
        toastManager.add({ title: res.error, type: "error" });
        return;
      }
      toastManager.add({
        title: "Account group rules updated.",
        type: "success",
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const moveOrder = (index: number, delta: -1 | 1) => {
    const arr = [...settings.cpcDerivationOrder];
    const target = index + delta;
    if (target < 0 || target >= arr.length) return;
    const item = arr[index]!;
    arr[index] = arr[target]!;
    arr[target] = item;
    setSettings((s) => ({ ...s, cpcDerivationOrder: arr }));
  };

  return (
    <div className="flex flex-col gap-6">
      {settings.envKillSwitchActive && (
        <Alert variant="warning">
          <AlertDescription>
            Environment variable <code>NEXT_PUBLIC_CPC=off</code> is overriding
            tenant settings. Remove or set it to <code>on</code> to show CPC
            features.
          </AlertDescription>
        </Alert>
      )}

      <Frame>
        <FramePanel>
          <FrameHeader className="px-0 pt-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <FrameTitle>Cost & profit centres</FrameTitle>
                <FrameDescription>
                  Track where money is spent (cost centres) and which business
                  unit earns money (profit centres) without altering your
                  statutory Trial Balance or GST.
                </FrameDescription>
              </div>
              <Button
                variant="secondary"
                size="sm"
                render={<Link href="/accounting/cost-centres/wizard" />}
              >
                Open 3-step setup wizard
              </Button>
            </div>
          </FrameHeader>

          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-3">
              <div className="flex flex-col gap-0.5">
                <Label
                  htmlFor="cpc-master-toggle"
                  className="text-sm font-medium"
                >
                  Enable Cost & profit centres
                </Label>
                <span className="text-xs text-muted-foreground">
                  When off, your sidebar, voucher screens, and reports stay
                  unchanged. Saved preferences are retained, and dependent
                  options stay inactive until their required tracking is
                  enabled.
                </span>
              </div>
              <Switch
                id="cpc-master-toggle"
                checked={settings.costProfitCentresEnabled}
                disabled={!canManage || saving}
                onCheckedChange={(checked) =>
                  handleSaveSettings({ costProfitCentresEnabled: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-3">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="cpc-track-cc" className="text-sm font-medium">
                  Track costs by cost centre
                </Label>
                <span className="text-xs text-muted-foreground">
                  Where did the money go? Departments, projects, vehicles, or
                  campaigns.
                </span>
              </div>
              <Switch
                id="cpc-track-cc"
                checked={settings.trackCostCentres}
                disabled={
                  !canManage || saving || !settings.costProfitCentresEnabled
                }
                onCheckedChange={(checked) =>
                  setSettings((s) => ({ ...s, trackCostCentres: checked }))
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-3">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="cpc-track-pc" className="text-sm font-medium">
                  Track profit by profit centre
                </Label>
                <span className="text-xs text-muted-foreground">
                  Which part of the business makes money? Stores, branches, or
                  sales channels.
                </span>
              </div>
              <Switch
                id="cpc-track-pc"
                checked={settings.trackProfitCentres}
                disabled={
                  !canManage || saving || !settings.costProfitCentresEnabled
                }
                onCheckedChange={(checked) =>
                  setSettings((s) => ({ ...s, trackProfitCentres: checked }))
                }
              />
            </div>

            {!hideAdvanced && (
              <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-3">
                <div className="flex flex-col gap-0.5">
                  <Label
                    htmlFor="cpc-track-cat"
                    className="text-sm font-medium"
                  >
                    Track costs in more than one way (cost categories)
                  </Label>
                  <span className="text-xs text-muted-foreground">
                    Parallel Tally-style categories (e.g. Department and Project
                    on the same voucher line). Hidden in Simple mode.
                  </span>
                </div>
                <Switch
                  id="cpc-track-cat"
                  checked={settings.trackCostCategories}
                  disabled={!canManage || saving || !costTrackingActive}
                  onCheckedChange={(checked) =>
                    setSettings((s) => ({ ...s, trackCostCategories: checked }))
                  }
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-3">
              <div className="flex flex-col gap-0.5">
                <Label
                  htmlFor="cpc-multi-split"
                  className="text-sm font-medium"
                >
                  Allow splitting a line across multiple cost centres
                </Label>
                <span className="text-xs text-muted-foreground">
                  Split by amount, percentage, equal share, or saved templates
                  with paise-exact largest-remainder rounding.
                </span>
              </div>
              <Switch
                id="cpc-multi-split"
                checked={settings.allowMultiCentreSplits}
                disabled={!canManage || saving || !costTrackingActive}
                onCheckedChange={(checked) =>
                  setSettings((s) => ({
                    ...s,
                    allowMultiCentreSplits: checked,
                  }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cpc-apply-from">Apply rules from date</Label>
                <DateField
                  id="cpc-apply-from"
                  value={settings.cpcApplyFromDate ?? ""}
                  disabled={!canManage || !settings.costProfitCentresEnabled}
                  onChange={(val) =>
                    setSettings((s) => ({
                      ...s,
                      cpcApplyFromDate: (val ||
                        null) as CpcSettings["cpcApplyFromDate"],
                    }))
                  }
                />
                <span className="text-xs text-muted-foreground">
                  Entries earlier than this date never block on missing centres.
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label>Default profit centre</Label>
                <ProfitCentrePicker
                  profitCentres={profitCentres}
                  value={settings.defaultProfitCentreId}
                  allowClear={false}
                  disabled={!canManage || !profitTrackingActive}
                  onChange={(id) =>
                    setSettings((s) => ({ ...s, defaultProfitCentreId: id }))
                  }
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label>Budget control on posting</Label>
                <Select
                  value={settings.budgetControlMode}
                  disabled={!canManage || !anyTrackingActive}
                  onValueChange={(v) =>
                    setSettings((s) => ({
                      ...s,
                      budgetControlMode: (v as BudgetControlMode) ?? "off",
                    }))
                  }
                >
                  <SelectTrigger size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="off">Off (track only)</SelectItem>
                    <SelectItem value="warn">Warn when over budget</SelectItem>
                    <SelectItem value="block">
                      Block unless overridden
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                size="sm"
                disabled={!canManage || saving}
                onClick={() => handleSaveSettings()}
                loading={saving}
              >
                Save preferences
              </Button>
            </div>
          </div>
        </FramePanel>
      </Frame>

      <Frame>
        <FramePanel>
          <FrameHeader className="px-0 pt-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <FrameTitle>Mandatory rules by account group</FrameTitle>
                <FrameDescription>
                  Ledgers inherit their group rule unless overridden on the
                  ledger itself.
                </FrameDescription>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!canManage || saving || !anyTrackingActive}
                onClick={handleSaveGroupModes}
              >
                Save group rules
              </Button>
            </div>
          </FrameHeader>

          <RecordDataGrid
            data={groups}
            getRowId={(g) => g.id}
            emptyMessage="No account groups configured."
            columns={
              [
                {
                  id: "name",
                  accessorFn: (g) => g.name,
                  header: ({ column }) => (
                    <DataGridColumnHeader
                      column={column}
                      title="Account group"
                    />
                  ),
                  cell: ({ row }) => (
                    <span className="font-medium text-foreground">
                      {row.original.name}
                    </span>
                  ),
                },
                {
                  id: "nature",
                  accessorFn: (g) => g.nature,
                  header: ({ column }) => (
                    <DataGridColumnHeader column={column} title="Nature" />
                  ),
                  cell: ({ row }) => (
                    <Badge variant="secondary">{row.original.nature}</Badge>
                  ),
                },
                {
                  id: "ccRule",
                  header: "Cost centre rule",
                  enableSorting: false,
                  cell: ({ row }) => {
                    const g = row.original;
                    const state = groupModes[g.id] ?? {
                      cc: "none",
                      pc: "none",
                    };
                    return (
                      <Select
                        value={state.cc}
                        disabled={!canManage || saving || !costTrackingActive}
                        onValueChange={(val) =>
                          setGroupModes((prev) => ({
                            ...prev,
                            [g.id]: {
                              cc: (val as AnalysisMode) ?? "none",
                              pc: state.pc,
                            },
                          }))
                        }
                      >
                        <SelectTrigger size="sm" className="w-36">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Not applicable</SelectItem>
                          <SelectItem value="optional">Optional</SelectItem>
                          <SelectItem value="mandatory">Mandatory</SelectItem>
                        </SelectContent>
                      </Select>
                    );
                  },
                },
                {
                  id: "pcRule",
                  header: "Profit centre rule",
                  enableSorting: false,
                  cell: ({ row }) => {
                    const g = row.original;
                    const state = groupModes[g.id] ?? {
                      cc: "none",
                      pc: "none",
                    };
                    return (
                      <Select
                        value={state.pc}
                        disabled={!canManage || saving || !profitTrackingActive}
                        onValueChange={(val) =>
                          setGroupModes((prev) => ({
                            ...prev,
                            [g.id]: {
                              cc: state.cc,
                              pc: (val as AnalysisMode) ?? "none",
                            },
                          }))
                        }
                      >
                        <SelectTrigger size="sm" className="w-36">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Not applicable</SelectItem>
                          <SelectItem value="optional">Optional</SelectItem>
                          <SelectItem value="mandatory">Mandatory</SelectItem>
                        </SelectContent>
                      </Select>
                    );
                  },
                },
              ] satisfies ColumnDef<DataGridFeatures, GroupWithModes, unknown>[]
            }
          />
        </FramePanel>
      </Frame>

      {!hideAdvanced && (
        <Frame>
          <FramePanel>
            <FrameHeader className="px-0 pt-0">
              <FrameTitle>Automatic derivation precedence</FrameTitle>
              <FrameDescription>
                First matching source fills missing cost/profit centres without
                overriding manual choices. Split rounding uses largest remainder
                in paise.
              </FrameDescription>
            </FrameHeader>
            <div className="flex flex-col gap-2">
              {(settings.cpcDerivationOrder.length > 0
                ? settings.cpcDerivationOrder
                : DEFAULT_DERIVATION_ORDER
              ).map((step, index) => (
                <div
                  key={step}
                  className="flex items-center justify-between gap-2 rounded-control border border-border/60 px-3 py-2 text-sm"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-5 text-xs font-medium text-muted-foreground tabular-nums">
                      {index + 1}.
                    </span>
                    <span className="text-foreground">{STEP_LABELS[step]}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="tertiary"
                      size="sm"
                      disabled={!canManage || !anyTrackingActive || index === 0}
                      onClick={() => moveOrder(index, -1)}
                    >
                      Up
                    </Button>
                    <Button
                      type="button"
                      variant="tertiary"
                      size="sm"
                      disabled={
                        !canManage ||
                        !anyTrackingActive ||
                        index === settings.cpcDerivationOrder.length - 1
                      }
                      onClick={() => moveOrder(index, 1)}
                    >
                      Down
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </FramePanel>
        </Frame>
      )}

      {!hideAdvanced && settings.effectiveEnabled && (
        <GuidedBackfillCard canManage={canManage} />
      )}
    </div>
  );
}

function GuidedBackfillCard({ canManage }: { canManage: boolean }) {
  const today = React.useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [fromDate, setFromDate] = React.useState(`${today.slice(0, 4)}-04-01`);
  const [toDate, setToDate] = React.useState(today);
  const [preview, setPreview] = React.useState<BackfillPreviewResult | null>(
    null,
  );
  const [busy, setBusy] = React.useState(false);

  const handlePreview = async () => {
    setBusy(true);
    const res = await previewDefaultBackfillAction({ fromDate, toDate });
    setBusy(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    setPreview(res.data);
  };

  const handleApply = async () => {
    setBusy(true);
    const res = await applyDefaultBackfillAction({ fromDate, toDate });
    setBusy(false);
    if (!res.ok) {
      toastManager.add({ title: res.error, type: "error" });
      return;
    }
    toastManager.add({
      title: `Backfilled ${res.data.updatedLines} unallocated voucher lines.`,
      type: "success",
    });
    setPreview(null);
  };

  return (
    <Frame>
      <FramePanel className="space-y-4">
        <FrameHeader className="px-0 pt-0">
          <FrameTitle>Guided mid-year default backfill</FrameTitle>
          <FrameDescription>
            Safely fill Cost &amp; Profit Centres on prior unallocated P&amp;L
            entries using ledger, group, party, and company defaults. Existing
            tags and locked periods are never modified.
          </FrameDescription>
        </FrameHeader>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="bf-from" className="text-xs">
              From date
            </Label>
            <DateField
              id="bf-from"
              className="w-40"
              value={fromDate}
              onChange={setFromDate}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="bf-to" className="text-xs">
              To date
            </Label>
            <DateField
              id="bf-to"
              className="w-40"
              value={toDate}
              onChange={setToDate}
            />
          </div>
          {canManage && (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handlePreview()}
                disabled={busy}
              >
                Preview eligible entries
              </Button>
              {preview && preview.eligibleLines > 0 && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleApply()}
                  disabled={busy}
                >
                  Apply to {preview.eligibleLines} lines
                </Button>
              )}
            </>
          )}
        </div>

        {preview && (
          <Alert variant="info">
            <AlertDescription>
              Found{" "}
              <span className="font-medium tabular-nums">
                {preview.totalUnallocatedLines}
              </span>{" "}
              unallocated P&amp;L lines:{" "}
              <span className="font-medium tabular-nums">
                {preview.eligibleLines}
              </span>{" "}
              can be filled from defaults
              {preview.skippedLockedLines > 0
                ? `, and ${preview.skippedLockedLines} were skipped due to period lock (${preview.lockedUptoDate ?? ""}).`
                : "."}
            </AlertDescription>
          </Alert>
        )}
      </FramePanel>
    </Frame>
  );
}
