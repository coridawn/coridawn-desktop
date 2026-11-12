"use client";

import type React from "react";
import {
  Accordion,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@indisoftpro/ui/components/ui/accordion";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import type { VoucherSectionId } from "./types";

export interface VoucherAccordionSectionDescriptor {
  id: VoucherSectionId;
  stepNumber: number;
  title: string;
  summary: string;
  errorCount?: number;
  badgeText?: string;
  badgeVariant?: "info-light" | "success-light" | "warning-light" | "ai-light";
  children: React.ReactNode;
}

export interface SectionAccordionProps {
  openSections: VoucherSectionId[];
  onOpenSectionsChange: (next: VoucherSectionId[]) => void;
  sections: VoucherAccordionSectionDescriptor[];
}

/**
 * SectionAccordion — Multi-open document accordion where each collapsed section
 * displays a live 1-line summary and validation badge on the A4 sheet.
 */
export function SectionAccordion({
  openSections,
  onOpenSectionsChange,
  sections,
}: SectionAccordionProps) {
  return (
    <Accordion
      multiple
      value={openSections}
      onValueChange={(val) => {
        const next = Array.isArray(val) ? (val as VoucherSectionId[]) : [];
        onOpenSectionsChange(next);
      }}
      className="flex flex-col divide-y divide-zinc-200"
    >
      {sections.map((section) => {
        const isOpen = openSections.includes(section.id);
        const errors = section.errorCount ?? 0;

        return (
          <AccordionItem
            key={section.id}
            value={section.id}
            className="border-b border-zinc-200 last:border-b-0"
          >
            <AccordionTrigger className="py-3 text-zinc-900 hover:bg-zinc-50/80 px-2 -mx-2 transition-colors">
              <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 pr-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-700 tabular-nums print:hidden">
                    {section.stepNumber}
                  </span>
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-700">
                    {section.title}
                  </span>
                  {section.badgeText && (
                    <Badge variant={section.badgeVariant ?? "info-light"}>
                      {section.badgeText}
                    </Badge>
                  )}
                  {errors > 0 && (
                    <Badge variant="destructive-light">
                      {errors} {errors === 1 ? "issue" : "issues"}
                    </Badge>
                  )}
                </div>

                {!isOpen && section.summary && (
                  <span className="truncate text-xs font-normal text-zinc-600 max-w-md tabular-nums">
                    {section.summary}
                  </span>
                )}
              </div>
            </AccordionTrigger>

            <AccordionPanel className="pt-2 pb-5 text-zinc-900">
              {section.children}
            </AccordionPanel>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}
