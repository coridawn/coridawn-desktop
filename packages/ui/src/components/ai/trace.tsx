"use client";

import * as React from "react";
import { cn } from "@coridawn/ui/lib/utils";
import {
  CheckIcon,
  ChevronDownIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { Spinner } from "@coridawn/ui/components/ui/spinner";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@coridawn/ui/components/ui/collapsible";

export function Trace({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="trace"
      className={cn("flex flex-col gap-1.5", className)}
      {...props}
    />
  );
}

export function TraceCollapsible(
  props: React.ComponentProps<typeof Collapsible>,
) {
  return <Collapsible {...props} />;
}

export function TraceCollapsibleTrigger(
  props: React.ComponentProps<typeof CollapsibleTrigger>,
) {
  return <CollapsibleTrigger {...props} />;
}

export function TraceCollapsibleContent({
  className,
  ...props
}: React.ComponentProps<typeof CollapsiblePanel>) {
  return (
    <CollapsiblePanel
      className={cn("ms-2 border-s border-border ps-3", className)}
      {...props}
    />
  );
}

export function TraceLine({
  status,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  status?: "running" | "done" | "failed" | "error";
}) {
  return (
    <div
      data-slot="trace-line"
      data-status={status}
      className={cn(
        "flex min-w-0 items-center gap-2 text-xs text-muted-foreground",
        status === "running" && "text-foreground",
        status === "failed" && "text-destructive",
        status === "error" && "text-destructive",
        className,
      )}
      {...props}
    />
  );
}

export function TraceIcon({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="trace-icon"
      className={cn(
        "flex size-4 shrink-0 items-center justify-center",
        className,
      )}
      {...props}
    />
  );
}

export function TraceTitle({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="trace-title"
      className={cn("min-w-0 flex-1 font-medium text-foreground", className)}
      {...props}
    />
  );
}

export interface ReasoningStep {
  id: string;
  label: string;
  status: "running" | "done" | "failed";
  elapsedMs?: number;
}

function formatTraceStepLabel(label: string): string {
  if (!label) return "Checked records";
  if (!label.includes("_")) return label;
  const known: Record<string, string> = {
    get_sales: "Checked Sales Register",
    get_expenses: "Checked Expense Ledger",
    get_receivables: "Checked Receivables & Debtors",
    get_payables: "Checked Payables & Creditors",
    get_gst_summary: "Checked GST Liability & ITC",
    get_stock_position: "Checked Inventory & Stock",
    get_business_snapshot: "Checked Business Snapshot",
    describe_data_schema: "Inspected Books Schema",
    run_analytical_sql: "Queried Live Books",
    top_n: "Ranked Records from Books",
    generate_financial_report: "Generated Financial Report",
    search_accounting_records: "Searched Accounting Records",
    navigate_to_page: "Resolved App Route",
  };
  if (known[label]) return known[label];
  return label
    .split("_")
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

export function Tool({
  label,
  status = "done",
  elapsedMs,
  className,
}: {
  label: string;
  status?: "running" | "done" | "failed";
  elapsedMs?: number;
  className?: string;
}) {
  return (
    <TraceLine status={status} className={className}>
      <TraceIcon>
        {status === "running" ? (
          <Spinner className="size-3.5" aria-hidden="true" />
        ) : status === "failed" ? (
          <XIcon className="size-3.5 text-destructive" aria-hidden="true" />
        ) : (
          <CheckIcon className="size-3.5 text-success" aria-hidden="true" />
        )}
      </TraceIcon>
      <TraceTitle className="truncate font-normal text-foreground">
        {formatTraceStepLabel(label)}
      </TraceTitle>
      {typeof elapsedMs === "number" && status !== "running" && (
        <span className="shrink-0 tabular-nums text-xs text-muted-foreground">
          {elapsedMs} ms
        </span>
      )}
    </TraceLine>
  );
}

export function Reasoning({
  steps,
  defaultOpen = true,
  isStreaming = false,
  className,
}: {
  steps: ReasoningStep[];
  defaultOpen?: boolean;
  isStreaming?: boolean;
  className?: string;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  if (steps.length === 0) return null;

  const runningCount = steps.filter((s) => s.status === "running").length;
  const doneCount = steps.filter((s) => s.status === "done").length;
  const activeStep = steps.find((s) => s.status === "running");

  return (
    <Trace className={cn("text-xs", className)}>
      <TraceCollapsible open={open} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger className="inline-flex w-fit items-center gap-1.5 rounded-full px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-secondary hover:text-foreground">
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              "size-3.5 transition-transform duration-200 motion-reduce:transition-none",
              open ? "rotate-0" : "-rotate-90",
            )}
          />
          <span>
            {runningCount > 0 || isStreaming
              ? activeStep
                ? formatTraceStepLabel(activeStep.label)
                : `Working through books (${doneCount}/${steps.length})`
              : `${steps.length} ${steps.length === 1 ? "step" : "steps"} completed`}
          </span>
        </TraceCollapsibleTrigger>

        <TraceCollapsibleContent>
          <div className="flex flex-col gap-1.5 py-1.5">
            {steps.map((step) => (
              <Tool
                key={step.id}
                label={step.label}
                status={step.status}
                elapsedMs={step.elapsedMs}
              />
            ))}
          </div>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}
