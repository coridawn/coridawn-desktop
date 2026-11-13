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
}

export function Paper({
  children,
  templateId = "classic",
  className,
  pageNumber = 1,
  totalPages = 1,
}: PaperProps) {
  return (
    <article
      role="document"
      aria-label="Invoice document sheet"
      data-template={templateId}
      data-page-number={pageNumber}
      data-total-pages={totalPages}
      style={{
        width: `calc(${V3_TOKENS.paper.a4WidthPx}px * var(--paper-scale, 1))`,
        minHeight: `calc(${V3_TOKENS.paper.a4HeightPx}px * var(--paper-scale, 1))`,
        aspectRatio: V3_TOKENS.paper.aspectRatio,
        backgroundColor: V3_TOKENS.paper.bg,
        borderColor: V3_TOKENS.paper.border,
        borderRadius: V3_TOKENS.paper.radius,
        boxShadow: V3_TOKENS.paper.shadow,
        fontSize: "calc(13.5px * var(--paper-scale, 1))",
        padding: "calc(2.4rem * var(--paper-scale, 1))",
      }}
      className={cn(
        "voucher-a4-sheet relative flex flex-col justify-between border select-text text-zinc-900 transition-shadow print:m-0 print:border-none print:shadow-none print:p-8",
        className,
      )}
    >
      {children}
    </article>
  );
}
