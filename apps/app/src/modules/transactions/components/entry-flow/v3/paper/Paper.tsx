/* eslint-disable indisoftpro/no-raw-design-tokens */
"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { V3_TOKENS } from "../tokens";
import { getTemplateDefinition } from "../templates/registry";

export interface PaperProps {
  children?: React.ReactNode;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  templateId?: string;
  accentColor?: "slate" | "blue" | "emerald" | "indigo" | "amber";
  density?: "compact" | "default" | "comfortable" | "spacious";
  className?: string;
  pageNumber?: number;
  totalPages?: number;
  isPosted?: boolean;
}

const ACCENT_COLORS: Record<string, { primary: string; light: string; border: string }> = {
  slate: { primary: "#0f172a", light: "#f8fafc", border: "#cbd5e1" },
  blue: { primary: "#2563eb", light: "#eff6ff", border: "#bfdbfe" },
  emerald: { primary: "#059669", light: "#ecfdf5", border: "#a7f3d0" },
  indigo: { primary: "#4f46e5", light: "#eef2ff", border: "#c7d2fe" },
  amber: { primary: "#d97706", light: "#fffbeb", border: "#fde68a" },
};

export function Paper({
  children,
  header,
  footer,
  templateId = "classic",
  accentColor = "slate",
  density = "default",
  className,
  pageNumber = 1,
  totalPages = 1,
  isPosted = false,
}: PaperProps) {
  const definition = getTemplateDefinition(templateId);
  const isThermal = definition.paperSpec.size === "Thermal80" || definition.paperSpec.size === "Thermal58";
  const hasSlots = header !== undefined || footer !== undefined;
  const currentAccent = ACCENT_COLORS[accentColor] ?? ACCENT_COLORS.slate!;

  return (
    <article
      role="document"
      data-testid="invoice-paper"
      aria-label="Invoice document sheet"
      data-template={definition.id}
      data-accent={accentColor}
      data-density={density}
      data-paper-size={definition.paperSpec.size}
      data-page-number={pageNumber}
      data-total-pages={totalPages}
      style={{
        width: `${definition.paperSpec.widthPx}px`,
        height: isThermal ? "auto" : `${definition.paperSpec.heightPx ?? V3_TOKENS.paper.a4HeightPx}px`,
        maxHeight: isThermal ? "none" : `${definition.paperSpec.heightPx ?? V3_TOKENS.paper.a4HeightPx}px`,
        aspectRatio: isThermal ? "auto" : V3_TOKENS.paper.aspectRatio,
        boxShadow: V3_TOKENS.paper.shadow,
        borderRadius: V3_TOKENS.paper.radius,
        borderColor: accentColor !== "slate" ? currentAccent.border : undefined,
      }}
      className={cn(
        "voucher-a4-sheet relative border bg-paper text-paper-foreground select-text transition-all print:m-0 print:border-none print:shadow-none",
        isThermal
          ? "w-[302px] min-h-[350px] p-4 text-[11px] flex flex-col gap-3 print:p-2 border-dashed border-slate-300 font-sans"
          : "h-[1123px] max-h-[1123px] w-[794px] overflow-hidden p-8 print:p-8",
        !isThermal && (hasSlots ? "grid grid-rows-[auto_1fr_auto]" : "flex flex-col justify-between"),
        // Template specific styling variations
        definition.id === "modern" && "shadow-lg border-t-4",
        definition.id === "detailed" && "bg-gradient-to-b from-slate-50/30 to-white",
        definition.id === "minimal" && "shadow-xs border-slate-100 p-10",
        definition.id === "retail" && "bg-amber-50/10 border-amber-200/60",
        className,
      )}
    >
      {/* Modern top accent band */}
      {definition.id === "modern" && (
        <div
          className="absolute top-0 left-0 right-0 h-1.5"
          style={{ backgroundColor: currentAccent.primary }}
        />
      )}

      {/* Posted stamp positioned below header to prevent overlapping invoice number */}
      {isPosted && (
        <div className="pointer-events-none absolute right-12 top-36 z-20 -rotate-12 rounded-lg border-4 border-emerald-600/70 px-4 py-1.5 text-xl font-black uppercase tracking-widest text-emerald-600/70">
          POSTED
        </div>
      )}

      {hasSlots ? (
        <>
          {header ? <header className="paper-header shrink-0">{header}</header> : <div />}
          <main className="paper-body min-h-0 flex-1 overflow-hidden flex flex-col justify-between">
            {children}
          </main>
          {footer ? <footer className="paper-footer shrink-0 mt-auto">{footer}</footer> : <div />}
        </>
      ) : (
        children
      )}
    </article>
  );
}
