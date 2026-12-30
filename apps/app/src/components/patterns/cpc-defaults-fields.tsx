"use client";

import * as React from "react";
import { InfoTooltip } from "@coridawn/ui/components/ui/info-tooltip";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import type { LedgerCcApplicability } from "@coridawn/services/accounts";
import type {
  AllocationTemplateDto,
  AnalysisMode,
  CostCentreRow,
  ProfitCentreRow,
} from "@coridawn/services/cpc";
import {
  getCpcBootstrapAction,
  listAllocationTemplatesAction,
} from "@/app/(shell)/accounting/cpc-actions";
import {
  CostCentrePicker,
  ProfitCentrePicker,
} from "@/components/patterns/centre-picker";
import { useOptionalShell } from "@/components/shell/shell-context";

interface CpcMasterLists {
  costCentres: CostCentreRow[];
  profitCentres: ProfitCentreRow[];
  trackCostCentres: boolean;
  trackProfitCentres: boolean;
}

export interface CpcDefaultsSectionProps {
  /** When false (CPC disabled on company), nothing renders and nothing fetches. */
  forceEnabled?: boolean;
  showModes?: boolean;
  allowInheritMode?: boolean;
  costCentreMode?: AnalysisMode | null;
  profitCentreMode?: AnalysisMode | null;
  onCostCentreModeChange?: (mode: AnalysisMode | null) => void;
  onProfitCentreModeChange?: (mode: AnalysisMode | null) => void;
  showCcApplicability?: boolean;
  ccApplicabilityOverride?: LedgerCcApplicability | null;
  onCcApplicabilityChange?: (val: LedgerCcApplicability | null) => void;
  showSplitTemplate?: boolean;
  defaultSplitTemplateId?: string | null;
  onDefaultSplitTemplateChange?: (id: string | null) => void;
  defaultCostCentreId: string | null;
  defaultProfitCentreId: string | null;
  onDefaultCostCentreChange: (id: string | null) => void;
  onDefaultProfitCentreChange: (id: string | null) => void;
  helperText?: string;
}

const MODE_LABELS: Record<AnalysisMode | "__inherit__", string> = {
  __inherit__: "Inherit from group",
  none: "Off (not required)",
  optional: "Optional",
  mandatory: "Mandatory on post",
};

const APPLICABILITY_LABELS: Record<
  LedgerCcApplicability | "__inherit__",
  string
> = {
  __inherit__: "Inherit from group",
  required: "Required",
  optional: "Optional",
  not_applicable: "Not Applicable (Resale/Control)",
  excluded: "Excluded",
};

function modeToApplicability(
  mode: AnalysisMode | null | undefined,
): LedgerCcApplicability | null {
  if (!mode) return null;
  if (mode === "mandatory") return "required";
  if (mode === "optional") return "optional";
  return "not_applicable";
}

export function CpcAnalysisDefaultsSection({
  forceEnabled,
  showModes = false,
  allowInheritMode = true,
  costCentreMode = null,
  profitCentreMode = null,
  onCostCentreModeChange,
  onProfitCentreModeChange,
  showCcApplicability = false,
  ccApplicabilityOverride = null,
  onCcApplicabilityChange,
  showSplitTemplate = false,
  defaultSplitTemplateId = null,
  onDefaultSplitTemplateChange,
  defaultCostCentreId,
  defaultProfitCentreId,
  onDefaultCostCentreChange,
  onDefaultProfitCentreChange,
  helperText,
}: CpcDefaultsSectionProps) {
  const shell = useOptionalShell();
  const cpcEnabled = forceEnabled ?? shell?.cpcEnabled ?? false;
  const [lists, setLists] = React.useState<CpcMasterLists | null>(null);
  const [splitTemplates, setSplitTemplates] = React.useState<
    AllocationTemplateDto[]
  >([]);
  const [aiPcFilled, setAiPcFilled] = React.useState(false);

  React.useEffect(() => {
    if (!cpcEnabled) return;
    let cancelled = false;
    void getCpcBootstrapAction().then((res) => {
      if (!cancelled && res.ok) {
        setLists({
          costCentres: res.data.costCentres,
          profitCentres: res.data.profitCentres,
          trackCostCentres: res.data.settings.trackCostCentres,
          trackProfitCentres: res.data.settings.trackProfitCentres,
        });
      }
    });
    if (showSplitTemplate) {
      void listAllocationTemplatesAction().then((res) => {
        if (!cancelled && res.ok) {
          setSplitTemplates(res.data.filter((t) => t.isActive));
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [cpcEnabled, showSplitTemplate]);

  if (!cpcEnabled) return null;

  const ccItems = lists?.costCentres ?? [];
  const pcItems = lists?.profitCentres.filter((p) => !p.isSystem) ?? [];
  const selectedCc = defaultCostCentreId
    ? ccItems.find((c) => c.id === defaultCostCentreId)
    : undefined;
  const cascadedPcSuggestion =
    selectedCc?.defaultProfitCentreId &&
    pcItems.some((p) => p.id === selectedCc.defaultProfitCentreId)
      ? {
          id: selectedCc.defaultProfitCentreId,
          confidenceLabel: "Linked",
          reason: `Default profit centre for "${selectedCc.name}"`,
        }
      : null;

  const resolvedCcApp: LedgerCcApplicability | "__inherit__" =
    ccApplicabilityOverride ??
    modeToApplicability(costCentreMode) ??
    (allowInheritMode ? "__inherit__" : "not_applicable");

  const selectedTemplate = defaultSplitTemplateId
    ? splitTemplates.find((t) => t.id === defaultSplitTemplateId)
    : undefined;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-3">
      <div className="flex items-center gap-1.5">
        <span className="text-xs font-medium text-foreground">
          Cost &amp; profit analysis
        </span>
        {helperText ? (
          <InfoTooltip
            content={helperText}
            label="About cost and profit analysis"
          />
        ) : null}
      </div>

      {showModes && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label className="text-xs">
              {showCcApplicability
                ? "Cost centre applicability"
                : "Cost centre rule"}
            </Label>
            {showCcApplicability ? (
              <Select
                value={resolvedCcApp}
                onValueChange={(val) => {
                  const next =
                    val === "__inherit__"
                      ? null
                      : ((val as LedgerCcApplicability) ?? null);
                  onCcApplicabilityChange?.(next);
                  if (onCostCentreModeChange) {
                    if (next === null) onCostCentreModeChange(null);
                    else if (next === "required")
                      onCostCentreModeChange("mandatory");
                    else if (next === "optional")
                      onCostCentreModeChange("optional");
                    else onCostCentreModeChange("none");
                  }
                }}
              >
                <SelectTrigger size="sm" aria-label="Cost centre applicability">
                  <SelectValue>
                    {APPLICABILITY_LABELS[resolvedCcApp]}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {allowInheritMode && (
                    <SelectItem value="__inherit__">
                      Inherit from group
                    </SelectItem>
                  )}
                  <SelectItem value="required">Required</SelectItem>
                  <SelectItem value="optional">Optional</SelectItem>
                  <SelectItem value="not_applicable">
                    Not Applicable (Resale/Control)
                  </SelectItem>
                  <SelectItem value="excluded">Excluded</SelectItem>
                </SelectContent>
              </Select>
            ) : (
              <Select
                value={
                  allowInheritMode
                    ? (costCentreMode ?? "__inherit__")
                    : (costCentreMode ?? "none")
                }
                onValueChange={(val) => {
                  if (!onCostCentreModeChange) return;
                  onCostCentreModeChange(
                    val === "__inherit__"
                      ? null
                      : ((val as AnalysisMode) ?? null),
                  );
                }}
              >
                <SelectTrigger size="sm" aria-label="Cost centre rule">
                  <SelectValue>
                    {
                      MODE_LABELS[
                        allowInheritMode
                          ? (costCentreMode ?? "__inherit__")
                          : (costCentreMode ?? "none")
                      ]
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {allowInheritMode && (
                    <SelectItem value="__inherit__">
                      Inherit from group
                    </SelectItem>
                  )}
                  <SelectItem value="none">Off (not required)</SelectItem>
                  <SelectItem value="optional">Optional</SelectItem>
                  <SelectItem value="mandatory">Mandatory on post</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <Label className="text-xs">Profit centre rule</Label>
            <Select
              value={
                allowInheritMode
                  ? (profitCentreMode ?? "__inherit__")
                  : (profitCentreMode ?? "none")
              }
              onValueChange={(val) => {
                if (!onProfitCentreModeChange) return;
                onProfitCentreModeChange(
                  val === "__inherit__"
                    ? null
                    : ((val as AnalysisMode) ?? null),
                );
              }}
            >
              <SelectTrigger size="sm" aria-label="Profit centre rule">
                <SelectValue>
                  {
                    MODE_LABELS[
                      allowInheritMode
                        ? (profitCentreMode ?? "__inherit__")
                        : (profitCentreMode ?? "none")
                    ]
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {allowInheritMode && (
                  <SelectItem value="__inherit__">
                    Inherit from group
                  </SelectItem>
                )}
                <SelectItem value="none">Off (not required)</SelectItem>
                <SelectItem value="optional">Optional</SelectItem>
                <SelectItem value="mandatory">Mandatory on post</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label className="text-xs">Default cost centre</Label>
          <CostCentrePicker
            costCentres={ccItems}
            value={defaultCostCentreId}
            onChange={(id, item) => {
              onDefaultCostCentreChange(id);
              if (
                item?.defaultProfitCentreId &&
                (!defaultProfitCentreId || aiPcFilled) &&
                pcItems.some((p) => p.id === item.defaultProfitCentreId)
              ) {
                onDefaultProfitCentreChange(item.defaultProfitCentreId);
                setAiPcFilled(true);
              }
            }}
            placeholder="None (derive on entry)"
            allowClear
            ariaLabel="Default cost centre"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label className="text-xs">Default profit centre</Label>
          <ProfitCentrePicker
            profitCentres={pcItems}
            value={defaultProfitCentreId}
            aiSuggested={aiPcFilled}
            suggested={cascadedPcSuggestion}
            onChange={(id) => {
              setAiPcFilled(false);
              onDefaultProfitCentreChange(id);
            }}
            placeholder="None (derive on entry)"
            allowClear
            ariaLabel="Default profit centre"
          />
        </div>
      </div>

      {showSplitTemplate && (
        <div className="flex flex-col gap-1">
          <Label className="text-xs">
            Default overhead split template (optional)
          </Label>
          <Select
            value={defaultSplitTemplateId ?? "__none__"}
            onValueChange={(val) => {
              onDefaultSplitTemplateChange?.(
                !val || val === "__none__" ? null : val,
              );
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label="Default overhead split template"
            >
              <SelectValue>
                {selectedTemplate
                  ? `${selectedTemplate.name} (${selectedTemplate.rows.length} cost centres)`
                  : defaultSplitTemplateId
                    ? "Selected overhead split template"
                    : "None (single cost centre or manual split)"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">
                None (single cost centre or manual split)
              </SelectItem>
              {splitTemplates.map((tpl) => (
                <SelectItem key={tpl.id} value={tpl.id}>
                  {tpl.name} ({tpl.rows.length}{" "}
                  {tpl.rows.length === 1 ? "cost centre" : "cost centres"})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            For shared expenses like Rent, Electricity, or Salaries —
            auto-splits across cost centres immediately when selected on a
            voucher.
          </p>
        </div>
      )}
    </div>
  );
}
