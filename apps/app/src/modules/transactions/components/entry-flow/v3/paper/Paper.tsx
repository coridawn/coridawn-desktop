"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import {
  isThermalTemplate,
  normalizeTemplateId,
  type CanonicalTemplateId,
} from "../templates/registry";
import {
  getAccessibleCustomAccentColor,
  isBuiltInAccentColor,
  type BuiltInAccentColor,
  type InvoiceAccentColor,
} from "../../accent-color";

export type PaperAccentColor = InvoiceAccentColor;

export interface PaperProps {
  children?: React.ReactNode;
  header?: React.ReactNode;
  /** Optional party & metadata block rendered inside Card 1 in fullWidth Edit mode, and above line items in print/preview. */
  meta?: React.ReactNode;
  footer?: React.ReactNode;
  templateId?: string;
  accentColor?: PaperAccentColor;
  density?: "compact" | "default" | "comfortable" | "spacious";
  className?: string;
  pageNumber?: number;
  totalPages?: number;
  isPosted?: boolean;
  /** When true, renders full-width elevated workspace cards instead of a fixed 210mm A4 sheet. */
  fullWidth?: boolean;
}

const ACCENT_SURFACE_CLASSES: Record<
  BuiltInAccentColor,
  { bar: string; tint: string; rule: string; labelColor: string }
> = {
  slate: {
    bar: "bg-paper-label",
    tint: "bg-paper-accent",
    rule: "border-paper-foreground",
    labelColor: "var(--paper-foreground)",
  },
  blue: {
    bar: "bg-info",
    tint: "bg-info-soft",
    rule: "border-info",
    labelColor: "var(--info)",
  },
  emerald: {
    bar: "bg-success",
    tint: "bg-success-soft",
    rule: "border-success",
    labelColor: "var(--success)",
  },
  indigo: {
    bar: "bg-badge-ai-foreground",
    tint: "bg-badge-ai",
    rule: "border-badge-ai-foreground",
    labelColor: "var(--ai)",
  },
  amber: {
    bar: "bg-warning",
    tint: "bg-warning-soft",
    rule: "border-warning",
    labelColor: "var(--warning)",
  },
};

function getTemplateFrameClasses(
  canonical: CanonicalTemplateId,
  accent: BuiltInAccentColor,
  hasCustomAccent: boolean,
) {
  switch (canonical) {
    case "thermal-pos-58mm":
      return {
        sheetClass:
          "w-[276px] max-w-[276px] min-h-[420px] h-auto overflow-visible mx-auto tabular-nums rounded-sm shadow-(--p-shadow-paper)",
        bodyClass: "px-3 py-4 flex flex-col gap-2.5",
        showTopBar: false,
        pageSizeRule: "thermal-58" as const,
      };
    case "thermal-pos-80mm":
      return {
        sheetClass:
          "w-[380px] max-w-[380px] min-h-[560px] h-auto overflow-visible mx-auto tabular-nums rounded-sm shadow-(--p-shadow-paper)",
        bodyClass: "px-5 py-6 flex flex-col gap-3",
        showTopBar: false,
        pageSizeRule: "thermal-80" as const,
      };
    case "classic-tally-gst":
      return {
        sheetClass: cn(
          "w-[794px] min-h-[1123px] h-auto overflow-visible rounded-none shadow-(--p-shadow-paper)",
          hasCustomAccent ? "border" : ACCENT_SURFACE_CLASSES[accent].rule,
        ),
        bodyClass: "p-6 flex flex-col gap-4",
        showTopBar: false,
        pageSizeRule: "a4-portrait" as const,
      };
    case "minimal-service-proforma":
      return {
        sheetClass:
          "w-[794px] min-h-[1123px] h-auto overflow-visible rounded-sm shadow-(--p-shadow-paper)",
        bodyClass: "px-12 py-11 flex flex-col gap-6",
        showTopBar: true,
        pageSizeRule: "a4-portrait" as const,
      };
    case "modern-gst-a4":
    default:
      return {
        sheetClass:
          "w-[794px] min-h-[1123px] h-auto overflow-visible rounded-sm shadow-(--p-shadow-paper)",
        bodyClass: "px-11 py-9 flex flex-col gap-5",
        showTopBar: true,
        pageSizeRule: "a4-portrait" as const,
      };
  }
}

export function Paper({
  children,
  header,
  meta,
  footer,
  templateId = "modern-gst-a4",
  accentColor = "blue",
  density = "default",
  className,
  pageNumber = 1,
  totalPages = 1,
  isPosted = false,
  fullWidth = false,
}: PaperProps) {
  const canonicalTemplate = normalizeTemplateId(templateId);
  const builtInAccent: BuiltInAccentColor = isBuiltInAccentColor(accentColor)
    ? accentColor
    : "blue";
  const customAccent = isBuiltInAccentColor(accentColor)
    ? null
    : getAccessibleCustomAccentColor(accentColor);
  const accent = ACCENT_SURFACE_CLASSES[builtInAccent];
  const frame = getTemplateFrameClasses(
    canonicalTemplate,
    builtInAccent,
    Boolean(customAccent),
  );
  const paperStyle: React.CSSProperties & {
    "--paper-accent-color": string;
  } = {
    "--paper-accent-color": customAccent?.color ?? accent.labelColor,
  };
  if (customAccent) paperStyle.borderColor = customAccent.color;

  const densityGap =
    density === "compact"
      ? "gap-3"
      : density === "spacious" || density === "comfortable"
        ? "gap-6"
        : undefined;

  const isThermal = isThermalTemplate(canonicalTemplate);

  if (fullWidth) {
    return (
      <article
        data-testid="voucher-paper"
        data-layout="workspace"
        data-template-id={canonicalTemplate}
        data-accent={customAccent?.color ?? builtInAccent}
        data-posted={isPosted ? "true" : "false"}
        style={paperStyle}
        className={cn(
          "relative flex w-full max-w-none flex-col gap-4 bg-transparent text-foreground",
          className,
        )}
      >
        {(header || meta) && (
          <section className="rounded-xl bg-card p-5 shadow-container">
            {header}
            {meta}
          </section>
        )}
        <section className="overflow-visible rounded-xl bg-card p-5 shadow-container">
          {children}
        </section>
        {footer && (
          <section className="rounded-xl bg-card p-5 shadow-container">
            {footer}
          </section>
        )}
      </article>
    );
  }

  return (
    <article
      data-testid="voucher-paper"
      data-print-root
      data-print-paper={frame.pageSizeRule}
      data-template-id={canonicalTemplate}
      data-accent={customAccent?.color ?? builtInAccent}
      data-posted={isPosted ? "true" : "false"}
      style={paperStyle}
      className={cn(
        "voucher-a4-sheet relative flex flex-col bg-paper text-paper-foreground print:w-full print:min-h-0 print:border-0 print:shadow-none",
        frame.sheetClass,
        className,
      )}
    >
      {/* Crisp top hairline accent bar for FreshBooks / Minimal editorial templates */}
      {frame.showTopBar && (
        <div
          className={cn("h-1 w-full shrink-0", !customAccent && accent.bar)}
          style={
            customAccent ? { backgroundColor: customAccent.color } : undefined
          }
          aria-hidden="true"
        />
      )}

      {/* Perforated receipt header notch for Thermal POS */}
      {isThermal && (
        <div
          className="w-full border-b border-solid border-paper-border py-1 text-center text-caption tracking-widest text-paper-muted"
          aria-hidden="true"
        >
          ----------------------------------------
        </div>
      )}

      <div
        className={cn(
          "flex-1 flex flex-col print:p-0 print:gap-2",
          frame.bodyClass,
          densityGap,
        )}
      >
        {header && <div className="shrink-0">{header}</div>}

        <div className="flex-1 flex flex-col gap-5 print:flex-none print:gap-2">
          {meta}
          {children}
        </div>

        {footer && (
          <div
            data-print-keep=""
            className={cn(
              "mt-auto shrink-0 pt-5 print:mt-2 print:pt-2",
              isThermal
                ? "border-t border-solid border-paper-border"
                : canonicalTemplate === "classic-tally-gst"
                  ? "border-t border-paper-foreground"
                  : "border-t border-paper-border",
            )}
          >
            {footer}
          </div>
        )}

        {totalPages > 1 && (
          <div className="pt-3 border-t border-paper-border/60 flex items-center justify-between text-caption text-paper-muted tabular-nums">
            <span>Coridawn GST Document</span>
            <span>
              Page {pageNumber} of {totalPages}
            </span>
          </div>
        )}
      </div>

      {isThermal && (
        <div
          className="w-full border-t border-solid border-paper-border py-1 text-center text-caption tracking-widest text-paper-muted"
          aria-hidden="true"
        >
          ----------------------------------------
        </div>
      )}
    </article>
  );
}
