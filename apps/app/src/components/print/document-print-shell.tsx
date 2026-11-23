import type * as React from "react";
import { cn } from "@indisoftpro/ui/lib/utils";

export type PrintPaperPreset =
  | "a4-portrait"
  | "a4-landscape"
  | "thermal-80"
  | "thermal-58";

export interface DocumentPrintShellProps {
  paper?: PrintPaperPreset;
  className?: string;
  children: React.ReactNode;
  printOnly?: boolean;
}

export function DocumentPrintShell({
  paper = "a4-portrait",
  className,
  children,
  printOnly = false,
}: DocumentPrintShellProps) {
  return (
    <article
      data-print-root
      data-print-paper={paper}
      className={cn(
        printOnly ? "hidden print:block" : "block",
        "bg-white text-neutral-900 print:w-full print:p-0 print:shadow-none",
        className,
      )}
    >
      {children}
    </article>
  );
}
