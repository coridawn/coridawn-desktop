"use client";

import type { ComponentProps } from "react";
import type { DynamicToolUIPart, ToolUIPart } from "ai";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@coridawn/ui/components/ui/collapsible";
import {
  BarChart3Icon,
  CancelCircleIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  FileTextIcon,
  SearchIcon,
  SlidersIcon,
} from "@coridawn/ui/components/ui/icons";
import { Spinner } from "@coridawn/ui/components/ui/spinner";
import { cn } from "@coridawn/ui/lib/utils";

export type ToolProps = ComponentProps<typeof Collapsible>;

export const Tool = ({ className, ...props }: ToolProps) => (
  <Collapsible
    data-slot="ai-tool"
    className={cn("group not-prose flex w-full flex-col gap-1", className)}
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

const HUMAN_TOOL_LABELS: Record<
  string,
  {
    running: string;
    done: string;
    kind: "chart" | "report" | "search" | "read";
  }
> = {
  render_chart: {
    running: "Creating interactive chart…",
    done: "Created interactive chart",
    kind: "chart",
  },
  get_business_snapshot: {
    running: "Checking business snapshot…",
    done: "Checked business snapshot",
    kind: "report",
  },
  get_sales: {
    running: "Checking sales register…",
    done: "Checked sales register",
    kind: "report",
  },
  get_expenses: {
    running: "Checking expenses…",
    done: "Checked expenses",
    kind: "report",
  },
  get_receivables: {
    running: "Checking customer dues…",
    done: "Checked customer dues",
    kind: "report",
  },
  get_payables: {
    running: "Checking supplier payables…",
    done: "Checked supplier payables",
    kind: "report",
  },
  get_gst_summary: {
    running: "Checking GST liability & ITC…",
    done: "Checked GST liability & ITC",
    kind: "report",
  },
  get_stock_position: {
    running: "Checking inventory & stock…",
    done: "Checked inventory & stock",
    kind: "read",
  },
  get_party_statement: {
    running: "Reading party ledger…",
    done: "Read party ledger statement",
    kind: "read",
  },
  search_accounting_records: {
    running: "Searching accounting records…",
    done: "Searched accounting records",
    kind: "search",
  },
  generate_financial_report: {
    running: "Generating financial report…",
    done: "Generated financial report",
    kind: "report",
  },
  navigate_to_page: {
    running: "Finding screen…",
    done: "Located workspace screen",
    kind: "search",
  },
  suggest_hsn_sac: {
    running: "Looking up HSN / SAC codes…",
    done: "Checked CBIC HSN / SAC rates",
    kind: "search",
  },
  create_item_draft: {
    running: "Preparing draft item…",
    done: "Prepared draft item",
    kind: "read",
  },
  create_invoice_draft: {
    running: "Preparing draft voucher…",
    done: "Prepared draft voucher",
    kind: "read",
  },
  record_receipt_draft: {
    running: "Preparing draft receipt…",
    done: "Prepared draft receipt",
    kind: "read",
  },
};

function ToolKindIcon({
  kind,
}: {
  kind: "chart" | "report" | "search" | "read";
}) {
  if (kind === "chart") {
    return (
      <BarChart3Icon
        className="size-3.5 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
    );
  }
  if (kind === "report") {
    return (
      <FileTextIcon
        className="size-3.5 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
    );
  }
  if (kind === "search") {
    return (
      <SearchIcon
        className="size-3.5 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
    );
  }
  return (
    <SlidersIcon
      className="size-3.5 shrink-0 text-muted-foreground"
      aria-hidden="true"
    />
  );
}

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
  const entry = HUMAN_TOOL_LABELS[rawName];
  const isRunning = state === "input-streaming" || state === "input-available";
  const safeTitle = title
    ? title
        .replace(
          /\b[0-9a-f]{8}(?:[-\s][0-9a-f]{4}){3}[-\s][0-9a-f]{12}\b/gi,
          "",
        )
        .trim()
    : undefined;
  const displayTitle =
    safeTitle ||
    (entry ? (isRunning ? entry.running : entry.done) : "Checked records");

  return (
    <CollapsibleTrigger
      type="button"
      className={cn(
        "inline-flex w-fit max-w-full cursor-pointer items-center gap-1.5 rounded-control px-1 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-surface-secondary hover:text-foreground",
        className,
      )}
      {...props}
    >
      <ToolKindIcon kind={entry?.kind ?? "read"} />
      <span className="truncate font-medium text-foreground">
        {displayTitle}
      </span>
      <ChevronRightIcon
        className="size-3 shrink-0 text-muted-foreground transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-data-panel-open:rotate-90 motion-reduce:transition-none"
        aria-hidden="true"
      />
      {isRunning ? (
        <Spinner className="size-3 shrink-0" aria-hidden="true" />
      ) : state === "output-available" ? (
        <CheckIcon
          className="size-3.5 shrink-0 text-success"
          aria-hidden="true"
        />
      ) : state === "approval-requested" || state === "approval-responded" ? (
        <ClockIcon
          className="size-3 shrink-0 text-warning"
          aria-hidden="true"
        />
      ) : (
        <CancelCircleIcon
          className="size-3.5 shrink-0 text-destructive"
          aria-hidden="true"
        />
      )}
    </CollapsibleTrigger>
  );
};

export const ToolContent = ({
  className,
  ...props
}: ComponentProps<typeof CollapsibleContent>) => (
  <CollapsibleContent
    className={cn(
      "ms-2 mt-1 flex flex-col gap-2 border-s border-border ps-3 py-1 text-xs",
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
