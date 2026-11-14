"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { normalizeTemplateId, type CanonicalTemplateId } from "../templates/registry";

export type PaperAccentColor = "slate" | "blue" | "emerald" | "indigo" | "amber";

export interface PaperProps {
  children?: React.ReactNode;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  templateId?: string;
  accentColor?: PaperAccentColor;
  density?: "compact" | "default" | "comfortable" | "spacious";
  className?: string;
  pageNumber?: number;
  totalPages?: number;
  isPosted?: boolean;
}

const ACCENT_SURFACE_CLASSES: Record<
  PaperAccentColor,
  { bar: string; tint: string; rule: string }
> = {
  slate: {
    bar: "bg-paper-foreground",
    tint: "bg-paper-accent",
    rule: "border-paper-foreground",
  },
  blue: {
    bar: "bg-info",
    tint: "bg-info-soft",
    rule: "border-info",
  },
  emerald: {
    bar: "bg-success",
    tint: "bg-success-soft",
    rule: "border-success",
  },
  indigo: {
    bar: "bg-badge-ai-foreground",
    tint: "bg-badge-ai",
    rule: "border-badge-ai-foreground",
  },
  amber: {
    bar: "bg-warning",
    tint: "bg-warning-soft",
    rule: "border-warning",
  },
};

function getTemplateFrameClasses(canonical: CanonicalTemplateId, accent: PaperAccentColor) {
  switch (canonical) {
    case "thermal-pos-80mm":
      return {
        sheetClass:
          "w-[380px] max-w-[380px] min-h-[560px] h-auto overflow-visible mx-auto font-mono rounded-sm border border-dashed border-paper-border shadow-(--p-shadow-paper)",
        bodyClass: "px-5 py-6 flex flex-col gap-3",
        showTopBar: false,
        pageSizeRule: "thermal",
      };
    case "classic-tally-gst":
      return {
        sheetClass: cn(
          "w-[794px] min-h-[1123px] h-auto overflow-visible rounded-none border-2 shadow-(--p-shadow-paper)",
          ACCENT_SURFACE_CLASSES[accent].rule,
        ),
        bodyClass: "p-6 flex flex-col gap-4",
        showTopBar: false,
        pageSizeRule: "a4",
      };
    case "minimal-service-proforma":
      return {
        sheetClass:
          "w-[794px] min-h-[1123px] h-auto overflow-visible rounded-sm border border-paper-border shadow-(--p-shadow-paper)",
        bodyClass: "px-12 py-11 flex flex-col gap-6",
        showTopBar: true,
        pageSizeRule: "a4",
      };
    case "modern-gst-a4":
    default:
      return {
        sheetClass:
          "w-[794px] min-h-[1123px] h-auto overflow-visible rounded-sm border border-paper-border shadow-(--p-shadow-paper)",
        bodyClass: "px-11 py-9 flex flex-col gap-5",
        showTopBar: true,
        pageSizeRule: "a4",
      };
  }
}

export function Paper({
  children,
  header,
  footer,
  templateId = "modern-gst-a4",
  accentColor = "blue",
  density = "default",
  className,
  pageNumber = 1,
  totalPages = 1,
  isPosted = false,
}: PaperProps) {
  const canonicalTemplate = normalizeTemplateId(templateId);
  const accent = ACCENT_SURFACE_CLASSES[accentColor] ?? ACCENT_SURFACE_CLASSES.blue;
  const frame = getTemplateFrameClasses(canonicalTemplate, accentColor);

  const densityGap =
    density === "compact"
      ? "gap-3"
      : density === "spacious" || density === "comfortable"
        ? "gap-6"
        : undefined;

  return (
    <article
      data-testid="voucher-paper"
      data-template-id={canonicalTemplate}
      data-accent={accentColor}
      data-posted={isPosted ? "true" : "false"}
      className={cn(
        "voucher-a4-sheet relative flex flex-col bg-paper text-paper-foreground transition-[width,padding] duration-200 print:w-full print:min-h-0 print:border-0 print:shadow-none",
        frame.sheetClass,
        className,
      )}
    >
      {/* Crisp top hairline accent bar for FreshBooks / Minimal editorial templates */}
      {frame.showTopBar && (
        <div className={cn("h-1 w-full shrink-0", accent.bar)} aria-hidden="true" />
      )}

      {/* Perforated receipt header notch for 80mm Thermal POS */}
      {canonicalTemplate === "thermal-pos-80mm" && (
        <div
          className="w-full border-b border-dashed border-paper-border py-1 text-center text-caption tracking-widest text-paper-muted"
          aria-hidden="true"
        >
          ----------------------------------------
        </div>
      )}

      <div className={cn("flex-1 flex flex-col", frame.bodyClass, densityGap)}>
        {header && <div className="shrink-0">{header}</div>}

        <div className="flex-1 flex flex-col gap-5">{children}</div>

        {footer && (
          <div
            className={cn(
              "mt-auto shrink-0 pt-5",
              canonicalTemplate === "thermal-pos-80mm"
                ? "border-t border-dashed border-paper-border"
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
            <span>Indisoftpro GST Document</span>
            <span>
              Page {pageNumber} of {totalPages}
            </span>
          </div>
        )}
      </div>

      {canonicalTemplate === "thermal-pos-80mm" && (
        <div
          className="w-full border-t border-dashed border-paper-border py-1 text-center text-caption tracking-widest text-paper-muted"
          aria-hidden="true"
        >
          ----------------------------------------
        </div>
      )}
    </article>
  );
}
