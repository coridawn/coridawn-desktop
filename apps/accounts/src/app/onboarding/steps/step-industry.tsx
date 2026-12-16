"use client";

import * as React from "react";
import type { AiTailorResult } from "@coridawn/services";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Label } from "@coridawn/ui/components/ui/label";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { Textarea } from "@coridawn/ui/components/ui/textarea";
import { MagicWandIcon as MagicWandDuotoneIcon } from "@coridawn/ui/components/ui/icons/duotone";
import {
  ArrowRightIcon,
  CheckIcon,
  MagicWandIcon,
  SparkleIcon,
} from "@coridawn/ui/components/ui/icons/fill";
import { cn } from "@coridawn/ui/lib/utils";
import type { OnboardingWizardState } from "../types";

const INDUSTRY_CATEGORIES = [
  { id: "retail", label: "Retail & Shop" },
  { id: "wholesale", label: "Wholesale & Distribution" },
  { id: "supermarket", label: "Kirana & Supermarket" },
  { id: "pharmacy", label: "Medical & Pharmacy" },
  { id: "electronics", label: "Electronics & Mobile" },
  { id: "hardware", label: "Hardware & Building" },
  { id: "manufacturing", label: "Manufacturing" },
  { id: "textiles", label: "Garments & Textiles" },
  { id: "services", label: "Professional Services" },
  { id: "agency", label: "IT & Agency" },
  { id: "restaurant", label: "Restaurant & Bakery" },
  { id: "online", label: "E-Commerce Seller" },
] as const;

export function StepIndustry({
  state,
  onPatch,
  onContinue,
}: {
  state: OnboardingWizardState;
  onPatch: (patch: Partial<OnboardingWizardState>) => void;
  onContinue: () => void;
}) {
  const [tailorBusy, setTailorBusy] = React.useState(false);
  const lastSignatureRef = React.useRef<string>("");

  const runAiTailor = React.useCallback(
    async (tags: string[], description: string, signal?: AbortSignal) => {
      setTailorBusy(true);
      try {
        const res = await fetch("/api/onboarding/ai-tailor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal,
          body: JSON.stringify({
            industryTags: tags,
            description: description.trim() || undefined,
            stateCode: state.stateCode,
          }),
        });
        if (!res.ok || signal?.aborted) return;
        const json = (await res.json()) as { ok?: boolean } & AiTailorResult;
        if (!signal?.aborted) {
          onPatch({
            aiTailorResult: {
              source: json.source,
              suggestedCategories: json.suggestedCategories ?? [],
              defaultGstRates: json.defaultGstRates ?? [5, 12, 18],
              unitsOfMeasure: json.unitsOfMeasure ?? ["NOS", "PCS"],
              enableBatches: Boolean(json.enableBatches),
              enableSerialNumbers: Boolean(json.enableSerialNumbers),
              enableCostCenters: Boolean(json.enableCostCenters),
              sampleLedgers: json.sampleLedgers ?? [],
              friendlySummary: json.friendlySummary ?? "",
            },
          });
        }
      } catch {
        // Non-blocking fallback
      } finally {
        if (!signal?.aborted) setTailorBusy(false);
      }
    },
    [onPatch, state.stateCode],
  );

  // Auto-tailor when category tags or description change (debounced)
  React.useEffect(() => {
    const sig = JSON.stringify({
      t: state.industryTags,
      d: state.industryDescription.trim(),
    });
    if (sig === lastSignatureRef.current) return;
    if (
      state.industryTags.length === 0 &&
      state.industryDescription.trim().length < 4
    ) {
      return;
    }

    const controller = new AbortController();
    const delay = state.industryDescription.trim() ? 550 : 250;
    const timer = window.setTimeout(() => {
      lastSignatureRef.current = sig;
      void runAiTailor(
        state.industryTags,
        state.industryDescription,
        controller.signal,
      );
    }, delay);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [runAiTailor, state.industryDescription, state.industryTags]);

  const toggleTag = (id: string) => {
    const exists = state.industryTags.includes(id);
    const next = exists
      ? state.industryTags.length > 1
        ? state.industryTags.filter((t) => t !== id)
        : state.industryTags
      : [...state.industryTags, id];
    onPatch({ industryTags: next });
  };

  const presets = state.aiTailorResult;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex size-11 items-center justify-center rounded-2xl bg-ai-field-bg text-ai">
          <MagicWandDuotoneIcon className="size-9" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          What do you sell or deliver?
        </h1>
        <p className="text-sm text-muted-foreground">
          Pick your categories or describe your business — Coridawn AI sets your
          GST rates, UQC units, and ledgers automatically.
        </p>
      </div>

      {/* Multi-select Tactile Category Cards */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {INDUSTRY_CATEGORIES.map((cat) => {
          const isSelected = state.industryTags.includes(cat.id);
          return (
            <Button
              key={cat.id}
              type="button"
              variant="tertiary"
              aria-pressed={isSelected}
              onClick={() => toggleTag(cat.id)}
              className={cn(
                "h-auto min-h-11 justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-medium whitespace-normal transition-colors",
                isSelected
                  ? "border-primary bg-sky-50 text-sky-900 ring-1 ring-primary hover:bg-sky-100/70"
                  : "border-border bg-card text-foreground hover:border-border-strong hover:bg-surface-hover",
              )}
            >
              <span>{cat.label}</span>
              {isSelected && (
                <CheckIcon
                  className="size-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
              )}
            </Button>
          );
        })}
      </div>

      {/* Orchid AI Natural-Language Box */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-ai-field-border bg-ai-field-bg/45 p-4">
        <div className="flex items-center justify-between gap-2">
          <Label
            htmlFor="onb-ai-desc"
            className="flex items-center gap-1.5 text-xs font-semibold text-ai"
          >
            <SparkleIcon className="size-4 shrink-0" aria-hidden="true" />
            <span>Or describe what you sell in English or Hinglish</span>
          </Label>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            loading={tailorBusy}
            onClick={() => {
              lastSignatureRef.current = JSON.stringify({
                t: state.industryTags,
                d: state.industryDescription.trim(),
              });
              void runAiTailor(state.industryTags, state.industryDescription);
            }}
            className="gap-1"
          >
            <MagicWandIcon className="size-3.5 text-ai" aria-hidden="true" />
            <span>Tailor</span>
          </Button>
        </div>

        <Textarea
          id="onb-ai-desc"
          rows={2}
          placeholder='e.g. "wholesale mobile accessories and repair" or "dawai aur surgical items ki dukaan"'
          value={state.industryDescription}
          onChange={(e) => onPatch({ industryDescription: e.target.value })}
          className="bg-surface text-sm"
        />

        {/* Live AI Preview Strip */}
        {tailorBusy ? (
          <div className="flex flex-col gap-1.5 pt-1">
            <Skeleton className="h-4 w-3/4" />
            <div className="flex gap-1.5">
              <Skeleton className="h-5 w-14 rounded-full" />
              <Skeleton className="h-5 w-14 rounded-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
          </div>
        ) : presets ? (
          <div className="flex flex-col gap-2.5 rounded-xl border border-ai-field-border bg-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-foreground">
                {presets.friendlySummary}
              </p>
              <Badge variant="ai-light" size="xs">
                {presets.source === "ai" ? "Gemini AI" : "Smart Preset"}
              </Badge>
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs">
              {presets.defaultGstRates.map((rate) => (
                <Badge key={`rate-${rate}`} variant="info-light" size="xs">
                  {rate}% GST
                </Badge>
              ))}
              {presets.unitsOfMeasure.map((u) => (
                <Badge key={`uqc-${u}`} variant="secondary" size="xs">
                  Unit: {u}
                </Badge>
              ))}
              {presets.enableBatches && (
                <Badge variant="success-light" size="xs">
                  Batch &amp; Expiry
                </Badge>
              )}
              {presets.enableSerialNumbers && (
                <Badge variant="success-light" size="xs">
                  IMEI / Serials
                </Badge>
              )}
              {presets.enableCostCenters && (
                <Badge variant="success-light" size="xs">
                  Cost Centres
                </Badge>
              )}
            </div>

            {presets.sampleLedgers.length > 0 && (
              <p className="text-2xs text-muted-foreground">
                Pre-creating ledgers:{" "}
                <span className="font-medium text-foreground">
                  {presets.sampleLedgers.map((l) => l.name).join(" · ")}
                </span>
              </p>
            )}
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-end pt-2">
        <Button
          type="button"
          size="md"
          variant="primary"
          onClick={onContinue}
          className="gap-2 rounded-xl px-6"
        >
          <span>Continue</span>
          <ArrowRightIcon className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
