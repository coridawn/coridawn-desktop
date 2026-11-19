"use client";

import type { ComponentProps } from "react";
import type { DynamicToolUIPart, ToolUIPart } from "ai";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@indisoftpro/ui/components/ui/collapsible";
import {
  CheckCircleIcon,
  ChevronDownIcon,
  CircleIcon,
  ClockIcon,
  SlidersIcon,
  CancelCircleIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import { cn } from "@indisoftpro/ui/lib/utils";

export type ToolProps = ComponentProps<typeof Collapsible>;

export const Tool = ({ className, ...props }: ToolProps) => (
  <Collapsible
    data-slot="ai-tool"
    className={cn(
      "group not-prose w-full rounded-card border border-border bg-card",
      className,
    )}
    {...props}
  />
);

export type ToolPart = ToolUIPart | DynamicToolUIPart;

export type ToolHeaderProps = {
  title?: string;
  className?: string;
} & (
  | { type: ToolUIPart["type"]; state: ToolUIPart["state"]; toolName?: never }
  | {
      type: DynamicToolUIPart["type"];
      state: DynamicToolUIPart["state"];
      toolName: string;
    }
);

const statusLabels: Record<ToolPart["state"], string> = {
  "approval-requested": "Needs approval",
  "approval-responded": "Approved",
  "input-available": "Running",
  "input-streaming": "Preparing",
  "output-available": "Done",
  "output-denied": "Cancelled",
  "output-error": "Error",
};

const statusVariants: Record<
  ToolPart["state"],
  | "warning-light"
  | "info-light"
  | "success-light"
  | "destructive-light"
  | "secondary"
> = {
  "approval-requested": "warning-light",
  "approval-responded": "info-light",
  "input-available": "info-light",
  "input-streaming": "secondary",
  "output-available": "success-light",
  "output-denied": "secondary",
  "output-error": "destructive-light",
};

export function getStatusBadge(status: ToolPart["state"]) {
  return (
    <Badge variant={statusVariants[status]} className="gap-1.5">
      {status === "input-available" ? (
        <Spinner className="size-3" aria-hidden="true" />
      ) : status === "output-available" ? (
        <CheckCircleIcon className="size-3" aria-hidden="true" />
      ) : status === "approval-requested" || status === "approval-responded" ? (
        <ClockIcon className="size-3" aria-hidden="true" />
      ) : status === "output-error" || status === "output-denied" ? (
        <CancelCircleIcon className="size-3" aria-hidden="true" />
      ) : (
        <CircleIcon className="size-3" aria-hidden="true" />
      )}
      <span>{statusLabels[status]}</span>
    </Badge>
  );
}

const HUMAN_TOOL_LABELS: Record<string, string> = {
  get_business_snapshot: "Checked business snapshot",
  get_sales: "Checked sales register",
  get_expenses: "Checked expenses",
  get_receivables: "Checked customer dues",
  get_payables: "Checked supplier payables",
  get_gst_summary: "Checked GST liability & ITC",
  get_stock_position: "Checked inventory & stock",
  get_party_statement: "Read party ledger statement",
  search_accounting_records: "Searched accounting records",
  generate_financial_report: "Generated financial report",
  navigate_to_page: "Located workspace screen",
  create_item_draft: "Prepare draft item",
  create_invoice_draft: "Prepare draft invoice",
  record_receipt_draft: "Prepare draft receipt",
};

export const ToolHeader = ({
  className,
  title,
  type,
  state,
  toolName,
  ...props
}: ToolHeaderProps) => {
  const rawName =
    type === "dynamic-tool" ? toolName : type.split("-").slice(1).join("-");
  const displayTitle = title ?? HUMAN_TOOL_LABELS[rawName] ?? "Checked records";

  return (
    <CollapsibleTrigger
      type="button"
      className={cn(
        "flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-surface-secondary",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 items-center gap-2">
        <SlidersIcon
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        <span className="truncate text-xs font-medium text-foreground">
          {displayTitle}
        </span>
        {getStatusBadge(state)}
      </div>
      <ChevronDownIcon
        className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-panel-open:rotate-180 motion-reduce:transition-none"
        aria-hidden="true"
      />
    </CollapsibleTrigger>
  );
};

export const ToolContent = ({
  className,
  ...props
}: ComponentProps<typeof CollapsibleContent>) => (
  <CollapsibleContent
    className={cn(
      "flex flex-col gap-3 border-t border-border p-3 text-xs",
      className,
    )}
    {...props}
  />
);

export const ToolInput = ({
  className,
  input,
  ...props
}: ComponentProps<"div"> & { input: ToolPart["input"] }) => (
  <div
    className={cn("flex flex-col gap-1 overflow-hidden", className)}
    {...props}
  >
    <span className="text-xs font-medium text-muted-foreground">
      Parameters
    </span>
    <pre className="overflow-x-auto rounded-badge border border-border bg-surface-secondary p-2 text-xs text-foreground">
      {JSON.stringify(input ?? {}, null, 2)}
    </pre>
  </div>
);

export const ToolOutput = ({
  className,
  output,
  errorText,
  ...props
}: ComponentProps<"div"> & {
  output: ToolPart["output"];
  errorText: ToolPart["errorText"];
}) => {
  if (!(output || errorText)) return null;
  return (
    <div
      className={cn("flex flex-col gap-1 overflow-hidden", className)}
      {...props}
    >
      <span className="text-xs font-medium text-muted-foreground">
        {errorText ? "Error" : "Result"}
      </span>
      <div
        className={cn(
          "overflow-x-auto rounded-badge border p-2 text-xs",
          errorText
            ? "border-destructive/30 bg-badge-critical/20 text-badge-critical-foreground"
            : "border-border bg-surface-secondary text-foreground",
        )}
      >
        {errorText ||
          (typeof output === "string"
            ? output
            : JSON.stringify(output, null, 2))}
      </div>
    </div>
  );
};
