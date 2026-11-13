"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { V3_TOKENS } from "../tokens";

export interface PaperProps {
  children?: React.ReactNode;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  templateId?: string;
  className?: string;
  pageNumber?: number;
  totalPages?: number;
  isPosted?: boolean;
}

export function Paper({
  children,
  header,
  footer,
  templateId = "classic",
  className,
  pageNumber = 1,
  totalPages = 1,
  isPosted = false,
}: PaperProps) {
  const hasSlots = header !== undefined || footer !== undefined;

  return (
    <article
      role="document"
      aria-label="Invoice document sheet"
      data-template={templateId}
      data-page-number={pageNumber}
      data-total-pages={totalPages}
      style={{
        width: `${V3_TOKENS.paper.a4WidthPx}px`,
        height: `${V3_TOKENS.paper.a4HeightPx}px`,
        maxHeight: `${V3_TOKENS.paper.a4HeightPx}px`,
        aspectRatio: V3_TOKENS.paper.aspectRatio,
        boxShadow: V3_TOKENS.paper.shadow,
        borderRadius: V3_TOKENS.paper.radius,
      }}
      className={cn(
        "voucher-a4-sheet relative h-[1123px] max-h-[1123px] w-[794px] overflow-hidden border border-paper-border bg-paper text-paper-foreground p-8 select-text transition-shadow print:m-0 print:border-none print:shadow-none print:p-8",
        hasSlots ? "grid grid-rows-[auto_1fr_auto]" : "flex flex-col justify-between",
        className,
      )}
    >
      {isPosted && (
        <div className="pointer-events-none absolute right-12 top-16 z-20 -rotate-12 rounded-lg border-4 border-emerald-600/70 px-6 py-2 text-2xl font-black uppercase tracking-widest text-emerald-600/70">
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
