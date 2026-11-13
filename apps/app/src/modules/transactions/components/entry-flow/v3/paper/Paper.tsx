"use client";

import * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";
import { V3_TOKENS } from "../tokens";

export interface PaperProps {
  children: React.ReactNode;
  templateId?: string;
  className?: string;
  pageNumber?: number;
  totalPages?: number;
  isPosted?: boolean;
}

export function Paper({
  children,
  templateId = "classic",
  className,
  pageNumber = 1,
  totalPages = 1,
  isPosted = false,
}: PaperProps) {
  return (
    <article
      role="document"
      aria-label="Invoice document sheet"
      data-template={templateId}
      data-page-number={pageNumber}
      data-total-pages={totalPages}
      style={{
        width: `${V3_TOKENS.paper.a4WidthPx}px`,
        minHeight: `${V3_TOKENS.paper.a4HeightPx}px`,
        aspectRatio: V3_TOKENS.paper.aspectRatio,
        backgroundColor: V3_TOKENS.paper.bg,
        borderColor: V3_TOKENS.paper.border,
        borderRadius: V3_TOKENS.paper.radius,
        boxShadow: V3_TOKENS.paper.shadow,
        padding: "2rem",
      }}
      className={cn(
        "voucher-a4-sheet relative flex flex-col justify-between border select-text text-zinc-900 transition-shadow print:m-0 print:border-none print:shadow-none print:p-8",
        className,
      )}
    >
      {isPosted && (
        <div className="pointer-events-none absolute right-12 top-16 z-20 -rotate-12 rounded-lg border-4 border-emerald-600/70 px-6 py-2 text-2xl font-black uppercase tracking-widest text-emerald-600/70">
          POSTED
        </div>
      )}
      {children}
    </article>
  );
}
