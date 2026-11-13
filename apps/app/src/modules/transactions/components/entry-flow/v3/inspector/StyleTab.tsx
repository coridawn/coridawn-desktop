"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  PaletteIcon,
  SlidersIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { SettingRow } from "../rail/RailCard";
import { getTemplateDefinition } from "../templates/registry";
import type { InvoiceStyleConfig } from "../../types";

const ACCENT_SWATCHES: readonly {
  id: InvoiceStyleConfig["accentColor"];
  name: string;
  bgClass: string;
}[] = [
  { id: "slate", name: "Slate", bgClass: "bg-slate-700" },
  { id: "blue", name: "Blue", bgClass: "bg-blue-600" },
  { id: "emerald", name: "Emerald", bgClass: "bg-emerald-600" },
  { id: "indigo", name: "Indigo", bgClass: "bg-indigo-600" },
  { id: "amber", name: "Amber", bgClass: "bg-amber-600" },
] as const;

export interface StyleTabProps {
  styleConfig: InvoiceStyleConfig;
  onStyleConfigChange: (cfg: InvoiceStyleConfig) => void;
  hasBankConfigured?: boolean;
  hasUpiConfigured?: boolean;
  onOpenGallery?: () => void;
  onOpenEditor?: () => void;
  className?: string;
}

export function StyleTab({
  styleConfig,
  onStyleConfigChange,
  hasBankConfigured = true,
  hasUpiConfigured = true,
  onOpenGallery,
  onOpenEditor,
  className,
}: StyleTabProps) {
  const currentTmpl = getTemplateDefinition(styleConfig.templateId);
  const isThermal = currentTmpl.paperSpec.size.startsWith("Thermal");

  return (
    <div className={cn("flex flex-col gap-4 text-xs", className)}>
      {/* 1. Current Template Thumbnail & Details Card */}
      <section
        aria-label="Current document template"
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-zinc-800/80">
          <div className="flex items-center gap-2">
            <PaletteIcon className="size-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Active Template
            </h3>
          </div>
          <Badge variant="secondary">
            {isThermal ? "Thermal POS Roll" : `${currentTmpl.paperSpec.size} · 210 × 297 mm`}
          </Badge>
        </div>

        {/* Mini Preview Thumbnail Box */}
        <div className="mt-3 flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/40">
          <div
            className={cn(
              "flex shrink-0 items-center justify-center rounded border border-slate-300 bg-white shadow-2xs dark:border-zinc-700 dark:bg-zinc-900",
              isThermal ? "h-14 w-8" : "h-14 w-10",
            )}
          >
            <div className="flex flex-col items-center gap-1 p-1 w-full">
              <div className="h-1 w-4/5 rounded bg-blue-500" />
              <div className="h-0.5 w-full bg-slate-200 dark:bg-zinc-700" />
              <div className="h-0.5 w-3/4 bg-slate-200 dark:bg-zinc-700" />
              <div className="h-0.5 w-full bg-slate-200 dark:bg-zinc-700" />
            </div>
          </div>

          <div className="flex flex-col min-w-0 flex-1">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {currentTmpl.name}
            </span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2">
              {currentTmpl.description}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-3 flex gap-2">
          {onOpenGallery && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onOpenGallery}
              className="h-8 flex-1 text-xs gap-1.5 font-medium"
            >
              <SparklesIcon className="size-3.5" />
              <span>Open Gallery</span>
            </Button>
          )}

          {onOpenEditor && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onOpenEditor}
              className="h-8 flex-1 text-xs gap-1.5 font-medium"
            >
              <SlidersIcon className="size-3.5" />
              <span>Customize</span>
            </Button>
          )}
        </div>
      </section>

      {/* 2. Accent Color Swatches Card */}
      <section
        aria-label="Color theme"
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 pb-2">
          Document Accent Color
        </h3>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-2">
          Applied to headers, borders, highlights, and the primary document branding.
        </p>

        <div className="flex items-center gap-2 pt-1">
          {ACCENT_SWATCHES.map((swatch) => (
            <Button
              key={swatch.id}
              type="button"
              variant="ghost"
              size="icon"
              onClick={() =>
                onStyleConfigChange({
                  ...styleConfig,
                  accentColor: swatch.id,
                })
              }
              className={cn(
                "size-7 rounded-full p-0 transition-transform hover:scale-110",
                swatch.bgClass,
                styleConfig.accentColor === swatch.id
                  ? "ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-zinc-900 scale-105"
                  : "opacity-80 hover:opacity-100",
              )}
              title={swatch.name}
              aria-label={`Select ${swatch.name} accent`}
            />
          ))}
        </div>
      </section>

      {/* 3. Document Section Visibility Card */}
      <section
        aria-label="Document sections"
        className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900/90"
      >
        <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 pb-2">
          Document Sections
        </h3>

        <SettingRow
          label="Show HSN/SAC summary"
          description="Statutory tax breakdown table"
          control={
            <Switch
              aria-label="Show HSN/SAC summary"
              checked={styleConfig.showHsnSummary}
              onCheckedChange={(c) =>
                onStyleConfigChange({
                  ...styleConfig,
                  showHsnSummary: Boolean(c),
                })
              }
            />
          }
        />

        <SettingRow
          label="Show bank & UPI details"
          description={hasBankConfigured ? "Payment instructions on invoice" : "Add bank details in profile first"}
          control={
            <Switch
              data-testid="toggle-bank"
              aria-label="Show bank & UPI details"
              checked={Boolean(styleConfig.showBankDetails && hasBankConfigured)}
              disabled={!hasBankConfigured}
              onCheckedChange={(c) =>
                onStyleConfigChange({
                  ...styleConfig,
                  showBankDetails: Boolean(c),
                })
              }
            />
          }
        />

        <SettingRow
          label="Show UPI QR code"
          description={hasUpiConfigured ? "Scan-to-pay QR on document" : "Add UPI ID in profile first"}
          control={
            <Switch
              data-testid="toggle-upi"
              aria-label="Show UPI QR code"
              checked={Boolean(styleConfig.showUpiQr && hasUpiConfigured)}
              disabled={!hasUpiConfigured}
              onCheckedChange={(c) =>
                onStyleConfigChange({
                  ...styleConfig,
                  showUpiQr: Boolean(c),
                })
              }
            />
          }
        />

        <SettingRow
          label="Authorised signatory block"
          description="Signatory seal & signature slot"
          control={
            <Switch
              aria-label="Authorised signatory block"
              checked={styleConfig.showSignatureBlock}
              onCheckedChange={(c) =>
                onStyleConfigChange({
                  ...styleConfig,
                  showSignatureBlock: Boolean(c),
                })
              }
            />
          }
        />
      </section>
    </div>
  );
}
