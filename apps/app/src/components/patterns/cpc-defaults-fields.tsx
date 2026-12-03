"use client";

import * as React from "react";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import type {
  AnalysisMode,
  CostCentreRow,
  ProfitCentreRow,
} from "@indisoftpro/services/cpc";
import { getCpcBootstrapAction } from "@/app/(shell)/accounting/cpc-actions";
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

export function CpcAnalysisDefaultsSection({
  forceEnabled,
  showModes = false,
  allowInheritMode = true,
  costCentreMode = null,
  profitCentreMode = null,
  onCostCentreModeChange,
  onProfitCentreModeChange,
  defaultCostCentreId,
  defaultProfitCentreId,
  onDefaultCostCentreChange,
  onDefaultProfitCentreChange,
  helperText,
}: CpcDefaultsSectionProps) {
  const shell = useOptionalShell();
  const cpcEnabled = forceEnabled ?? shell?.cpcEnabled ?? false;
  const [lists, setLists] = React.useState<CpcMasterLists | null>(null);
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
    return () => {
      cancelled = true;
    };
  }, [cpcEnabled]);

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

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-3">
      <div className="flex flex-col gap-0.5">
        <span className="text-xs font-medium text-foreground">
          Cost &amp; profit analysis
        </span>
        {helperText && (
          <p className="text-xs text-muted-foreground">{helperText}</p>
        )}
      </div>

      {showModes && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Cost centre rule</Label>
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
    </div>
  );
}
