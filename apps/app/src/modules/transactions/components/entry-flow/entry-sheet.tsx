"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import type { InvoiceStyleConfig } from "./types";

export interface EntrySheetProps {
  styleConfig: InvoiceStyleConfig;
  children: React.ReactNode;
}

const FONT_SCALE_CLASS: Record<InvoiceStyleConfig["fontScale"], string> = {
  compact: "text-xs",
  default: "text-sm",
  relaxed: "text-sm leading-relaxed",
};

/**
 * EntrySheet — Document-first A4 invoice paper (210mm × 297mm min-height).
 * Always pure white background with soft 1px border and subtle shadow.
 * No black bars, no inner borders around the document, with print-ready margins.
 */
export function EntrySheet({ styleConfig, children }: EntrySheetProps) {
  const isThermal = styleConfig.templateId === "thermal";
  const containerRef = React.useRef<HTMLDivElement>(null);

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
          .voucher-no-print,
          [data-slot="tooltip"],
          [data-slot="popover"] {
            display: none !important;
          }
          .voucher-a4-sheet {
            width: ${isThermal ? "80mm" : "210mm"} !important;
            max-width: ${isThermal ? "80mm" : "210mm"} !important;
            min-height: ${isThermal ? "auto" : "297mm"} !important;
            box-shadow: none !important;
            border: none !important;
            margin: 0 auto !important;
            padding: ${isThermal ? "4mm" : "15mm"} !important;
            transform: none !important;
          }
        }
      `}</style>

      <div
        ref={containerRef}
        className="w-full flex justify-center py-6 px-2 sm:px-4 md:px-6"
      >
        <article
          aria-label="Invoice document sheet"
          data-template={styleConfig.templateId}
          className={cn(
            "voucher-a4-sheet relative mx-auto w-full bg-white text-zinc-900 border border-border/60 shadow-xs transition-all",
            isThermal
              ? "max-w-[320px] p-4 text-xs"
              : "max-w-[820px] p-4 sm:p-6 md:p-10 rounded-xl md:rounded-none md:min-h-[1050px]",
            FONT_SCALE_CLASS[styleConfig.fontScale],
          )}
        >
          {children}
        </article>
      </div>
    </>
  );
}
