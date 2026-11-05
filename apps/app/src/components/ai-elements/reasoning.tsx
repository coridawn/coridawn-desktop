"use client";

import * as React from "react";
import {
  CheckIcon,
  ChevronRightIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "./trace";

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

export function cleanHumanStepLabel(raw: string) {
  if (ACCOUNTING_STEP_LABELS[raw]) return ACCOUNTING_STEP_LABELS[raw];
  const clean = raw.replace(/^get_|^query_|^check_/, "").replace(/_/g, " ");
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function Reasoning({
  steps = [],
  className = "",
}: ReasoningProps) {
  const [isOpen, setIsOpen] = React.useState<boolean>();
  const isRunning = steps.some((step) => step.status === "running");

  return (
    <TraceCollapsible
      open={isOpen ?? isRunning}
      onOpenChange={setIsOpen}
      className={className}
    >
      <TraceCollapsibleTrigger
        render={
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-auto min-h-7 justify-start px-2 py-1 text-muted-foreground"
          />
        }
      >
        <TraceLine status={isRunning ? "running" : "done"}>
          <TraceIcon>
            {isRunning ? (
              <Spinner className="size-3.5" aria-hidden="true" />
            ) : (
              <CheckIcon className="size-3.5" aria-hidden="true" />
            )}
          </TraceIcon>
          <TraceTitle>
            {isRunning ? "Checking your records" : "Records checked"}
          </TraceTitle>
          <ChevronRightIcon
            className={`size-3 transition-transform duration-200 ${
              isOpen ?? isRunning ? "rotate-90" : ""
            }`}
          />
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <Trace className="gap-1.5 py-1 text-xs">
          {steps.map((step, index) => (
            <TraceLine
              key={step.id ?? `${step.label}-${index}`}
              status={step.status === "failed" ? "failed" : step.status}
            >
              <TraceIcon>
                {step.status === "running" ? (
                  <Spinner className="size-3 shrink-0" aria-hidden="true" />
                ) : step.status === "failed" ? (
                  <XIcon
                    className="size-3 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckIcon
                    className="size-3 shrink-0 text-success"
                    aria-hidden="true"
                  />
                )}
              </TraceIcon>
              <TraceTitle>{cleanHumanStepLabel(step.label)}</TraceTitle>
              {typeof step.elapsedMs === "number" && (
                <span className="shrink-0 tabular-nums text-[11px] text-muted-foreground">
                  ({step.elapsedMs}ms)
                </span>
              )}
            </TraceLine>
          ))}
        </Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
