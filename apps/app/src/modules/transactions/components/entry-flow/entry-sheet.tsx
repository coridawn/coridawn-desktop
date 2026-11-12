"use client";

import type React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import type { InvoiceStyleConfig } from "./types";

export interface EntrySheetProps {
  styleConfig: InvoiceStyleConfig;
  children: React.ReactNode;
}

const ACCENT_TOP_BORDER: Record<InvoiceStyleConfig["accentColor"], string> = {
  slate: "border-t-4 border-t-zinc-800",
  blue: "border-t-4 border-t-blue-600",
  emerald: "border-t-4 border-t-emerald-600",
  indigo: "border-t-4 border-t-indigo-600",
  amber: "border-t-4 border-t-amber-600",
};

const FONT_SCALE_CLASS: Record<InvoiceStyleConfig["fontScale"], string> = {
  compact: "text-xs",
  default: "text-sm",
  relaxed: "text-sm leading-relaxed",
};

/**
 * EntrySheet — Centred A4 document sheet (`210mm × 297mm`) with white paper surface
 * (`bg-white text-zinc-900` even in dark mode) and print-ready `@page` rules.
 */
export function EntrySheet({ styleConfig, children }: EntrySheetProps) {
  const isThermal = styleConfig.templateId === "thermal";
  const isMinimal = styleConfig.templateId === "minimal";

  return (
    <>
      <style>{`
        @page {
          size: ${isThermal ? "80mm auto" : "A4 portrait"};
          margin: 0;
        }
        @media print {
          body {
            background: white !important;
            color: black !important;
          }
          [data-slot="accordion-indicator"],
          .voucher-no-print {
            display: none !important;
          }
          .voucher-a4-sheet {
            width: ${isThermal ? "80mm" : "210mm"} !important;
            max-width: ${isThermal ? "80mm" : "210mm"} !important;
            min-height: ${isThermal ? "auto" : "297mm"} !important;
            box-shadow: none !important;
            border: none !important;
            margin: 0 auto !important;
            padding: ${isThermal ? "4mm" : "12mm 14mm"} !important;
          }
          [data-slot="accordion-panel"] {
            height: auto !important;
            overflow: visible !important;
            display: block !important;
          }
        }
      `}</style>
      <article
        aria-label="Invoice document sheet"
        data-template={styleConfig.templateId}
        className={cn(
          "voucher-a4-sheet mx-auto w-full bg-white text-zinc-900 border border-border transition-colors",
          isThermal
            ? "max-w-[340px] min-h-[520px] p-4 font-mono"
            : "max-w-[210mm] min-h-[297mm] px-5 py-6 sm:px-10 sm:py-8",
          !isMinimal && ACCENT_TOP_BORDER[styleConfig.accentColor],
          FONT_SCALE_CLASS[styleConfig.fontScale],
        )}
      >
        <div className="flex flex-col gap-5">{children}</div>
      </article>
    </>
  );
}
