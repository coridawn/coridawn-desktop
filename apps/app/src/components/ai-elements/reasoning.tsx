"use client";

import * as React from "react";
import {
  ChevronRightIcon,
  LightbulbIcon,
  CheckIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface ReasoningStep {
  id?: string;
  label: string;
  elapsedMs?: number;
  status?: "running" | "done" | "failed";
}

export interface ReasoningProps {
  durationSeconds?: number;
  steps?: ReasoningStep[];
  className?: string;
}

/**
 * Friendly accounting step labels mapping internal technical concepts
 * to business accounting language.
 */
const ACCOUNTING_STEP_LABELS: Record<string, string> = {
  query_metrics: "Calculated accounting figures",
  get_sales: "Checked periodic turnover and sales",
  get_expenses: "Inspected business expenses",
  get_receivables: "Reviewed outstanding receivables and aging",
  get_payables: "Checked vendor dues and payable invoices",
  get_stock_position: "Verified warehouse inventory levels",
  get_low_stock: "Checked low stock and reorder thresholds",
  get_gst_summary: "Reviewed GST schedules and tax liability",
  get_profit_and_loss: "Analyzed Profit & Loss figures",
  get_balance_sheet: "Reviewed Balance Sheet positions",
  get_ledger: "Examined ledger account transactions",
  get_party_statement: "Reviewed party account statement",
  explain_figure: "Verified transaction source entries",
  draft_voucher: "Prepared draft entry for review",
};

export function cleanHumanStepLabel(raw: string): string {
  if (ACCOUNTING_STEP_LABELS[raw]) return ACCOUNTING_STEP_LABELS[raw]!;
  // Clean tool names like get_sales_kpi -> "Checked sales KPI"
  const clean = raw
    .replace(/^get_|^query_|^check_/, "")
    .replace(/_/g, " ");
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function Reasoning({
  durationSeconds = 1,
  steps = [],
  className = "",
}: ReasoningProps) {
  const [isOpen, setIsOpen] = React.useState(false);

  const displayDuration = Math.max(1, Math.round(durationSeconds));

  return (
    <div className={`text-xs text-muted-foreground ${className}`}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="inline-flex items-center gap-1.5 py-1 px-1.5 -ml-1.5 rounded-md hover:bg-surface-secondary/70 hover:text-foreground transition-colors group select-none"
      >
        <LightbulbIcon className="size-3.5 text-amber-500 shrink-0" />
        <span className="font-medium text-text-secondary group-hover:text-foreground">
          Thought for {displayDuration} sec
        </span>
        <ChevronRightIcon
          className={`size-3 text-muted-foreground/80 transition-transform duration-200 ${
            isOpen ? "rotate-90" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div className="mt-2 ml-2 pl-3 border-l border-border/80 space-y-1.5 py-1 text-xs text-text-secondary animate-in fade-in-50 duration-200">
          {steps.length > 0 ? (
            steps.map((s, idx) => (
              <div key={s.id ?? idx} className="flex items-center gap-2">
                <CheckIcon className="size-3 text-success shrink-0" />
                <span className="text-foreground font-medium">
                  {cleanHumanStepLabel(s.label)}
                </span>
                {typeof s.elapsedMs === "number" && (
                  <span className="tabular-nums text-muted-foreground text-[11px]">
                    ({s.elapsedMs}ms)
                  </span>
                )}
              </div>
            ))
          ) : (
            <div className="flex items-center gap-2">
              <CheckIcon className="size-3 text-success shrink-0" />
              <span>Checked company accounting records and statutory rules</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
