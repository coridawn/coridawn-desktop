"use client";

import * as React from "react";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  CheckIcon,
  PaletteIcon,
  SlidersIcon,
  SparklesIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { SettingRow } from "../rail/RailCard";
import {
  BUILTIN_TEMPLATES,
  getTemplateDefinition,
  normalizeTemplateId,
} from "../templates/registry";
import type { CanonicalTemplateId, InvoiceStyleConfig } from "../../types";

const ACCENT_SWATCHES: readonly {
  id: InvoiceStyleConfig["accentColor"];
  name: string;
  swatchClass: string;
}[] = [
  { id: "slate", name: "Slate", swatchClass: "bg-foreground" },
  { id: "blue", name: "Blue", swatchClass: "bg-info" },
  { id: "emerald", name: "Emerald", swatchClass: "bg-success" },
  { id: "indigo", name: "Indigo", swatchClass: "bg-ai" },
  { id: "amber", name: "Amber", swatchClass: "bg-warning" },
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
  const canonicalId = normalizeTemplateId(styleConfig.templateId);
  const currentTmpl = getTemplateDefinition(canonicalId);
  const isThermal = currentTmpl.paperSpec.size.startsWith("Thermal");
  const templates = Object.values(BUILTIN_TEMPLATES);

  const handleSelectTemplate = (templateId: CanonicalTemplateId) => {
    const def = getTemplateDefinition(templateId);
    onStyleConfigChange({
      ...styleConfig,
      templateId,
      showHsnSummary: def.showHsnSummary,
      showBankDetails: def.showBankDetails,
      showUpiQr: def.showUpiQr,
      showSignatureBlock: def.showSignature,
      showHsnColumn: templateId !== "minimal-service-proforma" && templateId !== "thermal-pos-80mm",
    });
  };

  return (
    <div className={cn("flex flex-col gap-4 text-caption", className)}>
      {/* 1. Active Template & Instant 4-Template Switcher */}
      <section
        aria-label="Document templates"
        className="rounded-card border border-border bg-surface p-4 shadow-(--p-shadow-section)"
      >
        <div className="flex items-center justify-between pb-2.5 border-b border-border">
          <div className="flex items-center gap-2">
            <PaletteIcon className="size-4 text-info-foreground" />
            <h3 className="text-label font-semibold text-foreground">
              Document Template
            </h3>
          </div>
          <Badge variant="secondary" radius="full">
            {isThermal ? "80mm Thermal" : "A4 · 210 × 297 mm"}
          </Badge>
        </div>

        <div className="mt-3 space-y-1.5">
          {templates.map((tpl) => {
            const isSelected = canonicalId === tpl.id;
            return (
              <Button
                key={tpl.id}
                type="button"
                variant="ghost"
                data-testid={`inspector-template-${tpl.id}`}
                onClick={() => handleSelectTemplate(tpl.id as CanonicalTemplateId)}
                className={cn(
                  "h-auto w-full justify-between rounded-control border px-3 py-2 text-left font-normal transition-colors",
                  isSelected
                    ? "border-focus bg-badge-info/20 text-foreground"
                    : "border-border bg-card text-foreground hover:bg-surface-hover",
                )}
              >
                <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                  <span className="text-label font-semibold text-foreground truncate max-w-full">
                    {tpl.name}
                  </span>
                  <span className="text-caption text-muted-foreground line-clamp-1">
                    {tpl.paperSpec.size === "Thermal80" ? "80mm Roll" : "A4 Sheet"} · {tpl.category.toUpperCase()}
                  </span>
                </div>
                {isSelected && <CheckIcon className="size-4 shrink-0 text-info" />}
              </Button>
            );
          })}
        </div>

        <div className="mt-3 flex gap-2">
          {onOpenGallery && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onOpenGallery}
              className="h-(--control-h-compact) flex-1 text-caption gap-1.5 font-medium"
            >
              <SparklesIcon className="size-3.5" />
              <span>Template Gallery</span>
            </Button>
          )}

          {onOpenEditor && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onOpenEditor}
              className="h-(--control-h-compact) flex-1 text-caption gap-1.5 font-medium"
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
        className="rounded-card border border-border bg-surface p-4 shadow-(--p-shadow-section)"
      >
        <h3 className="text-label font-semibold text-foreground pb-1">
          Document Accent Color
        </h3>
        <p className="text-caption text-muted-foreground mb-2.5">
          Applied to divider rules, badges, and header accents.
        </p>

        <div className="flex items-center gap-2.5 pt-1">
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
                "size-7 rounded-full border-0 p-0 transition-transform hover:scale-110",
                swatch.swatchClass,
                styleConfig.accentColor === swatch.id
                  ? "ring-2 ring-focus ring-offset-2 scale-105"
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
        className="rounded-card border border-border bg-surface p-4 shadow-(--p-shadow-section)"
      >
        <h3 className="text-label font-semibold text-foreground pb-2">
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
